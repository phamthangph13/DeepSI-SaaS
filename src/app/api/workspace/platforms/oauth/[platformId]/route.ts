import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { listPlatforms, upsertClientConnection } from '@/lib/cmsStore';
import {
  buildAuthorizeUrl,
  generatePkcePair,
  generateWidgetSnippet,
  getPlatformOAuthDescriptor,
} from '@/lib/platformOAuth';

const PLATFORM_OAUTH_COOKIE = 'deepsi_platform_oauth';

function getAppOrigin(request: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  }
  return new URL(request.url).origin;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ platformId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    const origin = getAppOrigin(request);
    return NextResponse.redirect(`${origin}/dang-nhap?next=%2Fworkspace%2Fkenh-ket-noi`);
  }

  const { platformId } = await context.params;
  const origin = getAppOrigin(request);
  const platforms = await listPlatforms();
  const platform = platforms.find((p) => p.id === platformId && p.enabled);

  if (!platform) {
    return NextResponse.redirect(
      `${origin}/workspace/kenh-ket-noi?oauthError=platform_unavailable`
    );
  }

  if (!platform.allowedPlans.includes(auth.user.plan)) {
    return NextResponse.redirect(
      `${origin}/workspace/kenh-ket-noi?oauthError=plan_required&platform=${encodeURIComponent(platform.name)}`
    );
  }

  const descriptor = getPlatformOAuthDescriptor(platform.slug);

  // Website LiveChat Widget: 1-click auto-provision embed script without external OAuth
  if (descriptor.autoConnectType === 'widget') {
    const tempId = `WEB-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const snippet = generateWidgetSnippet(origin, tempId);
    await upsertClientConnection({
      user: auth.user,
      platformId: platform.id,
      accountLabel: `${auth.user.businessName || 'Website'} LiveChat (${tempId})`,
      providerAccountId: tempId,
      authMethod: 'widget',
      scopes: descriptor.scopes,
      widgetSnippet: snippet,
      webhookSubscribed: true,
      assignedAgentIds: auth.user.activeAgentIds.slice(0, 1),
    });
    return NextResponse.redirect(
      `${origin}/workspace/kenh-ket-noi?connected=${encodeURIComponent(platform.id)}`
    );
  }

  const state = crypto.randomBytes(24).toString('hex');
  const redirectUri = `${origin}/api/workspace/platforms/oauth/${encodeURIComponent(platform.id)}/callback`;

  let codeVerifier: string | undefined;
  let codeChallenge: string | undefined;
  if (descriptor.provider === 'zalo') {
    const pkce = generatePkcePair();
    codeVerifier = pkce.codeVerifier;
    codeChallenge = pkce.codeChallenge;
  }

  const authorizeUrl = buildAuthorizeUrl({
    provider: descriptor.provider,
    redirectUri,
    state,
    codeChallenge,
  });

  if (!authorizeUrl) {
    return NextResponse.redirect(
      `${origin}/workspace/kenh-ket-noi?setupPlatform=${encodeURIComponent(platform.id)}`
    );
  }

  const res = NextResponse.redirect(authorizeUrl);
  res.cookies.set(
    PLATFORM_OAUTH_COOKIE,
    JSON.stringify({
      state,
      platformId: platform.id,
      provider: descriptor.provider,
      codeVerifier,
      userId: auth.user.id,
    }),
    {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 600,
    }
  );
  return res;
}
