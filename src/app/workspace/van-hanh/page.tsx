'use client';

import { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { PixelAgentAvatar } from '@/components/shared/PixelAgentAvatar';
import { PlatformLogo } from '@/components/shared/PlatformLogo';
import type {
  AgentWorkflowTemplate,
  DynamicAgentRole,
  PlatformConnection,
} from '@/lib/cmsStore';

export default function WorkspaceRunTemplatesPage() {
  const [templates, setTemplates] = useState<AgentWorkflowTemplate[]>([]);
  const [agents, setAgents] = useState<DynamicAgentRole[]>([]);
  const [connections, setConnections] = useState<PlatformConnection[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [wfRes, plRes] = await Promise.all([
          fetch('/api/workspace/workflows'),
          fetch('/api/workspace/platforms'),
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
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const setRunning = async (ids: string[], isRunning: boolean, key: string) => {
    if (ids.length === 0) return;
    setBusyKey(key);
    setNotice('');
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
            ? `Đã kích hoạt chạy tự động 24/7 cho ${ids.length} template!`
            : `Đã tạm dừng ${ids.length} template.`
        );
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (tpl: AgentWorkflowTemplate) => {
    if (!window.confirm(`Xóa vĩnh viễn template "${tpl.name}"?`)) return;
    setBusyKey(tpl.id);
    try {
      const res = await fetch(`/api/workspace/workflows?id=${encodeURIComponent(tpl.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
        setSelectedIds((prev) => prev.filter((id) => id !== tpl.id));
        setNotice(`Đã xóa template "${tpl.name}".`);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const runningCount = templates.filter((t) => t.isRunning).length;

  const resolveNodeLabel = (nodeId: string, tpl: AgentWorkflowTemplate) => {
    const node = tpl.nodes.find((n) => n.id === nodeId);
    if (!node) return nodeId;
    if (node.kind === 'platform') {
      const c = connections.find((item) => item.platformId === node.refId);
      return c?.platformName || node.refId;
    }
    const ag = agents.find((item) => item.id === node.refId);
    return ag ? `${ag.id} (${ag.title})` : node.refId;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0284C7]">
            Bước 4 / 4 · Kích hoạt &amp; Giám sát vận hành 24/7
          </p>
          <h2 className="font-serif text-2xl font-semibold text-[#0F172A] mt-0.5">
            Chạy Template Phối hợp ({runningCount}/{templates.length} đang chạy)
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
            Chọn 1 hoặc nhiều template sơ đồ bạn đã thiết kế ở Bước 3 để bật chạy song song 24/7
            hoặc tạm dừng bất cứ lúc nào.
          </p>
        </div>

        <Link
          href="/workspace/phoi-hop"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-4 py-2.5 shrink-0"
        >
          <Plus className="h-4 w-4" />
          Thiết kế template mới
        </Link>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#0369A1]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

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
              Chạy các template đã chọn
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
          <div className="p-8 text-center text-sm text-[#64748B]">Đang tải danh sách template...</div>
        ) : templates.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-[#0F172A]">
              Bạn chưa lưu template sơ đồ phối hợp nào
            </p>
            <p className="text-xs text-[#64748B] max-w-md mx-auto">
              Sang mục <strong>3. Phối hợp Nhân sự AI</strong> để kéo thả, chọn mẫu nhanh và lưu
              template đầu tiên (VD: Kịch bản bán hàng ca đêm), sau đó quay lại đây để bật chạy.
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
                      aria-label={`Chọn template ${tpl.name}`}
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

                      {/* Compact Visual Preview of Platforms & Pixel Staff inside this Template */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {platformNodes.map((pn) => {
                          const c = connections.find((item) => item.platformId === pn.refId);
                          return (
                            <span
                              key={pn.id}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#EFF6FF] border border-[#BAE6FD] pl-1 pr-2 py-0.5 text-[11px] font-semibold text-[#0369A1]"
                            >
                              <PlatformLogo
                                slugOrId={c?.platformName || pn.refId}
                                size={18}
                              />
                              {c?.platformName || pn.refId}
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
                      title="Xóa template"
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
                        Template này chưa có dây nối phối hợp nào. Bấm <strong>Sửa sơ đồ</strong> để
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
    </div>
  );
}
