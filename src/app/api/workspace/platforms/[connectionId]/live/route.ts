import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  getStoredConnectionWithTokens,
  listUserSocialEvents,
  recordSocialAutomationEvent,
} from '@/lib/cmsStore';
import { detectPlatformFamily } from '@/lib/governance';
import { decryptTokenPayload, encryptTokenPayload } from '@/lib/platformOAuth';
import { generateCustomerReply } from '@/lib/aiEngine';
import { getDb } from '@/lib/mongodb';

async function refreshGoogleAccessToken(input: {
  connectionId: string;
  refreshToken: string;
  tokenBundle: Record<string, unknown>;
}): Promise<string | null> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret || !input.refreshToken) return null;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: input.refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || typeof json.access_token !== 'string') return null;

  const nextBundle = { ...input.tokenBundle, accessToken: json.access_token };
  const encrypted = encryptTokenPayload(nextBundle);
  const db = await getDb();
  await db.collection('platform_connections').updateOne(
    { id: input.connectionId },
    {
      $set: {
        encryptedTokens: encrypted,
        tokenExpiresAt:
          typeof json.expires_in === 'number'
            ? new Date(Date.now() + json.expires_in * 1000).toISOString()
            : undefined,
        updatedAt: new Date().toISOString(),
      },
    }
  );
  return json.access_token;
}

async function fetchWithGoogleAutoRefresh(
  url: string,
  init: RequestInit,
  connId: string,
  tokens: Record<string, unknown>
): Promise<Response> {
  const accessToken = typeof tokens.accessToken === 'string' ? tokens.accessToken : '';
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  let res = await fetch(url, { ...init, headers });

  if (res.status === 401 && typeof tokens.refreshToken === 'string' && tokens.refreshToken) {
    const newAccess = await refreshGoogleAccessToken({
      connectionId: connId,
      refreshToken: tokens.refreshToken,
      tokenBundle: tokens,
    });
    if (newAccess) {
      headers.set('Authorization', `Bearer ${newAccess}`);
      res = await fetch(url, { ...init, headers });
    }
  }
  return res;
}

function encodeGmailMime(to: string, subject: string, body: string): string {
  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
  const raw = [
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    body,
  ].join('\r\n');
  return Buffer.from(raw, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function GET(
  request: Request,
  context: { params: Promise<{ connectionId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { connectionId } = await context.params;
  const conn = await getStoredConnectionWithTokens({
    userId: auth.user.id,
    connectionId,
  });
  if (!conn) {
    return NextResponse.json({ error: 'Không tìm thấy tài sản kết nối.' }, { status: 404 });
  }

  const sp = new URL(request.url).searchParams;
  const view = sp.get('view') || 'default';
  const family = detectPlatformFamily(conn.platformName || conn.platformId);
  const tokens = decryptTokenPayload(conn.encryptedTokens) || {};

  // ==================== 1. FACEBOOK FANPAGE & MESSENGER ====================
  if (family === 'facebook') {
    const pageId =
      (typeof tokens.pageId === 'string' && tokens.pageId) || conn.providerAccountId || '';
    const pageAccessToken =
      typeof tokens.pageAccessToken === 'string' ? tokens.pageAccessToken : '';

    if (!pageId || !pageAccessToken) {
      return NextResponse.json({
        ok: true,
        family,
        needsReconnect: true,
        notice:
          'Tài sản này chưa có Page Access Token chính thức từ Meta. Bấm "Cấp quyền lại (Reconnect)" để đồng bộ hộp thư và bài viết trực tiếp.',
        conversations: [],
        posts: [],
      });
    }

    if (view === 'posts') {
      const fbRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/posts?fields=id,message,created_time,permalink_url,full_picture,comments.limit(12){id,from,message,created_time}&limit=15&access_token=${encodeURIComponent(pageAccessToken)}`
      );
      const fbJson = await fbRes.json().catch(() => ({}));
      if (!fbRes.ok) {
        return NextResponse.json({
          ok: true,
          family,
          apiError: fbJson?.error?.message || 'Meta từ chối đọc danh sách bài viết Fanpage.',
          posts: [],
        });
      }
      const posts = Array.isArray(fbJson.data)
        ? fbJson.data.map(
            (p: {
              id: string;
              message?: string;
              created_time?: string;
              permalink_url?: string;
              full_picture?: string;
              comments?: {
                data?: Array<{
                  id: string;
                  message?: string;
                  created_time?: string;
                  from?: { id?: string; name?: string };
                }>;
              };
            }) => ({
              id: p.id,
              message: p.message || '(Bài viết hình ảnh / không có nội dung chữ)',
              createdAt: p.created_time || '',
              permalink: p.permalink_url || '',
              picture: p.full_picture || '',
              comments: (p.comments?.data || []).map((c) => ({
                id: c.id,
                message: c.message || '',
                fromName: c.from?.name || 'Khách hàng',
                fromId: c.from?.id || '',
                createdAt: c.created_time || '',
              })),
            })
          )
        : [];
      return NextResponse.json({ ok: true, family, pageId, posts });
    }

    // Default: Messenger Inbox
    const fbRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/conversations?fields=id,updated_time,snippet,participants,messages.limit(15){id,from,message,created_time}&limit=20&access_token=${encodeURIComponent(pageAccessToken)}`
    );
    const fbJson = await fbRes.json().catch(() => ({}));
    if (!fbRes.ok) {
      return NextResponse.json({
        ok: true,
        family,
        apiError: fbJson?.error?.message || 'Meta từ chối đọc hộp thư Messenger.',
        conversations: [],
      });
    }

    const conversations = Array.isArray(fbJson.data)
      ? fbJson.data.map(
          (conv: {
            id: string;
            updated_time?: string;
            snippet?: string;
            participants?: { data?: Array<{ id?: string; name?: string }> };
            messages?: {
              data?: Array<{
                id: string;
                message?: string;
                created_time?: string;
                from?: { id?: string; name?: string };
              }>;
            };
          }) => {
            const customer = (conv.participants?.data || []).find((p) => String(p.id) !== pageId);
            const msgs = (conv.messages?.data || [])
              .map((m) => ({
                id: m.id,
                text: m.message || '(Đính kèm / nhãn dán)',
                fromName: m.from?.name || 'Người dùng',
                fromId: m.from?.id || '',
                isPage: String(m.from?.id || '') === pageId,
                createdAt: m.created_time || '',
              }))
              .reverse();
            return {
              id: conv.id,
              customerId: customer?.id || '',
              customerName: customer?.name || 'Khách hàng Messenger',
              snippet: conv.snippet || msgs[msgs.length - 1]?.text || '',
              updatedAt: conv.updated_time || '',
              messages: msgs,
            };
          }
        )
      : [];

    return NextResponse.json({ ok: true, family, pageId, conversations });
  }

  // ==================== 2. INSTAGRAM BUSINESS / CREATOR ====================
  if (family === 'instagram') {
    const igUserId =
      (typeof tokens.igUserId === 'string' && tokens.igUserId) || conn.providerAccountId || '';
    const igToken = typeof tokens.accessToken === 'string' ? tokens.accessToken : '';
    const igHost =
      tokens.apiHost === 'graph.facebook.com' ? 'graph.facebook.com' : 'graph.instagram.com';

    if (!igUserId || !igToken) {
      return NextResponse.json({
        ok: true,
        family,
        needsReconnect: true,
        notice: 'Tài sản Instagram này chưa có Access Token hợp lệ. Bấm "Cấp quyền lại" để đồng bộ.',
        posts: [],
        conversations: [],
      });
    }

    if (view === 'inbox') {
      const igRes = await fetch(
        `https://${igHost}/v21.0/${encodeURIComponent(igUserId)}/conversations?fields=id,updated_time,participants,messages.limit(15){id,from,message,created_time}&limit=20&access_token=${encodeURIComponent(igToken)}`
      );
      const igJson = await igRes.json().catch(() => ({}));
      if (!igRes.ok) {
        return NextResponse.json({
          ok: true,
          family,
          apiError: igJson?.error?.message || 'Không thể đọc hộp thư DM Instagram.',
          conversations: [],
        });
      }
      const conversations = Array.isArray(igJson.data)
        ? igJson.data.map(
            (conv: {
              id: string;
              updated_time?: string;
              participants?: { data?: Array<{ id?: string; username?: string; name?: string }> };
              messages?: {
                data?: Array<{
                  id: string;
                  message?: string;
                  created_time?: string;
                  from?: { id?: string; username?: string; name?: string };
                }>;
              };
            }) => {
              const customer = (conv.participants?.data || []).find(
                (p) => String(p.id) !== igUserId
              );
              const msgs = (conv.messages?.data || [])
                .map((m) => ({
                  id: m.id,
                  text: m.message || '(Đính kèm)',
                  fromName: m.from?.username || m.from?.name || 'Khách hàng',
                  fromId: m.from?.id || '',
                  isPage: String(m.from?.id || '') === igUserId,
                  createdAt: m.created_time || '',
                }))
                .reverse();
              return {
                id: conv.id,
                customerId: customer?.id || '',
                customerName: customer?.username
                  ? `@${customer.username}`
                  : customer?.name || 'Khách Instagram',
                snippet: msgs[msgs.length - 1]?.text || '',
                updatedAt: conv.updated_time || '',
                messages: msgs,
              };
            }
          )
        : [];
      return NextResponse.json({ ok: true, family, conversations });
    }

    // Default: Instagram Media & Comments
    const mediaRes = await fetch(
      `https://${igHost}/v21.0/${encodeURIComponent(igUserId)}/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,comments.limit(10){id,text,username,timestamp}&limit=15&access_token=${encodeURIComponent(igToken)}`
    );
    const mediaJson = await mediaRes.json().catch(() => ({}));
    if (!mediaRes.ok) {
      return NextResponse.json({
        ok: true,
        family,
        apiError: mediaJson?.error?.message || 'Không thể đọc bài đăng Instagram.',
        posts: [],
      });
    }
    const posts = Array.isArray(mediaJson.data)
      ? mediaJson.data.map(
          (m: {
            id: string;
            caption?: string;
            media_url?: string;
            thumbnail_url?: string;
            permalink?: string;
            timestamp?: string;
            comments?: {
              data?: Array<{ id: string; text?: string; username?: string; timestamp?: string }>;
            };
          }) => ({
            id: m.id,
            message: m.caption || '(Bài đăng không có caption)',
            picture: m.thumbnail_url || m.media_url || '',
            permalink: m.permalink || '',
            createdAt: m.timestamp || '',
            comments: (m.comments?.data || []).map((c) => ({
              id: c.id,
              message: c.text || '',
              fromName: c.username ? `@${c.username}` : 'Khách hàng',
              fromId: '',
              createdAt: c.timestamp || '',
            })),
          })
        )
      : [];
    return NextResponse.json({ ok: true, family, posts });
  }

  // ==================== 3. GMAIL / EMAIL CÔNG TY ====================
  if (family === 'google-mail') {
    if (typeof tokens.accessToken !== 'string' || !tokens.accessToken) {
      return NextResponse.json({
        ok: true,
        family,
        needsReconnect: true,
        notice: 'Tài khoản Gmail này chưa có OAuth Token. Bấm "Cấp quyền lại" để đọc và gửi email.',
        emails: [],
      });
    }

    const listRes = await fetchWithGoogleAutoRefresh(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=12',
      { method: 'GET' },
      conn.id,
      tokens
    );
    const listJson = await listRes.json().catch(() => ({}));
    if (!listRes.ok) {
      return NextResponse.json({
        ok: true,
        family,
        apiError: listJson?.error?.message || 'Google từ chối đọc hộp thư Gmail.',
        emails: [],
      });
    }

    const ids: Array<{ id: string }> = Array.isArray(listJson.messages) ? listJson.messages : [];
    const details = await Promise.all(
      ids.slice(0, 12).map(async (item) => {
        const dRes = await fetchWithGoogleAutoRefresh(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
          { method: 'GET' },
          conn.id,
          tokens
        );
        if (!dRes.ok) return null;
        const dJson = await dRes.json().catch(() => null);
        if (!dJson) return null;
        const headers: Array<{ name: string; value: string }> = dJson.payload?.headers || [];
        const getH = (n: string) =>
          headers.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value || '';
        return {
          id: dJson.id,
          threadId: dJson.threadId,
          from: getH('From'),
          subject: getH('Subject') || '(Không có tiêu đề)',
          date: getH('Date'),
          snippet: dJson.snippet || '',
        };
      })
    );

    return NextResponse.json({
      ok: true,
      family,
      emails: details.filter(Boolean),
    });
  }

  // ==================== 4. GOOGLE SHEETS & CRM ====================
  if (family === 'google-sheets') {
    if (typeof tokens.accessToken !== 'string' || !tokens.accessToken) {
      return NextResponse.json({
        ok: true,
        family,
        needsReconnect: true,
        notice: 'Tài khoản Google Sheets chưa có OAuth Token. Bấm "Cấp quyền lại" để xem & ghi bảng.',
        spreadsheets: [],
        rows: [],
      });
    }

    const filesRes = await fetchWithGoogleAutoRefresh(
      "https://www.googleapis.com/drive/v3/files?q=mimeType='application/vnd.google-apps.spreadsheet'+and+trashed=false&fields=files(id,name,modifiedTime,webViewLink)&pageSize=15",
      { method: 'GET' },
      conn.id,
      tokens
    );
    const filesJson = await filesRes.json().catch(() => ({}));
    if (!filesRes.ok) {
      return NextResponse.json({
        ok: true,
        family,
        apiError:
          filesJson?.error?.message ||
          'Google Drive chỉ hiển thị các bảng tính được cấp quyền cho ứng dụng (drive.file). Bạn có thể dán trực tiếp Spreadsheet ID bên dưới.',
        spreadsheets: [],
        rows: [],
      });
    }

    const spreadsheets: Array<{
      id: string;
      name: string;
      modifiedTime?: string;
      webViewLink?: string;
    }> = Array.isArray(filesJson.files) ? filesJson.files : [];

    const activeSpreadsheetId = sp.get('spreadsheetId')?.trim() || spreadsheets[0]?.id || '';
    let sheetTitle = 'Sheet1';
    let rows: string[][] = [];

    if (activeSpreadsheetId) {
      const metaRes = await fetchWithGoogleAutoRefresh(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(activeSpreadsheetId)}?fields=properties.title,sheets.properties.title`,
        { method: 'GET' },
        conn.id,
        tokens
      );
      if (metaRes.ok) {
        const metaJson = await metaRes.json().catch(() => ({}));
        const firstSheet = metaJson?.sheets?.[0]?.properties?.title;
        if (typeof firstSheet === 'string' && firstSheet) sheetTitle = firstSheet;
      }

      const valRes = await fetchWithGoogleAutoRefresh(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(activeSpreadsheetId)}/values/${encodeURIComponent(`${sheetTitle}!A1:H30`)}`,
        { method: 'GET' },
        conn.id,
        tokens
      );
      if (valRes.ok) {
        const valJson = await valRes.json().catch(() => ({}));
        rows = Array.isArray(valJson.values) ? valJson.values : [];
      }
    }

    return NextResponse.json({
      ok: true,
      family,
      spreadsheets,
      activeSpreadsheetId,
      sheetTitle,
      rows,
    });
  }

  // ==================== 5. TIKTOK SHOP / SHOPEE / ZALO / WEBSITE ====================
  const events = await listUserSocialEvents(auth.user.id, { connectionId: conn.id, limit: 25 });
  return NextResponse.json({
    ok: true,
    family,
    events,
    notice:
      family === 'tiktok-shop' || family === 'shopee'
        ? 'Kênh Sàn TMĐT đồng bộ đơn hàng & tồn kho tự động ngay khi hoàn tất ủy quyền Seller OAuth (Live/Sandbox).'
        : 'Theo dõi hội thoại & nhật ký sự kiện trực tiếp của kênh bên dưới.',
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ connectionId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { connectionId } = await context.params;
  const conn = await getStoredConnectionWithTokens({
    userId: auth.user.id,
    connectionId,
  });
  if (!conn) {
    return NextResponse.json({ error: 'Không tìm thấy tài sản kết nối.' }, { status: 404 });
  }

  const family = detectPlatformFamily(conn.platformName || conn.platformId);
  const tokens = decryptTokenPayload(conn.encryptedTokens) || {};

  try {
    const body = await request.json();
    const action = typeof body.action === 'string' ? body.action : '';

    // 1. AI Suggested Reply (grounded in this channel's SOP docs — client edits & sends manually!)
    if (action === 'ai_suggest_reply') {
      const incomingText = typeof body.incomingText === 'string' ? body.incomingText.trim() : '';
      if (!incomingText) {
        return NextResponse.json({ error: 'Thiếu nội dung tin nhắn khách hàng.' }, { status: 400 });
      }
      const allowedDocIds =
        conn.dataPolicy?.docAccessMode === 'selected' ? conn.dataPolicy.allowedDocIds || [] : null;
      const aiReply = await generateCustomerReply({
        user: auth.user,
        incomingText,
        channelName: `${conn.platformName} (${conn.accountLabel})`,
        isComment: Boolean(body.isComment),
        guardrails: { allowedDocIds },
      });
      return NextResponse.json({
        ok: true,
        suggestion: aiReply.text,
        provider: aiReply.provider,
      });
    }

    // 2. Manual Messenger Reply (Facebook)
    if (action === 'reply_messenger' && family === 'facebook') {
      const recipientId = typeof body.recipientId === 'string' ? body.recipientId.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      const pageId =
        (typeof tokens.pageId === 'string' && tokens.pageId) || conn.providerAccountId || '';
      const pageAccessToken =
        typeof tokens.pageAccessToken === 'string' ? tokens.pageAccessToken : '';

      if (!recipientId || !message || !pageId || !pageAccessToken) {
        return NextResponse.json(
          { error: 'Thiếu người nhận, nội dung hoặc Page Access Token.' },
          { status: 400 }
        );
      }

      const sendRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/messages?access_token=${encodeURIComponent(pageAccessToken)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipient: { id: recipientId },
            messaging_type: 'RESPONSE',
            message: { text: message },
          }),
        }
      );
      const sendJson = await sendRes.json().catch(() => ({}));
      await recordSocialAutomationEvent({
        userId: auth.user.id,
        connectionId: conn.id,
        platformName: conn.accountLabel,
        kind: 'messenger_reply',
        incomingText: '[Thủ công bởi quản trị viên]',
        outputText: message,
        externalId: sendJson?.message_id ? String(sendJson.message_id) : undefined,
        provider: 'manual-ui',
        status: sendRes.ok ? 'success' : 'failed',
        errorMessage: sendRes.ok ? undefined : sendJson?.error?.message,
      });
      if (!sendRes.ok) {
        return NextResponse.json(
          { error: sendJson?.error?.message || 'Meta từ chối gửi tin nhắn.' },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, messageId: sendJson.message_id });
    }

    // 3. Manual Comment Reply (Facebook or Instagram)
    if (action === 'reply_comment') {
      const commentId = typeof body.commentId === 'string' ? body.commentId.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!commentId || !message) {
        return NextResponse.json({ error: 'Thiếu commentId hoặc nội dung trả lời.' }, { status: 400 });
      }

      if (family === 'facebook') {
        const pageAccessToken =
          typeof tokens.pageAccessToken === 'string' ? tokens.pageAccessToken : '';
        if (!pageAccessToken) {
          return NextResponse.json({ error: 'Thiếu Page Access Token.' }, { status: 400 });
        }
        const rRes = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(commentId)}/comments`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ message, access_token: pageAccessToken }),
          }
        );
        const rJson = await rRes.json().catch(() => ({}));
        if (!rRes.ok) {
          return NextResponse.json(
            { error: rJson?.error?.message || 'Meta từ chối trả lời bình luận.' },
            { status: 400 }
          );
        }
        return NextResponse.json({ ok: true, commentId: rJson.id });
      }

      if (family === 'instagram') {
        const igToken = typeof tokens.accessToken === 'string' ? tokens.accessToken : '';
        const igHost =
          tokens.apiHost === 'graph.facebook.com' ? 'graph.facebook.com' : 'graph.instagram.com';
        const rRes = await fetch(
          `https://${igHost}/v21.0/${encodeURIComponent(commentId)}/replies`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Authorization: `Bearer ${igToken}`,
            },
            body: new URLSearchParams({ message }),
          }
        );
        const rJson = await rRes.json().catch(() => ({}));
        if (!rRes.ok) {
          return NextResponse.json(
            { error: rJson?.error?.message || 'Instagram từ chối trả lời bình luận.' },
            { status: 400 }
          );
        }
        return NextResponse.json({ ok: true, commentId: rJson.id });
      }
    }

    // 4. Delete Facebook Post or Spam Comment
    if (action === 'delete_object' && family === 'facebook') {
      const objectId = typeof body.objectId === 'string' ? body.objectId.trim() : '';
      const pageAccessToken =
        typeof tokens.pageAccessToken === 'string' ? tokens.pageAccessToken : '';
      if (!objectId || !pageAccessToken) {
        return NextResponse.json({ error: 'Thiếu mã đối tượng hoặc token.' }, { status: 400 });
      }
      const delRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(objectId)}?access_token=${encodeURIComponent(pageAccessToken)}`,
        { method: 'DELETE' }
      );
      const delJson = await delRes.json().catch(() => ({}));
      if (!delRes.ok) {
        return NextResponse.json(
          { error: delJson?.error?.message || 'Meta từ chối xóa nội dung này.' },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true });
    }

    // 5. Manual Instagram DM or Comment-to-DM
    if ((action === 'reply_ig_dm' || action === 'comment_to_dm') && family === 'instagram') {
      const igToken = typeof tokens.accessToken === 'string' ? tokens.accessToken : '';
      const igHost =
        tokens.apiHost === 'graph.facebook.com' ? 'graph.facebook.com' : 'graph.instagram.com';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      const recipient =
        action === 'comment_to_dm'
          ? { comment_id: String(body.commentId || '') }
          : { id: String(body.recipientId || '') };

      if (!message || (!('id' in recipient && recipient.id) && !('comment_id' in recipient && recipient.comment_id))) {
        return NextResponse.json({ error: 'Thiếu người nhận hoặc nội dung.' }, { status: 400 });
      }
      const sendRes = await fetch(`https://${igHost}/v21.0/me/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${igToken}`,
        },
        body: JSON.stringify({ recipient, message: { text: message } }),
      });
      const sendJson = await sendRes.json().catch(() => ({}));
      if (!sendRes.ok) {
        return NextResponse.json(
          { error: sendJson?.error?.message || 'Instagram từ chối gửi tin nhắn.' },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, messageId: sendJson.message_id });
    }

    // 6. Send Manual Email via Gmail API
    if (action === 'send_email' && family === 'google-mail') {
      const to = typeof body.to === 'string' ? body.to.trim() : '';
      const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!to || !subject || !message) {
        return NextResponse.json(
          { error: 'Vui lòng nhập đủ người nhận, tiêu đề và nội dung email.' },
          { status: 400 }
        );
      }
      const raw = encodeGmailMime(to, subject, message);
      const sendRes = await fetchWithGoogleAutoRefresh(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ raw }),
        },
        conn.id,
        tokens
      );
      const sendJson = await sendRes.json().catch(() => ({}));
      if (!sendRes.ok) {
        return NextResponse.json(
          { error: sendJson?.error?.message || 'Google từ chối gửi email.' },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, messageId: sendJson.id });
    }

    // 7. Append Row to Google Sheets
    if (action === 'append_sheet_row' && family === 'google-sheets') {
      const spreadsheetId = typeof body.spreadsheetId === 'string' ? body.spreadsheetId.trim() : '';
      const sheetTitle = typeof body.sheetTitle === 'string' && body.sheetTitle.trim() ? body.sheetTitle.trim() : 'Sheet1';
      const values: string[] = Array.isArray(body.values)
        ? body.values.map((v: unknown) => String(v ?? ''))
        : [];
      if (!spreadsheetId || values.length === 0) {
        return NextResponse.json(
          { error: 'Thiếu Spreadsheet ID hoặc dữ liệu dòng cần ghi.' },
          { status: 400 }
        );
      }
      const appRes = await fetchWithGoogleAutoRefresh(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${sheetTitle}!A1`)}:append?valueInputOption=USER_ENTERED`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ values: [values] }),
        },
        conn.id,
        tokens
      );
      const appJson = await appRes.json().catch(() => ({}));
      if (!appRes.ok) {
        return NextResponse.json(
          { error: appJson?.error?.message || 'Google Sheets từ chối ghi dòng mới.' },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, updates: appJson.updates });
    }

    return NextResponse.json({ error: 'Hành động không hỗ trợ cho nền tảng này.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Không thể thực thi thao tác trực tiếp.' }, { status: 400 });
  }
}
