import crypto from 'node:crypto';
import { after, NextResponse } from 'next/server';
import {
  claimWebhookEventOnce,
  recordSocialAutomationEvent,
  resolveWebhookConnection,
} from '@/lib/cmsStore';
import { findUserById } from '@/lib/saasStore';
import { runAgenticWorkflow } from '@/lib/agentOrchestrator';
import { ingestIncomingAttachments } from '@/lib/mediaIngestion';

export const maxDuration = 60;

function verifyShopeeSignature(urlStr: string, rawBody: string, headerSig: string | null): boolean {
  const partnerKey = process.env.SHOPEE_PARTNER_KEY?.trim() || '';
  if (!partnerKey || !headerSig) return true;
  const expected = crypto
    .createHmac('sha256', partnerKey)
    .update(`${urlStr}|${rawBody}`, 'utf8')
    .digest('hex');
  const a = Buffer.from(headerSig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function GET() {
  return NextResponse.json({ ok: true, service: 'deepsi-shopee-webhook' });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const sig = request.headers.get('authorization');
  if (!verifyShopeeSignature(request.url, rawBody, sig)) {
    return NextResponse.json({ error: 'Invalid Shopee signature' }, { status: 401 });
  }

  let payload: {
    code?: number;
    shop_id?: number | string;
    msg_id?: string;
    data?: {
      ordersn?: string;
      status?: string;
      return_sn?: string;
      reason?: string;
      from_id?: string;
      content?: { text?: string; url?: string };
      message_type?: string;
    };
  };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: true });
  }

  const msgId = payload.msg_id ? String(payload.msg_id) : '';
  if (msgId && !(await claimWebhookEventOnce(`shopee:${msgId}`))) {
    return NextResponse.json({ ok: true, dedup: true });
  }

  const shopId = payload.shop_id ? String(payload.shop_id) : '';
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
      const imgUrl = d.message_type === 'image' && d.content?.url ? d.content.url : undefined;
      const mediaResult = imgUrl
        ? await ingestIncomingAttachments(
            [{ kind: 'image', url: imgUrl, name: 'shopee-image.jpg', sourcePlatform: 'Shopee' }],
            { maxAttachments: 1 }
          )
        : null;

      const summary = d.content?.text
        ? d.content.text.trim()
        : d.return_sn
          ? `[Yêu cầu hoàn hàng Shopee] Mã ${d.return_sn} (Đơn ${d.ordersn || 'N/A'}) — Lý do: ${d.reason || 'Chưa rõ'}`
          : d.ordersn
            ? `[Cập nhật đơn Shopee] Đơn ${d.ordersn} trạng thái ${d.status || 'MỚI'}`
            : '';
      if (!summary && !mediaResult?.summaryText) return;

      const fullInput = [summary, mediaResult?.summaryText || ''].filter(Boolean).join('\n\n');
      const orch = await runAgenticWorkflow({
        user,
        connection: conn,
        incomingText: fullInput,
        targetRecipientId: d.from_id || d.ordersn || shopId,
        customerName: d.from_id ? `Khách Shopee #${String(d.from_id).slice(-4)}` : 'Shopee',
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
        kind: d.content?.text ? 'messenger_reply' : 'scheduled_task',
        incomingText: fullInput,
        outputText: orch.replyText,
        externalId: msgId || undefined,
        provider: orch.provider,
        status: 'success',
      });
    } catch {
      // Prevent webhook storm on background error
    }
  });

  return NextResponse.json({ ok: true });
}
