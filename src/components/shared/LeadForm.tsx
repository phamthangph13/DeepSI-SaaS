'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { BUSINESS_MODELS, type AgentRole, type BusinessModelId } from '@/data/agents';
import { MYTHOS_CYCLES, type BillingCycleId } from '@/data/pricing';
import { trackEvent } from '@/lib/tracking';
import { CheckCircle2, AlertCircle } from 'lucide-react';

export type LeadInterestType = 'free' | 'mythos' | 'custom-role' | 'it-support';

interface LeadFormProps {
  defaultInterestType?: LeadInterestType;
  defaultBillingCycle?: BillingCycleId;
  defaultAgentSlug?: string;
  compact?: boolean;
  heading?: string;
  subheading?: string;
}

export function LeadForm({
  defaultInterestType = 'free',
  defaultBillingCycle = '6m',
  defaultAgentSlug = '',
  compact = false,
  heading,
  subheading,
}: LeadFormProps) {
  const [fullName, setFullName] = useState('');
  const [phoneOrZalo, setPhoneOrZalo] = useState('');
  const [email, setEmail] = useState('');
  const [businessModel, setBusinessModel] = useState<BusinessModelId>('ho-kinh-doanh');
  const [interestType, setInterestType] = useState<LeadInterestType>(defaultInterestType);
  const [billingCycle, setBillingCycle] = useState<BillingCycleId>(defaultBillingCycle);
  const [selectedAgentSlug, setSelectedAgentSlug] = useState(defaultAgentSlug);
  const [liveAgents, setLiveAgents] = useState<AgentRole[]>([]);
  const [note, setNote] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/public/catalog');
      if (!active || !res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.agents)) setLiveAgents(data.agents);
    })();
    return () => {
      active = false;
    };
  }, []);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [feedback, setFeedback] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatus('idle');
    setFeedback('');

    try {
      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          phoneOrZalo,
          email: email || undefined,
          businessModel,
          interestType,
          billingCycle: interestType === 'mythos' ? billingCycle : undefined,
          selectedAgentSlug: selectedAgentSlug || undefined,
          note: note || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setStatus('error');
        setFeedback(data.error || 'Vui lòng kiểm tra lại thông tin.');
      } else {
        setStatus('success');
        setFeedback(
          data.message ||
            'Đã ghi nhận yêu cầu! Đội ngũ IT Support của DeepSI sẽ liên hệ bạn qua Zalo/SĐT trong thời gian sớm nhất.'
        );
        if (interestType === 'mythos') {
          trackEvent('submit_lead_mythos', { billingCycle, businessModel });
        } else if (interestType === 'custom-role') {
          trackEvent('click_custom_role_request', { businessModel });
        } else {
          trackEvent('click_cta_free', { interestType, businessModel });
        }
        setFullName('');
        setPhoneOrZalo('');
        setEmail('');
        setNote('');
      }
    } catch {
      setStatus('error');
      setFeedback('Không thể gửi yêu cầu lúc này. Vui lòng thử lại sau ít phút.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="border border-[#E2E8F0] bg-white p-5 sm:p-7">
      {heading && (
        <div className="mb-5 pb-4 border-b border-[#E2E8F0]">
          <h3 className="text-lg sm:text-xl font-semibold text-[#0F172A]">{heading}</h3>
          {subheading && <p className="mt-1 text-sm text-[#475569]">{subheading}</p>}
        </div>
      )}

      {status === 'success' ? (
        <div className="border border-[#BAE6FD] bg-[#EFF6FF] p-5 flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 text-[#0369A1] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-[#0F172A]">Đăng ký thành công</p>
            <p className="mt-1 text-sm text-[#475569]">{feedback}</p>
            <button
              type="button"
              onClick={() => setStatus('idle')}
              className="mt-3 text-xs font-medium text-[#0369A1] underline cursor-pointer"
            >
              Gửi thêm yêu cầu khác
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className={`grid grid-cols-1 ${compact ? '' : 'sm:grid-cols-2'} gap-4`}>
            <div>
              <label htmlFor="lead-name" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Họ và tên <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="lead-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyễn Văn A"
                className="w-full border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0369A1] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="lead-phone" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Số điện thoại / Zalo <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="lead-phone"
                type="text"
                required
                value={phoneOrZalo}
                onChange={(e) => setPhoneOrZalo(e.target.value)}
                placeholder="09xx xxx xxx"
                className="w-full border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0369A1] focus:outline-none"
              />
            </div>
          </div>

          <div className={`grid grid-cols-1 ${compact ? '' : 'sm:grid-cols-2'} gap-4`}>
            <div>
              <label htmlFor="lead-model" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Mô hình kinh doanh
              </label>
              <select
                id="lead-model"
                value={businessModel}
                onChange={(e) => setBusinessModel(e.target.value as BusinessModelId)}
                className="w-full border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
              >
                {BUSINESS_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="lead-interest" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Nhu cầu triển khai
              </label>
              <select
                id="lead-interest"
                value={interestType}
                onChange={(e) => setInterestType(e.target.value as LeadInterestType)}
                className="w-full border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
              >
                <option value="free">Nhận gói Free (1B token/tháng)</option>
                <option value="mythos">Tư vấn nâng cấp gói Mythos</option>
                <option value="it-support">Đặt lịch IT Support 1-1</option>
                <option value="custom-role">Đặt dựng vị trí AI thiết kế riêng</option>
              </select>
            </div>
          </div>

          {interestType === 'mythos' && (
            <div>
              <label htmlFor="lead-cycle" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Chu kỳ Mythos quan tâm
              </label>
              <select
                id="lead-cycle"
                value={billingCycle}
                onChange={(e) => setBillingCycle(e.target.value as BillingCycleId)}
                className="w-full border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
              >
                {MYTHOS_CYCLES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} {c.badge ? `(${c.badge})` : ''} — {c.discountNote}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!compact && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="lead-email" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  Email (không bắt buộc)
                </label>
                <input
                  id="lead-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ban@congty.vn"
                  className="w-full border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0369A1] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="lead-agent" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  Vị trí AI ưu tiên bật trước
                </label>
                <select
                  id="lead-agent"
                  value={selectedAgentSlug}
                  onChange={(e) => setSelectedAgentSlug(e.target.value)}
                  className="w-full border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
                >
                  <option value="">-- Chưa chọn / Cần tư vấn thêm --</option>
                  {liveAgents.map((ag) => (
                    <option key={ag.id} value={ag.slug}>
                      {ag.id} · {ag.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="lead-note" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
              {interestType === 'custom-role'
                ? 'Mô tả đầu việc lặp lại cần IT đóng gói thành vị trí riêng'
                : 'Ghi chú ngành hàng / kênh đang dùng (Zalo, Fanpage, Google Sheets...)'}
            </label>
            <textarea
              id="lead-note"
              rows={compact ? 2 : 3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: Shop thời trang, cần trực chat đêm trên Fanpage và lọc đơn vào Google Sheets..."
              className="w-full border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0369A1] focus:outline-none"
            />
          </div>

          {status === 'error' && (
            <div className="border border-[#FECACA] bg-[#FEF2F2] p-3 flex items-center gap-2 text-xs text-[#991B1B]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-[#0369A1] hover:bg-[#075985] disabled:opacity-60 text-white font-semibold text-sm px-5 py-3 transition-colors cursor-pointer"
          >
            {submitting
              ? 'Đang gửi thông tin...'
              : interestType === 'mythos'
                ? 'Gửi yêu cầu tư vấn gói Mythos'
                : interestType === 'custom-role'
                  ? 'Gửi mô tả vị trí AI riêng cho IT'
                  : 'Đăng ký nhận 1B Token Free / Hỗ trợ triển khai'}
          </button>
        </form>
      )}
    </div>
  );
}
