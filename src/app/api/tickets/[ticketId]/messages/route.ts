import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { appendTicketMessage, getTicketByIdForActor } from '@/lib/saasStore';

export async function GET(
  _request: Request,
  context: { params: Promise<{ ticketId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { ticketId } = await context.params;
  const ticket = await getTicketByIdForActor(ticketId, auth.user);
  if (!ticket) {
    return NextResponse.json({ error: 'Không tìm thấy ticket hoặc không có quyền xem.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, ticket });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ ticketId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const { ticketId } = await context.params;
    const body = await request.json();
    const messageBody = typeof body.body === 'string' ? body.body.trim() : '';

    if (messageBody.length < 1 || messageBody.length > 4000) {
      return NextResponse.json(
        { error: 'Tin nhắn phải từ 1 đến 4000 ký tự.' },
        { status: 400 }
      );
    }

    const updated = await appendTicketMessage({
      ticketId,
      actor: auth.user,
      body: messageBody,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Không tìm thấy ticket hoặc không có quyền nhắn.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, ticket: updated }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Không thể gửi tin nhắn lúc này.' }, { status: 400 });
  }
}
