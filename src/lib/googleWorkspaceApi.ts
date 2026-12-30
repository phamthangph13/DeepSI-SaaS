import { getDb } from '@/lib/mongodb';
import { encryptTokenPayload } from '@/lib/platformOAuth';

export async function refreshGoogleAccessToken(input: {
  connectionId: string;
  refreshToken: string;
  tokenBundle: Record<string, unknown>;
}): Promise<string | null> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret || !input.refreshToken) return null;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    signal: AbortSignal.timeout(8_000),
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: input.refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || typeof json.access_token !== 'string') return null;

  const nextBundle = { ...input.tokenBundle, accessToken: json.access_token };
  const encrypted = encryptTokenPayload(nextBundle);
  const db = await getDb();
  await db.collection('platform_connections').updateOne(
    { id: input.connectionId },
    {
      $set: {
        encryptedTokens: encrypted,
        tokenExpiresAt:
          typeof json.expires_in === 'number'
            ? new Date(Date.now() + json.expires_in * 1000).toISOString()
            : undefined,
        updatedAt: new Date().toISOString(),
      },
    }
  );
  input.tokenBundle.accessToken = json.access_token;
  return json.access_token;
}

export async function fetchWithGoogleAutoRefresh(
  url: string,
  init: RequestInit,
  connId: string,
  tokens: Record<string, unknown>
): Promise<Response> {
  const accessToken = typeof tokens.accessToken === 'string' ? tokens.accessToken : '';
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  let res = await fetch(url, {
    ...init,
    headers,
    signal: init.signal ?? AbortSignal.timeout(8_000),
  });

  if (res.status === 401 && typeof tokens.refreshToken === 'string' && tokens.refreshToken) {
    const newAccess = await refreshGoogleAccessToken({
      connectionId: connId,
      refreshToken: tokens.refreshToken,
      tokenBundle: tokens,
    });
    if (newAccess) {
      headers.set('Authorization', `Bearer ${newAccess}`);
      res = await fetch(url, {
        ...init,
        headers,
        signal: init.signal ?? AbortSignal.timeout(8_000),
      });
    }
  }
  return res;
}

export function encodeGmailMime(to: string, subject: string, body: string): string {
  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
  const raw = [
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    body,
  ].join('\r\n');
  return Buffer.from(raw, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
