import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  createUserWorkflowTemplate,
  deleteUserWorkflowTemplate,
  listUserWorkflowTemplates,
  setWorkflowTemplatesRunningState,
  updateUserWorkflowTemplate,
  type WorkflowEdge,
  type WorkflowNode,
} from '@/lib/cmsStore';

import type { OperatingSchedule } from '@/lib/governance';

function sanitizeIdList(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return Array.from(
    new Set(raw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0))
  ).slice(0, 100);
}

function parseSchedule(raw: unknown): OperatingSchedule | undefined {
  return raw === '24-7' || raw === 'after-hours' || raw === 'business-hours' ? raw : undefined;
}

function sanitizeNodes(raw: unknown): WorkflowNode[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (n: unknown): n is WorkflowNode =>
        typeof n === 'object' &&
        n !== null &&
        typeof (n as WorkflowNode).id === 'string' &&
        ((n as WorkflowNode).kind === 'platform' || (n as WorkflowNode).kind === 'agent') &&
        typeof (n as WorkflowNode).refId === 'string' &&
        typeof (n as WorkflowNode).x === 'number' &&
        typeof (n as WorkflowNode).y === 'number'
    )
    .map((n: WorkflowNode) => ({
      id: n.id.slice(0, 64),
      kind: n.kind,
      refId: n.refId.slice(0, 64),
      x: Math.max(-2000, Math.min(4000, Math.round(n.x))),
      y: Math.max(-2000, Math.min(3000, Math.round(n.y))),
    }));
}

function sanitizeEdges(raw: unknown, nodes: WorkflowNode[]): WorkflowEdge[] {
  if (!Array.isArray(raw)) return [];
  const validIds = new Set(nodes.map((n) => n.id));
  return raw
    .filter(
      (e: unknown): e is WorkflowEdge =>
        typeof e === 'object' &&
        e !== null &&
        typeof (e as WorkflowEdge).id === 'string' &&
        typeof (e as WorkflowEdge).fromNodeId === 'string' &&
        typeof (e as WorkflowEdge).toNodeId === 'string' &&
        validIds.has((e as WorkflowEdge).fromNodeId) &&
        validIds.has((e as WorkflowEdge).toNodeId) &&
        (e as WorkflowEdge).fromNodeId !== (e as WorkflowEdge).toNodeId
    )
    .map((e: WorkflowEdge) => ({
      id: e.id.slice(0, 64),
      fromNodeId: e.fromNodeId,
      toNodeId: e.toNodeId,
      trigger:
        typeof e.trigger === 'string' && e.trigger.trim()
          ? e.trigger.trim().slice(0, 120)
          : 'Chuyển giao tự động',
      note: typeof e.note === 'string' ? e.note.trim().slice(0, 200) : undefined,
    }));
}

export async function GET() {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const templates = await listUserWorkflowTemplates(auth.user.id);
  return NextResponse.json({ ok: true, templates });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2) {
      return NextResponse.json(
        { error: 'Vui lòng nhập tên template sơ đồ (ít nhất 2 ký tự).' },
        { status: 400 }
      );
    }

    const nodes = sanitizeNodes(body.nodes);
    const edges = sanitizeEdges(body.edges, nodes);
    const template = await createUserWorkflowTemplate({
      userId: auth.user.id,
      name: name.slice(0, 80),
      description: typeof body.description === 'string' ? body.description.slice(0, 200) : '',
      nodes,
      edges,
      targetConnectionIds: sanitizeIdList(body.targetConnectionIds),
      docScopeMode: body.docScopeMode === 'selected' ? 'selected' : 'all-active',
      allowedDocIds: sanitizeIdList(body.allowedDocIds),
      operatingSchedule: parseSchedule(body.operatingSchedule),
    });

    return NextResponse.json({ ok: true, template }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Không thể tạo template sơ đồ mới.' }, { status: 400 });
  }
}

export async function PUT(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const nodes = sanitizeNodes(body.nodes);
    const edges = sanitizeEdges(body.edges, nodes);

    if (!id) {
      // Fallback: create a new template if no id provided
      const created = await createUserWorkflowTemplate({
        userId: auth.user.id,
        name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'Sơ đồ phối hợp 24/7',
        description: typeof body.description === 'string' ? body.description : '',
        nodes,
        edges,
        targetConnectionIds: sanitizeIdList(body.targetConnectionIds),
        docScopeMode: body.docScopeMode === 'selected' ? 'selected' : 'all-active',
        allowedDocIds: sanitizeIdList(body.allowedDocIds),
        operatingSchedule: parseSchedule(body.operatingSchedule),
      });
      return NextResponse.json({ ok: true, template: created });
    }

    const updated = await updateUserWorkflowTemplate({
      userId: auth.user.id,
      id,
      name: typeof body.name === 'string' ? body.name.slice(0, 80) : undefined,
      description: typeof body.description === 'string' ? body.description.slice(0, 200) : undefined,
      nodes: Array.isArray(body.nodes) ? nodes : undefined,
      edges: Array.isArray(body.edges) ? edges : undefined,
      targetConnectionIds: sanitizeIdList(body.targetConnectionIds),
      docScopeMode:
        body.docScopeMode === 'all-active' || body.docScopeMode === 'selected'
          ? body.docScopeMode
          : undefined,
      allowedDocIds: sanitizeIdList(body.allowedDocIds),
      operatingSchedule: parseSchedule(body.operatingSchedule),
    });

    if (!updated) {
      return NextResponse.json({ error: 'Không tìm thấy template sơ đồ.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, template: updated });
  } catch {
    return NextResponse.json({ error: 'Không thể lưu template sơ đồ.' }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const isRunning = Boolean(body.isRunning);
    const templateIds: string[] = Array.isArray(body.templateIds)
      ? body.templateIds.filter((x: unknown): x is string => typeof x === 'string')
      : typeof body.id === 'string' && body.id.trim()
        ? [body.id.trim()]
        : [];

    if (templateIds.length === 0) {
      return NextResponse.json(
        { error: 'Vui lòng chọn ít nhất 1 template để chạy hoặc tạm dừng.' },
        { status: 400 }
      );
    }

    const templates = await setWorkflowTemplatesRunningState({
      userId: auth.user.id,
      templateIds,
      isRunning,
    });

    return NextResponse.json({ ok: true, templates });
  } catch {
    return NextResponse.json(
      { error: 'Không thể cập nhật trạng thái chạy của template.' },
      { status: 400 }
    );
  }
}

export async function DELETE(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const id = url.searchParams.get('id') || '';
  if (!id) {
    return NextResponse.json({ error: 'Thiếu mã template cần xóa.' }, { status: 400 });
  }

  const deleted = await deleteUserWorkflowTemplate(auth.user.id, id);
  if (!deleted) {
    return NextResponse.json({ error: 'Không tìm thấy template.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
