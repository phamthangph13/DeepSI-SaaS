import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, ShieldCheck } from 'lucide-react';
import {
  AGENTS,
  BUSINESS_MODELS,
  getAgentBySlug,
  getDepartmentLabel,
} from '@/data/agents';
import { FREE_PLAN, MYTHOS_CYCLES } from '@/data/pricing';
import { StatusIndicator, TierBadge } from '@/components/shared/Badge';
import { LeadForm } from '@/components/shared/LeadForm';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return AGENTS.map((agent) => ({ slug: agent.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const agent = getAgentBySlug(slug);
  if (!agent) {
    return { title: 'Không tìm thấy vị trí AI' };
  }
  return {
    title: `${agent.id} · ${agent.title}`,
    description: agent.summary,
  };
}

export default async function AgentDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const agent = getAgentBySlug(slug);

  if (!agent) {
    notFound();
  }

  const relatedAgents = (agent.relatedSlugs ?? [])
    .map((s) => getAgentBySlug(s))
    .filter((a): a is NonNullable<typeof a> => Boolean(a));

  const recommendedInterest = agent.tier === 'custom' ? 'custom-role' : agent.tier === 'mythos' ? 'mythos' : 'free';

  return (
    <div className="bg-white py-10 sm:py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-10">
        {/* Breadcrumb */}
        <div>
          <Link
            href="/nhan-su-ai"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0369A1] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại danh bạ vị trí AI
          </Link>
        </div>

        {/* Main 2-column layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left: Role Details */}
          <div className="lg:col-span-7 space-y-8">
            <div className="border-b border-[#E2E8F0] pb-6 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-[#0369A1] bg-[#EFF6FF] border border-[#BAE6FD] px-2.5 py-1">
                  {agent.id}
                </span>
                <span className="text-xs font-medium text-[#475569]">
                  {getDepartmentLabel(agent.department)}
                </span>
                <TierBadge tier={agent.tier} />
                <StatusIndicator status={agent.status} />
              </div>

              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-[#0F172A] tracking-tight">
                {agent.title}
              </h1>

              <p className="text-base text-[#475569] leading-relaxed">{agent.summary}</p>
            </div>

            {/* Tasks */}
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#0F172A] mb-3">
                Đầu việc đảm nhiệm hằng ngày
              </h2>
              <div className="border border-[#CBD5E1] divide-y divide-[#E2E8F0]">
                {agent.tasks.map((task, idx) => (
                  <div key={idx} className="p-4 flex items-start gap-3">
                    <Check className="h-4 w-4 text-[#0369A1] shrink-0 mt-0.5" />
                    <span className="text-sm text-[#0F172A] leading-relaxed">{task}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Inputs needed */}
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#0F172A] mb-3">
                Dữ liệu khách hàng cần nạp
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {agent.inputsNeeded.map((input, idx) => (
                  <div
                    key={idx}
                    className="border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-sm text-[#334155]"
                  >
                    {input}
                  </div>
                ))}
              </div>
            </div>

            {/* Human Approval Note */}
            {agent.humanApprovalNote && (
              <div className="border border-[#BAE6FD] bg-[#EFF6FF] p-4 flex items-start gap-3">
                <ShieldCheck className="h-5 w-5 text-[#0369A1] shrink-0 mt-0.5" />
                <div className="text-sm text-[#0F172A] leading-relaxed">
                  <strong className="font-semibold">Nguyên tắc con người kiểm soát: </strong>
                  {agent.humanApprovalNote}
                </div>
              </div>
            )}

            {/* Business models */}
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#0F172A] mb-3">
                Phù hợp với mô hình
              </h2>
              <div className="flex flex-wrap gap-2">
                {agent.businessModels.map((mId) => {
                  const m = BUSINESS_MODELS.find((x) => x.id === mId);
                  return (
                    <span
                      key={mId}
                      className="border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A]"
                    >
                      {m?.label ?? mId}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Related Roles */}
            {relatedAgents.length > 0 && (
              <div className="pt-4 border-t border-[#E2E8F0]">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-[#0F172A] mb-3">
                  Các vị trí nên bật phối hợp cùng
                </h2>
                <div className="border border-[#CBD5E1] divide-y divide-[#E2E8F0]">
                  {relatedAgents.map((rel) => (
                    <Link
                      key={rel.id}
                      href={`/nhan-su-ai/${rel.slug}`}
                      className="p-4 flex items-center justify-between gap-3 hover:bg-[#EFF6FF] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-xs font-semibold text-[#0369A1] bg-[#EFF6FF] border border-[#BAE6FD] px-2 py-0.5 shrink-0">
                          {rel.id}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0F172A] truncate">{rel.title}</p>
                          <p className="text-xs text-[#64748B] truncate">{rel.summary}</p>
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 text-[#0369A1] shrink-0" />
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Plan Summary + Lead Form */}
          <div className="lg:col-span-5 space-y-6">
            <div className="border border-[#CBD5E1] bg-[#F8FAFC] p-5 space-y-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F172A]">
                Hai gói triển khai vị trí này
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                <div className="border border-[#E2E8F0] bg-white p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#0F172A]">{FREE_PLAN.name}</span>
                    <span className="text-xs font-semibold text-[#0369A1]">1B token/tháng</span>
                  </div>
                  <p className="mt-1 text-xs text-[#475569]">
                    Trải nghiệm các vị trí cốt lõi tiêu chuẩn, miễn phí 0đ.
                  </p>
                </div>

                <div className="border border-[#BAE6FD] bg-[#EFF6FF] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#0F172A]">Gói Mythos</span>
                    <span className="text-xs font-semibold text-[#0369A1]">Không giới hạn token</span>
                  </div>
                  <p className="mt-1 text-xs text-[#475569]">
                    4 chu kỳ ({MYTHOS_CYCLES.map((c) => c.label).join(' · ')}), phối hợp đa vị trí & IT Support 1-1.
                  </p>
                </div>
              </div>
            </div>

            <LeadForm
              defaultInterestType={recommendedInterest}
              defaultAgentSlug={agent.slug}
              compact
              heading={`Đăng ký bật vị trí ${agent.id}`}
              subheading="Đội ngũ IT Support sẽ liên hệ hỗ trợ nạp tài liệu và chạy thử kịch bản."
            />
          </div>
        </div>
      </div>
    </div>
  );
}
