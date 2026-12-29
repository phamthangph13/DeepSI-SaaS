import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  listAllConnections,
  updateConnectionStatusByStaff,
  type PlatformConnection,
} from '@/lib/cmsStore';

export async function GET() {
  const auth = await requireApiAuth(['it_support', 'admin']);
  if (!auth.ok) return auth.response;

  const connections = await listAllConnections();
  return NextResponse.json({ ok: true, connections });
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth(['it_support', 'admin']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const connectionId = typeof body.connectionId === 'string' ? body.connectionId.trim() : '';
    const status: PlatformConnection['status'] | undefined =
      body.status === 'connected' || body.status === 'revoked' ? body.status : undefined;
    const adminNote = typeof body.adminNote === 'string' ? body.adminNote : undefined;

    if (!connectionId || !status) {
      return NextResponse.json({ error: 'Thiếu mã kết nối hoặc trạng thái.' }, { status: 400 });
    }

    const updated = await updateConnectionStatusByStaff({
      connectionId,
      status,
      adminNote,
      actor: auth.user,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Không tìm thấy kết nối.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, connection: updated });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật trạng thái kết nối.' }, { status: 400 });
  }
}
