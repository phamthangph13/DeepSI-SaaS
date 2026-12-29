import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import { getUserBySessionToken, type SaaSUser, type UserRole } from '@/lib/saasStore';
import { hashSessionToken } from '@/lib/security';

export const SESSION_COOKIE_NAME = 'deepsi_session';

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 60 * 60 * 24 * 30, // 30 days
};

export async function getAuthenticatedUser(): Promise<SaaSUser | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getUserBySessionToken(rawToken);
}

export async function getCurrentSessionTokenHash(): Promise<string | undefined> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return rawToken ? hashSessionToken(rawToken) : undefined;
}

/**
 * Server Component guard: enforces login + optional RBAC allowedRoles.
 */
export async function requireAuth(
  allowedRoles?: UserRole[],
  currentPath?: string
): Promise<SaaSUser> {
  const user = await getAuthenticatedUser();
  if (!user) {
    const nextQuery = currentPath ? `?next=${encodeURIComponent(currentPath)}` : '';
    redirect(`/dang-nhap${nextQuery}`);
  }

  const role: UserRole = user.role ?? 'user';
  if (allowedRoles && !allowedRoles.includes(role)) {
    redirect('/workspace');
  }

  return user;
}

/**
 * API Route guard: returns 401/403 JSON responses if unauthenticated or unauthorized.
 */
export async function requireApiAuth(
  allowedRoles?: UserRole[]
): Promise<{ ok: true; user: SaaSUser } | { ok: false; response: NextResponse }> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Vui lòng đăng nhập để tiếp tục.' }, { status: 401 }),
    };
  }

  const role: UserRole = user.role ?? 'user';
  if (allowedRoles && !allowedRoles.includes(role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Bạn không có quyền thực hiện thao tác này.' },
        { status: 403 }
      ),
    };
  }

  return { ok: true, user };
}
