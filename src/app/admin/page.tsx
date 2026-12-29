'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Users,
  Bot,
  Plug,
  BadgeDollarSign,
  FileText,
  ScrollText,
  ArrowRight,
  Clock,
} from 'lucide-react';
import type { AuditLog } from '@/lib/saasStore';
import type { PlatformConnection, PlatformItem, DynamicAgentRole } from '@/lib/cmsStore';

interface OverviewStats {
  totalUsers: number;
  freeUsers: number;
  mythosUsers: number;
  totalTokensUsed: number;
  openTickets: number;
  totalTickets: number;
}

export default function AdminOverviewPage() {
  const [stats, setStats] = useState<OverviewStats>({
    totalUsers: 0,
    freeUsers: 0,
    mythosUsers: 0,
    totalTokensUsed: 0,
    openTickets: 0,
    totalTickets: 0,
  });
  const [agentsCount, setAgentsCount] = useState(0);
  const [platformsCount, setPlatformsCount] = useState(0);
  const [activeConnections, setActiveConnections] = useState(0);
  const [totalConnections, setTotalConnections] = useState(0);
  const [recentLogs, setRecentLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [ovRes, agRes, plRes, connRes] = await Promise.all([
          fetch('/api/admin/overview'),
          fetch('/api/admin/agents'),
          fetch('/api/admin/platforms'),
          fetch('/api/support/connections'),
        ]);
        if (!active) return;

        if (ovRes.ok) {
          const ov = await ovRes.json();
          if (ov.stats) setStats(ov.stats);
          setRecentLogs((ov.auditLogs || []).slice(0, 6));
        }
        if (agRes.ok) {
          const ag = await agRes.json();
          setAgentsCount((ag.agents as DynamicAgentRole[] | undefined)?.length ?? 0);
        }
        if (plRes.ok) {
          const pl = await plRes.json();
          setPlatformsCount((pl.platforms as PlatformItem[] | undefined)?.length ?? 0);
        }
        if (connRes.ok) {
          const cn = await connRes.json();
          const list = (cn.connections as PlatformConnection[] | undefined) ?? [];
          setTotalConnections(list.length);
          setActiveConnections(list.filter((c) => c.status === 'connected').length);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const modules = [
    {
      href: '/admin/nguoi-dung',
      title: 'Người dùng & Phân quyền',
      desc: 'Quản lý tài khoản User, IT Support, Administrator, gói Free/Mythos và khóa/mở tài khoản.',
      meta: `${stats.totalUsers} tài khoản (${stats.mythosUsers} Mythos)`,
      icon: Users,
    },
    {
      href: '/admin/nhan-su-ai',
      title: 'Vị trí Nhân sự AI',
      desc: 'Tạo mới, chỉnh sửa, đổi màu nhân vật Pixel hoặc xóa vị trí nhân sự AI hiển thị cho khách.',
      meta: `${agentsCount} vị trí nhân sự AI`,
      icon: Bot,
    },
    {
      href: '/admin/nen-tang',
      title: 'Nền tảng & Quyền kết nối',
      desc: 'Quản lý danh mục nền tảng được phép kết nối (Facebook, Zalo OA, Shopee, CRM...) theo từng gói để khách tự kết nối 100%.',
      meta: `${platformsCount} nền tảng · ${activeConnections} đang chạy`,
      icon: Plug,
    },
    {
      href: '/admin/bang-gia',
      title: 'Bảng giá Free & Mythos',
      desc: 'Cập nhật hạn mức Free và giá VND / ưu đãi / quyền lợi IT của 4 chu kỳ Mythos (1T/3T/6T/1N).',
      meta: '2 gói · 4 chu kỳ Mythos',
      icon: BadgeDollarSign,
    },
    {
      href: '/admin/chinh-sach',
      title: 'Chính sách & Điều khoản',
      desc: 'Chỉnh sửa Điều khoản dịch vụ, Chính sách bảo mật và Chính sách Fair Use Token không giới hạn.',
      meta: '3 văn bản pháp lý',
      icon: FileText,
    },
    {
      href: '/admin/nhat-ky',
      title: 'Nhật ký hệ thống (Audit Logs)',
      desc: 'Theo dõi toàn bộ thay đổi phân quyền, kết nối nền tảng, bảng giá và chính sách theo thời gian thực.',
      meta: `${recentLogs.length}+ bản ghi gần nhất`,
      icon: ScrollText,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#0F172A]">
          Trung tâm điều hành Administrator
        </h2>
        <p className="text-sm text-[#475569] mt-1">
          Toàn bộ cấu hình nhân sự AI, nền tảng kết nối, người dùng, bảng giá và chính sách đều tách
          riêng theo từng phân hệ quản trị.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Tổng tài khoản
          </p>
          <p className="font-serif text-2xl sm:text-3xl font-semibold text-[#0F172A] mt-1">
            {loading ? '—' : stats.totalUsers}
          </p>
          <p className="text-[11px] text-[#475569] mt-1">
            Free: {stats.freeUsers} · Mythos: {stats.mythosUsers}
          </p>
        </div>

        <div className="rounded-xl border border-[#CBD5E1] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Vị trí Nhân sự AI
          </p>
          <p className="font-serif text-2xl sm:text-3xl font-semibold text-[#0284C7] mt-1">
            {loading ? '—' : agentsCount}
          </p>
          <p className="text-[11px] text-[#475569] mt-1">Lưu động trong MongoDB</p>
        </div>

        <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0369A1]">
            Kết nối nền tảng
          </p>
          <p className="font-serif text-2xl sm:text-3xl font-semibold text-[#0369A1] mt-1">
            {loading ? '—' : totalConnections}
          </p>
          <p className="text-[11px] text-[#0369A1] mt-1">
            {activeConnections} kết nối đang chạy tự động
          </p>
        </div>

        <div className="rounded-xl border border-[#CBD5E1] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Ticket IT Support
          </p>
          <p className="font-serif text-2xl sm:text-3xl font-semibold text-[#0F172A] mt-1">
            {loading ? '—' : stats.openTickets}
          </p>
          <p className="text-[11px] text-[#475569] mt-1">Đang mở / Tổng {stats.totalTickets}</p>
        </div>
      </div>

      {/* 6 Dedicated Modules */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {modules.map((m) => {
          const Icon = m.icon;
          return (
            <Link
              key={m.href}
              href={m.href}
              className="group rounded-xl border border-[#CBD5E1] hover:border-[#0284C7] bg-white p-5 flex flex-col justify-between gap-4 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="h-9 w-9 rounded-lg bg-[#EFF6FF] border border-[#BAE6FD] flex items-center justify-center text-[#0284C7]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-mono font-semibold text-[#0369A1] bg-[#F8FAFC] border border-[#E2E8F0] px-2 py-0.5 rounded">
                    {m.meta}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[#0F172A] mt-3 group-hover:text-[#0284C7] transition-colors">
                  {m.title}
                </h3>
                <p className="text-xs text-[#475569] mt-1 leading-relaxed">{m.desc}</p>
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-[#0284C7]">
                <span>Mở trang quản trị</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </Link>
          );
        })}
      </div>

      {/* Recent Audit Logs */}
      <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0F172A]">Hoạt động quản trị gần đây</h3>
          <Link href="/admin/nhat-ky" className="text-xs font-semibold text-[#0284C7] hover:underline">
            Xem tất cả →
          </Link>
        </div>
        <div className="divide-y divide-[#E2E8F0]">
          {recentLogs.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">
              Chưa có nhật ký quản trị nào được ghi nhận.
            </div>
          ) : (
            recentLogs.map((log) => (
              <div key={log.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    <span className="font-mono text-[#0284C7] mr-2">{log.action}</span>
                    {log.detail}
                  </p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">
                    Bởi {log.actorEmail} ({log.actorRole})
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B]">
                  <Clock className="h-3 w-3" />
                  {new Date(log.createdAt).toLocaleString('vi-VN')}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
