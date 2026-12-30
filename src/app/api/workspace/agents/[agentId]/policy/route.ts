import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  getAgentPolicy,
  listAgentRoles,
  listScheduledTasks,
  listTemplatesUsingAgent,
  listUserConnections,
  listUserSocialEvents,
  upsertAgentPolicy,
} from '@/lib/cmsStore';

export async function GET(
  _request: Request,
  context: { params: Promise<{ agentId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { agentId } = await context.params;
  const roles = await listAgentRoles();
  const agent = roles.find((r) => r.id === agentId || r.slug === agentId);
  if (!agent) {
    return NextResponse.json({ error: 'Không tìm thấy vị trí nhân sự AI.' }, { status: 404 });
  }

  const [policy, connections, schedules, events, usedInTemplates] = await Promise.all([
    getAgentPolicy(auth.user.id, agent),
    listUserConnections(auth.user.id),
    listScheduledTasks({ userId: auth.user.id, agentId: agent.id }),
    listUserSocialEvents(auth.user.id, { agentId: agent.id, limit: 50 }),
    listTemplatesUsingAgent(auth.user.id, agent.id),
  ]);

  return NextResponse.json({
    ok: true,
    agent,
    isActive: auth.user.activeAgentIds.includes(agent.id),
    policy,
    connections: connections.filter((c) => c.status === 'connected'),
    knowledgeDocs: auth.user.knowledgeDocs,
    schedules,
    events,
    usedInTemplates,
  });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ agentId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { agentId } = await context.params;
  const roles = await listAgentRoles();
  const agent = roles.find((r) => r.id === agentId || r.slug === agentId);
  if (!agent) {
    return NextResponse.json({ error: 'Không tìm thấy vị trí nhân sự AI.' }, { status: 404 });
  }

  try {
    const body = await request.json();
    const policy = await upsertAgentPolicy({
      userId: auth.user.id,
      agent,
      policy: {
        allowedActions: Array.isArray(body.allowedActions) ? body.allowedActions : undefined,
        forbiddenRules: Array.isArray(body.forbiddenRules) ? body.forbiddenRules : undefined,
        autonomyMode:
          body.autonomyMode === 'autonomous' ||
          body.autonomyMode === 'confirm-risky' ||
          body.autonomyMode === 'draft-only'
            ? body.autonomyMode
            : undefined,
        useDefaultProfile:
          typeof body.useDefaultProfile === 'boolean' ? body.useDefaultProfile : undefined,
        customProfileDocIds: Array.isArray(body.customProfileDocIds)
          ? body.customProfileDocIds.map(String)
          : undefined,
        customPersonaNote:
          typeof body.customPersonaNote === 'string' ? body.customPersonaNote : undefined,
        channelAccess:
          body.channelAccess && typeof body.channelAccess === 'object'
            ? body.channelAccess
            : undefined,
        docAccessMode:
          body.docAccessMode === 'all-active' || body.docAccessMode === 'selected'
            ? body.docAccessMode
            : undefined,
        allowedDocIds: Array.isArray(body.allowedDocIds)
          ? body.allowedDocIds.map(String)
          : undefined,
        deniedDocIds: Array.isArray(body.deniedDocIds)
          ? body.deniedDocIds.map(String)
          : undefined,
        channelDocOverrides:
          body.channelDocOverrides && typeof body.channelDocOverrides === 'object'
            ? body.channelDocOverrides
            : undefined,
        enabledToolKeys: Array.isArray(body.enabledToolKeys)
          ? body.enabledToolKeys.map(String)
          : undefined,
        toolExecutionModes:
          body.toolExecutionModes && typeof body.toolExecutionModes === 'object'
            ? body.toolExecutionModes
            : undefined,
        toolAssetBindings:
          body.toolAssetBindings && typeof body.toolAssetBindings === 'object'
            ? body.toolAssetBindings
            : undefined,
        sensitiveAccess:
          body.sensitiveAccess && typeof body.sensitiveAccess === 'object'
            ? {
                financePricing: Boolean(body.sensitiveAccess.financePricing),
                hrSalary: Boolean(body.sensitiveAccess.hrSalary),
                debtAccounting: Boolean(body.sensitiveAccess.debtAccounting),
              }
            : undefined,
      },
    });

    return NextResponse.json({ ok: true, policy });
  } catch {
    return NextResponse.json({ error: 'Không thể lưu chính sách nhân sự AI.' }, { status: 400 });
  }
}
