import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { listUserConversationThreads } from '@/lib/conversationMemory';

export async function GET() {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const threads = await listUserConversationThreads(auth.user.id, 30);
  return NextResponse.json({ ok: true, threads });
}
