import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  createPlatform,
  deletePlatform,
  listPlatforms,
  updatePlatform,
  type PlatformItem,
} from '@/lib/cmsStore';
import type { PlanTier } from '@/lib/saasStore';

export async function GET() {
  const auth = await requireApiAuth(['admin', 'it_support']);
  if (!auth.ok) return auth.response;

  const platforms = await listPlatforms();
  return NextResponse.json({ ok: true, platforms });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth(['admin']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const slug =
      typeof body.slug === 'string' && body.slug.trim()
        ? body.slug.trim().toLowerCase()
        : name
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const category: PlatformItem['category'] =
      body.category === 'crm' || body.category === 'ecommerce' || body.category === 'hr-ops'
        ? body.category
        : 'messaging';
    const allowedPlans: PlanTier[] = Array.isArray(body.allowedPlans)
      ? body.allowedPlans.filter((p: unknown): p is PlanTier => p === 'free' || p === 'mythos')
      : ['free', 'mythos'];

    if (name.length < 2 || description.length < 5) {
      return NextResponse.json(
        { error: 'Vui lòng nhập tên nền tảng và mô tả.' },
        { status: 400 }
      );
    }

    const res = await createPlatform(
      {
        name,
        slug,
        category,
        description,
        enabled: body.enabled !== false,
        allowedPlans: allowedPlans.length > 0 ? allowedPlans : ['mythos'],
      },
      auth.user
    );

    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ ok: true, platform: res.platform }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Không thể thêm nền tảng.' }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth(['admin']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) return NextResponse.json({ error: 'Thiếu mã nền tảng.' }, { status: 400 });

    const updated = await updatePlatform(id, body.updates ?? body, auth.user);
    if (!updated) return NextResponse.json({ error: 'Không tìm thấy nền tảng.' }, { status: 404 });
    return NextResponse.json({ ok: true, platform: updated });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật nền tảng.' }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireApiAuth(['admin']);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const id = url.searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'Thiếu mã nền tảng.' }, { status: 400 });

  const deleted = await deletePlatform(id, auth.user);
  if (!deleted) return NextResponse.json({ error: 'Không tìm thấy nền tảng.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
