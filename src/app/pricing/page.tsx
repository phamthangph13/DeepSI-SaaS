import type { Metadata } from 'next';
import Link from 'next/link';
import { PricingSection } from '@/components/home/PricingSection';
import { PLAN_COMPARISON_MATRIX } from '@/data/pricing';
import { FAQAccordion } from '@/components/home/FAQAccordion';

export const metadata: Metadata = {
  title: 'Bảng giá Free & Mythos',
  description:
    'So sánh chi tiết 2 gói duy nhất trên DeepSI-SaaS: Free (1B token/tháng) và Mythos (Không giới hạn token với 4 chu kỳ 1T, 3T, 6T, 1N).',
};

export default function PricingPage() {
  return (
    <div className="bg-white">
      <PricingSection />

      {/* Detailed Comparison Matrix */}
      <section className="border-b border-[#E2E8F0] bg-[#F8FAFC] py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mb-8">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
              Ma trận so sánh chi tiết Free vs. Mythos
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#475569]">
              Không chia nhỏ tính năng gây rối. Mọi sự khác biệt giữa hai gói được trình bày minh
              bạch dưới đây.
            </p>
          </div>

          <div className="border border-[#CBD5E1] bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b border-[#CBD5E1] bg-[#EFF6FF]">
                  <th className="p-4 text-xs font-semibold uppercase tracking-wider text-[#0F172A] w-1/4 border-r border-[#E2E8F0]">
                    Tiêu chí
                  </th>
                  <th className="p-4 text-xs font-semibold uppercase tracking-wider text-[#0F172A] w-3/8 border-r border-[#E2E8F0]">
                    Gói Free (1B token/tháng)
                  </th>
                  <th className="p-4 text-xs font-semibold uppercase tracking-wider text-[#0369A1] w-3/8">
                    Gói Mythos (Không giới hạn token)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {PLAN_COMPARISON_MATRIX.map((row, idx) => (
                  <tr key={idx}>
                    <td className="p-4 text-sm font-semibold text-[#0F172A] border-r border-[#E2E8F0] align-top">
                      {row.criterion}
                    </td>
                    <td className="p-4 text-sm text-[#475569] border-r border-[#E2E8F0] align-top leading-relaxed">
                      {row.freeValue}
                    </td>
                    <td className="p-4 text-sm text-[#0F172A] bg-[#EFF6FF]/40 align-top leading-relaxed">
                      {row.mythosValue}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 text-xs text-[#64748B] flex flex-wrap gap-4">
            <Link href="/chinh-sach/fair-use" className="text-[#0369A1] underline">
              Đọc chính sách Fair Use cho Gói Mythos
            </Link>
            <Link href="/chinh-sach/bao-mat" className="text-[#0369A1] underline">
              Xem nguyên tắc bảo mật & phân quyền dữ liệu
            </Link>
          </div>
        </div>
      </section>

      <FAQAccordion />
    </div>
  );
}
