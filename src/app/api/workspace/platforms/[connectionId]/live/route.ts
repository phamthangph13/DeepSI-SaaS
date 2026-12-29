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
import { callTikTokShopApi, fetchTikTokAuthorizedShops } from '@/lib/tiktokShopApi';
import { callZaloOaApi, listStoredZaloMessages, sendZaloCustomerMessage } from '@/lib/zaloOaApi';
import {
  fetchTelegramFileBinary,
  listTelegramMessages,
  sendTelegramMessage,
  storeTelegramMessage,
} from '@/lib/telegramApi';

interface MediaAttachment {
  id: string;
  kind: 'image' | 'video' | 'audio' | 'pdf' | 'file' | 'link';
  url: string;
  thumbnailUrl?: string;
  name?: string;
  mimeType?: string;
  size?: number;
}

interface GmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: GmailPart[];
}

interface ParsedGmailAttachment {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
  contentId?: string;
  isInline: boolean;
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

function classifyMimeKind(mimeType?: string, filename?: string): MediaAttachment['kind'] {
  const m = (mimeType || '').toLowerCase();
  const f = (filename || '').toLowerCase();
  if (m.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(f)) return 'image';
  if (m.startsWith('video/') || /\.(mp4|mov|webm|m4v|avi)$/.test(f)) return 'video';
  if (m.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac)$/.test(f)) return 'audio';
  if (m === 'application/pdf' || f.endsWith('.pdf')) return 'pdf';
  return 'file';
}

function parseGmailPayload(root?: GmailPart): {
  htmlBody: string;
  textBody: string;
  attachments: ParsedGmailAttachment[];
} {
  let htmlBody = '';
  let textBody = '';
  const attachments: ParsedGmailAttachment[] = [];

  const walk = (part?: GmailPart) => {
    if (!part) return;
    const mime = (part.mimeType || '').toLowerCase();
    const headers = part.headers || [];
    const getH = (n: string) =>
      headers.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value || '';
    const disposition = getH('Content-Disposition').toLowerCase();
    const contentId = getH('Content-ID').replace(/^<|>$/g, '').trim();

    if (part.body?.attachmentId) {
      attachments.push({
        attachmentId: part.body.attachmentId,
        filename: part.filename || (mime === 'application/pdf' ? 'document.pdf' : 'attachment'),
        mimeType: part.mimeType || 'application/octet-stream',
        size: part.body.size || 0,
        contentId: contentId || undefined,
        isInline: disposition.includes('inline') || Boolean(contentId),
      });
    } else if (part.body?.data) {
      const decoded = decodeBase64Url(part.body.data).toString('utf8');
      if (mime === 'text/html' && !htmlBody) {
        htmlBody = decoded;
      } else if (mime === 'text/plain' && !textBody) {
        textBody = decoded;
      }
    }

    if (Array.isArray(part.parts)) {
      for (const child of part.parts) walk(child);
    }
  };

  walk(root);
  return { htmlBody, textBody, attachments };
}

function isGoogleScopeError(status: number, message?: string): boolean {
  if (status !== 403) return false;
  const m = (message || '').toLowerCase();
  return (
    m.includes('insufficient') ||
    m.includes('scope') ||
    m.includes('permission') ||
    m.includes('metadata scope')
  );
}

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
  input.tokenBundle.accessToken = json.access_token;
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
          'Tài sản này chưa có Page Access Token chính thức từ Meta. Bấm "Cấp quyền lại" để đồng bộ hộp thư và bài viết trực tiếp.',
        conversations: [],
        posts: [],
      });
    }

    if (view === 'posts') {
      const fields = [
        'id',
        'message',
        'created_time',
        'permalink_url',
        'full_picture',
        'attachments{media_type,type,media{image,source},url,title,subattachments{media_type,media{image,source},url,title}}',
        'comments.limit(20){id,from,message,created_time,attachment{media{image},type,url}}',
      ].join(',');
      const fbRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/posts?fields=${encodeURIComponent(fields)}&limit=20&access_token=${encodeURIComponent(pageAccessToken)}`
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
              attachments?: {
                data?: Array<{
                  media_type?: string;
                  type?: string;
                  url?: string;
                  title?: string;
                  media?: { image?: { src?: string }; source?: string };
                  subattachments?: {
                    data?: Array<{
                      media_type?: string;
                      url?: string;
                      title?: string;
                      media?: { image?: { src?: string }; source?: string };
                    }>;
                  };
                }>;
              };
              comments?: {
                data?: Array<{
                  id: string;
                  message?: string;
                  created_time?: string;
                  from?: { id?: string; name?: string };
                  attachment?: {
                    type?: string;
                    url?: string;
                    media?: { image?: { src?: string } };
                  };
                }>;
              };
            }) => {
              const media: MediaAttachment[] = [];
              const attList = p.attachments?.data || [];
              attList.forEach((att, idx) => {
                const subs = att.subattachments?.data || [];
                if (subs.length > 0) {
                  subs.forEach((sub, sIdx) => {
                    if (sub.media?.source) {
                      media.push({
                        id: `${p.id}-sub-${idx}-${sIdx}`,
                        kind: 'video',
                        url: sub.media.source,
                        thumbnailUrl: sub.media.image?.src,
                        name: sub.title,
                      });
                    } else if (sub.media?.image?.src) {
                      media.push({
                        id: `${p.id}-sub-${idx}-${sIdx}`,
                        kind: 'image',
                        url: sub.media.image.src,
                        name: sub.title,
                      });
                    }
                  });
                } else if (att.media?.source) {
                  media.push({
                    id: `${p.id}-att-${idx}`,
                    kind: 'video',
                    url: att.media.source,
                    thumbnailUrl: att.media.image?.src || p.full_picture,
                    name: att.title,
                  });
                } else if (att.media?.image?.src) {
                  media.push({
                    id: `${p.id}-att-${idx}`,
                    kind: 'image',
                    url: att.media.image.src,
                    name: att.title,
                  });
                }
              });

              if (media.length === 0 && p.full_picture) {
                media.push({ id: `${p.id}-pic`, kind: 'image', url: p.full_picture });
              }

              return {
                id: p.id,
                message: p.message || '(Bài viết hình ảnh / video)',
                createdAt: p.created_time || '',
                permalink: p.permalink_url || '',
                picture: p.full_picture || media[0]?.thumbnailUrl || media[0]?.url || '',
                media,
                comments: (p.comments?.data || []).map((c) => ({
                  id: c.id,
                  message: c.message || '',
                  fromName: c.from?.name || 'Khách hàng',
                  fromId: c.from?.id || '',
                  createdAt: c.created_time || '',
                  imageUrl: c.attachment?.media?.image?.src || '',
                })),
              };
            }
          )
        : [];
      return NextResponse.json({ ok: true, family, pageId, posts });
    }

    // Default: Messenger Inbox with full media attachments (image, video, audio, PDF/file, sticker)
    const msgFields =
      'id,updated_time,snippet,participants,messages.limit(25){id,from,message,created_time,sticker,attachments{id,mime_type,name,size,image_data,video_data,file_url}}';
    const fbRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/conversations?fields=${encodeURIComponent(msgFields)}&limit=25&access_token=${encodeURIComponent(pageAccessToken)}`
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
                sticker?: string;
                from?: { id?: string; name?: string };
                attachments?: {
                  data?: Array<{
                    id?: string;
                    mime_type?: string;
                    name?: string;
                    size?: number;
                    image_data?: { url?: string; preview_url?: string };
                    video_data?: { url?: string; preview_url?: string };
                    file_url?: string;
                  }>;
                };
              }>;
            };
          }) => {
            const customer = (conv.participants?.data || []).find((p) => String(p.id) !== pageId);
            const msgs = (conv.messages?.data || [])
              .map((m) => {
                const attachments: MediaAttachment[] = [];
                if (m.sticker) {
                  attachments.push({
                    id: `${m.id}-sticker`,
                    kind: 'image',
                    url: m.sticker,
                    name: 'Sticker',
                  });
                }
                for (const att of m.attachments?.data || []) {
                  if (att.image_data?.url) {
                    attachments.push({
                      id: att.id || `${m.id}-img`,
                      kind: 'image',
                      url: att.image_data.url,
                      thumbnailUrl: att.image_data.preview_url || att.image_data.url,
                      name: att.name || 'Hình ảnh',
                      mimeType: att.mime_type,
                      size: att.size,
                    });
                  } else if (att.video_data?.url) {
                    attachments.push({
                      id: att.id || `${m.id}-vid`,
                      kind: 'video',
                      url: att.video_data.url,
                      thumbnailUrl: att.video_data.preview_url,
                      name: att.name || 'Video',
                      mimeType: att.mime_type,
                      size: att.size,
                    });
                  } else if (att.file_url) {
                    attachments.push({
                      id: att.id || `${m.id}-file`,
                      kind: classifyMimeKind(att.mime_type, att.name),
                      url: att.file_url,
                      name: att.name || 'Tệp đính kèm',
                      mimeType: att.mime_type,
                      size: att.size,
                    });
                  }
                }
                return {
                  id: m.id,
                  text: m.message || '',
                  attachments,
                  fromName: m.from?.name || 'Người dùng',
                  fromId: m.from?.id || '',
                  isPage: String(m.from?.id || '') === pageId,
                  createdAt: m.created_time || '',
                };
              })
              .reverse();
            return {
              id: conv.id,
              customerId: customer?.id || '',
              customerName: customer?.name || 'Khách hàng Messenger',
              snippet:
                conv.snippet ||
                msgs[msgs.length - 1]?.text ||
                (msgs[msgs.length - 1]?.attachments?.length ? '[Đính kèm ảnh/video/tệp]' : ''),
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
      const dmFields =
        'id,updated_time,participants,messages.limit(25){id,from,message,created_time,attachments{image_data,video_data,file_url,mime_type,name}}';
      const igRes = await fetch(
        `https://${igHost}/v21.0/${encodeURIComponent(igUserId)}/conversations?fields=${encodeURIComponent(dmFields)}&limit=25&access_token=${encodeURIComponent(igToken)}`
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
                  attachments?: {
                    data?: Array<{
                      mime_type?: string;
                      name?: string;
                      image_data?: { url?: string; preview_url?: string };
                      video_data?: { url?: string; preview_url?: string };
                      file_url?: string;
                    }>;
                  };
                }>;
              };
            }) => {
              const customer = (conv.participants?.data || []).find(
                (p) => String(p.id) !== igUserId
              );
              const msgs = (conv.messages?.data || [])
                .map((m) => {
                  const attachments: MediaAttachment[] = [];
                  for (const [idx, att] of (m.attachments?.data || []).entries()) {
                    if (att.image_data?.url) {
                      attachments.push({
                        id: `${m.id}-img-${idx}`,
                        kind: 'image',
                        url: att.image_data.url,
                        thumbnailUrl: att.image_data.preview_url || att.image_data.url,
                        name: att.name || 'Hình ảnh',
                      });
                    } else if (att.video_data?.url) {
                      attachments.push({
                        id: `${m.id}-vid-${idx}`,
                        kind: 'video',
                        url: att.video_data.url,
                        thumbnailUrl: att.video_data.preview_url,
                        name: att.name || 'Video',
                      });
                    } else if (att.file_url) {
                      attachments.push({
                        id: `${m.id}-file-${idx}`,
                        kind: classifyMimeKind(att.mime_type, att.name),
                        url: att.file_url,
                        name: att.name || 'Tệp đính kèm',
                      });
                    }
                  }
                  return {
                    id: m.id,
                    text: m.message || '',
                    attachments,
                    fromName: m.from?.username || m.from?.name || 'Khách hàng',
                    fromId: m.from?.id || '',
                    isPage: String(m.from?.id || '') === igUserId,
                    createdAt: m.created_time || '',
                  };
                })
                .reverse();
              return {
                id: conv.id,
                customerId: customer?.id || '',
                customerName: customer?.username
                  ? `@${customer.username}`
                  : customer?.name || 'Khách Instagram',
                snippet:
                  msgs[msgs.length - 1]?.text ||
                  (msgs[msgs.length - 1]?.attachments?.length ? '[Đính kèm ảnh/video]' : ''),
                updatedAt: conv.updated_time || '',
                messages: msgs,
              };
            }
          )
        : [];
      return NextResponse.json({ ok: true, family, conversations });
    }

    // Default: Instagram Media (Photos, Videos/Reels, Carousel Albums) & Comments
    const mediaFields =
      'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,children{id,media_type,media_url,thumbnail_url},comments.limit(20){id,text,username,timestamp}';
    const mediaRes = await fetch(
      `https://${igHost}/v21.0/${encodeURIComponent(igUserId)}/media?fields=${encodeURIComponent(mediaFields)}&limit=20&access_token=${encodeURIComponent(igToken)}`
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
            media_type?: string;
            media_url?: string;
            thumbnail_url?: string;
            permalink?: string;
            timestamp?: string;
            like_count?: number;
            comments_count?: number;
            children?: {
              data?: Array<{
                id: string;
                media_type?: string;
                media_url?: string;
                thumbnail_url?: string;
              }>;
            };
            comments?: {
              data?: Array<{ id: string; text?: string; username?: string; timestamp?: string }>;
            };
          }) => {
            const media: MediaAttachment[] = [];
            if (m.media_type === 'CAROUSEL_ALBUM' && m.children?.data?.length) {
              for (const child of m.children.data) {
                if (child.media_url) {
                  media.push({
                    id: child.id,
                    kind: child.media_type === 'VIDEO' ? 'video' : 'image',
                    url: child.media_url,
                    thumbnailUrl: child.thumbnail_url || child.media_url,
                  });
                }
              }
            } else if (m.media_url) {
              media.push({
                id: m.id,
                kind: m.media_type === 'VIDEO' ? 'video' : 'image',
                url: m.media_url,
                thumbnailUrl: m.thumbnail_url || m.media_url,
              });
            }

            return {
              id: m.id,
              message: m.caption || '(Bài đăng hình ảnh / Reels)',
              picture: m.thumbnail_url || m.media_url || media[0]?.thumbnailUrl || '',
              media,
              likeCount: m.like_count ?? 0,
              permalink: m.permalink || '',
              createdAt: m.timestamp || '',
              comments: (m.comments?.data || []).map((c) => ({
                id: c.id,
                message: c.text || '',
                fromName: c.username ? `@${c.username}` : 'Khách hàng',
                fromId: '',
                createdAt: c.timestamp || '',
              })),
            };
          }
        )
      : [];
    return NextResponse.json({ ok: true, family, posts });
  }

  // ==================== 3. GOOGLE WORKSPACE (GMAIL + SHEETS + DRIVE) ====================
  if (family === 'google-mail' || family === 'google-sheets') {
    if (typeof tokens.accessToken !== 'string' || !tokens.accessToken) {
      return NextResponse.json({
        ok: true,
        family,
        needsReconnect: true,
        notice:
          'Tài khoản Google này chưa có OAuth Token. Bấm "Cấp quyền lại" để đồng bộ Gmail, Google Sheets & Google Drive.',
        emails: [],
        spreadsheets: [],
        driveFiles: [],
      });
    }

    const effectiveView =
      view === 'default' ? (family === 'google-sheets' ? 'sheets' : 'emails') : view;

    // 3A. Stream Gmail Attachment binary (PDF, Image, Video, File)
    if (effectiveView === 'gmail_attachment') {
      const messageId = sp.get('messageId') || '';
      const attachmentId = sp.get('attachmentId') || '';
      const mimeType = sp.get('mimeType') || 'application/octet-stream';
      const filename = (sp.get('filename') || 'attachment').replace(/["\r\n]/g, '');
      const download = sp.get('download') === '1';

      if (!messageId || !attachmentId) {
        return NextResponse.json({ error: 'Thiếu mã tệp đính kèm.' }, { status: 400 });
      }
      const attRes = await fetchWithGoogleAutoRefresh(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
        { method: 'GET' },
        conn.id,
        tokens
      );
      const attJson = await attRes.json().catch(() => ({}));
      if (!attRes.ok || typeof attJson.data !== 'string') {
        return NextResponse.json({ error: 'Không thể tải tệp đính kèm từ Gmail.' }, { status: 400 });
      }
      const buf = decodeBase64Url(attJson.data);
      return new Response(new Uint8Array(buf), {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(filename)}`,
          'Cache-Control': 'private, max-age=300',
        },
      });
    }

    // 3B. Stream Google Drive File binary (PDF, Image, Video)
    if (effectiveView === 'drive_file') {
      const fileId = sp.get('fileId') || '';
      const mimeType = sp.get('mimeType') || 'application/octet-stream';
      const filename = (sp.get('filename') || 'drive-file').replace(/["\r\n]/g, '');
      const download = sp.get('download') === '1';
      if (!fileId) {
        return NextResponse.json({ error: 'Thiếu fileId.' }, { status: 400 });
      }
      const dRes = await fetchWithGoogleAutoRefresh(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        { method: 'GET' },
        conn.id,
        tokens
      );
      if (!dRes.ok) {
        return NextResponse.json({ error: 'Không thể tải tệp từ Google Drive.' }, { status: 400 });
      }
      const arrBuf = await dRes.arrayBuffer();
      return new Response(arrBuf, {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(filename)}`,
          'Cache-Control': 'private, max-age=300',
        },
      });
    }

    // 3C. Full Single Email Detail (HTML, plain text, inline CID images, PDF/Media attachments)
    if (effectiveView === 'email_detail') {
      const messageId = sp.get('messageId') || '';
      if (!messageId) {
        return NextResponse.json({ error: 'Thiếu messageId.' }, { status: 400 });
      }
      const dRes = await fetchWithGoogleAutoRefresh(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
        { method: 'GET' },
        conn.id,
        tokens
      );
      const dJson = await dRes.json().catch(() => ({}));
      if (!dRes.ok) {
        const msg = dJson?.error?.message || 'Không thể đọc chi tiết email.';
        return NextResponse.json({
          ok: true,
          family,
          needsReconnect: isGoogleScopeError(dRes.status, msg),
          apiError: msg,
        });
      }

      const headers: Array<{ name: string; value: string }> = dJson.payload?.headers || [];
      const getH = (n: string) =>
        headers.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value || '';
      const parsed = parseGmailPayload(dJson.payload as GmailPart);

      let htmlBody = parsed.htmlBody;
      const baseProxy = `/api/workspace/platforms/${encodeURIComponent(conn.id)}/live?view=gmail_attachment&messageId=${encodeURIComponent(dJson.id)}`;

      const attachments = parsed.attachments.map((att) => {
        const url = `${baseProxy}&attachmentId=${encodeURIComponent(att.attachmentId)}&mimeType=${encodeURIComponent(att.mimeType)}&filename=${encodeURIComponent(att.filename)}`;
        if (att.contentId && htmlBody) {
          htmlBody = htmlBody.replace(
            new RegExp(`cid:${att.contentId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'gi'),
            url
          );
        }
        return {
          id: att.attachmentId,
          kind: classifyMimeKind(att.mimeType, att.filename),
          url,
          downloadUrl: `${url}&download=1`,
          name: att.filename,
          mimeType: att.mimeType,
          size: att.size,
          isInline: att.isInline,
        };
      });

      return NextResponse.json({
        ok: true,
        family,
        emailDetail: {
          id: dJson.id,
          threadId: dJson.threadId,
          labelIds: Array.isArray(dJson.labelIds) ? dJson.labelIds : [],
          from: getH('From'),
          to: getH('To'),
          cc: getH('Cc'),
          subject: getH('Subject') || '(Không có tiêu đề)',
          date: getH('Date'),
          snippet: dJson.snippet || '',
          htmlBody,
          textBody: parsed.textBody,
          attachments,
        },
      });
    }

    // 3D. Gmail Folder List + Search + Pagination (INBOX, ALL, SENT, DRAFT, STARRED, SPAM, TRASH)
    if (effectiveView === 'emails') {
      const folder = (sp.get('folder') || 'INBOX').toUpperCase();
      const q = (sp.get('q') || '').trim();
      const pageToken = (sp.get('pageToken') || '').trim();
      const maxResults = Math.min(50, Math.max(10, Number(sp.get('maxResults')) || 25));

      const params = new URLSearchParams({ maxResults: String(maxResults) });
      if (pageToken) params.set('pageToken', pageToken);
      if (q) params.set('q', q);

      if (folder === 'ALL') {
        params.set('includeSpamTrash', 'true');
      } else if (folder === 'SPAM' || folder === 'TRASH') {
        params.set('includeSpamTrash', 'true');
        params.set('labelIds', folder);
      } else if (['INBOX', 'SENT', 'DRAFT', 'STARRED'].includes(folder)) {
        params.set('labelIds', folder);
      }

      const listRes = await fetchWithGoogleAutoRefresh(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
        { method: 'GET' },
        conn.id,
        tokens
      );
      const listJson = await listRes.json().catch(() => ({}));
      if (!listRes.ok) {
        const msg = listJson?.error?.message || 'Google từ chối đọc hộp thư Gmail.';
        return NextResponse.json({
          ok: true,
          family,
          needsReconnect: isGoogleScopeError(listRes.status, msg),
          apiError: isGoogleScopeError(listRes.status, msg)
            ? 'Token hiện tại chưa đủ quyền Gmail mới. Bấm "Cấp quyền lại" để bật đầy đủ Gmail + Sheets + Drive.'
            : msg,
          emails: [],
        });
      }

      const ids: Array<{ id: string }> = Array.isArray(listJson.messages) ? listJson.messages : [];
      const details = await Promise.all(
        ids.map(async (item) => {
          const dRes = await fetchWithGoogleAutoRefresh(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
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
          const labelIds: string[] = Array.isArray(dJson.labelIds) ? dJson.labelIds : [];
          return {
            id: dJson.id,
            threadId: dJson.threadId,
            labelIds,
            isUnread: labelIds.includes('UNREAD'),
            isStarred: labelIds.includes('STARRED'),
            from: getH('From'),
            to: getH('To'),
            subject: getH('Subject') || '(Không có tiêu đề)',
            date: getH('Date'),
            snippet: dJson.snippet || '',
          };
        })
      );

      return NextResponse.json({
        ok: true,
        family,
        folder,
        resultSizeEstimate: listJson.resultSizeEstimate || 0,
        nextPageToken: listJson.nextPageToken || '',
        emails: details.filter(Boolean),
      });
    }

    // 3E. Google Drive Full File Explorer (PDF, Images, Videos, Docs, Sheets, Folders)
    if (effectiveView === 'drive') {
      const fileType = (sp.get('fileType') || 'all').toLowerCase();
      const qSearch = (sp.get('q') || '').trim().replace(/'/g, "\\'");
      const pageToken = (sp.get('pageToken') || '').trim();

      const conditions = ['trashed = false'];
      if (fileType === 'pdf') conditions.push("mimeType = 'application/pdf'");
      else if (fileType === 'image') conditions.push("mimeType contains 'image/'");
      else if (fileType === 'video') conditions.push("mimeType contains 'video/'");
      else if (fileType === 'sheet')
        conditions.push("mimeType = 'application/vnd.google-apps.spreadsheet'");
      else if (fileType === 'doc')
        conditions.push("mimeType = 'application/vnd.google-apps.document'");
      else if (fileType === 'folder')
        conditions.push("mimeType = 'application/vnd.google-apps.folder'");
      if (qSearch) conditions.push(`name contains '${qSearch}'`);

      const params = new URLSearchParams({
        q: conditions.join(' and '),
        fields:
          'nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink,thumbnailLink,iconLink)',
        orderBy: 'modifiedTime desc',
        pageSize: '30',
      });
      if (pageToken) params.set('pageToken', pageToken);

      const filesRes = await fetchWithGoogleAutoRefresh(
        `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
        { method: 'GET' },
        conn.id,
        tokens
      );
      const filesJson = await filesRes.json().catch(() => ({}));
      if (!filesRes.ok) {
        const msg = filesJson?.error?.message || 'Google Drive từ chối đọc danh sách tệp.';
        const scopeMissing = isGoogleScopeError(filesRes.status, msg);
        return NextResponse.json({
          ok: true,
          family,
          needsReconnect: scopeMissing,
          apiError: scopeMissing
            ? 'Token Google cũ chưa có quyền đọc Google Drive (drive.readonly). Bấm nút "Cấp quyền lại" bên phải để mở toàn bộ Gmail + Sheets + Drive.'
            : msg,
          driveFiles: [],
        });
      }

      const baseDriveProxy = `/api/workspace/platforms/${encodeURIComponent(conn.id)}/live?view=drive_file`;
      const driveFiles = Array.isArray(filesJson.files)
        ? filesJson.files.map(
            (f: {
              id: string;
              name: string;
              mimeType: string;
              size?: string;
              modifiedTime?: string;
              webViewLink?: string;
              thumbnailLink?: string;
              iconLink?: string;
            }) => ({
              id: f.id,
              name: f.name,
              mimeType: f.mimeType,
              kind: classifyMimeKind(f.mimeType, f.name),
              size: f.size ? Number(f.size) : 0,
              modifiedTime: f.modifiedTime || '',
              webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
              previewUrl: `https://drive.google.com/file/d/${f.id}/preview`,
              proxyUrl: `${baseDriveProxy}&fileId=${encodeURIComponent(f.id)}&mimeType=${encodeURIComponent(f.mimeType)}&filename=${encodeURIComponent(f.name)}`,
              thumbnailLink: f.thumbnailLink || '',
              iconLink: f.iconLink || '',
            })
          )
        : [];

      return NextResponse.json({
        ok: true,
        family,
        nextPageToken: filesJson.nextPageToken || '',
        driveFiles,
      });
    }

    // 3F. Google Sheets Live Viewer (with sheet tab switcher + all spreadsheets via drive.readonly)
    if (effectiveView === 'sheets') {
      const filesRes = await fetchWithGoogleAutoRefresh(
        "https://www.googleapis.com/drive/v3/files?q=mimeType='application/vnd.google-apps.spreadsheet'+and+trashed=false&orderBy=modifiedTime+desc&fields=files(id,name,modifiedTime,webViewLink)&pageSize=30",
        { method: 'GET' },
        conn.id,
        tokens
      );
      const filesJson = await filesRes.json().catch(() => ({}));
      if (!filesRes.ok) {
        const msg = filesJson?.error?.message || 'Google Drive từ chối liệt kê Google Sheets.';
        const scopeMissing = isGoogleScopeError(filesRes.status, msg);
        return NextResponse.json({
          ok: true,
          family,
          needsReconnect: scopeMissing,
          apiError: scopeMissing
            ? 'Token Google cũ chưa có quyền đọc danh sách Google Sheets & Drive. Bấm nút "Cấp quyền lại" bên phải để mở đầy đủ quyền.'
            : msg,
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
      const requestedTab = sp.get('sheetTitle')?.trim() || '';
      let sheetTitle = requestedTab || 'Sheet1';
      let sheetTabs: string[] = [];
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
          sheetTabs = Array.isArray(metaJson?.sheets)
            ? metaJson.sheets
                .map((s: { properties?: { title?: string } }) => s?.properties?.title)
                .filter((t: unknown): t is string => typeof t === 'string' && t.length > 0)
            : [];
          if (!requestedTab && sheetTabs[0]) sheetTitle = sheetTabs[0];
        } else {
          const metaErr = await metaRes.json().catch(() => ({}));
          const msg = metaErr?.error?.message || '';
          if (isGoogleScopeError(metaRes.status, msg)) {
            return NextResponse.json({
              ok: true,
              family,
              needsReconnect: true,
              apiError:
                'Token Google hiện tại chưa có quyền Google Sheets. Bấm "Cấp quyền lại" để đồng bộ bảng tính.',
              spreadsheets,
              rows: [],
            });
          }
        }

        const valRes = await fetchWithGoogleAutoRefresh(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(activeSpreadsheetId)}/values/${encodeURIComponent(`${sheetTitle}!A1:Z80`)}`,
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
        sheetTabs,
        rows,
      });
    }
  }

  // ==================== 4. TIKTOK SHOP OPEN API V2 ====================
  if (family === 'tiktok-shop') {
    const accessToken = typeof tokens.accessToken === 'string' ? tokens.accessToken : '';
    let shopCipher = typeof tokens.shopCipher === 'string' ? tokens.shopCipher : '';

    if (!accessToken) {
      return NextResponse.json({
        ok: true,
        family,
        needsReconnect: true,
        notice:
          'Gian hàng TikTok Shop này chưa có Seller OAuth Token. Bấm "Cấp quyền lại" để đồng bộ đơn hàng, sản phẩm & tồn kho trực tiếp.',
        tiktokOrders: [],
        tiktokProducts: [],
      });
    }

    // Backfill shopCipher automatically if connected before shopCipher caching was added
    if (!shopCipher) {
      const shops = await fetchTikTokAuthorizedShops(accessToken);
      const matched =
        shops.find((s) => s.id === conn.providerAccountId) || shops[0];
      if (matched?.cipher) {
        shopCipher = matched.cipher;
        tokens.shopCipher = matched.cipher;
        tokens.shopId = matched.id;
        tokens.region = matched.region;
        const db = await getDb();
        await db.collection('platform_connections').updateOne(
          { id: conn.id },
          {
            $set: {
              encryptedTokens: encryptTokenPayload(tokens),
              updatedAt: new Date().toISOString(),
            },
          }
        );
      }
    }

    if (!shopCipher) {
      return NextResponse.json({
        ok: true,
        family,
        needsReconnect: true,
        apiError:
          'Không lấy được shop_cipher từ TikTok Shop (gian hàng chưa hoàn tất ủy quyền hoặc token đã thu hồi). Bấm "Cấp quyền lại".',
        tiktokOrders: [],
        tiktokProducts: [],
      });
    }

    const effectiveView = view === 'default' ? 'orders' : view;

    // 4A. TikTok Shop Products & Inventory (with main images & SKU stock)
    if (effectiveView === 'products') {
      const prodRes = await callTikTokShopApi<{
        products?: Array<{
          id: string;
          title?: string;
          status?: string;
          create_time?: number;
          update_time?: number;
          main_images?: Array<{ urls?: string[]; thumb_urls?: string[] }>;
          skus?: Array<{
            id: string;
            seller_sku?: string;
            price?: { currency?: string; tax_exclusive_price?: string; sale_price?: string };
            inventory?: Array<{ quantity?: number }>;
          }>;
        }>;
        total_count?: number;
      }>({
        method: 'POST',
        pathname: '/product/202309/products/search',
        query: { shop_cipher: shopCipher, page_size: '25' },
        body: {},
        accessToken,
        connectionId: conn.id,
        tokenBundle: tokens,
      });

      if (!prodRes.ok) {
        return NextResponse.json({
          ok: true,
          family,
          apiError: `TikTok Shop Products API (${prodRes.code}): ${prodRes.message}`,
          tiktokProducts: [],
        });
      }

      const tiktokProducts = (prodRes.data?.products || []).map((p) => {
        const img =
          p.main_images?.[0]?.thumb_urls?.[0] || p.main_images?.[0]?.urls?.[0] || '';
        const skus = (p.skus || []).map((s) => ({
          id: s.id,
          sellerSku: s.seller_sku || '',
          price: s.price?.sale_price || s.price?.tax_exclusive_price || '0',
          currency: s.price?.currency || 'VND',
          stock: (s.inventory || []).reduce((sum, inv) => sum + (inv.quantity || 0), 0),
        }));
        return {
          id: p.id,
          title: p.title || '(Không tên)',
          status: p.status || 'UNKNOWN',
          imageUrl: img,
          totalStock: skus.reduce((sum, s) => sum + s.stock, 0),
          minPrice: skus[0]?.price || '0',
          currency: skus[0]?.currency || 'VND',
          skuCount: skus.length,
          skus,
          updatedAt: p.update_time ? new Date(p.update_time * 1000).toISOString() : '',
        };
      });

      return NextResponse.json({
        ok: true,
        family,
        totalCount: prodRes.data?.total_count ?? tiktokProducts.length,
        tiktokProducts,
      });
    }

    // 4B. TikTok Shop Orders (with buyer, status, total & line items + product photos)
    const statusFilter = (sp.get('orderStatus') || '').trim().toUpperCase();
    const orderBody: Record<string, unknown> = {};
    if (statusFilter && statusFilter !== 'ALL') {
      orderBody.order_status = statusFilter;
    }

    const orderRes = await callTikTokShopApi<{
      orders?: Array<{
        id: string;
        status?: string;
        create_time?: number;
        update_time?: number;
        buyer_email?: string;
        recipient_address?: {
          name?: string;
          phone_number?: string;
          full_address?: string;
        };
        payment?: {
          currency?: string;
          total_amount?: string;
          shipping_fee?: string;
        };
        tracking_number?: string;
        shipping_provider?: string;
        line_items?: Array<{
          id: string;
          product_id?: string;
          product_name?: string;
          sku_name?: string;
          sku_image?: string;
          sale_price?: string;
          currency?: string;
        }>;
      }>;
      total_count?: number;
    }>({
      method: 'POST',
      pathname: '/order/202309/orders/search',
      query: { shop_cipher: shopCipher, page_size: '25' },
      body: orderBody,
      accessToken,
      connectionId: conn.id,
      tokenBundle: tokens,
    });

    if (!orderRes.ok) {
      return NextResponse.json({
        ok: true,
        family,
        apiError: `TikTok Shop Orders API (${orderRes.code}): ${orderRes.message}`,
        tiktokOrders: [],
      });
    }

    const tiktokOrders = (orderRes.data?.orders || []).map((o) => ({
      id: o.id,
      status: o.status || 'UNKNOWN',
      createdAt: o.create_time ? new Date(o.create_time * 1000).toISOString() : '',
      buyerName: o.recipient_address?.name || o.buyer_email || 'Khách hàng TikTok Shop',
      buyerPhone: o.recipient_address?.phone_number || '',
      shippingAddress: o.recipient_address?.full_address || '',
      totalAmount: o.payment?.total_amount || '0',
      shippingFee: o.payment?.shipping_fee || '0',
      currency: o.payment?.currency || 'VND',
      trackingNumber: o.tracking_number || '',
      shippingProvider: o.shipping_provider || '',
      items: (o.line_items || []).map((li) => ({
        id: li.id,
        productName: li.product_name || 'Sản phẩm',
        skuName: li.sku_name || '',
        imageUrl: li.sku_image || '',
        price: li.sale_price || '0',
        currency: li.currency || o.payment?.currency || 'VND',
      })),
    }));

    return NextResponse.json({
      ok: true,
      family,
      totalCount: orderRes.data?.total_count ?? tiktokOrders.length,
      tiktokOrders,
    });
  }

  // ==================== 5. ZALO OFFICIAL ACCOUNT ====================
  if (family === 'zalo') {
    if (typeof tokens.accessToken !== 'string' || !tokens.accessToken) {
      return NextResponse.json({
        ok: true,
        family,
        needsReconnect: true,
        notice:
          'Zalo OA này chưa có OAuth v4 Token. Bấm "Cấp quyền lại" để đồng bộ hộp thư và trả lời khách hàng trực tiếp.',
        conversations: [],
      });
    }

    const recentRes = await callZaloOaApi<
      Array<{
        msg_id?: string;
        src?: number; // 1 = from user, 0 = from OA
        time?: number;
        type?: string;
        message?: string;
        url?: string;
        thumb?: string;
        from_id?: string;
        to_id?: string;
        from_display_name?: string;
        to_display_name?: string;
      }>
    >({
      url: `https://openapi.zalo.me/v2.0/oa/listrecentchat?data=${encodeURIComponent(JSON.stringify({ offset: 0, count: 10 }))}`,
      method: 'GET',
      connectionId: conn.id,
      tokenBundle: tokens,
    });

    if (!recentRes.ok) {
      // Fallback to stored Zalo Webhook conversations when Vercel US hits -501
      const storedMsgs = await listStoredZaloMessages({
        userId: auth.user.id,
        connectionId: conn.id,
        limit: 120,
      });
      const byCust = new Map<
        string,
        {
          id: string;
          customerId: string;
          customerName: string;
          snippet: string;
          updatedAt: string;
          messages: Array<{
            id: string;
            text: string;
            attachments: MediaAttachment[];
            fromName: string;
            fromId: string;
            isPage: boolean;
            createdAt: string;
          }>;
        }
      >();
      for (const m of storedMsgs) {
        const atts: MediaAttachment[] = m.attachmentUrl
          ? [
              {
                id: `${m.id}-att`,
                kind:
                  m.attachmentType === 'image' || m.attachmentType === 'sticker'
                    ? 'image'
                    : m.attachmentType === 'video'
                      ? 'video'
                      : classifyMimeKind(undefined, m.attachmentUrl),
                url: m.attachmentUrl,
                name: m.attachmentType || 'Đính kèm Zalo',
              },
            ]
          : [];
        const msgObj = {
          id: m.id,
          text: m.text,
          attachments: atts,
          fromName: m.isPage ? conn.accountLabel : m.customerName,
          fromId: m.isPage ? conn.providerAccountId || 'oa' : m.customerId,
          isPage: m.isPage,
          createdAt: m.createdAt,
        };
        const ex = byCust.get(m.customerId);
        if (ex) ex.messages.push(msgObj);
        else
          byCust.set(m.customerId, {
            id: m.customerId,
            customerId: m.customerId,
            customerName: m.customerName,
            snippet: m.text || '[Đính kèm Zalo]',
            updatedAt: m.createdAt,
            messages: [msgObj],
          });
      }
      const fallbackConvs = Array.from(byCust.values()).map((c) => ({
        ...c,
        messages: c.messages.reverse(),
      }));
      return NextResponse.json({
        ok: true,
        family,
        notice:
          recentRes.errorCode === -501
            ? 'Zalo API giới hạn IP nước ngoài (-501) khi đọc lịch sử cũ — đang hiển thị trực tiếp hội thoại đồng bộ từ Zalo Webhook 24/7 (cấu hình ZALO_API_BASE_URL qua Proxy VN để đọc thêm lịch sử cũ).'
            : `Zalo OA API (${recentRes.errorCode}): ${recentRes.message}`,
        conversations: fallbackConvs,
      });
    }

    const list = Array.isArray(recentRes.data) ? recentRes.data : [];
    const byCustomer = new Map<
      string,
      {
        id: string;
        customerId: string;
        customerName: string;
        snippet: string;
        updatedAt: string;
        messages: Array<{
          id: string;
          text: string;
          attachments: MediaAttachment[];
          fromName: string;
          fromId: string;
          isPage: boolean;
          createdAt: string;
        }>;
      }
    >();

    for (const item of list) {
      const isPage = item.src === 0;
      const customerId = isPage ? String(item.to_id || '') : String(item.from_id || '');
      const customerName = isPage
        ? item.to_display_name || `Khách Zalo #${customerId.slice(-6)}`
        : item.from_display_name || `Khách Zalo #${customerId.slice(-6)}`;
      if (!customerId) continue;

      const attachments: MediaAttachment[] = [];
      if (item.url) {
        const kind: MediaAttachment['kind'] =
          item.type === 'photo' || item.type === 'sticker' || item.type === 'gif'
            ? 'image'
            : item.type === 'video'
              ? 'video'
              : item.type === 'audio'
                ? 'audio'
                : classifyMimeKind(undefined, item.url);
        attachments.push({
          id: `${item.msg_id || customerId}-att`,
          kind,
          url: item.url,
          thumbnailUrl: item.thumb || item.url,
          name: item.type || 'Đính kèm Zalo',
        });
      }

      const msg = {
        id: item.msg_id || `${customerId}-${item.time || 0}`,
        text: item.message || '',
        attachments,
        fromName: isPage ? conn.accountLabel : customerName,
        fromId: isPage ? conn.providerAccountId || 'oa' : customerId,
        isPage,
        createdAt: item.time ? new Date(item.time).toISOString() : '',
      };

      const existing = byCustomer.get(customerId);
      if (existing) {
        existing.messages.push(msg);
      } else {
        byCustomer.set(customerId, {
          id: customerId,
          customerId,
          customerName,
          snippet: msg.text || (attachments.length ? '[Đính kèm ảnh/tệp Zalo]' : ''),
          updatedAt: msg.createdAt,
          messages: [msg],
        });
      }
    }

    const conversations = Array.from(byCustomer.values()).map((c) => ({
      ...c,
      messages: c.messages.reverse(),
    }));

    return NextResponse.json({ ok: true, family, conversations });
  }

  // ==================== 6. TELEGRAM BOT & WORKFLOW ====================
  if (family === 'telegram') {
    const botToken =
      (typeof tokens.botToken === 'string' && tokens.botToken) ||
      (tokens.mode === 'deep-link' ? process.env.TELEGRAM_MASTER_BOT_TOKEN?.trim() || '' : '');

    if (view === 'telegram_file') {
      const fileId = sp.get('fileId') || '';
      const mimeType = sp.get('mimeType') || 'application/octet-stream';
      const filename = (sp.get('filename') || 'telegram-file').replace(/["\r\n]/g, '');
      const download = sp.get('download') === '1';
      if (!fileId || !botToken) {
        return NextResponse.json({ error: 'Thiếu fileId hoặc Bot Token.' }, { status: 400 });
      }
      const fetched = await fetchTelegramFileBinary(botToken, fileId);
      if (!fetched.ok || !fetched.buffer) {
        return NextResponse.json({ error: 'Không thể tải tệp từ Telegram.' }, { status: 400 });
      }
      return new Response(fetched.buffer, {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(filename)}`,
          'Cache-Control': 'private, max-age=300',
        },
      });
    }

    const stored = await listTelegramMessages({
      userId: auth.user.id,
      connectionId: conn.id,
      limit: 150,
    });

    const baseProxy = `/api/workspace/platforms/${encodeURIComponent(conn.id)}/live?view=telegram_file`;
    const byChat = new Map<
      string,
      {
        id: string;
        customerId: string;
        customerName: string;
        snippet: string;
        updatedAt: string;
        messages: Array<{
          id: string;
          text: string;
          attachments: MediaAttachment[];
          fromName: string;
          fromId: string;
          isPage: boolean;
          createdAt: string;
        }>;
      }
    >();

    for (const m of stored) {
      const atts: MediaAttachment[] = (m.attachments || []).map((a) => ({
        id: a.id,
        kind: a.kind,
        url: `${baseProxy}&fileId=${encodeURIComponent(a.fileId)}&mimeType=${encodeURIComponent(a.mimeType || 'application/octet-stream')}&filename=${encodeURIComponent(a.name)}`,
        name: a.name,
        mimeType: a.mimeType,
        size: a.size,
      }));
      const msgObj = {
        id: m.id,
        text: m.text,
        attachments: atts,
        fromName: m.fromName,
        fromId: m.fromId,
        isPage: m.isBot,
        createdAt: m.createdAt,
      };
      const existing = byChat.get(m.chatId);
      if (existing) {
        existing.messages.push(msgObj);
      } else {
        byChat.set(m.chatId, {
          id: m.chatId,
          customerId: m.chatId,
          customerName: m.chatTitle || m.fromName,
          snippet: m.text || (atts.length ? `[Đính kèm: ${atts[0].name}]` : ''),
          updatedAt: m.createdAt,
          messages: [msgObj],
        });
      }
    }

    const conversations = Array.from(byChat.values()).map((c) => ({
      ...c,
      messages: c.messages.reverse(),
    }));

    return NextResponse.json({
      ok: true,
      family,
      notice:
        conversations.length === 0
          ? 'Mở Telegram và nhắn tin cho Bot của bạn (hoặc gõ /create để tạo Agent Workflow ngay trong Telegram) — hội thoại sẽ tự động hiện tại đây!'
          : undefined,
      conversations,
    });
  }

  // ==================== 7. SHOPEE / WEBSITE ====================
  const events = await listUserSocialEvents(auth.user.id, { connectionId: conn.id, limit: 25 });
  return NextResponse.json({
    ok: true,
    family,
    events,
    notice:
      family === 'shopee'
        ? 'Kênh Shopee đồng bộ đơn hàng & tồn kho tự động ngay khi hoàn tất duyệt hồ sơ Shopee Open Platform.'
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

    // 1. AI Suggested Reply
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

    // 2B. Manual Zalo OA Customer Service Reply
    if (action === 'reply_zalo' && family === 'zalo') {
      const recipientId = typeof body.recipientId === 'string' ? body.recipientId.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!recipientId || !message) {
        return NextResponse.json({ error: 'Thiếu người nhận hoặc nội dung tin nhắn Zalo.' }, { status: 400 });
      }
      const sendRes = await sendZaloCustomerMessage({
        userId: recipientId,
        text: message,
        connectionId: conn.id,
        tokenBundle: tokens,
      });
      await recordSocialAutomationEvent({
        userId: auth.user.id,
        connectionId: conn.id,
        platformName: conn.accountLabel,
        kind: 'messenger_reply',
        incomingText: '[Thủ công bởi quản trị viên]',
        outputText: message,
        externalId: sendRes.data?.message_id,
        provider: 'manual-ui',
        status: sendRes.ok ? 'success' : 'failed',
        errorMessage: sendRes.ok ? undefined : `Zalo (${sendRes.errorCode}): ${sendRes.message}`,
      });
      if (!sendRes.ok) {
        return NextResponse.json(
          { error: `Zalo OA từ chối gửi tin (${sendRes.errorCode}): ${sendRes.message}` },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, messageId: sendRes.data?.message_id });
    }

    // 2C. Manual Telegram Bot Reply
    if (action === 'reply_telegram' && family === 'telegram') {
      const recipientId = typeof body.recipientId === 'string' ? body.recipientId.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      const botToken =
        (typeof tokens.botToken === 'string' && tokens.botToken) ||
        (tokens.mode === 'deep-link' ? process.env.TELEGRAM_MASTER_BOT_TOKEN?.trim() || '' : '');

      if (!recipientId || !message || !botToken) {
        return NextResponse.json(
          { error: 'Thiếu chatId, nội dung hoặc Telegram Bot Token.' },
          { status: 400 }
        );
      }
      const sent = await sendTelegramMessage({
        botToken,
        chatId: recipientId,
        text: message,
      });
      if (sent.ok) {
        await storeTelegramMessage({
          id: `tg-ui-${sent.result?.message_id || Date.now()}`,
          userId: auth.user.id,
          connectionId: conn.id,
          chatId: recipientId,
          chatTitle: recipientId,
          chatType: 'private',
          fromId: String(tokens.botId || 'bot'),
          fromName: conn.accountLabel,
          isBot: true,
          text: message,
          attachments: [],
          createdAt: new Date().toISOString(),
        });
      }
      if (!sent.ok) {
        return NextResponse.json(
          { error: sent.description || 'Telegram từ chối gửi tin nhắn.' },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, messageId: sent.result?.message_id });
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

    // 6. Send Manual Email via Gmail API (works for both google-mail & google-sheets connections)
    if (action === 'send_email' && (family === 'google-mail' || family === 'google-sheets')) {
      const to = typeof body.to === 'string' ? body.to.trim() : '';
      const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      const threadId = typeof body.threadId === 'string' ? body.threadId.trim() : '';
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
          body: JSON.stringify(threadId ? { raw, threadId } : { raw }),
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

    // 7. Gmail Modify (Trash, Untrash, Spam, Star, Read/Unread)
    if (action === 'gmail_modify' && (family === 'google-mail' || family === 'google-sheets')) {
      const messageId = typeof body.messageId === 'string' ? body.messageId.trim() : '';
      const op = typeof body.op === 'string' ? body.op : '';
      if (!messageId || !op) {
        return NextResponse.json({ error: 'Thiếu messageId hoặc thao tác.' }, { status: 400 });
      }

      let url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`;
      let payload: Record<string, unknown> | undefined;

      if (op === 'trash') {
        url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/trash`;
      } else if (op === 'untrash') {
        url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/untrash`;
      } else if (op === 'spam') {
        payload = { addLabelIds: ['SPAM'], removeLabelIds: ['INBOX'] };
      } else if (op === 'unspam') {
        payload = { addLabelIds: ['INBOX'], removeLabelIds: ['SPAM'] };
      } else if (op === 'star') {
        payload = { addLabelIds: ['STARRED'] };
      } else if (op === 'unstar') {
        payload = { removeLabelIds: ['STARRED'] };
      } else if (op === 'mark_read') {
        payload = { removeLabelIds: ['UNREAD'] };
      } else if (op === 'mark_unread') {
        payload = { addLabelIds: ['UNREAD'] };
      } else {
        return NextResponse.json({ error: 'Thao tác Gmail không hợp lệ.' }, { status: 400 });
      }

      const modRes = await fetchWithGoogleAutoRefresh(
        url,
        {
          method: 'POST',
          headers: payload ? { 'Content-Type': 'application/json' } : undefined,
          body: payload ? JSON.stringify(payload) : undefined,
        },
        conn.id,
        tokens
      );
      const modJson = await modRes.json().catch(() => ({}));
      if (!modRes.ok) {
        return NextResponse.json(
          {
            error:
              modJson?.error?.message ||
              'Cần bấm "Cấp quyền lại" để bật quyền quản lý thư (Trash/Spam/Gắn sao).',
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true });
    }

    // 8. Append Row to Google Sheets (works for both google-mail & google-sheets connections)
    if (action === 'append_sheet_row' && (family === 'google-mail' || family === 'google-sheets')) {
      const spreadsheetId = typeof body.spreadsheetId === 'string' ? body.spreadsheetId.trim() : '';
      const sheetTitle =
        typeof body.sheetTitle === 'string' && body.sheetTitle.trim()
          ? body.sheetTitle.trim()
          : 'Sheet1';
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
