import { getDb } from '@/lib/mongodb';
import {
  findActiveTemplateForConnection,
  getStoredConnectionWithTokens,
  listUserConnections,
  recordSocialAutomationEvent,
} from '@/lib/cmsStore';
import type { WorkflowPlatformNodeConfig } from '@/lib/governance';
import { findUserById } from '@/lib/saasStore';
import { decryptTokenPayload } from '@/lib/platformOAuth';
import {
  loadConversationContext,
  type ConversationThreadDoc,
} from '@/lib/conversationMemory';
import { callDeepSIM1 } from '@/lib/aiEngine';
import { sendTelegramMessage } from '@/lib/telegramApi';
import { sendZaloCustomerMessage } from '@/lib/zaloOaApi';
import { executeRealToolAction } from '@/lib/toolExecutor';

const FOLLOWUP_MIN_IDLE_MS = 2 * 60 * 60 * 1000; // 2 hours
const META_WINDOW_MAX_MS = 23 * 60 * 60 * 1000; // strictly inside 24h Meta/IG policy window
const ZALO_WINDOW_MAX_MS = 46 * 60 * 60 * 1000; // strictly inside 48h Zalo OA window

/**
 * AG-07 Proactive Follow-up Worker:
 * Detects idle customers (consulting / collecting_info) who haven't replied for >= 2h
 * while strictly honoring platform anti-spam messaging windows (24h FB/IG, 48h Zalo).
 * Stops immediately once customer replies or after followUpSentAt is marked.
 */
export async function runAg07IdleFollowups(maxPerRun = 10): Promise<{
  checked: number;
  sent: number;
  skipped: number;
}> {
  const db = await getDb();
  const threadsCol = db.collection<ConversationThreadDoc>('conversation_threads');
  const nowMs = Date.now();
  const minCutoffIso = new Date(nowMs - FOLLOWUP_MIN_IDLE_MS).toISOString();
  const maxCutoffIso = new Date(nowMs - ZALO_WINDOW_MAX_MS).toISOString();

  const candidates = await threadsCol
    .find({
      stage: { $in: ['consulting', 'collecting_info'] },
      pausedByEscalation: { $ne: true },
      lastAgentReplyAt: { $lte: minCutoffIso, $gte: maxCutoffIso },
      $or: [{ followUpSentAt: { $exists: false } }, { followUpSentAt: undefined }],
    })
    .sort({ lastAgentReplyAt: 1 })
    .limit(maxPerRun)
    .toArray();

  let sent = 0;
  let skipped = 0;

  for (const t of candidates) {
    const lastCustMs = t.lastCustomerMessageAt ? new Date(t.lastCustomerMessageAt).getTime() : 0;
    const windowMs =
      t.channelFamily === 'zalo' ? ZALO_WINDOW_MAX_MS : META_WINDOW_MAX_MS;
    if (!lastCustMs || nowMs - lastCustMs > windowMs) {
      skipped++;
      continue;
    }

    const activeTpl = await findActiveTemplateForConnection(t.userId, t.connectionId);
    if (!activeTpl || !activeTpl.nodes.some((n) => n.kind === 'agent' && n.refId === 'AG-07')) {
      skipped++;
      continue;
    }

    const conn = await getStoredConnectionWithTokens({
      userId: t.userId,
      connectionId: t.connectionId,
    });
    const user = await findUserById(t.userId);
    if (!conn || conn.status !== 'connected' || conn.isPaused || !user || user.status !== 'active') {
      skipped++;
      continue;
    }

    const ctx = await loadConversationContext({
      userId: t.userId,
      connectionId: t.connectionId,
      channelFamily: t.channelFamily,
      customerId: t.customerId,
      customerName: t.customerName,
    });
    if (ctx.isPausedByHuman) {
      skipped++;
      continue;
    }

    const m1 = await callDeepSIM1({
      messages: [
        {
          role: 'system',
          content:
            'Bạn là AG-07 (Nhân viên bám đuổi khách hỏi chưa chốt) của "' +
            user.businessName +
            '". Hãy viết MỘT tin nhắn nhắc nhẹ tối đa 2 câu ấm áp bằng tiếng Việt, nhắc đúng nhu cầu/sản phẩm khách quan tâm, tuyệt đối không ép mua hay spam.',
        },
        {
          role: 'user',
          content: `Tên khách: ${ctx.slots.customerName || 'bạn'}\nSản phẩm quan tâm: ${ctx.slots.productInterest || 'chưa rõ'}\nTóm tắt hội thoại: ${ctx.rollingSummary || 'Khách đã hỏi thông tin nhưng chưa phản hồi lại.'}`,
        },
      ],
      reasoningMode: 'instruct',
      taskTier: 'background',
      maxTokens: 2048,
      temperature: 0.45,
    });
    const followUpText = m1.ok && m1.content ? m1.content.trim() : '';
    if (!followUpText) {
      skipped++;
      continue;
    }

    const tokens = decryptTokenPayload(conn.encryptedTokens) || {};
    let delivered = false;

    if (t.channelFamily === 'telegram' && typeof tokens.botToken === 'string') {
      const r = await sendTelegramMessage({
        botToken: tokens.botToken,
        chatId: t.customerId,
        text: followUpText,
      });
      delivered = r.ok;
    } else if (t.channelFamily === 'zalo' && typeof tokens.accessToken === 'string') {
      const r = await sendZaloCustomerMessage({
        userId: t.customerId,
        text: followUpText,
        connectionId: conn.id,
        tokenBundle: tokens,
      });
      delivered = r.ok;
    } else if (t.channelFamily === 'facebook' && typeof tokens.pageAccessToken === 'string') {
      const pageId = conn.platformId || '';
      const r = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/messages?access_token=${encodeURIComponent(tokens.pageAccessToken)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipient: { id: t.customerId },
            messaging_type: 'RESPONSE',
            message: { text: followUpText },
          }),
        }
      );
      delivered = r.ok;
    } else if (t.channelFamily === 'instagram' && typeof tokens.accessToken === 'string') {
      const host = tokens.apiHost === 'graph.facebook.com' ? 'graph.facebook.com' : 'graph.instagram.com';
      const r = await fetch(`https://${host}/v21.0/me/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokens.accessToken}`,
        },
        body: JSON.stringify({
          recipient: { id: t.customerId },
          message: { text: followUpText },
        }),
      });
      delivered = r.ok;
    }

    if (delivered) {
      await threadsCol.updateOne(
        { id: t.id },
        { $set: { followUpSentAt: new Date().toISOString(), updatedAt: new Date().toISOString() } }
      );
      await recordSocialAutomationEvent({
        userId: user.id,
        connectionId: conn.id,
        agentId: 'AG-07',
        platformName: conn.accountLabel,
        kind: 'scheduled_task',
        incomingText: `[AG-07 tự nhắc khách im lặng > 2h: ${ctx.slots.customerName || t.customerId}]`,
        outputText: followUpText,
        provider: 'deepsi-m1',
        status: 'success',
      });
      sent++;
    } else {
      skipped++;
    }
  }

  return { checked: candidates.length, sent, skipped };
}

/**
 * AG-10 Background CRM Sync Worker:
 * Extracts newly updated conversation threads (with captured phone / productInterest)
 * into connected Google Sheets CRM without slowing down live chat responses.
 */
export async function runAg10CrmSync(maxPerRun = 10): Promise<{
  checked: number;
  synced: number;
}> {
  const db = await getDb();
  const threadsCol = db.collection<ConversationThreadDoc>('conversation_threads');
  const recentCutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const docs = await threadsCol
    .find({
      updatedAt: { $gte: recentCutoffIso },
      $or: [{ phoneEnc: { $exists: true } }, { productInterest: { $exists: true } }],
    })
    .sort({ updatedAt: -1 })
    .limit(maxPerRun)
    .toArray();

  let synced = 0;
  for (const t of docs) {
    const activeTpl = await findActiveTemplateForConnection(t.userId, t.connectionId);
    if (!activeTpl || !activeTpl.nodes.some((n) => n.kind === 'agent' && n.refId === 'AG-10')) {
      continue;
    }
    const alreadySyncedMs = t.tags?.includes('crm_synced') ? 1 : 0;
    if (alreadySyncedMs) continue;

    const user = await findUserById(t.userId);
    if (!user || user.status !== 'active') continue;

    const ctx = await loadConversationContext({
      userId: t.userId,
      connectionId: t.connectionId,
      channelFamily: t.channelFamily,
      customerId: t.customerId,
      customerName: t.customerName,
    });
    if (!ctx.slots.phone && !ctx.slots.productInterest) continue;

    const allConnections = await listUserConnections(t.userId);
    const platformConfigsByConnId = new Map<string, WorkflowPlatformNodeConfig>();
    for (const n of activeTpl.nodes) {
      if (n.kind === 'platform' && n.platformConfig) {
        platformConfigsByConnId.set(n.refId, n.platformConfig);
      }
    }
    const sourceConn = allConnections.find((c) => c.id === t.connectionId) || null;
    const outcome = await executeRealToolAction({
      user,
      agentId: 'AG-10',
      toolKey: 'sheets_append_order',
      args: {
        customerName: ctx.slots.customerName || t.customerId,
        phone: ctx.slots.phone || '',
        address: ctx.slots.address || '',
        productOrNote: `[${t.channelFamily.toUpperCase()}] ${ctx.slots.productInterest || ''} (${t.stage})`.trim(),
      },
      allConnections,
      platformConfigsByConnId,
      sourceConnection: sourceConn,
      targetRecipientId: t.customerId,
      customerName: ctx.slots.customerName,
      sourceChannelFamily: t.channelFamily,
      sourceChannelLabel: sourceConn?.accountLabel || t.channelFamily,
      allowedConnIds: null,
      deniedConnIds: new Set(),
      permittedDocsText: '',
      dryRun: false,
    });

    if (outcome && !outcome.includes('Chưa có') && !outcome.includes('Bị chặn')) {
      await threadsCol.updateOne(
        { id: t.id },
        { $addToSet: { tags: 'crm_synced' }, $set: { updatedAt: new Date().toISOString() } }
      );
      synced++;
    }
  }

  return { checked: docs.length, synced };
}
