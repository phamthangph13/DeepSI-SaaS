import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  createSupportTicket,
  listUserTickets,
  type SupportTicket,
  type TicketPriority,
} from '@/lib/saasStore';

const VALID_TYPES = new Set<SupportTicket['type']>([
  'setup-1-1',
  'custom-role',
  'channel-integration',
  'other',
]);

const VALID_PRIORITIES = new Set<TicketPriority>(['low', 'normal', 'high', 'urgent']);

export async function GET() {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const tickets = await listUserTickets(auth.user.id);
  return NextResponse.json({ ok: true, tickets });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const type: SupportTicket['type'] = VALID_TYPES.has(body.type) ? body.type : 'setup-1-1';
    const priority: TicketPriority = VALID_PRIORITIES.has(body.priority) ? body.priority : 'normal';
    const relatedChannel =
      typeof body.relatedChannel === 'string' ? body.relatedChannel.trim() : undefined;
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const agentSlug = typeof body.agentSlug === 'string' ? body.agentSlug.trim() : undefined;

    if (subject.length < 4 || description.length < 10) {
      return NextResponse.json(
        { error: 'Vui lòng nhập tiêu đề (≥4 ký tự) và mô tả chi tiết (≥10 ký tự).' },
        { status: 400 }
      );
    }

    const ticket = await createSupportTicket({
      user: auth.user,
      type,
      priority,
      relatedChannel,
      agentSlug,
      subject,
      description,
    });

    return NextResponse.json({ ok: true, ticket }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Không thể gửi yêu cầu hỗ trợ lúc này.' }, { status: 400 });
  }
}
