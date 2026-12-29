'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  Bot,
  Plug,
  BadgeDollarSign,
  FileText,
  ScrollText,
  Headphones,
  ArrowLeft,
  LogOut,
  Menu,
  X,
  Shield,
} from 'lucide-react';
import { DeepSILogo } from '@/components/shared/DeepSILogo';

const ADMIN_NAV = [
  { label: 'Tổng quan hệ thống', href: '/admin', icon: LayoutDashboard },
  { label: 'Người dùng & Phân quyền', href: '/admin/nguoi-dung', icon: Users },
  { label: 'Vị trí Nhân sự AI', href: '/admin/nhan-su-ai', icon: Bot },
  { label: 'Nền tảng & Quyền kết nối', href: '/admin/nen-tang', icon: Plug },
  { label: 'Bảng giá Free & Mythos', href: '/admin/bang-gia', icon: BadgeDollarSign },
  { label: 'Chính sách & Điều khoản', href: '/admin/chinh-sach', icon: FileText },
  { label: 'Nhật ký hệ thống', href: '/admin/nhat-ky', icon: ScrollText },
];

export function AdminShell({
  actorEmail,
  children,
}: {
  actorEmail: string;
  children: ReactNode;
}) {
  const pathname = usePathname() || '/admin';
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
        <Link href="/admin" className="flex items-center gap-2">
          <DeepSILogo size={24} variant="light" />
        </Link>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="lg:hidden p-1.5 rounded-md border border-[#E2E8F0]"
          aria-label="Đóng menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#EFF6FF]">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0369A1]">
          <Shield className="h-3.5 w-3.5" />
          <span>Administrator Portal</span>
        </div>
        <p className="text-xs text-[#475569] truncate mt-0.5">{actorEmail}</p>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {ADMIN_NAV.map((item) => {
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
            href="/it-support"
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[#0369A1] bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#CBD5E1]"
          >
            <Headphones className="h-3.5 w-3.5" />
            IT Support Portal
          </Link>
          <Link
            href="/workspace"
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Về Client Workspace
          </Link>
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
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen">{sidebar}</aside>
      {open && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#0F172A]/40 flex"
          onClick={() => setOpen(false)}
        >
          <div className="w-[272px] h-full" onClick={(e) => e.stopPropagation()}>
            {sidebar}
          </div>
        </div>
      )}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 border-b border-[#E2E8F0] bg-white px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-[#E2E8F0]"
              aria-label="Mở menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="text-sm sm:text-base font-bold text-[#0F172A] truncate">
              {ADMIN_NAV.find((i) => i.href === pathname)?.label || 'Administrator'}
            </h1>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#EFF6FF] border border-[#BAE6FD] px-3 py-1 text-[11px] font-semibold text-[#0369A1]">
            Quản trị toàn hệ thống DeepSI
          </span>
        </header>
        <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">{children}</div>
      </div>
    </div>
  );
}
