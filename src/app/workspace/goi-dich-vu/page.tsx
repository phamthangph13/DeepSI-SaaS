'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, ArrowRight } from 'lucide-react';
import { FREE_PLAN, MYTHOS_CYCLES, type MythosCycleConfig } from '@/data/pricing';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { useAuthModal } from '@/components/auth/AuthModalContext';

export default function WorkspaceBillingPage() {
  const { user } = useWorkspace();
  const { openCheckoutModal } = useAuthModal();
  const [freeTokenLabel, setFreeTokenLabel] = useState(FREE_PLAN.tokenLimit);
  const [cycles, setCycles] = useState<MythosCycleConfig[]>(MYTHOS_CYCLES);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/admin/pricing');
      if (!active || !res.ok) return;
      const data = await res.json();
      if (data.pricing?.freeMonthlyTokenLabel) {
        setFreeTokenLabel(data.pricing.freeMonthlyTokenLabel);
      }
      if (Array.isArray(data.pricing?.mythosCycles) && data.pricing.mythosCycles.length === 4) {
        setCycles(data.pricing.mythosCycles);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0369A1]">
            GÓI ĐANG SỬ DỤNG
          </p>
          <p className="font-serif text-2xl font-semibold text-[#0F172A] mt-0.5">
            {user.plan === 'mythos'
              ? 'Gói Mythos — Không giới hạn Token'
              : `Gói Free — ${freeTokenLabel}`}
          </p>
          <p className="text-xs text-[#475569] mt-1 font-mono">
            Đã dùng tháng này: {user.tokensUsedThisMonth.toLocaleString('vi-VN')} token
          </p>
        </div>
        {user.plan === 'free' && (
          <button
            type="button"
            onClick={() => openCheckoutModal('6m')}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs sm:text-sm font-semibold px-4 py-2.5 cursor-pointer shrink-0"
          >
            Nâng cấp Mythos quét QR
            <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-xl font-semibold text-[#0F172A]">{FREE_PLAN.name}</h3>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#F8FAFC] border border-[#CBD5E1]">
              0đ / tháng
            </span>
          </div>
          <p className="text-xs font-semibold text-[#0369A1]">{freeTokenLabel}</p>
          <ul className="space-y-2 text-xs sm:text-sm text-[#475569]">
            {FREE_PLAN.highlights.map((h, i) => (
              <li key={i} className="flex items-start gap-2">
                <Check className="h-4 w-4 text-[#0284C7] shrink-0 mt-0.5" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border-2 border-[#0284C7] bg-[#EFF6FF] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-xl font-semibold text-[#0F172A]">Gói Mythos</h3>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#0284C7] text-white">
              Không giới hạn token
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#334155]">
            Mở khóa toàn bộ đội ngũ CSKH &amp; Sales AI (DeepSI-M1), phối hợp đa kênh &amp; IT Support 1-1. Chọn
            chu kỳ để thanh toán quét mã QR tự động:
          </p>
          <div className="grid grid-cols-2 gap-2">
            {cycles.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => openCheckoutModal(c.id)}
                className="rounded-lg border border-[#BAE6FD] bg-white hover:border-[#0284C7] p-3 text-left cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-[#0F172A]">{c.label}</span>
                  {c.badge && (
                    <span className="text-[10px] font-semibold bg-[#E0F2FE] text-[#0369A1] px-1.5 py-0.5 rounded">
                      {c.badge}
                    </span>
                  )}
                </div>
                <p className="text-sm font-bold text-[#0284C7] mt-1">
                  {c.monthlyEquivalentDisplay}/th
                </p>
                <p className="text-[10px] text-[#64748B]">
                  Tổng {c.totalPriceVnd.toLocaleString('vi-VN')}đ
                </p>
              </button>
            ))}
          </div>
          <Link
            href="/chinh-sach/fair-use"
            className="inline-block text-xs text-[#0369A1] underline"
          >
            Xem Chính sách Fair Use (Không giới hạn token) →
          </Link>
        </div>
      </div>
    </div>
  );
}
