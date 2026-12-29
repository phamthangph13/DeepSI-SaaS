'use client';

import { trackEvent } from '@/lib/tracking';
import { useAuthModal } from '@/components/auth/AuthModalContext';

export function MobileStickyCTA() {
  const { openAuthModal } = useAuthModal();

  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[#CBD5E1] bg-white px-3 py-2.5">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            trackEvent('click_cta_free', { location: 'mobile-sticky' });
            openAuthModal({ mode: 'register', plan: 'free' });
          }}
          className="flex items-center justify-center border border-[#CBD5E1] bg-[#EFF6FF] text-[#0369A1] text-xs font-semibold py-2.5 px-2 text-center cursor-pointer"
        >
          Nhận 1B Token Free
        </button>
        <button
          type="button"
          onClick={() => openAuthModal({ mode: 'login' })}
          className="flex items-center justify-center bg-[#0369A1] text-white text-xs font-semibold py-2.5 px-2 text-center cursor-pointer"
        >
          Đăng nhập
        </button>
      </div>
    </div>
  );
}
