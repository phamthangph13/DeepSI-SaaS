import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  approveAndExecutePendingApproval,
  listUserApprovals,
  rejectPendingApproval,
} from '@/lib/approvals';

export async function GET() {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const approvals = await listUserApprovals(auth.user.id, 60);
  return NextResponse.json({ ok: true, approvals });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const action = body.action === 'approve' ? 'approve' : body.action === 'reject' ? 'reject' : '';

    if (!id || !action) {
      return NextResponse.json(
        { error: 'Thiếu mã yêu cầu (id) hoặc hành động (approve / reject).' },
        { status: 400 }
      );
    }

    if (action === 'reject') {
      const updated = await rejectPendingApproval(auth.user.id, id);
      if (!updated) {
        return NextResponse.json(
          { error: 'Không tìm thấy yêu cầu đang chờ duyệt.' },
          { status: 404 }
        );
      }
      return NextResponse.json({
        ok: true,
        outcome: 'Đã từ chối yêu cầu.',
        approval: updated,
      });
    }

    const result = await approveAndExecutePendingApproval(auth.user.id, id);
    if (!result.approval) {
      return NextResponse.json({ error: result.outcome }, { status: 404 });
    }
    return NextResponse.json({
      ok: result.ok,
      outcome: result.outcome,
      approval: result.approval,
    });
  } catch {
    return NextResponse.json({ error: 'Không thể xử lý yêu cầu duyệt.' }, { status: 400 });
  }
}
