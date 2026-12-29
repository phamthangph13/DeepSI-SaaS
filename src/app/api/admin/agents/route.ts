import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  createAgentRole,
  deleteAgentRole,
  listAgentRoles,
  updateAgentRole,
} from '@/lib/cmsStore';
import type { AgentStatus, AgentTier, BusinessModelId, DepartmentId } from '@/data/agents';

export async function GET() {
  const auth = await requireApiAuth(['admin', 'it_support']);
  if (!auth.ok) return auth.response;

  const agents = await listAgentRoles();
  return NextResponse.json({ ok: true, agents });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth(['admin']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const id = typeof body.id === 'string' ? body.id.trim().toUpperCase() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const slug =
      typeof body.slug === 'string' && body.slug.trim()
        ? body.slug.trim().toLowerCase()
        : title
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
    const summary = typeof body.summary === 'string' ? body.summary.trim() : '';
    const department = (body.department as DepartmentId) || 'sales-cskh';
    const tier = (body.tier as AgentTier) || 'mythos';
    const status = (body.status as AgentStatus) || 'available';
    const tasks = Array.isArray(body.tasks)
      ? body.tasks.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
    const inputsNeeded = Array.isArray(body.inputsNeeded)
      ? body.inputsNeeded.filter(
          (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0
        )
      : [];
    const businessModels: BusinessModelId[] = Array.isArray(body.businessModels)
      ? body.businessModels
      : ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'];

    if (!id || title.length < 3 || summary.length < 6) {
      return NextResponse.json(
        { error: 'Vui lòng nhập đầy đủ mã vị trí (vd: AG-24), tên vị trí và mô tả ngắn.' },
        { status: 400 }
      );
    }

    const res = await createAgentRole(
      {
        id,
        slug,
        title,
        department,
        summary,
        tasks: tasks.length > 0 ? tasks : ['Vận hành tự động 24/7 trên nền tảng đã kết nối.'],
        inputsNeeded: inputsNeeded.length > 0 ? inputsNeeded : ['Tài liệu SOP / bảng giá'],
        humanApprovalNote:
          typeof body.humanApprovalNote === 'string' ? body.humanApprovalNote.trim() : undefined,
        businessModels,
        tier,
        status,
        featuredOnHome: Boolean(body.featuredOnHome),
        pixelShirt: typeof body.pixelShirt === 'string' ? body.pixelShirt : undefined,
        pixelHair: typeof body.pixelHair === 'string' ? body.pixelHair : undefined,
      },
      auth.user
    );

    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ ok: true, agent: res.agent }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Không thể tạo vị trí nhân sự AI.' }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth(['admin']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) return NextResponse.json({ error: 'Thiếu mã vị trí.' }, { status: 400 });

    const updated = await updateAgentRole(id, body.updates ?? body, auth.user);
    if (!updated) return NextResponse.json({ error: 'Không tìm thấy vị trí.' }, { status: 404 });
    return NextResponse.json({ ok: true, agent: updated });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật vị trí.' }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireApiAuth(['admin']);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const id = url.searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'Thiếu mã vị trí.' }, { status: 400 });

  const deleted = await deleteAgentRole(id, auth.user);
  if (!deleted) return NextResponse.json({ error: 'Không tìm thấy vị trí.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
