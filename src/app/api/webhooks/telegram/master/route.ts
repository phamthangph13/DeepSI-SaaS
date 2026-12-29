import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { upsertClientConnection, type PlatformConnection } from '@/lib/cmsStore';
import { findUserById } from '@/lib/saasStore';
import { encryptTokenPayload } from '@/lib/platformOAuth';
import { getAppOrigin } from '@/lib/platformOAuthCallback';
import { sendTelegramMessage } from '@/lib/telegramApi';
import {
  handleTelegramCallbackQuery,
  handleTelegramWorkflowCommand,
} from '@/lib/telegramWorkflowBuilder';

export async function POST(request: Request) {
  const masterToken = process.env.TELEGRAM_MASTER_BOT_TOKEN?.trim() || '';
  if (!masterToken) return NextResponse.json({ ok: true });

  const expectedSecret = crypto
    .createHash('sha256')
    .update(masterToken)
    .digest('hex')
    .slice(0, 32);
  const headerSecret = request.headers.get('x-telegram-bot-api-secret-token') || '';
  if (headerSecret && headerSecret !== expectedSecret) {
    return NextResponse.json({ error: 'Invalid Telegram master secret' }, { status: 403 });
  }

  const origin = getAppOrigin(request);
  const db = await getDb();

  try {
    const update = await request.json();

    // 1. Callback Queries (Save / Cancel / Toggle Workflow)
    if (update.callback_query?.id) {
      const cq = update.callback_query;
      const chatId = String(cq.message?.chat?.id || cq.from?.id || '');
      const conn = await db.collection<PlatformConnection>('platform_connections').findOne({
        providerAccountId: `tg-chat-${chatId}`,
        status: 'connected',
      });
      if (conn) {
        const user = await findUserById(conn.userId);
        if (user) {
          await handleTelegramCallbackQuery({
            botToken: masterToken,
            user,
            chatId,
            callbackQueryId: String(cq.id),
            data: String(cq.data || ''),
            appOrigin: origin,
          });
        }
      }
      return NextResponse.json({ ok: true });
    }

    const msg = update.message;
    if (!msg?.chat?.id || msg.from?.is_bot) return NextResponse.json({ ok: true });
    const chatId = String(msg.chat.id);
    const text = String(msg.text || '').trim();

    // 2. Deep Link activation: /start <linkCode>
    if (text.startsWith('/start ')) {
      const code = text.slice('/start '.length).trim();
      const linkDoc = await db.collection<{
        code: string;
        userId: string;
        platformId: string;
        expiresAt: Date;
      }>('telegram_link_tokens').findOne({ code });

      if (!linkDoc || new Date(linkDoc.expiresAt).getTime() < Date.now()) {
        await sendTelegramMessage({
          botToken: masterToken,
          chatId,
          text: '⚠️ Mã liên kết DeepSI đã hết hạn (15 phút). Vui lòng quay lại trang Kết nối nền tảng trên DeepSI để tạo lại link mới.',
        });
        return NextResponse.json({ ok: true });
      }

      const user = await findUserById(linkDoc.userId);
      if (!user) return NextResponse.json({ ok: true });

      const tgHandle = msg.from?.username
        ? `@${msg.from.username}`
        : msg.from?.first_name || `Chat ${chatId}`;

      await upsertClientConnection({
        user,
        platformId: linkDoc.platformId || 'PLT-TG',
        accountLabel: `Telegram ${tgHandle} (DeepSI Bot)`,
        providerAccountId: `tg-chat-${chatId}`,
        authMethod: 'oauth',
        scopes: ['bot.messages', 'workflow.create', 'group.alerts'],
        webhookSubscribed: true,
        encryptedTokens: encryptTokenPayload({
          mode: 'deep-link',
          chatId,
          tgHandle,
        }),
        assignedAgentIds: user.activeAgentIds.slice(0, 1),
      });

      await db.collection('telegram_link_tokens').deleteOne({ code });

      await sendTelegramMessage({
        botToken: masterToken,
        chatId,
        parseMode: 'HTML',
        text: [
          `✅ <b>Liên kết thành công tài khoản DeepSI (${user.email})!</b>`,
          ``,
          `Từ giờ bạn có thể tạo &amp; điều khiển Agent Workflow ngay trong khung chat này:`,
          `• Gõ <code>/create Tạo workflow cho Fanpage ...</code>`,
          `• Gõ <code>/workflows</code> để xem &amp; Bật / Tạm dừng kịch bản`,
          `• Gõ <code>/status</code> để xem kênh kết nối &amp; token tháng`,
        ].join('\n'),
      });
      return NextResponse.json({ ok: true });
    }

    // 3. Linked user workflow commands
    const conn = await db.collection<PlatformConnection>('platform_connections').findOne({
      providerAccountId: `tg-chat-${chatId}`,
      status: 'connected',
    });
    if (!conn) {
      await sendTelegramMessage({
        botToken: masterToken,
        chatId,
        text: '👋 Tài khoản Telegram này chưa liên kết với DeepSI. Vào DeepSI → Kết nối nền tảng → Telegram → bấm "Mở Bot DeepSI 1-Click" để kết nối ngay!',
      });
      return NextResponse.json({ ok: true });
    }

    const user = await findUserById(conn.userId);
    if (!user) return NextResponse.json({ ok: true });

    const handled = await handleTelegramWorkflowCommand({
      botToken: masterToken,
      user,
      chatId,
      text: text || '/help',
      appOrigin: origin,
    });
    if (!handled) {
      // Any plain message to the Master Bot is treated as a workflow creation or help prompt
      await handleTelegramWorkflowCommand({
        botToken: masterToken,
        user,
        chatId,
        text: `/create ${text}`,
        appOrigin: origin,
      });
    }
  } catch {
    // Always return 200 to Telegram
  }

  return NextResponse.json({ ok: true });
}
