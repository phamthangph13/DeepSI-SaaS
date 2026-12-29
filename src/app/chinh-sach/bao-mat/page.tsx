import type { Metadata } from 'next';
import Link from 'next/link';
import { LivePolicyOverride } from '@/components/shared/LivePolicyOverride';

export const metadata: Metadata = {
  title: 'Chính sách bảo mật & Phân quyền dữ liệu',
  description:
    'Nguyên tắc tách biệt kho dữ liệu, phân quyền theo vai trò cho hồ sơ HR/CRM và quyền kiểm soát phê duyệt cuối của con người trên DeepSI-SaaS.',
};

export default function SecurityPolicyPage() {
  return (
    <div className="bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 space-y-8">
        <LivePolicyOverride
          slug="bao-mat"
          fallback={
            <>
              <div className="border-b border-[#E2E8F0] pb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0369A1] mb-2">
            BẢO MẬT & KIỂM SOÁT
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
            Chính sách bảo mật & Phân quyền dữ liệu (HR / CRM / Tài chính)
          </h1>
          <p className="mt-2 text-sm text-[#475569]">
            Cách DeepSI-SaaS bảo vệ dữ liệu khách hàng, bảng giá nội bộ và hồ sơ nhân sự của bạn.
          </p>
        </div>

        <div className="space-y-6 text-sm sm:text-base text-[#334155] leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">1. Tách biệt kho dữ liệu theo tài khoản</h2>
            <p>
              Tài liệu bảng giá, SOP, dữ liệu hội thoại CRM và hồ sơ ứng viên của mỗi tổ chức được lưu
              trữ trong không gian tách biệt. Dữ liệu của doanh nghiệp này không được dùng để trả lời
              cho doanh nghiệp khác.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              2. Phân quyền chi tiết theo vai trò (Role-based Access)
            </h2>
            <p>
              Đặc biệt trên gói Mythos, chủ doanh nghiệp có thể tách quyền truy cập giữa khối bán hàng,
              marketing, kho vận và nhân sự (HR). Thông tin nhạy cảm như hồ sơ ứng viên, hợp đồng hay
              công nợ chỉ hiển thị cho đúng cấp quản lý được phân quyền, kèm nhật ký thao tác.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              3. Ranh giới con người kiểm soát & phê duyệt cuối
            </h2>
            <p>
              DeepSI vận hành theo nguyên tắc Human-in-the-loop đối với các nghiệp vụ nhạy cảm: AI
              thực hiện sàng lọc CV, tổng hợp công, rà soát đối soát thu chi và soạn nháp văn bản; mọi
              quyết định tuyển dụng, chấm công, lương thưởng, chuyển khoản hoặc ký duyệt đều do người
              quản lý / kế toán xác nhận cuối cùng.
            </p>
          </section>
              </div>
            </>
          }
        />

        <div className="pt-6 border-t border-[#E2E8F0] flex flex-wrap gap-4 text-sm">
          <Link href="/nhan-su-ai" className="text-[#0369A1] font-semibold hover:underline">
            ← Xem danh bạ vị trí AI
          </Link>
          <Link href="/trien-khai" className="text-[#0369A1] font-semibold hover:underline">
            Đặt lịch tư vấn triển khai →
          </Link>
        </div>
      </div>
    </div>
  );
}
