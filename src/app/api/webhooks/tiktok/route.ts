import crypto from 'node:crypto';
import { after, NextResponse } from 'next/server';
import {
  claimWebhookEventOnce,
  recordSocialAutomationEvent,
  resolveWebhookConnection,
} from '@/lib/cmsStore';
import { findUserById } from '@/lib/saasStore';
import { runAgenticWorkflow } from '@/lib/agentOrchestrator';
import { ingestIncomingAttachments, inferAttachmentKind } from '@/lib/mediaIngestion';

export const maxDuration = 60;

function verifyTikTokWebhookSignature(rawBody: string, authHeader: string | null): boolean {
  const appKey = process.env.TIKTOK_SHOP_APP_KEY?.trim() || '';
  const appSecret = process.env.TIKTOK_SHOP_APP_SECRET?.trim() || '';
  if (!appKey || !appSecret || !authHeader) return true;
  const expected = crypto
    .createHmac('sha256', appSecret)
    .update(`${appKey}${rawBody}`, 'utf8')
    .digest('hex');
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function GET() {
  return NextResponse.json({ ok: true, service: 'deepsi-tiktok-shop-webhook' });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const sig = request.headers.get('authorization') || request.headers.get('x-tts-signature');
  if (!verifyTikTokWebhookSignature(rawBody, sig)) {
    return NextResponse.json({ error: 'Invalid TikTok Shop signature' }, { status: 401 });
  }

  let payload: {
    type?: number;
    tts_notification_id?: string;
    shop_id?: string;
    data?: {
      order_id?: string;
      order_status?: string;
      return_id?: string;
      return_reason?: string;
      buyer_user_id?: string;
      content?: string;
      images?: string[];
      conversation_id?: string;
    };
  };

  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: true });
  }

  const notifId = payload.tts_notification_id || '';
  if (notifId && !(await claimWebhookEventOnce(`tt:${notifId}`))) {
    return NextResponse.json({ ok: true, dedup: true });
  }

  const shopId = String(payload.shop_id || '');
  if (!shopId) {
    return NextResponse.json({ ok: true, ignored: 'missing_shop_id' });
  }

  after(async () => {
    try {
      const resolved = await resolveWebhookConnection(shopId);
      const conn = resolved?.connection || null;
      if (!conn || conn.status !== 'connected' || conn.isPaused) return;
      const user = await findUserById(conn.userId);
      if (!user || user.status !== 'active') return;
      if (!resolved?.activeTemplate) return;

      const d = payload.data || {};
      const imgUrls = Array.isArray(d.images) ? d.images.slice(0, 3) : [];
      const mediaResult =
        imgUrls.length > 0
          ? await ingestIncomingAttachments(
              imgUrls.map((url, idx) => ({
                kind: inferAttachmentKind(undefined, url) === 'video' ? 'video' : 'image',
                url,
                name: `tiktok-media-${idx + 1}.jpg`,
                sourcePlatform: 'TikTok Shop',
              })),
              { maxAttachments: 3 }
            )
          : null;

      // Normalize TikTok Shop order/return/message events into clear Vietnamese task prompt
      const eventSummary = d.content
        ? d.content.trim()
        : d.return_id
          ? `[Yêu cầu hoàn hàng/trả hàng TikTok Shop] Mã ${d.return_id} (Đơn ${d.order_id || 'N/A'}) — Lý do: ${d.return_reason || 'Chưa rõ'}`
          : d.order_id
            ? `[Cập nhật đơn TikTok Shop] Đơn ${d.order_id} chuyển trạng thái ${d.order_status || 'MỚI'}`
            : '';

      if (!eventSummary && !mediaResult?.summaryText) return;
      const fullInput = [eventSummary, mediaResult?.summaryText || ''].filter(Boolean).join('\n\n');

      const orch = await runAgenticWorkflow({
        user,
        connection: conn,
        incomingText: fullInput,
        targetRecipientId: d.buyer_user_id || d.conversation_id || d.order_id || shopId,
        customerName: d.buyer_user_id ? `Khách TikTok #${d.buyer_user_id.slice(-4)}` : 'TikTok Shop',
        templateOverride: resolved.activeTemplate,
        dryRun: false,
        webhookAutoDeliversReply: false,
        autoCompact: true,
        mediaParts: mediaResult?.activeTurnParts,
        mediaCount: mediaResult?.mediaCount,
        mediaTokensEstimate: mediaResult?.mediaTokensEstimate,
        sensitiveMediaWarning: mediaResult?.sensitiveWarning,
      });

      await recordSocialAutomationEvent({
        userId: user.id,
        connectionId: conn.id,
        agentId: orch.finalAgentId,
        platformName: conn.accountLabel,
        kind: d.content ? 'messenger_reply' : 'scheduled_task',
        incomingText: fullInput,
        outputText: orch.replyText,
        externalId: notifId || undefined,
        provider: orch.provider,
        status: 'success',
      });
    } catch {
      // Prevent retries on transient background failure
    }
  });

  return NextResponse.json({ code: 0, message: 'success' });
}
