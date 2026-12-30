'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Brain,
  Lock,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type { ThreadSummaryView } from '@/lib/conversationMemory';

const CHANNEL_META: Record<string, { label: string; color: string }> = {
  facebook: { label: 'FB', color: '#1877F2' },
  instagram: { label: 'IG', color: '#E1306C' },
  zalo: { label: 'ZL', color: '#0068FF' },
  telegram: { label: 'TG', color: '#0284C7' },
  'website-widget': { label: 'WEB', color: '#0F172A' },
};

const STAGE_LABELS: Record<string, string> = {
  greeting: 'Mới chào',
  consulting: 'Đang tư vấn',
  collecting_info: 'Đang xin thông tin',
  closing: 'Sẵn sàng chốt',
  post_sale: 'Sau bán',
  escalated: 'Chờ quản lý',
};

export function ConversationMemoryPanel() {
  const [threads, setThreads] = useState<ThreadSummaryView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadThreads = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/workspace/conversations');
      if (res.ok) {
        const data = await res.json();
        setThreads(data.threads || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/workspace/conversations');
        if (res.ok && active) {
          const data = await res.json();
          setThreads(data.threads || []);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleAction = async (threadId: string, action: 'compact' | 'pause' | 'resume') => {
    setBusyId(`${action}-${threadId}`);
    setNotice('');
    setError('');
    try {
      const res = await fetch(`/api/workspace/conversations/${encodeURIComponent(threadId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error || 'Không thể thực hiện thao tác.');
      else setNotice(data.message || 'Đã cập nhật.');
      await loadThreads();
    } finally {
      setBusyId(null);
    }
  };

  const handleBudgetChange = async (threadId: string, memoryBudgetTokens: number) => {
    setBusyId(`budget-${threadId}`);
    setNotice('');
    setError('');
    try {
      const res = await fetch(`/api/workspace/conversations/${encodeURIComponent(threadId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_budget', memoryBudgetTokens }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error || 'Không thể cập nhật ngân sách token.');
      else setNotice(data.message || 'Đã cập nhật ngân sách token.');
      await loadThreads();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (t: ThreadSummaryView) => {
    if (
      !window.confirm(
        `Xóa vĩnh viễn toàn bộ lịch sử & bản tóm tắt mã hóa của khách "${t.customerName}"?`
      )
    ) {
      return;
    }
    setBusyId(`del-${t.id}`);
    setNotice('');
    setError('');
    try {
      const res = await fetch(`/api/workspace/conversations/${encodeURIComponent(t.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error || 'Không thể xóa trí nhớ.');
      else setNotice(data.message || 'Đã xóa trí nhớ khách hàng.');
      await loadThreads();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Privacy & Compaction Status Banner */}
      <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[#0369A1]">
          <span className="inline-flex items-center gap-1.5 font-bold">
            <ShieldCheck className="h-4 w-4 text-[#059669]" />
            Mã hóa AES-256-GCM at-rest
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-[#334155]">
            <Lock className="h-3.5 w-3.5 text-[#0284C7]" />
            Tự ẩn CCCD / Thẻ / OTP / Mật khẩu trước LLM
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-[#334155]">
            <Brain className="h-3.5 w-3.5 text-[#7C3AED]" />
            Auto-Compact theo Token Budget (trần gốc 256K · mặc định 32K · nén ở 75%)
          </span>
        </div>

        <button
          type="button"
          onClick={() => void loadThreads()}
          className="inline-flex items-center gap-1 rounded-lg border border-[#BAE6FD] bg-white hover:bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0369A1] cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] px-3.5 py-2 flex items-center gap-2 text-xs text-[#0369A1]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 flex items-center gap-2 text-xs text-[#B91C1C]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Threads Table / Cards */}
      <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
            Hội thoại đang ghi nhớ ({threads.length})
          </h3>
          <span className="text-[10px] font-mono text-[#64748B]">
            Tự động xóa theo TTL (retentionDays) của từng kênh
          </span>
        </div>

        {loading && threads.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#64748B]">
            Đang tải danh sách bộ nhớ hội thoại...
          </div>
        ) : threads.length === 0 ? (
          <div className="p-8 text-center space-y-1.5 text-xs text-[#64748B]">
            <p className="font-semibold text-[#0F172A]">Chưa có hội thoại nào được lưu trí nhớ</p>
            <p>
              Khi khách nhắn tin thật qua Facebook / Instagram / Zalo / Telegram, hồ sơ mã hóa và
              chỉ số nén ngữ cảnh sẽ hiển thị tại đây.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {threads.map((t) => {
              const ch = CHANNEL_META[t.channelFamily] || {
                label: t.channelFamily.slice(0, 3).toUpperCase(),
                color: '#475569',
              };
              const budget = t.memoryBudgetTokens || 32000;
              const triggerTok = Math.round(budget * 0.75);
              const ratio = Math.min(100, Math.round((t.uncompactedTokens / Math.max(1, triggerTok)) * 100));
              const fmtK = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : String(n));
              return (
                <div
                  key={t.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#F8FAFC]"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        style={{ backgroundColor: ch.color }}
                        className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-white"
                      >
                        {ch.label}
                      </span>
                      <span className="text-xs font-bold text-[#0F172A]">{t.customerName}</span>
                      {t.maskedPhone && (
                        <span className="font-mono text-[10px] bg-[#F1F5F9] border border-[#E2E8F0] px-1.5 py-0.5 rounded text-[#334155]">
                          {t.maskedPhone}
                        </span>
                      )}
                      <span className="font-mono text-[10px] font-bold bg-[#EFF6FF] border border-[#BAE6FD] text-[#0369A1] px-1.5 py-0.5 rounded">
                        Giữ ca: {t.activeAgentId || 'AG-01'}
                      </span>
                      <span className="text-[10px] font-semibold text-[#475569]">
                        · {STAGE_LABELS[t.stage] || t.stage}
                      </span>
                      {t.isPausedByHuman && (
                        <span className="rounded-full bg-[#FEF3C7] border border-[#FDE68A] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
                          Đã khóa AI (chờ quản lý)
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#64748B]">
                      <span>
                        <strong className="text-[#0369A1]">{fmtK(t.uncompactedTokens)}</strong> /{' '}
                        <strong className="text-[#0F172A]">{fmtK(budget)}</strong> token (nén ở 75%) ·{' '}
                        {t.totalMessages} tin{t.mediaCount > 0 ? ` · ${t.mediaCount} ảnh/file` : ''}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-20 h-1.5 rounded-full bg-[#E2E8F0] overflow-hidden inline-block">
                          <span
                            style={{ width: `${ratio}%` }}
                            className={`h-full block ${ratio >= 85 ? 'bg-[#D97706]' : 'bg-[#0284C7]'}`}
                          />
                        </span>
                        <span className="font-mono text-[10px]">
                          {t.compactCount} lần nén{t.hasSummary ? ' ✓' : ''}
                        </span>
                      </span>
                      <select
                        aria-label="Ngân sách token bộ nhớ"
                        value={budget}
                        disabled={busyId === `budget-${t.id}`}
                        onChange={(e) => void handleBudgetChange(t.id, Number(e.target.value))}
                        className="rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#334155] cursor-pointer"
                      >
                        <option value={16000}>16K tok</option>
                        <option value={32000}>32K tok</option>
                        <option value={64000}>64K tok</option>
                        <option value={128000}>128K tok</option>
                      </select>
                      {t.productInterest && (
                        <span className="text-[#0F172A] truncate max-w-[260px]">
                          Quan tâm: <strong>{t.productInterest}</strong>
                        </span>
                      )}
                    </div>

                    {t.isPausedByHuman && t.escalationReason && (
                      <p className="text-[11px] text-[#92400E]">
                        Lý do khóa AI: {t.escalationReason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === `compact-${t.id}` || t.uncompactedCount <= 2}
                      onClick={() => void handleAction(t.id, 'compact')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] hover:bg-[#E0F2FE] disabled:opacity-45 px-2.5 py-1.5 text-[11px] font-semibold text-[#0369A1] cursor-pointer"
                      title="Nén các tin cũ vào bản tóm tắt mã hóa ngay (/compact)"
                    >
                      <Minimize2 className="h-3 w-3" />
                      {busyId === `compact-${t.id}` ? 'Đang nén...' : 'Nén trí nhớ'}
                    </button>

                    {t.isPausedByHuman ? (
                      <button
                        type="button"
                        disabled={busyId === `resume-${t.id}`}
                        onClick={() => void handleAction(t.id, 'resume')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] hover:bg-[#D1FAE5] px-2.5 py-1.5 text-[11px] font-semibold text-[#047857] cursor-pointer"
                      >
                        <Play className="h-3 w-3" />
                        Bật lại AI
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === `pause-${t.id}`}
                        onClick={() => void handleAction(t.id, 'pause')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] hover:bg-[#FEF3C7] px-2.5 py-1.5 text-[11px] font-semibold text-[#B45309] cursor-pointer"
                      >
                        <Pause className="h-3 w-3" />
                        Khóa AI 2h
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyId === `del-${t.id}`}
                      onClick={() => void handleDelete(t)}
                      className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#DC2626] hover:border-[#FECACA] cursor-pointer"
                      title="Xóa vĩnh viễn trí nhớ khách này (Right to Erasure)"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
