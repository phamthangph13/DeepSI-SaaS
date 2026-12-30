'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Play,
  Square,
  Pencil,
  Trash2,
  Plus,
  CheckCircle2,
  ArrowRight,
  Clock,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  MessageSquare,
  FileText,
  AlertCircle,
  SlidersHorizontal,
  AlertTriangle,
  ShieldCheck,
  XCircle,
  Brain,
} from 'lucide-react';
import { PixelAgentAvatar } from '@/components/shared/PixelAgentAvatar';
import { PlatformLogo } from '@/components/shared/PlatformLogo';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import {
  TemplateScopeModal,
  type TemplateScopePayload,
} from '@/components/workspace/TemplateScopeModal';
import { AgenticWorkflowSimulator } from '@/components/workspace/AgenticWorkflowSimulator';
import { PixelLiveMonitorOffice } from '@/components/workspace/PixelLiveMonitorOffice';
import { ConversationMemoryPanel } from '@/components/workspace/ConversationMemoryPanel';
import type {
  AgentWorkflowTemplate,
  DynamicAgentRole,
  PlatformConnection,
  SocialAutomationEvent,
} from '@/lib/cmsStore';
import type { PendingApprovalDoc } from '@/lib/approvals';

export default function WorkspaceRunTemplatesPage() {
  const { user } = useWorkspace();
  const [activeTab, setActiveTab] = useState<'templates' | 'monitor' | 'simulator' | 'approvals' | 'memory'>('templates');
  const [scopeEditingTpl, setScopeEditingTpl] = useState<AgentWorkflowTemplate | null>(null);
  const [templates, setTemplates] = useState<AgentWorkflowTemplate[]>([]);
  const [agents, setAgents] = useState<DynamicAgentRole[]>([]);
  const [connections, setConnections] = useState<PlatformConnection[]>([]);
  const [socialEvents, setSocialEvents] = useState<SocialAutomationEvent[]>([]);
  const [approvals, setApprovals] = useState<PendingApprovalDoc[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(true);

  const loadSocialAndApprovals = useCallback(async () => {
    const [evRes, apRes] = await Promise.all([
      fetch('/api/workspace/social/publish'),
      fetch('/api/workspace/approvals'),
    ]);
    if (evRes.ok) {
      const data = await evRes.json();
      setSocialEvents(data.events ?? []);
    }
    if (apRes.ok) {
      const data = await apRes.json();
      setApprovals(data.approvals ?? []);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [wfRes, plRes, evRes, apRes] = await Promise.all([
          fetch('/api/workspace/workflows'),
          fetch('/api/workspace/platforms'),
          fetch('/api/workspace/social/publish'),
          fetch('/api/workspace/approvals'),
        ]);
        if (!active) return;
        if (wfRes.ok) {
          const wfData = await wfRes.json();
          setTemplates(wfData.templates ?? []);
        }
        if (plRes.ok) {
          const plData = await plRes.json();
          setAgents(plData.agents ?? []);
          setConnections(plData.connections ?? []);
        }
        if (evRes.ok) {
          const evData = await evRes.json();
          setSocialEvents(evData.events ?? []);
        }
        if (apRes.ok) {
          const apData = await apRes.json();
          setApprovals(apData.approvals ?? []);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleApprovalAction = async (id: string, action: 'approve' | 'reject') => {
    setBusyKey(`apr-${action}-${id}`);
    setErrorMsg('');
    setNotice('');
    try {
      const res = await fetch('/api/workspace/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || data.outcome || 'Không thể xử lý yêu cầu duyệt.');
      } else {
        setNotice(data.outcome || (action === 'approve' ? 'Đã duyệt và thực thi thành công!' : 'Đã từ chối yêu cầu.'));
      }
      await loadSocialAndApprovals();
    } finally {
      setBusyKey(null);
    }
  };

  const pendingApprovalsCount = approvals.filter((a) => a.status === 'pending').length;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const setRunning = async (ids: string[], isRunning: boolean, key: string) => {
    if (ids.length === 0) return;
    if (isRunning) {
      const missingChannels = templates.filter(
        (t) =>
          ids.includes(t.id) &&
          (t.targetConnectionIds?.length ?? 0) === 0 &&
          !t.nodes.some((n) => n.kind === 'platform')
      );
      if (missingChannels.length > 0) {
        setErrorMsg(
          `Quy trình "${missingChannels[0].name}" chưa gắn kênh (Fanpage / Zalo / Telegram) nào! Hãy bấm "Phạm vi" hoặc "Sửa sơ đồ" để kéo kênh vào trước khi bật chạy.`
        );
        return;
      }
    }
    setBusyKey(key);
    setNotice('');
    setErrorMsg('');
    try {
      const res = await fetch('/api/workspace/workflows', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateIds: ids, isRunning }),
      });
      if (res.ok) {
        const data = await res.json();
        setTemplates(data.templates ?? []);
        setNotice(
          isRunning
            ? `Đã kích hoạt chạy tự động 24/7 cho ${ids.length} quy trình!`
            : `Đã tạm dừng ${ids.length} quy trình.`
        );
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (tpl: AgentWorkflowTemplate) => {
    if (!window.confirm(`Xóa vĩnh viễn quy trình "${tpl.name}"?`)) return;
    setBusyKey(tpl.id);
    try {
      const res = await fetch(`/api/workspace/workflows?id=${encodeURIComponent(tpl.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
        setSelectedIds((prev) => prev.filter((id) => id !== tpl.id));
        setNotice(`Đã xóa quy trình "${tpl.name}".`);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const runningCount = templates.filter((t) => t.isRunning).length;

  // Detect channel conflicts when 2+ running templates target the exact same Fanpage/Shop connection
  const runningConnUsage = new Map<string, string[]>();
  for (const t of templates) {
    if (!t.isRunning) continue;
    for (const cid of t.targetConnectionIds ?? []) {
      const list = runningConnUsage.get(cid) ?? [];
      list.push(t.name);
      runningConnUsage.set(cid, list);
    }
  }

  const handleSaveTemplateScope = async (
    tpl: AgentWorkflowTemplate,
    scope: TemplateScopePayload
  ) => {
    setBusyKey(`scope-${tpl.id}`);
    setErrorMsg('');
    setNotice('');
    try {
      const res = await fetch('/api/workspace/workflows', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: tpl.id,
          ...scope,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setTemplates((prev) => prev.map((t) => (t.id === tpl.id ? data.template : t)));
        setScopeEditingTpl(null);
        setNotice(
          `Đã cập nhật phạm vi cho "${tpl.name}" (${scope.targetConnectionIds.length} kênh · ${
            scope.docScopeMode === 'selected' ? `${scope.allowedDocIds.length} SOP riêng` : 'Tất cả SOP'
          }).`
        );
      } else {
        setErrorMsg('Không thể cập nhật phạm vi kênh & SOP.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const resolveNodeLabel = (nodeId: string, tpl: AgentWorkflowTemplate) => {
    const node = tpl.nodes.find((n) => n.id === nodeId);
    if (!node) return nodeId;
    if (node.kind === 'platform') {
      const c = connections.find(
        (item) => item.id === node.refId || item.platformId === node.refId
      );
      return c ? `${c.accountLabel} (${c.platformName})` : node.refId;
    }
    const ag = agents.find((item) => item.id === node.refId);
    return ag ? `${ag.id} (${ag.title})` : node.refId;
  };

  return (
    <div className="space-y-3.5">
      {/* Compact Single-Row Header + Segmented View Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#0F172A]">
              Vận hành &amp; Giám sát 24/7
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#047857]">
              {runningCount}/{templates.length} đang chạy
            </span>
          </div>
          <p className="text-[11px] text-[#64748B] mt-0.5">
            Bước 4 / 4 · Bật tắt Quy trình, quan sát Văn phòng Pixel trực tiếp và duyệt thao tác AI.
          </p>
        </div>

        <Link
          href="/workspace/phoi-hop"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3.5 py-2 shrink-0 self-start lg:self-auto"
        >
          <Plus className="h-3.5 w-3.5" />
          Thiết kế quy trình mới
        </Link>
      </div>

      {/* Compact Segmented View Switcher */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-1 w-fit max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('templates')}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'templates'
              ? 'bg-[#0284C7] text-white'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Quy trình ({runningCount}/{templates.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('monitor')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'monitor'
              ? 'bg-[#0284C7] text-white'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
          <span>Giám sát Pixel</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('simulator')}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'simulator'
              ? 'bg-[#0284C7] text-white'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Mô phỏng M1
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('approvals')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'approvals'
              ? 'bg-[#0284C7] text-white'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <span>Duyệt &amp; Nhật ký</span>
          {pendingApprovalsCount > 0 && (
            <span className="rounded-full bg-[#DC2626] text-white px-1.5 py-0.5 text-[10px] font-bold leading-none">
              {pendingApprovalsCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('memory')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'memory'
              ? 'bg-[#0284C7] text-white'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <Brain className="h-3.5 w-3.5" />
          <span>Bộ nhớ Khách</span>
        </button>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#0369A1]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#B91C1C]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {activeTab === 'monitor' ? (
        <PixelLiveMonitorOffice templates={templates} connections={connections} />
      ) : activeTab === 'simulator' ? (
        <AgenticWorkflowSimulator templates={templates} connections={connections} />
      ) : activeTab === 'memory' ? (
        <ConversationMemoryPanel />
      ) : activeTab === 'approvals' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Real Pending Approvals Queue (1-Click Approve & Execute) */}
          <div className="lg:col-span-6 rounded-xl border border-[#CBD5E1] bg-white flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#0284C7]" />
                  Hàng đợi Duyệt Nháp &amp; Tool Rủi ro Cao ({pendingApprovalsCount} chờ duyệt)
                </h3>
                <p className="text-xs text-[#475569] mt-0.5">
                  Bấm <strong>Duyệt &amp; Thực thi thật</strong> ngay tại đây (hoặc bấm nút trên
                  Telegram) để AI gửi tin, đăng bài, gửi email hay ghi Sheet ngay lập tức.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  setBusyKey('refresh-events');
                  try {
                    await loadSocialAndApprovals();
                  } finally {
                    setBusyKey(null);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#334155] px-3 py-1.5 shrink-0 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${busyKey === 'refresh-events' ? 'animate-spin' : ''}`}
                />
                Làm mới
              </button>
            </div>

            <div className="divide-y divide-[#E2E8F0] max-h-[580px] overflow-y-auto">
              {approvals.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    Chưa có yêu cầu nào đang chờ duyệt
                  </p>
                  <p className="text-xs text-[#64748B] max-w-sm mx-auto">
                    Khi kênh bật chế độ <strong>Duyệt nháp</strong> hoặc Tool bật{' '}
                    <strong>Hỏi duyệt Telegram</strong>, mọi bản nháp &amp; thao tác nhạy cảm sẽ
                    xuất hiện tại đây để bạn bấm duyệt 1 chạm.
                  </p>
                </div>
              ) : (
                approvals.map((item) => (
                  <div key={item.id} className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[10px] font-bold rounded bg-[#EFF6FF] border border-[#BAE6FD] text-[#0369A1] px-1.5 py-0.5">
                          {item.id}
                        </span>
                        <span className="text-xs font-bold text-[#0F172A] truncate">
                          {item.title}
                        </span>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                          item.status === 'pending'
                            ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                            : item.status === 'approved_executed'
                              ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                              : item.status === 'rejected'
                                ? 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]'
                                : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                        }`}
                      >
                        {item.status === 'pending'
                          ? 'Chờ duyệt'
                          : item.status === 'approved_executed'
                            ? 'Đã duyệt & Thực thi'
                            : item.status === 'rejected'
                              ? 'Đã từ chối'
                              : 'Lỗi thực thi'}
                      </span>
                    </div>

                    <p className="text-[11px] text-[#475569]">
                      Nhân sự: <strong className="text-[#0F172A]">{item.agentTitle || item.agentId}</strong>
                      {item.connectionLabel ? ` · Kênh: ${item.connectionLabel}` : ''}
                      {item.toolKey ? ` · Tool: ${item.toolKey}` : ''} ·{' '}
                      <span className="font-mono">{new Date(item.createdAt).toLocaleString('vi-VN')}</span>
                    </p>

                    <div className="rounded-md bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A] whitespace-pre-wrap">
                      {item.summary}
                    </div>

                    {item.executionResult && (
                      <div className="rounded-md bg-[#EFF6FF] border border-[#BAE6FD] px-3 py-1.5 text-[11px] text-[#0369A1]">
                        <strong>Kết quả:</strong> {item.executionResult}
                      </div>
                    )}

                    {item.status === 'pending' && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busyKey === `apr-approve-${item.id}`}
                          onClick={() => handleApprovalAction(item.id, 'approve')}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white text-xs font-semibold px-3 py-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {busyKey === `apr-approve-${item.id}`
                            ? 'Đang thực thi...'
                            : 'Duyệt & Thực thi thật'}
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `apr-reject-${item.id}`}
                          onClick={() => handleApprovalAction(item.id, 'reject')}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] text-xs font-semibold px-3 py-1.5 cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Từ chối
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right: Live 24/7 Execution Logs */}
          <div className="lg:col-span-6 rounded-xl border border-[#CBD5E1] bg-white flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">
                  Nhật ký tự động 24/7 ({socialEvents.length})
                </h3>
                <p className="text-xs text-[#475569] mt-0.5">
                  Mọi tin nhắn khách hỏi, bình luận, tác vụ lịch hẹn và thao tác đã duyệt đều ghi
                  vết tại đây. Đăng bài thủ công thực hiện trực tiếp tại{' '}
                  <Link href="/workspace/kenh-ket-noi" className="text-[#0284C7] font-semibold underline">
                    Bước 1 · Live Hub
                  </Link>
                  .
                </p>
              </div>
            </div>

            <div className="divide-y divide-[#E2E8F0] max-h-[580px] overflow-y-auto">
              {socialEvents.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    Chưa có hoạt động tự động nào được ghi nhận
                  </p>
                  <p className="text-xs text-[#64748B] max-w-sm mx-auto">
                    Khi khách nhắn tin, bình luận hoặc lịch hẹn chạy, toàn bộ phản hồi thực tế sẽ
                    xuất hiện ngay tại đây.
                  </p>
                </div>
              ) : (
                socialEvents.map((ev) => {
                  const isPost = ev.kind === 'auto_post';
                  const isComment = ev.kind === 'comment_reply';
                  return (
                    <div key={ev.id} className="p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#BAE6FD] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-semibold text-[#0369A1]">
                            {isPost ? (
                              <FileText className="h-3 w-3" />
                            ) : (
                              <MessageSquare className="h-3 w-3" />
                            )}
                            {isPost
                              ? 'Đăng bài'
                              : isComment
                                ? 'Bình luận'
                                : ev.kind === 'scheduled_task'
                                  ? 'Lịch hẹn / Duyệt'
                                  : 'Tin nhắn'}
                          </span>
                          <span className="text-xs font-semibold text-[#0F172A]">
                            {ev.platformName}
                          </span>
                          {ev.agentId && (
                            <span className="font-mono text-[10px] text-[#0369A1]">
                              {ev.agentId}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                              ev.status === 'success'
                                ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                                : ev.status === 'draft_pending'
                                  ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                                  : ev.status === 'skipped_by_policy'
                                    ? 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]'
                                    : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                            }`}
                          >
                            {ev.status === 'success'
                              ? 'Thành công'
                              : ev.status === 'draft_pending'
                                ? 'Chờ duyệt'
                                : ev.status === 'skipped_by_policy'
                                  ? 'Bỏ qua theo quyền'
                                  : 'Lỗi'}
                          </span>
                          <span className="text-[11px] text-[#64748B] font-mono">
                            {new Date(ev.createdAt).toLocaleString('vi-VN')}
                          </span>
                        </div>
                      </div>

                      {ev.incomingText && (
                        <div className="rounded-md bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-xs text-[#334155]">
                          <span className="font-semibold text-[#64748B]">
                            {isPost ? 'Chủ đề: ' : 'Đầu vào: '}
                          </span>
                          {ev.incomingText}
                        </div>
                      )}

                      <div className="rounded-md bg-[#EFF6FF] border border-[#BAE6FD] px-3 py-2 text-xs text-[#0F172A] whitespace-pre-wrap">
                        <span className="font-semibold text-[#0369A1]">Kết quả AI: </span>
                        {ev.outputText}
                      </div>

                      {ev.errorMessage && (
                        <p className="text-[11px] text-[#B91C1C]">Chi tiết lỗi: {ev.errorMessage}</p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
      {/* Multi-Select Bulk Control Bar */}
      {templates.length > 0 && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#334155] cursor-pointer">
            <input
              type="checkbox"
              checked={selectedIds.length === templates.length && templates.length > 0}
              onChange={(e) =>
                setSelectedIds(e.target.checked ? templates.map((t) => t.id) : [])
              }
              className="h-4 w-4 accent-[#0284C7]"
            />
            <span>
              Chọn tất cả ({selectedIds.length}/{templates.length} đã chọn)
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={selectedIds.length === 0 || busyKey === 'bulk-start'}
              onClick={() => setRunning(selectedIds, true, 'bulk-start')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-45 text-white text-xs font-semibold px-3.5 py-2 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              Chạy các quy trình đã chọn
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0 || busyKey === 'bulk-stop'}
              onClick={() => setRunning(selectedIds, false, 'bulk-stop')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] disabled:opacity-45 text-[#475569] text-xs font-semibold px-3.5 py-2 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5" />
              Tạm dừng đã chọn
            </button>
          </div>
        </div>
      )}

      {/* Templates Runner List */}
      <div className="rounded-xl border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0] overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#64748B]">Đang tải danh sách quy trình...</div>
        ) : templates.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-[#0F172A]">
              Bạn chưa lưu quy trình phối hợp nào
            </p>
            <p className="text-xs text-[#64748B] max-w-md mx-auto">
              Sang mục <strong>3. Phối hợp Nhân sự AI</strong> để kéo thả, chọn mẫu nhanh và lưu
              quy trình đầu tiên (VD: Bán hàng ca đêm), sau đó quay lại đây để bật chạy.
            </p>
            <Link
              href="/workspace/phoi-hop"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-4 py-2.5"
            >
              Mở Bước 3 · Thiết kế sơ đồ
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          templates.map((tpl) => {
            const checked = selectedIds.includes(tpl.id);
            const platformNodes = tpl.nodes.filter((n) => n.kind === 'platform');
            const agentNodes = tpl.nodes.filter((n) => n.kind === 'agent');
            const expanded = expandedId === tpl.id;
            const scopedConns = (tpl.targetConnectionIds ?? [])
              .map((cid) => connections.find((c) => c.id === cid))
              .filter((c): c is PlatformConnection => Boolean(c));
            const conflictNames = tpl.isRunning
              ? scopedConns
                  .filter((c) => (runningConnUsage.get(c.id)?.length ?? 0) > 1)
                  .map((c) => c.accountLabel)
              : [];
            const scopedDocLabels =
              tpl.docScopeMode === 'selected'
                ? (tpl.allowedDocIds ?? [])
                    .map((did) => user.knowledgeDocs.find((d) => d.id === did)?.title)
                    .filter((x): x is string => Boolean(x))
                : [];

            return (
              <div
                key={tpl.id}
                className={`p-4 sm:p-5 space-y-3 transition-colors ${
                  tpl.isRunning ? 'bg-[#F8FAFC]' : 'bg-white'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(tpl.id)}
                      aria-label={`Chọn quy trình ${tpl.name}`}
                      className="h-4 w-4 accent-[#0284C7] mt-1 shrink-0"
                    />
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                            tpl.isRunning
                              ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                              : 'bg-[#F8FAFC] text-[#64748B] border-[#CBD5E1]'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              tpl.isRunning ? 'bg-[#059669]' : 'bg-[#94A3B8]'
                            }`}
                          />
                          {tpl.isRunning ? 'Đang chạy 24/7' : 'Đã dừng'}
                        </span>
                        <h3 className="text-sm sm:text-base font-bold text-[#0F172A]">{tpl.name}</h3>
                        <span className="font-mono text-[10px] text-[#64748B]">{tpl.id}</span>
                      </div>

                      {tpl.description && (
                        <p className="text-xs text-[#475569]">{tpl.description}</p>
                      )}

                      {/* Template Execution Scope Summary: Specific Fanpages/Shops + Isolated SOP Docs */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[11px] font-semibold text-[#64748B]">Áp dụng:</span>
                        {scopedConns.length > 0 ? (
                          scopedConns.map((c) => (
                            <span
                              key={c.id}
                              className="inline-flex items-center gap-1 rounded-md bg-[#EFF6FF] border border-[#BAE6FD] pl-1 pr-2 py-0.5 text-[11px] font-semibold text-[#0369A1]"
                            >
                              <PlatformLogo slugOrId={c.platformName || c.platformId} size={15} />
                              {c.accountLabel}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-[#64748B] italic">
                            Chưa gắn kênh cụ thể (chế độ nội bộ)
                          </span>
                        )}
                        <span className="text-[#CBD5E1]">·</span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#F8FAFC] border border-[#CBD5E1] px-2 py-0.5 text-[11px] font-semibold text-[#334155]">
                          <FileText className="h-3 w-3 text-[#0284C7]" />
                          {tpl.docScopeMode === 'selected'
                            ? scopedDocLabels.length > 0
                              ? `${scopedDocLabels.length} SOP riêng (${scopedDocLabels.slice(0, 2).join(', ')}${scopedDocLabels.length > 2 ? '...' : ''})`
                              : '0 SOP được chọn'
                            : 'Tất cả SOP đang bật'}
                        </span>
                      </div>

                      {conflictNames.length > 0 && (
                        <div className="rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-2.5 py-1.5 inline-flex items-center gap-1.5 text-[11px] text-[#92400E]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Trùng kênh <strong>{conflictNames.join(', ')}</strong> với Quy trình khác
                            đang chạy — hệ thống ưu tiên Quy trình kích hoạt gần nhất.
                          </span>
                        </div>
                      )}

                      {/* Compact Visual Preview of Platforms & Pixel Staff inside this Template */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {platformNodes.map((pn) => {
                          const c = connections.find(
                            (item) => item.id === pn.refId || item.platformId === pn.refId
                          );
                          return (
                            <span
                              key={pn.id}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#EFF6FF] border border-[#BAE6FD] pl-1 pr-2 py-0.5 text-[11px] font-semibold text-[#0369A1]"
                            >
                              <PlatformLogo
                                slugOrId={c?.platformName || pn.refId}
                                size={18}
                              />
                              {c?.accountLabel || c?.platformName || pn.refId}
                            </span>
                          );
                        })}

                        {platformNodes.length > 0 && agentNodes.length > 0 && (
                          <ArrowRight className="h-3.5 w-3.5 text-[#94A3B8]" />
                        )}

                        {agentNodes.map((an) => {
                          const ag = agents.find((item) => item.id === an.refId);
                          return (
                            <span
                              key={an.id}
                              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white pl-1 pr-2 py-0.5 text-[11px]"
                            >
                              <PixelAgentAvatar
                                agentId={an.refId}
                                active={tpl.isRunning}
                                shirtColor={ag?.pixelShirt}
                                hairColor={ag?.pixelHair}
                                size={22}
                              />
                              <span className="font-mono font-bold text-[#0369A1]">{an.refId}</span>
                            </span>
                          );
                        })}

                        <span className="text-[11px] text-[#64748B] font-mono">
                          · {tpl.edges.length} luồng bàn giao
                        </span>
                      </div>

                      {tpl.lastStartedAt && (
                        <p className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                          <Clock className="h-3 w-3" />
                          Kích hoạt gần nhất: {new Date(tpl.lastStartedAt).toLocaleString('vi-VN')}{' '}
                          (đã chạy {tpl.runCount} lần)
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 lg:pl-0">
                    {tpl.isRunning ? (
                      <button
                        type="button"
                        disabled={busyKey === tpl.id}
                        onClick={() => setRunning([tpl.id], false, tpl.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] text-xs font-semibold px-3.5 py-2 cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5" />
                        Tạm dừng
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyKey === tpl.id}
                        onClick={() => setRunning([tpl.id], true, tpl.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold px-3.5 py-2 cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Chạy 24/7
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setScopeEditingTpl(tpl)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#0284C7] bg-[#EFF6FF] hover:bg-[#E0F2FE] text-[#0369A1] text-xs font-semibold px-3 py-2 cursor-pointer"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      Đổi kênh &amp; SOP
                    </button>

                    <Link
                      href={`/workspace/phoi-hop?template=${encodeURIComponent(tpl.id)}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white hover:border-[#0284C7] text-[#334155] text-xs font-semibold px-3 py-2"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Sửa sơ đồ
                    </Link>

                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : tpl.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#475569] text-xs font-semibold px-2.5 py-2 cursor-pointer"
                    >
                      {expanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                      Luồng
                    </button>

                    <button
                      type="button"
                      disabled={busyKey === tpl.id}
                      onClick={() => handleDelete(tpl)}
                      className="p-2 rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#DC2626] hover:border-[#FECACA] cursor-pointer"
                      title="Xóa quy trình"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Expandable Handoff Sequence */}
                {expanded && (
                  <div className="ml-7 rounded-lg border border-[#E2E8F0] bg-white p-3.5 space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      Chi tiết chuỗi bàn giao việc tự động ({tpl.edges.length} bước)
                    </p>
                    {tpl.edges.length === 0 ? (
                      <p className="text-xs text-[#64748B]">
                        Quy trình này chưa có dây nối phối hợp nào. Bấm <strong>Sửa sơ đồ</strong> để
                        nối dây.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {tpl.edges.map((edge, idx) => (
                          <div
                            key={edge.id}
                            className="flex flex-wrap items-center gap-2 text-xs text-[#0F172A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md px-3 py-1.5"
                          >
                            <span className="font-mono text-[10px] font-bold text-[#0284C7]">
                              #{idx + 1}
                            </span>
                            <span className="font-semibold">
                              {resolveNodeLabel(edge.fromNodeId, tpl)}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5 text-[#0284C7]" />
                            <span className="rounded-full bg-[#EFF6FF] border border-[#BAE6FD] px-2 py-0.5 text-[10px] font-semibold text-[#0369A1]">
                              {edge.trigger}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5 text-[#0284C7]" />
                            <span className="font-semibold">
                              {resolveNodeLabel(edge.toNodeId, tpl)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
        </>
      )}

      {scopeEditingTpl && (
        <TemplateScopeModal
          templateName={scopeEditingTpl.name}
          connections={connections}
          knowledgeDocs={user.knowledgeDocs.filter((d) => d.kind !== 'agent-custom')}
          initialScope={{
            targetConnectionIds: scopeEditingTpl.targetConnectionIds ?? [],
            docScopeMode:
              scopeEditingTpl.docScopeMode === 'selected' ? 'selected' : 'all-active',
            allowedDocIds: scopeEditingTpl.allowedDocIds ?? [],
            operatingSchedule: scopeEditingTpl.operatingSchedule || '24-7',
          }}
          saving={busyKey === `scope-${scopeEditingTpl.id}`}
          onClose={() => setScopeEditingTpl(null)}
          onSave={(scope) => handleSaveTemplateScope(scopeEditingTpl, scope)}
        />
      )}
    </div>
  );
}
