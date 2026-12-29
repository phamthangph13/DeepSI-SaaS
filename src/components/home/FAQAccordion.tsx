'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { FAQ_ITEMS } from '@/data/faq';

export function FAQAccordion() {
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

  return (
    <section id="faq" className="border-b border-[#E2E8F0] bg-white">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0369A1] mb-2">
            CÂU HỎI THƯỜNG GẶP
          </p>
          <h2 className="font-serif text-2xl sm:text-4xl font-semibold text-[#001E2B] tracking-[-0.02em] leading-[1.2]">
            Giải đáp nhanh trước khi triển khai
          </h2>
        </div>

        <div className="rounded-xl overflow-hidden border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0]">
          {FAQ_ITEMS.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div key={item.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#EFF6FF] transition-colors cursor-pointer"
                >
                  <span className="text-sm sm:text-base font-semibold text-[#0F172A]">
                    {item.question}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-[#475569] shrink-0 transition-transform ${
                      isOpen ? 'rotate-180 text-[#0369A1]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-5 pt-1 text-sm text-[#475569] leading-relaxed border-t border-[#F1F5F9]">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
