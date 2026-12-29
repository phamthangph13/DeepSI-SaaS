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
    label: 'Chốt đơn 24/7',
    steps: [
      {
        agentId: 'AG-01',
        targetSpotKey: 'AG-01',
        title: 'Trực chat 24/7',
        timeLabel: '23:45',
        bubble: 'Khách hỏi Combo B!',
        statusTag: 'DeepSI-M1',
        inputSample: 'Khách nhắn Fanpage: "Combo B còn không shop, mua 5 bộ có chiết khấu không?"',
        outputSample: 'Báo giá niêm yết trong 2 giây → khớp điều kiện "xin chiết khấu" → bàn giao AG-02.',
      },
      {
        agentId: 'AG-02',
        targetSpotKey: 'AG-02',
        title: 'Tư vấn & Chốt đơn',
        timeLabel: '23:46',
        bubble: 'Áp ưu đãi 10% & xin SĐT!',
        statusTag: 'Chốt đơn',
        inputSample: 'Nhận ngữ cảnh từ AG-01 (được quyền đọc SOP Chiết khấu VIP).',
        outputSample: 'Gửi mức giảm 10% đúng SOP, chốt tên + SĐT + địa chỉ khách hàng.',
      },
      {
        agentId: 'AG-10',
        targetSpotKey: 'AG-10',
        title: 'Ghi CRM & Báo Telegram',
        timeLabel: '23:47',
        bubble: 'Đã ghi Sheet & báo Group!',
        statusTag: 'Tự động',
        inputSample: 'Khách chốt 5 Combo B · SĐT 0912***678 · Q3 TP.HCM.',
        outputSample: 'Tự ghi 1 dòng mới vào Google Sheets Đơn Hàng & bắn thông báo về Telegram chủ shop.',
      },
    ],
  },
  {
    id: 'booking-followup',
    label: 'Đặt lịch & Bám lead',
    steps: [
      {
        agentId: 'AG-04',
        targetSpotKey: 'AG-04',
        title: 'Đặt lịch & Xác nhận',
        timeLabel: '10:15',
        bubble: 'Còn trống 15:00 chiều nay!',
        statusTag: 'Sheets Live',
        inputSample: 'Khách nhắn Zalo OA muốn đặt lịch tư vấn chiều thứ 7.',
        outputSample: 'Tra lịch trống Google Sheets, chốt khung 15:00 & đặt hẹn nhắc trước 2 giờ.',
      },
      {
        agentId: 'AG-07',
        targetSpotKey: 'MEETING_TABLE',
        title: 'Bám đuổi chưa chốt',
        timeLabel: '19:00',
        bubble: 'Nhắc nhẹ khách hỏi giá!',
        statusTag: 'Follow-up',
        inputSample: 'Khách hỏi giá sáng nay trên Instagram DM nhưng im lặng.',
        outputSample: 'Gửi tin nhắc nhẹ trong cửa sổ 24h và tự dừng ngay khi khách phản hồi.',
      },
    ],
  },
  {
    id: 'after-sales',
    label: 'Sau bán & TikTok Shop',
    steps: [
      {
        agentId: 'AG-03',
        targetSpotKey: 'AG-03',
        title: 'Tra đơn & Sau bán',
        timeLabel: '14:20',
        bubble: 'Đơn đang giao tại Q.7!',
        statusTag: 'TikTok API',
        inputSample: 'Khách nhắn: "Đơn #TT8821 của em giao tới đâu rồi shop, hàng bị móp hộp?"',
        outputSample: 'Tra mã vận đơn TikTok Shop tức thì, hướng dẫn đổi trả & gửi cảnh báo quản lý.',
        approvalNote: 'Mọi yêu cầu hoàn tiền / đền bù được giữ lại và gửi nút duyệt qua Telegram.',
      },
      {
        agentId: 'AG-10',
        targetSpotKey: 'MEETING_TABLE',
        title: 'Báo cáo doanh thu 21:00',
        timeLabel: '21:00',
        bubble: 'Đã gửi báo cáo Telegram!',
        statusTag: 'Hoàn tất',
        inputSample: 'Tổng hợp số đơn chốt, tỷ lệ phản hồi & tồn kho từ Sheets + TikTok Shop.',
        outputSample: 'Gửi bản tin gọn 30 giây về Telegram của chủ shop mỗi 21:00.',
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
              Đội ngũ nhân sự AI chuyên sâu <strong>CSKH &amp; Sales</strong> chạy trên mô hình{' '}
              <strong>DeepSI-M1</strong> — nạp tài liệu &amp; phân quyền từng kênh để hệ thống tự
              trực chat, chốt đơn, ghi Google Sheets và báo Telegram 24/7.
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
