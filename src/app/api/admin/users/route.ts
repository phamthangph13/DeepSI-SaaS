import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { adminUpdateUser, type PlanTier, type UserRole, type UserStatus } from '@/lib/saasStore';

export async function PATCH(request: Request) {
  const auth = await requireApiAuth(['admin']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const targetUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
    const role =
      body.role === 'user' || body.role === 'it_support' || body.role === 'admin'
        ? (body.role as UserRole)
        : undefined;
    const status =
      body.status === 'active' || body.status === 'suspended'
        ? (body.status as UserStatus)
        : undefined;
    const plan =
      body.plan === 'free' || body.plan === 'mythos' ? (body.plan as PlanTier) : undefined;

    if (!targetUserId) {
      return NextResponse.json({ error: 'Thiếu userId.' }, { status: 400 });
    }

    const result = await adminUpdateUser({
      targetUserId,
      role,
      status,
      plan,
      actor: auth.user,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật người dùng.' }, { status: 400 });
  }
}
