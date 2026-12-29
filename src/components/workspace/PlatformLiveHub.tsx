'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  RefreshCw,
  Send,
  Sparkles,
  MessageSquare,
  FileText,
  Mail,
  Table2,
  Trash2,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  Plus,
  HardDrive,
  Search,
  Star,
  Paperclip,
  Download,
  Image as ImageIcon,
  Film,
  File,
  X,
  Inbox,
  ShieldAlert,
  RotateCcw,
  Eye,
  ShoppingBag,
  Package,
} from 'lucide-react';
import type { PlatformConnection, SocialAutomationEvent } from '@/lib/cmsStore';

interface MediaAttachment {
  id: string;
  kind: 'image' | 'video' | 'audio' | 'pdf' | 'file' | 'link';
  url: string;
  downloadUrl?: string;
  thumbnailUrl?: string;
  name?: string;
  mimeType?: string;
  size?: number;
  isInline?: boolean;
}

interface LiveMessage {
  id: string;
  text: string;
  attachments?: MediaAttachment[];
  fromName: string;
  fromId: string;
  isPage: boolean;
  createdAt: string;
}

interface LiveConversation {
  id: string;
  customerId: string;
  customerName: string;
  snippet: string;
  updatedAt: string;
  messages: LiveMessage[];
}

interface LiveComment {
  id: string;
  message: string;
  fromName: string;
  fromId: string;
  createdAt: string;
  imageUrl?: string;
}

interface LivePost {
  id: string;
  message: string;
  createdAt: string;
  permalink: string;
  picture: string;
  media?: MediaAttachment[];
  likeCount?: number;
  comments: LiveComment[];
}

interface LiveEmail {
  id: string;
  threadId: string;
  labelIds?: string[];
  isUnread?: boolean;
  isStarred?: boolean;
  from: string;
  to?: string;
  subject: string;
  date: string;
  snippet: string;
}

interface LiveEmailDetail extends LiveEmail {
  cc?: string;
  htmlBody: string;
  textBody: string;
  attachments: MediaAttachment[];
}

interface LiveSpreadsheet {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

interface LiveDriveFile {
  id: string;
  name: string;
  mimeType: string;
  kind: MediaAttachment['kind'];
  size: number;
  modifiedTime: string;
  webViewLink: string;
  previewUrl: string;
  proxyUrl: string;
  thumbnailLink: string;
  iconLink: string;
}

interface TikTokOrderItem {
  id: string;
  productName: string;
  skuName: string;
  imageUrl: string;
  price: string;
  currency: string;
}

interface TikTokOrder {
  id: string;
  status: string;
  createdAt: string;
  buyerName: string;
  buyerPhone: string;
  shippingAddress: string;
  totalAmount: string;
  shippingFee: string;
  currency: string;
  trackingNumber: string;
  shippingProvider: string;
  items: TikTokOrderItem[];
}

interface TikTokProduct {
  id: string;
  title: string;
  status: string;
  imageUrl: string;
  totalStock: number;
  minPrice: string;
  currency: string;
  skuCount: number;
  updatedAt: string;
}

const TIKTOK_ORDER_STATUSES = [
  { id: 'ALL', label: 'Tất cả đơn' },
  { id: 'UNPAID', label: 'Chờ thanh toán' },
  { id: 'AWAITING_SHIPMENT', label: 'Chờ giao hàng' },
  { id: 'AWAITING_COLLECTION', label: 'Chờ lấy hàng' },
  { id: 'IN_TRANSIT', label: 'Đang vận chuyển' },
  { id: 'DELIVERED', label: 'Đã giao' },
  { id: 'COMPLETED', label: 'Hoàn thành' },
  { id: 'CANCELLED', label: 'Đã hủy' },
] as const;

const GMAIL_FOLDERS = [
  { id: 'INBOX', label: 'Hộp thư đến', icon: Inbox },
  { id: 'ALL', label: 'Tất cả thư', icon: Mail },
  { id: 'STARRED', label: 'Gắn sao', icon: Star },
  { id: 'SENT', label: 'Đã gửi', icon: Send },
  { id: 'DRAFT', label: 'Thư nháp', icon: FileText },
  { id: 'SPAM', label: 'Thư rác (Spam)', icon: ShieldAlert },
  { id: 'TRASH', label: 'Thùng rác', icon: Trash2 },
] as const;

const DRIVE_FILTERS = [
  { id: 'all', label: 'Tất cả tệp' },
  { id: 'pdf', label: 'PDF' },
  { id: 'image', label: 'Hình ảnh' },
  { id: 'video', label: 'Video' },
  { id: 'sheet', label: 'Google Sheets' },
  { id: 'doc', label: 'Google Docs' },
  { id: 'folder', label: 'Thư mục' },
] as const;

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildEmailSrcDoc(html: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8" /><base target="_blank" /><style>body{margin:0;padding:12px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:13px;line-height:1.55;color:#0F172A;background:#FFFFFF;word-break:break-word;}img,video{max-width:100%!important;height:auto!important;border-radius:6px;}table{max-width:100%!important;}a{color:#0284C7;}</style></head><body>${html}</body></html>`;
}

export function PlatformLiveHub({
  connection,
  platformFamily,
  reconnectUrl,
}: {
  connection: PlatformConnection;
  platformFamily: string;
  reconnectUrl?: string;
}) {
  const isGoogleFamily = platformFamily === 'google-mail' || platformFamily === 'google-sheets';

  const defaultSubView =
    platformFamily === 'facebook' || platformFamily === 'zalo' || platformFamily === 'telegram'
      ? 'inbox'
      : platformFamily === 'instagram'
        ? 'posts'
        : platformFamily === 'google-mail'
          ? 'emails'
          : platformFamily === 'google-sheets'
            ? 'sheets'
            : platformFamily === 'tiktok-shop'
              ? 'orders'
              : 'events';

  const [subView, setSubView] = useState<string>(defaultSubView);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [apiError, setApiError] = useState('');
  const [needsReconnect, setNeedsReconnect] = useState(false);

  // Lightbox for clicking any image
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Social Inbox & Posts
  const [conversations, setConversations] = useState<LiveConversation[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string>('');
  const [replyText, setReplyText] = useState('');

  const [posts, setPosts] = useState<LivePost[]>([]);
  const [selectedPostId, setSelectedPostId] = useState<string>('');
  const [commentReplyMap, setCommentReplyMap] = useState<Record<string, string>>({});

  // Quick Post composer
  const [postTopic, setPostTopic] = useState('');
  const [postMessage, setPostMessage] = useState('');
  const [postImageUrl, setPostImageUrl] = useState('');

  // Gmail states (Folders + Search + Pagination + Full Detail + PDF/Media)
  const [gmailFolder, setGmailFolder] = useState<string>('INBOX');
  const [gmailQuery, setGmailQuery] = useState<string>('');
  const [gmailNextPage, setGmailNextPage] = useState<string>('');
  const [gmailEstimate, setGmailEstimate] = useState<number>(0);
  const [emails, setEmails] = useState<LiveEmail[]>([]);
  const [selectedEmailId, setSelectedEmailId] = useState<string>('');
  const [emailDetail, setEmailDetail] = useState<LiveEmailDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [showComposeBox, setShowComposeBox] = useState(false);
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');

  // Google Sheets states
  const [spreadsheets, setSpreadsheets] = useState<LiveSpreadsheet[]>([]);
  const [activeSheetId, setActiveSheetId] = useState('');
  const [manualSheetId, setManualSheetId] = useState('');
  const [sheetTitle, setSheetTitle] = useState('Sheet1');
  const [sheetTabs, setSheetTabs] = useState<string[]>([]);
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [newRowText, setNewRowText] = useState('');

  // Google Drive states
  const [driveFiles, setDriveFiles] = useState<LiveDriveFile[]>([]);
  const [driveFilter, setDriveFilter] = useState<string>('all');
  const [driveQuery, setDriveQuery] = useState<string>('');
  const [driveNextPage, setDriveNextPage] = useState<string>('');
  const [selectedDriveId, setSelectedDriveId] = useState<string>('');

  // TikTok Shop states
  const [tiktokOrders, setTiktokOrders] = useState<TikTokOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [tiktokOrderStatus, setTiktokOrderStatus] = useState<string>('ALL');
  const [tiktokProducts, setTiktokProducts] = useState<TikTokProduct[]>([]);

  // Fallback events
  const [fallbackEvents, setFallbackEvents] = useState<SocialAutomationEvent[]>([]);

  const applyLivePayload = useCallback((data: Record<string, unknown>, append = false) => {
    setNeedsReconnect(Boolean(data.needsReconnect));
    setApiError(typeof data.apiError === 'string' ? data.apiError : '');
    if (typeof data.notice === 'string' && !data.apiError) setNotice(data.notice);

    if (Array.isArray(data.conversations)) {
      const convs = data.conversations as LiveConversation[];
      setConversations(convs);
      setSelectedConvId((prev) =>
        convs.some((c) => c.id === prev) ? prev : convs[0]?.id || ''
      );
    }
    if (Array.isArray(data.posts)) {
      const nextPosts = data.posts as LivePost[];
      setPosts(nextPosts);
      setSelectedPostId((prev) =>
        nextPosts.some((p) => p.id === prev) ? prev : nextPosts[0]?.id || ''
      );
    }
    if (Array.isArray(data.emails)) {
      const nextEmails = data.emails as LiveEmail[];
      setGmailNextPage(typeof data.nextPageToken === 'string' ? data.nextPageToken : '');
      if (typeof data.resultSizeEstimate === 'number') setGmailEstimate(data.resultSizeEstimate);
      if (append) {
        setEmails((prev) => {
          const seen = new Set(prev.map((e) => e.id));
          return [...prev, ...nextEmails.filter((e) => !seen.has(e.id))];
        });
      } else {
        setEmails(nextEmails);
        setSelectedEmailId((prev) =>
          nextEmails.some((e) => e.id === prev) ? prev : nextEmails[0]?.id || ''
        );
      }
    }
    if (Array.isArray(data.spreadsheets)) {
      setSpreadsheets(data.spreadsheets as LiveSpreadsheet[]);
      if (typeof data.activeSpreadsheetId === 'string') setActiveSheetId(data.activeSpreadsheetId);
      if (typeof data.sheetTitle === 'string') setSheetTitle(data.sheetTitle);
      if (Array.isArray(data.sheetTabs)) setSheetTabs(data.sheetTabs as string[]);
      setSheetRows(Array.isArray(data.rows) ? (data.rows as string[][]) : []);
    }
    if (Array.isArray(data.driveFiles)) {
      const nextFiles = data.driveFiles as LiveDriveFile[];
      setDriveNextPage(typeof data.nextPageToken === 'string' ? data.nextPageToken : '');
      if (append) {
        setDriveFiles((prev) => {
          const seen = new Set(prev.map((f) => f.id));
          return [...prev, ...nextFiles.filter((f) => !seen.has(f.id))];
        });
      } else {
        setDriveFiles(nextFiles);
        setSelectedDriveId((prev) =>
          nextFiles.some((f) => f.id === prev) ? prev : nextFiles[0]?.id || ''
        );
      }
    }
    if (Array.isArray(data.tiktokOrders)) {
      const nextOrders = data.tiktokOrders as TikTokOrder[];
      setTiktokOrders(nextOrders);
      setSelectedOrderId((prev) =>
        nextOrders.some((o) => o.id === prev) ? prev : nextOrders[0]?.id || ''
      );
    }
    if (Array.isArray(data.tiktokProducts)) {
      setTiktokProducts(data.tiktokProducts as TikTokProduct[]);
    }
    if (Array.isArray(data.events)) {
      setFallbackEvents(data.events as SocialAutomationEvent[]);
    }
  }, []);

  const fetchLive = useCallback(
    async (
      viewToLoad: string,
      opts?: {
        spreadsheetId?: string;
        sheetTitle?: string;
        folder?: string;
        q?: string;
        fileType?: string;
        pageToken?: string;
        append?: boolean;
      }
    ) => {
      if (viewToLoad === 'compose-post') {
        setLoading(false);
        return;
      }
      if (!opts?.append) setLoading(true);
      else setBusyKey('load-more');
      setApiError('');
      setNeedsReconnect(false);
      try {
        const qs = new URLSearchParams({ view: viewToLoad });
        if (opts?.spreadsheetId) qs.set('spreadsheetId', opts.spreadsheetId);
        if (opts?.sheetTitle) qs.set('sheetTitle', opts.sheetTitle);
        if (viewToLoad === 'emails') {
          qs.set('folder', opts?.folder ?? gmailFolder);
          if ((opts?.q ?? gmailQuery).trim()) qs.set('q', (opts?.q ?? gmailQuery).trim());
        }
        if (viewToLoad === 'drive') {
          qs.set('fileType', opts?.fileType ?? driveFilter);
          if ((opts?.q ?? driveQuery).trim()) qs.set('q', (opts?.q ?? driveQuery).trim());
        }
        if (viewToLoad === 'orders' && tiktokOrderStatus !== 'ALL') {
          qs.set('orderStatus', tiktokOrderStatus);
        }
        if (opts?.pageToken) qs.set('pageToken', opts.pageToken);

        const res = await fetch(
          `/api/workspace/platforms/${encodeURIComponent(connection.id)}/live?${qs.toString()}`
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setApiError(data.error || 'Không thể tải dữ liệu trực tiếp.');
          return;
        }
        applyLivePayload(data, Boolean(opts?.append));
      } catch {
        setApiError('Lỗi mạng khi kết nối API trực tiếp.');
      } finally {
        setLoading(false);
        setBusyKey(null);
      }
    },
    [connection.id, applyLivePayload, gmailFolder, gmailQuery, driveFilter, driveQuery, tiktokOrderStatus]
  );

  // Initial / tab-switch fetch
  useEffect(() => {
    if (subView === 'compose-post') return;
    let active = true;
    (async () => {
      try {
        const qs = new URLSearchParams({ view: subView });
        if (subView === 'emails') qs.set('folder', gmailFolder);
        if (subView === 'drive') qs.set('fileType', driveFilter);
        if (subView === 'orders' && tiktokOrderStatus !== 'ALL') {
          qs.set('orderStatus', tiktokOrderStatus);
        }
        const res = await fetch(
          `/api/workspace/platforms/${encodeURIComponent(connection.id)}/live?${qs.toString()}`
        );
        if (!active) return;
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok) {
          setApiError(data.error || 'Không thể tải dữ liệu trực tiếp.');
          return;
        }
        applyLivePayload(data, false);
      } catch {
        if (active) setApiError('Lỗi mạng khi kết nối API trực tiếp.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [connection.id, subView, gmailFolder, driveFilter, tiktokOrderStatus, applyLivePayload]);

  // Fetch full Gmail message (HTML body + PDF/Image/Video attachments) whenever selectedEmailId changes
  useEffect(() => {
    if (subView !== 'emails' || !selectedEmailId) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch(
          `/api/workspace/platforms/${encodeURIComponent(connection.id)}/live?view=email_detail&messageId=${encodeURIComponent(selectedEmailId)}`
        );
        if (!active) return;
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (data.emailDetail) {
          const detail = data.emailDetail as LiveEmailDetail;
          setEmailDetail(detail);
          const firstPdf = detail.attachments.find((a) => a.kind === 'pdf');
          setPreviewPdfUrl(firstPdf ? firstPdf.url : null);
          const emailMatch = detail.from.match(/<([^>]+)>/);
          setEmailTo(emailMatch ? emailMatch[1] : detail.from);
          setEmailSubject(
            detail.subject.startsWith('Re:') ? detail.subject : `Re: ${detail.subject}`
          );
        }
      } finally {
        if (active) setLoadingDetail(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [connection.id, subView, selectedEmailId]);

  const callLivePost = async (payload: Record<string, unknown>) => {
    const res = await fetch(`/api/workspace/platforms/${encodeURIComponent(connection.id)}/live`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
  };

  const handleAiSuggest = async (
    incomingText: string,
    isComment: boolean,
    onFill: (t: string) => void
  ) => {
    setBusyKey('ai-suggest');
    setApiError('');
    try {
      const { ok, data } = await callLivePost({
        action: 'ai_suggest_reply',
        incomingText,
        isComment,
      });
      if (ok && data.suggestion) onFill(data.suggestion);
      else setApiError(data.error || 'Không thể tạo gợi ý AI lúc này.');
    } finally {
      setBusyKey(null);
    }
  };

  const selectedConv = conversations.find((c) => c.id === selectedConvId) || null;
  const selectedPost = posts.find((p) => p.id === selectedPostId) || null;
  const selectedDrive = driveFiles.find((f) => f.id === selectedDriveId) || null;
  const selectedOrder = tiktokOrders.find((o) => o.id === selectedOrderId) || null;

  const handleSendConvReply = async () => {
    if (!selectedConv || !replyText.trim()) return;
    setBusyKey('send-dm');
    setApiError('');
    setNotice('');
    try {
      const action =
        platformFamily === 'instagram'
          ? 'reply_ig_dm'
          : platformFamily === 'zalo'
            ? 'reply_zalo'
            : platformFamily === 'telegram'
              ? 'reply_telegram'
              : 'reply_messenger';
      const { ok, data } = await callLivePost({
        action,
        recipientId: selectedConv.customerId,
        message: replyText.trim(),
      });
      if (!ok) setApiError(data.error || 'Không thể gửi tin nhắn.');
      else {
        setNotice(`Đã gửi tin nhắn trực tiếp tới ${selectedConv.customerName}!`);
        setReplyText('');
        await fetchLive('inbox');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleReplyComment = async (commentId: string, privateDm = false) => {
    const text = (commentReplyMap[commentId] || '').trim();
    if (!text) return;
    setBusyKey(`cmt-${commentId}`);
    setApiError('');
    setNotice('');
    try {
      const { ok, data } = await callLivePost({
        action: privateDm ? 'comment_to_dm' : 'reply_comment',
        commentId,
        message: text,
      });
      if (!ok) setApiError(data.error || 'Không thể trả lời bình luận.');
      else {
        setNotice(
          privateDm ? 'Đã gửi tin nhắn riêng (Comment-to-DM)!' : 'Đã trả lời bình luận trực tiếp!'
        );
        setCommentReplyMap((prev) => ({ ...prev, [commentId]: '' }));
        await fetchLive('posts');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteFbObject = async (objectId: string, label: string) => {
    if (!window.confirm(`Xóa vĩnh viễn ${label} này trên Facebook?`)) return;
    setBusyKey(`del-${objectId}`);
    setApiError('');
    try {
      const { ok, data } = await callLivePost({ action: 'delete_object', objectId });
      if (!ok) setApiError(data.error || 'Meta từ chối xóa nội dung này.');
      else {
        setNotice(`Đã xóa ${label} thành công.`);
        await fetchLive('posts');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickPublish = async () => {
    if (postMessage.trim().length < 5) return;
    setBusyKey('publish-post');
    setApiError('');
    setNotice('');
    try {
      const res = await fetch('/api/workspace/social/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'publish',
          connectionId: connection.id,
          topic: postTopic.trim(),
          message: postMessage.trim(),
          imageUrl: platformFamily === 'instagram' ? postImageUrl.trim() : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setApiError(data.error || 'Không thể đăng bài.');
      else {
        setNotice(`Đã đăng bài thành công! Mã: ${data.postId}`);
        setPostTopic('');
        setPostMessage('');
        setPostImageUrl('');
        setSubView('posts');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickDraftPost = async () => {
    if (postTopic.trim().length < 4) {
      setApiError('Nhập chủ đề bài viết tối thiểu 4 ký tự.');
      return;
    }
    setBusyKey('draft-post');
    setApiError('');
    try {
      const res = await fetch('/api/workspace/social/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'draft',
          connectionId: connection.id,
          topic: postTopic.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setApiError(data.error || 'Không thể soạn bài.');
      else setPostMessage(data.draft || '');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSendEmail = async () => {
    if (!emailTo.trim() || !emailSubject.trim() || !emailBody.trim()) {
      setApiError('Nhập đủ người nhận, tiêu đề và nội dung email.');
      return;
    }
    setBusyKey('send-email');
    setApiError('');
    setNotice('');
    try {
      const { ok, data } = await callLivePost({
        action: 'send_email',
        to: emailTo.trim(),
        subject: emailSubject.trim(),
        message: emailBody.trim(),
        threadId: emailDetail?.threadId,
      });
      if (!ok) setApiError(data.error || 'Google từ chối gửi email.');
      else {
        setNotice(`Đã gửi email thành công tới ${emailTo}!`);
        setEmailBody('');
        setShowComposeBox(false);
        await fetchLive('emails');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleGmailModify = async (
    messageId: string,
    op: 'trash' | 'untrash' | 'spam' | 'unspam' | 'star' | 'unstar' | 'mark_read' | 'mark_unread',
    successLabel: string
  ) => {
    setBusyKey(`gmail-${op}`);
    setApiError('');
    setNotice('');
    try {
      const { ok, data } = await callLivePost({ action: 'gmail_modify', messageId, op });
      if (!ok) setApiError(data.error || 'Không thể cập nhật trạng thái thư.');
      else {
        setNotice(successLabel);
        await fetchLive('emails');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleAppendSheetRow = async () => {
    const targetId = activeSheetId || manualSheetId.trim();
    const values = newRowText
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (!targetId || values.length === 0) {
      setApiError('Chọn bảng tính và nhập dữ liệu các cột cách nhau bằng dấu phẩy (,).');
      return;
    }
    setBusyKey('append-row');
    setApiError('');
    setNotice('');
    try {
      const { ok, data } = await callLivePost({
        action: 'append_sheet_row',
        spreadsheetId: targetId,
        sheetTitle,
        values,
      });
      if (!ok) setApiError(data.error || 'Không thể thêm dòng vào Google Sheets.');
      else {
        setNotice('Đã ghi thêm 1 dòng mới vào Google Sheets!');
        setNewRowText('');
        await fetchLive('sheets', { spreadsheetId: targetId, sheetTitle });
      }
    } finally {
      setBusyKey(null);
    }
  };

  const renderMediaItem = (att: MediaAttachment, compact = false) => {
    if (att.kind === 'image') {
      return (
        <button
          key={att.id}
          type="button"
          onClick={() => setLightboxUrl(att.url)}
          className="block rounded-lg overflow-hidden border border-[#CBD5E1] bg-white cursor-pointer group"
          title="Bấm để phóng to ảnh"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={att.thumbnailUrl || att.url}
            alt={att.name || 'Hình ảnh'}
            className={`${compact ? 'max-h-44 max-w-[240px]' : 'max-h-72 w-full'} object-cover group-hover:opacity-95`}
          />
        </button>
      );
    }
    if (att.kind === 'video') {
      return (
        <div
          key={att.id}
          className="rounded-lg overflow-hidden border border-[#CBD5E1] bg-[#0F172A]"
        >
          <video
            controls
            preload="metadata"
            poster={att.thumbnailUrl}
            src={att.url}
            className={`${compact ? 'max-h-52 max-w-[280px]' : 'max-h-80 w-full'} object-contain`}
          />
        </div>
      );
    }
    if (att.kind === 'audio') {
      return (
        <div key={att.id} className="rounded-lg border border-[#CBD5E1] bg-white p-2">
          <p className="text-[11px] font-semibold text-[#0F172A] mb-1 truncate">
            {att.name || 'Tệp âm thanh'}
          </p>
          <audio controls src={att.url} className="h-8 w-full max-w-[260px]" />
        </div>
      );
    }
    return (
      <div
        key={att.id}
        className="flex items-center justify-between gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A]"
      >
        <div className="flex items-center gap-2 min-w-0">
          {att.kind === 'pdf' ? (
            <FileText className="h-4 w-4 text-[#DC2626] shrink-0" />
          ) : (
            <File className="h-4 w-4 text-[#0284C7] shrink-0" />
          )}
          <div className="min-w-0">
            <p className="font-semibold truncate">{att.name || 'Tệp đính kèm'}</p>
            {att.size ? (
              <p className="text-[10px] text-[#64748B]">{formatBytes(att.size)}</p>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {att.kind === 'pdf' && (
            <button
              type="button"
              onClick={() => setPreviewPdfUrl(previewPdfUrl === att.url ? null : att.url)}
              className="inline-flex items-center gap-1 rounded-md border border-[#BAE6FD] bg-[#EFF6FF] text-[#0369A1] text-[11px] font-semibold px-2 py-1 cursor-pointer"
            >
              <Eye className="h-3 w-3" />
              {previewPdfUrl === att.url ? 'Ẩn PDF' : 'Xem PDF'}
            </button>
          )}
          <a
            href={att.downloadUrl || att.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#EFF6FF] text-[#334155] text-[11px] font-semibold px-2 py-1"
          >
            <Download className="h-3 w-3" />
            Tải
          </a>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Sub-view Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-1 gap-1">
          {(platformFamily === 'facebook' || platformFamily === 'instagram') && (
            <>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setSubView('inbox');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  subView === 'inbox' ? 'bg-[#0284C7] text-white' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {platformFamily === 'instagram' ? 'Hộp thư DM' : 'Hộp thư Messenger'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setSubView('posts');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  subView === 'posts' ? 'bg-[#0284C7] text-white' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Bài viết, Ảnh/Video &amp; Bình luận
              </button>
              <button
                type="button"
                onClick={() => setSubView('compose-post')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  subView === 'compose-post'
                    ? 'bg-[#0284C7] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                Đăng bài mới
              </button>
            </>
          )}

          {isGoogleFamily && (
            <>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setSubView('emails');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  subView === 'emails'
                    ? 'bg-[#0284C7] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Mail className="h-3.5 w-3.5" />
                Gmail (Đầy đủ thư mục &amp; PDF)
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setSubView('sheets');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  subView === 'sheets'
                    ? 'bg-[#0284C7] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Google Sheets
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setSubView('drive');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  subView === 'drive'
                    ? 'bg-[#0284C7] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <HardDrive className="h-3.5 w-3.5" />
                Google Drive (PDF / Ảnh / Video)
              </button>
            </>
          )}

          {platformFamily === 'zalo' && (
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setSubView('inbox');
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold bg-[#0284C7] text-white"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Hộp thư Zalo OA
            </button>
          )}

          {platformFamily === 'telegram' && (
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setSubView('inbox');
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold bg-[#0284C7] text-white"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Hộp thư Telegram &amp; Lệnh Workflow
            </button>
          )}

          {platformFamily === 'tiktok-shop' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setSubView('orders');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  subView === 'orders'
                    ? 'bg-[#0284C7] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                Đơn hàng TikTok Shop
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setSubView('products');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  subView === 'products'
                    ? 'bg-[#0284C7] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Package className="h-3.5 w-3.5" />
                Sản phẩm &amp; Tồn kho
              </button>
            </>
          )}
        </div>

        {subView !== 'compose-post' && (
          <button
            type="button"
            disabled={loading}
            onClick={() =>
              fetchLive(subView, {
                spreadsheetId: activeSheetId || undefined,
                sheetTitle,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#334155] px-3 py-1.5 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Đồng bộ dữ liệu mới
          </button>
        )}
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-[#0369A1]">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </span>
          {needsReconnect && reconnectUrl && (
            <a
              href={reconnectUrl}
              className="inline-flex items-center gap-1 rounded-md bg-[#0284C7] text-white font-semibold px-3 py-1 shrink-0"
            >
              <ExternalLink className="h-3 w-3" />
              Cấp quyền lại
            </a>
          )}
        </div>
      )}

      {apiError && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-[#B91C1C]">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {apiError}
          </span>
          {reconnectUrl && (
            <a
              href={reconnectUrl}
              className="inline-flex items-center gap-1 rounded-md bg-[#0284C7] text-white font-semibold px-3 py-1.5 shrink-0"
            >
              <ExternalLink className="h-3 w-3" />
              Cấp quyền lại
            </a>
          )}
        </div>
      )}

      {/* ==================== VIEW 1: MESSENGER / INSTAGRAM DM 2-PANE (WITH MEDIA) ==================== */}
      {subView === 'inbox' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white grid grid-cols-1 lg:grid-cols-12 min-h-[520px] overflow-hidden">
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] divide-y divide-[#E2E8F0] max-h-[580px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-[#64748B]">Đang tải hộp thư thực tế...</div>
            ) : conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">
                Chưa có hội thoại nào trên kênh này.
              </div>
            ) : (
              conversations.map((c) => {
                const active = c.id === selectedConvId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedConvId(c.id)}
                    className={`w-full text-left p-3.5 space-y-1 cursor-pointer transition-colors ${
                      active ? 'bg-[#EFF6FF]' : 'bg-white hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F172A] truncate">
                        {c.customerName}
                      </span>
                      {c.updatedAt && (
                        <span className="text-[10px] font-mono text-[#64748B] shrink-0">
                          {new Date(c.updatedAt).toLocaleTimeString('vi-VN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#475569] line-clamp-2">{c.snippet}</p>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-8 flex flex-col max-h-[580px]">
            {selectedConv ? (
              <>
                <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-[#0F172A]">{selectedConv.customerName}</p>
                    <p className="text-[10px] font-mono text-[#64748B]">
                      ID: {selectedConv.customerId || selectedConv.id}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyKey === 'ai-suggest'}
                    onClick={() => {
                      const lastCustomerMsg =
                        [...selectedConv.messages].reverse().find((m) => !m.isPage && m.text)
                          ?.text || selectedConv.snippet;
                      void handleAiSuggest(lastCustomerMsg, false, setReplyText);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#0284C7] bg-[#EFF6FF] hover:bg-[#E0F2FE] text-[#0369A1] text-xs font-semibold px-3 py-1.5 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {busyKey === 'ai-suggest' ? 'AI đang soạn...' : 'AI gợi ý theo SOP'}
                  </button>
                </div>

                <div className="flex-1 p-4 space-y-3 overflow-y-auto bg-white">
                  {selectedConv.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col ${m.isPage ? 'items-end' : 'items-start'}`}
                    >
                      {m.text && (
                        <div
                          className={`max-w-[82%] rounded-xl px-3.5 py-2 text-xs whitespace-pre-wrap ${
                            m.isPage
                              ? 'bg-[#0284C7] text-white'
                              : 'bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0]'
                          }`}
                        >
                          {m.text}
                        </div>
                      )}
                      {m.attachments && m.attachments.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-2 max-w-[85%]">
                          {m.attachments.map((att) => renderMediaItem(att, true))}
                        </div>
                      )}
                      <span className="text-[10px] text-[#94A3B8] mt-0.5 px-1">
                        {m.fromName} ·{' '}
                        {m.createdAt ? new Date(m.createdAt).toLocaleString('vi-VN') : ''}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="p-3 border-t border-[#E2E8F0] bg-[#F8FAFC] flex gap-2">
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Nhập tin nhắn trả lời trực tiếp cho khách hàng..."
                    className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                  />
                  <button
                    type="button"
                    disabled={busyKey === 'send-dm' || !replyText.trim()}
                    onClick={handleSendConvReply}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold px-4 self-end py-2.5 cursor-pointer shrink-0"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Gửi
                  </button>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-[#64748B] p-8">
                Chọn 1 hội thoại ở cột bên trái để đọc tin nhắn, ảnh/video và trả lời trực tiếp.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== VIEW 2: FACEBOOK / INSTAGRAM POSTS (WITH IMAGES & VIDEOS) ==================== */}
      {subView === 'posts' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white grid grid-cols-1 lg:grid-cols-12 min-h-[540px] overflow-hidden">
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] divide-y divide-[#E2E8F0] max-h-[620px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-[#64748B]">Đang tải danh sách bài viết...</div>
            ) : posts.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">
                Chưa có bài viết nào được lấy về từ nền tảng.
              </div>
            ) : (
              posts.map((p) => {
                const active = p.id === selectedPostId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPostId(p.id)}
                    className={`w-full text-left p-3 flex items-start gap-3 cursor-pointer ${
                      active ? 'bg-[#EFF6FF]' : 'bg-white hover:bg-[#F8FAFC]'
                    }`}
                  >
                    {p.picture ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={p.picture}
                        alt=""
                        className="h-14 w-14 rounded-lg object-cover border border-[#E2E8F0] shrink-0 bg-[#F1F5F9]"
                      />
                    ) : (
                      <div className="h-14 w-14 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-center shrink-0 text-[#94A3B8]">
                        <FileText className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold text-[#0F172A] line-clamp-2">
                        {p.message}
                      </p>
                      <div className="flex items-center justify-between text-[10px] text-[#64748B]">
                        <span>
                          {p.comments.length} bình luận
                          {p.media && p.media.length > 0 ? ` · ${p.media.length} media` : ''}
                        </span>
                        <span className="font-mono">
                          {p.createdAt ? new Date(p.createdAt).toLocaleDateString('vi-VN') : ''}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-7 p-4 space-y-4 max-h-[620px] overflow-y-auto">
            {selectedPost ? (
              <>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-[#64748B]">
                      {selectedPost.createdAt
                        ? new Date(selectedPost.createdAt).toLocaleString('vi-VN')
                        : selectedPost.id}
                    </span>
                    <div className="flex items-center gap-2">
                      {selectedPost.permalink && (
                        <a
                          href={selectedPost.permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284C7] hover:underline"
                        >
                          Mở bài gốc
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {platformFamily === 'facebook' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteFbObject(selectedPost.id, 'bài viết')}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#DC2626] hover:underline cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          Xóa bài
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-[#0F172A] whitespace-pre-wrap leading-relaxed">
                    {selectedPost.message}
                  </p>

                  {/* Full Media Gallery (Images / Videos / Carousel) */}
                  {selectedPost.media && selectedPost.media.length > 0 ? (
                    <div
                      className={`grid gap-2 ${
                        selectedPost.media.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                      }`}
                    >
                      {selectedPost.media.map((att) => renderMediaItem(att, false))}
                    </div>
                  ) : selectedPost.picture ? (
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(selectedPost.picture)}
                      className="block w-full rounded-lg overflow-hidden border border-[#CBD5E1] cursor-pointer"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={selectedPost.picture}
                        alt="Ảnh bài viết"
                        className="max-h-80 w-full object-cover"
                      />
                    </button>
                  ) : null}
                </div>

                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold text-[#0F172A]">
                    Bình luận trên bài viết ({selectedPost.comments.length})
                  </h4>
                  {selectedPost.comments.length === 0 ? (
                    <p className="text-xs text-[#64748B]">Bài viết này chưa có bình luận nào.</p>
                  ) : (
                    selectedPost.comments.map((cmt) => (
                      <div
                        key={cmt.id}
                        className="rounded-lg border border-[#E2E8F0] bg-white p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0F172A]">{cmt.fromName}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-mono text-[#64748B]">
                              {cmt.createdAt ? new Date(cmt.createdAt).toLocaleString('vi-VN') : ''}
                            </span>
                            {platformFamily === 'facebook' && (
                              <button
                                type="button"
                                onClick={() => handleDeleteFbObject(cmt.id, 'bình luận')}
                                className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                                title="Xóa bình luận"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        {cmt.message && <p className="text-xs text-[#334155]">{cmt.message}</p>}
                        {cmt.imageUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(cmt.imageUrl || null)}
                            className="block rounded-lg overflow-hidden border border-[#E2E8F0] cursor-pointer"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={cmt.imageUrl}
                              alt="Ảnh bình luận"
                              className="max-h-40 object-cover"
                            />
                          </button>
                        )}

                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <input
                            type="text"
                            value={commentReplyMap[cmt.id] || ''}
                            onChange={(e) =>
                              setCommentReplyMap((prev) => ({ ...prev, [cmt.id]: e.target.value }))
                            }
                            placeholder="Nhập câu trả lời bình luận..."
                            className="flex-1 min-w-[180px] rounded-md border border-[#CBD5E1] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0284C7]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void handleAiSuggest(cmt.message, true, (s) =>
                                setCommentReplyMap((prev) => ({ ...prev, [cmt.id]: s }))
                              )
                            }
                            className="rounded-md border border-[#BAE6FD] bg-[#EFF6FF] text-[#0369A1] text-[11px] font-semibold px-2.5 py-1.5 cursor-pointer"
                            title="AI gợi ý câu trả lời"
                          >
                            <Sparkles className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `cmt-${cmt.id}`}
                            onClick={() => handleReplyComment(cmt.id, false)}
                            className="rounded-md bg-[#0284C7] hover:bg-[#0369A1] text-white text-[11px] font-semibold px-3 py-1.5 cursor-pointer"
                          >
                            Trả lời
                          </button>
                          {platformFamily === 'instagram' && (
                            <button
                              type="button"
                              disabled={busyKey === `cmt-${cmt.id}`}
                              onClick={() => handleReplyComment(cmt.id, true)}
                              className="rounded-md border border-[#0284C7] bg-white text-[#0284C7] text-[11px] font-semibold px-2.5 py-1.5 cursor-pointer"
                            >
                              Nhắn DM
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                Chọn 1 bài viết ở cột trái để xem ảnh/video và trả lời bình luận trực tiếp.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== VIEW 3: COMPOSE NEW POST ==================== */}
      {subView === 'compose-post' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-3.5 max-w-2xl">
          <h3 className="text-sm font-bold text-[#0F172A]">
            Soạn &amp; Đăng bài trực tiếp lên {connection.accountLabel}
          </h3>
          <input
            type="text"
            value={postTopic}
            onChange={(e) => setPostTopic(e.target.value)}
            placeholder="Chủ đề bài viết (để AI soạn theo SOP)..."
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:outline-none focus:border-[#0284C7]"
          />
          {platformFamily === 'instagram' && (
            <input
              type="url"
              value={postImageUrl}
              onChange={(e) => setPostImageUrl(e.target.value)}
              placeholder="URL ảnh công khai (https://...jpg/png) — bắt buộc cho Instagram"
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:outline-none focus:border-[#0284C7]"
            />
          )}
          <button
            type="button"
            disabled={busyKey === 'draft-post'}
            onClick={handleQuickDraftPost}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#0284C7] bg-[#EFF6FF] hover:bg-[#E0F2FE] text-[#0369A1] text-xs font-semibold px-3.5 py-2 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {busyKey === 'draft-post' ? 'AI đang soạn...' : 'AI soạn bài theo SOP kênh này'}
          </button>
          <textarea
            rows={7}
            value={postMessage}
            onChange={(e) => setPostMessage(e.target.value)}
            placeholder="Nội dung bài đăng..."
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs leading-relaxed focus:outline-none focus:border-[#0284C7]"
          />
          <button
            type="button"
            disabled={
              busyKey === 'publish-post' ||
              postMessage.trim().length < 5 ||
              (platformFamily === 'instagram' && !postImageUrl.trim())
            }
            onClick={handleQuickPublish}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            {busyKey === 'publish-post' ? 'Đang đăng...' : 'Đăng bài ngay'}
          </button>
        </div>
      )}

      {/* ==================== VIEW 4: FULL GMAIL CLIENT (ALL FOLDERS + HTML + PDF + MEDIA) ==================== */}
      {subView === 'emails' && (
        <div className="space-y-3">
          {/* Folder Pills + Search + Compose Button */}
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {GMAIL_FOLDERS.map((f) => {
                  const Icon = f.icon;
                  const active = gmailFolder === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setLoading(true);
                        setEmailDetail(null);
                        setSelectedEmailId('');
                        setGmailFolder(f.id);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer border ${
                        active
                          ? 'bg-[#0284C7] text-white border-[#0284C7]'
                          : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] hover:bg-[#EFF6FF] hover:text-[#0369A1]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {f.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  setEmailTo('');
                  setEmailSubject('');
                  setEmailBody('');
                  setShowComposeBox(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3 py-1.5 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Soạn thư mới
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchLive('emails', { folder: gmailFolder, q: gmailQuery });
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={gmailQuery}
                  onChange={(e) => setGmailQuery(e.target.value)}
                  placeholder="Tìm email theo người gửi, tiêu đề, has:attachment, filename:pdf..."
                  className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] pl-8 pr-3 py-1.5 text-xs focus:bg-white focus:outline-none focus:border-[#0284C7]"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#334155] px-3.5 py-1.5 cursor-pointer"
              >
                Tìm
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-[#CBD5E1] bg-white grid grid-cols-1 lg:grid-cols-12 min-h-[580px] overflow-hidden">
            {/* Left: Paginated Email List */}
            <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] flex flex-col max-h-[680px]">
              <div className="px-3.5 py-2 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between text-[11px] text-[#64748B]">
                <span>
                  Đang hiển thị <strong className="text-[#0F172A]">{emails.length}</strong> thư
                  {gmailEstimate > emails.length ? ` (ước tính ~${gmailEstimate})` : ''}
                </span>
                <span className="font-mono uppercase">{gmailFolder}</span>
              </div>

              <div className="flex-1 divide-y divide-[#E2E8F0] overflow-y-auto">
                {loading ? (
                  <div className="p-6 text-center text-xs text-[#64748B]">
                    Đang tải hộp thư Gmail...
                  </div>
                ) : emails.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#64748B]">
                    Không có email nào trong mục này.
                  </div>
                ) : (
                  emails.map((em) => {
                    const active = em.id === selectedEmailId;
                    return (
                      <button
                        key={em.id}
                        type="button"
                        onClick={() => {
                          setLoadingDetail(true);
                          setSelectedEmailId(em.id);
                        }}
                        className={`w-full text-left p-3 space-y-1 cursor-pointer ${
                          active ? 'bg-[#EFF6FF]' : 'bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs truncate ${
                              em.isUnread
                                ? 'font-extrabold text-[#0F172A]'
                                : 'font-semibold text-[#334155]'
                            }`}
                          >
                            {em.subject}
                          </span>
                          {em.isStarred && (
                            <Star className="h-3.5 w-3.5 text-[#D97706] fill-[#F59E0B] shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] font-medium text-[#0369A1] truncate">{em.from}</p>
                        <p className="text-[11px] text-[#64748B] line-clamp-2">{em.snippet}</p>
                      </button>
                    );
                  })
                )}
              </div>

              {gmailNextPage && (
                <div className="p-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC]">
                  <button
                    type="button"
                    disabled={busyKey === 'load-more'}
                    onClick={() =>
                      void fetchLive('emails', {
                        folder: gmailFolder,
                        q: gmailQuery,
                        pageToken: gmailNextPage,
                        append: true,
                      })
                    }
                    className="w-full rounded-lg border border-[#0284C7] bg-white hover:bg-[#EFF6FF] text-[#0369A1] text-xs font-semibold py-1.5 cursor-pointer"
                  >
                    {busyKey === 'load-more' ? 'Đang tải thêm...' : 'Tải thêm email (Trang tiếp theo)'}
                  </button>
                </div>
              )}
            </div>

            {/* Right: Full HTML Email + PDF/Image/Video Attachments + Actions + Reply */}
            <div className="lg:col-span-8 flex flex-col max-h-[680px] overflow-y-auto p-4 space-y-4">
              {loadingDetail ? (
                <div className="p-10 text-center text-xs text-[#64748B]">
                  Đang tải toàn bộ nội dung HTML &amp; tệp đính kèm...
                </div>
              ) : emailDetail ? (
                <>
                  {/* Email Header + Action Toolbar */}
                  <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#0F172A]">{emailDetail.subject}</h3>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleGmailModify(
                              emailDetail.id,
                              emailDetail.labelIds?.includes('STARRED') ? 'unstar' : 'star',
                              'Đã cập nhật trạng thái gắn sao.'
                            )
                          }
                          className="rounded-md border border-[#CBD5E1] bg-white hover:bg-[#EFF6FF] px-2 py-1 text-[11px] font-semibold text-[#334155] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Star className="h-3 w-3" />
                          {emailDetail.labelIds?.includes('STARRED') ? 'Bỏ sao' : 'Gắn sao'}
                        </button>
                        {gmailFolder === 'SPAM' ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleGmailModify(
                                emailDetail.id,
                                'unspam',
                                'Đã chuyển thư ra khỏi Spam về Hộp thư đến.'
                              )
                            }
                            className="rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#0369A1] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Không phải Spam
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              handleGmailModify(
                                emailDetail.id,
                                'spam',
                                'Đã chuyển email vào mục Thư rác (Spam).'
                              )
                            }
                            className="rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#B45309] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ShieldAlert className="h-3 w-3" />
                            Spam
                          </button>
                        )}
                        {gmailFolder === 'TRASH' ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleGmailModify(
                                emailDetail.id,
                                'untrash',
                                'Đã khôi phục email từ Thùng rác.'
                              )
                            }
                            className="rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#0369A1] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Khôi phục
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              handleGmailModify(
                                emailDetail.id,
                                'trash',
                                'Đã chuyển email vào Thùng rác.'
                              )
                            }
                            className="rounded-md border border-[#FECACA] bg-white px-2 py-1 text-[11px] font-semibold text-[#DC2626] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            Thùng rác
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowComposeBox((v) => !v)}
                          className="rounded-md bg-[#0284C7] text-white px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                        >
                          {showComposeBox ? 'Ẩn khung trả lời' : 'Trả lời thư'}
                        </button>
                      </div>
                    </div>
                    <div className="text-[11px] text-[#475569] space-y-0.5">
                      <p>
                        <strong>Từ:</strong> {emailDetail.from}
                      </p>
                      {emailDetail.to && (
                        <p>
                          <strong>Đến:</strong> {emailDetail.to}
                        </p>
                      )}
                      {emailDetail.date && (
                        <p className="font-mono text-[10px] text-[#64748B]">{emailDetail.date}</p>
                      )}
                    </div>
                  </div>

                  {/* Full Email Body (HTML iframe or Plain Text) */}
                  <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
                    {emailDetail.htmlBody ? (
                      <iframe
                        title="Nội dung email"
                        srcDoc={buildEmailSrcDoc(emailDetail.htmlBody)}
                        sandbox="allow-popups allow-popups-to-escape-sandbox"
                        className="w-full min-h-[300px] border-0 bg-white"
                      />
                    ) : (
                      <pre className="p-4 text-xs text-[#0F172A] whitespace-pre-wrap font-sans leading-relaxed">
                        {emailDetail.textBody || emailDetail.snippet}
                      </pre>
                    )}
                  </div>

                  {/* Attachments Section (PDF Inline Viewer, Images, Videos, Files) */}
                  {emailDetail.attachments.length > 0 && (
                    <div className="rounded-lg border border-[#BAE6FD] bg-[#F8FAFC] p-3.5 space-y-3">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                        <Paperclip className="h-3.5 w-3.5 text-[#0284C7]" />
                        Tệp đính kèm ({emailDetail.attachments.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {emailDetail.attachments.map((att) => renderMediaItem(att, true))}
                      </div>
                      {previewPdfUrl && (
                        <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden">
                          <div className="px-3 py-1.5 bg-[#EFF6FF] border-b border-[#BAE6FD] flex items-center justify-between text-[11px] font-semibold text-[#0369A1]">
                            <span>Xem trực tiếp tệp PDF</span>
                            <button
                              type="button"
                              onClick={() => setPreviewPdfUrl(null)}
                              className="cursor-pointer hover:underline"
                            >
                              Đóng xem trước
                            </button>
                          </div>
                          <iframe
                            title="Xem trước PDF đính kèm"
                            src={previewPdfUrl}
                            className="w-full h-[420px] border-0"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="p-10 text-center text-xs text-[#64748B]">
                  Chọn 1 email ở cột bên trái để đọc đầy đủ nội dung HTML, hình ảnh và tệp PDF đính kèm.
                </div>
              )}

              {/* Reply / Compose Box */}
              {(showComposeBox || !emailDetail) && (
                <div className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[#0F172A]">Trả lời / Gửi email trực tiếp</h4>
                    {emailDetail && (
                      <button
                        type="button"
                        disabled={busyKey === 'ai-suggest'}
                        onClick={() =>
                          void handleAiSuggest(
                            `${emailDetail.subject}\n${emailDetail.textBody || emailDetail.snippet}`,
                            false,
                            setEmailBody
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[#0284C7] bg-[#EFF6FF] text-[#0369A1] text-[11px] font-semibold px-2.5 py-1 cursor-pointer"
                      >
                        <Sparkles className="h-3 w-3" />
                        AI soạn thư theo SOP
                      </button>
                    )}
                  </div>
                  <input
                    type="email"
                    value={emailTo}
                    onChange={(e) => setEmailTo(e.target.value)}
                    placeholder="Người nhận (email@domain.com)"
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    placeholder="Tiêu đề email"
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
                  />
                  <textarea
                    rows={5}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    placeholder="Nội dung email..."
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busyKey === 'send-email'}
                    onClick={handleSendEmail}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {busyKey === 'send-email' ? 'Đang gửi...' : 'Gửi Email ngay'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== VIEW 5: GOOGLE SHEETS LIVE VIEWER ==================== */}
      {subView === 'sheets' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            {spreadsheets.length > 0 ? (
              <select
                value={activeSheetId}
                onChange={(e) => {
                  setActiveSheetId(e.target.value);
                  void fetchLive('sheets', { spreadsheetId: e.target.value });
                }}
                className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A]"
              >
                {spreadsheets.map((sh) => (
                  <option key={sh.id} value={sh.id}>
                    {sh.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={manualSheetId}
                onChange={(e) => setManualSheetId(e.target.value)}
                placeholder="Dán Spreadsheet ID từ URL Google Sheets..."
                className="flex-1 rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
              />
            )}

            {sheetTabs.length > 1 && (
              <select
                value={sheetTitle}
                onChange={(e) => {
                  setSheetTitle(e.target.value);
                  void fetchLive('sheets', {
                    spreadsheetId: activeSheetId || manualSheetId.trim(),
                    sheetTitle: e.target.value,
                  });
                }}
                className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0369A1]"
              >
                {sheetTabs.map((tab) => (
                  <option key={tab} value={tab}>
                    Trang tính: {tab}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() =>
                void fetchLive('sheets', {
                  spreadsheetId: activeSheetId || manualSheetId.trim(),
                  sheetTitle,
                })
              }
              className="rounded-lg bg-[#0284C7] text-white text-xs font-semibold px-3.5 py-2 cursor-pointer shrink-0"
            >
              Tải bảng tính
            </button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] max-h-[460px]">
            {sheetRows.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">
                Chưa có dòng dữ liệu nào hiển thị. Chọn bảng tính hoặc bấm &quot;Cấp quyền lại&quot; nếu token cũ chưa có quyền Google Drive/Sheets.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] sticky top-0">
                  <tr>
                    {sheetRows[0].map((cell, idx) => (
                      <th key={idx} className="px-3 py-2 font-bold text-[#0F172A] whitespace-nowrap">
                        {cell}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {sheetRows.slice(1).map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-[#F8FAFC]">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 text-[#334155] whitespace-nowrap">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <input
              type="text"
              value={newRowText}
              onChange={(e) => setNewRowText(e.target.value)}
              placeholder="Thêm dòng mới (các cột cách nhau bằng dấu phẩy, VD: Nguyễn A, 0901234567, Combo B, 490000)"
              className="flex-1 rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={busyKey === 'append-row'}
              onClick={handleAppendSheetRow}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Ghi thêm dòng
            </button>
          </div>
        </div>
      )}

      {/* ==================== VIEW 6: GOOGLE DRIVE EXPLORER (PDF / IMAGE / VIDEO / DOCS) ==================== */}
      {subView === 'drive' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-3 space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {DRIVE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    setDriveFilter(f.id);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer border ${
                    driveFilter === f.id
                      ? 'bg-[#0284C7] text-white border-[#0284C7]'
                      : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] hover:bg-[#EFF6FF]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchLive('drive', { fileType: driveFilter, q: driveQuery });
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={driveQuery}
                  onChange={(e) => setDriveQuery(e.target.value)}
                  placeholder="Tìm kiếm tệp trên Google Drive..."
                  className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] pl-8 pr-3 py-1.5 text-xs focus:bg-white focus:outline-none focus:border-[#0284C7]"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#334155] px-3.5 py-1.5 cursor-pointer"
              >
                Tìm
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-[#CBD5E1] bg-white grid grid-cols-1 lg:grid-cols-12 min-h-[540px] overflow-hidden">
            <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] flex flex-col max-h-[620px]">
              <div className="flex-1 divide-y divide-[#E2E8F0] overflow-y-auto">
                {loading ? (
                  <div className="p-6 text-center text-xs text-[#64748B]">
                    Đang tải tệp từ Google Drive...
                  </div>
                ) : driveFiles.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#64748B]">
                    Chưa có tệp nào hiển thị.
                  </div>
                ) : (
                  driveFiles.map((f) => {
                    const active = f.id === selectedDriveId;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedDriveId(f.id)}
                        className={`w-full text-left p-3 flex items-center gap-3 cursor-pointer ${
                          active ? 'bg-[#EFF6FF]' : 'bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {f.thumbnailLink ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={f.thumbnailLink}
                            alt=""
                            className="h-10 w-10 rounded-md object-cover border border-[#E2E8F0] shrink-0 bg-[#F8FAFC]"
                          />
                        ) : (
                          <div className="h-10 w-10 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-center shrink-0 text-[#0284C7]">
                            {f.kind === 'image' ? (
                              <ImageIcon className="h-4 w-4" />
                            ) : f.kind === 'video' ? (
                              <Film className="h-4 w-4" />
                            ) : (
                              <FileText className="h-4 w-4" />
                            )}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-[#0F172A] truncate">{f.name}</p>
                          <p className="text-[10px] text-[#64748B]">
                            {formatBytes(f.size)}
                            {f.size ? ' · ' : ''}
                            {f.modifiedTime
                              ? new Date(f.modifiedTime).toLocaleDateString('vi-VN')
                              : ''}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {driveNextPage && (
                <div className="p-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC]">
                  <button
                    type="button"
                    disabled={busyKey === 'load-more'}
                    onClick={() =>
                      void fetchLive('drive', {
                        fileType: driveFilter,
                        q: driveQuery,
                        pageToken: driveNextPage,
                        append: true,
                      })
                    }
                    className="w-full rounded-lg border border-[#0284C7] bg-white hover:bg-[#EFF6FF] text-[#0369A1] text-xs font-semibold py-1.5 cursor-pointer"
                  >
                    {busyKey === 'load-more' ? 'Đang tải thêm...' : 'Tải thêm tệp Drive'}
                  </button>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 p-4 flex flex-col gap-3 max-h-[620px] overflow-y-auto">
              {selectedDrive ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0F172A] truncate">
                        {selectedDrive.name}
                      </p>
                      <p className="text-[10px] font-mono text-[#64748B]">
                        {selectedDrive.mimeType} {selectedDrive.size ? `· ${formatBytes(selectedDrive.size)}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={selectedDrive.webViewLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-[#0284C7] bg-[#EFF6FF] text-[#0369A1] text-[11px] font-semibold px-2.5 py-1.5"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Mở trên Drive
                      </a>
                      {!selectedDrive.mimeType.startsWith('application/vnd.google-apps.') && (
                        <a
                          href={`${selectedDrive.proxyUrl}&download=1`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white text-[#334155] text-[11px] font-semibold px-2.5 py-1.5"
                        >
                          <Download className="h-3 w-3" />
                          Tải xuống
                        </a>
                      )}
                    </div>
                  </div>

                  {selectedDrive.kind === 'image' ? (
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(selectedDrive.proxyUrl)}
                      className="rounded-lg overflow-hidden border border-[#CBD5E1] bg-[#F8FAFC] cursor-pointer"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={selectedDrive.proxyUrl}
                        alt={selectedDrive.name}
                        className="max-h-[480px] w-full object-contain"
                      />
                    </button>
                  ) : selectedDrive.kind === 'video' ? (
                    <video
                      controls
                      src={selectedDrive.proxyUrl}
                      className="w-full max-h-[480px] rounded-lg bg-[#0F172A]"
                    />
                  ) : selectedDrive.kind === 'pdf' ? (
                    <iframe
                      title={selectedDrive.name}
                      src={selectedDrive.proxyUrl}
                      className="w-full h-[500px] rounded-lg border border-[#CBD5E1]"
                    />
                  ) : (
                    <iframe
                      title={selectedDrive.name}
                      src={selectedDrive.previewUrl}
                      className="w-full h-[500px] rounded-lg border border-[#CBD5E1]"
                    />
                  )}
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-[#64748B]">
                  Chọn 1 tệp bên trái để xem trực tiếp PDF, Hình ảnh, Video, Docs hoặc Sheets.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== VIEW 6B: TIKTOK SHOP ORDERS ==================== */}
      {subView === 'orders' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#CBD5E1] bg-white p-3">
            {TIKTOK_ORDER_STATUSES.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setLoading(true);
                  setTiktokOrderStatus(st.id);
                }}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer border ${
                  tiktokOrderStatus === st.id
                    ? 'bg-[#0284C7] text-white border-[#0284C7]'
                    : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] hover:bg-[#EFF6FF]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-[#CBD5E1] bg-white grid grid-cols-1 lg:grid-cols-12 min-h-[480px] overflow-hidden">
            <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] divide-y divide-[#E2E8F0] max-h-[560px] overflow-y-auto">
              {loading ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  Đang tải đơn hàng từ TikTok Shop...
                </div>
              ) : tiktokOrders.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  Chưa có đơn hàng nào ở trạng thái này.
                </div>
              ) : (
                tiktokOrders.map((o) => {
                  const active = o.id === selectedOrderId;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setSelectedOrderId(o.id)}
                      className={`w-full text-left p-3.5 space-y-1 cursor-pointer ${
                        active ? 'bg-[#EFF6FF]' : 'bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold font-mono text-[#0F172A] truncate">
                          #{o.id}
                        </span>
                        <span className="rounded-full bg-[#EFF6FF] border border-[#BAE6FD] px-2 py-0.5 text-[10px] font-bold text-[#0369A1]">
                          {o.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#334155] truncate">{o.buyerName}</p>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-[#0284C7]">
                          {Number(o.totalAmount).toLocaleString('vi-VN')} {o.currency}
                        </span>
                        <span className="text-[#64748B]">
                          {o.items.length} SP ·{' '}
                          {o.createdAt ? new Date(o.createdAt).toLocaleDateString('vi-VN') : ''}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="lg:col-span-7 p-4 space-y-4 max-h-[560px] overflow-y-auto">
              {selectedOrder ? (
                <>
                  <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold font-mono text-[#0F172A]">
                        Đơn #{selectedOrder.id}
                      </span>
                      <span className="rounded-full bg-[#0284C7] text-white px-2.5 py-0.5 text-[10px] font-bold">
                        {selectedOrder.status}
                      </span>
                    </div>
                    <p className="text-[#334155]">
                      <strong>Khách hàng:</strong> {selectedOrder.buyerName}
                      {selectedOrder.buyerPhone ? ` · ${selectedOrder.buyerPhone}` : ''}
                    </p>
                    {selectedOrder.shippingAddress && (
                      <p className="text-[#475569]">
                        <strong>Địa chỉ:</strong> {selectedOrder.shippingAddress}
                      </p>
                    )}
                    {selectedOrder.trackingNumber && (
                      <p className="text-[#475569] font-mono text-[11px]">
                        <strong>Vận đơn:</strong> {selectedOrder.shippingProvider}{' '}
                        {selectedOrder.trackingNumber}
                      </p>
                    )}
                    <p className="text-[#0284C7] font-bold pt-1">
                      Tổng thanh toán: {Number(selectedOrder.totalAmount).toLocaleString('vi-VN')}{' '}
                      {selectedOrder.currency}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-[#0F172A]">
                      Sản phẩm trong đơn ({selectedOrder.items.length})
                    </h4>
                    {selectedOrder.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] bg-white p-2.5"
                      >
                        {item.imageUrl ? (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(item.imageUrl)}
                            className="shrink-0 cursor-pointer"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.imageUrl}
                              alt={item.productName}
                              className="h-14 w-14 rounded-md object-cover border border-[#E2E8F0]"
                            />
                          </button>
                        ) : (
                          <div className="h-14 w-14 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-center shrink-0 text-[#94A3B8]">
                            <Package className="h-5 w-5" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-[#0F172A] line-clamp-2">
                            {item.productName}
                          </p>
                          {item.skuName && (
                            <p className="text-[11px] text-[#64748B]">Phân loại: {item.skuName}</p>
                          )}
                          <p className="text-xs font-bold text-[#0284C7] mt-0.5">
                            {Number(item.price).toLocaleString('vi-VN')} {item.currency}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                  Chọn 1 đơn hàng ở cột trái để xem chi tiết sản phẩm, ảnh và vận đơn.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== VIEW 6C: TIKTOK SHOP PRODUCTS & INVENTORY ==================== */}
      {subView === 'products' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-4">
          {loading ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              Đang tải sản phẩm &amp; tồn kho từ TikTok Shop...
            </div>
          ) : tiktokProducts.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              Gian hàng chưa có sản phẩm nào đồng bộ.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {tiktokProducts.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 flex gap-3"
                >
                  {p.imageUrl ? (
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(p.imageUrl)}
                      className="shrink-0 cursor-pointer"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.imageUrl}
                        alt={p.title}
                        className="h-16 w-16 rounded-md object-cover border border-[#CBD5E1] bg-white"
                      />
                    </button>
                  ) : (
                    <div className="h-16 w-16 rounded-md border border-[#CBD5E1] bg-white flex items-center justify-center shrink-0 text-[#94A3B8]">
                      <Package className="h-6 w-6" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-bold text-[#0F172A] line-clamp-2">{p.title}</p>
                    <p className="text-xs font-bold text-[#0284C7]">
                      {Number(p.minPrice).toLocaleString('vi-VN')} {p.currency}
                    </p>
                    <div className="flex items-center justify-between text-[10px] text-[#64748B]">
                      <span>
                        Tồn: <strong className="text-[#0F172A]">{p.totalStock}</strong> ({p.skuCount} SKU)
                      </span>
                      <span className="font-mono uppercase">{p.status}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== VIEW 7: FALLBACK FOR SHOPEE / TIKTOK SHOP / ZALO / WEBSITE ==================== */}
      {subView === 'events' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0] overflow-hidden">
          {fallbackEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              Chưa có sự kiện hoặc đơn hàng nào đồng bộ trên tài sản này.
            </div>
          ) : (
            fallbackEvents.map((ev) => (
              <div key={ev.id} className="p-4 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-[#0369A1]">{ev.kind}</span>
                  <span className="font-mono text-[#64748B]">
                    {new Date(ev.createdAt).toLocaleString('vi-VN')}
                  </span>
                </div>
                {ev.incomingText && <p className="text-xs text-[#475569]">{ev.incomingText}</p>}
                <p className="text-xs text-[#0F172A] bg-[#EFF6FF] border border-[#BAE6FD] rounded px-3 py-1.5">
                  {ev.outputText}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* ==================== FULL-SCREEN IMAGE LIGHTBOX ==================== */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/85 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-end gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="rounded-full bg-white text-[#0F172A] p-1.5 cursor-pointer"
              title="Đóng"
            >
              <X className="h-4 w-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxUrl}
              alt="Xem ảnh đầy đủ"
              className="max-h-[82vh] max-w-full rounded-lg border border-[#334155] object-contain bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
