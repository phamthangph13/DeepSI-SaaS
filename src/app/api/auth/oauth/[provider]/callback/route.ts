import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createSession, findOrCreateOAuthUser, type PlanTier } from '@/lib/saasStore';
import { SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS } from '@/lib/auth';
import { listAgentRoles } from '@/lib/cmsStore';
import type { BillingCycleId } from '@/data/pricing';
import { EMAIL_REGEX, normalizeEmail } from '@/lib/security';
import {
  handlePlatformOAuthCallback,
  hasMatchingPlatformOAuthState,
} from '@/lib/platformOAuthCallback';

const OAUTH_STATE_COOKIE = 'deepsi_oauth_state';

function getAppOrigin(request: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  }
  return new URL(request.url).origin;
}

function safeCompareState(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  const origin = getAppOrigin(request);

  if (provider !== 'google' && provider !== 'facebook') {
    return NextResponse.redirect(`${origin}/dang-nhap?error=oauth_failed`);
  }

  const reqUrl = new URL(request.url);
  const code = reqUrl.searchParams.get('code');
  const returnedState = reqUrl.searchParams.get('state') || '';

  // If this OAuth callback belongs to a Workspace Platform Connection (Google Sheets/Gmail/Facebook Fanpage), delegate directly!
  if (await hasMatchingPlatformOAuthState(returnedState)) {
    return handlePlatformOAuthCallback(request);
  }

  const cookieStore = await cookies();
  const rawStateCookie = cookieStore.get(OAUTH_STATE_COOKIE)?.value;

  if (!code || !rawStateCookie) {
    return NextResponse.redirect(`${origin}/dang-nhap?error=oauth_cancelled`);
  }

  let savedState = '';
  let plan: PlanTier = 'free';
  let billingCycle: BillingCycleId = '6m';
  let agentSlug = '';

  try {
    const parsed = JSON.parse(rawStateCookie);
    savedState = typeof parsed.state === 'string' ? parsed.state : '';
    plan = parsed.plan === 'mythos' ? 'mythos' : 'free';
    if (
      parsed.cycle === '1m' ||
      parsed.cycle === '3m' ||
      parsed.cycle === '6m' ||
      parsed.cycle === '1y'
    ) {
      billingCycle = parsed.cycle;
    }
    agentSlug = typeof parsed.agent === 'string' ? parsed.agent : '';
  } catch {
    return NextResponse.redirect(`${origin}/dang-nhap?error=oauth_state_invalid`);
  }

  if (!savedState || !safeCompareState(savedState, returnedState)) {
    return NextResponse.redirect(`${origin}/dang-nhap?error=oauth_state_invalid`);
  }

  const redirectUri = `${origin}/api/auth/oauth/${provider}/callback`;

  try {
    let email = '';
    let fullName = '';
    let providerId = '';

    if (provider === 'google') {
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
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.access_token) {
        return NextResponse.redirect(`${origin}/dang-nhap?error=oauth_failed`);
      }

      const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = await profileRes.json();
      if (!profile.email || !profile.email_verified) {
        return NextResponse.redirect(`${origin}/dang-nhap?error=oauth_email_required`);
      }
      email = normalizeEmail(profile.email);
      fullName = typeof profile.name === 'string' ? profile.name : '';
      providerId = String(profile.sub || '');
    } else {
      const appId = process.env.FACEBOOK_APP_ID || '';
      const appSecret = process.env.FACEBOOK_APP_SECRET || '';
      const tokenUrl = new URL('https://graph.facebook.com/v20.0/oauth/access_token');
      tokenUrl.searchParams.set('client_id', appId);
      tokenUrl.searchParams.set('client_secret', appSecret);
      tokenUrl.searchParams.set('redirect_uri', redirectUri);
      tokenUrl.searchParams.set('code', code);

      const tokenRes = await fetch(tokenUrl.toString());
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.access_token) {
        return NextResponse.redirect(`${origin}/dang-nhap?error=oauth_failed`);
      }

      const profileUrl = new URL('https://graph.facebook.com/me');
      profileUrl.searchParams.set('fields', 'id,name,email');
      profileUrl.searchParams.set('access_token', tokenData.access_token);
      const profileRes = await fetch(profileUrl.toString());
      const profile = await profileRes.json();
      if (!profile.email) {
        return NextResponse.redirect(`${origin}/dang-nhap?error=oauth_email_required`);
      }
      email = normalizeEmail(profile.email);
      fullName = typeof profile.name === 'string' ? profile.name : '';
      providerId = String(profile.id || '');
    }

    if (!EMAIL_REGEX.test(email) || !providerId) {
      return NextResponse.redirect(`${origin}/dang-nhap?error=oauth_email_required`);
    }

    const allAgents = agentSlug ? await listAgentRoles() : [];
    const initialAgentId = agentSlug
      ? allAgents.find((a) => a.slug === agentSlug)?.id
      : undefined;

    const user = await findOrCreateOAuthUser({
      email,
      fullName,
      provider,
      providerId,
      plan,
      billingCycle,
      initialAgentId,
    });

    const rawToken = await createSession(user.id);
    const res = NextResponse.redirect(`${origin}/workspace`);
    res.cookies.delete(OAUTH_STATE_COOKIE);
    res.cookies.set(SESSION_COOKIE_NAME, rawToken, SESSION_COOKIE_OPTIONS);
    return res;
  } catch (err) {
    console.error(`[DeepSI OAuth ${provider}]`, err);
    return NextResponse.redirect(`${origin}/dang-nhap?error=oauth_failed`);
  }
}
