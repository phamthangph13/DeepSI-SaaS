import { NextResponse } from 'next/server';
import { getAuthenticatedUser, getCurrentSessionTokenHash } from '@/lib/auth';
import { changeUserPassword } from '@/lib/saasStore';
import { checkRateLimit, getClientIp, validatePasswordStrength } from '@/lib/security';

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Vui lòng đăng nhập để đổi mật khẩu.' }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rate = checkRateLimit(`change-pass:${user.id}:${ip}`, 10, 15 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!currentPassword) {
      return NextResponse.json({ error: 'Vui lòng nhập mật khẩu hiện tại.' }, { status: 400 });
    }
    const passCheck = validatePasswordStrength(newPassword);
    if (!passCheck.ok) {
      return NextResponse.json({ error: passCheck.error }, { status: 400 });
    }

    const sessionHash = await getCurrentSessionTokenHash();
    const result = await changeUserPassword(user.id, currentPassword, newPassword, sessionHash);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      ok: true,
      message: 'Đã đổi mật khẩu thành công và đăng xuất các thiết bị khác.',
    });
  } catch (err) {
    console.error('[DeepSI /api/auth/change-password]', err);
    return NextResponse.json({ error: 'Không thể đổi mật khẩu lúc này.' }, { status: 500 });
  }
}
