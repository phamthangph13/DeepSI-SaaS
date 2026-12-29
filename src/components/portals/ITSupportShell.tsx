'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Headphones,
  Plug,
  Sparkles,
  ArrowLeft,
  Shield,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { DeepSILogo } from '@/components/shared/DeepSILogo';
import type { UserRole } from '@/lib/saasStore';

const IT_NAV = [
  { label: 'Tổng quan IT Support', href: '/it-support', icon: Activity },
  { label: 'Hàng đợi Ticket 1-1', href: '/it-support/tickets', icon: Headphones },
  { label: 'Hỗ trợ kết nối nền tảng', href: '/it-support/ket-noi', icon: Plug },
  { label: 'Yêu cầu vị trí AI riêng', href: '/it-support/vi-tri-rieng', icon: Sparkles },
];

export function ITSupportShell({
  actorEmail,
  actorRole,
  children,
}: {
  actorEmail: string;
  actorRole: UserRole;
  children: ReactNode;
}) {
  const pathname = usePathname() || '/it-support';
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/dang-nhap');
    router.refresh();
  };

  const sidebar = (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E8F0]">
      <div className="px-5 h-14 border-b border-[#E2E8F0] flex items-center justify-between">
        <Link href="/it-support" className="flex items-center gap-2">
          <DeepSILogo size={24} variant="light" />
        </Link>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="lg:hidden p-1.5 rounded-md border border-[#E2E8F0]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#EFF6FF]">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#0369A1]">
          IT Support Portal
        </p>
        <p className="text-xs text-[#475569] truncate mt-0.5">{actorEmail}</p>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1">
        {IT_NAV.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-[13px] font-medium transition-colors ${
                active
                  ? 'bg-[#EFF6FF] text-[#0284C7] font-semibold border border-[#BAE6FD]'
                  : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A] border border-transparent'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}

        <div className="pt-4 mt-4 border-t border-[#E2E8F0] space-y-1">
          <Link
            href="/workspace"
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Về Client Workspace
          </Link>
          {actorRole === 'admin' && (
            <Link
              href="/admin"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[#0369A1] bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#CBD5E1]"
            >
              <Shield className="h-3.5 w-3.5" />
              Administrator Portal
            </Link>
          )}
        </div>
      </nav>

      <div className="p-3.5 border-t border-[#E2E8F0]">
        <button
          type="button"
          onClick={handleLogout}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white hover:text-[#DC2626] text-xs font-semibold text-[#475569] py-2 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Đăng xuất
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      <aside className="hidden lg:block w-[256px] shrink-0 sticky top-0 h-screen">{sidebar}</aside>
      {open && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#0F172A]/40 flex"
          onClick={() => setOpen(false)}
        >
          <div className="w-[264px] h-full" onClick={(e) => e.stopPropagation()}>
            {sidebar}
          </div>
        </div>
      )}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 border-b border-[#E2E8F0] bg-white px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-[#E2E8F0]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="text-sm sm:text-base font-bold text-[#0F172A]">
              {IT_NAV.find((i) => i.href === pathname)?.label || 'IT Support'}
            </h1>
          </div>
        </header>
        <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">{children}</div>
      </div>
    </div>
  );
}
