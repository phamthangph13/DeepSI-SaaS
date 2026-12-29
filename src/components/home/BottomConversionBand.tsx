'use client';

import Link from 'next/link';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { useAuthModal } from '@/components/auth/AuthModalContext';
import { trackEvent } from '@/lib/tracking';

const RESOURCE_LINKS = [
  { label: 'Danh bạ 23+ vị trí Nhân sự AI', href: '/nhan-su-ai' },
  { label: 'Đặt IT dựng vị trí AI thiết kế riêng', href: '/trien-khai?type=custom-role' },
  { label: 'Chính sách Fair Use (Mythos)', href: '/chinh-sach/fair-use' },
  { label: 'Bảo mật & Phân quyền dữ liệu HR/CRM', href: '/chinh-sach/bao-mat' },
];

export function BottomConversionBand() {
  const { openAuthModal, openCheckoutModal } = useAuthModal();

  return (
    <section className="bg-white py-14 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-8 rounded-2xl bg-[#E0F2FE] border border-[#BAE6FD] p-7 sm:p-9 flex flex-col justify-between gap-6">
            <div className="space-y-3 max-w-xl">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#0369A1] border-l-2 border-[#0284C7] pl-2.5">
                BẮT ĐẦU NGAY
              </p>
              <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#0F172A] leading-[1.2]">
                Bật đúng vị trí bạn đang quá tải — nhận 1 tỷ token Free mỗi tháng.
              </h2>
              <p className="text-sm sm:text-base text-[#334155] leading-relaxed">
                Đăng ký bằng Email, nạp bảng giá/SOP và kích hoạt ca trực 24/7 ngay trong Workspace.
                Nâng cấp Mythos bất cứ lúc nào qua quét mã QR tự động.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  trackEvent('click_cta_free', { location: 'bottom-band' });
                  openAuthModal({ mode: 'register', plan: 'free' });
                }}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold text-sm px-6 py-3 transition-colors cursor-pointer"
              >
                Tạo tài khoản Free ngay
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => openCheckoutModal('6m')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0369A1] hover:underline cursor-pointer"
              >
                Mua gói Mythos (Quét QR)
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 rounded-2xl border border-[#CBD5E1] bg-[#F8FAFC] p-7 flex flex-col justify-between">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#0369A1] border-l-2 border-[#0284C7] pl-2.5 mb-4">
                TÀI NGUYÊN &amp; CHÍNH SÁCH
              </p>
              <div className="divide-y divide-[#E2E8F0]">
                {RESOURCE_LINKS.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="py-3 flex items-center justify-between gap-3 text-sm font-semibold text-[#0F172A] hover:text-[#0284C7] transition-colors group"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="h-2 w-2 rounded-full bg-[#0284C7] shrink-0" />
                      {item.label}
                    </span>
                    <ChevronRight className="h-4 w-4 text-[#64748B] group-hover:text-[#0284C7] shrink-0" />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
