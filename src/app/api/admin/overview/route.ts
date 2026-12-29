import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { getAdminOverview } from '@/lib/saasStore';

export async function GET() {
  const auth = await requireApiAuth(['admin']);
  if (!auth.ok) return auth.response;

  const overview = await getAdminOverview();
  return NextResponse.json({ ok: true, ...overview });
}
