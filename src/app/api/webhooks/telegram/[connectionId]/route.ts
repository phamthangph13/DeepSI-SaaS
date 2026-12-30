import crypto from 'node:crypto';
import { after, NextResponse } from 'next/server';
import {
  claimWebhookEventOnce,
  findActiveTemplateForConnection,
  getStoredConnectionWithTokens,
  recordSocialAutomationEvent,
} from '@/lib/cmsStore';
import { findUserById } from '@/lib/saasStore';
import { decryptTokenPayload } from '@/lib/platformOAuth';
import { getAppOrigin } from '@/lib/platformOAuthCallback';
import { isWithinOperatingSchedule } from '@/lib/governance';
import { runAgenticWorkflow } from '@/lib/agentOrchestrator';
import { ingestIncomingAttachments, type NormalizedAttachment } from '@/lib/mediaIngestion';
import {
  fetchTelegramFileBinary,
  sendTelegramMessage,
  storeTelegramMessage,
  type TelegramStoredAttachment,
} from '@/lib/telegramApi';
import {
  handleTelegramCallbackQuery,
  handleTelegramWorkflowCommand,
  isWorkflowCommandText,
} from '@/lib/telegramWorkflowBuilder';

export const maxDuration = 60;

interface TgMessageObj {
  message_id?: number;
  date?: number;
  text?: string;
  caption?: string;
  chat?: { id?: number; type?: string; title?: string; username?: string; first_name?: string };
  from?: { id?: number; is_bot?: boolean; first_name?: string; last_name?: string; username?: string };
  photo?: Array<{ file_id: string; file_size?: number }>;
  video?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
  document?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
  audio?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
  voice?: { file_id: string; mime_type?: string; file_size?: number };
  sticker?: { file_id: string; emoji?: string };
}

function extractAttachments(msg: TgMessageObj): TelegramStoredAttachment[] {
  const atts: TelegramStoredAttachment[] = [];
  if (Array.isArray(msg.photo) && msg.photo.length > 0) {
    const largest = msg.photo[msg.photo.length - 1];
    atts.push({
      id: `photo-${largest.file_id}`,
      kind: 'image',
      fileId: largest.file_id,
      name: 'photo.jpg',
      mimeType: 'image/jpeg',
      size: largest.file_size,
    });
  }
  if (msg.video?.file_id) {
    atts.push({
      id: `video-${msg.video.file_id}`,
      kind: 'video',
      fileId: msg.video.file_id,
      name: msg.video.file_name || 'video.mp4',
      mimeType: msg.video.mime_type || 'video/mp4',
      size: msg.video.file_size,
    });
  }
  if (msg.document?.file_id) {
    const mime = msg.document.mime_type || 'application/octet-stream';
    const name = msg.document.file_name || 'document';
    const kind: TelegramStoredAttachment['kind'] =
      mime === 'application/pdf' || name.toLowerCase().endsWith('.pdf')
        ? 'pdf'
        : mime.startsWith('image/')
          ? 'image'
          : mime.startsWith('video/')
            ? 'video'
            : 'file';
    atts.push({
      id: `doc-${msg.document.file_id}`,
      kind,
      fileId: msg.document.file_id,
      name,
      mimeType: mime,
      size: msg.document.file_size,
    });
  }
  if (msg.audio?.file_id) {
    atts.push({
      id: `audio-${msg.audio.file_id}`,
      kind: 'audio',
      fileId: msg.audio.file_id,
      name: msg.audio.file_name || 'audio.mp3',
      mimeType: msg.audio.mime_type || 'audio/mpeg',
      size: msg.audio.file_size,
    });
  }
  if (msg.voice?.file_id) {
    atts.push({
      id: `voice-${msg.voice.file_id}`,
      kind: 'audio',
      fileId: msg.voice.file_id,
      name: 'voice.ogg',
      mimeType: msg.voice.mime_type || 'audio/ogg',
      size: msg.voice.file_size,
    });
  }
  return atts;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ connectionId: string }> }
) {
  const { connectionId } = await context.params;
  const conn = await getStoredConnectionWithTokens({ connectionId });
  if (!conn || conn.status !== 'connected' || !conn.encryptedTokens) {
    return NextResponse.json({ ok: true, ignored: 'no_connection' });
  }

  const tokens = decryptTokenPayload(conn.encryptedTokens) || {};
  const botToken = typeof tokens.botToken === 'string' ? tokens.botToken : '';
  const expectedSecret = typeof tokens.secretToken === 'string' ? tokens.secretToken : '';
  const headerSecret = request.headers.get('x-telegram-bot-api-secret-token') || '';

  if (!botToken) return NextResponse.json({ ok: true });
  if (expectedSecret && headerSecret !== expectedSecret) {
    return NextResponse.json({ error: 'Invalid Telegram secret token' }, { status: 403 });
  }

  const user = await findUserById(conn.userId);
  if (!user || user.status !== 'active') return NextResponse.json({ ok: true });

  const origin = getAppOrigin(request);

  try {
    const update = await request.json();
    const updateId = update?.update_id ? String(update.update_id) : '';
    if (updateId && !(await claimWebhookEventOnce(`tg:${connectionId}:${updateId}`))) {
      return NextResponse.json({ ok: true, dedup: true });
    }

    const processUpdate = async () => {

    // 1. Handle Inline Button callback queries (Save Workflow, Toggle Workflow, Cancel)
    if (update.callback_query?.id) {
      const cq = update.callback_query;
      const chatId = String(cq.message?.chat?.id || cq.from?.id || '');
      const data = typeof cq.data === 'string' ? cq.data : '';
      if (chatId && data) {
        await handleTelegramCallbackQuery({
          botToken,
          user,
          chatId,
          callbackQueryId: String(cq.id),
          data,
          appOrigin: origin,
        });
      }
      return;
    }

    // 2. Handle incoming message / channel_post
    const msg: TgMessageObj | undefined =
      update.message || update.edited_message || update.channel_post;
    if (!msg?.chat?.id || msg.from?.is_bot) {
      return;
    }

    const chatId = String(msg.chat.id);
    const chatType = (msg.chat.type || 'private') as
      | 'private'
      | 'group'
      | 'supergroup'
      | 'channel';
    const fromName =
      [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') ||
      (msg.from?.username ? `@${msg.from.username}` : msg.chat.title || 'Người dùng Telegram');
    const chatTitle = msg.chat.title || fromName;
    const text = (msg.text || msg.caption || '').trim();
    const attachments = extractAttachments(msg);

    await storeTelegramMessage({
      id: `tg-${msg.message_id || crypto.randomBytes(4).toString('hex')}`,
      userId: user.id,
      connectionId: conn.id,
      chatId,
      chatTitle,
      chatType,
      fromId: String(msg.from?.id || chatId),
      fromName,
      isBot: false,
      text,
      attachments,
      createdAt: msg.date ? new Date(msg.date * 1000).toISOString() : new Date().toISOString(),
    });

    if (!text && attachments.length === 0) return;

    // 3. Conversational Agent Workflow Builder commands (/create, /workflows, /status, "Tạo workflow...")
    if (
      text &&
      conn.channelPermissions?.telegram_workflow_builder !== false &&
      isWorkflowCommandText(text)
    ) {
      const handled = await handleTelegramWorkflowCommand({
        botToken,
        user,
        chatId,
        text,
        appOrigin: origin,
      });
      if (handled) return;
    }

    // 4. 24/7 SOP-grounded AI Customer Auto-Reply
    if (conn.isPaused || conn.channelPermissions?.auto_reply_dm === false) {
      return;
    }
    if (user.monthlyTokenLimit !== null && user.tokensUsedThisMonth >= user.monthlyTokenLimit) {
      return;
    }

    const activeTemplate = await findActiveTemplateForConnection(user.id, conn.id);
    if (!activeTemplate) {
      await recordSocialAutomationEvent({
        userId: user.id,
        connectionId: conn.id,
        platformName: conn.accountLabel,
        kind: 'messenger_reply',
        incomingText: text || '[Tệp đính kèm Telegram]',
        outputText:
          '[Đã dừng] Không có Quy trình phối hợp nào đang BẬT cho Bot Telegram này (vào Bước 4 · Vận hành để bật chạy).',
        provider: 'policy-guard',
        status: 'skipped_by_policy',
      });
      return;
    }
    const tgPlatformCfg = activeTemplate.nodes.find(
      (n) => n.kind === 'platform' && (n.refId === conn.id || n.refId === conn.platformId)
    )?.platformConfig;
    if (tgPlatformCfg?.allowReplyDm === false) {
      return;
    }
    if (!isWithinOperatingSchedule(activeTemplate.operatingSchedule || conn.operatingSchedule)) {
      return;
    }

    const normalizedTgAttachments: NormalizedAttachment[] = [];
    for (const att of attachments.slice(0, 3)) {
      if (att.kind === 'video') {
        normalizedTgAttachments.push({
          kind: 'video',
          name: att.name,
          mimeType: att.mimeType,
          sourcePlatform: 'Telegram',
        });
        continue;
      }
      const bin = await fetchTelegramFileBinary(botToken, att.fileId).catch(() => ({
        ok: false as const,
      }));
      if (bin.ok && bin.buffer) {
        normalizedTgAttachments.push({
          kind: att.kind,
          name: att.name,
          mimeType: att.mimeType,
          base64: Buffer.from(bin.buffer).toString('base64'),
          sourcePlatform: 'Telegram',
        });
      }
    }
    const mediaResult =
      normalizedTgAttachments.length > 0
        ? await ingestIncomingAttachments(normalizedTgAttachments, { maxAttachments: 3 })
        : null;
    const incomingSummary = [
      text || (attachments.length > 0 ? `[Khách hàng gửi ${attachments.map((a) => a.name).join(', ')}]` : ''),
      mediaResult?.summaryText || '',
    ]
      .filter(Boolean)
      .join('\n\n');
    const orch = await runAgenticWorkflow({
      user,
      connection: conn,
      incomingText: incomingSummary,
      isComment: false,
      targetRecipientId: chatId,
      customerName: fromName,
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

    const sent = await sendTelegramMessage({
      botToken,
      chatId,
      text: orch.replyText,
    });

    if (sent.ok) {
      await storeTelegramMessage({
        id: `tg-bot-${sent.result?.message_id || crypto.randomBytes(4).toString('hex')}`,
        userId: user.id,
        connectionId: conn.id,
        chatId,
        chatTitle,
        chatType,
        fromId: String(tokens.botId || 'bot'),
        fromName: conn.accountLabel,
        isBot: true,
        text: orch.replyText,
        attachments: [],
        createdAt: new Date().toISOString(),
      });
    }

    await recordSocialAutomationEvent({
      userId: user.id,
      connectionId: conn.id,
      agentId: orch.finalAgentId,
      platformName: conn.accountLabel,
      kind: 'messenger_reply',
      incomingText: incomingSummary,
      outputText: orch.replyText,
      externalId: sent.result?.message_id ? String(sent.result.message_id) : undefined,
      provider: orch.provider,
      status: sent.ok ? 'success' : 'failed',
      errorMessage: sent.ok ? undefined : sent.description,
    });
    };

    after(async () => {
      try {
        await processUpdate();
      } catch {
        // Ignore background errors
      }
    });
  } catch {
    // Always return 200 to prevent Telegram webhook retries
  }

  return NextResponse.json({ ok: true });
}
