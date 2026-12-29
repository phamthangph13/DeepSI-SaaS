import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { listPlatforms, upsertClientConnection } from '@/lib/cmsStore';
import {
  encryptTokenPayload,
  getPlatformOAuthDescriptor,
  type OAuthProviderKey,
} from '@/lib/platformOAuth';
import { fetchTikTokAuthorizedShops } from '@/lib/tiktokShopApi';

export const PLATFORM_OAUTH_COOKIE = 'deepsi_platform_oauth';

export function getAppOrigin(request: Request): string {
  const forwardedHost = request.headers.get('x-forwarded-host');
  const forwardedProto = request.headers.get('x-forwarded-proto') || 'https';
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`.replace(/\/$/, '');
  }
  try {
    const reqOrigin = new URL(request.url).origin;
    if (reqOrigin && reqOrigin !== 'null') {
      return reqOrigin.replace(/\/$/, '');
    }
  } catch {
    // Fallback below
  }
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  }
  return 'http://localhost:3000';
}

export function getPlatformRedirectUri(origin: string, provider: OAuthProviderKey): string {
  if (provider === 'google-sheets' || provider === 'google-mail') {
    return `${origin}/api/auth/oauth/google/callback`;
  }
  if (provider === 'facebook') {
    return `${origin}/api/auth/oauth/facebook/callback`;
  }
  return `${origin}/api/workspace/platforms/oauth/callback`;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function hasMatchingPlatformOAuthState(returnedState: string): Promise<boolean> {
  if (!returnedState) return false;
  const cookieStore = await cookies();
  const raw = cookieStore.get(PLATFORM_OAUTH_COOKIE)?.value;
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed.state === 'string' && safeEqual(parsed.state, returnedState);
  } catch {
    return false;
  }
}

export async function hasPendingPlatformOAuthCookie(): Promise<boolean> {
  const cookieStore = await cookies();
  return Boolean(cookieStore.get(PLATFORM_OAUTH_COOKIE)?.value);
}

export async function handlePlatformOAuthCallback(request: Request): Promise<NextResponse> {
  const origin = getAppOrigin(request);
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.redirect(`${origin}/dang-nhap?next=%2Fworkspace%2Fkenh-ket-noi`);
  }

  const reqUrl = new URL(request.url);
  const code = reqUrl.searchParams.get('code') || reqUrl.searchParams.get('auth_code') || '';
  const state = reqUrl.searchParams.get('state') || '';
  const shopId = reqUrl.searchParams.get('shop_id') || '';
  const oauthError = reqUrl.searchParams.get('error');
  const oauthErrorDesc =
    reqUrl.searchParams.get('error_description') || reqUrl.searchParams.get('error_message') || '';

  const cookieStore = await cookies();
  const rawStateCookie = cookieStore.get(PLATFORM_OAUTH_COOKIE)?.value;

  const failRedirect = (reason: string) => {
    const res = NextResponse.redirect(
      `${origin}/workspace/kenh-ket-noi?oauthError=${encodeURIComponent(reason)}`
    );
    res.cookies.delete(PLATFORM_OAUTH_COOKIE);
    return res;
  };

  if (oauthError) {
    return failRedirect(oauthErrorDesc ? `${oauthError}: ${oauthErrorDesc}` : oauthError);
  }
  if (!code || !rawStateCookie) return failRedirect('missing_code_or_state');

  let saved: {
    state: string;
    platformId: string;
    provider: OAuthProviderKey;
    codeVerifier?: string;
    userId: string;
  };
  try {
    saved = JSON.parse(rawStateCookie);
  } catch {
    return failRedirect('invalid_state');
  }

  if (!safeEqual(saved.state, state) || !saved.platformId || saved.userId !== auth.user.id) {
    return failRedirect('state_mismatch');
  }

  const platforms = await listPlatforms();
  const platform = platforms.find((p) => p.id === saved.platformId && p.enabled);
  if (!platform) return failRedirect('platform_unavailable');

  const descriptor = getPlatformOAuthDescriptor(platform.slug);
  const redirectUri = getPlatformRedirectUri(origin, saved.provider);

  try {
    let accountLabel = `${platform.name} (${auth.user.businessName})`;
    let providerAccountId = '';
    let webhookSubscribed = false;
    let tokenExpiresAt: string | undefined;
    let tokenBundle: Record<string, unknown> = {};

    if (saved.provider === 'facebook') {
      const appId = process.env.FACEBOOK_APP_ID || '';
      const appSecret = process.env.FACEBOOK_APP_SECRET || '';
      const tokenUrl = new URL('https://graph.facebook.com/v21.0/oauth/access_token');
      tokenUrl.searchParams.set('client_id', appId);
      tokenUrl.searchParams.set('client_secret', appSecret);
      tokenUrl.searchParams.set('redirect_uri', redirectUri);
      tokenUrl.searchParams.set('code', code);

      const tokenRes = await fetch(tokenUrl.toString());
      const tokenJson = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        const fbErr = tokenJson?.error?.message || 'facebook_token_exchange_failed';
        return failRedirect(fbErr);
      }

      const pagesRes = await fetch(
        `https://graph.facebook.com/v21.0/me/accounts?limit=50&access_token=${encodeURIComponent(tokenJson.access_token)}`
      );
      const pagesJson = await pagesRes.json();
      const pages = Array.isArray(pagesJson.data)
        ? pagesJson.data.filter(
            (p: { id?: string; access_token?: string }) => p && p.id && p.access_token
          )
        : [];

      if (typeof tokenJson.expires_in === 'number') {
        tokenExpiresAt = new Date(Date.now() + tokenJson.expires_in * 1000).toISOString();
      }

      // Multi-Fanpage support: save ALL Fanpages returned by Meta as independent connections!
      if (pages.length > 0) {
        const savedConnectionIds: string[] = [];
        for (const page of pages) {
          const pId = String(page.id);
          const pName = page.name || `Facebook Page #${pId}`;
          const subRes = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(pId)}/subscribed_apps`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({
                subscribed_fields: 'messages,messaging_postbacks,feed',
                access_token: String(page.access_token),
              }),
            }
          );
          const encryptedPageTokens = encryptTokenPayload({
            userAccessToken: tokenJson.access_token,
            pageId: pId,
            pageAccessToken: page.access_token,
            pagesCount: pages.length,
          });
          const upserted = await upsertClientConnection({
            user: auth.user,
            platformId: platform.id,
            accountLabel: pName,
            providerAccountId: pId,
            authMethod: 'oauth',
            scopes: descriptor.scopes,
            webhookSubscribed: subRes.ok,
            tokenExpiresAt,
            encryptedTokens: encryptedPageTokens,
            assignedAgentIds: auth.user.activeAgentIds.slice(0, 1),
          });
          if (upserted.ok) {
            savedConnectionIds.push(upserted.connection.id);
          }
        }

        const query =
          savedConnectionIds.length > 1
            ? `connected=${encodeURIComponent(platform.id)}&pickPages=${encodeURIComponent(savedConnectionIds.join(','))}`
            : `connected=${encodeURIComponent(platform.id)}`;
        const res = NextResponse.redirect(`${origin}/workspace/kenh-ket-noi?${query}`);
        res.cookies.delete(PLATFORM_OAUTH_COOKIE);
        return res;
      }

      tokenBundle = { userAccessToken: tokenJson.access_token };
    } else if (saved.provider === 'instagram') {
      const fbAppId = process.env.FACEBOOK_APP_ID?.trim() || '';
      const fbAppSecret = process.env.FACEBOOK_APP_SECRET?.trim() || '';
      const igConfigId = process.env.INSTAGRAM_LOGIN_CONFIG_ID?.trim() || '';

      if (fbAppId && fbAppSecret && igConfigId) {
        // Meta Unified Login (Instagram Business / Creator via SUAT)
        const tokenUrl = new URL('https://graph.facebook.com/v21.0/oauth/access_token');
        tokenUrl.searchParams.set('client_id', fbAppId);
        tokenUrl.searchParams.set('client_secret', fbAppSecret);
        tokenUrl.searchParams.set('redirect_uri', redirectUri);
        tokenUrl.searchParams.set('code', code);

        const tokenRes = await fetch(tokenUrl.toString());
        const tokenJson = await tokenRes.json().catch(() => ({}));
        if (!tokenRes.ok || !tokenJson.access_token) {
          return failRedirect(tokenJson?.error?.message || 'instagram_unified_token_failed');
        }

        const suatToken = String(tokenJson.access_token);
        const igAccounts: Array<{ id: string; username: string }> = [];

        // Discover Instagram Business/Creator accounts via linked Pages
        const pagesRes = await fetch(
          `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,instagram_business_account{id,username,name}&limit=50&access_token=${encodeURIComponent(suatToken)}`
        );
        const pagesJson = await pagesRes.json().catch(() => ({}));
        if (Array.isArray(pagesJson.data)) {
          for (const p of pagesJson.data) {
            const ig = p?.instagram_business_account;
            if (ig?.id) {
              igAccounts.push({
                id: String(ig.id),
                username: ig.username || ig.name || p.name || `IG-${ig.id}`,
              });
            }
          }
        }

        if (igAccounts.length > 0) {
          const savedIds: string[] = [];
          for (const ig of igAccounts) {
            const enc = encryptTokenPayload({
              accessToken: suatToken,
              igUserId: ig.id,
              username: ig.username,
              apiHost: 'graph.facebook.com',
            });
            const up = await upsertClientConnection({
              user: auth.user,
              platformId: platform.id,
              accountLabel: ig.username.startsWith('@') ? ig.username : `@${ig.username}`,
              providerAccountId: ig.id,
              authMethod: 'oauth',
              scopes: descriptor.scopes,
              webhookSubscribed: true,
              encryptedTokens: enc,
              assignedAgentIds: auth.user.activeAgentIds.slice(0, 1),
            });
            if (up.ok) savedIds.push(up.connection.id);
          }

          const query =
            savedIds.length > 1
              ? `connected=${encodeURIComponent(platform.id)}&pickPages=${encodeURIComponent(savedIds.join(','))}`
              : `connected=${encodeURIComponent(platform.id)}`;
          const res = NextResponse.redirect(`${origin}/workspace/kenh-ket-noi?${query}`);
          res.cookies.delete(PLATFORM_OAUTH_COOKIE);
          return res;
        }

        // Fallback if token was granted directly without linked Page
        accountLabel = 'Instagram Business (Unified)';
        providerAccountId = `IG-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        webhookSubscribed = true;
        tokenBundle = {
          accessToken: suatToken,
          igUserId: providerAccountId,
          apiHost: 'graph.facebook.com',
        };
      } else {
        const igAppId = process.env.INSTAGRAM_APP_ID || '';
        const igAppSecret = process.env.INSTAGRAM_APP_SECRET || '';
        const tokenRes = await fetch('https://api.instagram.com/oauth/access_token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: igAppId,
            client_secret: igAppSecret,
            grant_type: 'authorization_code',
            redirect_uri: redirectUri,
            code,
          }),
        });
        const tokenJson = await tokenRes.json();
        if (!tokenRes.ok || !tokenJson.access_token) {
          return failRedirect('instagram_token_exchange_failed');
        }

        let finalAccessToken = String(tokenJson.access_token);
        let expiresInSec = 3600;
        try {
          const llUrl = new URL('https://graph.instagram.com/access_token');
          llUrl.searchParams.set('grant_type', 'ig_exchange_token');
          llUrl.searchParams.set('client_secret', igAppSecret);
          llUrl.searchParams.set('access_token', finalAccessToken);
          const llRes = await fetch(llUrl.toString());
          const llJson = await llRes.json().catch(() => ({}));
          if (llRes.ok && typeof llJson.access_token === 'string') {
            finalAccessToken = llJson.access_token;
            expiresInSec = typeof llJson.expires_in === 'number' ? llJson.expires_in : 60 * 24 * 3600;
          }
        } catch {
          // Keep short-lived token as fallback
        }

        const meRes = await fetch(
          `https://graph.instagram.com/v21.0/me?fields=user_id,id,username,account_type&access_token=${encodeURIComponent(finalAccessToken)}`
        );
        const meJson = await meRes.json().catch(() => ({}));
        accountLabel = meJson.username ? `@${meJson.username}` : 'Instagram Professional';
        providerAccountId = String(meJson.user_id || meJson.id || tokenJson.user_id || '');
        webhookSubscribed = true;
        tokenExpiresAt = new Date(Date.now() + expiresInSec * 1000).toISOString();
        tokenBundle = {
          accessToken: finalAccessToken,
          igUserId: providerAccountId,
          username: meJson.username || '',
          apiHost: 'graph.instagram.com',
        };
      }
    } else if (saved.provider === 'zalo') {
      const appId = process.env.ZALO_APP_ID || '';
      const appSecret = process.env.ZALO_APP_SECRET || '';
      const tokenRes = await fetch('https://oauth.zaloapp.com/v4/oa/access_token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          secret_key: appSecret,
        },
        body: new URLSearchParams({
          app_id: appId,
          code,
          code_verifier: saved.codeVerifier || '',
          grant_type: 'authorization_code',
        }),
      });
      const tokenJson = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        return failRedirect('zalo_token_exchange_failed');
      }

      const oaRes = await fetch('https://openapi.zalo.me/v2.0/oa/getoa', {
        headers: { access_token: tokenJson.access_token },
      });
      const oaJson = await oaRes.json().catch(() => ({}));
      accountLabel = oaJson?.data?.name || 'Zalo Official Account';
      providerAccountId = oaJson?.data?.oa_id ? String(oaJson.data.oa_id) : '';
      webhookSubscribed = true;
      tokenExpiresAt = new Date(Date.now() + 25 * 3600 * 1000).toISOString();
      tokenBundle = {
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
      };
    } else if (saved.provider === 'google-sheets' || saved.provider === 'google-mail') {
      const clientId = process.env.GOOGLE_CLIENT_ID || '';
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      const tokenJson = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        return failRedirect('google_token_exchange_failed');
      }

      const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      const userJson = await userRes.json().catch(() => ({}));
      accountLabel = userJson.email || auth.user.email;
      providerAccountId = userJson.sub || '';
      webhookSubscribed = true;
      if (typeof tokenJson.expires_in === 'number') {
        tokenExpiresAt = new Date(Date.now() + tokenJson.expires_in * 1000).toISOString();
      }
      tokenBundle = {
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
      };
    } else if (saved.provider === 'shopee') {
      const partnerId = Number(process.env.SHOPEE_PARTNER_ID || 0);
      const partnerKey = process.env.SHOPEE_PARTNER_KEY || '';
      const host = process.env.SHOPEE_API_HOST || 'https://partner.shopeemobile.com';
      const apiPath = '/api/v2/auth/token/get';
      const timestamp = Math.floor(Date.now() / 1000);
      const sign = crypto
        .createHmac('sha256', partnerKey)
        .update(`${partnerId}${apiPath}${timestamp}`)
        .digest('hex');

      const tokenRes = await fetch(
        `${host}${apiPath}?partner_id=${partnerId}&timestamp=${timestamp}&sign=${sign}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code,
            shop_id: Number(shopId),
            partner_id: partnerId,
          }),
        }
      );
      const tokenJson = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        return failRedirect('shopee_token_exchange_failed');
      }
      accountLabel = `Shopee Shop #${shopId}`;
      providerAccountId = shopId;
      webhookSubscribed = true;
      if (typeof tokenJson.expire_in === 'number') {
        tokenExpiresAt = new Date(Date.now() + tokenJson.expire_in * 1000).toISOString();
      }
      tokenBundle = {
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        shopId,
      };
    } else if (saved.provider === 'tiktok-shop') {
      const appKey = process.env.TIKTOK_SHOP_APP_KEY?.trim() || '';
      const appSecret = process.env.TIKTOK_SHOP_APP_SECRET?.trim() || '';
      const tokenUrl = new URL('https://auth.tiktok-shops.com/api/v2/token/get');
      tokenUrl.searchParams.set('app_key', appKey);
      tokenUrl.searchParams.set('app_secret', appSecret);
      tokenUrl.searchParams.set('auth_code', code);
      tokenUrl.searchParams.set('grant_type', 'authorized_code');

      const tokenRes = await fetch(tokenUrl.toString());
      const tokenJson = await tokenRes.json().catch(() => ({}));
      const data = tokenJson?.data;
      if (!tokenRes.ok || !data?.access_token) {
        const reason = tokenJson?.message
          ? `tiktok_token_failed: ${tokenJson.message}`
          : 'tiktok_token_exchange_failed';
        return failRedirect(reason);
      }

      if (typeof data.access_token_expire_in === 'number') {
        tokenExpiresAt =
          data.access_token_expire_in > 1_000_000_000
            ? new Date(data.access_token_expire_in * 1000).toISOString()
            : new Date(Date.now() + data.access_token_expire_in * 1000).toISOString();
      }

      const authorizedShops = await fetchTikTokAuthorizedShops(data.access_token);
      if (authorizedShops.length > 0) {
        for (const shop of authorizedShops) {
          const shopTokens = encryptTokenPayload({
            accessToken: data.access_token,
            refreshToken: data.refresh_token,
            openId: data.open_id,
            sellerName: data.seller_name,
            shopId: shop.id,
            shopName: shop.name,
            shopCipher: shop.cipher,
            region: shop.region,
            sellerType: shop.seller_type,
          });
          await upsertClientConnection({
            user: auth.user,
            platformId: platform.id,
            accountLabel: shop.region ? `${shop.name} (${shop.region})` : shop.name,
            providerAccountId: shop.id,
            authMethod: 'oauth',
            scopes: descriptor.scopes,
            webhookSubscribed: true,
            tokenExpiresAt,
            encryptedTokens: shopTokens,
            assignedAgentIds: auth.user.activeAgentIds.slice(0, 1),
          });
        }

        const res = NextResponse.redirect(
          `${origin}/workspace/kenh-ket-noi?connected=${encodeURIComponent(platform.id)}`
        );
        res.cookies.delete(PLATFORM_OAUTH_COOKIE);
        return res;
      }

      accountLabel = data.seller_name || 'TikTok Shop';
      providerAccountId = data.open_id || '';
      webhookSubscribed = true;
      tokenBundle = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        openId: data.open_id,
        sellerName: data.seller_name,
      };
    }

    const encryptedTokens = encryptTokenPayload(tokenBundle);
    await upsertClientConnection({
      user: auth.user,
      platformId: platform.id,
      accountLabel,
      providerAccountId,
      authMethod: 'oauth',
      scopes: descriptor.scopes,
      webhookSubscribed,
      tokenExpiresAt,
      encryptedTokens,
      assignedAgentIds: auth.user.activeAgentIds.slice(0, 1),
    });

    const res = NextResponse.redirect(
      `${origin}/workspace/kenh-ket-noi?connected=${encodeURIComponent(platform.id)}`
    );
    res.cookies.delete(PLATFORM_OAUTH_COOKIE);
    return res;
  } catch {
    return failRedirect('oauth_exchange_exception');
  }
}
