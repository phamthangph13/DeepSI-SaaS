import { NextResponse } from 'next/server';
import { authenticateUser, createSession, sanitizeUser } from '@/lib/saasStore';
import { SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS } from '@/lib/auth';
import {
  checkRateLimit,
  EMAIL_REGEX,
  getClientIp,
  normalizeEmail,
} from '@/lib/security';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`login:${ip}`, 20, 15 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều lần thử đăng nhập. Vui lòng đợi ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const email = normalizeEmail(body.email ?? body.contact);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!EMAIL_REGEX.test(email) || !password) {
      return NextResponse.json(
        { error: 'Vui lòng nhập Email và mật khẩu hợp lệ.' },
        { status: 400 }
      );
    }

    const result = await authenticateUser(email, password);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, requiresOtp: result.requiresOtp ?? false },
        { status: result.status }
      );
    }

    const rawToken = await createSession(result.user.id);
    const res = NextResponse.json({ ok: true, user: sanitizeUser(result.user) });
    res.cookies.set(SESSION_COOKIE_NAME, rawToken, SESSION_COOKIE_OPTIONS);
    return res;
  } catch (err) {
    console.error('[DeepSI /api/auth/login]', err);
    return NextResponse.json({ error: 'Đăng nhập thất bại.' }, { status: 500 });
  }
}
