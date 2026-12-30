import crypto from 'node:crypto';
import { getDb } from '@/lib/mongodb';
import {
  decryptTokenPayload,
  encryptTokenPayload,
  type EncryptedTokenBundle,
} from '@/lib/platformOAuth';
import { callDeepSIM1 } from '@/lib/aiEngine';
import { isDegenerateOrMetaReply } from '@/lib/conversationQuality';

/**
 * Token-Budget Constants anchored to base model:
 * NVIDIA Nemotron-3-Nano-Omni-30B-A3B-Reasoning (256K native context).
 */
export const MODEL_NATIVE_CONTEXT_LIMIT = 256_000;
export const SAFE_PREFLIGHT_CEILING_TOKENS = 200_000;
export const MEMORY_BUDGET_TIERS = [16_000, 32_000, 64_000, 128_000] as const;
export type MemoryBudgetTier = (typeof MEMORY_BUDGET_TIERS)[number];
export const DEFAULT_MEMORY_BUDGET_TOKENS: MemoryBudgetTier = 32_000;
export const COMPACT_TRIGGER_RATIO = 0.75;
export const COMPACT_OVERLAP_RATIO = 0.25;
export const COMPACT_OVERLAP_MAX_TOKENS = 8_000;
export const COMPACT_OVERLAP_KEEP_MIN_MSGS = 6;
export const COMPACT_SAFETY_MAX_MSGS = 80;
export const COMPACT_MAX_SUMMARY_CHARS = 5_000;
export const DEFAULT_ESCALATION_PAUSE_HOURS = 2;

export function normalizeMemoryBudgetTier(raw?: number | null): MemoryBudgetTier {
  if (raw === 16_000 || raw === 64_000 || raw === 128_000) return raw;
  return DEFAULT_MEMORY_BUDGET_TOKENS;
}

/**
 * Vietnamese-calibrated token estimator (~2.4 chars/token with diacritics).
 */
export function estimateVietnameseTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 2.4));
}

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
  // Token-Budget Compaction Bookkeeping (256K base model aligned)
  memoryBudgetTokens?: MemoryBudgetTier;
  uncompactedTokens?: number;
  totalTokensRecorded?: number;
  mediaCount?: number;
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
  memoryBudgetTokens: MemoryBudgetTier;
  uncompactedTokens: number;
  uncompactedCount: number;
  compactCount: number;
  mediaCount: number;
  isPausedByHuman: boolean;
  humanTakeoverUntil?: string;
  escalationReason?: string;
  lastCompactedAt?: string;
  lastCustomerMessageAt?: string;
  lastAgentReplyAt?: string;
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
  memoryBudgetTokens: MemoryBudgetTier;
  uncompactedTokens: number;
  totalTokensRecorded: number;
  mediaCount: number;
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
  return estimateVietnameseTokens(text);
}

/**
 * Pre-flight guard ensuring total prompt tokens stay safely below 200K
 * (under Nemotron-3-Nano-Omni-30B-A3B-Reasoning's 256K native ceiling).
 */
export function preflightTrimHistoryToBudget(input: {
  systemPrompt: string;
  incomingText: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  reservedTokens?: number;
}): Array<{ role: 'user' | 'assistant'; content: string }> {
  const fixedCost =
    estimateVietnameseTokens(input.systemPrompt) +
    estimateVietnameseTokens(input.incomingText) +
    (input.reservedTokens ?? 36_000);
  const available = Math.max(2_000, SAFE_PREFLIGHT_CEILING_TOKENS - fixedCost);
  const kept: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  let used = 0;
  for (let i = input.history.length - 1; i >= 0; i--) {
    const msg = input.history[i];
    const tok = estimateVietnameseTokens(msg.content) + 6;
    if (used + tok > available && kept.length >= 2) break;
    kept.push(msg);
    used += tok;
  }
  return kept.reverse();
}

export async function loadConversationContext(input: {
  userId: string;
  connectionId: string;
  channelFamily: string;
  customerId: string;
  customerName?: string;
  memoryBudgetOverride?: MemoryBudgetTier;
}): Promise<LoadedConversationContext> {
  const threadId = buildThreadId(input.userId, input.connectionId, input.customerId);
  const db = await getDb();
  const thread = await db.collection<ConversationThreadDoc>('conversation_threads').findOne({
    userId: input.userId,
    connectionId: input.connectionId,
    customerId: input.customerId,
  });

  const defaultBudget = normalizeMemoryBudgetTier(input.memoryBudgetOverride);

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
      memoryBudgetTokens: defaultBudget,
      uncompactedTokens: 0,
      uncompactedCount: 0,
      compactCount: 0,
      mediaCount: 0,
      isPausedByHuman: false,
    };
  }

  const budgetTokens = normalizeMemoryBudgetTier(
    input.memoryBudgetOverride ?? thread.memoryBudgetTokens
  );
  const rawDocs = await db
    .collection<ConversationMessageDoc>('conversation_messages')
    .find({
      threadId: thread.id,
      userId: input.userId,
      compacted: false,
      role: { $in: ['user', 'assistant'] },
    })
    .sort({ seq: -1 })
    .limit(COMPACT_SAFETY_MAX_MSGS)
    .toArray();

  // Token-aware selection: fill backwards from newest until budget is reached
  const picked: typeof rawDocs = [];
  let accumulatedTokens = 0;
  for (const doc of rawDocs) {
    const est = typeof doc.approxTokens === 'number' && doc.approxTokens > 0 ? doc.approxTokens : 60;
    if (accumulatedTokens + est > budgetTokens && picked.length >= 4) break;
    picked.push(doc);
    accumulatedTokens += est;
  }

  const recentMessages = picked
    .reverse()
    .map((m) => ({
      seq: m.seq,
      role: m.role as 'user' | 'assistant',
      content: redactSensitiveSecrets(decStr(m.contentEnc)),
      agentId: m.agentId,
      createdAt: m.createdAt,
    }))
    .filter((m) => m.content.trim().length > 0 && !isDegenerateOrMetaReply(m.content));

  const nowMs = Date.now();
  const pauseUntilMs = thread.humanTakeoverUntil
    ? new Date(thread.humanTakeoverUntil).getTime()
    : 0;
  const isPausedByHuman = Boolean(pauseUntilMs > nowMs);

  const uncompactedCount = Math.max(0, thread.lastSeq - thread.compactedThroughSeq);
  const uncompactedTokens =
    typeof thread.uncompactedTokens === 'number' && thread.uncompactedTokens >= 0
      ? thread.uncompactedTokens
      : accumulatedTokens;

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
    memoryBudgetTokens: budgetTokens,
    uncompactedTokens,
    uncompactedCount,
    compactCount: thread.compactCount || 0,
    mediaCount: thread.mediaCount || 0,
    isPausedByHuman,
    humanTakeoverUntil: isPausedByHuman ? thread.humanTakeoverUntil : undefined,
    escalationReason: isPausedByHuman ? thread.escalationReason : undefined,
    lastCompactedAt: thread.lastCompactedAt,
    lastCustomerMessageAt: thread.lastCustomerMessageAt,
    lastAgentReplyAt: thread.lastAgentReplyAt,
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
  memoryBudgetTokens?: MemoryBudgetTier;
  mediaCount?: number;
  mediaTokensEstimate?: number;
}): Promise<{ threadId: string; shouldCompact: boolean; uncompactedTokens: number }> {
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const retention: 30 | 90 | 365 =
    input.retentionDays === 30 || input.retentionDays === 365 ? input.retentionDays : 90;
  const expiresAt = buildExpiresAt(retention);
  const threadId = buildThreadId(input.userId, input.connectionId, input.customerId);

  const safeUserText = redactSensitiveSecrets(input.userText).slice(0, 12_000);
  const safeAssistantText = redactSensitiveSecrets(input.assistantText).slice(0, 8_000);
  const userTok = estimateTokens(safeUserText) + Math.max(0, input.mediaTokensEstimate ?? 0);
  const assistantTok = estimateTokens(safeAssistantText);
  const turnTokens = userTok + assistantTok;
  const addedMedia = Math.max(0, input.mediaCount ?? 0);
  const resolvedBudget = normalizeMemoryBudgetTier(input.memoryBudgetTokens);

  const threadsCol = db.collection<ConversationThreadDoc>('conversation_threads');
  const updatedThread = await threadsCol.findOneAndUpdate(
    { userId: input.userId, connectionId: input.connectionId, customerId: input.customerId },
    {
      $inc: {
        lastSeq: 2,
        uncompactedTokens: turnTokens,
        totalTokensRecorded: turnTokens,
        mediaCount: addedMedia,
      },
      $set: {
        activeAgentId: input.agentId,
        lastCustomerMessageAt: nowIso,
        lastAgentReplyAt: nowIso,
        retentionDays: retention,
        expiresAt,
        updatedAt: nowIso,
        ...(input.customerName ? { customerName: input.customerName.slice(0, 80) } : {}),
        ...(input.stage ? { stage: input.stage } : {}),
        ...(input.memoryBudgetTokens ? { memoryBudgetTokens: resolvedBudget } : {}),
      },
      $setOnInsert: {
        id: threadId,
        channelFamily: input.channelFamily,
        compactedThroughSeq: 0,
        compactCount: 0,
        ...(input.memoryBudgetTokens ? {} : { memoryBudgetTokens: DEFAULT_MEMORY_BUDGET_TOKENS }),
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
        approxTokens: userTok,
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
        approxTokens: assistantTok,
        compacted: false,
        expiresAt,
        createdAt: nowIso,
      },
    ],
    { ordered: true }
  );

  const effectiveBudget = normalizeMemoryBudgetTier(doc?.memoryBudgetTokens ?? resolvedBudget);
  const uncompactedCount = finalSeq - (doc?.compactedThroughSeq ?? 0);
  const uncompactedTokens = doc?.uncompactedTokens ?? turnTokens;
  const triggerTokens = Math.floor(effectiveBudget * COMPACT_TRIGGER_RATIO);
  const shouldCompact =
    uncompactedTokens >= triggerTokens || uncompactedCount >= COMPACT_SAFETY_MAX_MSGS;
  return { threadId: finalThreadId, shouldCompact, uncompactedTokens };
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

    const budgetTokens = normalizeMemoryBudgetTier(thread.memoryBudgetTokens);
    const overlapTokenCap = Math.min(
      COMPACT_OVERLAP_MAX_TOKENS,
      Math.floor(budgetTokens * COMPACT_OVERLAP_RATIO)
    );
    let keepTailCount = 0;
    if (options.force) {
      keepTailCount = 2;
    } else {
      let tailTok = 0;
      for (let i = allUncompacted.length - 1; i >= 0; i--) {
        const mTok = allUncompacted[i].approxTokens || 60;
        if (tailTok + mTok > overlapTokenCap && keepTailCount >= COMPACT_OVERLAP_KEEP_MIN_MSGS) break;
        tailTok += mTok;
        keepTailCount++;
      }
      // Keep even pairs so we never split a user ↔ assistant turn
      if (keepTailCount % 2 !== 0 && keepTailCount < allUncompacted.length) {
        keepTailCount++;
      }
    }

    if (allUncompacted.length <= keepTailCount) {
      return {
        ok: true,
        compacted: 0,
        reason: `Chưa đủ dữ liệu cần nén (hiện có ${allUncompacted.length} tin trong cửa sổ giữ nguyên).`,
      };
    }

    const toCompact = allUncompacted.slice(0, allUncompacted.length - keepTailCount);
    const remainingTail = allUncompacted.slice(allUncompacted.length - keepTailCount);
    const remainingTokens = remainingTail.reduce((acc, m) => acc + (m.approxTokens || 60), 0);
    const maxCompactSeq = toCompact[toCompact.length - 1].seq;
    const prevSummary = decStr(thread.rollingSummaryEnc);

    const transcript = toCompact
      .map(
        (m) =>
          `${m.role === 'user' ? 'Khách' : `AI(${m.agentId || 'CSKH'})`}: ${redactSensitiveSecrets(decStr(m.contentEnc)).slice(0, 1200)}`
      )
      .join('\n');

    const compRes = await callDeepSIM1({
      messages: [
        {
          role: 'system',
          content:
            'Bạn là bộ nén ngữ cảnh hội thoại CSKH & Sales bằng tiếng Việt. Hãy hợp nhất Bản tóm tắt cũ và các tin nhắn mới thành MỘT bản ghi nhớ cấu trúc rõ ràng dưới 600 từ, dùng đúng 6 gạch đầu dòng:\n' +
            '- Nhu cầu chính & bối cảnh:\n' +
            '- Sản phẩm & giá đã báo cho khách:\n' +
            '- Băn khoăn / từ chối của khách:\n' +
            '- Ảnh / File / Bill / Ghi âm khách đã gửi & kết luận đọc:\n' +
            '- Thông tin đã xác nhận / đơn nháp / lịch hẹn:\n' +
            '- Việc cần làm tiếp theo:\n' +
            'Tuyệt đối KHÔNG chép lại số CCCD, số thẻ ngân hàng, mã OTP hay mật khẩu. Không bịa thêm dữ liệu chưa xuất hiện.',
        },
        {
          role: 'user',
          content: `${prevSummary ? `Bản tóm tắt cũ:\n${prevSummary}\n\n` : ''}Các tin nhắn cần nén thêm:\n${transcript}`,
        },
      ],
      reasoningMode: 'instruct',
      taskTier: 'background',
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
          uncompactedTokens: remainingTokens,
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

export async function updateThreadMemoryBudget(input: {
  userId: string;
  threadId: string;
  memoryBudgetTokens: number;
}): Promise<MemoryBudgetTier | null> {
  const tier = normalizeMemoryBudgetTier(input.memoryBudgetTokens);
  const db = await getDb();
  const res = await db.collection<ConversationThreadDoc>('conversation_threads').updateOne(
    { userId: input.userId, id: input.threadId },
    { $set: { memoryBudgetTokens: tier, updatedAt: new Date().toISOString() } }
  );
  return res.matchedCount > 0 ? tier : null;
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
      memoryBudgetTokens: normalizeMemoryBudgetTier(d.memoryBudgetTokens),
      uncompactedTokens: Math.max(0, d.uncompactedTokens ?? 0),
      totalTokensRecorded: Math.max(0, d.totalTokensRecorded ?? 0),
      mediaCount: Math.max(0, d.mediaCount ?? 0),
      uncompactedCount: Math.max(0, d.lastSeq - d.compactedThroughSeq),
      totalMessages: d.lastSeq || 0,
      compactCount: d.compactCount || 0,
      hasSummary: Boolean(d.rollingSummaryEnc),
      lastCompactedAt: d.lastCompactedAt,
      updatedAt: d.updatedAt,
    };
  });
}
