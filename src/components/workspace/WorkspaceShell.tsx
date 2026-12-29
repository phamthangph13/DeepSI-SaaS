'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Bot,
  Plug,
  GitBranch,
  Play,
  FileText,
  Headphones,
  CreditCard,
  Settings,
  LogOut,
  Menu,
  X,
  Shield,
  Wrench,
} from 'lucide-react';
import { DeepSILogo } from '@/components/shared/DeepSILogo';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';

const NAV_GROUPS = [
  {
    title: 'Vận hành AI',
    items: [
      { label: 'Tổng quan 24/7', href: '/workspace', icon: Activity },
      { label: '1. Kết nối nền tảng', href: '/workspace/kenh-ket-noi', icon: Plug },
      { label: '2. Nhân sự AI', href: '/workspace/nhan-su', icon: Bot },
      { label: '3. Phối hợp Nhân sự AI', href: '/workspace/phoi-hop', icon: GitBranch },
      { label: '4. Chạy & Giám sát', href: '/workspace/van-hanh', icon: Play },
    ],
  },
  {
    title: 'Dữ liệu & Hỗ trợ',
    items: [
      { label: 'Kho tài liệu (SOP)', href: '/workspace/du-lieu', icon: FileText },
      { label: 'Yêu cầu IT Support', href: '/workspace/ho-tro', icon: Headphones },
    ],
  },
  {
    title: 'Tài khoản',
    items: [
      { label: 'Gói dịch vụ & Token', href: '/workspace/goi-dich-vu', icon: CreditCard },
      { label: 'Bảo mật & Cài đặt', href: '/workspace/cai-dat', icon: Settings },
    ],
  },
];

const ROLE_LABELS = {
  user: 'Client',
  it_support: 'IT Support',
  admin: 'Administrator',
} as const;

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/workspace';
  const router = useRouter();
  const { user } = useWorkspace();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/dang-nhap');
    router.refresh();
  };

  const freePct =
    user.monthlyTokenLimit && user.monthlyTokenLimit > 0
      ? Math.min(100, Math.round((user.tokensUsedThisMonth / user.monthlyTokenLimit) * 10000) / 100)
      : 0;

  const currentNavLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) =>
      i.href === '/workspace' ? pathname === '/workspace' : pathname.startsWith(i.href)
    )?.label || 'Workspace';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E8F0]">
      {/* Brand + Business Name */}
      <div className="px-5 h-14 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
        <Link href="/workspace" className="flex items-center">
          <DeepSILogo size={24} variant="light" />
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-md border border-[#E2E8F0] text-[#475569]"
          aria-label="Đóng menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Active Business Strip */}
      <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC]">
        <p className="text-xs font-bold text-[#0F172A] truncate">{user.businessName}</p>
        <p className="text-[11px] text-[#64748B] truncate">{user.email}</p>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              {group.title}
            </p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === '/workspace'
                  ? pathname === '/workspace'
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs sm:text-[13px] font-medium transition-colors ${
                    isActive
                      ? 'bg-[#EFF6FF] text-[#0284C7] font-semibold border border-[#BAE6FD]'
                      : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] border border-transparent'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}

        {/* Role-Based Internal Portals (Only visible for IT Support & Admin) */}
        {(user.role === 'it_support' || user.role === 'admin') && (
          <div className="space-y-1 pt-3 border-t border-[#E2E8F0]">
            <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#0284C7]">
              Cổng quản trị nội bộ
            </p>
            <Link
              href="/it-support"
              className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-[#0369A1] bg-[#EFF6FF] hover:bg-[#E0F2FE] border border-[#BAE6FD]"
            >
              <Wrench className="h-4 w-4 shrink-0" />
              <span>IT Support Portal</span>
            </Link>
            {user.role === 'admin' && (
              <Link
                href="/admin"
                className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-[#0F172A] bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#CBD5E1]"
              >
                <Shield className="h-4 w-4 shrink-0 text-[#0284C7]" />
                <span>Administrator Portal</span>
              </Link>
            )}
          </div>
        )}
      </nav>

      {/* Bottom Token Meter + Logout */}
      <div className="p-3.5 border-t border-[#E2E8F0] bg-[#F8FAFC] space-y-3">
        <div className="rounded-lg border border-[#BAE6FD] bg-white p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-[#0F172A]">
              {user.plan === 'mythos' ? 'Gói Mythos' : 'Gói Free'}
            </span>
            <span className="font-mono font-semibold text-[#0284C7]">
              {user.plan === 'mythos' ? 'Không giới hạn' : '1B / tháng'}
            </span>
          </div>
          {user.plan === 'free' && (
            <div className="h-1.5 w-full bg-[#E2E8F0] rounded-sm overflow-hidden">
              <div
                className="h-full bg-[#0284C7]"
                style={{ width: `${Math.max(2, freePct)}%` }}
              />
            </div>
          )}
          <p className="text-[10px] text-[#64748B] font-mono">
            Đã dùng: {user.tokensUsedThisMonth.toLocaleString('vi-VN')} token
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#FEF2F2] hover:text-[#DC2626] hover:border-[#FECACA] text-xs font-semibold text-[#475569] py-2 cursor-pointer transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          Đăng xuất
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[256px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#0F172A]/40 flex"
          onClick={() => setSidebarOpen(false)}
        >
          <div className="w-[264px] h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 border-b border-[#E2E8F0] bg-white px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Mở menu workspace"
              className="lg:hidden p-1.5 rounded-md border border-[#E2E8F0] text-[#0F172A]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="text-sm sm:text-base font-bold text-[#0F172A] truncate">
              {currentNavLabel}
            </h1>
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#BAE6FD] bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#0369A1]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" />
              24/7 Active
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden md:inline-block rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#475569]">
              {ROLE_LABELS[user.role]}
            </span>
            <Link
              href="/workspace/kenh-ket-noi"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3 py-1.5 transition-colors"
            >
              <Plug className="h-3.5 w-3.5" />
              Kết nối nền tảng
            </Link>
          </div>
        </header>

        {pathname === '/workspace/phoi-hop' ? (
          <div className="flex-1 h-[calc(100vh-56px)] overflow-hidden flex flex-col">
            {children}
          </div>
        ) : (
          <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">{children}</div>
        )}
      </div>
    </div>
  );
}
