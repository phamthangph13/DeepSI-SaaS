'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Play, Pause, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { trackEvent } from '@/lib/tracking';
import { useAuthModal } from '@/components/auth/AuthModalContext';
import { PixelOfficeCanvas } from '@/components/home/PixelOfficeCanvas';

interface WorkflowStep {
  agentId: string;
  targetSpotKey?: string;
  title: string;
  timeLabel: string;
  bubble: string;
  statusTag: string;
  inputSample: string;
  outputSample: string;
  approvalNote?: string;
}

interface WorkflowPreset {
  id: string;
  label: string;
  steps: WorkflowStep[];
}

const WORKFLOW_PRESETS: WorkflowPreset[] = [
  {
    id: 'night-sales',
    label: 'Bán hàng đêm',
    steps: [
      {
        agentId: 'AG-01',
        targetSpotKey: 'AG-01',
        title: 'Trực chat 24/7',
        timeLabel: '23:45',
        bubble: 'Trả lời khách Combo B!',
        statusTag: 'Đang gõ',
        inputSample: 'Khách hỏi Fanpage: "Combo này còn không shop, ship Q3 bao nhiêu?"',
        outputSample: 'Báo giá trong 3 giây, phí ship 25k và xin SĐT lên đơn nháp.',
      },
      {
        agentId: 'AG-10',
        targetSpotKey: 'AG-10',
        title: 'Nhập liệu CRM',
        timeLabel: '23:46',
        bubble: 'Đã ghi SĐT vào CRM!',
        statusTag: 'Ghi sổ',
        inputSample: 'Khách để lại SĐT 0912***678, địa chỉ Q3.',
        outputSample: 'Tự động điền 1 dòng mới vào Google Sheets / CRM theo đúng cột.',
      },
      {
        agentId: 'AG-07',
        targetSpotKey: 'MEETING_TABLE',
        title: 'Bám đuổi lead',
        timeLabel: '09:00',
        bubble: 'Nhắc nhẹ khách chưa chốt!',
        statusTag: 'Follow-up',
        inputSample: 'Khách hỏi giá tối qua nhưng chưa chuyển khoản.',
        outputSample: 'Gửi tin nhắn nhắc nhẹ 09:00 sáng và tự dừng ngay khi khách chốt.',
      },
    ],
  },
  {
    id: 'hr-ops',
    label: 'Nhân sự & Ca',
    steps: [
      {
        agentId: 'AG-13',
        targetSpotKey: 'AG-13',
        title: 'Sàng lọc CV',
        timeLabel: '08:15',
        bubble: 'Lọc 24 CV → chọn 5!',
        statusTag: 'Chờ duyệt',
        inputSample: '24 hồ sơ ứng tuyển Tư vấn viên gửi qua form.',
        outputSample: 'Chấm sơ bộ theo tiêu chí, rút gọn 5 ứng viên phù hợp nhất.',
        approvalNote: 'Quản lý/HR duyệt danh sách mời phỏng vấn.',
      },
      {
        agentId: 'AG-15',
        targetSpotKey: 'MEETING_TABLE',
        title: 'Điều phối lịch ca',
        timeLabel: '14:20',
        bubble: 'Trình sếp duyệt đổi ca!',
        statusTag: 'Chờ duyệt',
        inputSample: 'Nhân viên A xin đổi ca tối T7 cho nhân viên B.',
        outputSample: 'Kiểm tra đủ định biên ca tối và gửi phiếu đề xuất cho quản lý.',
        approvalNote: 'Quản lý cửa hàng bấm xác nhận đổi ca.',
      },
    ],
  },
  {
    id: 'stock-finance',
    label: 'Kho & CEO',
    steps: [
      {
        agentId: 'AG-19',
        targetSpotKey: 'RECEPTION',
        title: 'Tồn kho & Công nợ',
        timeLabel: '17:30',
        bubble: 'Cảnh báo 3 mã sắp hết!',
        statusTag: 'Cảnh báo',
        inputSample: 'Tốc độ bán 3 ngày qua tăng mạnh ở 3 mã SKU chủ lực.',
        outputSample: 'Nhắc nhập hàng sớm & soạn nháp tin nhắc 4 hóa đơn đến hạn.',
        approvalNote: 'Chủ shop / Kế toán duyệt đặt hàng & chứng từ.',
      },
      {
        agentId: 'AG-01',
        targetSpotKey: 'MEETING_TABLE',
        title: 'Báo cáo cuối ngày',
        timeLabel: '21:00',
        bubble: 'Báo cáo 21:00 sẵn sàng!',
        statusTag: 'Hoàn tất',
        inputSample: 'Tổng hợp dữ liệu trong ngày từ các phòng ban.',
        outputSample: 'Gửi bản tin gọn 3 phút cho Chủ/CEO.',
      },
    ],
  },
];

export function HeroShiftBoard() {
  const { openAuthModal } = useAuthModal();
  const [presetId, setPresetId] = useState<string>(WORKFLOW_PRESETS[0].id);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [approvedDemo, setApprovedDemo] = useState<boolean>(false);

  const activePreset = WORKFLOW_PRESETS.find((w) => w.id === presetId) ?? WORKFLOW_PRESETS[0];
  const activeStep = activePreset.steps[stepIdx] ?? activePreset.steps[0];

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      setApprovedDemo(false);
      setStepIdx((prev) => (prev + 1) % activePreset.steps.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [isPlaying, activePreset.steps.length]);

  const handleSelectPreset = (id: string) => {
    setApprovedDemo(false);
    setPresetId(id);
    setStepIdx(0);
  };

  const handleCanvasAgentClick = (clickedId: string) => {
    setApprovedDemo(false);
    const idxInCurrent = activePreset.steps.findIndex((s) => s.agentId === clickedId);
    if (idxInCurrent !== -1) {
      setIsPlaying(false);
      setStepIdx(idxInCurrent);
      return;
    }
    for (const wf of WORKFLOW_PRESETS) {
      const foundIdx = wf.steps.findIndex((s) => s.agentId === clickedId);
      if (foundIdx !== -1) {
        setIsPlaying(false);
        setPresetId(wf.id);
        setStepIdx(foundIdx);
        return;
      }
    }
  };

  return (
    <section className="bg-white border-b border-[#E2E8F0]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-6 pb-8 sm:pt-7 sm:pb-10 space-y-5">
        {/* Tight 1-Row Editorial Header + CTAs */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <h1 className="font-serif text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-[-0.025em] leading-[1.12] text-[#0F172A]">
              Tuyển đúng vị trí bạn thiếu.{' '}
              <span className="text-[#0284C7]">Không phải trả lương trực ca.</span>
            </h1>
            <p className="text-sm text-[#475569] leading-relaxed">
              Thư viện nhân sự AI đa phòng ban làm việc 24/7 — chọn vị trí cần bật, nạp tài
              liệu của bạn và để hệ thống tự vận hành.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                trackEvent('click_cta_free', { location: 'hero' });
                openAuthModal({ mode: 'register', plan: 'free' });
              }}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold text-sm px-5 py-2.5 transition-colors cursor-pointer"
            >
              Nhận 1B Token Free
              <ArrowRight className="h-4 w-4" />
            </button>
            <Link
              href="/nhan-su-ai"
              className="inline-flex items-center justify-center rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#EFF6FF] text-[#0F172A] font-semibold text-sm px-4 py-2.5 transition-colors"
            >
              Xem thư viện vị trí →
            </Link>
          </div>
        </div>

        {/* Full-Width 12-Col Panoramic Pixel Office Frame (Fits 100% Above The Fold) */}
        <div
          className="rounded-2xl border border-[#BAE6FD] bg-white overflow-hidden"
          data-subject="pixel-office-panoramic"
        >
          {/* Compact Top Toolbar */}
          <div className="px-4 py-2 border-b border-[#BAE6FD] bg-[#EFF6FF] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#059669]" />
              <span className="font-mono text-xs font-bold text-[#0369A1]">PIXEL OFFICE 24/7</span>
              <span className="hidden sm:inline text-xs text-[#64748B]">
                · 3 khu vực liên thông · Bấm trực tiếp vào nhân vật
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {WORKFLOW_PRESETS.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => handleSelectPreset(wf.id)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                    wf.id === activePreset.id
                      ? 'bg-[#0284C7] text-white'
                      : 'bg-white text-[#475569] border border-[#CBD5E1] hover:text-[#0F172A]'
                  }`}
                >
                  {wf.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Tạm dừng' : 'Chạy luồng'}
                className="p-1.5 rounded-md border border-[#CBD5E1] bg-white text-[#0284C7] hover:bg-[#E0F2FE] cursor-pointer"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* Full 12-Column Panoramic Pixel Office Canvas */}
          <PixelOfficeCanvas
            activeAgentId={activeStep.agentId}
            targetSpotKey={activeStep.targetSpotKey}
            bubbleText={activeStep.bubble}
            onSelectAgent={handleCanvasAgentClick}
          />

          {/* Compact Integrated Horizontal Live Activity Bar (Zero dead space!) */}
          <div className="px-4 py-3 border-t border-[#BAE6FD] bg-[#F8FAFC] grid grid-cols-1 lg:grid-cols-12 gap-3 items-center text-xs">
            <div className="lg:col-span-3 flex items-center gap-2.5">
              <span className="font-mono font-bold text-[#0369A1] bg-[#E0F2FE] border border-[#BAE6FD] px-2 py-0.5 rounded shrink-0">
                {activeStep.agentId} · {activeStep.timeLabel}
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-[#0F172A] truncate">{activeStep.title}</p>
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#059669]">
                  <CheckCircle2 className="h-3 w-3" />
                  {activeStep.statusTag}
                </p>
              </div>
            </div>

            <div className="lg:col-span-4 border-l-0 lg:border-l border-[#CBD5E1] lg:pl-3">
              <span className="font-semibold text-[#64748B]">Đầu vào: </span>
              <span className="text-[#0F172A]">{activeStep.inputSample}</span>
            </div>

            <div className="lg:col-span-5 border-l-0 lg:border-l border-[#CBD5E1] lg:pl-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="font-semibold text-[#0369A1]">AI xử lý: </span>
                <span className="text-[#0F172A]">{activeStep.outputSample}</span>
              </div>
              {activeStep.approvalNote && (
                <button
                  type="button"
                  onClick={() => setApprovedDemo(true)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold shrink-0 cursor-pointer ${
                    approvedDemo
                      ? 'bg-[#059669] text-white'
                      : 'bg-[#0284C7] text-white hover:bg-[#0369A1]'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {approvedDemo ? 'Đã duyệt' : 'Duyệt ngay'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
