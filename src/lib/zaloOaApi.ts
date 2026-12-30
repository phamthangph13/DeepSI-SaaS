import { encryptTokenPayload } from '@/lib/platformOAuth';
import { getDb } from '@/lib/mongodb';

export interface ZaloStoredMessage {
  id: string;
  userId: string;
  connectionId: string;
  customerId: string;
  customerName: string;
  isPage: boolean;
  text: string;
  attachmentUrl?: string;
  attachmentType?: string;
  createdAt: string;
}

export async function storeZaloMessage(msg: ZaloStoredMessage): Promise<void> {
  const db = await getDb();
  await db.collection<ZaloStoredMessage>('zalo_messages').insertOne(msg);
}

export async function listStoredZaloMessages(input: {
  userId: string;
  connectionId: string;
  limit?: number;
}): Promise<ZaloStoredMessage[]> {
  const db = await getDb();
  const docs = await db
    .collection<ZaloStoredMessage>('zalo_messages')
    .find({ userId: input.userId, connectionId: input.connectionId })
    .sort({ createdAt: -1 })
    .limit(input.limit ?? 120)
    .toArray();
  return docs.map((d) => {
    const { _id: _omit, ...rest } = d as ZaloStoredMessage & { _id?: unknown };
    void _omit;
    return rest;
  });
}

function getZaloApiBase(): string {
  return (process.env.ZALO_API_BASE_URL || 'https://openapi.zalo.me').replace(/\/$/, '');
}

export async function refreshZaloOaAccessToken(input: {
  connectionId: string;
  refreshToken: string;
  tokenBundle: Record<string, unknown>;
}): Promise<string | null> {
  const appId = process.env.ZALO_APP_ID?.trim() || '';
  const appSecret = process.env.ZALO_APP_SECRET?.trim() || '';
  if (!appId || !appSecret || !input.refreshToken) return null;

  const res = await fetch('https://oauth.zaloapp.com/v4/oa/access_token', {
    method: 'POST',
    signal: AbortSignal.timeout(8_000),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      secret_key: appSecret,
    },
    body: new URLSearchParams({
      app_id: appId,
      refresh_token: input.refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || typeof json.access_token !== 'string') return null;

  const nextBundle: Record<string, unknown> = {
    ...input.tokenBundle,
    accessToken: json.access_token,
    refreshToken: json.refresh_token || input.refreshToken,
  };
  const encrypted = encryptTokenPayload(nextBundle);
  const expiresInSec = Number(json.expires_in) || 25 * 3600;
  const db = await getDb();
  await db.collection('platform_connections').updateOne(
    { id: input.connectionId },
    {
      $set: {
        encryptedTokens: encrypted,
        tokenExpiresAt: new Date(Date.now() + expiresInSec * 1000).toISOString(),
        updatedAt: new Date().toISOString(),
      },
    }
  );
  input.tokenBundle.accessToken = json.access_token;
  if (json.refresh_token) input.tokenBundle.refreshToken = json.refresh_token;
  return json.access_token;
}

export async function callZaloOaApi<T = Record<string, unknown>>(input: {
  url: string;
  method: 'GET' | 'POST';
  body?: Record<string, unknown>;
  connectionId: string;
  tokenBundle: Record<string, unknown>;
}): Promise<{ ok: boolean; errorCode: number; message: string; data?: T }> {
  const exec = async (token: string) => {
    const res = await fetch(input.url, {
      method: input.method,
      signal: AbortSignal.timeout(8_000),
      headers: {
        access_token: token,
        ...(input.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(input.method === 'POST' ? { body: JSON.stringify(input.body ?? {}) } : {}),
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  };

  const initialToken =
    typeof input.tokenBundle.accessToken === 'string' ? input.tokenBundle.accessToken : '';
  let result = await exec(initialToken);

  // Zalo OA returns error -216 (expired access_token) or -124 (invalid token)
  const errCode = typeof result.json?.error === 'number' ? result.json.error : 0;
  if (
    (result.status === 401 || errCode === -216 || errCode === -124) &&
    typeof input.tokenBundle.refreshToken === 'string' &&
    input.tokenBundle.refreshToken
  ) {
    const fresh = await refreshZaloOaAccessToken({
      connectionId: input.connectionId,
      refreshToken: input.tokenBundle.refreshToken,
      tokenBundle: input.tokenBundle,
    });
    if (fresh) {
      result = await exec(fresh);
    }
  }

  const finalCode = typeof result.json?.error === 'number' ? result.json.error : 0;
  const ok = result.status >= 200 && result.status < 300 && finalCode === 0;
  return {
    ok,
    errorCode: finalCode,
    message: typeof result.json?.message === 'string' ? result.json.message : 'Zalo OA API error',
    data: result.json?.data as T | undefined,
  };
}

export async function sendZaloCustomerMessage(input: {
  userId: string;
  text: string;
  connectionId: string;
  tokenBundle: Record<string, unknown>;
}) {
  return callZaloOaApi<{ message_id?: string }>({
    url: `${getZaloApiBase()}/v3.0/oa/message/cs`,
    method: 'POST',
    body: {
      recipient: { user_id: input.userId },
      message: { text: input.text },
    },
    connectionId: input.connectionId,
    tokenBundle: input.tokenBundle,
  });
}
