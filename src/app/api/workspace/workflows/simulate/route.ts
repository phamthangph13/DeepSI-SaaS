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

    const template = templateId ? templates.find((t) => t.id === templateId) || null : null;
    const connection = connectionId
      ? connections.find((c) => c.id === connectionId) || null
      : template?.targetConnectionIds?.[0]
        ? connections.find((c) => c.id === template.targetConnectionIds![0]) || null
        : connections[0] || null;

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
