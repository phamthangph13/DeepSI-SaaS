import crypto from 'node:crypto';
import { getDb } from '@/lib/mongodb';
import {
  decryptTokenPayload,
  encryptTokenPayload,
  type EncryptedTokenBundle,
} from '@/lib/platformOAuth';
import { callDeepSIM1 } from '@/lib/aiEngine';

export const COMPACT_THRESHOLD_MSGS = 14;
export const COMPACT_OVERLAP_KEEP = 6;
export const COMPACT_MAX_SUMMARY_CHARS = 1600;
export const DEFAULT_ESCALATION_PAUSE_HOURS = 2;

export type ConversationStage =
  | 'greeting'
  | 'consulting'
  | 'collecting_info'
  | 'closing'
  | 'post_sale'
  | 'escalated';

export interface CustomerSlots {
  customerName?: string;
  phone?: string;
  email?: string;
  address?: string;
  productInterest?: string;
  budgetOrNote?: string;
  orderDraft?: string;
  tags?: string[];
}

export interface ConversationThreadDoc {
  id: string;
  userId: string;
  connectionId: string;
  channelFamily: string;
  customerId: string;
  customerName?: string;
  // Encrypted PII & rolling memory (zero plaintext sensitive data in MongoDB!)
  phoneEnc?: EncryptedTokenBundle;
  emailEnc?: EncryptedTokenBundle;
  addressEnc?: EncryptedTokenBundle;
  rollingSummaryEnc?: EncryptedTokenBundle;
  productInterest?: string;
  budgetOrNote?: string;
  orderDraft?: string;
  tags?: string[];
  stage: ConversationStage;
  activeAgentId?: string;
  // Escalation / human takeover lock
  pausedByEscalation?: boolean;
  escalationReason?: string;
  humanTakeoverUntil?: string;
  // Compaction bookkeeping
  lastSeq: number;
  compactedThroughSeq: number;
  compactCount: number;
  compacting?: boolean;
  compactStartedAt?: string;
  lastCompactedAt?: string;
  // Activity & follow-up timestamps (used by AG-07)
  lastCustomerMessageAt?: string;
  lastAgentReplyAt?: string;
  followUpSentAt?: string;
  retentionDays: 30 | 90 | 365;
  expiresAt: Date;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessageDoc {
  id: string;
  threadId: string;
  userId: string;
  connectionId: string;
  customerId: string;
  seq: number;
  role: 'user' | 'assistant' | 'system_event';
  agentId?: string;
  contentEnc: EncryptedTokenBundle;
  approxTokens: number;
  compacted: boolean;
  expiresAt: Date;
  createdAt: string;
}

export interface LoadedConversationContext {
  threadId: string;
  exists: boolean;
  activeAgentId?: string;
  stage: ConversationStage;
  slots: CustomerSlots;
  rollingSummary: string;
  recentMessages: Array<{
    seq: number;
    role: 'user' | 'assistant';
    content: string;
    agentId?: string;
    createdAt: string;
  }>;
  hasPriorTurns: boolean;
  uncompactedCount: number;
  compactCount: number;
  isPausedByHuman: boolean;
  humanTakeoverUntil?: string;
  escalationReason?: string;
  lastCompactedAt?: string;
}

export interface ThreadSummaryView {
  id: string;
  connectionId: string;
  channelFamily: string;
  customerId: string;
  customerName: string;
  maskedPhone?: string;
  productInterest?: string;
  stage: ConversationStage;
  activeAgentId?: string;
  isPausedByHuman: boolean;
  humanTakeoverUntil?: string;
  escalationReason?: string;
  uncompactedCount: number;
  totalMessages: number;
  compactCount: number;
  hasSummary: boolean;
  lastCompactedAt?: string;
  updatedAt: string;
}

function encStr(value: string): EncryptedTokenBundle {
  return encryptTokenPayload({ v: value });
}

function decStr(bundle?: EncryptedTokenBundle): string {
  if (!bundle) return '';
  const obj = decryptTokenPayload(bundle);
  return typeof obj?.v === 'string' ? obj.v : '';
}

function buildExpiresAt(retentionDays: 30 | 90 | 365 = 90): Date {
  return new Date(Date.now() + retentionDays * 24 * 60 * 60 * 1000);
}

export function buildThreadId(userId: string, connectionId: string, customerId: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${userId}::${connectionId}::${customerId}`)
    .digest('hex')
    .slice(0, 10)
    .toUpperCase();
  return `THR-${hash}`;
}

export function maskPhoneDisplay(phone?: string): string | undefined {
  if (!phone) return undefined;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return phone;
  return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
}

/**
 * Pre-LLM & Pre-Compaction Secret Redaction:
 * Always strips CCCD (12 digits), bank card numbers (13-19 digits), OTP codes, and passwords.
 */
export function redactSensitiveSecrets(raw: string): string {
  if (!raw) return '';
  let text = raw;
  // Passwords / PINs labeled in chat
  text = text.replace(
    /(mật\s*khẩu|mat\s*khau|password|pass|mã\s*pin|pin\s*code)\s*[:=]\s*\S+/gi,
    '$1: [ĐÃ_ẨN_BẢO_MẬT]'
  );
  // OTP codes accompanying OTP keywords
  text = text.replace(
    /(otp|mã\s*xác\s*nhận|mã\s*xác\s*thực|ma\s*xac\s*nhan)\s*[:=\s]?\s*\d{4,8}\b/gi,
    '$1 [ĐÃ_ẨN_BẢO_MẬT]'
  );
  // Credit/debit card numbers (13–19 digits with optional spaces/dashes)
  text = text.replace(/\b(?:\d[ -]*?){13,19}\b/g, '[SỐ_THẺ_ĐÃ_ẨN]');
  // Vietnamese 12-digit CCCD (not matching 10-digit phone numbers)
  text = text.replace(/\b\d{12}\b/g, '[CCCD_ĐÃ_ẨN]');
  return text;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 3));
}

export async function loadConversationContext(input: {
  userId: string;
  connectionId: string;
  channelFamily: string;
  customerId: string;
  customerName?: string;
  windowLimit?: number;
}): Promise<LoadedConversationContext> {
  const threadId = buildThreadId(input.userId, input.connectionId, input.customerId);
  const db = await getDb();
  const thread = await db.collection<ConversationThreadDoc>('conversation_threads').findOne({
    userId: input.userId,
    connectionId: input.connectionId,
    customerId: input.customerId,
  });

  if (!thread) {
    return {
      threadId,
      exists: false,
      stage: 'greeting',
      slots: {
        customerName: input.customerName,
      },
      rollingSummary: '',
      recentMessages: [],
      hasPriorTurns: false,
      uncompactedCount: 0,
      compactCount: 0,
      isPausedByHuman: false,
    };
  }

  const limit = Math.min(20, Math.max(4, input.windowLimit ?? 12));
  const rawDocs = await db
    .collection<ConversationMessageDoc>('conversation_messages')
    .find({
      threadId: thread.id,
      userId: input.userId,
      compacted: false,
      role: { $in: ['user', 'assistant'] },
    })
    .sort({ seq: -1 })
    .limit(limit)
    .toArray();

  const recentMessages = rawDocs
    .reverse()
    .map((m) => ({
      seq: m.seq,
      role: m.role as 'user' | 'assistant',
      content: redactSensitiveSecrets(decStr(m.contentEnc)),
      agentId: m.agentId,
      createdAt: m.createdAt,
    }))
    .filter((m) => m.content.trim().length > 0);

  const nowMs = Date.now();
  const pauseUntilMs = thread.humanTakeoverUntil
    ? new Date(thread.humanTakeoverUntil).getTime()
    : 0;
  const isPausedByHuman = Boolean(pauseUntilMs > nowMs);

  const uncompactedCount = Math.max(0, thread.lastSeq - thread.compactedThroughSeq);

  return {
    threadId: thread.id,
    exists: true,
    activeAgentId: thread.activeAgentId,
    stage: thread.stage || 'greeting',
    slots: {
      customerName: input.customerName || thread.customerName,
      phone: decStr(thread.phoneEnc) || undefined,
      email: decStr(thread.emailEnc) || undefined,
      address: decStr(thread.addressEnc) || undefined,
      productInterest: thread.productInterest,
      budgetOrNote: thread.budgetOrNote,
      orderDraft: thread.orderDraft,
      tags: thread.tags,
    },
    rollingSummary: decStr(thread.rollingSummaryEnc),
    recentMessages,
    hasPriorTurns: thread.lastSeq > 0,
    uncompactedCount,
    compactCount: thread.compactCount || 0,
    isPausedByHuman,
    humanTakeoverUntil: isPausedByHuman ? thread.humanTakeoverUntil : undefined,
    escalationReason: isPausedByHuman ? thread.escalationReason : undefined,
    lastCompactedAt: thread.lastCompactedAt,
  };
}

export async function recordTurnAndCheckCompact(input: {
  userId: string;
  connectionId: string;
  channelFamily: string;
  customerId: string;
  customerName?: string;
  userText: string;
  assistantText: string;
  agentId: string;
  retentionDays?: 30 | 90 | 365;
  stage?: ConversationStage;
}): Promise<{ threadId: string; shouldCompact: boolean }> {
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const retention: 30 | 90 | 365 =
    input.retentionDays === 30 || input.retentionDays === 365 ? input.retentionDays : 90;
  const expiresAt = buildExpiresAt(retention);
  const threadId = buildThreadId(input.userId, input.connectionId, input.customerId);

  const safeUserText = redactSensitiveSecrets(input.userText).slice(0, 3000);
  const safeAssistantText = redactSensitiveSecrets(input.assistantText).slice(0, 3000);

  const threadsCol = db.collection<ConversationThreadDoc>('conversation_threads');
  const updatedThread = await threadsCol.findOneAndUpdate(
    { userId: input.userId, connectionId: input.connectionId, customerId: input.customerId },
    {
      $inc: { lastSeq: 2 },
      $set: {
        activeAgentId: input.agentId,
        lastCustomerMessageAt: nowIso,
        lastAgentReplyAt: nowIso,
        retentionDays: retention,
        expiresAt,
        updatedAt: nowIso,
        ...(input.customerName ? { customerName: input.customerName.slice(0, 80) } : {}),
        ...(input.stage ? { stage: input.stage } : {}),
      },
      $setOnInsert: {
        id: threadId,
        channelFamily: input.channelFamily,
        compactedThroughSeq: 0,
        compactCount: 0,
        ...(input.stage ? {} : { stage: 'consulting' }),
        createdAt: nowIso,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

  const doc = updatedThread as ConversationThreadDoc | null;
  const finalSeq = doc?.lastSeq ?? 2;
  const finalThreadId = doc?.id ?? threadId;

  const msgsCol = db.collection<ConversationMessageDoc>('conversation_messages');
  await msgsCol.insertMany(
    [
      {
        id: `MSG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        threadId: finalThreadId,
        userId: input.userId,
        connectionId: input.connectionId,
        customerId: input.customerId,
        seq: finalSeq - 1,
        role: 'user' as const,
        contentEnc: encStr(safeUserText),
        approxTokens: estimateTokens(safeUserText),
        compacted: false,
        expiresAt,
        createdAt: nowIso,
      },
      {
        id: `MSG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        threadId: finalThreadId,
        userId: input.userId,
        connectionId: input.connectionId,
        customerId: input.customerId,
        seq: finalSeq,
        role: 'assistant' as const,
        agentId: input.agentId,
        contentEnc: encStr(safeAssistantText),
        approxTokens: estimateTokens(safeAssistantText),
        compacted: false,
        expiresAt,
        createdAt: nowIso,
      },
    ],
    { ordered: true }
  );

  const uncompactedCount = finalSeq - (doc?.compactedThroughSeq ?? 0);
  const shouldCompact = uncompactedCount >= COMPACT_THRESHOLD_MSGS;
  return { threadId: finalThreadId, shouldCompact };
}

/**
 * Manual/Async Conversation Compaction (Claude /compact style with overlap window).
 * Never blocks customer replies when called inside Next.js after().
 */
export async function compactConversationThread(
  threadId: string,
  options: { userId?: string; force?: boolean } = {}
): Promise<{ ok: boolean; compacted: number; summary?: string; reason?: string }> {
  const db = await getDb();
  const threadsCol = db.collection<ConversationThreadDoc>('conversation_threads');
  const staleCutoff = new Date(Date.now() - 2 * 60 * 1000).toISOString();

  // Atomic lock prevents duplicate concurrent compactions
  const filter: Record<string, unknown> = {
    id: threadId,
    $or: [
      { compacting: { $ne: true } },
      { compactStartedAt: { $lt: staleCutoff } },
    ],
  };
  if (options.userId) filter.userId = options.userId;

  const thread = await threadsCol.findOneAndUpdate(
    filter,
    { $set: { compacting: true, compactStartedAt: new Date().toISOString() } },
    { returnDocument: 'after' }
  );

  if (!thread) {
    return { ok: false, compacted: 0, reason: 'Hội thoại đang được nén hoặc không tồn tại.' };
  }

  try {
    const msgsCol = db.collection<ConversationMessageDoc>('conversation_messages');
    const allUncompacted = await msgsCol
      .find({ threadId: thread.id, compacted: false })
      .sort({ seq: 1 })
      .toArray();

    const keepTail = options.force ? 2 : COMPACT_OVERLAP_KEEP;
    if (allUncompacted.length <= keepTail) {
      return {
        ok: true,
        compacted: 0,
        reason: `Chưa đủ tin nhắn cần nén (hiện có ${allUncompacted.length} tin chưa nén).`,
      };
    }

    const toCompact = allUncompacted.slice(0, allUncompacted.length - keepTail);
    const maxCompactSeq = toCompact[toCompact.length - 1].seq;
    const prevSummary = decStr(thread.rollingSummaryEnc);

    const transcript = toCompact
      .map((m) => `${m.role === 'user' ? 'Khách' : `AI(${m.agentId || 'CSKH'})`}: ${redactSensitiveSecrets(decStr(m.contentEnc)).slice(0, 500)}`)
      .join('\n');

    const compRes = await callDeepSIM1({
      messages: [
        {
          role: 'system',
          content:
            'Bạn là bộ nén ngữ cảnh hội thoại CSKH & Sales bằng tiếng Việt. Hãy hợp nhất Bản tóm tắt cũ và các tin nhắn mới thành MỘT bản ghi nhớ cực gọn dưới 350 từ, dùng đúng 5 gạch đầu dòng:\n' +
            '- Nhu cầu chính:\n' +
            '- Sản phẩm & giá đã báo cho khách:\n' +
            '- Băn khoăn / từ chối của khách:\n' +
            '- Thông tin đã xác nhận / đơn nháp:\n' +
            '- Việc cần làm tiếp theo:\n' +
            'Tuyệt đối KHÔNG chép lại số CCCD, số thẻ ngân hàng, mã OTP hay mật khẩu. Không bịa thêm dữ liệu chưa xuất hiện.',
        },
        {
          role: 'user',
          content: `${prevSummary ? `Bản tóm tắt cũ:\n${prevSummary}\n\n` : ''}Các tin nhắn cần nén thêm:\n${transcript}`,
        },
      ],
      maxTokens: 2048,
      temperature: 0.2,
    });

    const nextSummary = redactSensitiveSecrets(
      (compRes.content || prevSummary || '').trim()
    ).slice(0, COMPACT_MAX_SUMMARY_CHARS);

    if (!nextSummary) {
      return { ok: false, compacted: 0, reason: 'Không tạo được bản tóm tắt mới.' };
    }

    const nowIso = new Date().toISOString();
    await msgsCol.updateMany(
      { threadId: thread.id, seq: { $lte: maxCompactSeq } },
      { $set: { compacted: true } }
    );
    await threadsCol.updateOne(
      { id: thread.id },
      {
        $set: {
          rollingSummaryEnc: encStr(nextSummary),
          compactedThroughSeq: maxCompactSeq,
          lastCompactedAt: nowIso,
          updatedAt: nowIso,
          compacting: false,
        },
        $inc: { compactCount: 1 },
      }
    );

    return { ok: true, compacted: toCompact.length, summary: nextSummary };
  } catch (err) {
    return {
      ok: false,
      compacted: 0,
      reason: err instanceof Error ? err.message : 'Lỗi nén ngữ cảnh hội thoại.',
    };
  } finally {
    await threadsCol.updateOne({ id: thread.id }, { $set: { compacting: false } }).catch(() => {});
  }
}

export async function updateCustomerSlots(input: {
  userId: string;
  connectionId: string;
  channelFamily: string;
  customerId: string;
  slots: CustomerSlots;
  stage?: ConversationStage;
  retentionDays?: 30 | 90 | 365;
}): Promise<string> {
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const retention = input.retentionDays || 90;
  const threadId = buildThreadId(input.userId, input.connectionId, input.customerId);

  const $set: Record<string, unknown> = {
    updatedAt: nowIso,
    expiresAt: buildExpiresAt(retention),
  };
  if (input.slots.customerName?.trim()) $set.customerName = input.slots.customerName.trim().slice(0, 80);
  if (input.slots.phone?.trim()) $set.phoneEnc = encStr(input.slots.phone.trim().slice(0, 40));
  if (input.slots.email?.trim()) $set.emailEnc = encStr(input.slots.email.trim().slice(0, 120));
  if (input.slots.address?.trim()) $set.addressEnc = encStr(input.slots.address.trim().slice(0, 260));
  if (input.slots.productInterest?.trim()) {
    $set.productInterest = redactSensitiveSecrets(input.slots.productInterest.trim()).slice(0, 200);
  }
  if (input.slots.budgetOrNote?.trim()) {
    $set.budgetOrNote = redactSensitiveSecrets(input.slots.budgetOrNote.trim()).slice(0, 240);
  }
  if (input.slots.orderDraft?.trim()) {
    $set.orderDraft = redactSensitiveSecrets(input.slots.orderDraft.trim()).slice(0, 320);
  }
  if (Array.isArray(input.slots.tags) && input.slots.tags.length > 0) {
    $set.tags = Array.from(new Set(input.slots.tags.map((t) => t.trim().slice(0, 40)))).slice(0, 12);
  }
  if (input.stage) $set.stage = input.stage;

  await db.collection<ConversationThreadDoc>('conversation_threads').updateOne(
    { userId: input.userId, connectionId: input.connectionId, customerId: input.customerId },
    {
      $set,
      $setOnInsert: {
        id: threadId,
        channelFamily: input.channelFamily,
        lastSeq: 0,
        compactedThroughSeq: 0,
        compactCount: 0,
        ...(input.stage ? {} : { stage: 'collecting_info' }),
        retentionDays: retention,
        createdAt: nowIso,
      },
    },
    { upsert: true }
  );

  return threadId;
}

export async function setThreadHumanPause(input: {
  userId: string;
  connectionId: string;
  channelFamily: string;
  customerId: string;
  pause: boolean;
  pauseHours?: number;
  reason?: string;
}): Promise<{ threadId: string; humanTakeoverUntil?: string }> {
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const threadId = buildThreadId(input.userId, input.connectionId, input.customerId);
  const untilIso = input.pause
    ? new Date(Date.now() + Math.max(0.25, input.pauseHours ?? DEFAULT_ESCALATION_PAUSE_HOURS) * 60 * 60 * 1000).toISOString()
    : undefined;

  await db.collection<ConversationThreadDoc>('conversation_threads').updateOne(
    { userId: input.userId, connectionId: input.connectionId, customerId: input.customerId },
    {
      $set: {
        pausedByEscalation: input.pause,
        escalationReason: input.pause ? (input.reason || 'Chuyển quản lý xử lý').slice(0, 240) : undefined,
        humanTakeoverUntil: untilIso,
        stage: input.pause ? 'escalated' : 'consulting',
        updatedAt: nowIso,
        expiresAt: buildExpiresAt(90),
      },
      $setOnInsert: {
        id: threadId,
        channelFamily: input.channelFamily,
        lastSeq: 0,
        compactedThroughSeq: 0,
        compactCount: 0,
        retentionDays: 90,
        createdAt: nowIso,
      },
    },
    { upsert: true }
  );

  return { threadId, humanTakeoverUntil: untilIso };
}

export async function setThreadPauseById(input: {
  userId: string;
  threadId: string;
  pause: boolean;
  pauseHours?: number;
  reason?: string;
}): Promise<boolean> {
  const db = await getDb();
  const untilIso = input.pause
    ? new Date(Date.now() + Math.max(0.25, input.pauseHours ?? DEFAULT_ESCALATION_PAUSE_HOURS) * 60 * 60 * 1000).toISOString()
    : undefined;
  const res = await db.collection<ConversationThreadDoc>('conversation_threads').updateOne(
    { userId: input.userId, id: input.threadId },
    {
      $set: {
        pausedByEscalation: input.pause,
        escalationReason: input.pause ? (input.reason || 'Chủ shop tạm dừng AI để tiếp quản').slice(0, 240) : undefined,
        humanTakeoverUntil: untilIso,
        updatedAt: new Date().toISOString(),
      },
    }
  );
  return res.matchedCount > 0;
}

export async function deleteConversationMemory(userId: string, threadId: string): Promise<boolean> {
  const db = await getDb();
  const thread = await db
    .collection<ConversationThreadDoc>('conversation_threads')
    .findOne({ userId, id: threadId });
  if (!thread) return false;
  await Promise.all([
    db.collection<ConversationMessageDoc>('conversation_messages').deleteMany({ userId, threadId: thread.id }),
    db.collection<ConversationThreadDoc>('conversation_threads').deleteOne({ userId, id: thread.id }),
  ]);
  return true;
}

export async function listUserConversationThreads(
  userId: string,
  limit = 25
): Promise<ThreadSummaryView[]> {
  const db = await getDb();
  const docs = await db
    .collection<ConversationThreadDoc>('conversation_threads')
    .find({ userId })
    .sort({ updatedAt: -1 })
    .limit(Math.min(60, Math.max(1, limit)))
    .toArray();

  const nowMs = Date.now();
  return docs.map((d) => {
    const pauseUntilMs = d.humanTakeoverUntil ? new Date(d.humanTakeoverUntil).getTime() : 0;
    const rawPhone = decStr(d.phoneEnc);
    return {
      id: d.id,
      connectionId: d.connectionId,
      channelFamily: d.channelFamily,
      customerId: d.customerId,
      customerName: d.customerName || `Khách #${d.customerId.slice(-4)}`,
      maskedPhone: maskPhoneDisplay(rawPhone),
      productInterest: d.productInterest,
      stage: d.stage || 'greeting',
      activeAgentId: d.activeAgentId,
      isPausedByHuman: pauseUntilMs > nowMs,
      humanTakeoverUntil: pauseUntilMs > nowMs ? d.humanTakeoverUntil : undefined,
      escalationReason: pauseUntilMs > nowMs ? d.escalationReason : undefined,
      uncompactedCount: Math.max(0, d.lastSeq - d.compactedThroughSeq),
      totalMessages: d.lastSeq || 0,
      compactCount: d.compactCount || 0,
      hasSummary: Boolean(d.rollingSummaryEnc),
      lastCompactedAt: d.lastCompactedAt,
      updatedAt: d.updatedAt,
    };
  });
}
