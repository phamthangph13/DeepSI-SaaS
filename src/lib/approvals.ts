import crypto from 'node:crypto';
import { getDb } from '@/lib/mongodb';
import {
  getStoredConnectionWithTokens,
  listUserConnections,
  listUserWorkflowTemplates,
  recordSocialAutomationEvent,
} from '@/lib/cmsStore';
import { detectPlatformFamily, type WorkflowPlatformNodeConfig } from '@/lib/governance';
import { decryptTokenPayload } from '@/lib/platformOAuth';
import { findUserById } from '@/lib/saasStore';
import { sendTelegramMessage } from '@/lib/telegramApi';
import { executeRealToolAction } from '@/lib/toolExecutor';
import { sendZaloCustomerMessage } from '@/lib/zaloOaApi';

export interface PendingApprovalDoc {
  id: string;
  userId: string;
  kind: 'tool_action' | 'draft_reply' | 'scheduled_post';
  title: string;
  summary: string;
  agentId: string;
  agentTitle?: string;
  connectionId?: string;
  connectionLabel?: string;
  platformFamily?: string;
  toolKey?: string;
  toolArgs?: Record<string, unknown>;
  replyText?: string;
  targetRecipientId?: string;
  targetCommentId?: string;
  templateId?: string;
  status: 'pending' | 'approved_executed' | 'rejected' | 'failed';
  executionResult?: string;
  createdAt: string;
  resolvedAt?: string;
}

function stripMongoId<T extends object>(doc: T & { _id?: unknown }): T {
  const { _id: _omit, ...rest } = doc;
  void _omit;
  return rest as T;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function createPendingApproval(
  input: Omit<PendingApprovalDoc, 'id' | 'status' | 'createdAt'>
): Promise<PendingApprovalDoc> {
  const db = await getDb();
  const doc: PendingApprovalDoc = {
    ...input,
    id: `APR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  await db.collection<PendingApprovalDoc>('pending_approvals').insertOne(doc);

  // Best-effort real Telegram Inline Keyboard Notification Card
  try {
    const allConns = await listUserConnections(input.userId);
    const tgConn = allConns.find(
      (c) =>
        c.status === 'connected' &&
        detectPlatformFamily(c.platformName || c.platformId) === 'telegram'
    );
    if (tgConn) {
      const stored = await getStoredConnectionWithTokens({
        userId: input.userId,
        connectionId: tgConn.id,
      });
      const tokens = decryptTokenPayload(stored?.encryptedTokens) || {};
      const botToken =
        (typeof tokens.botToken === 'string' && tokens.botToken) ||
        process.env.TELEGRAM_MASTER_BOT_TOKEN?.trim() ||
        '';

      // Check if template specifies target Telegram chatIds
      let targetChats: string[] = [];
      if (input.templateId) {
        const templates = await listUserWorkflowTemplates(input.userId);
        const tpl = templates.find((t) => t.id === input.templateId);
        const tgNode = tpl?.nodes.find((n) => n.kind === 'platform' && n.refId === tgConn.id);
        if (tgNode?.platformConfig?.telegramTargetChatIds?.length) {
          targetChats = tgNode.platformConfig.telegramTargetChatIds.map((c) => c.chatId);
        }
      }
      if (targetChats.length === 0 && typeof tokens.chatId === 'string' && tokens.chatId) {
        targetChats = [tokens.chatId];
      }

      if (botToken && targetChats.length > 0) {
        const appOrigin =
          process.env.NEXT_PUBLIC_APP_URL?.trim() || 'https://deep-si-saa-s.vercel.app';
        await sendTelegramMessage({
          botToken,
          chatId: targetChats[0],
          parseMode: 'HTML',
          text: [
            `🛡️ <b>Yêu cầu duyệt thao tác AI (${escapeHtml(doc.id)})</b>`,
            `• <b>Hành động:</b> ${escapeHtml(doc.title)}`,
            `• <b>Nhân sự:</b> ${escapeHtml(doc.agentTitle || doc.agentId)}`,
            doc.connectionLabel ? `• <b>Kênh:</b> ${escapeHtml(doc.connectionLabel)}` : '',
            ``,
            `<code>${escapeHtml(doc.summary.slice(0, 600))}</code>`,
          ]
            .filter(Boolean)
            .join('\n'),
          inlineKeyboard: [
            [
              { text: '✅ Duyệt & Thực thi thật', callback_data: `app_ok:${doc.id}` },
              { text: '❌ Từ chối', callback_data: `app_no:${doc.id}` },
            ],
            [{ text: '🌐 Xem trong Bước 4', url: `${appOrigin}/workspace/van-hanh` }],
          ],
        });
      }
    }
  } catch {
    // Do not block approval record creation if Telegram delivery fails
  }

  return doc;
}

export async function listUserApprovals(
  userId: string,
  limit = 60
): Promise<PendingApprovalDoc[]> {
  const db = await getDb();
  const docs = await db
    .collection<PendingApprovalDoc>('pending_approvals')
    .find({ userId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
  return docs.map(stripMongoId);
}

export async function rejectPendingApproval(
  userId: string,
  approvalId: string
): Promise<PendingApprovalDoc | null> {
  const db = await getDb();
  const col = db.collection<PendingApprovalDoc>('pending_approvals');
  const existing = await col.findOne({ userId, id: approvalId });
  if (!existing || existing.status !== 'pending') return null;

  const now = new Date().toISOString();
  await col.updateOne(
    { userId, id: approvalId },
    { $set: { status: 'rejected', executionResult: 'Đã từ chối bởi người quản lý.', resolvedAt: now } }
  );
  const updated = await col.findOne({ userId, id: approvalId });
  return updated ? stripMongoId(updated) : null;
}

export async function approveAndExecutePendingApproval(
  userId: string,
  approvalId: string
): Promise<{
  ok: boolean;
  outcome: string;
  approval: PendingApprovalDoc | null;
}> {
  const db = await getDb();
  const col = db.collection<PendingApprovalDoc>('pending_approvals');
  const existing = await col.findOne({ userId, id: approvalId });
  if (!existing) {
    return { ok: false, outcome: 'Không tìm thấy yêu cầu duyệt.', approval: null };
  }
  if (existing.status !== 'pending') {
    return {
      ok: false,
      outcome: `Yêu cầu này đã được xử lý trước đó (${existing.status}).`,
      approval: stripMongoId(existing),
    };
  }

  const user = await findUserById(userId);
  if (!user) {
    return { ok: false, outcome: 'Không tìm thấy tài khoản người dùng.', approval: null };
  }

  const [allConnections, templates] = await Promise.all([
    listUserConnections(userId),
    listUserWorkflowTemplates(userId),
  ]);

  const template = existing.templateId
    ? templates.find((t) => t.id === existing.templateId)
    : undefined;
  const platformConfigsByConnId = new Map<string, WorkflowPlatformNodeConfig>();
  if (template) {
    for (const node of template.nodes) {
      if (node.kind === 'platform' && node.platformConfig) {
        platformConfigsByConnId.set(node.refId, node.platformConfig);
      }
    }
  }

  const sourceConn = existing.connectionId
    ? allConnections.find((c) => c.id === existing.connectionId) || null
    : null;

  let outcome = '';
  let succeeded = true;

  try {
    if (existing.kind === 'tool_action' && existing.toolKey) {
      outcome = await executeRealToolAction({
        toolKey: existing.toolKey,
        args: existing.toolArgs || {},
        user,
        agentId: existing.agentId,
        allConnections,
        platformConfigsByConnId,
        sourceConnection: sourceConn,
        targetRecipientId: existing.targetRecipientId,
        targetCommentId: existing.targetCommentId,
        allowedConnIds: null,
        deniedConnIds: new Set(),
        permittedDocsText: '',
        sourceChannelLabel: existing.connectionLabel || 'Workspace DeepSI',
        dryRun: false,
      });
      if (outcome.includes('Bị chặn') || outcome.includes('từ chối') || outcome.includes('lỗi')) {
        succeeded = false;
      }
    } else if (existing.kind === 'scheduled_post' && existing.connectionId && existing.replyText) {
      const fam = existing.platformFamily || (sourceConn ? detectPlatformFamily(sourceConn.platformName || sourceConn.platformId) : '');
      const toolKey =
        fam === 'facebook'
          ? 'fb_publish_post'
          : fam === 'telegram'
            ? 'tg_notify_team_group'
            : 'sheets_append_order';
      const args: Record<string, unknown> =
        toolKey === 'fb_publish_post'
          ? { message: existing.replyText }
          : toolKey === 'tg_notify_team_group'
            ? { title: existing.title, summary: existing.replyText }
            : { customerName: existing.title, items: existing.replyText.slice(0, 400), status: 'Đã duyệt' };
      outcome = await executeRealToolAction({
        toolKey,
        args,
        user,
        agentId: existing.agentId,
        allConnections,
        platformConfigsByConnId,
        sourceConnection: sourceConn,
        allowedConnIds: null,
        deniedConnIds: new Set(),
        permittedDocsText: '',
        sourceChannelLabel: existing.connectionLabel || 'Lịch hẹn đã duyệt',
        dryRun: false,
      });
      if (outcome.includes('Bị chặn') || outcome.includes('từ chối') || outcome.includes('lỗi')) {
        succeeded = false;
      }
    } else if (existing.kind === 'draft_reply' && existing.connectionId && existing.replyText) {
      const stored = await getStoredConnectionWithTokens({
        userId,
        connectionId: existing.connectionId,
      });
      const fam = existing.platformFamily || (stored ? detectPlatformFamily(stored.platformName || stored.platformId) : '');
      const tokens = decryptTokenPayload(stored?.encryptedTokens) || {};

      if (fam === 'facebook' && existing.targetCommentId) {
        outcome = await executeRealToolAction({
          toolKey: 'fb_reply_comment',
          args: { commentId: existing.targetCommentId, commentText: existing.replyText },
          user,
          agentId: existing.agentId,
          allConnections,
          platformConfigsByConnId,
          sourceConnection: sourceConn,
          targetCommentId: existing.targetCommentId,
          allowedConnIds: null,
          deniedConnIds: new Set(),
          permittedDocsText: '',
          sourceChannelLabel: existing.connectionLabel || 'Facebook',
          dryRun: false,
        });
      } else if (fam === 'facebook' && existing.targetRecipientId) {
        outcome = await executeRealToolAction({
          toolKey: 'fb_reply_messenger',
          args: { message: existing.replyText },
          user,
          agentId: existing.agentId,
          allConnections,
          platformConfigsByConnId,
          sourceConnection: sourceConn,
          targetRecipientId: existing.targetRecipientId,
          allowedConnIds: null,
          deniedConnIds: new Set(),
          permittedDocsText: '',
          sourceChannelLabel: existing.connectionLabel || 'Facebook',
          dryRun: false,
        });
      } else if (fam === 'instagram' && existing.targetRecipientId) {
        outcome = await executeRealToolAction({
          toolKey: 'ig_reply_dm',
          args: { message: existing.replyText },
          user,
          agentId: existing.agentId,
          allConnections,
          platformConfigsByConnId,
          sourceConnection: sourceConn,
          targetRecipientId: existing.targetRecipientId,
          allowedConnIds: null,
          deniedConnIds: new Set(),
          permittedDocsText: '',
          sourceChannelLabel: existing.connectionLabel || 'Instagram',
          dryRun: false,
        });
      } else if (fam === 'zalo' && existing.targetRecipientId && stored) {
        const z = await sendZaloCustomerMessage({
          connectionId: stored.id,
          tokenBundle: tokens,
          userId: existing.targetRecipientId,
          text: existing.replyText,
        });
        succeeded = z.ok;
        outcome = z.ok ? 'Đã gửi tin nhắn Zalo OA thành công.' : `Zalo từ chối gửi: ${z.message}`;
      } else if (fam === 'telegram' && existing.targetRecipientId) {
        outcome = await executeRealToolAction({
          toolKey: 'tg_reply_chat',
          args: { message: existing.replyText },
          user,
          agentId: existing.agentId,
          allConnections,
          platformConfigsByConnId,
          sourceConnection: sourceConn,
          targetRecipientId: existing.targetRecipientId,
          allowedConnIds: null,
          deniedConnIds: new Set(),
          permittedDocsText: '',
          sourceChannelLabel: existing.connectionLabel || 'Telegram',
          dryRun: false,
        });
      } else {
        outcome = 'Đã đánh dấu duyệt bản nháp (kênh không có recipientId để phát tự động).';
      }
    } else {
      outcome = 'Đã phê duyệt yêu cầu.';
    }
  } catch (err) {
    succeeded = false;
    outcome = err instanceof Error ? err.message : 'Lỗi không xác định khi thực thi yêu cầu duyệt.';
  }

  const now = new Date().toISOString();
  const nextStatus: PendingApprovalDoc['status'] = succeeded ? 'approved_executed' : 'failed';
  await col.updateOne(
    { userId, id: approvalId },
    { $set: { status: nextStatus, executionResult: outcome, resolvedAt: now } }
  );

  await recordSocialAutomationEvent({
    userId,
    connectionId: existing.connectionId || 'internal',
    agentId: existing.agentId,
    platformName: existing.connectionLabel || 'Hàng đợi duyệt',
    kind: existing.kind === 'scheduled_post' ? 'auto_post' : 'scheduled_task',
    incomingText: `[Duyệt ${existing.id}] ${existing.title}`,
    outputText: outcome,
    provider: 'human-approval',
    status: succeeded ? 'success' : 'failed',
    errorMessage: succeeded ? undefined : outcome,
  });

  const updated = await col.findOne({ userId, id: approvalId });
  return { ok: succeeded, outcome, approval: updated ? stripMongoId(updated) : null };
}
