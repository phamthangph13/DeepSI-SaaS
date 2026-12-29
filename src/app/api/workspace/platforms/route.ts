import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  deleteClientConnection,
  listAgentRoles,
  listPlatforms,
  listUserConnections,
  updateClientConnectionAgents,
  upsertClientConnection,
} from '@/lib/cmsStore';
import { generateWidgetSnippet, getPlatformOAuthDescriptor } from '@/lib/platformOAuth';
import { getPlatformRedirectUri } from '@/lib/platformOAuthCallback';

function getAppOrigin(request: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  }
  return new URL(request.url).origin;
}

export async function GET(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const origin = getAppOrigin(request);
  const [platforms, connections, agents] = await Promise.all([
    listPlatforms(),
    listUserConnections(auth.user.id),
    listAgentRoles(),
  ]);

  const enrichedPlatforms = platforms
    .filter((p) => p.enabled)
    .map((p) => {
      const oauth = getPlatformOAuthDescriptor(p.slug);
      return {
        ...p,
        oauth: {
          ...oauth,
          startUrl: `/api/workspace/platforms/oauth/${encodeURIComponent(p.id)}`,
          callbackUrl: getPlatformRedirectUri(origin, oauth.provider),
        },
      };
    });

  return NextResponse.json({
    ok: true,
    platforms: enrichedPlatforms,
    connections,
    agents,
  });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const platformId = typeof body.platformId === 'string' ? body.platformId.trim() : '';
    const accountLabel = typeof body.accountLabel === 'string' ? body.accountLabel.trim() : '';
    const assignedAgentIds = Array.isArray(body.assignedAgentIds)
      ? body.assignedAgentIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];

    if (!platformId || accountLabel.length < 2) {
      return NextResponse.json(
        { error: 'Vui lòng chọn nền tảng và nhập tên trang / tài khoản cần kết nối.' },
        { status: 400 }
      );
    }

    const platforms = await listPlatforms();
    const targetPlatform = platforms.find((p) => p.id === platformId);
    const descriptor = targetPlatform ? getPlatformOAuthDescriptor(targetPlatform.slug) : null;
    const origin = getAppOrigin(request);

    const res = await upsertClientConnection({
      user: auth.user,
      platformId,
      accountLabel,
      assignedAgentIds,
      authMethod: descriptor?.autoConnectType === 'widget' ? 'widget' : 'quick',
      scopes: descriptor?.scopes,
      webhookSubscribed: true,
      widgetSnippet:
        descriptor?.autoConnectType === 'widget'
          ? generateWidgetSnippet(origin, `WEB-${platformId}`)
          : undefined,
    });

    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ ok: true, connection: res.connection });
  } catch {
    return NextResponse.json({ error: 'Không thể lưu kết nối nền tảng.' }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const connectionId = typeof body.connectionId === 'string' ? body.connectionId.trim() : '';
    const assignedAgentIds = Array.isArray(body.assignedAgentIds)
      ? body.assignedAgentIds.filter((x: unknown): x is string => typeof x === 'string')
      : null;

    if (!connectionId || !assignedAgentIds) {
      return NextResponse.json(
        { error: 'Thiếu mã kết nối hoặc danh sách nhân sự AI.' },
        { status: 400 }
      );
    }

    const updated = await updateClientConnectionAgents({
      userId: auth.user.id,
      connectionId,
      assignedAgentIds,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Không tìm thấy kết nối nền tảng.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, connection: updated });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật nhân sự phụ trách.' }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const connectionId = url.searchParams.get('id') || '';
  if (!connectionId) {
    return NextResponse.json({ error: 'Thiếu mã kết nối.' }, { status: 400 });
  }
  await deleteClientConnection(auth.user.id, connectionId);
  return NextResponse.json({ ok: true });
}
