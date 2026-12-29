'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Lock, Search, AlertCircle, Check, Plug, ArrowRight, SlidersHorizontal } from 'lucide-react';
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
      if (d.agents) {
        // Defensive dedupe by agent id
        const seen = new Set<string>();
        const uniqueAgents = (d.agents as DynamicAgentRole[]).filter((a) => {
          if (seen.has(a.id)) return false;
          seen.add(a.id);
          return true;
        });
        setAgents(uniqueAgents);
      }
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

  // 1-tap toggle assigning an agent to any specific connected channel/Fanpage/Shop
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
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0284C7]">
            Bước 2 / 4 · Bật nhân sự &amp; Giao kênh phụ trách
          </p>
          <h2 className="font-serif text-2xl font-semibold text-[#0F172A] mt-0.5">
            Đội ngũ Nhân sự AI ({user.activeAgentIds.length}/{agents.length} đang bật)
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setOnlyActive((v) => !v)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold border cursor-pointer whitespace-nowrap ${
              onlyActive
                ? 'bg-[#EFF6FF] text-[#0284C7] border-[#BAE6FD]'
                : 'bg-white text-[#475569] border-[#CBD5E1]'
            }`}
          >
            {onlyActive ? `Đang bật (${user.activeAgentIds.length})` : 'Chỉ xem đang bật'}
          </button>
          <div className="relative w-44 sm:w-52">
            <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm mã, tên vị trí..."
              className="w-full rounded-lg border border-[#CBD5E1] bg-white pl-8 pr-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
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
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setDeptFilter('all')}
          className={`rounded-md px-2.5 py-1.5 text-xs font-semibold border whitespace-nowrap cursor-pointer ${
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
            className={`rounded-md px-2.5 py-1.5 text-xs font-semibold border whitespace-nowrap cursor-pointer ${
              deptFilter === d.id
                ? 'bg-[#0284C7] text-white border-[#0284C7]'
                : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#EFF6FF]'
            }`}
          >
            {d.shortLabel}
          </button>
        ))}
      </div>

      {/* Compact 3-Column Grid Layout */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-8 text-center text-sm text-[#64748B]">
          Không có vị trí nhân sự AI nào khớp bộ lọc.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filtered.map((agent) => {
            const isActive = user.activeAgentIds.includes(agent.id);
            const isLocked = user.plan === 'free' && agent.tier !== 'free-core';
            const assignedCount = activeConnections.filter((c) =>
              c.assignedAgentIds.includes(agent.id)
            ).length;

            return (
              <div
                key={agent.id}
                className={`rounded-xl border bg-white p-4 flex flex-col justify-between gap-3 transition-colors ${
                  isActive ? 'border-[#7DD3FC]' : 'border-[#CBD5E1] hover:border-[#94A3B8]'
                }`}
              >
                <div className="space-y-2.5">
                  {/* Top Identity Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PixelAgentAvatar
                        agentId={agent.id}
                        active={isActive}
                        shirtColor={agent.pixelShirt}
                        hairColor={agent.pixelHair}
                        size={36}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold text-[#0369A1] bg-[#EFF6FF] border border-[#BAE6FD] px-1.5 py-0.5 rounded">
                            {agent.id}
                          </span>
                          <TierBadge tier={agent.tier} />
                        </div>
                        <p className="text-[10px] text-[#64748B] truncate mt-0.5">
                          {getDepartmentShortLabel(agent.department)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busyId === agent.id}
                      onClick={() => handleToggleAgent(agent.id, isLocked)}
                      className={`inline-flex items-center gap-1 rounded-lg text-[11px] font-semibold px-2.5 py-1.5 border cursor-pointer shrink-0 ${
                        isLocked
                          ? 'border-[#CBD5E1] bg-[#F8FAFC] text-[#64748B] hover:border-[#0284C7]'
                          : isActive
                            ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#FEF2F2] hover:text-[#DC2626] hover:border-[#FECACA]'
                            : 'border-[#0284C7] bg-[#0284C7] hover:bg-[#0369A1] text-white'
                      }`}
                    >
                      {isLocked ? (
                        <>
                          <Lock className="h-3 w-3" />
                          Mythos
                        </>
                      ) : isActive ? (
                        'Đang bật'
                      ) : (
                        'Bật'
                      )}
                    </button>
                  </div>

                  {/* Title + 2-line Summary */}
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-[#0F172A] leading-snug line-clamp-1">
                      {agent.title}
                    </h3>
                    <p className="text-xs text-[#475569] leading-relaxed line-clamp-2">
                      {agent.summary}
                    </p>
                  </div>

                  {/* Specific Channel Account Pills (uses real accountLabel — no duplicate generic names!) */}
                  {isActive && (
                    <div className="pt-1 border-t border-[#F1F5F9] space-y-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Kênh phụ trách ({assignedCount}/{activeConnections.length})
                      </p>
                      {activeConnections.length === 0 ? (
                        <Link
                          href="/workspace/kenh-ket-noi"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284C7] hover:underline"
                        >
                          <Plug className="h-3 w-3" />
                          Kết nối nền tảng →
                        </Link>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {activeConnections.map((conn) => {
                            const assigned = conn.assignedAgentIds.includes(agent.id);
                            const isSavingThis = busyAssignKey === `${conn.id}:${agent.id}`;
                            return (
                              <button
                                key={conn.id}
                                type="button"
                                disabled={isSavingThis}
                                onClick={() => handleToggleChannelForAgent(conn, agent.id)}
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold border cursor-pointer max-w-[155px] transition-colors ${
                                  assigned
                                    ? 'bg-[#0284C7] text-white border-[#0284C7]'
                                    : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] hover:border-[#0284C7] hover:text-[#0284C7]'
                                }`}
                                title={`${conn.platformName}: ${conn.accountLabel}`}
                              >
                                <PlatformLogo
                                  slugOrId={conn.platformName || conn.platformId}
                                  size={14}
                                />
                                <span className="truncate">{conn.accountLabel}</span>
                                {assigned && <Check className="h-2.5 w-2.5 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Compact Card Footer */}
                <div className="pt-2.5 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#64748B]">
                    {isActive ? 'Sẵn sàng trực 24/7' : 'Chưa kích hoạt'}
                  </span>
                  <Link
                    href={`/workspace/nhan-su/${encodeURIComponent(agent.id)}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7] hover:text-[#0369A1]"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    Quyền &amp; Lịch
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Next Step Banner */}
      <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-[#0369A1]">
          <strong>Bước tiếp theo:</strong> Nối các nhân sự thành kịch bản phối hợp &amp; chọn đích
          danh Fanpage/Shop + tài liệu SOP riêng.
        </p>
        <Link
          href="/workspace/phoi-hop"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3.5 py-2 shrink-0 self-start sm:self-auto"
        >
          Mở Bước 3 · Phối hợp
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
