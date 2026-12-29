'use client';

import { MYTHOS_CYCLES, type BillingCycleId } from '@/data/pricing';
import { trackEvent } from '@/lib/tracking';

interface BillingSwitcherProps {
  value: BillingCycleId;
  onChange: (cycle: BillingCycleId) => void;
}

export function BillingSwitcher({ value, onChange }: BillingSwitcherProps) {
  const handleSelect = (id: BillingCycleId) => {
    onChange(id);
    trackEvent('select_billing_cycle', { cycle: id });
  };

  return (
    <div
      role="tablist"
      aria-label="Chọn chu kỳ thanh toán Mythos"
      className="grid grid-cols-2 sm:inline-grid sm:grid-cols-4 border border-[#CBD5E1] bg-[#F8FAFC] p-1 gap-1 w-full sm:w-auto"
    >
      {MYTHOS_CYCLES.map((cycle) => {
        const isActive = value === cycle.id;
        return (
          <button
            key={cycle.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => handleSelect(cycle.id)}
            className={`relative flex flex-col items-center justify-center px-3 py-2.5 sm:px-4 sm:py-2 text-sm font-medium transition-colors cursor-pointer min-h-[44px] ${
              isActive
                ? 'bg-[#0369A1] text-white'
                : 'bg-transparent text-[#0F172A] hover:bg-[#EFF6FF]'
            }`}
          >
            <span className="whitespace-nowrap">{cycle.label}</span>
            {cycle.badge && (
              <span
                className={`mt-0.5 text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap px-1.5 py-0.2 ${
                  isActive
                    ? 'bg-[#E0F2FE] text-[#0369A1]'
                    : 'bg-[#E0F2FE] text-[#0369A1]'
                }`}
              >
                {cycle.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
