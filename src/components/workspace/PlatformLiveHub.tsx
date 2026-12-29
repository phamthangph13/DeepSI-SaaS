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
} from 'lucide-react';
import type { PlatformConnection, SocialAutomationEvent } from '@/lib/cmsStore';

interface LiveMessage {
  id: string;
  text: string;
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
}

interface LivePost {
  id: string;
  message: string;
  createdAt: string;
  permalink: string;
  picture: string;
  comments: LiveComment[];
}

interface LiveEmail {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
}

interface LiveSpreadsheet {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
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
  const defaultSubView =
    platformFamily === 'facebook'
      ? 'inbox'
      : platformFamily === 'instagram'
        ? 'posts'
        : platformFamily === 'google-mail'
          ? 'emails'
          : platformFamily === 'google-sheets'
            ? 'sheets'
            : 'events';

  const [subView, setSubView] = useState<string>(defaultSubView);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [apiError, setApiError] = useState('');
  const [needsReconnect, setNeedsReconnect] = useState(false);

  // Live data states
  const [conversations, setConversations] = useState<LiveConversation[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string>('');
  const [replyText, setReplyText] = useState('');

  const [posts, setPosts] = useState<LivePost[]>([]);
  const [selectedPostId, setSelectedPostId] = useState<string>('');
  const [commentReplyMap, setCommentReplyMap] = useState<Record<string, string>>({});

  // Quick Post composer inside Live Hub
  const [postTopic, setPostTopic] = useState('');
  const [postMessage, setPostMessage] = useState('');
  const [postImageUrl, setPostImageUrl] = useState('');

  // Gmail states
  const [emails, setEmails] = useState<LiveEmail[]>([]);
  const [selectedEmailId, setSelectedEmailId] = useState<string>('');
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');

  // Google Sheets states
  const [spreadsheets, setSpreadsheets] = useState<LiveSpreadsheet[]>([]);
  const [activeSheetId, setActiveSheetId] = useState('');
  const [manualSheetId, setManualSheetId] = useState('');
  const [sheetTitle, setSheetTitle] = useState('Sheet1');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [newRowText, setNewRowText] = useState('');

  // Fallback events
  const [fallbackEvents, setFallbackEvents] = useState<SocialAutomationEvent[]>([]);

  const applyLivePayload = useCallback((data: Record<string, unknown>) => {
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
      setEmails(nextEmails);
      setSelectedEmailId((prev) =>
        nextEmails.some((e) => e.id === prev) ? prev : nextEmails[0]?.id || ''
      );
    }
    if (Array.isArray(data.spreadsheets)) {
      setSpreadsheets(data.spreadsheets as LiveSpreadsheet[]);
      if (typeof data.activeSpreadsheetId === 'string') setActiveSheetId(data.activeSpreadsheetId);
      if (typeof data.sheetTitle === 'string') setSheetTitle(data.sheetTitle);
      setSheetRows(Array.isArray(data.rows) ? (data.rows as string[][]) : []);
    }
    if (Array.isArray(data.events)) {
      setFallbackEvents(data.events as SocialAutomationEvent[]);
    }
  }, []);

  const fetchLive = useCallback(
    async (viewToLoad: string, spreadsheetIdOverride?: string) => {
      if (viewToLoad === 'compose-post') {
        setLoading(false);
        return;
      }
      setLoading(true);
      setApiError('');
      setNeedsReconnect(false);
      try {
        const qs = new URLSearchParams({ view: viewToLoad });
        if (spreadsheetIdOverride) qs.set('spreadsheetId', spreadsheetIdOverride);
        const res = await fetch(
          `/api/workspace/platforms/${encodeURIComponent(connection.id)}/live?${qs.toString()}`
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setApiError(data.error || 'Không thể tải dữ liệu trực tiếp.');
          return;
        }
        applyLivePayload(data);
      } catch {
        setApiError('Lỗi mạng khi kết nối API trực tiếp.');
      } finally {
        setLoading(false);
      }
    },
    [connection.id, applyLivePayload]
  );

  useEffect(() => {
    if (subView === 'compose-post') return;
    let active = true;
    (async () => {
      try {
        const qs = new URLSearchParams({ view: subView });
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
        applyLivePayload(data);
      } catch {
        if (active) setApiError('Lỗi mạng khi kết nối API trực tiếp.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [connection.id, subView, applyLivePayload]);

  const callLivePost = async (payload: Record<string, unknown>) => {
    const res = await fetch(`/api/workspace/platforms/${encodeURIComponent(connection.id)}/live`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
  };

  const handleAiSuggest = async (incomingText: string, isComment: boolean, onFill: (t: string) => void) => {
    setBusyKey('ai-suggest');
    setApiError('');
    try {
      const { ok, data } = await callLivePost({
        action: 'ai_suggest_reply',
        incomingText,
        isComment,
      });
      if (ok && data.suggestion) {
        onFill(data.suggestion);
      } else {
        setApiError(data.error || 'Không thể tạo gợi ý AI lúc này.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const selectedConv = conversations.find((c) => c.id === selectedConvId) || null;
  const selectedPost = posts.find((p) => p.id === selectedPostId) || null;
  const selectedEmail = emails.find((e) => e.id === selectedEmailId) || null;

  const handleSendConvReply = async () => {
    if (!selectedConv || !replyText.trim()) return;
    setBusyKey('send-dm');
    setApiError('');
    setNotice('');
    try {
      const action = platformFamily === 'instagram' ? 'reply_ig_dm' : 'reply_messenger';
      const { ok, data } = await callLivePost({
        action,
        recipientId: selectedConv.customerId,
        message: replyText.trim(),
      });
      if (!ok) {
        setApiError(data.error || 'Không thể gửi tin nhắn.');
      } else {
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
      if (!ok) {
        setApiError(data.error || 'Không thể trả lời bình luận.');
      } else {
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
      });
      if (!ok) setApiError(data.error || 'Google từ chối gửi email.');
      else {
        setNotice(`Đã gửi email thành công tới ${emailTo}!`);
        setEmailBody('');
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
        await fetchLive('sheets', targetId);
      }
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-view Bar tailored to this exact Platform */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-1 gap-1">
          {(platformFamily === 'facebook' || platformFamily === 'instagram') && (
            <>
              <button
                type="button"
                onClick={() => setSubView('inbox')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  subView === 'inbox' ? 'bg-[#0284C7] text-white' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {platformFamily === 'instagram' ? 'Hộp thư DM' : 'Hộp thư Messenger'}
              </button>
              <button
                type="button"
                onClick={() => setSubView('posts')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  subView === 'posts' ? 'bg-[#0284C7] text-white' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Bài viết &amp; Bình luận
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

          {platformFamily === 'google-mail' && (
            <button
              type="button"
              onClick={() => setSubView('emails')}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold bg-[#0284C7] text-white"
            >
              <Mail className="h-3.5 w-3.5" />
              Hộp thư Gmail &amp; Soạn thư
            </button>
          )}

          {platformFamily === 'google-sheets' && (
            <button
              type="button"
              onClick={() => setSubView('sheets')}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold bg-[#0284C7] text-white"
            >
              <Table2 className="h-3.5 w-3.5" />
              Bảng tính Google Sheets trực tiếp
            </button>
          )}
        </div>

        {subView !== 'compose-post' && (
          <button
            type="button"
            disabled={loading}
            onClick={() => fetchLive(subView, activeSheetId || undefined)}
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
              className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-white text-[#B91C1C] font-semibold px-2.5 py-1 shrink-0"
            >
              Cấp quyền lại
            </a>
          )}
        </div>
      )}

      {/* VIEW 1: MESSENGER / INSTAGRAM 2-PANE LIVE INBOX */}
      {subView === 'inbox' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white grid grid-cols-1 lg:grid-cols-12 min-h-[480px] overflow-hidden">
          {/* Left: Conversation List */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] divide-y divide-[#E2E8F0] max-h-[520px] overflow-y-auto">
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

          {/* Right: Active Thread & Manual Reply + AI Suggest */}
          <div className="lg:col-span-8 flex flex-col max-h-[520px]">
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
                        [...selectedConv.messages].reverse().find((m) => !m.isPage)?.text ||
                        selectedConv.snippet;
                      void handleAiSuggest(lastCustomerMsg, false, setReplyText);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#0284C7] bg-[#EFF6FF] hover:bg-[#E0F2FE] text-[#0369A1] text-xs font-semibold px-3 py-1.5 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {busyKey === 'ai-suggest' ? 'AI đang soạn...' : 'AI gợi ý theo SOP'}
                  </button>
                </div>

                <div className="flex-1 p-4 space-y-2.5 overflow-y-auto bg-white">
                  {selectedConv.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col ${m.isPage ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-xl px-3.5 py-2 text-xs whitespace-pre-wrap ${
                          m.isPage
                            ? 'bg-[#0284C7] text-white'
                            : 'bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0]'
                        }`}
                      >
                        {m.text}
                      </div>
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
                Chọn 1 hội thoại ở cột bên trái để đọc tin nhắn và trả lời trực tiếp.
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: FACEBOOK / INSTAGRAM LIVE POSTS & COMMENTS */}
      {subView === 'posts' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white grid grid-cols-1 lg:grid-cols-12 min-h-[480px] overflow-hidden">
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] divide-y divide-[#E2E8F0] max-h-[540px] overflow-y-auto">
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
                    className={`w-full text-left p-3.5 space-y-1.5 cursor-pointer ${
                      active ? 'bg-[#EFF6FF]' : 'bg-white hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#0F172A] line-clamp-2">{p.message}</p>
                    <div className="flex items-center justify-between text-[10px] text-[#64748B]">
                      <span>{p.comments.length} bình luận</span>
                      <span className="font-mono">
                        {p.createdAt ? new Date(p.createdAt).toLocaleDateString('vi-VN') : ''}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-7 p-4 space-y-4 max-h-[540px] overflow-y-auto">
            {selectedPost ? (
              <>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2">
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
                        <p className="text-xs text-[#334155]">{cmt.message}</p>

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
                Chọn 1 bài viết ở cột trái để xem và trả lời bình luận trực tiếp.
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 3: COMPOSE NEW POST (FACEBOOK / INSTAGRAM) */}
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

      {/* VIEW 4: GMAIL 2-PANE LIVE INBOX & COMPOSE */}
      {subView === 'emails' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white grid grid-cols-1 lg:grid-cols-12 min-h-[480px] overflow-hidden">
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] divide-y divide-[#E2E8F0] max-h-[540px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-[#64748B]">Đang tải hộp thư Gmail...</div>
            ) : emails.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">Chưa có email nào trong hộp thư.</div>
            ) : (
              emails.map((em) => (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => {
                    setSelectedEmailId(em.id);
                    const emailMatch = em.from.match(/<([^>]+)>/);
                    setEmailTo(emailMatch ? emailMatch[1] : em.from);
                    setEmailSubject(
                      em.subject.startsWith('Re:') ? em.subject : `Re: ${em.subject}`
                    );
                  }}
                  className={`w-full text-left p-3.5 space-y-1 cursor-pointer ${
                    em.id === selectedEmailId ? 'bg-[#EFF6FF]' : 'bg-white hover:bg-[#F8FAFC]'
                  }`}
                >
                  <p className="text-xs font-bold text-[#0F172A] truncate">{em.subject}</p>
                  <p className="text-[11px] font-medium text-[#0369A1] truncate">{em.from}</p>
                  <p className="text-[11px] text-[#64748B] line-clamp-2">{em.snippet}</p>
                </button>
              ))
            )}
          </div>

          <div className="lg:col-span-7 p-4 space-y-3.5">
            {selectedEmail && (
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-1">
                <p className="text-xs font-bold text-[#0F172A]">{selectedEmail.subject}</p>
                <p className="text-[11px] text-[#475569]">Từ: {selectedEmail.from}</p>
                <p className="text-xs text-[#334155] pt-1">{selectedEmail.snippet}</p>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#0F172A]">Trả lời / Gửi email trực tiếp</h4>
                {selectedEmail && (
                  <button
                    type="button"
                    disabled={busyKey === 'ai-suggest'}
                    onClick={() =>
                      void handleAiSuggest(
                        `${selectedEmail.subject}: ${selectedEmail.snippet}`,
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
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="Tiêu đề email"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
              />
              <textarea
                rows={6}
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                placeholder="Nội dung email..."
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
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
          </div>
        </div>
      )}

      {/* VIEW 5: GOOGLE SHEETS LIVE VIEWER & APPEND ROW */}
      {subView === 'sheets' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            {spreadsheets.length > 0 ? (
              <select
                value={activeSheetId}
                onChange={(e) => {
                  setActiveSheetId(e.target.value);
                  void fetchLive('sheets', e.target.value);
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
            <button
              type="button"
              onClick={() => void fetchLive('sheets', activeSheetId || manualSheetId.trim())}
              className="rounded-lg bg-[#0284C7] text-white text-xs font-semibold px-3.5 py-2 cursor-pointer shrink-0"
            >
              Tải bảng tính
            </button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
            {sheetRows.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">
                Chưa có dòng dữ liệu nào hiển thị. Chọn bảng tính hoặc dán Spreadsheet ID phía trên.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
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

      {/* VIEW 6: FALLBACK FOR SHOPEE / TIKTOK SHOP / ZALO / WEBSITE */}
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
    </div>
  );
}
