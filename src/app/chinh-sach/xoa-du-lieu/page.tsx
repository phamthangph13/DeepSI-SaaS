import type { Metadata } from 'next';
import Link from 'next/link';
import { siteConfig } from '@/data/siteConfig';

export const metadata: Metadata = {
  title: 'Hướng dẫn xóa dữ liệu người dùng (Data Deletion)',
  description:
    'Hướng dẫn chi tiết cách ngắt kết nối Facebook/Google và yêu cầu xóa toàn bộ dữ liệu cá nhân trên nền tảng DeepSI-SaaS.',
};

export default function DataDeletionPolicyPage() {
  return (
    <div className="bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="border-b border-[#E2E8F0] pb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0369A1] mb-2">
            QUYỀN RIÊNG TƯ &amp; XÓA DỮ LIỆU (DATA DELETION)
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
            Hướng dẫn xóa dữ liệu người dùng trên {siteConfig.name}
          </h1>
          <p className="mt-2 text-sm text-[#475569]">
            Người dùng có toàn quyền chủ động ngắt kết nối Facebook / Google và yêu cầu xóa vĩnh
            viễn toàn bộ dữ liệu tài khoản bất cứ lúc nào.
          </p>
        </div>

        <div className="space-y-6 text-sm sm:text-base text-[#334155] leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              Cách 1: Tự ngắt kết nối &amp; xóa dữ liệu trực tiếp trong Workspace
            </h2>
            <ol className="list-decimal pl-5 space-y-1.5">
              <li>
                Đăng nhập vào tài khoản của bạn tại{' '}
                <Link href="/dang-nhap" className="text-[#0284C7] underline">
                  trang Đăng nhập DeepSI
                </Link>
                .
              </li>
              <li>
                Truy cập mục <strong>1. Kết nối nền tảng</strong> (
                <code className="font-mono text-xs">/workspace/kenh-ket-noi</code>) → bấm biểu tượng{' '}
                <strong>Ngắt kết nối</strong> bên cạnh Facebook Fanpage, Google Sheets hoặc bất kỳ
                kênh nào bạn muốn gỡ. Toàn bộ OAuth token đã mã hóa của kênh đó sẽ bị xóa vĩnh viễn
                khỏi cơ sở dữ liệu ngay lập tức.
              </li>
              <li>
                Truy cập <strong>Kho tài liệu (SOP)</strong> và <strong>Phối hợp Nhân sự AI</strong>{' '}
                để xóa toàn bộ tệp tài liệu, bảng giá hoặc sơ đồ phối hợp đã lưu.
              </li>
            </ol>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              Cách 2: Thu hồi quyền ứng dụng từ tài khoản Facebook của bạn
            </h2>
            <ol className="list-decimal pl-5 space-y-1.5">
              <li>
                Mở <strong>Facebook → Cài đặt &amp; quyền riêng tư → Cài đặt → Tích hợp kinh doanh</strong>{' '}
                (hoặc <strong>Ứng dụng và trang web</strong>).
              </li>
              <li>
                Tìm ứng dụng <strong>DeepSI</strong> → bấm <strong>Gỡ (Remove)</strong> để thu hồi
                toàn bộ quyền truy cập từ phía Meta.
              </li>
            </ol>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              Cách 3: Yêu cầu xóa vĩnh viễn toàn bộ tài khoản DeepSI
            </h2>
            <p>
              Để xóa vĩnh viễn tài khoản, hồ sơ doanh nghiệp, lịch sử ticket và mọi bản ghi liên quan
              trên máy chủ DeepSI, vui lòng gửi email từ địa chỉ đã đăng ký tới{' '}
              <strong className="text-[#0F172A]">{siteConfig.contact.email}</strong> với tiêu đề{' '}
              <code className="font-mono text-xs bg-[#F8FAFC] border border-[#CBD5E1] px-1.5 py-0.5 rounded">
                Yêu cầu xóa dữ liệu - [Email tài khoản]
              </code>
              .
            </p>
            <p>
              Đội ngũ kỹ thuật DeepSI sẽ xác nhận và xóa sạch toàn bộ dữ liệu trong vòng tối đa{' '}
              <strong>48 giờ làm việc</strong>.
            </p>
          </section>
        </div>

        <div className="pt-6 border-t border-[#E2E8F0] flex flex-wrap gap-4 text-sm">
          <Link href="/chinh-sach/bao-mat" className="text-[#0369A1] font-semibold hover:underline">
            Xem Chính sách Bảo mật →
          </Link>
          <Link href="/chinh-sach/dieu-khoan" className="text-[#0369A1] font-semibold hover:underline">
            Xem Điều khoản sử dụng →
          </Link>
        </div>
      </div>
    </div>
  );
}
