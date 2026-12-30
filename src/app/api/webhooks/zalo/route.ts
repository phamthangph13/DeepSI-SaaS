import crypto from 'node:crypto';
import { after, NextResponse } from 'next/server';
import {
  claimWebhookEventOnce,
  recordSocialAutomationEvent,
  resolveWebhookConnection,
} from '@/lib/cmsStore';
import { findUserById } from '@/lib/saasStore';
import { decryptTokenPayload } from '@/lib/platformOAuth';
import { isWithinOperatingSchedule } from '@/lib/governance';
import { runAgenticWorkflow } from '@/lib/agentOrchestrator';
import { ingestIncomingAttachments, inferAttachmentKind } from '@/lib/mediaIngestion';
import { callZaloOaApi, sendZaloCustomerMessage, storeZaloMessage } from '@/lib/zaloOaApi';

export const maxDuration = 60;

function verifyZaloSignature(
  rawBody: string,
  headerSig: string | null,
  appId: string,
  timestamp: string
): boolean {
  const oaSecret = (process.env.ZALO_OA_SECRET_KEY || process.env.ZALO_APP_SECRET || '').trim();
  if (!oaSecret || !headerSig) return true;
  const expected = `mac=${crypto
    .createHash('sha256')
    .update(`${appId}${rawBody}${timestamp}${oaSecret}`)
    .digest('hex')}`;
  const a = Buffer.from(headerSig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET() {
  return NextResponse.json({ ok: true, service: 'deepsi-zalo-oa-webhook' }, { status: 200 });
}

export async function HEAD() {
  return new Response(null, { status: 200 });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!rawBody || rawBody.trim() === '{}') {
    return NextResponse.json({ ok: true }, { status: 200 });
  }

  let payload: {
    app_id?: string;
    event_name?: string;
    timestamp?: string;
    oa_id?: string;
    sender?: { id?: string };
    recipient?: { id?: string };
    message?: {
      msg_id?: string;
      text?: string;
      attachments?: Array<{ type?: string; payload?: { url?: string; description?: string } }>;
    };
  };

  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: true }, { status: 200 });
  }

  const eventName = payload.event_name || '';
  const signature = request.headers.get('x-zevent-signature');
  if (
    signature &&
    !verifyZaloSignature(rawBody, signature, payload.app_id || '', payload.timestamp || '')
  ) {
    return NextResponse.json({ error: 'Invalid Zalo signature' }, { status: 403 });
  }

  if (!eventName.startsWith('user_send_')) {
    return NextResponse.json({ ok: true, ignored: eventName || 'ping' }, { status: 200 });
  }

  const oaId = String(payload.recipient?.id || payload.oa_id || '');
  const senderId = String(payload.sender?.id || '');
  const incomingText =
    payload.message?.text?.trim() ||
    (payload.message?.attachments?.length
      ? `[Khách hàng gửi ${payload.message.attachments[0]?.type || 'tệp đính kèm'}]`
      : '');

  if (!oaId || !senderId || !incomingText) {
    return NextResponse.json({ ok: true }, { status: 200 });
  }

  const zaloMsgId = payload.message?.msg_id ? String(payload.message.msg_id) : '';
  if (zaloMsgId && !(await claimWebhookEventOnce(`zalo:${zaloMsgId}`))) {
    return NextResponse.json({ ok: true, dedup: true }, { status: 200 });
  }

  after(async () => {
    try {
      const resolvedZalo = await resolveWebhookConnection(oaId);
      const conn = resolvedZalo?.connection || null;
      if (!conn || conn.status !== 'connected' || !conn.encryptedTokens) return;

      const user = await findUserById(conn.userId);
      if (!user || user.status !== 'active') return;

      if (user.monthlyTokenLimit !== null && user.tokensUsedThisMonth >= user.monthlyTokenLimit) {
        return;
      }

      const tokens = decryptTokenPayload(conn.encryptedTokens) || {};
      if (typeof tokens.accessToken !== 'string' || !tokens.accessToken) return;

      // Best-effort resolve Zalo follower real display_name (gracefully falls back if geo-blocked)
      let zaloCustomerName = `Khách Zalo #${senderId.slice(-4)}`;
      try {
        const profRes = await callZaloOaApi<{ display_name?: string }>({
          url: `https://openapi.zalo.me/v3.0/oa/user/detail?data=${encodeURIComponent(JSON.stringify({ user_id: senderId }))}`,
          method: 'GET',
          connectionId: conn.id,
          tokenBundle: tokens,
        });
        if (profRes.ok && profRes.data?.display_name?.trim()) {
          zaloCustomerName = profRes.data.display_name.trim();
        }
      } catch {
        // Ignore profile lookup errors
      }

      // Always persist incoming Zalo message so Live Hub displays it even when Vercel US hits -501
      await storeZaloMessage({
        id: payload.message?.msg_id || `zl-in-${Date.now()}`,
        userId: user.id,
        connectionId: conn.id,
        customerId: senderId,
        customerName: zaloCustomerName,
        isPage: false,
        text: incomingText,
        attachmentUrl: payload.message?.attachments?.[0]?.payload?.url,
        attachmentType: payload.message?.attachments?.[0]?.type,
        createdAt: new Date().toISOString(),
      });

      if (conn.isPaused || conn.channelPermissions?.auto_reply_dm === false) return;

      const activeTemplate = resolvedZalo?.activeTemplate || null;
      if (!activeTemplate) {
        await recordSocialAutomationEvent({
          userId: user.id,
          connectionId: conn.id,
          platformName: conn.accountLabel,
          kind: 'messenger_reply',
          incomingText,
          outputText:
            '[Đã dừng] Không có Quy trình phối hợp nào đang BẬT cho Zalo OA này (vào Bước 4 · Vận hành để bật chạy).',
          provider: 'policy-guard',
          status: 'skipped_by_policy',
        });
        return;
      }
      const zaloPlatformCfg = activeTemplate.nodes.find(
        (n) => n.kind === 'platform' && (n.refId === conn.id || n.refId === conn.platformId)
      )?.platformConfig;
      if (zaloPlatformCfg?.allowReplyDm === false) return;
      if (!isWithinOperatingSchedule(activeTemplate.operatingSchedule || conn.operatingSchedule)) {
        return;
      }

      const rawAttachments = Array.isArray(payload.message?.attachments)
        ? payload.message!.attachments!
        : [];
      const mediaResult =
        rawAttachments.length > 0
          ? await ingestIncomingAttachments(
              rawAttachments.map((a) => ({
                kind:
                  a.type === 'image'
                    ? 'image'
                    : a.type === 'audio' || a.type === 'voice'
                      ? 'audio'
                      : a.type === 'video'
                        ? 'video'
                        : inferAttachmentKind(undefined, a.payload?.description || a.type),
                url: a.payload?.url,
                name: a.payload?.description || a.type || 'zalo-attachment',
                sourcePlatform: 'Zalo OA',
              })),
              { maxAttachments: 3 }
            )
          : null;
      const effectiveIncomingText = mediaResult?.summaryText
        ? [payload.message?.text?.trim(), mediaResult.summaryText].filter(Boolean).join('\n\n')
        : incomingText;

    const orch = await runAgenticWorkflow({
      user,
      connection: conn,
      incomingText: effectiveIncomingText,
      isComment: false,
      targetRecipientId: senderId,
      customerName: zaloCustomerName,
      templateOverride: activeTemplate,
      dryRun: false,
      webhookAutoDeliversReply: true,
      autoCompact: true,
      mediaParts: mediaResult?.activeTurnParts,
      mediaCount: mediaResult?.mediaCount,
      mediaTokensEstimate: mediaResult?.mediaTokensEstimate,
      sensitiveMediaWarning: mediaResult?.sensitiveWarning,
    });
    if (orch.skippedByHumanPause) return;

    const sendRes = await sendZaloCustomerMessage({
      userId: senderId,
      text: orch.replyText,
      connectionId: conn.id,
      tokenBundle: tokens,
    });

    if (sendRes.ok) {
      await storeZaloMessage({
        id: sendRes.data?.message_id || `zl-out-${Date.now()}`,
        userId: user.id,
        connectionId: conn.id,
        customerId: senderId,
        customerName: conn.accountLabel,
        isPage: true,
        text: orch.replyText,
        createdAt: new Date().toISOString(),
      });
    }

    await recordSocialAutomationEvent({
      userId: user.id,
      connectionId: conn.id,
      agentId: orch.finalAgentId,
      platformName: conn.accountLabel,
      kind: 'messenger_reply',
      incomingText,
      outputText: orch.replyText,
      externalId: sendRes.data?.message_id,
      provider: orch.provider,
      status: sendRes.ok ? 'success' : 'failed',
      errorMessage: sendRes.ok ? undefined : `Zalo (${sendRes.errorCode}): ${sendRes.message}`,
    });
    } catch {
      // Prevent unhandled background errors
    }
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
