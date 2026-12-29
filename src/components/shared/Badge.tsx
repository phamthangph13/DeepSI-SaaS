import type { AgentStatus, AgentTier } from '@/data/agents';
import { STATUS_LABELS, TIER_LABELS } from '@/data/agents';

export function TierBadge({ tier }: { tier: AgentTier }) {
  const styles: Record<AgentTier, string> = {
    'free-core': 'bg-[#EFF6FF] text-[#0369A1] border-[#BAE6FD]',
    mythos: 'bg-[#0F172A] text-white border-[#0F172A]',
    custom: 'bg-[#F8FAFC] text-[#334155] border-[#CBD5E1]',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium border ${styles[tier]}`}
    >
      {TIER_LABELS[tier]}
    </span>
  );
}

export function StatusIndicator({ status }: { status: AgentStatus }) {
  const dotColor: Record<AgentStatus, string> = {
    available: 'bg-[#059669]',
    expanding: 'bg-[#0EA5E9]',
    'on-request': 'bg-[#64748B]',
  };

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[#475569]">
      <span className={`h-1.5 w-1.5 rounded-full ${dotColor[status]}`} aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}
