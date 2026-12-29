'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Plug,
  CheckCircle2,
  Circle,
  Headphones,
  Bot,
  Play,
  Cpu,
} from 'lucide-react';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { PixelAgentAvatar } from '@/components/shared/PixelAgentAvatar';
import type {
  AgentWorkflowTemplate,
  DynamicAgentRole,
  PlatformConnection,
} from '@/lib/cmsStore';

export default function WorkspaceOverviewPage() {
  const { user } = useWorkspace();
  const [agents, setAgents] = useState<DynamicAgentRole[]>([]);
  const [connections, setConnections] = useState<PlatformConnection[]>([]);
  const [templates, setTemplates] = useState<AgentWorkflowTemplate[]>([]);

  useEffect(() => {
    Promise.all([
      fetch('/api/workspace/platforms').then((r) => r.json()),
      fetch('/api/workspace/workflows').then((r) => r.json()),
    ])
      .then(([pData, wData]) => {
        if (pData.agents) setAgents(pData.agents);
        if (pData.connections) setConnections(pData.connections);
        if (wData.templates) setTemplates(wData.templates);
      })
      .catch(() => {});
  }, []);

  const activeAgents = agents.filter((a) => user.activeAgentIds.includes(a.id));
  const connectedCount = connections.filter((c) => c.status === 'connected').length;
  const runningTemplatesCount = templates.filter((t) => t.isRunning).length;

  const checklist = [
    {
      done: connectedCount >= 1,
      label: 'Bước 1: Kết nối ít nhất 1 nền tảng 1-Click (Fanpage, Zalo, Website...)',
      href: '/workspace/kenh-ket-noi',
    },
    {
      done: user.activeAgentIds.length >= 1,
      label: 'Bước 2: Bật vị trí Nhân sự AI & tích chọn kênh phụ trách',
      href: '/workspace/nhan-su',
    },
    {
      done: templates.length >= 1,
      label: 'Bước 3: Tạo & lưu Template sơ đồ Phối hợp Nhân sự AI',
      href: '/workspace/phoi-hop',
    },
    {
      done: runningTemplatesCount >= 1,
      label: 'Bước 4: Chọn & kích hoạt chạy Template 24/7',
      href: '/workspace/van-hanh',
    },
  ];

  const completedSteps = checklist.filter((c) => c.done).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#0F172A]">
            Xin chào, {user.fullName}
          </h2>
          <p className="text-sm text-[#475569] mt-0.5">
            Không gian vận hành tự động 24/7 của <strong>{user.businessName}</strong>
          </p>
        </div>
        <Link
          href="/workspace/kenh-ket-noi"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-4 py-2.5 shrink-0"
        >
          <Plug className="h-3.5 w-3.5" />
          Kết nối nền tảng ngay
        </Link>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#64748B]">
            <span>Nhân sự AI đang trực</span>
            <Bot className="h-4 w-4 text-[#0284C7]" />
          </div>
          <p className="mt-2 font-serif text-3xl font-semibold text-[#0F172A]">
            {user.activeAgentIds.length}
            <span className="text-sm font-sans font-normal text-[#64748B]">
              {' '}
              / {agents.length}
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-[#CBD5E1] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#64748B]">
            <span>Nền tảng đã kết nối</span>
            <Plug className="h-4 w-4 text-[#0284C7]" />
          </div>
          <p className="mt-2 font-serif text-3xl font-semibold text-[#0F172A]">{connectedCount}</p>
          <p className="text-[11px] text-[#64748B] mt-0.5">
            Tự động đồng bộ &amp; trực ca 24/7
          </p>
        </div>

        <Link
          href="/workspace/van-hanh"
          className="rounded-xl border border-[#CBD5E1] hover:border-[#0284C7] bg-white p-5 transition-colors block"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-[#64748B]">
            <span>Template đang chạy</span>
            <Play className="h-4 w-4 text-[#059669]" />
          </div>
          <p className="mt-2 font-serif text-3xl font-semibold text-[#0F172A]">
            {runningTemplatesCount}
            <span className="text-sm font-sans font-normal text-[#64748B]">
              {' '}
              / {templates.length}
            </span>
          </p>
          <p className="text-[11px] text-[#0284C7] font-semibold mt-0.5">Mở mục 4 để chạy →</p>
        </Link>

        <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#0369A1]">
            <span>Hạn mức Token</span>
            <Cpu className="h-4 w-4 text-[#0284C7]" />
          </div>
          <p className="mt-2 font-serif text-2xl font-semibold text-[#0369A1]">
            {user.plan === 'mythos' ? 'Không giới hạn' : '1B / tháng'}
          </p>
          <p className="mt-0.5 text-[11px] font-mono text-[#475569]">
            Đã dùng {user.tokensUsedThisMonth.toLocaleString('vi-VN')}
          </p>
        </div>
      </div>

      {/* Main Grid: Active Pixel Staff + Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">Đội ngũ Pixel AI đang trực 24/7</h3>
              <p className="text-xs text-[#64748B]">
                Mỗi nhân sự AI làm việc tự động trên các nền tảng bạn đã cấp quyền kết nối.
              </p>
            </div>
            <Link
              href="/workspace/nhan-su"
              className="text-xs font-semibold text-[#0284C7] hover:underline"
            >
              Xem toàn bộ →
            </Link>
          </div>
          <div className="divide-y divide-[#E2E8F0]">
            {activeAgents.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B]">
                Đang tải đội ngũ nhân sự AI...
              </div>
            ) : (
              activeAgents.slice(0, 6).map((agent) => {
                const assignedPlatforms = connections.filter((c) =>
                  c.assignedAgentIds.includes(agent.id)
                );
                return (
                  <div
                    key={agent.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <PixelAgentAvatar
                        agentId={agent.id}
                        active
                        shirtColor={agent.pixelShirt}
                        hairColor={agent.pixelHair}
                        size={42}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#0369A1]">
                            {agent.id}
                          </span>
                          <p className="text-sm font-semibold text-[#0F172A] truncate">
                            {agent.title}
                          </p>
                        </div>
                        <p className="text-xs text-[#64748B] truncate">{agent.summary}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {assignedPlatforms.length > 0 ? (
                        assignedPlatforms.map((c) => (
                          <span
                            key={c.id}
                            className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF6FF] border border-[#BAE6FD] text-[#0369A1]"
                          >
                            {c.platformName}
                          </span>
                        ))
                      ) : (
                        <Link
                          href="/workspace/kenh-ket-noi"
                          className="text-xs font-semibold text-[#0284C7] hover:underline"
                        >
                          Gắn nền tảng →
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-4 space-y-5">
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F172A]">Tiến độ vận hành</h3>
              <span className="font-mono text-xs font-bold text-[#0284C7]">
                {completedSteps}/{checklist.length}
              </span>
            </div>
            <ul className="space-y-2.5">
              {checklist.map((item, i) => (
                <li key={i}>
                  <Link
                    href={item.href}
                    className="flex items-start gap-2.5 text-xs hover:text-[#0284C7]"
                  >
                    {item.done ? (
                      <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="h-4 w-4 text-[#CBD5E1] shrink-0 mt-0.5" />
                    )}
                    <span
                      className={
                        item.done ? 'text-[#64748B] line-through' : 'text-[#0F172A] font-medium'
                      }
                    >
                      {item.label}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#0369A1]">
              <Headphones className="h-4 w-4" />
              <h3 className="text-sm font-bold text-[#0F172A]">Cần IT Support đồng hành?</h3>
            </div>
            <p className="text-xs text-[#475569] leading-relaxed">
              Đội kỹ thuật hỗ trợ kết nối Fanpage, Zalo OA hoặc dựng vị trí AI riêng theo ngành.
            </p>
            <Link
              href="/workspace/ho-tro"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-4 py-2"
            >
              Gửi yêu cầu IT Support
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
