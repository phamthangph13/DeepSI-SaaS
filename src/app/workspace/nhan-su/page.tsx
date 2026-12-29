'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Lock, Search, AlertCircle, Check, Plug, ArrowRight } from 'lucide-react';
import { DEPARTMENTS, getDepartmentShortLabel, type DepartmentId } from '@/data/agents';
import { TierBadge } from '@/components/shared/Badge';
import { PixelAgentAvatar } from '@/components/shared/PixelAgentAvatar';
import { PlatformLogo } from '@/components/shared/PlatformLogo';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { useAuthModal } from '@/components/auth/AuthModalContext';
import type { DynamicAgentRole, PlatformConnection } from '@/lib/cmsStore';

export default function WorkspaceAgentsPage() {
  const { user, setUser } = useWorkspace();
  const { openCheckoutModal } = useAuthModal();
  const [agents, setAgents] = useState<DynamicAgentRole[]>([]);
  const [connections, setConnections] = useState<PlatformConnection[]>([]);
  const [deptFilter, setDeptFilter] = useState<'all' | DepartmentId>('all');
  const [onlyActive, setOnlyActive] = useState(false);
  const [query, setQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAssignKey, setBusyAssignKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/workspace/platforms');
      if (!active || !res.ok) return;
      const d = await res.json();
      if (d.agents) setAgents(d.agents);
      if (d.connections) setConnections(d.connections);
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleToggleAgent = async (agentId: string, locked: boolean) => {
    if (locked) {
      openCheckoutModal('6m');
      return;
    }
    setBusyId(agentId);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/workspace/state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle-agent', agentId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Không thể thay đổi trạng thái vị trí.');
      } else if (data.user) {
        setUser(data.user);
      }
    } finally {
      setBusyId(null);
    }
  };

  // 1-tap toggle assigning an agent to any connected platform (1 agent -> 1 or many platforms)
  const handleToggleChannelForAgent = async (conn: PlatformConnection, agentId: string) => {
    const key = `${conn.id}:${agentId}`;
    setBusyAssignKey(key);
    setErrorMsg(null);
    try {
      const has = conn.assignedAgentIds.includes(agentId);
      const nextIds = has
        ? conn.assignedAgentIds.filter((id) => id !== agentId)
        : [...conn.assignedAgentIds, agentId];

      const res = await fetch('/api/workspace/platforms', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connectionId: conn.id,
          assignedAgentIds: nextIds,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setConnections((prev) => prev.map((c) => (c.id === conn.id ? data.connection : c)));
      }
    } finally {
      setBusyAssignKey(null);
    }
  };

  const activeConnections = connections.filter((c) => c.status === 'connected');

  const filtered = agents.filter((a) => {
    if (onlyActive && !user.activeAgentIds.includes(a.id)) return false;
    if (deptFilter !== 'all' && a.department !== deptFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${a.id} ${a.title} ${a.summary}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0284C7]">
            Bước 2 / 4 · Bật nhân sự &amp; Giao kênh phụ trách
          </p>
          <h2 className="font-serif text-2xl font-semibold text-[#0F172A] mt-0.5">
            Đội ngũ Nhân sự AI ({user.activeAgentIds.length}/{agents.length} đang bật)
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
            Bật vị trí cần dùng rồi tích chọn 1 hoặc nhiều nền tảng để nhân sự Pixel tự động trực
            ca 24/7.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setOnlyActive((v) => !v)}
            className={`rounded-lg px-3 py-2 text-xs font-semibold border cursor-pointer whitespace-nowrap ${
              onlyActive
                ? 'bg-[#EFF6FF] text-[#0284C7] border-[#BAE6FD]'
                : 'bg-white text-[#475569] border-[#CBD5E1]'
            }`}
          >
            {onlyActive ? `Đang bật (${user.activeAgentIds.length})` : 'Lọc đang bật'}
          </button>
          <div className="relative w-48 sm:w-56">
            <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm mã, tên vị trí..."
              className="w-full rounded-lg border border-[#CBD5E1] bg-white pl-8 pr-3 py-2 text-xs text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 flex items-center justify-between gap-3 text-xs text-[#991B1B]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <Link href="/workspace/goi-dich-vu" className="font-semibold underline shrink-0">
            Nâng cấp Mythos →
          </Link>
        </div>
      )}

      {/* Compact Department Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setDeptFilter('all')}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold border whitespace-nowrap cursor-pointer ${
            deptFilter === 'all'
              ? 'bg-[#0284C7] text-white border-[#0284C7]'
              : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#EFF6FF]'
          }`}
        >
          Tất cả ({agents.length})
        </button>
        {DEPARTMENTS.map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => setDeptFilter(d.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold border whitespace-nowrap cursor-pointer ${
              deptFilter === d.id
                ? 'bg-[#0284C7] text-white border-[#0284C7]'
                : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#EFF6FF]'
            }`}
          >
            {d.shortLabel}
          </button>
        ))}
      </div>

      {/* Pixel Agent List with 1-Tap Channel Pills */}
      <div className="rounded-xl border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            Không có vị trí nhân sự AI nào khớp bộ lọc.
          </div>
        ) : (
          filtered.map((agent) => {
            const isActive = user.activeAgentIds.includes(agent.id);
            const isLocked = user.plan === 'free' && agent.tier !== 'free-core';

            return (
              <div
                key={agent.id}
                className="p-4 sm:px-5 space-y-3 hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <PixelAgentAvatar
                      agentId={agent.id}
                      active={isActive}
                      shirtColor={agent.pixelShirt}
                      hairColor={agent.pixelHair}
                      size={44}
                    />
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#0369A1] bg-[#EFF6FF] border border-[#BAE6FD] px-1.5 py-0.5 rounded">
                          {agent.id}
                        </span>
                        <span className="text-sm font-semibold text-[#0F172A]">{agent.title}</span>
                        <span className="text-xs text-[#64748B]">
                          · {getDepartmentShortLabel(agent.department)}
                        </span>
                        <TierBadge tier={agent.tier} />
                      </div>
                      <p className="text-xs text-[#475569]">{agent.summary}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      href={`/workspace/nhan-su/${encodeURIComponent(agent.id)}`}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#CBD5E1] bg-white hover:border-[#0284C7] text-[#0284C7] text-xs font-semibold px-3 py-2"
                    >
                      Quyền &amp; Lịch
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      disabled={busyId === agent.id}
                      onClick={() => handleToggleAgent(agent.id, isLocked)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold px-3.5 py-2 border cursor-pointer shrink-0 ${
                        isLocked
                          ? 'border-[#CBD5E1] bg-[#F8FAFC] text-[#64748B] hover:border-[#0284C7]'
                          : isActive
                            ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#FEF2F2] hover:text-[#DC2626] hover:border-[#FECACA]'
                            : 'border-[#0284C7] bg-[#0284C7] hover:bg-[#0369A1] text-white'
                      }`}
                    >
                      {isLocked ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Mở với Mythos
                        </>
                      ) : isActive ? (
                        'Đang bật'
                      ) : (
                        'Bật vị trí'
                      )}
                    </button>
                  </div>
                </div>

                {/* 1-Tap Multi-Platform Assignment Bar (only shown when agent is enabled) */}
                {isActive && (
                  <div className="sm:pl-[58px] flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-[#64748B] mr-1">
                      Kênh phụ trách:
                    </span>
                    {activeConnections.length === 0 ? (
                      <Link
                        href="/workspace/kenh-ket-noi"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284C7] hover:underline"
                      >
                        <Plug className="h-3 w-3" />
                        Chưa nối nền tảng nào → Kết nối 1-Click
                      </Link>
                    ) : (
                      activeConnections.map((conn) => {
                        const assigned = conn.assignedAgentIds.includes(agent.id);
                        const isSavingThis = busyAssignKey === `${conn.id}:${agent.id}`;
                        return (
                          <button
                            key={conn.id}
                            type="button"
                            disabled={isSavingThis}
                            onClick={() => handleToggleChannelForAgent(conn, agent.id)}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold border cursor-pointer transition-colors ${
                              assigned
                                ? 'bg-[#0284C7] text-white border-[#0284C7]'
                                : 'bg-white text-[#475569] border-[#CBD5E1] hover:border-[#0284C7] hover:text-[#0284C7]'
                            }`}
                            title={
                              assigned
                                ? `Bấm để gỡ khỏi ${conn.platformName}`
                                : `Bấm để giao thêm kênh ${conn.platformName}`
                            }
                          >
                            <PlatformLogo slugOrId={conn.platformName || conn.platformId} size={16} />
                            <span>{conn.platformName}</span>
                            {assigned && <Check className="h-3 w-3" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Next Step Banner */}
      <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-[#0369A1]">
          <strong>Bước tiếp theo:</strong> Muốn nhân sự AI tự bàn giao việc cho nhau (VD: Trực chat
          → Nhập CRM → Bám lead → Báo cáo)?
        </p>
        <Link
          href="/workspace/phoi-hop"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3.5 py-2 shrink-0 self-start sm:self-auto"
        >
          Mở Phối hợp Nhân sự AI
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
