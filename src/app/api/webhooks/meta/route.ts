import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  findActiveTemplateForConnection,
  getAgentPolicy,
  getStoredConnectionWithTokens,
  listAgentRoles,
  recordSocialAutomationEvent,
} from '@/lib/cmsStore';
import {
  isWithinOperatingSchedule,
  maskSensitivePii,
} from '@/lib/governance';
import { decryptTokenPayload } from '@/lib/platformOAuth';
import { findUserById, updateUser } from '@/lib/saasStore';
import { generateCustomerReply, type AIGuardrailContext } from '@/lib/aiEngine';

function verifyMetaSignature(rawBody: string, signatureHeader: string | null): boolean {
  const appSecret = process.env.FACEBOOK_APP_SECRET?.trim();
  if (!appSecret) return true;
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = `sha256=${crypto
    .createHmac('sha256', appSecret)
    .update(rawBody, 'utf8')
    .digest('hex')}`;
  const bufA = Buffer.from(signatureHeader);
  const bufB = Buffer.from(expected);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Meta Webhook Verification Handshake (GET)
export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');

  const expectedToken = process.env.META_WEBHOOK_VERIFY_TOKEN || 'deepsi_meta_verify_2026';

  if (mode === 'subscribe' && token === expectedToken && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}

// Meta Webhook Event Receiver (POST): Messenger DMs & Page Comments with real governance enforcement
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-hub-signature-256');

  if (!verifyMetaSignature(rawBody, signature)) {
    return NextResponse.json({ error: 'Invalid Meta signature' }, { status: 401 });
  }

  try {
    const payload = JSON.parse(rawBody);
    if (payload.object !== 'page' || !Array.isArray(payload.entry)) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const allRoles = await listAgentRoles();

    for (const entry of payload.entry) {
      const pageId = String(entry.id || '');
      if (!pageId) continue;

      const conn = await getStoredConnectionWithTokens({ providerAccountId: pageId });
      if (!conn || conn.status !== 'connected') continue;

      const tokens = decryptTokenPayload(conn.encryptedTokens);
      const pageAccessToken =
        typeof tokens?.pageAccessToken === 'string' ? tokens.pageAccessToken : '';
      if (!pageAccessToken) continue;

      const user = await findUserById(conn.userId);
      if (!user || user.status !== 'active') continue;

      // Enforce Free plan monthly token quota (1B tokens/month)
      if (
        user.monthlyTokenLimit !== null &&
        user.tokensUsedThisMonth >= user.monthlyTokenLimit
      ) {
        await recordSocialAutomationEvent({
          userId: user.id,
          connectionId: conn.id,
          platformName: conn.accountLabel,
          kind: 'messenger_reply',
          outputText:
            '[Hết hạn mức 1B token gói Free] Vui lòng nâng cấp lên gói Mythos để tiếp tục vận hành 24/7 không giới hạn.',
          provider: 'quota-guard',
          status: 'skipped_by_policy',
        });
        continue;
      }

      // 1. Check if a running Workflow Template is explicitly scoped to this Fanpage connection!
      const activeTemplate = await findActiveTemplateForConnection(user.id, conn.id);
      const templateAgentIds = activeTemplate
        ? activeTemplate.nodes.filter((n) => n.kind === 'agent').map((n) => n.refId)
        : [];

      // Resolve primary assigned AI Agent & its governance policy (Template agents take priority!)
      const candidateAgentIds =
        templateAgentIds.length > 0 ? templateAgentIds : conn.assignedAgentIds;
      const primaryAgentId =
        candidateAgentIds.find((id) => user.activeAgentIds.includes(id)) || candidateAgentIds[0];
      const primaryRole = primaryAgentId
        ? allRoles.find((r) => r.id === primaryAgentId)
        : undefined;
      const agentPolicy = primaryRole ? await getAgentPolicy(user.id, primaryRole) : null;

      // Resolve permitted SOP doc IDs:
      // - If active Template explicitly selects SOP docs, use Template's SOP scope (strict brand isolation!)
      // - Otherwise intersect Channel DataPolicy and Agent Policy
      let allowedDocIds: string[] | null = null;
      if (activeTemplate && activeTemplate.docScopeMode === 'selected') {
        allowedDocIds = activeTemplate.allowedDocIds || [];
      } else {
        const chDocs =
          conn.dataPolicy?.docAccessMode === 'selected' ? conn.dataPolicy.allowedDocIds : null;
        const agDocs =
          agentPolicy?.docAccessMode === 'selected' ? agentPolicy.allowedDocIds : null;
        allowedDocIds =
          chDocs && agDocs
            ? chDocs.filter((id) => agDocs.includes(id))
            : chDocs ?? agDocs ?? null;
      }

      const guardrails: AIGuardrailContext = {
        allowedDocIds,
        allowedActions: agentPolicy?.allowedActions.filter((a) => a.enabled).map((a) => a.label),
        forbiddenRules: agentPolicy?.forbiddenRules.filter((r) => r.enabled).map((r) => r.label),
        customPersonaNote: [
          activeTemplate ? `Đang chạy theo kịch bản: "${activeTemplate.name}".` : '',
          agentPolicy?.customPersonaNote || '',
        ]
          .filter(Boolean)
          .join('\n'),
      };

      const maskLogs = conn.dataPolicy?.maskPiiInLogs !== false;
      const formatLogText = (t: string) => (maskLogs ? maskSensitivePii(t) : t);
      const effectiveSchedule = activeTemplate?.operatingSchedule || conn.operatingSchedule;
      const withinSchedule = isWithinOperatingSchedule(effectiveSchedule);
      const draftOnly =
        conn.approvalMode === 'draft-approval' || agentPolicy?.autonomyMode === 'draft-only';
      const agentCanReply =
        !agentPolicy || (agentPolicy.channelAccess[conn.id] || 'reply') !== 'read';

      // 1. Handle Messenger Incoming DMs
      if (Array.isArray(entry.messaging)) {
        for (const msgEvent of entry.messaging) {
          const senderId = msgEvent?.sender?.id ? String(msgEvent.sender.id) : '';
          const text = msgEvent?.message?.text ? String(msgEvent.message.text).trim() : '';
          const isEcho = Boolean(msgEvent?.message?.is_echo);

          if (!senderId || !text || isEcho || senderId === pageId) continue;

          // Enforce channel pause, operating hours, and messenger reply permission
          const dmAllowed =
            !conn.isPaused &&
            withinSchedule &&
            conn.channelPermissions?.auto_reply_messenger !== false &&
            agentCanReply;

          if (!dmAllowed) {
            const reason = conn.isPaused
              ? 'Kênh đang Tạm dừng'
              : !withinSchedule
                ? 'Ngoài khung giờ hoạt động đã cấu hình'
                : !agentCanReply
                  ? 'Nhân sự phụ trách chỉ có quyền Đọc trên kênh này'
                  : 'Quyền tự động trả lời Messenger đang tắt';
            await recordSocialAutomationEvent({
              userId: user.id,
              connectionId: conn.id,
              agentId: primaryAgentId,
              platformName: conn.accountLabel,
              kind: 'messenger_reply',
              incomingText: formatLogText(text),
              outputText: `[Bỏ qua theo cấu hình quyền] ${reason}`,
              provider: 'policy-guard',
              status: 'skipped_by_policy',
            });
            continue;
          }

          const aiReply = await generateCustomerReply({
            user,
            incomingText: text,
            channelName: conn.accountLabel || 'Facebook Messenger',
            isComment: false,
            guardrails,
          });

          if (draftOnly) {
            await recordSocialAutomationEvent({
              userId: user.id,
              connectionId: conn.id,
              agentId: primaryAgentId,
              platformName: conn.accountLabel,
              kind: 'messenger_reply',
              incomingText: formatLogText(text),
              outputText: aiReply.text,
              provider: aiReply.provider,
              status: 'draft_pending',
            });
            continue;
          }

          const sendRes = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/messages?access_token=${encodeURIComponent(pageAccessToken)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                recipient: { id: senderId },
                messaging_type: 'RESPONSE',
                message: { text: aiReply.text },
              }),
            }
          );

          const sendJson = await sendRes.json().catch(() => ({}));
          await recordSocialAutomationEvent({
            userId: user.id,
            connectionId: conn.id,
            agentId: primaryAgentId,
            platformName: conn.accountLabel,
            kind: 'messenger_reply',
            incomingText: formatLogText(text),
            outputText: aiReply.text,
            externalId: sendJson?.message_id ? String(sendJson.message_id) : undefined,
            provider: aiReply.provider,
            status: sendRes.ok ? 'success' : 'failed',
            errorMessage: sendRes.ok ? undefined : sendJson?.error?.message,
          });

          if (sendRes.ok) {
            await updateUser(user.id, (u) => ({
              ...u,
              tokensUsedThisMonth: u.tokensUsedThisMonth + aiReply.tokensEstimated,
            }));
          }
        }
      }

      // 2. Handle Fanpage Post Comments (feed webhook)
      if (Array.isArray(entry.changes)) {
        for (const change of entry.changes) {
          if (change?.field !== 'feed') continue;
          const val = change.value || {};
          if (val.item !== 'comment' || val.verb !== 'add') continue;
          const commentId = val.comment_id ? String(val.comment_id) : '';
          const commentText = val.message ? String(val.message).trim() : '';
          const fromId = val.from?.id ? String(val.from.id) : '';

          if (!commentId || !commentText || fromId === pageId) continue;

          const commentAllowed =
            !conn.isPaused &&
            withinSchedule &&
            conn.channelPermissions?.auto_reply_comment !== false &&
            agentCanReply;

          if (!commentAllowed) {
            const reason = conn.isPaused
              ? 'Kênh đang Tạm dừng'
              : !withinSchedule
                ? 'Ngoài khung giờ hoạt động đã cấu hình'
                : 'Quyền tự động trả lời bình luận đang tắt';
            await recordSocialAutomationEvent({
              userId: user.id,
              connectionId: conn.id,
              agentId: primaryAgentId,
              platformName: conn.accountLabel,
              kind: 'comment_reply',
              incomingText: formatLogText(commentText),
              outputText: `[Bỏ qua theo cấu hình quyền] ${reason}`,
              provider: 'policy-guard',
              status: 'skipped_by_policy',
            });
            continue;
          }

          const aiReply = await generateCustomerReply({
            user,
            incomingText: commentText,
            channelName: conn.accountLabel || 'Facebook Fanpage',
            isComment: true,
            guardrails,
          });

          if (draftOnly) {
            await recordSocialAutomationEvent({
              userId: user.id,
              connectionId: conn.id,
              agentId: primaryAgentId,
              platformName: conn.accountLabel,
              kind: 'comment_reply',
              incomingText: formatLogText(commentText),
              outputText: aiReply.text,
              provider: aiReply.provider,
              status: 'draft_pending',
            });
            continue;
          }

          const replyRes = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(commentId)}/comments`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({
                message: aiReply.text,
                access_token: pageAccessToken,
              }),
            }
          );

          const replyJson = await replyRes.json().catch(() => ({}));
          await recordSocialAutomationEvent({
            userId: user.id,
            connectionId: conn.id,
            agentId: primaryAgentId,
            platformName: conn.accountLabel,
            kind: 'comment_reply',
            incomingText: formatLogText(commentText),
            outputText: aiReply.text,
            externalId: replyJson?.id ? String(replyJson.id) : undefined,
            provider: aiReply.provider,
            status: replyRes.ok ? 'success' : 'failed',
            errorMessage: replyRes.ok ? undefined : replyJson?.error?.message,
          });

          if (replyRes.ok) {
            await updateUser(user.id, (u) => ({
              ...u,
              tokensUsedThisMonth: u.tokensUsedThisMonth + aiReply.tokensEstimated,
            }));
          }
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[DeepSI Meta Webhook]', err);
    return NextResponse.json({ error: 'Webhook processing error' }, { status: 500 });
  }
}
