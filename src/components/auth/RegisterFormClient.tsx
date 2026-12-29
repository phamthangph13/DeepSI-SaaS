'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, AlertCircle, Check } from 'lucide-react';
import { BUSINESS_MODELS, type BusinessModelId } from '@/data/agents';
import { MYTHOS_CYCLES, type BillingCycleId } from '@/data/pricing';
import type { PlanTier } from '@/lib/saasStore';
import { trackEvent } from '@/lib/tracking';
import { SocialAuthButtons } from '@/components/auth/SocialAuthButtons';
import { evaluatePasswordRules } from '@/lib/passwordPolicy';
import { PasswordStrengthChecklist } from '@/components/shared/PasswordStrengthChecklist';

export function RegisterFormClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialPlan: PlanTier = searchParams.get('plan') === 'mythos' ? 'mythos' : 'free';
  const rawCycle = searchParams.get('cycle');
  const initialCycle: BillingCycleId =
    rawCycle === '1m' || rawCycle === '3m' || rawCycle === '6m' || rawCycle === '1y'
      ? rawCycle
      : '6m';
  const agentSlug = searchParams.get('agent') ?? '';

  const [plan, setPlan] = useState<PlanTier>(initialPlan);
  const [billingCycle, setBillingCycle] = useState<BillingCycleId>(initialCycle);
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessModel, setBusinessModel] = useState<BusinessModelId>('ho-kinh-doanh');
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [acceptedPolicies, setAcceptedPolicies] = useState(false);
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!acceptedPolicies) {
      setError('Vui lòng đọc và đồng ý với Điều khoản & Chính sách quyền riêng tư.');
      return;
    }
    const passCheck = evaluatePasswordRules(password);
    if (!passCheck.isValid) {
      setError(passCheck.firstError || 'Mật khẩu chưa đạt chuẩn bảo mật.');
      return;
    }
    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          businessName,
          businessModel,
          email: contact,
          password,
          plan,
          billingCycle,
          agentSlug: agentSlug || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể đăng ký lúc này.');
      } else {
        setOtpStep(true);
      }
    } catch {
      setError('Lỗi kết nối máy chủ. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: contact, otp: otpCode, action: 'verify' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Mã OTP chưa đúng.');
      } else {
        trackEvent(plan === 'mythos' ? 'submit_lead_mythos' : 'click_cta_free', {
          source: 'saas-register-otp',
          plan,
          billingCycle,
        });
        router.push('/workspace');
        router.refresh();
      }
    } catch {
      setError('Lỗi kết nối máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left: Plan Summary */}
      <div className="lg:col-span-5 space-y-5">
        <div className="border-b border-[#E2E8F0] pb-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0369A1] mb-2">
            KHỞI TẠO KHÔNG GIAN LÀM VIỆC SAAS
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
            Đăng ký tài khoản DeepSI
          </h1>
          <p className="mt-2 text-sm text-[#475569] leading-relaxed">
            Sử dụng trực tiếp trên website: bật vị trí nhân sự AI, nạp bảng giá/SOP và giao việc
            vận hành 24/7 ngay sau khi tạo tài khoản.
          </p>
        </div>

        {/* Plan Switcher */}
        <div className="border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0F172A]">
            Chọn gói sử dụng
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPlan('free')}
              className={`p-3 text-left border cursor-pointer transition-colors ${
                plan === 'free'
                  ? 'bg-[#0369A1] text-white border-[#0369A1]'
                  : 'bg-white text-[#0F172A] border-[#CBD5E1] hover:bg-[#EFF6FF]'
              }`}
            >
              <p className="text-sm font-bold">Gói Free</p>
              <p className={`text-xs mt-0.5 ${plan === 'free' ? 'text-[#E0F2FE]' : 'text-[#64748B]'}`}>
                1B token / tháng
              </p>
            </button>
            <button
              type="button"
              onClick={() => setPlan('mythos')}
              className={`p-3 text-left border cursor-pointer transition-colors ${
                plan === 'mythos'
                  ? 'bg-[#0369A1] text-white border-[#0369A1]'
                  : 'bg-white text-[#0F172A] border-[#CBD5E1] hover:bg-[#EFF6FF]'
              }`}
            >
              <p className="text-sm font-bold">Gói Mythos</p>
              <p
                className={`text-xs mt-0.5 ${
                  plan === 'mythos' ? 'text-[#E0F2FE]' : 'text-[#64748B]'
                }`}
              >
                Không giới hạn token
              </p>
            </button>
          </div>

          {plan === 'mythos' && (
            <div className="pt-2">
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Chu kỳ Mythos
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {MYTHOS_CYCLES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setBillingCycle(c.id)}
                    className={`px-2.5 py-2 text-xs font-medium border cursor-pointer ${
                      billingCycle === c.id
                        ? 'bg-[#EFF6FF] border-[#0369A1] text-[#0369A1] font-semibold'
                        : 'bg-white border-[#CBD5E1] text-[#475569]'
                    }`}
                  >
                    {c.label} {c.badge ? `· ${c.badge}` : ''}
                  </button>
                ))}
              </div>
            </div>
          )}

          <ul className="pt-2 border-t border-[#E2E8F0] space-y-1.5 text-xs text-[#334155]">
            <li className="flex items-start gap-2">
              <Check className="h-3.5 w-3.5 text-[#0369A1] shrink-0 mt-0.5" />
              <span>Bật sẵn các vị trí cốt lõi để chạy thử ngay trong Workspace.</span>
            </li>
            <li className="flex items-start gap-2">
              <Check className="h-3.5 w-3.5 text-[#0369A1] shrink-0 mt-0.5" />
              <span>Nạp tài liệu bảng giá, sản phẩm, SOP không cần biết code.</span>
            </li>
          </ul>
        </div>

      </div>

      {/* Right: Registration Form */}
      <div className="lg:col-span-7 border border-[#CBD5E1] bg-white p-6 sm:p-8">
        {otpStep ? (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <h2 className="text-lg font-bold text-[#0F172A]">Xác minh OTP 6 số</h2>
            <p className="text-xs sm:text-sm text-[#475569]">
              Mã OTP đã gửi về email <strong>{contact}</strong>. Nếu không xác minh trong 15 phút,
              tài khoản tạm sẽ tự động bị xóa.
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Mã OTP 6 chữ số
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full border border-[#CBD5E1] px-3 py-2.5 text-center font-mono text-lg font-bold tracking-[0.4em] text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
              />
            </div>
            {error && (
              <div className="border border-[#FECACA] bg-[#FEF2F2] p-3 flex items-center gap-2 text-xs text-[#991B1B]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <button
              type="submit"
              disabled={loading || otpCode.length !== 6}
              className="w-full inline-flex items-center justify-center gap-2 bg-[#0369A1] hover:bg-[#075985] disabled:opacity-50 text-white font-semibold text-sm px-5 py-3.5 cursor-pointer"
            >
              {loading ? 'Đang xác minh...' : 'Xác minh & Kích hoạt tài khoản'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="reg-name" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Họ và tên <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="reg-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyễn Văn A"
                className="w-full border border-[#CBD5E1] px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="reg-biz" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Tên cửa hàng / Công ty
              </label>
              <input
                id="reg-biz"
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Shop Minh Anh / Công ty ABC"
                className="w-full border border-[#CBD5E1] px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-model" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
              Mô hình vận hành
            </label>
            <select
              id="reg-model"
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
            <label htmlFor="reg-contact" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
              Email đăng ký <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="reg-contact"
              type="email"
              required
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="ban@email.com"
              className="w-full border border-[#CBD5E1] px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-pass" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
              Mật khẩu <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="reg-pass"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 8 ký tự, chữ hoa, số & ký tự đặc biệt"
              className="w-full border border-[#CBD5E1] px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
            />
            <div className="mt-2">
              <PasswordStrengthChecklist password={password} />
            </div>
          </div>

          {error && (
            <div className="border border-[#FECACA] bg-[#FEF2F2] p-3 flex items-center gap-2 text-xs text-[#991B1B]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <label className="flex items-start gap-2.5 pt-1 text-xs text-[#475569] cursor-pointer">
            <input
              type="checkbox"
              required
              checked={acceptedPolicies}
              onChange={(e) => setAcceptedPolicies(e.target.checked)}
              className="mt-0.5 h-4 w-4 border-[#CBD5E1] accent-[#0369A1] shrink-0 cursor-pointer"
            />
            <span className="leading-relaxed">
              Tôi đã đọc và đồng ý với{' '}
              <Link
                href="/chinh-sach/dieu-khoan"
                target="_blank"
                className="text-[#0369A1] font-semibold underline"
              >
                Điều khoản &amp; Quyền riêng tư
              </Link>
              ,{' '}
              <Link
                href="/chinh-sach/bao-mat"
                target="_blank"
                className="text-[#0369A1] font-semibold underline"
              >
                Chính sách bảo mật
              </Link>{' '}
              và{' '}
              <Link
                href="/chinh-sach/fair-use"
                target="_blank"
                className="text-[#0369A1] font-semibold underline"
              >
                Fair Use
              </Link>
              .
            </span>
          </label>

          <button
            type="submit"
            disabled={loading || !acceptedPolicies}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#0369A1] hover:bg-[#075985] disabled:opacity-50 text-white font-semibold text-sm px-5 py-3.5 cursor-pointer"
          >
            {loading
              ? 'Đang khởi tạo Workspace...'
              : plan === 'mythos'
                ? 'Tạo tài khoản & Kích hoạt Mythos'
                : 'Tạo tài khoản Free (Nhận 1B Token)'}
            <ArrowRight className="h-4 w-4" />
          </button>

          <p className="text-center text-xs text-[#64748B] pt-2">
            Đã có tài khoản?{' '}
            <Link href="/dang-nhap" className="text-[#0369A1] font-semibold hover:underline">
              Đăng nhập vào Workspace
            </Link>
          </p>

          <SocialAuthButtons
            plan={plan}
            cycle={billingCycle}
            agentSlug={agentSlug}
            requirePolicyCheck
            policyAccepted={acceptedPolicies}
            onPolicyError={() =>
              setError('Vui lòng tick đồng ý Điều khoản & Chính sách quyền riêng tư trước khi tiếp tục.')
            }
          />
        </form>
        )}
      </div>
    </div>
  );
}
