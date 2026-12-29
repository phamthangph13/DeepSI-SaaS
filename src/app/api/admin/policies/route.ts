import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { listPolicies, updatePolicy, type PolicyDoc } from '@/lib/cmsStore';

export async function GET() {
  const auth = await requireApiAuth(['admin']);
  if (!auth.ok) return auth.response;

  const policies = await listPolicies();
  return NextResponse.json({ ok: true, policies });
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth(['admin']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const slug = body.slug as PolicyDoc['slug'];
    if (slug !== 'dieu-khoan' && slug !== 'bao-mat' && slug !== 'fair-use') {
      return NextResponse.json({ error: 'Slug chính sách không hợp lệ.' }, { status: 400 });
    }
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const subtitle = typeof body.subtitle === 'string' ? body.subtitle.trim() : '';
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    if (!title || content.length < 10) {
      return NextResponse.json({ error: 'Vui lòng nhập tiêu đề và nội dung chính sách.' }, { status: 400 });
    }

    const updated = await updatePolicy(slug, { title, subtitle, content }, auth.user);
    return NextResponse.json({ ok: true, policy: updated });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật chính sách.' }, { status: 400 });
  }
}
