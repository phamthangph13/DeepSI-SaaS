'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';
import { siteConfig } from '@/data/siteConfig';
import { useAuthModal } from '@/components/auth/AuthModalContext';
import { DeepSILogo } from '@/components/shared/DeepSILogo';

export function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { openAuthModal } = useAuthModal();

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center shrink-0" aria-label="deepsi trang chủ">
          <DeepSILogo size={28} variant="light" />
        </Link>

        <nav aria-label="Điều hướng chính" className="hidden md:flex items-center gap-8">
          {siteConfig.navLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-[#475569] hover:text-[#0284C7] transition-colors whitespace-nowrap"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden md:flex items-center shrink-0">
          <button
            type="button"
            onClick={() => openAuthModal({ mode: 'login' })}
            className="rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-sm font-semibold px-5 py-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            Đăng nhập
          </button>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
          className="md:hidden p-2 rounded-md border border-[#E2E8F0] text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#E2E8F0] bg-white px-4 py-4 space-y-3">
          <nav className="flex flex-col space-y-1">
            {siteConfig.navLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 text-sm font-medium text-[#0F172A] hover:bg-[#EFF6FF] rounded-md"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="pt-3 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                openAuthModal({ mode: 'login' });
              }}
              className="w-full text-center rounded-lg bg-[#0284C7] text-white text-sm font-semibold px-4 py-2.5 cursor-pointer"
            >
              Đăng nhập
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
