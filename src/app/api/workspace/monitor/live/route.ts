import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  listAgentRoles,
  listUserConnections,
  listUserWorkflowTemplates,
} from '@/lib/cmsStore';
import { listUserApprovals } from '@/lib/approvals';
import { listUserLiveRuns } from '@/lib/liveMonitor';
import { runAgenticWorkflow } from '@/lib/agentOrchestrator';

export async function GET() {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const [runs, agents, templates, connections, approvals] = await Promise.all([
    listUserLiveRuns(auth.user.id, 25),
    listAgentRoles(),
    listUserWorkflowTemplates(auth.user.id),
    listUserConnections(auth.user.id),
    listUserApprovals(auth.user.id, 40),
  ]);

  const nowMs = Date.now();
  const recentWindowRuns = runs.filter(
    (r) =>
      r.status === 'running' ||
      r.status === 'waiting_approval' ||
      nowMs - new Date(r.updatedAt).getTime() <= 45_000
  );

  // Deduplicate activeRuns strictly by unique customer (channelFamily + customerId), keeping latest run
  const seenCustomers = new Set<string>();
  const activeRuns = recentWindowRuns.filter((r) => {
    const key = `${r.channelFamily}:${r.customerId}`;
    if (seenCustomers.has(key)) return false;
    seenCustomers.add(key);
    return true;
  });

  // Strictly count ONLY agents that are present inside at least 1 RUNNING template
  const runningTemplates = templates.filter((t) => t.isRunning);
  const onlineAgentIds = new Set<string>();
  for (const tpl of runningTemplates) {
    for (const n of tpl.nodes) {
      if (n.kind === 'agent') onlineAgentIds.add(n.refId);
    }
  }

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayMs = todayStart.getTime();

  const agentCards = agents.map((ag) => {
    const activeRun = activeRuns.find((r) => r.currentAgentId === ag.id);
    const handledToday = runs.filter(
      (r) =>
        new Date(r.createdAt).getTime() >= todayMs &&
        (r.currentAgentId === ag.id || r.steps.some((s) => s.agentId === ag.id))
    ).length;
    const isOnline = onlineAgentIds.has(ag.id);

    return {
      id: ag.id,
      title: ag.title,
      pixelShirt: ag.pixelShirt,
      pixelHair: ag.pixelHair,
      isOnline,
      state: activeRun
        ? activeRun.status === 'waiting_approval'
          ? 'waiting_approval'
          : activeRun.status === 'running'
            ? 'working'
            : 'just_replied'
        : isOnline
          ? 'standby'
          : 'offline',
      currentStage: activeRun?.stage || null,
      activeToolKey: activeRun?.activeToolKey || null,
      activityText:
        activeRun?.activityText ||
        (isOnline
          ? 'Đang trực ca theo Quy trình — sẵn sàng tiếp khách'
          : 'Đang nghỉ ca (không có trong Quy trình đang chạy)'),
      handledToday,
      activeRunId: activeRun?.id || null,
    };
  });

  return NextResponse.json({
    ok: true,
    serverTime: new Date().toISOString(),
    activeRuns,
    recentRuns: runs,
    agentCards,
    runningTemplatesCount: runningTemplates.length,
    totalTemplatesCount: templates.length,
    pendingApprovalsCount: approvals.filter((a) => a.status === 'pending').length,
    connectionsCount: connections.filter((c) => c.status === 'connected').length,
  });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const incomingText = typeof body.incomingText === 'string' ? body.incomingText.trim() : '';
    const templateId = typeof body.templateId === 'string' ? body.templateId.trim() : '';
    const connectionId = typeof body.connectionId === 'string' ? body.connectionId.trim() : '';
    const customerName =
      typeof body.customerName === 'string' && body.customerName.trim()
        ? body.customerName.trim().slice(0, 40)
        : 'Khách thử trực tiếp';

    if (incomingText.length < 2) {
      return NextResponse.json(
        { error: 'Nhập câu hỏi khách hàng (tối thiểu 2 ký tự) để quan sát nhân sự Pixel xử lý.' },
        { status: 400 }
      );
    }

    const [templates, connections] = await Promise.all([
      listUserWorkflowTemplates(auth.user.id),
      listUserConnections(auth.user.id),
    ]);

    const template =
      (templateId ? templates.find((t) => t.id === templateId) : null) ||
      templates.find((t) => t.isRunning) ||
      templates[0] ||
      null;
    const connection =
      (connectionId ? connections.find((c) => c.id === connectionId) : null) ||
      (template?.targetConnectionIds?.[0]
        ? connections.find((c) => c.id === template.targetConnectionIds![0])
        : null) ||
      connections[0] ||
      null;

    const result = await runAgenticWorkflow({
      user: auth.user,
      connection,
      incomingText,
      customerName,
      templateOverride: template,
      dryRun: true,
      recordLiveMonitor: true,
    });

    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể chạy thử trong phòng Giám sát.' },
      { status: 400 }
    );
  }
}
