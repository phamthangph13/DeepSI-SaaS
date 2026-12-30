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

import type {
  AllowedDriveResourceRule,
  AllowedSpreadsheetRule,
  OperatingSchedule,
  WorkflowAgentNodeConfig,
  WorkflowEdgeCondition,
  WorkflowPlatformNodeConfig,
} from '@/lib/governance';
import type { ToolExecutionMode } from '@/lib/agentTools';

function sanitizeIdList(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return Array.from(
    new Set(raw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0))
  ).slice(0, 100);
}

function parseSchedule(raw: unknown): OperatingSchedule | undefined {
  return raw === '24-7' || raw === 'after-hours' || raw === 'business-hours' ? raw : undefined;
}

function sanitizeNodeConfig(raw: unknown): WorkflowAgentNodeConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: WorkflowAgentNodeConfig = {};

  if (r.profileMode === 'inherit' || r.profileMode === 'custom') {
    out.profileMode = r.profileMode;
  }
  if (typeof r.useDefaultProfile === 'boolean') out.useDefaultProfile = r.useDefaultProfile;
  const customProfileDocIds = sanitizeIdList(r.customProfileDocIds);
  if (customProfileDocIds) out.customProfileDocIds = customProfileDocIds;

  if (r.docAccessMode === 'inherit' || r.docAccessMode === 'custom') {
    out.docAccessMode = r.docAccessMode;
  }
  const allowedDocIds = sanitizeIdList(r.allowedDocIds);
  if (allowedDocIds) out.allowedDocIds = allowedDocIds;
  const deniedDocIds = sanitizeIdList(r.deniedDocIds);
  if (deniedDocIds) out.deniedDocIds = deniedDocIds;

  if (r.toolsMode === 'inherit' || r.toolsMode === 'custom') {
    out.toolsMode = r.toolsMode;
  }
  const enabledToolKeys = sanitizeIdList(r.enabledToolKeys);
  if (enabledToolKeys) out.enabledToolKeys = enabledToolKeys;

  if (r.toolExecutionModes && typeof r.toolExecutionModes === 'object') {
    const modes: Record<string, ToolExecutionMode> = {};
    for (const [k, v] of Object.entries(r.toolExecutionModes as Record<string, unknown>)) {
      if (v === 'auto' || v === 'telegram-approval') {
        modes[k.slice(0, 64)] = v;
      }
    }
    if (Object.keys(modes).length > 0) out.toolExecutionModes = modes;
  }

  if (r.toolAssetBindings && typeof r.toolAssetBindings === 'object') {
    const bindings: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(r.toolAssetBindings as Record<string, unknown>)) {
      const list = sanitizeIdList(v);
      if (list && list.length > 0) bindings[k.slice(0, 64)] = list;
    }
    if (Object.keys(bindings).length > 0) out.toolAssetBindings = bindings;
  }

  if (r.channelsMode === 'inherit' || r.channelsMode === 'custom') {
    out.channelsMode = r.channelsMode;
  }
  const allowedConnectionIds = sanitizeIdList(r.allowedConnectionIds);
  if (allowedConnectionIds) out.allowedConnectionIds = allowedConnectionIds;
  const deniedConnectionIds = sanitizeIdList(r.deniedConnectionIds);
  if (deniedConnectionIds) out.deniedConnectionIds = deniedConnectionIds;

  if (
    r.autonomyMode === 'inherit' ||
    r.autonomyMode === 'autonomous' ||
    r.autonomyMode === 'confirm-risky' ||
    r.autonomyMode === 'draft-only'
  ) {
    out.autonomyMode = r.autonomyMode;
  }
  if (typeof r.extraInstruction === 'string') {
    out.extraInstruction = r.extraInstruction.slice(0, 2000);
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizePlatformConfig(raw: unknown): WorkflowPlatformNodeConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: WorkflowPlatformNodeConfig = {};

  if (r.sheetsAccessMode === 'all' || r.sheetsAccessMode === 'selected') {
    out.sheetsAccessMode = r.sheetsAccessMode;
  }
  if (Array.isArray(r.allowedSpreadsheets)) {
    const list: AllowedSpreadsheetRule[] = [];
    for (const item of r.allowedSpreadsheets.slice(0, 50)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const spreadsheetId = typeof obj.spreadsheetId === 'string' ? obj.spreadsheetId.trim().slice(0, 128) : '';
      const spreadsheetName = typeof obj.spreadsheetName === 'string' ? obj.spreadsheetName.trim().slice(0, 200) : '';
      if (!spreadsheetId) continue;
      const sheetTitlesRaw = Array.isArray(obj.sheetTitles)
        ? Array.from(
            new Set(
              obj.sheetTitles
                .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
                .map((t) => t.trim().slice(0, 120))
            )
          ).slice(0, 40)
        : undefined;
      const singleSheetTitle =
        typeof obj.sheetTitle === 'string' && obj.sheetTitle.trim()
          ? obj.sheetTitle.trim().slice(0, 120)
          : undefined;
      list.push({
        spreadsheetId,
        spreadsheetName: spreadsheetName || spreadsheetId,
        sheetTitles:
          sheetTitlesRaw && sheetTitlesRaw.length > 0
            ? sheetTitlesRaw
            : singleSheetTitle
              ? [singleSheetTitle]
              : undefined,
        sheetTitle:
          sheetTitlesRaw && sheetTitlesRaw.length > 0
            ? sheetTitlesRaw[0]
            : singleSheetTitle,
        access: obj.access === 'read-write' ? 'read-write' : 'read',
      });
    }
    out.allowedSpreadsheets = list;
  }

  if (r.driveAccessMode === 'all' || r.driveAccessMode === 'selected') {
    out.driveAccessMode = r.driveAccessMode;
  }
  if (Array.isArray(r.allowedDriveFiles)) {
    const list: AllowedDriveResourceRule[] = [];
    for (const item of r.allowedDriveFiles.slice(0, 80)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const fileId = typeof obj.fileId === 'string' ? obj.fileId.trim().slice(0, 128) : '';
      if (!fileId) continue;
      list.push({
        fileId,
        name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 200) : fileId,
        mimeType: typeof obj.mimeType === 'string' ? obj.mimeType.slice(0, 120) : '',
        isFolder: Boolean(obj.isFolder),
      });
    }
    out.allowedDriveFiles = list;
  }

  if (Array.isArray(r.gmailAllowedFolders)) {
    const valid = r.gmailAllowedFolders.filter(
      (f): f is 'INBOX' | 'STARRED' | 'SENT' | 'ALL' =>
        f === 'INBOX' || f === 'STARRED' || f === 'SENT' || f === 'ALL'
    );
    if (valid.length > 0) out.gmailAllowedFolders = Array.from(new Set(valid));
  }
  if (r.gmailSendMode === 'read-only' || r.gmailSendMode === 'draft-only' || r.gmailSendMode === 'auto-send') {
    out.gmailSendMode = r.gmailSendMode;
  }
  if (typeof r.gmailSenderFilter === 'string') {
    out.gmailSenderFilter = r.gmailSenderFilter.trim().slice(0, 200);
  }

  if (Array.isArray(r.telegramTargetChatIds)) {
    const chats: Array<{ chatId: string; title: string }> = [];
    for (const item of r.telegramTargetChatIds.slice(0, 30)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const chatId = typeof obj.chatId === 'string' ? obj.chatId.trim().slice(0, 64) : '';
      if (!chatId) continue;
      chats.push({
        chatId,
        title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 120) : chatId,
      });
    }
    out.telegramTargetChatIds = chats;
  }
  if (typeof r.telegramAllowWorkflowCmd === 'boolean') {
    out.telegramAllowWorkflowCmd = r.telegramAllowWorkflowCmd;
  }

  if (typeof r.allowReplyDm === 'boolean') out.allowReplyDm = r.allowReplyDm;
  if (typeof r.allowReplyComment === 'boolean') out.allowReplyComment = r.allowReplyComment;
  if (typeof r.allowCommentToDm === 'boolean') out.allowCommentToDm = r.allowCommentToDm;
  if (typeof r.allowAutoPost === 'boolean') out.allowAutoPost = r.allowAutoPost;
  if (r.approvalMode === 'inherit' || r.approvalMode === 'auto' || r.approvalMode === 'draft-approval') {
    out.approvalMode = r.approvalMode;
  }

  if (typeof r.allowLookupProducts === 'boolean') out.allowLookupProducts = r.allowLookupProducts;
  if (typeof r.allowLookupOrders === 'boolean') out.allowLookupOrders = r.allowLookupOrders;

  if (r.channelDocAccessMode === 'inherit' || r.channelDocAccessMode === 'selected') {
    out.channelDocAccessMode = r.channelDocAccessMode;
  }
  const channelAllowedDocIds = sanitizeIdList(r.channelAllowedDocIds);
  if (channelAllowedDocIds) out.channelAllowedDocIds = channelAllowedDocIds;

  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeConditions(raw: unknown): WorkflowEdgeCondition[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list: WorkflowEdgeCondition[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const type = obj.type;
    if (type !== 'intent' && type !== 'keyword' && type !== 'event' && type !== 'always') continue;
    const value = typeof obj.value === 'string' ? obj.value.trim().slice(0, 200) : '';
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().slice(0, 64)
        : `cond-${list.length + 1}`;
    list.push({ id, type, value: value || (type === 'always' ? 'Luôn chuyển' : '') });
  }
  return list.length > 0 ? list : undefined;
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
    .map((n: WorkflowNode) => {
      const base: WorkflowNode = {
        id: n.id.slice(0, 64),
        kind: n.kind,
        refId: n.refId.slice(0, 64),
        x: Math.max(-2000, Math.min(4000, Math.round(n.x))),
        y: Math.max(-2000, Math.min(3000, Math.round(n.y))),
      };
      if (n.kind === 'agent') {
        const nodeConfig = sanitizeNodeConfig(n.nodeConfig);
        if (nodeConfig) base.nodeConfig = nodeConfig;
      } else {
        const platformConfig = sanitizePlatformConfig(n.platformConfig);
        if (platformConfig) base.platformConfig = platformConfig;
      }
      return base;
    });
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
    .map((e: WorkflowEdge) => {
      const conditions = sanitizeConditions(e.conditions);
      const priority =
        typeof e.priority === 'number' && Number.isFinite(e.priority)
          ? Math.max(1, Math.min(99, Math.round(e.priority)))
          : undefined;
      return {
        id: e.id.slice(0, 64),
        fromNodeId: e.fromNodeId,
        toNodeId: e.toNodeId,
        trigger:
          typeof e.trigger === 'string' && e.trigger.trim()
            ? e.trigger.trim().slice(0, 120)
            : 'Chuyển giao tự động',
        note: typeof e.note === 'string' ? e.note.trim().slice(0, 200) : undefined,
        matchMode: e.matchMode === 'all' ? 'all' : e.matchMode === 'any' ? 'any' : undefined,
        priority,
        conditions,
      };
    });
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
