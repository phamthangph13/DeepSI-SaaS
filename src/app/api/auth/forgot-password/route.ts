import { NextResponse } from 'next/server';
import { createResetPasswordOtp } from '@/lib/saasStore';
import { sendOtpEmail } from '@/lib/mailer';
import {
  checkRateLimit,
  EMAIL_REGEX,
  generateOtpCode,
  getClientIp,
  hashOtp,
  normalizeEmail,
} from '@/lib/security';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`forgot:${ip}`, 8, 15 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const email = normalizeEmail(body.email);

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json({ error: 'Vui lòng nhập địa chỉ Email hợp lệ.' }, { status: 400 });
    }

    const otp = generateOtpCode();
    const otpHash = hashOtp(email, 'reset-password', otp);
    const result = await createResetPasswordOtp(email, otpHash);

    if (result.cooldownSec) {
      return NextResponse.json(
        { error: `Vui lòng đợi ${result.cooldownSec} giây trước khi gửi lại mã OTP.` },
        { status: 429 }
      );
    }

    if (result.sent) {
      await sendOtpEmail({
        to: email,
        otp,
        purpose: 'reset-password',
        fullName: result.fullName,
      });
    }

    // Generic message prevents email enumeration attacks
    return NextResponse.json({
      ok: true,
      message: 'Nếu email tồn tại trong hệ thống, mã OTP 6 số đã được gửi (hiệu lực 15 phút).',
    });
  } catch (err) {
    console.error('[DeepSI /api/auth/forgot-password]', err);
    return NextResponse.json({ error: 'Không thể gửi yêu cầu lúc này.' }, { status: 500 });
  }
}
