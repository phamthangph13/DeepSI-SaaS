import Link from 'next/link';
import { siteConfig } from '@/data/siteConfig';
import { DeepSILogo } from '@/components/shared/DeepSILogo';

export function Footer() {
  return (
    <footer className="border-t border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] pb-24 md:pb-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-12 pb-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-[#E2E8F0]">
          <div className="md:col-span-5">
            <DeepSILogo size={28} variant="light" />
            <p className="mt-3 text-sm font-semibold text-[#0F172A]">{siteConfig.slogan}</p>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed max-w-md">
              {siteConfig.description}
            </p>
          </div>

          <div className="md:col-span-3 space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0F172A]">
              Nền tảng
            </h4>
            <ul className="space-y-2 text-sm text-[#475569]">
              <li>
                <Link href="/nhan-su-ai" className="hover:text-[#0284C7] transition-colors">
                  Đội ngũ CSKH &amp; Sales AI
                </Link>
              </li>
              <li>
                <Link href="/pricing" className="hover:text-[#0284C7] transition-colors">
                  Bảng giá Free &amp; Mythos
                </Link>
              </li>
              <li>
                <Link href="/trien-khai" className="hover:text-[#0284C7] transition-colors">
                  Đặt lịch IT Support 1-1
                </Link>
              </li>
              <li>
                <Link
                  href="/trien-khai?type=custom-role"
                  className="hover:text-[#0284C7] transition-colors"
                >
                  Đặt dựng vị trí AI riêng
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0F172A]">
              Liên hệ &amp; Chính sách
            </h4>
            <ul className="space-y-2 text-sm text-[#475569]">
              <li>Hotline: {siteConfig.contact.hotline}</li>
              <li>Email: {siteConfig.contact.email}</li>
              <li>
                <a
                  href={siteConfig.contact.zaloUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0284C7] font-medium hover:underline"
                >
                  Nhắn Zalo OA hỗ trợ triển khai →
                </a>
              </li>
              <li className="pt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <Link href="/chinh-sach/dieu-khoan" className="underline hover:text-[#0F172A]">
                  Điều khoản &amp; Quyền riêng tư
                </Link>
                <Link href="/chinh-sach/fair-use" className="underline hover:text-[#0F172A]">
                  Chính sách Fair Use
                </Link>
                <Link href="/chinh-sach/bao-mat" className="underline hover:text-[#0F172A]">
                  Bảo mật &amp; Phân quyền
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#64748B]">
          <span>{siteConfig.contact.companyName}</span>
          <span>© 2026 {siteConfig.name}. All rights reserved.</span>
        </div>
      </div>
    </footer>
  );
}
