import { NextResponse } from 'next/server';
import { verifyAndResetPassword } from '@/lib/saasStore';
import {
  checkRateLimit,
  EMAIL_REGEX,
  getClientIp,
  normalizeEmail,
  OTP_REGEX,
  validatePasswordStrength,
} from '@/lib/security';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`reset:${ip}`, 10, 15 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const email = normalizeEmail(body.email);
    const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json({ error: 'Email không hợp lệ.' }, { status: 400 });
    }
    if (!OTP_REGEX.test(otp)) {
      return NextResponse.json({ error: 'Mã OTP phải gồm đúng 6 chữ số.' }, { status: 400 });
    }
    const passCheck = validatePasswordStrength(newPassword);
    if (!passCheck.ok) {
      return NextResponse.json({ error: passCheck.error }, { status: 400 });
    }

    const result = await verifyAndResetPassword(email, otp, newPassword);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      ok: true,
      message: 'Đặt lại mật khẩu thành công. Các phiên đăng nhập cũ đã được đăng xuất.',
    });
  } catch (err) {
    console.error('[DeepSI /api/auth/reset-password]', err);
    return NextResponse.json({ error: 'Không thể đặt lại mật khẩu lúc này.' }, { status: 500 });
  }
}
