import type { Metadata } from 'next';
import Link from 'next/link';
import { siteConfig } from '@/data/siteConfig';
import { LivePolicyOverride } from '@/components/shared/LivePolicyOverride';

export const metadata: Metadata = {
  title: 'Điều khoản sử dụng & Quyền riêng tư',
  description:
    'Điều khoản dịch vụ, quyền sở hữu dữ liệu và chính sách bảo vệ quyền riêng tư của người dùng trên nền tảng DeepSI-SaaS.',
};

export default function TermsAndPrivacyPage() {
  return (
    <div className="bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 space-y-8">
        <LivePolicyOverride
          slug="dieu-khoan"
          fallback={
            <>
              <div className="border-b border-[#E2E8F0] pb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0369A1] mb-2">
            ĐIỀU KHOẢN & QUYỀN RIÊNG TƯ
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
            Điều khoản sử dụng & Chính sách quyền riêng tư
          </h1>
          <p className="mt-2 text-sm text-[#475569]">
            Áp dụng cho toàn bộ tài khoản đăng ký và sử dụng dịch vụ trên {siteConfig.name}.
          </p>
        </div>

        <div className="space-y-6 text-sm sm:text-base text-[#334155] leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">1. Tài khoản & Phạm vi sử dụng</h2>
            <p>
              Người dùng chịu trách nhiệm bảo mật thông tin đăng nhập (Email/SĐT và mật khẩu) và
              mọi thao tác phát sinh trong Workspace của mình. Không sử dụng hệ thống cho mục đích
              vi phạm pháp luật hoặc phát tán thư rác trái quy định.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              2. Quyền riêng tư & Sở hữu dữ liệu khách hàng
            </h2>
            <p>
              Toàn bộ tài liệu nền tảng (bảng giá, sản phẩm, SOP, lịch ca), dữ liệu hội thoại và
              danh sách khách hàng do bạn nạp vào thuộc quyền sở hữu của bạn. DeepSI chỉ xử lý dữ
              liệu đó để phục vụ đúng các vị trí nhân sự AI trong không gian làm việc của bạn và
              không chia sẻ cho bên thứ ba.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              3. Thanh toán, Gia hạn & Chính sách Fair Use
            </h2>
            <p>
              Gói Free được cấp hạn mức 1B token/tháng miễn phí. Gói Mythos được kích hoạt theo chu
              kỳ bạn chọn (1, 3, 6 hoặc 12 tháng) kèm quyền lợi không giới hạn token theo{' '}
              <Link href="/chinh-sach/fair-use" className="text-[#0369A1] underline">
                Chính sách Fair Use
              </Link>
              .
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              4. Quyền chỉnh sửa & Xóa dữ liệu
            </h2>
            <p>
              Bạn có quyền xem, chỉnh sửa, xuất hoặc xóa tài liệu và yêu cầu đóng tài khoản bất cứ
              lúc nào thông qua mục Kho tài liệu trong Workspace hoặc liên hệ bộ phận hỗ trợ qua{' '}
              {siteConfig.contact.email}.
            </p>
          </section>
              </div>
            </>
          }
        />

        <div className="pt-6 border-t border-[#E2E8F0] flex flex-wrap gap-4 text-sm">
          <Link href="/chinh-sach/bao-mat" className="text-[#0369A1] font-semibold hover:underline">
            Xem Chính sách Bảo mật & Phân quyền →
          </Link>
          <Link href="/chinh-sach/fair-use" className="text-[#0369A1] font-semibold hover:underline">
            Xem Chính sách Fair Use →
          </Link>
        </div>
      </div>
    </div>
  );
}
