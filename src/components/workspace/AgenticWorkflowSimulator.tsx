'use client';

import { useState } from 'react';
import {
  Play,
  Sparkles,
  Bot,
  ShieldCheck,
  ShieldAlert,
  Wrench,
  ArrowRight,
  AlertCircle,
  Clock,
} from 'lucide-react';
import type { AgentWorkflowTemplate, PlatformConnection } from '@/lib/cmsStore';
import type { OrchestratorResult } from '@/lib/agentOrchestrator';

const SAMPLE_PROMPTS = [
  'Gói Mythos giá bao nhiêu shop? Bên mình mua cho 15 nhân sự có chiết khấu thêm không?',
  'Đơn hàng #TT9912 của em giao tới đâu rồi shop, hộp bị móp mình muốn hỏi đổi trả.',
  'Shop ơi mình muốn đặt lịch tư vấn chiều mai lúc 15:00, SĐT 0912345678.',
];

export function AgenticWorkflowSimulator({
  templates,
  connections,
}: {
  templates: AgentWorkflowTemplate[];
  connections: PlatformConnection[];
}) {
  const [templateId, setTemplateId] = useState(templates[0]?.id || '');
  const [connectionId, setConnectionId] = useState(connections[0]?.id || '');
  const [incomingText, setIncomingText] = useState(SAMPLE_PROMPTS[0]);
  const [isComment, setIsComment] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<OrchestratorResult | null>(null);

  const handleRun = async () => {
    if (incomingText.trim().length < 2) return;
    setRunning(true);
    setError('');
    setResult(null);
    try {
      const res = await fetch('/api/workspace/workflows/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateId: templateId || undefined,
          connectionId: connectionId || undefined,
          incomingText: incomingText.trim(),
          isComment,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Không thể chạy mô phỏng.');
      } else if (data.result) {
        setResult(data.result as OrchestratorResult);
      }
    } catch {
      setError('Lỗi kết nối khi chạy mô phỏng DeepSI-M1.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left: Input controls */}
      <div className="lg:col-span-5 rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#0284C7]">
            Dry-Run · DeepSI-M1 Multi-Agent Engine
          </span>
          <h3 className="text-sm font-bold text-[#0F172A] mt-0.5">
            Chạy thử Đội ngũ CSKH &amp; Sales trước khi bật thật
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Kiểm chứng trực tiếp luồng bàn giao giữa các Agent, tài liệu nào được đọc / bị Cấm xem
            và công cụ nào được gọi — không gửi tin ra ngoài khách hàng.
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">
              Chọn Quy trình phối hợp (Bước 3)
            </label>
            <select
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A]"
            >
              <option value="">(Mặc định theo kênh đang chọn)</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.nodes.length} khối · {t.edges.length} luồng)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">
              Giả lập tin nhắn đến từ tài sản / kênh
            </label>
            <select
              value={connectionId}
              onChange={(e) => setConnectionId(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A]"
            >
              <option value="">(Kênh thử nghiệm chung)</option>
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.accountLabel} ({c.platformName})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">
              Tin nhắn giả lập của khách hàng
            </label>
            <textarea
              rows={4}
              value={incomingText}
              onChange={(e) => setIncomingText(e.target.value)}
              placeholder="Nhập câu hỏi hoặc yêu cầu thử của khách hàng..."
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A]"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {SAMPLE_PROMPTS.map((sample, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setIncomingText(sample)}
                  className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#0284C7] px-2 py-1 text-[10px] font-medium text-[#475569] cursor-pointer"
                >
                  Mẫu #{idx + 1}
                </button>
              ))}
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
            <input
              type="checkbox"
              checked={isComment}
              onChange={(e) => setIsComment(e.target.checked)}
              className="accent-[#0284C7]"
            />
            Giả lập bình luận công khai dưới bài viết (thay vì tin nhắn Inbox)
          </label>

          {error && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#DC2626] flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={running || incomingText.trim().length < 2}
            onClick={handleRun}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold py-2.5 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? 'DeepSI-M1 đang chạy chuỗi Agent...' : 'Chạy mô phỏng trên DeepSI-M1'}
          </button>
        </div>
      </div>

      {/* Right: Live Execution Trace + Final Reply */}
      <div className="lg:col-span-7 space-y-4">
        {!result ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-10 text-center space-y-2">
            <Sparkles className="h-6 w-6 text-[#0284C7] mx-auto" />
            <p className="text-xs font-bold text-[#0F172A]">Sẵn sàng mô phỏng đội ngũ Agentic</p>
            <p className="text-xs text-[#64748B] max-w-md mx-auto">
              Bấm <strong>Chạy mô phỏng trên DeepSI-M1</strong> bên trái để quan sát từng bước
              nhân sự tiếp nhận, danh sách tài liệu được đọc / bị cấm xem, handoff và kết quả gọi
              công cụ.
            </p>
          </div>
        ) : (
          <>
            {/* Final Reply Card */}
            <div className="rounded-xl border-2 border-[#0284C7] bg-[#EFF6FF] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0369A1]">
                  <Bot className="h-4 w-4" />
                  Phản hồi cuối từ {result.finalAgentId} ({result.finalAgentTitle})
                </span>
                <div className="flex items-center gap-2 font-mono text-[10px] text-[#475569]">
                  <span className="rounded bg-white border border-[#BAE6FD] px-2 py-0.5 font-bold text-[#0284C7]">
                    {result.provider}
                  </span>
                  <span>{result.totalTokens.toLocaleString('vi-VN')} tokens</span>
                </div>
              </div>
              <p className="rounded-lg border border-[#BAE6FD] bg-white p-3.5 text-xs text-[#0F172A] whitespace-pre-wrap leading-relaxed">
                {result.replyText}
              </p>
              {result.escalatedToHuman && (
                <p className="text-[11px] font-semibold text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] rounded px-2.5 py-1.5">
                  ⚠ Ca này đã kích hoạt Escalate — hệ thống sẽ tạm dừng AI và báo quản lý vào tiếp quản.
                </p>
              )}
            </div>

            {/* Step-by-step Trace */}
            <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 space-y-3">
              <h4 className="text-xs font-bold text-[#0F172A]">
                Dấu vết thực thi từng bước ({result.trace.length} bước)
              </h4>
              <div className="space-y-3">
                {result.trace.map((step) => (
                  <div
                    key={step.stepIndex}
                    className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#0F172A]">
                        Bước {step.stepIndex}:{' '}
                        <span className="text-[#0284C7]">
                          {step.agentId} — {step.agentTitle}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#64748B]">
                        <Clock className="h-3 w-3" />
                        {step.durationMs}ms · {step.tokensUsed} tokens · {step.enabledToolsCount}{' '}
                        tools
                      </span>
                    </div>

                    {/* Profile + Custom .md */}
                    <div className="flex flex-wrap gap-1.5 text-[10px]">
                      <span className="rounded bg-white border border-[#CBD5E1] px-2 py-0.5 font-semibold text-[#334155]">
                        Bộ mặc định: {step.usedDefaultProfile ? 'Bật' : 'Tắt'}
                      </span>
                      {step.customProfileTitles.map((ct) => (
                        <span
                          key={ct}
                          className="rounded bg-[#EFF6FF] border border-[#BAE6FD] px-2 py-0.5 font-semibold text-[#0369A1]"
                        >
                          Custom .md: {ct}
                        </span>
                      ))}
                    </div>

                    {/* Permitted vs Denied Docs */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded border border-[#BAE6FD] bg-white p-2 space-y-1">
                        <p className="font-semibold text-[#0369A1] flex items-center gap-1">
                          <ShieldCheck className="h-3 w-3" />
                          Tài liệu ĐƯỢC ĐỌC ({step.permittedDocTitles.length})
                        </p>
                        <p className="text-[#475569]">
                          {step.permittedDocTitles.length > 0
                            ? step.permittedDocTitles.join(', ')
                            : 'Không có tài liệu nào'}
                        </p>
                      </div>
                      <div className="rounded border border-[#FECACA] bg-white p-2 space-y-1">
                        <p className="font-semibold text-[#DC2626] flex items-center gap-1">
                          <ShieldAlert className="h-3 w-3" />
                          Tài liệu BỊ CẤM XEM ({step.deniedDocTitles.length})
                        </p>
                        <p className="text-[#475569]">
                          {step.deniedDocTitles.length > 0
                            ? step.deniedDocTitles.join(', ')
                            : 'Không có tài liệu bị chặn'}
                        </p>
                      </div>
                    </div>

                    {/* Tool Logs */}
                    {step.toolLogs.length > 0 && (
                      <div className="space-y-1 pt-1">
                        {step.toolLogs.map((tl, idx) => (
                          <div
                            key={idx}
                            className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[11px] flex items-start gap-2"
                          >
                            <Wrench className="h-3.5 w-3.5 text-[#0284C7] shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <span className="font-bold text-[#0F172A]">{tl.toolLabel}</span>{' '}
                              <span className="font-mono text-[10px] text-[#64748B]">
                                ({tl.toolKey})
                              </span>
                              <p className="text-[#334155] mt-0.5">{tl.outcome}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {step.handoffToAgentId && (
                      <div className="inline-flex items-center gap-1.5 rounded-md bg-[#0284C7] text-white px-2.5 py-1 text-[11px] font-semibold">
                        <ArrowRight className="h-3 w-3" />
                        Chuyển ca sang {step.handoffToAgentId} ({step.handoffReason})
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
