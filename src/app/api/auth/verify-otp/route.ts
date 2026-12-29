import { NextResponse } from 'next/server';
import {
  createSession,
  refreshPendingOtp,
  sanitizeUser,
  verifyPendingAndActivate,
} from '@/lib/saasStore';
import { SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS } from '@/lib/auth';
import {
  checkRateLimit,
  EMAIL_REGEX,
  generateOtpCode,
  getClientIp,
  hashOtp,
  normalizeEmail,
  OTP_REGEX,
} from '@/lib/security';
import { sendOtpEmail } from '@/lib/mailer';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`verify-otp:${ip}`, 15, 15 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const email = normalizeEmail(body.email);
    const action = body.action === 'resend' ? 'resend' : 'verify';

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json({ error: 'Email không hợp lệ.' }, { status: 400 });
    }

    if (action === 'resend') {
      const newOtp = generateOtpCode();
      const newHash = hashOtp(email, 'register', newOtp);
      const refreshed = await refreshPendingOtp(email, newHash);
      if (!refreshed.ok) {
        return NextResponse.json({ error: refreshed.error }, { status: refreshed.status });
      }
      await sendOtpEmail({ to: email, otp: newOtp, purpose: 'register', fullName: refreshed.fullName });
      return NextResponse.json({
        ok: true,
        message: 'Đã gửi lại mã OTP 6 số mới về email của bạn.',
      });
    }

    const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
    if (!OTP_REGEX.test(otp)) {
      return NextResponse.json({ error: 'Mã OTP phải gồm đúng 6 chữ số.' }, { status: 400 });
    }

    const result = await verifyPendingAndActivate(email, otp);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const rawToken = await createSession(result.user.id);
    const res = NextResponse.json({ ok: true, user: sanitizeUser(result.user) });
    res.cookies.set(SESSION_COOKIE_NAME, rawToken, SESSION_COOKIE_OPTIONS);
    return res;
  } catch (err) {
    console.error('[DeepSI /api/auth/verify-otp]', err);
    return NextResponse.json({ error: 'Xác minh OTP thất bại.' }, { status: 500 });
  }
}
