import crypto from 'node:crypto';
import { after, NextResponse } from 'next/server';
import {
  claimWebhookEventOnce,
  getAgentPolicy,
  listAgentRoles,
  recordSocialAutomationEvent,
  resolveWebhookConnection,
} from '@/lib/cmsStore';
import {
  isWithinOperatingSchedule,
  maskSensitivePii,
} from '@/lib/governance';
import { decryptTokenPayload } from '@/lib/platformOAuth';
import { findUserById, updateUser } from '@/lib/saasStore';
import { runAgenticWorkflow } from '@/lib/agentOrchestrator';
import { ingestIncomingAttachments, inferAttachmentKind } from '@/lib/mediaIngestion';
import { createPendingApproval } from '@/lib/approvals';

export const maxDuration = 60;

const metaNameCache = new Map<string, { name: string; ts: number }>();

async function resolveMetaSenderName(input: {
  senderId: string;
  pageId?: string;
  accessToken: string;
  graphHost?: string;
  isInstagram?: boolean;
}): Promise<string> {
  const cacheKey = `${input.isInstagram ? 'ig' : 'fb'}:${input.senderId}`;
  const cached = metaNameCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 6 * 60 * 60 * 1000) {
    return cached.name;
  }

  const host = input.graphHost || 'graph.facebook.com';
  const fallback = `Khách #${input.senderId.slice(-4)}`;

  try {
    // 1. Direct PSID / IG user profile lookup
    const fields = input.isInstagram ? 'name,username' : 'first_name,last_name,name';
    const profileRes = await fetch(
      `https://${host}/v21.0/${encodeURIComponent(input.senderId)}?fields=${fields}&access_token=${encodeURIComponent(input.accessToken)}`,
      { signal: AbortSignal.timeout(2500) }
    );
    if (profileRes.ok) {
      const p = await profileRes.json().catch(() => ({}));
      const fullName =
        (typeof p.name === 'string' && p.name.trim()) ||
        [p.first_name, p.last_name].filter((x): x is string => typeof x === 'string' && x.trim().length > 0).join(' ').trim() ||
        (typeof p.username === 'string' && p.username.trim() ? `@${p.username.trim()}` : '');
      if (fullName) {
        metaNameCache.set(cacheKey, { name: fullName, ts: Date.now() });
        return fullName;
      }
    }

    // 2. Fallback for Facebook Messenger: query conversations filtered by user_id to read participant.name
    if (!input.isInstagram && input.pageId) {
      const convRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(input.pageId)}/conversations?user_id=${encodeURIComponent(input.senderId)}&fields=participants&access_token=${encodeURIComponent(input.accessToken)}`,
        { signal: AbortSignal.timeout(2500) }
      );
      if (convRes.ok) {
        const cj = await convRes.json().catch(() => ({}));
        const participants: Array<{ id?: string; name?: string }> =
          cj?.data?.[0]?.participants?.data || [];
        const matched = participants.find((pt) => String(pt.id) === input.senderId && pt.name);
        if (matched?.name) {
          metaNameCache.set(cacheKey, { name: matched.name.trim(), ts: Date.now() });
          return matched.name.trim();
        }
      }
    }
  } catch {
    // Graceful fallback if Meta profile fetch times out
  }

  return fallback;
}

function verifyMetaSignature(rawBody: string, signatureHeader: string | null): boolean {
  const secrets = [
    process.env.FACEBOOK_APP_SECRET?.trim(),
    process.env.INSTAGRAM_APP_SECRET?.trim(),
  ].filter((s): s is string => Boolean(s));
  if (secrets.length === 0) return true;
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const bufA = Buffer.from(signatureHeader);
  return secrets.some((secret) => {
    const expected = `sha256=${crypto
      .createHmac('sha256', secret)
      .update(rawBody, 'utf8')
      .digest('hex')}`;
    const bufB = Buffer.from(expected);
    return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
  });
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
    if (
      (payload.object !== 'page' && payload.object !== 'instagram') ||
      !Array.isArray(payload.entry)
    ) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const processMetaPayload = async () => {
      const allRoles = await listAgentRoles();

    // ==================== INSTAGRAM WEBHOOK (DM + COMMENT + COMMENT-TO-DM) ====================
    if (payload.object === 'instagram') {
      for (const entry of payload.entry) {
        const igAccountId = String(entry.id || '');
        if (!igAccountId) continue;

        const resolvedIg = await resolveWebhookConnection(igAccountId);
        const conn = resolvedIg?.connection || null;
        if (!conn || conn.status !== 'connected') continue;

        const tokens = decryptTokenPayload(conn.encryptedTokens);
        const igAccessToken =
          typeof tokens?.accessToken === 'string' ? tokens.accessToken : '';
        if (!igAccessToken) continue;
        const igGraphHost =
          tokens?.apiHost === 'graph.facebook.com' ? 'graph.facebook.com' : 'graph.instagram.com';

        const user = await findUserById(conn.userId);
        if (!user || user.status !== 'active') continue;

        if (user.monthlyTokenLimit !== null && user.tokensUsedThisMonth >= user.monthlyTokenLimit) {
          await recordSocialAutomationEvent({
            userId: user.id,
            connectionId: conn.id,
            platformName: conn.accountLabel,
            kind: 'messenger_reply',
            outputText: '[Hết hạn mức 1B token gói Free] Nâng cấp Mythos để tiếp tục chạy Instagram 24/7.',
            provider: 'quota-guard',
            status: 'skipped_by_policy',
          });
          continue;
        }

        const activeTemplate = resolvedIg?.activeTemplate || null;
        const igPlatformCfg = activeTemplate?.nodes.find(
          (n) => n.kind === 'platform' && (n.refId === conn.id || n.refId === conn.platformId)
        )?.platformConfig;
        const templateAgentIds = activeTemplate
          ? activeTemplate.nodes.filter((n) => n.kind === 'agent').map((n) => n.refId)
          : [];
        const candidateAgentIds =
          templateAgentIds.length > 0 ? templateAgentIds : conn.assignedAgentIds;
        const primaryAgentId =
          candidateAgentIds.find((id) => user.activeAgentIds.includes(id)) || candidateAgentIds[0];
        const primaryRole = primaryAgentId
          ? allRoles.find((r) => r.id === primaryAgentId)
          : undefined;
        const agentPolicy = primaryRole ? await getAgentPolicy(user.id, primaryRole) : null;

        const maskLogs = conn.dataPolicy?.maskPiiInLogs !== false;
        const formatLogText = (t: string) => (maskLogs ? maskSensitivePii(t) : t);
        const withinSchedule = isWithinOperatingSchedule(
          activeTemplate?.operatingSchedule || conn.operatingSchedule
        );
        const draftOnly =
          conn.approvalMode === 'draft-approval' || agentPolicy?.autonomyMode === 'draft-only';
        const agentCanReply =
          !agentPolicy || (agentPolicy.channelAccess[conn.id] || 'reply') !== 'read';

        // 1. Instagram Direct Messages (24h window)
        if (Array.isArray(entry.messaging)) {
          for (const msgEvent of entry.messaging) {
            const senderId = msgEvent?.sender?.id ? String(msgEvent.sender.id) : '';
            const mid = msgEvent?.message?.mid ? String(msgEvent.message.mid) : '';
            const msgTs = typeof msgEvent?.timestamp === 'number' ? msgEvent.timestamp : 0;
            const rawText = msgEvent?.message?.text ? String(msgEvent.message.text).trim() : '';
            const rawIgAtts: Array<{ type?: string; payload?: { url?: string } }> = Array.isArray(
              msgEvent?.message?.attachments
            )
              ? msgEvent.message.attachments
              : [];
            const isEcho = Boolean(msgEvent?.message?.is_echo);
            if (!senderId || (!rawText && rawIgAtts.length === 0) || isEcho || senderId === igAccountId) continue;
            if (msgTs > 0 && Date.now() - msgTs > 2 * 60 * 1000) continue;
            if (mid && !(await claimWebhookEventOnce(`ig-dm:${mid}`))) continue;
            const dedupKey = rawText.toLowerCase() || rawIgAtts.map((a) => a.type || 'media').join(',');
            const igCoolHash = crypto
              .createHash('sha1')
              .update(`${igAccountId}:${senderId}:${dedupKey}`)
              .digest('hex')
              .slice(0, 16);
            if (!(await claimWebhookEventOnce(`ig-cool:${igCoolHash}:${Math.floor(Date.now() / 60_000)}`))) continue;
            const mediaResult =
              rawIgAtts.length > 0
                ? await ingestIncomingAttachments(
                    rawIgAtts.map((a) => ({
                      kind:
                        a.type === 'image'
                          ? 'image'
                          : a.type === 'audio'
                            ? 'audio'
                            : a.type === 'video' || a.type === 'ig_reel'
                              ? 'video'
                              : inferAttachmentKind(undefined, a.type),
                      url: a.payload?.url,
                      name: a.type || 'instagram-media',
                      sourcePlatform: 'Instagram DM',
                    })),
                    { maxAttachments: 3 }
                  )
                : null;
            const text = [
              rawText || (rawIgAtts.length > 0 ? `[Khách gửi ${rawIgAtts.map((a) => a.type || 'tệp').join(', ')}]` : ''),
              mediaResult?.summaryText || '',
            ]
              .filter(Boolean)
              .join('\n\n');

            if (!activeTemplate) {
              await recordSocialAutomationEvent({
                userId: user.id,
                connectionId: conn.id,
                platformName: conn.accountLabel,
                kind: 'messenger_reply',
                incomingText: formatLogText(text),
                outputText:
                  '[Đã dừng] Không có Quy trình phối hợp nào đang BẬT cho kênh này (vào Bước 4 · Vận hành để bật chạy).',
                provider: 'policy-guard',
                status: 'skipped_by_policy',
              });
              continue;
            }

            const dmAllowed =
              !conn.isPaused &&
              withinSchedule &&
              conn.channelPermissions?.auto_reply_dm !== false &&
              igPlatformCfg?.allowReplyDm !== false &&
              agentCanReply;

            if (!dmAllowed) {
              await recordSocialAutomationEvent({
                userId: user.id,
                connectionId: conn.id,
                agentId: primaryAgentId,
                platformName: conn.accountLabel,
                kind: 'messenger_reply',
                incomingText: formatLogText(text),
                outputText: '[Bỏ qua theo cấu hình quyền Instagram DM]',
                provider: 'policy-guard',
                status: 'skipped_by_policy',
              });
              continue;
            }

            const igCustomerName = await resolveMetaSenderName({
              senderId,
              accessToken: igAccessToken,
              graphHost: igGraphHost,
              isInstagram: true,
            });
            const orch = await runAgenticWorkflow({
              user,
              connection: conn,
              incomingText: text,
              isComment: false,
              targetRecipientId: senderId,
              customerName: igCustomerName,
              templateOverride: activeTemplate,
              dryRun: draftOnly,
              webhookAutoDeliversReply: true,
              autoCompact: true,
              mediaParts: mediaResult?.activeTurnParts,
              mediaCount: mediaResult?.mediaCount,
              mediaTokensEstimate: mediaResult?.mediaTokensEstimate,
              sensitiveMediaWarning: mediaResult?.sensitiveWarning,
            });
            if (orch.skippedByHumanPause) continue;
            const aiReply = {
              text: orch.replyText,
              provider: orch.provider,
              tokensEstimated: 0,
            };

            if (draftOnly || orch.effectiveApprovalMode === 'draft-approval') {
              await createPendingApproval({
                userId: user.id,
                kind: 'draft_reply',
                title: `Nháp trả lời Instagram DM (${conn.accountLabel})`,
                summary: `Khách: ${formatLogText(text)}\n\nAI đề xuất:\n${aiReply.text}`,
                agentId: orch.finalAgentId || primaryAgentId || 'AG-01',
                agentTitle: orch.finalAgentTitle,
                connectionId: conn.id,
                connectionLabel: conn.accountLabel,
                platformFamily: 'instagram',
                replyText: aiReply.text,
                targetRecipientId: senderId,
                templateId: activeTemplate?.id,
              });
              await recordSocialAutomationEvent({
                userId: user.id,
                connectionId: conn.id,
                agentId: orch.finalAgentId || primaryAgentId,
                platformName: conn.accountLabel,
                kind: 'messenger_reply',
                incomingText: formatLogText(text),
                outputText: aiReply.text,
                provider: aiReply.provider,
                status: 'draft_pending',
              });
              continue;
            }

            const sendRes = await fetch(`https://${igGraphHost}/v21.0/me/messages`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${igAccessToken}`,
              },
              body: JSON.stringify({
                recipient: { id: senderId },
                message: { text: aiReply.text },
              }),
            });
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

        // 2. Instagram Comments & Comment-to-DM (7-day Private Reply)
        if (Array.isArray(entry.changes)) {
          for (const change of entry.changes) {
            if (change?.field !== 'comments') continue;
            const val = change.value || {};
            const commentId = val.id ? String(val.id) : '';
            const commentText = val.text ? String(val.text).trim() : '';
            const fromId = val.from?.id ? String(val.from.id) : '';
            if (!commentId || !commentText || fromId === igAccountId) continue;
            if (!(await claimWebhookEventOnce(`ig-cmt:${commentId}`))) continue;

            if (!activeTemplate) {
              await recordSocialAutomationEvent({
                userId: user.id,
                connectionId: conn.id,
                platformName: conn.accountLabel,
                kind: 'comment_reply',
                incomingText: formatLogText(commentText),
                outputText:
                  '[Đã dừng] Không có Quy trình phối hợp nào đang BẬT cho kênh này (vào Bước 4 · Vận hành để bật chạy).',
                provider: 'policy-guard',
                status: 'skipped_by_policy',
              });
              continue;
            }

            const canPublicReply =
              !conn.isPaused &&
              withinSchedule &&
              conn.channelPermissions?.auto_reply_comment !== false &&
              igPlatformCfg?.allowReplyComment !== false &&
              agentCanReply;
            const canCommentToDm =
              !conn.isPaused &&
              withinSchedule &&
              conn.channelPermissions?.comment_to_dm !== false &&
              igPlatformCfg?.allowCommentToDm !== false &&
              agentCanReply;

            if (!canPublicReply && !canCommentToDm) continue;

            const igCommenterName =
              (typeof val.from?.username === 'string' && val.from.username.trim()
                ? `@${val.from.username.trim()}`
                : typeof val.from?.name === 'string' && val.from.name.trim()
                  ? val.from.name.trim()
                  : undefined);
            const orch = await runAgenticWorkflow({
              user,
              connection: conn,
              incomingText: commentText,
              isComment: true,
              targetRecipientId: fromId || undefined,
              targetCommentId: commentId,
              customerName: igCommenterName,
              templateOverride: activeTemplate,
              dryRun: draftOnly,
              webhookAutoDeliversReply: true,
            });
            const aiReply = {
              text: orch.replyText,
              provider: orch.provider,
              tokensEstimated: 0,
            };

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

            if (canPublicReply) {
              const pubRes = await fetch(
                `https://${igGraphHost}/v21.0/${encodeURIComponent(commentId)}/replies`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    Authorization: `Bearer ${igAccessToken}`,
                  },
                  body: new URLSearchParams({ message: aiReply.text }),
                }
              );
              const pubJson = await pubRes.json().catch(() => ({}));
              await recordSocialAutomationEvent({
                userId: user.id,
                connectionId: conn.id,
                agentId: primaryAgentId,
                platformName: conn.accountLabel,
                kind: 'comment_reply',
                incomingText: formatLogText(commentText),
                outputText: aiReply.text,
                externalId: pubJson?.id ? String(pubJson.id) : undefined,
                provider: aiReply.provider,
                status: pubRes.ok ? 'success' : 'failed',
                errorMessage: pubRes.ok ? undefined : pubJson?.error?.message,
              });
            }

            if (canCommentToDm) {
              const dmRes = await fetch(`https://${igGraphHost}/v21.0/me/messages`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${igAccessToken}`,
                },
                body: JSON.stringify({
                  recipient: { comment_id: commentId },
                  message: { text: aiReply.text },
                }),
              });
              const dmJson = await dmRes.json().catch(() => ({}));
              await recordSocialAutomationEvent({
                userId: user.id,
                connectionId: conn.id,
                agentId: primaryAgentId,
                platformName: `${conn.accountLabel} (Comment-to-DM)`,
                kind: 'messenger_reply',
                incomingText: formatLogText(commentText),
                outputText: aiReply.text,
                externalId: dmJson?.message_id ? String(dmJson.message_id) : undefined,
                provider: aiReply.provider,
                status: dmRes.ok ? 'success' : 'failed',
                errorMessage: dmRes.ok ? undefined : dmJson?.error?.message,
              });
            }

            await updateUser(user.id, (u) => ({
              ...u,
              tokensUsedThisMonth: u.tokensUsedThisMonth + aiReply.tokensEstimated,
            }));
          }
        }
      }
      return;
    }

    for (const entry of payload.entry) {
      const pageId = String(entry.id || '');
      if (!pageId) continue;

      const resolvedFb = await resolveWebhookConnection(pageId);
      const conn = resolvedFb?.connection || null;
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
      const activeTemplate = resolvedFb?.activeTemplate || null;
      const fbPlatformCfg = activeTemplate?.nodes.find(
        (n) => n.kind === 'platform' && (n.refId === conn.id || n.refId === conn.platformId)
      )?.platformConfig;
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
          const mid = msgEvent?.message?.mid ? String(msgEvent.message.mid) : '';
          const msgTs = typeof msgEvent?.timestamp === 'number' ? msgEvent.timestamp : 0;
          const rawFbText = msgEvent?.message?.text ? String(msgEvent.message.text).trim() : '';
          const rawFbAtts: Array<{ type?: string; payload?: { url?: string } }> = Array.isArray(
            msgEvent?.message?.attachments
          )
            ? msgEvent.message.attachments
            : [];
          const isEcho = Boolean(msgEvent?.message?.is_echo);

          if (!senderId || (!rawFbText && rawFbAtts.length === 0) || isEcho || senderId === pageId) continue;
          if (msgTs > 0 && Date.now() - msgTs > 2 * 60 * 1000) continue;
          if (mid && !(await claimWebhookEventOnce(`fb-dm:${mid}`))) continue;
          const fbDedupKey = rawFbText.toLowerCase() || rawFbAtts.map((a) => a.type || 'media').join(',');
          const fbCoolHash = crypto
            .createHash('sha1')
            .update(`${pageId}:${senderId}:${fbDedupKey}`)
            .digest('hex')
            .slice(0, 16);
          if (!(await claimWebhookEventOnce(`fb-cool:${fbCoolHash}:${Math.floor(Date.now() / 60_000)}`))) continue;
          const fbMediaResult =
            rawFbAtts.length > 0
              ? await ingestIncomingAttachments(
                  rawFbAtts.map((a) => ({
                    kind:
                      a.type === 'image'
                        ? 'image'
                        : a.type === 'audio'
                          ? 'audio'
                          : a.type === 'video'
                            ? 'video'
                            : inferAttachmentKind(undefined, a.payload?.url || a.type),
                    url: a.payload?.url,
                    name: a.type || 'messenger-media',
                    sourcePlatform: 'Facebook Messenger',
                  })),
                  { maxAttachments: 3 }
                )
              : null;
          const text = [
            rawFbText || (rawFbAtts.length > 0 ? `[Khách gửi ${rawFbAtts.map((a) => a.type || 'tệp').join(', ')}]` : ''),
            fbMediaResult?.summaryText || '',
          ]
            .filter(Boolean)
            .join('\n\n');

          if (!activeTemplate) {
            await recordSocialAutomationEvent({
              userId: user.id,
              connectionId: conn.id,
              platformName: conn.accountLabel,
              kind: 'messenger_reply',
              incomingText: formatLogText(text),
              outputText:
                '[Đã dừng] Không có Quy trình phối hợp nào đang BẬT cho Fanpage này (vào Bước 4 · Vận hành để bật chạy).',
              provider: 'policy-guard',
              status: 'skipped_by_policy',
            });
            continue;
          }

          // Enforce channel pause, operating hours, and messenger reply permission
          const dmAllowed =
            !conn.isPaused &&
            withinSchedule &&
            conn.channelPermissions?.auto_reply_messenger !== false &&
            fbPlatformCfg?.allowReplyDm !== false &&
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

          const fbCustomerName = await resolveMetaSenderName({
            senderId,
            pageId,
            accessToken: pageAccessToken,
            isInstagram: false,
          });
          const orch = await runAgenticWorkflow({
            user,
            connection: conn,
            incomingText: text,
            isComment: false,
            targetRecipientId: senderId,
            customerName: fbCustomerName,
            templateOverride: activeTemplate,
            dryRun: draftOnly,
            webhookAutoDeliversReply: true,
            autoCompact: true,
            mediaParts: fbMediaResult?.activeTurnParts,
            mediaCount: fbMediaResult?.mediaCount,
            mediaTokensEstimate: fbMediaResult?.mediaTokensEstimate,
            sensitiveMediaWarning: fbMediaResult?.sensitiveWarning,
          });
          if (orch.skippedByHumanPause) continue;
          const aiReply = {
            text: orch.replyText,
            provider: orch.provider,
            tokensEstimated: 0,
          };

          if (draftOnly || orch.effectiveApprovalMode === 'draft-approval') {
            await createPendingApproval({
              userId: user.id,
              kind: 'draft_reply',
              title: `Nháp trả lời Messenger (${conn.accountLabel})`,
              summary: `Khách: ${formatLogText(text)}\n\nAI đề xuất:\n${aiReply.text}`,
              agentId: orch.finalAgentId || primaryAgentId || 'AG-01',
              agentTitle: orch.finalAgentTitle,
              connectionId: conn.id,
              connectionLabel: conn.accountLabel,
              platformFamily: 'facebook',
              replyText: aiReply.text,
              targetRecipientId: senderId,
              templateId: activeTemplate?.id,
            });
            await recordSocialAutomationEvent({
              userId: user.id,
              connectionId: conn.id,
              agentId: orch.finalAgentId || primaryAgentId,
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
          if (!(await claimWebhookEventOnce(`fb-cmt:${commentId}`))) continue;

          if (!activeTemplate) {
            await recordSocialAutomationEvent({
              userId: user.id,
              connectionId: conn.id,
              platformName: conn.accountLabel,
              kind: 'comment_reply',
              incomingText: formatLogText(commentText),
              outputText:
                '[Đã dừng] Không có Quy trình phối hợp nào đang BẬT cho Fanpage này (vào Bước 4 · Vận hành để bật chạy).',
              provider: 'policy-guard',
              status: 'skipped_by_policy',
            });
            continue;
          }

          const commentAllowed =
            !conn.isPaused &&
            withinSchedule &&
            conn.channelPermissions?.auto_reply_comment !== false &&
            fbPlatformCfg?.allowReplyComment !== false &&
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

          const fbCommenterName =
            typeof val.from?.name === 'string' && val.from.name.trim()
              ? val.from.name.trim()
              : undefined;
          const orch = await runAgenticWorkflow({
            user,
            connection: conn,
            incomingText: commentText,
            isComment: true,
            targetRecipientId: fromId || undefined,
            targetCommentId: commentId,
            customerName: fbCommenterName,
            templateOverride: activeTemplate,
            dryRun: draftOnly,
            webhookAutoDeliversReply: true,
          });
          const aiReply = {
            text: orch.replyText,
            provider: orch.provider,
            tokensEstimated: 0,
          };

          if (draftOnly || orch.effectiveApprovalMode === 'draft-approval') {
            await createPendingApproval({
              userId: user.id,
              kind: 'draft_reply',
              title: `Nháp trả lời bình luận (${conn.accountLabel})`,
              summary: `Bình luận: ${formatLogText(commentText)}\n\nAI đề xuất:\n${aiReply.text}`,
              agentId: orch.finalAgentId || primaryAgentId || 'AG-01',
              agentTitle: orch.finalAgentTitle,
              connectionId: conn.id,
              connectionLabel: conn.accountLabel,
              platformFamily: 'facebook',
              replyText: aiReply.text,
              targetCommentId: commentId,
              templateId: activeTemplate?.id,
            });
            await recordSocialAutomationEvent({
              userId: user.id,
              connectionId: conn.id,
              agentId: orch.finalAgentId || primaryAgentId,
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

    };

    // Return 200 OK immediately (<150ms) so Meta NEVER times out & retries the same message!
    after(async () => {
      try {
        await processMetaPayload();
      } catch (err) {
        console.error('[DeepSI Meta Webhook Async]', err);
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[DeepSI Meta Webhook]', err);
    return NextResponse.json({ error: 'Webhook processing error' }, { status: 500 });
  }
}
