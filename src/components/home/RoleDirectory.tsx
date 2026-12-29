'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, PlusCircle } from 'lucide-react';
import {
  DEPARTMENTS,
  type AgentRole,
  type DepartmentId,
  getDepartmentShortLabel,
} from '@/data/agents';
import { DIRECTORY_CONTENT } from '@/data/content';
import { TierBadge } from '@/components/shared/Badge';
import { AgentDrawer } from '@/components/agents/AgentDrawer';
import { trackEvent } from '@/lib/tracking';

export function RoleDirectory() {
  const [agents, setAgents] = useState<AgentRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDept, setSelectedDept] = useState<'all' | DepartmentId>('all');
  const [activeAgent, setActiveAgent] = useState<AgentRole | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/public/catalog');
        if (!active || !res.ok) return;
        const data = await res.json();
        setAgents(Array.isArray(data.agents) ? data.agents : []);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const featured = agents.filter((a) => a.featuredOnHome);
  const displayedAgents =
    selectedDept === 'all'
      ? featured.length > 0
        ? featured
        : agents.slice(0, 9)
      : agents.filter((a) => a.department === selectedDept);

  const handleSelectDept = (dept: 'all' | DepartmentId) => {
    setSelectedDept(dept);
    trackEvent('filter_agent_department', { department: dept });
  };

  const handleOpenAgent = (agent: AgentRole) => {
    setActiveAgent(agent);
    trackEvent('open_agent_drawer', { id: agent.id, slug: agent.slug });
  };

  const tabs: { id: 'all' | DepartmentId; label: string; count: number }[] = [
    {
      id: 'all',
      label: 'Nổi bật đa phòng ban',
      count: featured.length > 0 ? featured.length : Math.min(9, agents.length),
    },
    ...DEPARTMENTS.map((d) => ({
      id: d.id,
      label: d.label,
      count: agents.filter((a) => a.department === d.id).length,
    })),
  ];

  return (
    <section id="danh-ba" className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#0284C7] mb-1.5">
              THƯ VIỆN ĐA PHÒNG BAN ({loading ? '...' : agents.length} VỊ TRÍ)
            </p>
            <h2 className="font-serif text-2xl sm:text-4xl font-semibold text-[#0F172A] tracking-[-0.02em] leading-[1.18]">
              {DIRECTORY_CONTENT.title}
            </h2>
          </div>
          <Link
            href="/nhan-su-ai"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0284C7] hover:underline shrink-0"
          >
            {DIRECTORY_CONTENT.viewAllCta} ({agents.length})
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {/* Clean MongoDB Vertical Tab Layout in White + Light Blue */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 flex lg:flex-col overflow-x-auto lg:overflow-visible no-scrollbar gap-1.5 lg:gap-0 lg:border-l border-[#CBD5E1]">
            {tabs.map((tab) => {
              const isActive = selectedDept === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectDept(tab.id)}
                  className={`flex items-center justify-between gap-3 px-4 py-3 text-left text-xs sm:text-sm font-semibold whitespace-nowrap lg:whitespace-normal transition-colors cursor-pointer rounded-lg lg:rounded-none lg:border-l-4 lg:-ml-[1px] ${
                    isActive
                      ? 'bg-[#EFF6FF] text-[#0369A1] border-[#0284C7]'
                      : 'text-[#475569] hover:text-[#0F172A] hover:bg-white border-transparent'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono text-[11px] px-1.5 py-0.5 rounded ${
                      isActive ? 'bg-[#0284C7] text-white' : 'bg-[#E2E8F0] text-[#475569]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 space-y-4">
            <div className="rounded-xl border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0] overflow-hidden">
              {displayedAgents.map((agent) => (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => handleOpenAgent(agent)}
                  className="w-full text-left px-5 py-3.5 hover:bg-[#EFF6FF] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer group"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#0369A1] bg-[#EFF6FF] border border-[#BAE6FD] px-2 py-0.5 rounded">
                        {agent.id}
                      </span>
                      <span className="text-sm font-semibold text-[#0F172A] group-hover:text-[#0284C7]">
                        {agent.title}
                      </span>
                      <span className="text-xs text-[#64748B]">
                        · {getDepartmentShortLabel(agent.department)}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#475569] line-clamp-1">
                      {agent.summary}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <TierBadge tier={agent.tier} />
                    <span className="text-xs font-semibold text-[#0284C7]">→</span>
                  </div>
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <PlusCircle className="h-5 w-5 text-[#0284C7] shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    {DIRECTORY_CONTENT.customRoleTitle}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#475569]">
                    {DIRECTORY_CONTENT.customRoleDescription}
                  </p>
                </div>
              </div>
              <Link
                href="/trien-khai?type=custom-role"
                onClick={() => trackEvent('click_custom_role_request', { location: 'directory' })}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-4 py-2.5 shrink-0"
              >
                {DIRECTORY_CONTENT.customRoleCta}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      <AgentDrawer agent={activeAgent} onClose={() => setActiveAgent(null)} />
    </section>
  );
}
