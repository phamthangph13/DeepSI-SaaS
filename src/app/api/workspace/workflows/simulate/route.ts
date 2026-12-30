import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { listUserConnections, listUserWorkflowTemplates } from '@/lib/cmsStore';
import { runAgenticWorkflow } from '@/lib/agentOrchestrator';

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const templateId = typeof body.templateId === 'string' ? body.templateId.trim() : '';
    const connectionId = typeof body.connectionId === 'string' ? body.connectionId.trim() : '';
    const agentId = typeof body.agentId === 'string' ? body.agentId.trim() : '';
    const incomingText = typeof body.incomingText === 'string' ? body.incomingText.trim() : '';
    const isComment = Boolean(body.isComment);

    if (incomingText.length < 2) {
      return NextResponse.json(
        { error: 'Nhập tin nhắn mô phỏng của khách hàng (tối thiểu 2 ký tự).' },
        { status: 400 }
      );
    }

    const [templates, connections] = await Promise.all([
      listUserWorkflowTemplates(auth.user.id),
      listUserConnections(auth.user.id),
    ]);

    // Smart template selection: explicit templateId > running template containing agentId > any template containing agentId
    const template =
      (templateId ? templates.find((t) => t.id === templateId) : null) ||
      (agentId
        ? templates.find(
            (t) => t.isRunning && t.nodes.some((n) => n.kind === 'agent' && n.refId === agentId)
          ) ||
          templates.find((t) => t.nodes.some((n) => n.kind === 'agent' && n.refId === agentId)) ||
          null
        : null);

    // Smart connection selection: explicit connectionId > first connection wired to template > first connected Facebook/Zalo/Telegram channel > first connection
    const wiredConnIds = template
      ? template.nodes
          .filter((n) => n.kind === 'platform')
          .map((n) => n.refId)
      : [];
    const connection =
      (connectionId ? connections.find((c) => c.id === connectionId) : null) ||
      (template?.targetConnectionIds?.[0]
        ? connections.find((c) => c.id === template.targetConnectionIds![0]) || null
        : null) ||
      (wiredConnIds.length > 0
        ? connections.find((c) => wiredConnIds.includes(c.id)) || null
        : null) ||
      connections.find((c) => c.status === 'connected' && /facebook|zalo|instagram|telegram/i.test(c.platformName)) ||
      connections[0] ||
      null;

    const result = await runAgenticWorkflow({
      user: auth.user,
      connection,
      incomingText,
      isComment,
      agentIdOverride: agentId || undefined,
      templateOverride: template,
      dryRun: true,
    });

    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể chạy mô phỏng Agentic.' },
      { status: 400 }
    );
  }
}
