'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Send,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
  MessageSquare,
  X,
  Headphones,
  Shield,
  User as UserIcon,
} from 'lucide-react';
import type { SupportTicket, TicketPriority, UserRole } from '@/lib/saasStore';

const STATUS_META = {
  open: {
    label: 'Chờ tiếp nhận',
    cls: 'bg-[#EFF6FF] text-[#0369A1] border-[#BAE6FD]',
    dot: 'bg-[#0284C7]',
  },
  in_progress: {
    label: 'Đang xử lý',
    cls: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
    dot: 'bg-[#D97706]',
  },
  resolved: {
    label: 'Đã hoàn tất',
    cls: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
    dot: 'bg-[#059669]',
  },
} as const;

const PRIORITY_META: Record<TicketPriority, { label: string; cls: string }> = {
  low: { label: 'Thấp', cls: 'bg-[#F8FAFC] text-[#64748B] border-[#CBD5E1]' },
  normal: { label: 'Bình thường', cls: 'bg-[#F8FAFC] text-[#334155] border-[#CBD5E1]' },
  high: { label: 'Cao', cls: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]' },
  urgent: { label: 'Khẩn cấp', cls: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]' },
};

const TYPE_OPTIONS: { value: SupportTicket['type']; label: string; desc: string }[] = [
  {
    value: 'setup-1-1',
    label: 'Triển khai 1-1',
    desc: 'Cài đặt ban đầu, nạp SOP & chạy thử kịch bản',
  },
  {
    value: 'custom-role',
    label: 'Vị trí AI riêng',
    desc: 'Đóng gói quy trình đặc thù ngành hàng',
  },
  {
    value: 'channel-integration',
    label: 'Kết nối kênh',
    desc: 'Hỗ trợ Facebook, Zalo OA, Shopee, CRM',
  },
  {
    value: 'other',
    label: 'Kỹ thuật khác',
    desc: 'Báo lỗi, tối ưu tốc độ hoặc tài khoản',
  },
];

export function TicketHelpdeskBoard({
  mode,
  currentUserEmail,
}: {
  mode: 'client' | 'staff';
  currentUserEmail: string;
}) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | SupportTicket['status']>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  // Chat composer
  const [replyText, setReplyText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  // Create Ticket Modal (client mode)
  const [showCreate, setShowCreate] = useState(false);
  const [newType, setNewType] = useState<SupportTicket['type']>('setup-1-1');
  const [newPriority, setNewPriority] = useState<TicketPriority>('normal');
  const [newChannel, setNewChannel] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const listEndpoint = mode === 'staff' ? '/api/support/tickets' : '/api/workspace/tickets';

  // Initial load + gentle 8s polling for near real-time 2-way messaging
  useEffect(() => {
    let active = true;
    const fetchList = async (isFirst = false) => {
      try {
        const res = await fetch(listEndpoint);
        if (!active || !res.ok) return;
        const data = await res.json();
        const list = (data.tickets ?? []) as SupportTicket[];
        setTickets(list);
        if (isFirst && list.length > 0) {
          setSelectedId((prev) => prev || list[0].id);
        }
      } finally {
        if (active && isFirst) setLoading(false);
      }
    };

    fetchList(true);
    const timer = setInterval(() => fetchList(false), 8000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [listEndpoint]);

  const selectedTicket = tickets.find((t) => t.id === selectedId) || tickets[0] || null;

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedTicket?.id, selectedTicket?.messages?.length]);

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError('');
    try {
      const res = await fetch('/api/workspace/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: newType,
          priority: newPriority,
          relatedChannel: newChannel,
          subject: newSubject,
          description: newDesc,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateError(data.error || 'Không thể tạo ticket.');
      } else if (data.ticket) {
        setTickets((prev) => [data.ticket, ...prev]);
        setSelectedId(data.ticket.id);
        setNewSubject('');
        setNewDesc('');
        setNewChannel('');
        setShowCreate(false);
      }
    } finally {
      setCreating(false);
    }
  };

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setSendingMsg(true);
    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(selectedTicket.id)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: replyText.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ticket) {
          setTickets((prev) =>
            prev.map((t) => (t.id === data.ticket.id ? data.ticket : t))
          );
          setReplyText('');
        }
      }
    } finally {
      setSendingMsg(false);
    }
  };

  const handleStaffStatusChange = async (status: SupportTicket['status']) => {
    if (!selectedTicket || mode !== 'staff') return;
    setUpdatingStatus(true);
    try {
      const res = await fetch('/api/support/tickets', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId: selectedTicket.id, status }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ticket) {
          setTickets((prev) =>
            prev.map((t) => (t.id === data.ticket.id ? data.ticket : t))
          );
        }
      }
    } finally {
      setUpdatingStatus(false);
    }
  };

  const filteredTickets = tickets.filter((t) => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${t.id} ${t.subject} ${t.businessName} ${t.userEmail}`.toLowerCase().includes(q);
  });

  const renderRoleBadge = (role: UserRole) => {
    if (role === 'admin') {
      return (
        <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold bg-[#0F172A] text-white">
          <Shield className="h-2.5 w-2.5" />
          Admin
        </span>
      );
    }
    if (role === 'it_support') {
      return (
        <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold bg-[#0284C7] text-white">
          <Headphones className="h-2.5 w-2.5" />
          IT Support
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[#F8FAFC] text-[#475569] border border-[#CBD5E1]">
        <UserIcon className="h-2.5 w-2.5" />
        Khách hàng
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
            {mode === 'staff'
              ? 'Trung tâm Ticket & Phản hồi khách hàng'
              : 'Hỗ trợ IT Support & Trao đổi trực tiếp'}
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
            {mode === 'staff'
              ? 'Tiếp nhận ticket 1-1, cập nhật trạng thái và nhắn tin trực tiếp với khách hàng ngay trên hệ thống.'
              : 'Tạo ticket chuyên nghiệp và nhắn tin trực tiếp 2 chiều với đội ngũ IT Support / Administrator.'}
          </p>
        </div>

        {mode === 'client' && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs sm:text-sm font-semibold px-4 py-2.5 cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" />
            Tạo Ticket mới
          </button>
        )}
      </div>

      {/* Professional 2-Pane Helpdesk Layout */}
      <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[580px]">
        {/* Left Pane: Ticket List (4 cols) */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] flex flex-col bg-[#F8FAFC]">
          <div className="p-3 border-b border-[#E2E8F0] bg-white space-y-2.5">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm mã TK-, tiêu đề..."
                className="w-full rounded-lg border border-[#CBD5E1] bg-white pl-8 pr-3 py-1.5 text-xs text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: `Tất cả (${tickets.length})` },
                  { id: 'open', label: 'Mở' },
                  { id: 'in_progress', label: 'Đang xử lý' },
                  { id: 'resolved', label: 'Hoàn tất' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer whitespace-nowrap ${
                    statusFilter === st.id
                      ? 'bg-[#0284C7] text-white border-[#0284C7]'
                      : 'bg-white text-[#475569] border-[#E2E8F0]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#E2E8F0] max-h-[500px] lg:max-h-[560px]">
            {loading ? (
              <div className="p-6 text-center text-xs text-[#64748B]">Đang tải danh sách ticket...</div>
            ) : filteredTickets.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs text-[#64748B]">Không có ticket nào.</p>
                {mode === 'client' && (
                  <button
                    type="button"
                    onClick={() => setShowCreate(true)}
                    className="rounded-lg bg-[#0284C7] text-white text-xs font-semibold px-3 py-1.5 cursor-pointer"
                  >
                    + Tạo Ticket đầu tiên
                  </button>
                )}
              </div>
            ) : (
              filteredTickets.map((tk) => {
                const active = selectedTicket?.id === tk.id;
                const st = STATUS_META[tk.status] ?? STATUS_META.open;
                const pr = PRIORITY_META[tk.priority ?? 'normal'];
                const msgCount = tk.messages?.length ?? 1;

                return (
                  <button
                    key={tk.id}
                    type="button"
                    onClick={() => setSelectedId(tk.id)}
                    className={`w-full text-left p-3.5 space-y-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#EFF6FF] border-l-2 border-l-[#0284C7]'
                        : 'bg-white hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#0369A1]">{tk.id}</span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${st.cls}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                        {st.label}
                      </span>
                    </div>

                    <p className="text-xs font-bold text-[#0F172A] line-clamp-2 leading-snug">
                      {tk.subject}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-[#64748B]">
                      <span className="truncate">
                        {mode === 'staff'
                          ? `${tk.businessName} · ${tk.plan.toUpperCase()}`
                          : TYPE_OPTIONS.find((o) => o.value === tk.type)?.label || tk.type}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`rounded border px-1.5 py-0.2 font-semibold ${pr.cls}`}>
                          {pr.label}
                        </span>
                        <span className="inline-flex items-center gap-0.5 font-mono">
                          <MessageSquare className="h-3 w-3" />
                          {msgCount}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane: Conversation Thread (8 cols) */}
        <div className="lg:col-span-8 flex flex-col bg-white min-h-[520px]">
          {!selectedTicket ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
              <MessageSquare className="h-8 w-8 text-[#BAE6FD]" />
              <p className="text-sm font-semibold text-[#334155]">
                Chọn một ticket bên trái để xem chi tiết &amp; trao đổi
              </p>
              {mode === 'client' && (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] text-white text-xs font-semibold px-4 py-2 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tạo Ticket mới
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Ticket Conversation Header */}
              <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#0284C7]">
                      {selectedTicket.id}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        (STATUS_META[selectedTicket.status] ?? STATUS_META.open).cls
                      }`}
                    >
                      {(STATUS_META[selectedTicket.status] ?? STATUS_META.open).label}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                        PRIORITY_META[selectedTicket.priority ?? 'normal'].cls
                      }`}
                    >
                      Ưu tiên: {PRIORITY_META[selectedTicket.priority ?? 'normal'].label}
                    </span>
                    {selectedTicket.relatedChannel && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white border border-[#CBD5E1] text-[#475569]">
                        Kênh: {selectedTicket.relatedChannel}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-[#0F172A]">
                    {selectedTicket.subject}
                  </h3>
                  <p className="text-[11px] text-[#64748B]">
                    {selectedTicket.businessName} ({selectedTicket.userEmail}) · Gói{' '}
                    <strong className="uppercase">{selectedTicket.plan}</strong>
                    {selectedTicket.assignedToEmail
                      ? ` · Phụ trách: ${selectedTicket.assignedToEmail}`
                      : ''}
                  </p>
                </div>

                {/* Staff Quick Status Buttons */}
                {mode === 'staff' && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={updatingStatus || selectedTicket.status === 'in_progress'}
                      onClick={() => handleStaffStatusChange('in_progress')}
                      className="rounded-lg border border-[#0284C7] bg-[#EFF6FF] hover:bg-[#E0F2FE] disabled:opacity-45 text-[#0369A1] text-[11px] font-semibold px-2.5 py-1.5 cursor-pointer"
                    >
                      Đang xử lý
                    </button>
                    <button
                      type="button"
                      disabled={updatingStatus || selectedTicket.status === 'resolved'}
                      onClick={() => handleStaffStatusChange('resolved')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-45 text-white text-[11px] font-semibold px-2.5 py-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Hoàn tất
                    </button>
                  </div>
                )}
              </div>

              {/* Threaded Messages Feed */}
              <div className="flex-1 overflow-y-auto p-5 space-y-3.5 max-h-[380px] bg-white">
                {(selectedTicket.messages ?? []).map((msg) => {
                  const isMine = msg.senderEmail === currentUserEmail;
                  const isStaffMsg =
                    msg.senderRole === 'it_support' || msg.senderRole === 'admin';

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-xl border px-4 py-3 space-y-1.5 ${
                          isMine
                            ? 'bg-[#EFF6FF] border-[#BAE6FD] text-[#0F172A]'
                            : isStaffMsg
                              ? 'bg-[#F8FAFC] border-[#0284C7] text-[#0F172A]'
                              : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#0F172A]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-bold text-[#0F172A]">{msg.senderName}</span>
                          {renderRoleBadge(msg.senderRole)}
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-[#64748B] font-mono">
                            <Clock className="h-2.5 w-2.5" />
                            {new Date(msg.createdAt).toLocaleTimeString('vi-VN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            {new Date(msg.createdAt).toLocaleDateString('vi-VN')}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-[#1E293B] leading-relaxed whitespace-pre-wrap">
                          {msg.body}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={threadEndRef} />
              </div>

              {/* Message Composer */}
              <form
                onSubmit={handleSendMessage}
                className="p-3.5 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-end gap-2"
              >
                <textarea
                  rows={2}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage(e);
                    }
                  }}
                  placeholder={
                    mode === 'staff'
                      ? 'Nhập phản hồi kỹ thuật gửi trực tiếp cho khách hàng (Enter để gửi)...'
                      : 'Nhập tin nhắn trao đổi với IT Support / Admin (Enter để gửi)...'
                  }
                  className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#0284C7] focus:outline-none resize-none"
                />
                <button
                  type="submit"
                  disabled={sendingMsg || !replyText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold px-4 py-2.5 cursor-pointer shrink-0"
                >
                  <Send className="h-4 w-4" />
                  {sendingMsg ? 'Đang gửi...' : 'Gửi'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Professional Create Ticket Modal (Client Only) */}
      {showCreate && mode === 'client' && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
          onClick={() => setShowCreate(false)}
        >
          <form
            onSubmit={handleCreateTicket}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-[#CBD5E1] bg-white overflow-hidden max-h-[90vh] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#E2E8F0] bg-[#EFF6FF] flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#0369A1]">
                  Hỗ trợ kỹ thuật 1-1
                </p>
                <h3 className="font-serif text-lg font-semibold text-[#0F172A]">
                  Tạo Ticket gửi IT Support / Admin
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1.5 rounded-lg border border-[#BAE6FD] bg-white text-[#475569] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {createError && (
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 flex items-center gap-2 text-xs text-[#991B1B]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  Chọn nhóm yêu cầu *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {TYPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setNewType(opt.value)}
                      className={`rounded-xl border p-3 text-left cursor-pointer transition-colors ${
                        newType === opt.value
                          ? 'border-[#0284C7] bg-[#EFF6FF]'
                          : 'border-[#CBD5E1] bg-white hover:border-[#0284C7]'
                      }`}
                    >
                      <p className="text-xs font-bold text-[#0F172A]">{opt.label}</p>
                      <p className="text-[11px] text-[#64748B] mt-0.5">{opt.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                    Mức độ ưu tiên
                  </label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as TicketPriority)}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs sm:text-sm"
                  >
                    <option value="low">Thấp (Hỏi đáp chung)</option>
                    <option value="normal">Bình thường</option>
                    <option value="high">Cao (Cần triển khai gấp)</option>
                    <option value="urgent">Khẩn cấp (Ảnh hưởng vận hành)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                    Nền tảng / Khu vực liên quan
                  </label>
                  <input
                    type="text"
                    value={newChannel}
                    onChange={(e) => setNewChannel(e.target.value)}
                    placeholder="VD: Facebook Fanpage, Zalo OA, Shopee..."
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Tiêu đề ticket *
                </label>
                <input
                  type="text"
                  required
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  placeholder="VD: Hỗ trợ cấu hình kịch bản chốt đơn ban đêm trên Zalo OA"
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Nội dung chi tiết *
                </label>
                <textarea
                  rows={4}
                  required
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Mô tả rõ mong muốn, quy trình hiện tại hoặc thông báo lỗi gặp phải..."
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E2E8F0] bg-[#F8FAFC] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#475569] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white px-5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {creating ? 'Đang gửi...' : 'Gửi Ticket ngay'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
