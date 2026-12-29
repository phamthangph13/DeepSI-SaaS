import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { upsertClientConnection } from '@/lib/cmsStore';
import { encryptTokenPayload } from '@/lib/platformOAuth';
import { getAppOrigin } from '@/lib/platformOAuthCallback';
import { getTelegramMe, setTelegramWebhook } from '@/lib/telegramApi';
import { getDb } from '@/lib/mongodb';

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const mode = body.mode === 'deep_link' ? 'deep_link' : 'bot_token';
    const platformId =
      typeof body.platformId === 'string' && body.platformId.trim()
        ? body.platformId.trim()
        : 'PLT-TG';
    const origin = getAppOrigin(request);

    // Mode A: 1-Click Deep Link via DeepSI Master Bot
    if (mode === 'deep_link') {
      const masterToken = process.env.TELEGRAM_MASTER_BOT_TOKEN?.trim() || '';
      if (!masterToken) {
        return NextResponse.json(
          {
            error:
              'Hệ thống chưa cấu hình TELEGRAM_MASTER_BOT_TOKEN cho Bot DeepSI chung. Bạn hãy dùng tab "Bot riêng (@BotFather)" bên cạnh (chạy ngay trong 10 giây) hoặc thêm TELEGRAM_MASTER_BOT_TOKEN trên Vercel.',
            needsMasterEnv: true,
          },
          { status: 400 }
        );
      }

      const me = await getTelegramMe(masterToken);
      if (!me.ok || !me.result?.username) {
        return NextResponse.json(
          { error: 'TELEGRAM_MASTER_BOT_TOKEN không hợp lệ hoặc bị Telegram từ chối.' },
          { status: 400 }
        );
      }

      const masterSecret = crypto
        .createHash('sha256')
        .update(masterToken)
        .digest('hex')
        .slice(0, 32);

      // Ensure master webhook is registered on Telegram (only works on HTTPS origins)
      if (origin.startsWith('https://')) {
        await setTelegramWebhook({
          botToken: masterToken,
          webhookUrl: `${origin}/api/webhooks/telegram/master`,
          secretToken: masterSecret,
        });
      }

      const code = crypto.randomBytes(12).toString('base64url');
      const db = await getDb();
      await db.collection('telegram_link_tokens').insertOne({
        code,
        userId: auth.user.id,
        platformId,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        createdAt: new Date().toISOString(),
      });

      return NextResponse.json({
        ok: true,
        botUsername: me.result.username,
        deepLinkUrl: `https://t.me/${me.result.username}?start=${code}`,
        expiresInMinutes: 15,
      });
    }

    // Mode B: Client's own @BotFather Token (instant, zero server env needed!)
    const botToken = typeof body.botToken === 'string' ? body.botToken.trim() : '';
    const customLabel = typeof body.accountLabel === 'string' ? body.accountLabel.trim() : '';
    if (!botToken || !botToken.includes(':')) {
      return NextResponse.json(
        { error: 'Vui lòng dán Bot Token hợp lệ từ @BotFather (dạng 123456:AAH...).' },
        { status: 400 }
      );
    }

    const me = await getTelegramMe(botToken);
    if (!me.ok || !me.result?.id) {
      return NextResponse.json(
        {
          error:
            me.description || 'Telegram từ chối Bot Token này. Vui lòng kiểm tra lại từ @BotFather.',
        },
        { status: 400 }
      );
    }

    const botId = String(me.result.id);
    const botUsername = me.result.username || me.result.first_name || 'TelegramBot';
    const secretToken = crypto.randomBytes(24).toString('hex');
    const accountLabel = customLabel || `@${botUsername}`;

    const encryptedTokens = encryptTokenPayload({
      mode: 'custom-bot',
      botToken,
      botId,
      botUsername,
      secretToken,
    });

    const upserted = await upsertClientConnection({
      user: auth.user,
      platformId,
      accountLabel,
      providerAccountId: botId,
      authMethod: 'oauth',
      scopes: ['bot.messages', 'bot.media', 'workflow.create', 'group.alerts'],
      webhookSubscribed: false,
      encryptedTokens,
      assignedAgentIds: auth.user.activeAgentIds.slice(0, 1),
    });

    if (!upserted.ok) {
      return NextResponse.json({ error: upserted.error }, { status: upserted.status });
    }
    const conn = upserted.connection;

    let webhookSubscribed = false;
    let webhookWarning = '';
    if (origin.startsWith('https://')) {
      const whRes = await setTelegramWebhook({
        botToken,
        webhookUrl: `${origin}/api/webhooks/telegram/${encodeURIComponent(conn.id)}`,
        secretToken,
      });
      webhookSubscribed = whRes.ok;
      if (!whRes.ok) {
        webhookWarning = whRes.description || 'Không thể tự đăng ký Webhook Telegram.';
      }
    } else {
      webhookWarning =
        'Đang chạy localhost (HTTP) nên Telegram chưa đăng ký Webhook — hãy kết nối trên domain HTTPS (Vercel) để nhận tin nhắn 24/7.';
    }

    if (webhookSubscribed) {
      const db = await getDb();
      await db
        .collection('platform_connections')
        .updateOne({ id: conn.id }, { $set: { webhookSubscribed: true } });
    }

    return NextResponse.json({
      ok: true,
      connection: { ...conn, webhookSubscribed },
      botUsername,
      webhookSubscribed,
      webhookWarning,
    });
  } catch {
    return NextResponse.json(
      { error: 'Không thể kết nối Telegram Bot lúc này.' },
      { status: 400 }
    );
  }
}
