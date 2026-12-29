import crypto from 'node:crypto';

export type OAuthProviderKey =
  | 'facebook'
  | 'instagram'
  | 'zalo'
  | 'telegram'
  | 'google-sheets'
  | 'google-mail'
  | 'shopee'
  | 'tiktok-shop'
  | 'website-widget'
  | 'generic';

export interface PlatformOAuthDescriptor {
  provider: OAuthProviderKey;
  protocolLabel: string;
  buttonLabel: string;
  personalFriendly: boolean;
  accountEligibilityNote: string;
  scopes: string[];
  envKeys: string[];
  configured: boolean;
  docsNote: string;
  autoConnectType: 'oauth' | 'widget' | 'quick';
}

export interface EncryptedTokenBundle {
  iv: string;
  tag: string;
  ciphertext: string;
}

function getEncryptionKey(): Buffer {
  const seed =
    process.env.OAUTH_TOKEN_SECRET ||
    process.env.MONGODB_URI ||
    'deepsi-saas-dev-token-encryption-key';
  return crypto.createHash('sha256').update(seed).digest();
}

export function encryptTokenPayload(payload: Record<string, unknown>): EncryptedTokenBundle {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plain = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64url'),
    tag: tag.toString('base64url'),
    ciphertext: encrypted.toString('base64url'),
  };
}

export function decryptTokenPayload(bundle?: EncryptedTokenBundle): Record<string, unknown> | null {
  if (!bundle?.iv || !bundle?.tag || !bundle?.ciphertext) return null;
  try {
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(bundle.iv, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(bundle.tag, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(bundle.ciphertext, 'base64url')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8'));
  } catch {
    return null;
  }
}

export function resolveProviderKey(platformSlug: string): OAuthProviderKey {
  const s = platformSlug.toLowerCase();
  if (s.includes('facebook') || s.includes('messenger')) return 'facebook';
  if (s.includes('instagram') || s.includes('ig')) return 'instagram';
  if (s.includes('zalo')) return 'zalo';
  if (s.includes('telegram') || s.includes('tg')) return 'telegram';
  if (s.includes('sheet') || s.includes('crm') || s.includes('drive')) return 'google-sheets';
  if (s.includes('email') || s.includes('gmail') || s.includes('hrm')) return 'google-mail';
  if (s.includes('shopee')) return 'shopee';
  if (s.includes('tiktok')) return 'tiktok-shop';
  if (s.includes('website') || s.includes('livechat') || s.includes('web')) return 'website-widget';
  return 'generic';
}

export function getPlatformOAuthDescriptor(platformSlug: string): PlatformOAuthDescriptor {
  const provider = resolveProviderKey(platformSlug);

  switch (provider) {
    case 'facebook': {
      const configured = Boolean(process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET);
      return {
        provider,
        protocolLabel: 'Meta Login for Business (OAuth 2.0)',
        buttonLabel: 'Đăng nhập Facebook 1-Click',
        personalFriendly: true,
        accountEligibilityNote: 'Cá nhân tạo Fanpage miễn phí (không cần GPKD)',
        scopes: [
          'pages_show_list',
          'pages_messaging',
          'pages_manage_metadata',
          'pages_read_engagement',
          'pages_manage_posts',
          'pages_manage_engagement',
          'business_management',
        ],
        envKeys: ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'],
        configured,
        docsNote:
          'Lấy Page Access Token từ /me/accounts và tự đăng ký Webhook /{page-id}/subscribed_apps (Meta không mở API cho profile cá nhân).',
        autoConnectType: 'oauth',
      };
    }

    case 'instagram': {
      const unifiedConfigured = Boolean(
        process.env.FACEBOOK_APP_ID &&
          process.env.FACEBOOK_APP_SECRET &&
          process.env.INSTAGRAM_LOGIN_CONFIG_ID
      );
      const legacyConfigured = Boolean(
        process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET
      );
      const configured = unifiedConfigured || legacyConfigured;
      return {
        provider,
        protocolLabel: unifiedConfigured
          ? 'Meta Unified Login (Instagram SUAT)'
          : 'Instagram Login OAuth 2.0',
        buttonLabel: 'Đăng nhập Instagram 1-Click',
        personalFriendly: true,
        accountEligibilityNote: 'Cá nhân bật miễn phí chế độ Creator / Business (không cần GPKD)',
        scopes: [
          'instagram_basic',
          'instagram_manage_messages',
          'instagram_manage_comments',
          'instagram_content_publish',
        ],
        envKeys: ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET', 'INSTAGRAM_LOGIN_CONFIG_ID'],
        configured,
        docsNote:
          'Kết nối qua Meta Unified Login (System User Token không hết hạn, hỗ trợ DM 24/7, Comment-to-DM và đăng ảnh/Reels).',
        autoConnectType: 'oauth',
      };
    }

    case 'zalo': {
      const configured = Boolean(process.env.ZALO_APP_ID && process.env.ZALO_APP_SECRET);
      return {
        provider,
        protocolLabel: 'Zalo OA API v4 (OAuth 2.0 + PKCE)',
        buttonLabel: 'Đăng nhập Zalo OA 1-Click',
        personalFriendly: false,
        accountEligibilityNote: 'Yêu cầu Zalo OA đã xác thực (GPKD / Hộ kinh doanh)',
        scopes: ['oa.message', 'oa.follower', 'oa.info'],
        envKeys: ['ZALO_APP_ID', 'ZALO_APP_SECRET'],
        configured,
        docsNote:
          'Sinh PKCE code_challenge (SHA-256) chuyển hướng oauth.zaloapp.com/v4/oa/permission và tự làm mới Refresh Token (Zalo không cấp API cho nick cá nhân).',
        autoConnectType: 'oauth',
      };
    }

    case 'telegram': {
      const masterConfigured = Boolean(process.env.TELEGRAM_MASTER_BOT_TOKEN);
      return {
        provider,
        protocolLabel: 'Telegram Bot API (Deep Link 1-Click + @BotFather)',
        buttonLabel: 'Kết nối Telegram 1-Click',
        personalFriendly: true,
        accountEligibilityNote: 'Cá nhân & doanh nghiệp dùng miễn phí 100% (không cần GPKD)',
        scopes: ['bot.messages', 'bot.media', 'workflow.create', 'group.alerts'],
        envKeys: masterConfigured ? [] : ['TELEGRAM_MASTER_BOT_TOKEN'],
        configured: true,
        docsNote:
          'Hỗ trợ cả 2 chế độ: kết nối Bot riêng (@BotFather tự cài Webhook bảo mật) và Deep Link 1-Click để tạo/điều khiển Agent Workflow ngay trong Telegram.',
        autoConnectType: 'quick',
      };
    }

    case 'google-sheets': {
      const configured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
      return {
        provider,
        protocolLabel: 'Google Workspace OAuth 2.0 (Sheets + Drive + Gmail)',
        buttonLabel: 'Đăng nhập Google 1-Click',
        personalFriendly: true,
        accountEligibilityNote: 'Dùng trực tiếp Gmail cá nhân (@gmail.com) hoặc Google Workspace',
        scopes: [
          'openid',
          'email',
          'profile',
          'https://www.googleapis.com/auth/spreadsheets',
          'https://www.googleapis.com/auth/drive.readonly',
          'https://www.googleapis.com/auth/gmail.modify',
          'https://www.googleapis.com/auth/gmail.send',
        ],
        envKeys: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
        configured,
        docsNote:
          'Đồng bộ toàn bộ Google Sheets, Google Drive (PDF/Ảnh/Tài liệu) và hộp thư Gmail tự động 24/7.',
        autoConnectType: 'oauth',
      };
    }

    case 'google-mail': {
      const configured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
      return {
        provider,
        protocolLabel: 'Google Workspace OAuth 2.0 (Gmail + Sheets + Drive)',
        buttonLabel: 'Đăng nhập Google / Gmail 1-Click',
        personalFriendly: true,
        accountEligibilityNote: 'Dùng trực tiếp Gmail cá nhân hoặc Email công ty',
        scopes: [
          'openid',
          'email',
          'profile',
          'https://www.googleapis.com/auth/gmail.modify',
          'https://www.googleapis.com/auth/gmail.send',
          'https://www.googleapis.com/auth/spreadsheets',
          'https://www.googleapis.com/auth/drive.readonly',
        ],
        envKeys: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
        configured,
        docsNote:
          'Đọc đầy đủ hộp thư (Inbox, All Mail, Spam, Trash, PDF/Media đính kèm), gửi email và kết nối Google Sheets & Drive.',
        autoConnectType: 'oauth',
      };
    }

    case 'shopee': {
      const configured = Boolean(process.env.SHOPEE_PARTNER_ID && process.env.SHOPEE_PARTNER_KEY);
      return {
        provider,
        protocolLabel: 'Shopee Open Platform v2 (HMAC-SHA256)',
        buttonLabel: 'Đăng nhập Shopee Seller 1-Click',
        personalFriendly: true,
        accountEligibilityNote: 'Cá nhân có gian hàng Shopee Seller kết nối được ngay',
        scopes: ['shop.chat', 'order.read', 'product.inventory'],
        envKeys: ['SHOPEE_PARTNER_ID', 'SHOPEE_PARTNER_KEY'],
        configured,
        docsNote:
          'Ký HMAC-SHA256 cho /api/v2/shop/auth_partner, nhận shop_id + code và đổi token tại /api/v2/auth/token/get.',
        autoConnectType: 'oauth',
      };
    }

    case 'tiktok-shop': {
      const configured = Boolean(
        process.env.TIKTOK_SHOP_SERVICE_ID &&
          process.env.TIKTOK_SHOP_APP_KEY &&
          process.env.TIKTOK_SHOP_APP_SECRET
      );
      return {
        provider,
        protocolLabel: 'TikTok Shop Open API (OAuth 2.0)',
        buttonLabel: 'Đăng nhập TikTok Shop 1-Click',
        personalFriendly: true,
        accountEligibilityNote: 'Cá nhân có tài khoản TikTok Shop Seller dùng được ngay',
        scopes: ['seller.customer_service', 'seller.order.info', 'seller.product.info'],
        envKeys: ['TIKTOK_SHOP_SERVICE_ID', 'TIKTOK_SHOP_APP_KEY', 'TIKTOK_SHOP_APP_SECRET'],
        configured,
        docsNote:
          'Chuyển hướng services.tiktokshop.com/open/authorize?service_id=... và đổi auth_code lấy access_token + refresh_token.',
        autoConnectType: 'oauth',
      };
    }

    case 'website-widget':
      return {
        provider,
        protocolLabel: 'Auto Embed Widget (1-Click)',
        buttonLabel: 'Tạo khung chat Website 1-Click',
        personalFriendly: true,
        accountEligibilityNote: 'Cá nhân dùng miễn phí cho Website / Landing Page',
        scopes: ['widget.chat', 'lead.capture'],
        envKeys: [],
        configured: true,
        docsNote: 'Tự sinh mã nhúng <script> duy nhất cho website — dán 1 dòng trước thẻ </body>.',
        autoConnectType: 'widget',
      };

    default:
      return {
        provider: 'generic',
        protocolLabel: 'Webhook / OAuth Connector',
        buttonLabel: 'Kết nối nhanh 1-Click',
        personalFriendly: true,
        accountEligibilityNote: 'Hỗ trợ kết nối qua Webhook chuẩn',
        scopes: ['webhook.events'],
        envKeys: [],
        configured: true,
        docsNote: 'Tự sinh endpoint Webhook & khóa kết nối để đồng bộ dữ liệu hai chiều với DeepSI.',
        autoConnectType: 'quick',
      };
  }
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  // Zalo OA v4 requires exactly 43-char alphanumeric code_verifier
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.randomBytes(43);
  let codeVerifier = '';
  for (let i = 0; i < 43; i++) {
    codeVerifier += alphabet[bytes[i] % alphabet.length];
  }
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier, 'ascii')
    .digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function buildAuthorizeUrl(input: {
  provider: OAuthProviderKey;
  redirectUri: string;
  state: string;
  codeChallenge?: string;
}): string | null {
  const { provider, redirectUri, state, codeChallenge } = input;

  if (provider === 'facebook') {
    const appId = process.env.FACEBOOK_APP_ID;
    if (!appId) return null;
    const configId = process.env.FACEBOOK_LOGIN_CONFIG_ID?.trim();
    const params = new URLSearchParams({
      client_id: appId,
      redirect_uri: redirectUri,
      response_type: 'code',
      state,
    });
    if (configId) {
      // Meta Facebook Login for Business standard: pass config_id without hardcoded scope
      params.set('config_id', configId);
      params.set('override_default_response_type', 'true');
    } else {
      params.set(
        'scope',
        'pages_show_list,pages_messaging,pages_manage_metadata,pages_read_engagement,pages_manage_posts,pages_manage_engagement,business_management'
      );
      params.set('auth_type', 'rerequest');
    }
    return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
  }

  if (provider === 'instagram') {
    const fbAppId = process.env.FACEBOOK_APP_ID?.trim();
    const igConfigId = process.env.INSTAGRAM_LOGIN_CONFIG_ID?.trim();
    if (fbAppId && igConfigId) {
      // Meta Unified Login for Instagram (SUAT — never expires)
      const params = new URLSearchParams({
        client_id: fbAppId,
        redirect_uri: redirectUri,
        response_type: 'code',
        config_id: igConfigId,
        override_default_response_type: 'true',
        state,
      });
      return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
    }
    const igAppId = process.env.INSTAGRAM_APP_ID;
    if (!igAppId) return null;
    const params = new URLSearchParams({
      client_id: igAppId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope:
        'instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments,instagram_business_content_publish',
      state,
    });
    return `https://www.instagram.com/oauth/authorize?${params.toString()}`;
  }

  if (provider === 'zalo') {
    const appId = process.env.ZALO_APP_ID;
    if (!appId || !codeChallenge) return null;
    const params = new URLSearchParams({
      app_id: appId,
      redirect_uri: redirectUri,
      code_challenge: codeChallenge,
      state,
    });
    return `https://oauth.zaloapp.com/v4/oa/permission?${params.toString()}`;
  }

  if (provider === 'google-sheets' || provider === 'google-mail') {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return null;
    const scope = [
      'openid',
      'email',
      'profile',
      'https://www.googleapis.com/auth/gmail.modify',
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/drive.readonly',
    ].join(' ');
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      access_type: 'offline',
      include_granted_scopes: 'true',
      prompt: 'consent',
      scope,
      state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  if (provider === 'shopee') {
    const partnerId = process.env.SHOPEE_PARTNER_ID;
    const partnerKey = process.env.SHOPEE_PARTNER_KEY;
    if (!partnerId || !partnerKey) return null;
    const host =
      process.env.SHOPEE_API_HOST || 'https://partner.shopeemobile.com';
    const apiPath = '/api/v2/shop/auth_partner';
    const timestamp = Math.floor(Date.now() / 1000);
    const baseString = `${partnerId}${apiPath}${timestamp}`;
    const sign = crypto.createHmac('sha256', partnerKey).update(baseString).digest('hex');
    const callbackWithState = `${redirectUri}?state=${encodeURIComponent(state)}`;
    const params = new URLSearchParams({
      partner_id: partnerId,
      timestamp: String(timestamp),
      sign,
      redirect: callbackWithState,
    });
    return `${host}${apiPath}?${params.toString()}`;
  }

  if (provider === 'tiktok-shop') {
    const serviceId = process.env.TIKTOK_SHOP_SERVICE_ID;
    if (!serviceId) return null;
    const host = process.env.TIKTOK_SHOP_AUTH_HOST || 'https://services.tiktokshop.com';
    const params = new URLSearchParams({
      service_id: serviceId,
      state,
    });
    return `${host}/open/authorize?${params.toString()}`;
  }

  return null;
}

export function generateWidgetSnippet(origin: string, connectionId: string): string {
  return `<script src="${origin}/deepsi-widget.js" data-channel="${connectionId}" async></script>`;
}
