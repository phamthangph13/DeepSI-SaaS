import type { Metadata } from 'next';
import Link from 'next/link';
import { LivePolicyOverride } from '@/components/shared/LivePolicyOverride';

export const metadata: Metadata = {
  title: 'Chính sách sử dụng hợp lý (Fair Use Policy)',
  description:
    'Minh bạch nguyên tắc sử dụng hợp lý đối với quyền lợi Không giới hạn Token trên gói Mythos của DeepSI-SaaS.',
};

export default function FairUsePolicyPage() {
  return (
    <div className="bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 space-y-8">
        <LivePolicyOverride
          slug="fair-use"
          fallback={
            <>
              <div className="border-b border-[#E2E8F0] pb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0369A1] mb-2">
            CHÍNH SÁCH DỊCH VỤ
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
            Chính sách sử dụng hợp lý (Fair Use Policy) — Gói Mythos
          </h1>
          <p className="mt-2 text-sm text-[#475569]">
            Áp dụng cho quyền lợi &ldquo;Không giới hạn token&rdquo; trên gói Mythos của DeepSI-SaaS.
          </p>
        </div>

        <div className="space-y-6 text-sm sm:text-base text-[#334155] leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">1. Mục tiêu của chính sách</h2>
            <p>
              Gói Mythos được thiết kế để chủ cửa hàng và doanh nghiệp SME vận hành toàn bộ các vị trí
              nhân sự AI 24/7 mà không phải lo lắng hay đếm từng lượt hỏi đáp. Chính sách Fair Use tồn
              tại nhằm bảo vệ hạ tầng chung khỏi hành vi lạm dụng tự động, giữ tốc độ phản hồi ổn định
              cho mọi khách hàng thật.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              2. Hoạt động kinh doanh bình thường được đảm bảo
            </h2>
            <p>
              Mọi hoạt động chăm sóc khách hàng, tư vấn bán hàng, follow-up lead, lọc CV, onboarding,
              điều phối ca, báo cáo nội bộ và đối soát hành chính phục vụ chính doanh nghiệp/cửa hàng
              đã đăng ký đều được sử dụng thoải mái theo đúng tinh thần không giới hạn token.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              3. Hành vi không thuộc phạm vi sử dụng hợp lý
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Dùng script/bot tự động bắn yêu cầu liên tục bất thường không phục vụ hội thoại hay
                nghiệp vụ kinh doanh thật.
              </li>
              <li>
                Chia sẻ tài khoản cho nhiều pháp nhân độc lập hoặc bán lại (resell) băng thông AI dưới
                dạng dịch vụ thứ cấp khi chưa có thỏa thuận đối tác.
              </li>
              <li>
                Khai thác hệ thống vào mục đích spam tin nhắn hàng loạt trái quy định của các nền tảng
                kết nối.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">4. Quy trình xử lý minh bạch</h2>
            <p>
              Khi hệ thống phát hiện lưu lượng bất thường có dấu hiệu bot spam, đội ngũ kỹ thuật sẽ gửi
              cảnh báo và liên hệ trực tiếp để kiểm tra cùng khách hàng trước khi áp dụng bất kỳ giới
              hạn băng thông tạm thời nào.
            </p>
          </section>
              </div>
            </>
          }
        />

        <div className="pt-6 border-t border-[#E2E8F0] flex flex-wrap gap-4 text-sm">
          <Link href="/pricing" className="text-[#0369A1] font-semibold hover:underline">
            ← Quay lại Bảng giá
          </Link>
          <Link href="/trien-khai?type=mythos" className="text-[#0369A1] font-semibold hover:underline">
            Đăng ký tư vấn gói Mythos →
          </Link>
        </div>
      </div>
    </div>
  );
}
