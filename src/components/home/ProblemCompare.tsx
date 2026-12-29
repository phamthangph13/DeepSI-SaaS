'use client';

import { useState } from 'react';
import { PROBLEM_CONTENT } from '@/data/content';

const TAB_LABELS = [
  '23h khách hỏi giá',
  'Tin nhắn rải rác',
  'Nhân sự mới & SOP',
  'Ôm đồm vận hành',
  'Ngại AI phức tạp',
];

const IMPACT_METRICS = [
  { metric: '3 giây', caption: 'Tốc độ phản hồi xuyên đêm 24/7' },
  { metric: '1 sổ chung', caption: 'Tự bóc SĐT & nhu cầu vào CRM' },
  { metric: '24/7 SOP', caption: 'Giải đáp nội quy & lịch ca tự động' },
  { metric: '0 sót việc', caption: 'Cảnh báo tồn kho & công nợ sớm' },
  { metric: '1B Token', caption: 'Miễn phí mỗi tháng, không phí ẩn' },
];

export function ProblemCompare() {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = PROBLEM_CONTENT.items[activeIdx] ?? PROBLEM_CONTENT.items[0];
  const stat = IMPACT_METRICS[activeIdx] ?? IMPACT_METRICS[0];

  return (
    <section className="bg-white border-b border-[#E2E8F0]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-10">
        <div className="max-w-3xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#0369A1] mb-2">
            TRƯỚC &amp; SAU KHI BẬT DEEPSI
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#001E2B] tracking-[-0.02em] leading-[1.18]">
            {PROBLEM_CONTENT.title}
          </h2>
          <p className="mt-2.5 text-base text-[#475569]">{PROBLEM_CONTENT.subtitle}</p>
        </div>

        {/* MongoDB-style Horizontal Tab Bar with Active Bottom Accent */}
        <div className="grid grid-cols-2 sm:grid-cols-5 border-b border-[#CBD5E1] gap-2 sm:gap-0">
          {TAB_LABELS.map((label, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`pb-3.5 pt-2 px-2 text-left sm:text-center text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#0EA5E9] text-[#001E2B]'
                    : 'border-transparent text-[#64748B] hover:text-[#001E2B]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* MongoDB Case-Study Split Panel with Oversized Curly Brace Divider */}
        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left: Impact Stat & Bottleneck */}
          <div className="lg:col-span-4 space-y-4">
            <div className="border-b border-[#E2E8F0] pb-4">
              <p className="font-serif text-4xl sm:text-5xl font-semibold text-[#0369A1]">
                {stat.metric}
              </p>
              <p className="mt-1 text-xs font-medium text-[#475569]">{stat.caption}</p>
            </div>
            <div>
              <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#64748B]">
                Nút thắt thủ công
              </span>
              <p className="mt-1 text-base font-bold text-[#001E2B]">{current.beforeTitle}</p>
              <p className="mt-1 text-sm text-[#475569] leading-relaxed">{current.beforeDesc}</p>
            </div>
          </div>

          {/* Center: Oversized Architectural Brace Divider (MongoDB signature) */}
          <div
            className="hidden lg:flex lg:col-span-1 justify-center select-none font-serif text-[120px] leading-none text-[#BAE6FD]"
            aria-hidden="true"
          >
            &#123;
          </div>

          {/* Right: Editorial Solution Pull-Quote */}
          <div className="lg:col-span-7 space-y-4">
            <span className="inline-block rounded-full bg-[#EFF6FF] border border-[#BAE6FD] px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0369A1]">
              {current.afterLabel}
            </span>
            <p className="font-serif text-xl sm:text-2xl lg:text-[26px] font-medium text-[#001E2B] leading-[1.4]">
              &ldquo;{current.afterDesc}&rdquo;
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
              {PROBLEM_CONTENT.items.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  aria-label={`Xem tình huống ${idx + 1}`}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    idx === activeIdx ? 'w-8 bg-[#0EA5E9]' : 'w-2 bg-[#CBD5E1]'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
