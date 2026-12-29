import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { listAllTickets, updateSupportTicket, type SupportTicket } from '@/lib/saasStore';

export async function GET(request: Request) {
  const auth = await requireApiAuth(['it_support', 'admin']);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const status = url.searchParams.get('status') || undefined;
  const tickets = await listAllTickets(status);
  return NextResponse.json({ ok: true, tickets });
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth(['it_support', 'admin']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const ticketId = typeof body.ticketId === 'string' ? body.ticketId.trim() : '';
    const status =
      body.status === 'open' || body.status === 'in_progress' || body.status === 'resolved'
        ? (body.status as SupportTicket['status'])
        : undefined;
    const itNote = typeof body.itNote === 'string' ? body.itNote : undefined;

    if (!ticketId) {
      return NextResponse.json({ error: 'Thiếu mã ticket.' }, { status: 400 });
    }

    const updated = await updateSupportTicket({
      ticketId,
      status,
      itNote,
      actor: auth.user,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Không tìm thấy ticket.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, ticket: updated });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật ticket.' }, { status: 400 });
  }
}
