'use client';

import { useSearchParams } from 'next/navigation';
import { LeadForm, type LeadInterestType } from '@/components/shared/LeadForm';
import type { BillingCycleId } from '@/data/pricing';
import { IT_SUPPORT_CONTENT } from '@/data/content';
import { siteConfig } from '@/data/siteConfig';

function parseInterestType(raw: string | null): LeadInterestType {
  if (raw === 'mythos' || raw === 'custom-role' || raw === 'it-support' || raw === 'free') {
    return raw;
  }
  return 'it-support';
}

function parseBillingCycle(raw: string | null): BillingCycleId {
  if (raw === '1m' || raw === '3m' || raw === '6m' || raw === '1y') {
    return raw;
  }
  return '6m';
}

export function TrienKhaiClient() {
  const searchParams = useSearchParams();
  const interestType = parseInterestType(searchParams.get('type'));
  const billingCycle = parseBillingCycle(searchParams.get('cycle'));
  const agentSlug = searchParams.get('agent') ?? '';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
      {/* Left: Context & IT Support Process */}
      <div className="lg:col-span-5 space-y-6">
        <div className="border-b border-[#E2E8F0] pb-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0369A1] mb-2">
            TRIỂN KHAI CÙNG IT SUPPORT DEEPSI
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
            {interestType === 'custom-role'
              ? 'Đặt thiết kế vị trí AI riêng theo ngành'
              : 'Đặt lịch triển khai & bàn giao 1-1'}
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-[#475569] leading-relaxed">
            Bạn không cần biết kỹ thuật hay API. Hãy cho chúng tôi biết ngành hàng và đầu việc đang
            tốn thời gian nhất — đội ngũ IT Support sẽ đồng hành từ bước nạp tài liệu đến khi chạy
            ổn định 24/7.
          </p>
        </div>

        <div className="border border-[#CBD5E1] bg-[#F8FAFC] divide-y divide-[#E2E8F0]">
          {IT_SUPPORT_CONTENT.steps.map((s) => (
            <div key={s.step} className="p-4 flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-[#0369A1] bg-[#EFF6FF] border border-[#BAE6FD] px-2 py-0.5 shrink-0">
                {s.step}
              </span>
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">{s.title}</p>
                <p className="mt-0.5 text-xs text-[#475569] leading-relaxed">{s.description}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="border border-[#E2E8F0] p-4 text-xs text-[#475569] space-y-1.5">
          <p className="font-semibold text-[#0F172A]">Kênh hỗ trợ trực tiếp:</p>
          <p>Hotline: {siteConfig.contact.hotline}</p>
          <p>Email: {siteConfig.contact.email}</p>
        </div>
      </div>

      {/* Right: Pre-filled Lead Form */}
      <div className="lg:col-span-7">
        <LeadForm
          key={`${interestType}-${billingCycle}-${agentSlug}`}
          defaultInterestType={interestType}
          defaultBillingCycle={billingCycle}
          defaultAgentSlug={agentSlug}
          heading="Thông tin đăng ký & bối cảnh triển khai"
          subheading="Điền thông tin ngắn gọn bên dưới để đội ngũ kỹ thuật chuẩn bị trước kịch bản phù hợp."
        />
      </div>
    </div>
  );
}
