'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, PlusCircle, ArrowRight } from 'lucide-react';
import {
  BUSINESS_MODELS,
  DEPARTMENTS,
  type AgentRole,
  type AgentTier,
  type BusinessModelId,
  type DepartmentId,
  getDepartmentShortLabel,
} from '@/data/agents';
import { DIRECTORY_CONTENT } from '@/data/content';
import { StatusIndicator, TierBadge } from '@/components/shared/Badge';
import { AgentDrawer } from '@/components/agents/AgentDrawer';
import { trackEvent } from '@/lib/tracking';

export function AgentDirectoryClient() {
  const [agents, setAgents] = useState<AgentRole[]>([]);
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState<'all' | DepartmentId>('all');
  const [businessModel, setBusinessModel] = useState<'all' | BusinessModelId>('all');
  const [tier, setTier] = useState<'all' | AgentTier>('all');
  const [activeAgent, setActiveAgent] = useState<AgentRole | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/public/catalog');
      if (!active || !res.ok) return;
      const data = await res.json();
      setAgents(Array.isArray(data.agents) ? data.agents : []);
    })();
    return () => {
      active = false;
    };
  }, []);

  const filteredAgents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return agents.filter((agent) => {
      if (department !== 'all' && agent.department !== department) return false;
      if (businessModel !== 'all' && !agent.businessModels.includes(businessModel)) return false;
      if (tier !== 'all' && agent.tier !== tier) return false;
      if (!q) return true;
      const haystack = `${agent.id} ${agent.title} ${agent.summary} ${agent.tasks.join(' ')}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [agents, query, department, businessModel, tier]);

  const handleOpenAgent = (agent: AgentRole) => {
    setActiveAgent(agent);
    trackEvent('open_agent_drawer', { id: agent.id, slug: agent.slug, source: 'directory-page' });
  };

  return (
    <div className="space-y-6">
      {/* Search + Multi-filter Bar */}
      <div className="border border-[#CBD5E1] bg-[#F8FAFC] p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Search Input */}
          <div className="lg:col-span-5 relative">
            <Search className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Tìm theo từ khóa: "lọc CV", "tồn kho", "công nợ", "chốt đơn"...'
              className="w-full border border-[#CBD5E1] bg-white pl-9 pr-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0369A1] focus:outline-none"
            />
          </div>

          {/* Business Model Filter */}
          <div className="lg:col-span-4">
            <select
              aria-label="Lọc theo mô hình kinh doanh"
              value={businessModel}
              onChange={(e) => setBusinessModel(e.target.value as 'all' | BusinessModelId)}
              className="w-full border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
            >
              <option value="all">Tất cả quy mô kinh doanh</option>
              {BUSINESS_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {/* Tier Filter */}
          <div className="lg:col-span-3">
            <select
              aria-label="Lọc theo gói dịch vụ"
              value={tier}
              onChange={(e) => setTier(e.target.value as 'all' | AgentTier)}
              className="w-full border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
            >
              <option value="all">Tất cả gói (Free & Mythos)</option>
              <option value="free-core">Có trong Free & Mythos</option>
              <option value="mythos">Gói Mythos mở rộng</option>
              <option value="custom">Thiết kế riêng</option>
            </select>
          </div>
        </div>

        {/* Department Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
          <button
            type="button"
            onClick={() => {
              setDepartment('all');
              trackEvent('filter_agent_department', { department: 'all', source: 'directory-page' });
            }}
            className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap border cursor-pointer ${
              department === 'all'
                ? 'bg-[#0369A1] text-white border-[#0369A1]'
                : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#EFF6FF]'
            }`}
          >
            Tất cả khối ({agents.length})
          </button>
          {DEPARTMENTS.map((dept) => (
            <button
              key={dept.id}
              type="button"
              onClick={() => {
                setDepartment(dept.id);
                trackEvent('filter_agent_department', { department: dept.id, source: 'directory-page' });
              }}
              className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap border cursor-pointer ${
                department === dept.id
                  ? 'bg-[#0369A1] text-white border-[#0369A1]'
                  : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#EFF6FF]'
              }`}
            >
              {dept.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-xs text-[#64748B]">
        <span>
          Hiển thị <strong className="text-[#0F172A]">{filteredAgents.length}</strong> / {agents.length} vị trí nhân sự AI
        </span>
        {(query || department !== 'all' || businessModel !== 'all' || tier !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setDepartment('all');
              setBusinessModel('all');
              setTier('all');
            }}
            className="text-[#0369A1] font-medium hover:underline cursor-pointer"
          >
            Xóa bộ lọc
          </button>
        )}
      </div>

      {/* Results Table */}
      {filteredAgents.length === 0 ? (
        <div className="border border-[#CBD5E1] bg-white p-8 text-center space-y-3">
          <p className="text-sm font-medium text-[#0F172A]">
            Không tìm thấy vị trí phù hợp với bộ lọc hiện tại.
          </p>
          <p className="text-xs text-[#64748B]">
            Bạn có thể gửi mô tả đầu việc đặc thù để đội ngũ IT Support dựng riêng một vị trí AI cho bạn.
          </p>
          <Link
            href="/trien-khai?type=custom-role"
            className="inline-flex items-center gap-2 bg-[#0369A1] text-white text-xs font-semibold px-4 py-2.5"
          >
            Đặt IT dựng vị trí riêng
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : (
        <div className="border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0]">
          {filteredAgents.map((agent) => (
            <div
              key={agent.id}
              className="p-4 sm:px-5 sm:py-4 hover:bg-[#EFF6FF] transition-colors grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-start md:items-center"
            >
              <div className="md:col-span-4 space-y-1">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#0369A1] bg-[#EFF6FF] border border-[#BAE6FD] px-2 py-0.5 shrink-0">
                    {agent.id}
                  </span>
                  <Link
                    href={`/nhan-su-ai/${agent.slug}`}
                    className="text-sm font-semibold text-[#0F172A] hover:text-[#0369A1]"
                  >
                    {agent.title}
                  </Link>
                </div>
                <div className="flex items-center gap-3 md:hidden">
                  <span className="text-xs text-[#64748B]">
                    {getDepartmentShortLabel(agent.department)}
                  </span>
                  <StatusIndicator status={agent.status} />
                </div>
              </div>

              <div className="hidden md:block md:col-span-2 space-y-1">
                <p className="text-xs font-medium text-[#475569]">
                  {getDepartmentShortLabel(agent.department)}
                </p>
                <StatusIndicator status={agent.status} />
              </div>

              <div className="md:col-span-4 text-xs sm:text-sm text-[#475569]">
                {agent.summary}
              </div>

              <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-2">
                <TierBadge tier={agent.tier} />
                <button
                  type="button"
                  onClick={() => handleOpenAgent(agent)}
                  className="text-xs font-semibold text-[#0369A1] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Xem nhanh
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Custom Role Banner */}
      <div className="border border-[#BAE6FD] bg-[#EFF6FF] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <PlusCircle className="h-5 w-5 text-[#0369A1] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">
              Đặt thiết kế vị trí AI riêng theo quy trình ngành
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              {DIRECTORY_CONTENT.customRoleDescription}
            </p>
          </div>
        </div>
        <Link
          href="/trien-khai?type=custom-role"
          onClick={() => trackEvent('click_custom_role_request', { source: 'directory-banner' })}
          className="inline-flex items-center justify-center gap-2 bg-[#0369A1] hover:bg-[#075985] text-white text-sm font-semibold px-5 py-3 shrink-0"
        >
          {DIRECTORY_CONTENT.customRoleCta}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <AgentDrawer agent={activeAgent} onClose={() => setActiveAgent(null)} />
    </div>
  );
}
