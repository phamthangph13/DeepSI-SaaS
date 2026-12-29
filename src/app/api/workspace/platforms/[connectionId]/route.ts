import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  deleteClientConnection,
  deleteConnectionSocialEvents,
  getClientConnectionById,
  listAgentRoles,
  listPlatforms,
  listScheduledTasks,
  listUserSocialEvents,
  updateClientConnectionSettings,
} from '@/lib/cmsStore';
import {
  detectPlatformFamily,
  getPlatformPermissionSpecs,
} from '@/lib/governance';
import { getPlatformOAuthDescriptor } from '@/lib/platformOAuth';

export async function GET(
  _request: Request,
  context: { params: Promise<{ connectionId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { connectionId } = await context.params;
  const connection = await getClientConnectionById(auth.user.id, connectionId);
  if (!connection) {
    return NextResponse.json({ error: 'Không tìm thấy kết nối nền tảng.' }, { status: 404 });
  }

  const [platforms, agents, events, schedules] = await Promise.all([
    listPlatforms(),
    listAgentRoles(),
    listUserSocialEvents(auth.user.id, { connectionId: connection.id, limit: 50 }),
    listScheduledTasks({ userId: auth.user.id, connectionId: connection.id }),
  ]);

  const platform = platforms.find((p) => p.id === connection.platformId) || null;
  const slugOrName = platform?.slug || connection.platformName || connection.platformId;
  const permissionSpecs = getPlatformPermissionSpecs(slugOrName);
  const platformFamily = detectPlatformFamily(slugOrName);
  const oauth = getPlatformOAuthDescriptor(slugOrName);

  return NextResponse.json({
    ok: true,
    connection,
    platform,
    platformFamily,
    permissionSpecs,
    oauth: {
      ...oauth,
      startUrl: `/api/workspace/platforms/oauth/${encodeURIComponent(connection.platformId)}`,
    },
    agents,
    knowledgeDocs: auth.user.knowledgeDocs,
    events,
    schedules,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ connectionId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { connectionId } = await context.params;
  try {
    const body = await request.json();

    if (body.action === 'clear-logs') {
      const deletedCount = await deleteConnectionSocialEvents(auth.user.id, connectionId);
      return NextResponse.json({ ok: true, deletedCount });
    }

    const updated = await updateClientConnectionSettings({
      userId: auth.user.id,
      connectionId,
      isPaused: typeof body.isPaused === 'boolean' ? body.isPaused : undefined,
      channelPermissions:
        body.channelPermissions && typeof body.channelPermissions === 'object'
          ? body.channelPermissions
          : undefined,
      operatingSchedule:
        body.operatingSchedule === '24-7' ||
        body.operatingSchedule === 'after-hours' ||
        body.operatingSchedule === 'business-hours'
          ? body.operatingSchedule
          : undefined,
      approvalMode:
        body.approvalMode === 'auto' || body.approvalMode === 'draft-approval'
          ? body.approvalMode
          : undefined,
      dataPolicy:
        body.dataPolicy && typeof body.dataPolicy === 'object' ? body.dataPolicy : undefined,
      widgetGreeting:
        typeof body.widgetGreeting === 'string' ? body.widgetGreeting : undefined,
      assignedAgentIds: Array.isArray(body.assignedAgentIds)
        ? body.assignedAgentIds.map(String)
        : undefined,
      accountLabel: typeof body.accountLabel === 'string' ? body.accountLabel : undefined,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Không tìm thấy kết nối nền tảng.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, connection: updated });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật cấu hình nền tảng.' }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ connectionId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { connectionId } = await context.params;
  const deleted = await deleteClientConnection(auth.user.id, connectionId);
  if (!deleted) {
    return NextResponse.json({ error: 'Không tìm thấy kết nối nền tảng.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
