import crypto from 'node:crypto';
import { encryptTokenPayload } from '@/lib/platformOAuth';
import { getDb } from '@/lib/mongodb';

const TIKTOK_API_BASE = 'https://open-api.tiktokglobalshop.com';
const TIKTOK_AUTH_BASE = 'https://auth.tiktok-shops.com';

export interface TikTokAuthorizedShop {
  id: string;
  name: string;
  cipher: string;
  region: string;
  seller_type?: string;
}

/**
 * Official TikTok Shop Open API v2 HMAC-SHA256 signature generator.
 * 1. Exclude `sign` and `access_token` from query params
 * 2. Sort remaining keys alphabetically and concatenate `{key}{value}`
 * 3. Build base string: `{app_secret}{pathname}{sortedParams}{rawBody}{app_secret}`
 * 4. HMAC-SHA256 hex digest with key = app_secret
 */
export function signTikTokShopRequest(input: {
  appSecret: string;
  pathname: string;
  queryParams: Record<string, string>;
  rawBody?: string;
}): string {
  const keys = Object.keys(input.queryParams)
    .filter((k) => k !== 'sign' && k !== 'access_token')
    .sort();
  let paramStr = '';
  for (const k of keys) {
    paramStr += `${k}${input.queryParams[k]}`;
  }
  const baseString = `${input.appSecret}${input.pathname}${paramStr}${input.rawBody || ''}${input.appSecret}`;
  return crypto.createHmac('sha256', input.appSecret).update(baseString, 'utf8').digest('hex');
}

export async function refreshTikTokAccessToken(input: {
  connectionId: string;
  refreshToken: string;
  tokenBundle: Record<string, unknown>;
}): Promise<string | null> {
  const appKey = process.env.TIKTOK_SHOP_APP_KEY?.trim() || '';
  const appSecret = process.env.TIKTOK_SHOP_APP_SECRET?.trim() || '';
  if (!appKey || !appSecret || !input.refreshToken) return null;

  const url = new URL(`${TIKTOK_AUTH_BASE}/api/v2/token/refresh`);
  url.searchParams.set('app_key', appKey);
  url.searchParams.set('app_secret', appSecret);
  url.searchParams.set('refresh_token', input.refreshToken);
  url.searchParams.set('grant_type', 'refresh_token');

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8_000) });
  const json = await res.json().catch(() => ({}));
  const data = json?.data;
  if (!res.ok || typeof data?.access_token !== 'string') return null;

  const nextBundle: Record<string, unknown> = {
    ...input.tokenBundle,
    accessToken: data.access_token,
    refreshToken: data.refresh_token || input.refreshToken,
  };
  const encrypted = encryptTokenPayload(nextBundle);
  const expireAt =
    typeof data.access_token_expire_in === 'number' && data.access_token_expire_in > 1_000_000_000
      ? new Date(data.access_token_expire_in * 1000).toISOString()
      : typeof data.access_token_expire_in === 'number'
        ? new Date(Date.now() + data.access_token_expire_in * 1000).toISOString()
        : undefined;

  const db = await getDb();
  await db.collection('platform_connections').updateOne(
    { id: input.connectionId },
    {
      $set: {
        encryptedTokens: encrypted,
        ...(expireAt ? { tokenExpiresAt: expireAt } : {}),
        updatedAt: new Date().toISOString(),
      },
    }
  );
  input.tokenBundle.accessToken = data.access_token;
  if (data.refresh_token) input.tokenBundle.refreshToken = data.refresh_token;
  return data.access_token;
}

export async function callTikTokShopApi<T = Record<string, unknown>>(input: {
  method: 'GET' | 'POST';
  pathname: string;
  query?: Record<string, string>;
  body?: Record<string, unknown>;
  accessToken: string;
  connectionId?: string;
  tokenBundle?: Record<string, unknown>;
}): Promise<{ ok: boolean; code: number; message: string; data?: T }> {
  const appKey = process.env.TIKTOK_SHOP_APP_KEY?.trim() || '';
  const appSecret = process.env.TIKTOK_SHOP_APP_SECRET?.trim() || '';
  if (!appKey || !appSecret) {
    return {
      ok: false,
      code: -1,
      message: 'Thiếu TIKTOK_SHOP_APP_KEY hoặc TIKTOK_SHOP_APP_SECRET trên server.',
    };
  }

  const exec = async (token: string) => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const queryParams: Record<string, string> = {
      ...(input.query || {}),
      app_key: appKey,
      timestamp,
    };
    const rawBody = input.method === 'POST' ? JSON.stringify(input.body ?? {}) : '';
    const sign = signTikTokShopRequest({
      appSecret,
      pathname: input.pathname,
      queryParams,
      rawBody,
    });

    const url = new URL(`${TIKTOK_API_BASE}${input.pathname}`);
    for (const [k, v] of Object.entries(queryParams)) {
      url.searchParams.set(k, v);
    }
    url.searchParams.set('sign', sign);

    const res = await fetch(url.toString(), {
      method: input.method,
      signal: AbortSignal.timeout(8_000),
      headers: {
        'Content-Type': 'application/json',
        'x-tts-access-token': token,
      },
      ...(input.method === 'POST' ? { body: rawBody } : {}),
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  };

  let result = await exec(input.accessToken);
  const expired =
    result.status === 401 ||
    result.json?.code === 105002 ||
    result.json?.code === 105003 ||
    String(result.json?.message || '')
      .toLowerCase()
      .includes('token expired');

  if (
    expired &&
    input.connectionId &&
    input.tokenBundle &&
    typeof input.tokenBundle.refreshToken === 'string' &&
    input.tokenBundle.refreshToken
  ) {
    const fresh = await refreshTikTokAccessToken({
      connectionId: input.connectionId,
      refreshToken: input.tokenBundle.refreshToken,
      tokenBundle: input.tokenBundle,
    });
    if (fresh) {
      result = await exec(fresh);
    }
  }

  const code = typeof result.json?.code === 'number' ? result.json.code : result.status;
  const ok = result.status >= 200 && result.status < 300 && code === 0;
  return {
    ok,
    code,
    message: typeof result.json?.message === 'string' ? result.json.message : 'TikTok Shop API error',
    data: result.json?.data as T | undefined,
  };
}

export async function fetchTikTokAuthorizedShops(
  accessToken: string
): Promise<TikTokAuthorizedShop[]> {
  const res = await callTikTokShopApi<{ shops?: TikTokAuthorizedShop[] }>({
    method: 'GET',
    pathname: '/authorization/202309/shops',
    accessToken,
  });
  if (!res.ok || !Array.isArray(res.data?.shops)) return [];
  return res.data.shops;
}
