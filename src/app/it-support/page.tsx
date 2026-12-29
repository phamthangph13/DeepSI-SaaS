'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Headphones, Plug, Sparkles, CheckCircle2 } from 'lucide-react';
import type { SupportTicket } from '@/lib/saasStore';
import type { PlatformConnection } from '@/lib/cmsStore';

export default function ITSupportOverviewPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [connections, setConnections] = useState<PlatformConnection[]>([]);

  useEffect(() => {
    Promise.all([
      fetch('/api/support/tickets').then((r) => r.json()),
      fetch('/api/support/connections').then((r) => r.json()),
    ])
      .then(([tData, cData]) => {
        if (tData.tickets) setTickets(tData.tickets);
        if (cData.connections) setConnections(cData.connections);
      })
      .catch(() => {});
  }, []);

  const openTickets = tickets.filter((t) => t.status === 'open').length;
  const inProgress = tickets.filter((t) => t.status === 'in_progress').length;
  const customRoleTickets = tickets.filter(
    (t) => t.type === 'custom-role' && t.status !== 'resolved'
  ).length;
  const activeConnections = connections.filter((c) => c.status === 'connected').length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#0F172A]">
          Tổng quan vận hành IT Support
        </h2>
        <p className="text-sm text-[#475569]">
          Theo dõi hàng đợi triển khai 1-1, hỗ trợ kỹ thuật kết nối nền tảng và dựng vị trí AI riêng cho khách.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#64748B]">
            <span>Ticket chờ tiếp nhận</span>
            <Headphones className="h-4 w-4 text-[#0284C7]" />
          </div>
          <p className="mt-2 font-serif text-3xl font-semibold text-[#0F172A]">{openTickets}</p>
        </div>

        <div className="rounded-xl border border-[#CBD5E1] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#64748B]">
            <span>Đang triển khai</span>
            <CheckCircle2 className="h-4 w-4 text-[#059669]" />
          </div>
          <p className="mt-2 font-serif text-3xl font-semibold text-[#0F172A]">{inProgress}</p>
        </div>

        <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#0369A1]">
            <span>Kết nối đang chạy</span>
            <Plug className="h-4 w-4 text-[#0284C7]" />
          </div>
          <p className="mt-2 font-serif text-3xl font-semibold text-[#0369A1]">
            {activeConnections}
          </p>
        </div>

        <div className="rounded-xl border border-[#CBD5E1] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#64748B]">
            <span>Vị trí AI riêng chờ dựng</span>
            <Sparkles className="h-4 w-4 text-[#0284C7]" />
          </div>
          <p className="mt-2 font-serif text-3xl font-semibold text-[#0F172A]">
            {customRoleTickets}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          href="/it-support/tickets"
          className="rounded-xl border border-[#CBD5E1] bg-white hover:border-[#0284C7] p-5 space-y-2 transition-colors"
        >
          <p className="text-sm font-bold text-[#0F172A]">Xử lý hàng đợi Ticket 1-1</p>
          <p className="text-xs text-[#64748B]">
            Tiếp nhận, cập nhật tiến độ và gửi ghi chú bàn giao trực tiếp vào Workspace của khách.
          </p>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7]">
            Mở danh sách <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link
          href="/it-support/ket-noi"
          className="rounded-xl border border-[#CBD5E1] bg-white hover:border-[#0284C7] p-5 space-y-2 transition-colors"
        >
          <p className="text-sm font-bold text-[#0F172A]">Hỗ trợ kết nối Facebook / Zalo / CRM</p>
          <p className="text-xs text-[#64748B]">
            Theo dõi các kênh khách đã tự kết nối 24/7 và hỗ trợ xử lý sự cố kỹ thuật khi cần.
          </p>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7]">
            Mở kết nối <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link
          href="/it-support/vi-tri-rieng"
          className="rounded-xl border border-[#CBD5E1] bg-white hover:border-[#0284C7] p-5 space-y-2 transition-colors"
        >
          <p className="text-sm font-bold text-[#0F172A]">Đóng gói vị trí AI thiết kế riêng</p>
          <p className="text-xs text-[#64748B]">
            Xem riêng các yêu cầu quy trình đặc thù ngành hàng cần dựng thành vị trí AI riêng.
          </p>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7]">
            Xem yêu cầu <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      </div>
    </div>
  );
}
