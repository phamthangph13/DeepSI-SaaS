'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { X, ArrowRight, ShieldCheck, Check } from 'lucide-react';
import { type AgentRole, getDepartmentLabel } from '@/data/agents';
import { StatusIndicator, TierBadge } from '@/components/shared/Badge';
import { trackEvent } from '@/lib/tracking';
import { useAuthModal } from '@/components/auth/AuthModalContext';

interface AgentDrawerProps {
  agent: AgentRole | null;
  onClose: () => void;
}

export function AgentDrawer({ agent, onClose }: AgentDrawerProps) {
  const { openAuthModal } = useAuthModal();
  useEffect(() => {
    if (!agent) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [agent, onClose]);

  if (!agent) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end items-end md:items-stretch bg-[#0F172A]/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-agent-title"
      onClick={onClose}
    >
      <div
        className="w-full md:w-[520px] max-h-[88vh] md:max-h-full bg-white border-t md:border-t-0 md:border-l border-[#CBD5E1] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="font-mono text-xs font-semibold text-[#0369A1] bg-[#E0F2FE] px-2 py-0.5">
                {agent.id}
              </span>
              <span className="text-xs font-medium text-[#475569]">
                {getDepartmentLabel(agent.department)}
              </span>
              <TierBadge tier={agent.tier} />
            </div>
            <h3 id="drawer-agent-title" className="text-lg font-semibold text-[#0F172A]">
              {agent.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết vị trí"
            className="p-2 border border-[#E2E8F0] bg-white text-[#475569] hover:text-[#0F172A] hover:border-[#CBD5E1] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          <div className="flex items-center justify-between text-xs pb-3 border-b border-[#E2E8F0]">
            <StatusIndicator status={agent.status} />
            <span className="text-[#64748B]">Vận hành 24/7 theo tài liệu riêng</span>
          </div>

          <p className="text-sm text-[#334155] leading-relaxed">{agent.summary}</p>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0F172A] mb-2.5">
              Đầu việc đảm nhiệm hằng ngày
            </h4>
            <ul className="space-y-2">
              {agent.tasks.map((task, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-sm text-[#334155]">
                  <Check className="h-4 w-4 text-[#0369A1] shrink-0 mt-0.5" />
                  <span>{task}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0F172A] mb-2.5">
              Dữ liệu bạn cần nạp
            </h4>
            <div className="flex flex-wrap gap-2">
              {agent.inputsNeeded.map((input, idx) => (
                <span
                  key={idx}
                  className="text-xs bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-1.5 text-[#334155]"
                >
                  {input}
                </span>
              ))}
            </div>
          </div>

          {agent.humanApprovalNote && (
            <div className="border border-[#BAE6FD] bg-[#EFF6FF] p-3.5 flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#0369A1] shrink-0 mt-0.5" />
              <div className="text-xs text-[#0F172A] leading-relaxed">
                <span className="font-semibold">Ranh giới con người kiểm soát: </span>
                {agent.humanApprovalNote}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={() => {
              trackEvent('click_agent_detail_cta', { slug: agent.slug, source: 'drawer' });
              onClose();
              openAuthModal({
                mode: 'register',
                plan: agent.tier === 'mythos' ? 'mythos' : 'free',
                agentSlug: agent.slug,
              });
            }}
            className="flex-1 inline-flex items-center justify-center gap-2 bg-[#0369A1] hover:bg-[#075985] text-white text-sm font-semibold px-4 py-2.5 transition-colors cursor-pointer"
          >
            Bật vị trí này ngay
            <ArrowRight className="h-4 w-4" />
          </button>
          <Link
            href={`/nhan-su-ai/${agent.slug}`}
            className="inline-flex items-center justify-center border border-[#CBD5E1] bg-white hover:bg-[#EFF6FF] text-[#0F172A] text-sm font-medium px-4 py-2.5 transition-colors"
          >
            Xem trang chi tiết
          </Link>
        </div>
      </div>
    </div>
  );
}
