'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, ArrowRight } from 'lucide-react';
import {
  FREE_PLAN,
  MYTHOS_CYCLES,
  type BillingCycleId,
  type MythosCycleConfig,
} from '@/data/pricing';
import { PRICING_CONTENT } from '@/data/content';
import { BillingSwitcher } from '@/components/shared/BillingSwitcher';
import { trackEvent } from '@/lib/tracking';
import { useAuthModal } from '@/components/auth/AuthModalContext';

export function PricingSection() {
  const [cycle, setCycle] = useState<BillingCycleId>('6m');
  const [cycles, setCycles] = useState<MythosCycleConfig[]>(MYTHOS_CYCLES);
  const [freeTokenLabel, setFreeTokenLabel] = useState<string>(FREE_PLAN.tokenLimit);
  const { openAuthModal, openCheckoutModal } = useAuthModal();

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/public/catalog');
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

  const activeCycle = cycles.find((c) => c.id === cycle) ?? cycles[2] ?? MYTHOS_CYCLES[2];

  return (
    <section id="bang-gia" className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#0284C7] mb-1.5">
              BẢNG GIÁ TỐI GIẢN — FREE &amp; MYTHOS
            </p>
            <h2 className="font-serif text-2xl sm:text-4xl font-semibold text-[#0F172A] tracking-[-0.02em] leading-[1.18]">
              {PRICING_CONTENT.title}
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#475569] leading-relaxed">
              {PRICING_CONTENT.subtitle}
            </p>
          </div>
          <BillingSwitcher value={cycle} onChange={setCycle} />
        </div>

        {/* 2 Clean Cards: White Free vs Soft Light Blue Mythos */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-[#0F172A]">
                    {FREE_PLAN.name}
                  </h3>
                  <p className="text-sm text-[#475569] mt-0.5">{FREE_PLAN.tagline}</p>
                </div>
                <span className="rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1 text-xs font-semibold text-[#0F172A]">
                  {freeTokenLabel}
                </span>
              </div>

              <div className="py-5 border-b border-[#E2E8F0]">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-serif text-4xl font-semibold text-[#0F172A]">
                    {FREE_PLAN.priceDisplay}
                  </span>
                  <span className="text-sm text-[#64748B]">{FREE_PLAN.periodDisplay}</span>
                </div>
                <p className="mt-1 text-xs text-[#64748B]">
                  Đăng ký bằng Email &amp; xác minh OTP là sử dụng ngay.
                </p>
              </div>

              <ul className="py-5 space-y-2.5">
                {FREE_PLAN.highlights.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm text-[#334155]">
                    <Check className="h-4 w-4 text-[#0284C7] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-3">
              <button
                type="button"
                onClick={() => {
                  trackEvent('click_cta_free', { location: 'pricing-card' });
                  openAuthModal({ mode: 'register', plan: 'free' });
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#EFF6FF] text-[#0F172A] font-semibold text-sm px-5 py-3 transition-colors cursor-pointer"
              >
                {FREE_PLAN.ctaLabel}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="rounded-2xl border-2 border-[#0284C7] bg-[#EFF6FF] p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#BAE6FD]">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif text-2xl font-semibold text-[#0F172A]">Gói Mythos</h3>
                    {activeCycle.badge && (
                      <span className="rounded-full bg-[#0284C7] text-white text-[11px] font-semibold px-2.5 py-0.5">
                        {activeCycle.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[#475569] mt-0.5">{activeCycle.description}</p>
                </div>
                <span className="rounded-full border border-[#0284C7] bg-white px-3 py-1 text-xs font-semibold text-[#0369A1] whitespace-nowrap">
                  Không giới hạn token
                </span>
              </div>

              <div className="py-5 border-b border-[#BAE6FD]">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="font-serif text-3xl sm:text-4xl font-semibold text-[#0F172A]">
                      {activeCycle.monthlyEquivalentDisplay}
                    </span>
                    <span className="text-sm text-[#475569] ml-1.5">/ tháng (quy đổi)</span>
                  </div>
                  <span className="rounded-md text-xs font-semibold text-[#0369A1] bg-white border border-[#BAE6FD] px-2.5 py-1">
                    {activeCycle.discountNote}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#475569]">{activeCycle.totalPaymentDisplay}</p>
              </div>

              <ul className="py-5 space-y-2.5">
                <li className="flex items-start gap-2.5 text-sm text-[#0F172A]">
                  <Check className="h-4 w-4 text-[#0284C7] shrink-0 mt-0.5" />
                  <span>
                    <strong>Không giới hạn token</strong> (áp dụng{' '}
                    <Link href="/chinh-sach/fair-use" className="underline text-[#0284C7]">
                      Fair Use Policy
                    </Link>
                    ).
                  </span>
                </li>
                <li className="flex items-start gap-2.5 text-sm text-[#0F172A]">
                  <Check className="h-4 w-4 text-[#0284C7] shrink-0 mt-0.5" />
                  <span>{activeCycle.roleScopeNote}</span>
                </li>
                <li className="flex items-start gap-2.5 text-sm text-[#0F172A]">
                  <Check className="h-4 w-4 text-[#0284C7] shrink-0 mt-0.5" />
                  <span>
                    <strong>IT Support ({activeCycle.label}):</strong>{' '}
                    {activeCycle.itSupportBenefit}
                  </span>
                </li>
                <li className="flex items-start gap-2.5 text-sm text-[#0F172A]">
                  <Check className="h-4 w-4 text-[#0284C7] shrink-0 mt-0.5" />
                  <span>Ưu tiên model suy luận mạnh hơn &amp; băng thông giờ cao điểm.</span>
                </li>
                <li className="flex items-start gap-2.5 text-sm text-[#0F172A]">
                  <Check className="h-4 w-4 text-[#0284C7] shrink-0 mt-0.5" />
                  <span>Phân quyền chi tiết theo vai trò (HR, lương, hồ sơ) + nhật ký thao tác.</span>
                </li>
              </ul>
            </div>

            <div className="pt-3">
              <button
                type="button"
                onClick={() => openCheckoutModal(cycle)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold text-sm px-5 py-3 transition-colors cursor-pointer"
              >
                Mua gói Mythos ({activeCycle.label}) — Quét mã QR
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
          <span>
            Chính sách không giới hạn token đi kèm kiểm soát chống spam bot tự động.
          </span>
          <Link href="/chinh-sach/fair-use" className="text-[#0284C7] font-semibold hover:underline">
            {PRICING_CONTENT.fairUseLinkText} →
          </Link>
        </div>
      </div>
    </section>
  );
}
