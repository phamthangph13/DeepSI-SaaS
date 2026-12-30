import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  claimWebhookEventOnce,
  findActiveTemplateForConnection,
  getStoredConnectionWithTokens,
  recordSocialAutomationEvent,
} from '@/lib/cmsStore';
import { findUserById } from '@/lib/saasStore';
import { isWithinOperatingSchedule } from '@/lib/governance';
import { runAgenticWorkflow } from '@/lib/agentOrchestrator';
import {
  inferAttachmentKind,
  ingestIncomingAttachments,
  type NormalizedAttachment,
} from '@/lib/mediaIngestion';

export const maxDuration = 60;

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10MB per uploaded file

/**
 * Public Website LiveChat Widget endpoint supporting BOTH JSON & multipart/form-data
 * (so visitors can upload images, PDFs, CSVs, and audio notes directly in web chat).
 */
export async function POST(request: Request) {
  const contentType = request.headers.get('content-type') || '';
  let connectionId = '';
  let visitorId = '';
  let visitorName = '';
  let text = '';
  const attachments: NormalizedAttachment[] = [];

  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData();
    connectionId = String(form.get('connectionId') || '').trim();
    visitorId = String(form.get('visitorId') || '').trim();
    visitorName = String(form.get('visitorName') || '').trim();
    text = String(form.get('text') || '').trim();

    const files = form.getAll('files');
    for (const entry of files.slice(0, 3)) {
      if (typeof entry === 'string') continue;
      if (entry.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: `Tệp "${entry.name}" vượt quá giới hạn 10MB.` },
          { status: 413 }
        );
      }
      const ab = await entry.arrayBuffer();
      attachments.push({
        kind: inferAttachmentKind(entry.type, entry.name),
        name: entry.name || 'upload',
        mimeType: entry.type || 'application/octet-stream',
        base64: Buffer.from(ab).toString('base64'),
        sizeBytes: entry.size,
        sourcePlatform: 'Website Widget',
      });
    }
  } else {
    const body = await request.json().catch(() => ({}));
    connectionId = String(body.connectionId || '').trim();
    visitorId = String(body.visitorId || '').trim();
    visitorName = String(body.visitorName || '').trim();
    text = String(body.text || '').trim();
    if (Array.isArray(body.attachments)) {
      for (const a of body.attachments.slice(0, 3)) {
        if (!a || typeof a !== 'object') continue;
        attachments.push({
          kind: inferAttachmentKind(a.mimeType, a.name),
          name: typeof a.name === 'string' ? a.name : 'attachment',
          mimeType: typeof a.mimeType === 'string' ? a.mimeType : undefined,
          url: typeof a.url === 'string' ? a.url : undefined,
          dataUrl: typeof a.dataUrl === 'string' ? a.dataUrl : undefined,
          sourcePlatform: 'Website Widget',
        });
      }
    }
  }

  if (!connectionId) {
    return NextResponse.json({ error: 'Thiếu connectionId của Website Widget.' }, { status: 400 });
  }
  if (!text && attachments.length === 0) {
    return NextResponse.json({ error: 'Vui lòng nhập nội dung hoặc đính kèm tệp.' }, { status: 400 });
  }

  const conn = await getStoredConnectionWithTokens({ connectionId });
  if (!conn || conn.status !== 'connected') {
    return NextResponse.json({ error: 'Widget chưa được kết nối hoặc đang tắt.' }, { status: 404 });
  }
  if (conn.isPaused) {
    return NextResponse.json({ error: 'Widget hiện đang tạm dừng tiếp nhận tự động.' }, { status: 409 });
  }

  const user = await findUserById(conn.userId);
  if (!user || user.status !== 'active') {
    return NextResponse.json({ error: 'Tài khoản doanh nghiệp không hoạt động.' }, { status: 403 });
  }

  if (user.monthlyTokenLimit !== null && user.tokensUsedThisMonth >= user.monthlyTokenLimit) {
    return NextResponse.json({ error: 'Doanh nghiệp đã hết hạn mức token tháng này.' }, { status: 429 });
  }

  const activeTemplate = await findActiveTemplateForConnection(user.id, conn.id);
  if (!activeTemplate) {
    return NextResponse.json(
      { error: 'Chưa có Quy trình phối hợp nào đang BẬT cho Website Widget này.' },
      { status: 409 }
    );
  }
  if (!isWithinOperatingSchedule(activeTemplate.operatingSchedule || conn.operatingSchedule)) {
    return NextResponse.json({
      ok: true,
      replyText: 'Hiện đang ngoài khung giờ trực tự động. Bạn vui lòng để lại SĐT để bên mình liên hệ sớm nhất nhé!',
      outsideSchedule: true,
    });
  }

  const safeVisitorId =
    visitorId || `web-${crypto.createHash('sha1').update(request.headers.get('user-agent') || 'anon').digest('hex').slice(0, 10)}`;

  // Lightweight per-visitor anti-spam burst limiter (2s bucket)
  if (!(await claimWebhookEventOnce(`web:${conn.id}:${safeVisitorId}:${Math.floor(Date.now() / 2_000)}`))) {
    return NextResponse.json({ error: 'Bạn gửi hơi nhanh, vui lòng đợi 2 giây.' }, { status: 429 });
  }

  const mediaResult =
    attachments.length > 0
      ? await ingestIncomingAttachments(attachments, { maxAttachments: 3 })
      : null;

  const fullIncomingText = [
    text || (attachments.length > 0 ? `[Khách gửi ${attachments.map((a) => a.name).join(', ')}]` : ''),
    mediaResult?.summaryText || '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const orch = await runAgenticWorkflow({
    user,
    connection: conn,
    incomingText: fullIncomingText,
    targetRecipientId: safeVisitorId,
    customerName: visitorName || `Khách Web #${safeVisitorId.slice(-4)}`,
    templateOverride: activeTemplate,
    dryRun: false,
    webhookAutoDeliversReply: true,
    autoCompact: true,
    mediaParts: mediaResult?.activeTurnParts,
    mediaCount: mediaResult?.mediaCount,
    mediaTokensEstimate: mediaResult?.mediaTokensEstimate,
    sensitiveMediaWarning: mediaResult?.sensitiveWarning,
  });

  if (orch.skippedByHumanPause) {
    return NextResponse.json({
      ok: true,
      pausedForHuman: true,
      replyText: '',
      threadId: orch.threadId,
    });
  }

  await recordSocialAutomationEvent({
    userId: user.id,
    connectionId: conn.id,
    agentId: orch.finalAgentId,
    platformName: conn.accountLabel,
    kind: 'messenger_reply',
    incomingText: fullIncomingText.slice(0, 800),
    outputText: orch.replyText,
    provider: orch.provider,
    status: 'success',
  });

  return NextResponse.json({
    ok: true,
    replyText: orch.replyText,
    agentId: orch.finalAgentId,
    agentTitle: orch.finalAgentTitle,
    threadId: orch.threadId,
    mediaProcessed: mediaResult?.mediaCount || 0,
    sensitiveMediaWarning: Boolean(mediaResult?.sensitiveWarning),
  });
}
