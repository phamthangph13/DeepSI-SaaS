import crypto from 'node:crypto';
import { getDb } from '@/lib/mongodb';
import { encryptTokenPayload } from '@/lib/platformOAuth';

const SHOPEE_API_BASE = 'https://partner.shopeemobile.com';

/**
 * Official Shopee Open Platform v2 HMAC-SHA256 signature generator.
 * Base string for shop API: `{partner_id}{path}{timestamp}{access_token}{shop_id}`
 */
export function signShopeeRequest(input: {
  partnerId: string;
  partnerKey: string;
  path: string;
  timestamp: number;
  accessToken?: string;
  shopId?: string;
}): string {
  const baseString = `${input.partnerId}${input.path}${input.timestamp}${input.accessToken || ''}${input.shopId || ''}`;
  return crypto
    .createHmac('sha256', input.partnerKey)
    .update(baseString, 'utf8')
    .digest('hex');
}

export async function refreshShopeeAccessToken(input: {
  connectionId: string;
  shopId: string;
  refreshToken: string;
  tokenBundle: Record<string, unknown>;
}): Promise<string | null> {
  const partnerId = process.env.SHOPEE_PARTNER_ID?.trim() || '';
  const partnerKey = process.env.SHOPEE_PARTNER_KEY?.trim() || '';
  if (!partnerId || !partnerKey || !input.refreshToken || !input.shopId) return null;

  const path = '/api/v2/auth/access_token/get';
  const timestamp = Math.floor(Date.now() / 1000);
  const sign = signShopeeRequest({ partnerId, partnerKey, path, timestamp });
  const url = `${SHOPEE_API_BASE}${path}?partner_id=${encodeURIComponent(partnerId)}&timestamp=${timestamp}&sign=${sign}`;

  const res = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(8_000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      refresh_token: input.refreshToken,
      partner_id: Number(partnerId),
      shop_id: Number(input.shopId),
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || typeof json?.access_token !== 'string') return null;

  const nextBundle: Record<string, unknown> = {
    ...input.tokenBundle,
    accessToken: json.access_token,
    refreshToken: json.refresh_token || input.refreshToken,
  };
  const db = await getDb();
  await db.collection('platform_connections').updateOne(
    { id: input.connectionId },
    {
      $set: {
        encryptedTokens: encryptTokenPayload(nextBundle),
        ...(typeof json.expire_in === 'number'
          ? { tokenExpiresAt: new Date(Date.now() + json.expire_in * 1000).toISOString() }
          : {}),
        updatedAt: new Date().toISOString(),
      },
    }
  );
  input.tokenBundle.accessToken = json.access_token;
  if (json.refresh_token) input.tokenBundle.refreshToken = json.refresh_token;
  return json.access_token;
}

export async function callShopeeOpenApi<T = Record<string, unknown>>(input: {
  method: 'GET' | 'POST';
  path: string;
  query?: Record<string, string>;
  body?: Record<string, unknown>;
  accessToken: string;
  shopId: string;
  connectionId?: string;
  tokenBundle?: Record<string, unknown>;
}): Promise<{ ok: boolean; error: string; message: string; data?: T }> {
  const partnerId = process.env.SHOPEE_PARTNER_ID?.trim() || '';
  const partnerKey = process.env.SHOPEE_PARTNER_KEY?.trim() || '';
  if (!partnerId || !partnerKey) {
    return {
      ok: false,
      error: 'missing_credentials',
      message:
        'Shopee Open Platform đang chờ cấp SHOPEE_PARTNER_ID / SHOPEE_PARTNER_KEY trên server.',
    };
  }

  const exec = async (token: string) => {
    const timestamp = Math.floor(Date.now() / 1000);
    const sign = signShopeeRequest({
      partnerId,
      partnerKey,
      path: input.path,
      timestamp,
      accessToken: token,
      shopId: input.shopId,
    });
    const url = new URL(`${SHOPEE_API_BASE}${input.path}`);
    url.searchParams.set('partner_id', partnerId);
    url.searchParams.set('timestamp', String(timestamp));
    url.searchParams.set('access_token', token);
    url.searchParams.set('shop_id', input.shopId);
    url.searchParams.set('sign', sign);
    for (const [k, v] of Object.entries(input.query || {})) {
      url.searchParams.set(k, v);
    }

    const res = await fetch(url.toString(), {
      method: input.method,
      signal: AbortSignal.timeout(8_000),
      headers: { 'Content-Type': 'application/json' },
      ...(input.method === 'POST' ? { body: JSON.stringify(input.body ?? {}) } : {}),
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  };

  let result = await exec(input.accessToken);
  if (
    (result.status === 403 || result.json?.error === 'error_auth') &&
    input.connectionId &&
    input.tokenBundle &&
    typeof input.tokenBundle.refreshToken === 'string' &&
    input.tokenBundle.refreshToken
  ) {
    const fresh = await refreshShopeeAccessToken({
      connectionId: input.connectionId,
      shopId: input.shopId,
      refreshToken: input.tokenBundle.refreshToken,
      tokenBundle: input.tokenBundle,
    });
    if (fresh) result = await exec(fresh);
  }

  const errCode = typeof result.json?.error === 'string' ? result.json.error : '';
  const ok = result.status >= 200 && result.status < 300 && !errCode;
  return {
    ok,
    error: errCode,
    message: typeof result.json?.message === 'string' ? result.json.message : errCode || 'OK',
    data: result.json?.response as T | undefined,
  };
}
