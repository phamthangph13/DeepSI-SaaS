import crypto from 'node:crypto';
import { NextResponse } from 'next/server';

const OAUTH_STATE_COOKIE = 'deepsi_oauth_state';

function getAppOrigin(request: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  }
  const url = new URL(request.url);
  return url.origin;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  if (provider !== 'google' && provider !== 'facebook') {
    return NextResponse.json({ error: 'Unsupported OAuth provider' }, { status: 400 });
  }

  const origin = getAppOrigin(request);
  const reqUrl = new URL(request.url);
  const plan = reqUrl.searchParams.get('plan') === 'mythos' ? 'mythos' : 'free';
  const cycle = reqUrl.searchParams.get('cycle') || '6m';
  const agent = reqUrl.searchParams.get('agent') || '';

  const state = crypto.randomBytes(24).toString('hex');
  const statePayload = JSON.stringify({ state, plan, cycle, agent });
  const redirectUri = `${origin}/api/auth/oauth/${provider}/callback`;

  let authUrl: string | null = null;

  if (provider === 'google') {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      return NextResponse.redirect(`${origin}/dang-nhap?error=google_not_configured`);
    }
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  } else {
    const appId = process.env.FACEBOOK_APP_ID;
    if (!appId) {
      return NextResponse.redirect(`${origin}/dang-nhap?error=facebook_not_configured`);
    }
    const params = new URLSearchParams({
      client_id: appId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'email,public_profile',
      state,
    });
    authUrl = `https://www.facebook.com/v20.0/dialog/oauth?${params.toString()}`;
  }

  const res = NextResponse.redirect(authUrl);
  res.cookies.set(OAUTH_STATE_COOKIE, statePayload, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 600, // 10 minutes
  });
  return res;
}
