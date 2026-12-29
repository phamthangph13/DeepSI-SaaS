import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  getStoredConnectionWithTokens,
  listUserSocialEvents,
  recordSocialAutomationEvent,
} from '@/lib/cmsStore';
import { decryptTokenPayload } from '@/lib/platformOAuth';
import { detectPlatformFamily } from '@/lib/governance';
import { generateFacebookPostDraft } from '@/lib/aiEngine';
import { updateUser } from '@/lib/saasStore';

export async function GET() {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const events = await listUserSocialEvents(auth.user.id);
  return NextResponse.json({ ok: true, events });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const action = body.action === 'draft' ? 'draft' : 'publish';
    const connectionId = typeof body.connectionId === 'string' ? body.connectionId.trim() : '';
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const tone = typeof body.tone === 'string' ? body.tone.trim() : '';
    const customMessage = typeof body.message === 'string' ? body.message.trim() : '';
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';

    // 1. Draft AI Facebook Post from Active SOP docs (scoped to connection's dataPolicy if provided)
    if (action === 'draft') {
      if (
        auth.user.monthlyTokenLimit !== null &&
        auth.user.tokensUsedThisMonth >= auth.user.monthlyTokenLimit
      ) {
        return NextResponse.json(
          {
            error:
              'Tài khoản Free đã dùng hết hạn mức 1B token tháng này. Vui lòng nâng cấp gói Mythos.',
          },
          { status: 403 }
        );
      }
      if (topic.length < 4) {
        return NextResponse.json(
          { error: 'Vui lòng nhập chủ đề bài viết (ít nhất 4 ký tự).' },
          { status: 400 }
        );
      }
      let allowedDocIds: string[] | null = null;
      if (connectionId) {
        const scopedConn = await getStoredConnectionWithTokens({
          userId: auth.user.id,
          connectionId,
        });
        if (scopedConn?.dataPolicy?.docAccessMode === 'selected') {
          allowedDocIds = scopedConn.dataPolicy.allowedDocIds || [];
        }
      }
      const draft = await generateFacebookPostDraft({
        user: auth.user,
        topic,
        tone,
        guardrails: { allowedDocIds },
      });
      await updateUser(auth.user.id, (u) => ({
        ...u,
        tokensUsedThisMonth: u.tokensUsedThisMonth + draft.tokensEstimated,
      }));
      return NextResponse.json({
        ok: true,
        draft: draft.text,
        provider: draft.provider,
      });
    }

    // 2. Publish directly to connected Facebook Fanpage via Meta Graph API /{pageId}/feed
    if (!connectionId || customMessage.length < 5) {
      return NextResponse.json(
        { error: 'Vui lòng chọn Fanpage đã kết nối và nội dung bài đăng.' },
        { status: 400 }
      );
    }

    const conn = await getStoredConnectionWithTokens({
      userId: auth.user.id,
      connectionId,
    });
    if (!conn || conn.status !== 'connected') {
      return NextResponse.json(
        { error: 'Không tìm thấy kết nối Fanpage đang hoạt động.' },
        { status: 404 }
      );
    }
    if (conn.isPaused) {
      return NextResponse.json(
        { error: 'Kênh Fanpage này đang ở trạng thái Tạm dừng. Vui lòng bật lại trước khi đăng bài.' },
        { status: 403 }
      );
    }
    const family = detectPlatformFamily(conn.platformName || conn.platformId);

    // 2A. Instagram 2-Step Media Publishing (Container -> Publish)
    if (family === 'instagram') {
      if (conn.channelPermissions?.auto_post_media === false) {
        return NextResponse.json(
          { error: 'Quyền "Đăng ảnh / Reels lên Instagram" đang tắt trên kênh này.' },
          { status: 403 }
        );
      }
      if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) {
        return NextResponse.json(
          {
            error:
              'Instagram yêu cầu đường dẫn ảnh công khai (https://...jpg/png) kèm theo nội dung bài đăng.',
          },
          { status: 400 }
        );
      }
      const tokens = decryptTokenPayload(conn.encryptedTokens);
      const igUserId =
        (typeof tokens?.igUserId === 'string' && tokens.igUserId) || conn.providerAccountId || '';
      const igToken = typeof tokens?.accessToken === 'string' ? tokens.accessToken : '';
      const igGraphHost =
        tokens?.apiHost === 'graph.facebook.com' ? 'graph.facebook.com' : 'graph.instagram.com';
      if (!igUserId || !igToken) {
        return NextResponse.json(
          { error: 'Kênh Instagram này chưa có Access Token hợp lệ (cần kết nối qua Instagram Login).' },
          { status: 400 }
        );
      }

      // Step 1: Create media container
      const createRes = await fetch(
        `https://${igGraphHost}/v21.0/${encodeURIComponent(igUserId)}/media`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            image_url: imageUrl,
            caption: customMessage,
            access_token: igToken,
          }),
        }
      );
      const createJson = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !createJson?.id) {
        const errText = createJson?.error?.message || 'Instagram từ chối tạo bài đăng ảnh.';
        await recordSocialAutomationEvent({
          userId: auth.user.id,
          connectionId: conn.id,
          platformName: conn.accountLabel,
          kind: 'auto_post',
          incomingText: topic || imageUrl,
          outputText: customMessage,
          provider: 'instagram-graph-v21',
          status: 'failed',
          errorMessage: errText,
        });
        return NextResponse.json({ error: errText }, { status: 400 });
      }

      // Step 2: Publish container
      const pubRes = await fetch(
        `https://${igGraphHost}/v21.0/${encodeURIComponent(igUserId)}/media_publish`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            creation_id: String(createJson.id),
            access_token: igToken,
          }),
        }
      );
      const pubJson = await pubRes.json().catch(() => ({}));
      const event = await recordSocialAutomationEvent({
        userId: auth.user.id,
        connectionId: conn.id,
        platformName: conn.accountLabel,
        kind: 'auto_post',
        incomingText: topic || imageUrl,
        outputText: customMessage,
        externalId: pubJson?.id ? String(pubJson.id) : undefined,
        provider: 'instagram-graph-v21',
        status: pubRes.ok ? 'success' : 'failed',
        errorMessage: pubRes.ok ? undefined : pubJson?.error?.message || 'Không thể xuất bản bài Instagram.',
      });

      if (!pubRes.ok) {
        return NextResponse.json(
          { error: pubJson?.error?.message || 'Không thể xuất bản bài lên Instagram.', event },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, postId: pubJson.id, event });
    }

    // 2B. Facebook Fanpage Feed Publishing
    if (conn.channelPermissions?.auto_post_feed === false) {
      return NextResponse.json(
        { error: 'Quyền "Đăng bài trực tiếp lên bảng tin Fanpage" đang tắt trong phần Quản lý quyền của kênh.' },
        { status: 403 }
      );
    }

    const tokens = decryptTokenPayload(conn.encryptedTokens);
    const pageId =
      (typeof tokens?.pageId === 'string' && tokens.pageId) || conn.providerAccountId || '';
    const pageAccessToken =
      typeof tokens?.pageAccessToken === 'string' ? tokens.pageAccessToken : '';

    if (!pageId || !pageAccessToken) {
      return NextResponse.json(
        {
          error:
            'Kênh này chưa có Page Access Token chính thức từ Meta (cần kết nối qua Meta Business App có quyền pages_manage_posts).',
        },
        { status: 400 }
      );
    }

    const fbRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          message: customMessage,
          access_token: pageAccessToken,
        }),
      }
    );
    const fbJson = await fbRes.json().catch(() => ({}));

    const event = await recordSocialAutomationEvent({
      userId: auth.user.id,
      connectionId: conn.id,
      platformName: conn.accountLabel,
      kind: 'auto_post',
      incomingText: topic || undefined,
      outputText: customMessage,
      externalId: fbJson?.id ? String(fbJson.id) : undefined,
      provider: 'meta-graph-v21',
      status: fbRes.ok ? 'success' : 'failed',
      errorMessage: fbRes.ok ? undefined : fbJson?.error?.message || 'Meta từ chối đăng bài.',
    });

    if (!fbRes.ok) {
      return NextResponse.json(
        {
          error:
            fbJson?.error?.message ||
            'Meta từ chối đăng bài (kiểm tra quyền pages_manage_posts của Fanpage).',
          event,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      postId: fbJson.id,
      event,
    });
  } catch {
    return NextResponse.json({ error: 'Không thể xử lý yêu cầu đăng bài.' }, { status: 400 });
  }
}
