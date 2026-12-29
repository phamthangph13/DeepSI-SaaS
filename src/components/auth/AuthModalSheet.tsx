'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { X, AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { useAuthModal } from '@/components/auth/AuthModalContext';
import { trackEvent } from '@/lib/tracking';
import { SocialAuthButtons } from '@/components/auth/SocialAuthButtons';
import { evaluatePasswordRules } from '@/lib/passwordPolicy';
import { PasswordStrengthChecklist } from '@/components/shared/PasswordStrengthChecklist';

export function AuthModalSheet() {
  const router = useRouter();
  const { isOpen, mode, plan, cycle: billingCycle, agentSlug, closeAuthModal, setMode } =
    useAuthModal();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedPolicies, setAcceptedPolicies] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Registration OTP verification state
  const [registerStep, setRegisterStep] = useState<'form' | 'otp'>('form');
  const [registerOtp, setRegisterOtp] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Forgot password 2-step state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStep, setForgotStep] = useState<'request' | 'verify' | 'done'>('request');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, closeAuthModal]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  if (!isOpen) return null;

  const switchMode = (nextMode: 'login' | 'register' | 'forgot') => {
    setError('');
    setInfoMsg('');
    setRegisterStep('form');
    setForgotStep('request');
    setMode(nextMode);
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setInfoMsg('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.requiresOtp) {
          setRegisterStep('otp');
          setMode('register');
          setInfoMsg('Tài khoản đang chờ xác minh OTP. Vui lòng nhập mã 6 số đã gửi về email.');
        } else {
          setError(data.error || 'Email hoặc mật khẩu chưa chính xác.');
        }
      } else {
        closeAuthModal();
        router.push('/workspace');
        router.refresh();
      }
    } catch {
      setError('Không thể kết nối máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!acceptedPolicies) {
      setError('Vui lòng đọc và đồng ý với Điều khoản sử dụng & Chính sách quyền riêng tư.');
      return;
    }
    const passCheck = evaluatePasswordRules(password);
    if (!passCheck.isValid) {
      setError(passCheck.firstError || 'Mật khẩu chưa đạt chuẩn bảo mật.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setLoading(true);
    setError('');
    setInfoMsg('');
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          businessName: fullName,
          businessModel: 'ho-kinh-doanh',
          email,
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
        setRegisterStep('otp');
        setResendCooldown(60);
        setInfoMsg(data.message || 'Mã OTP 6 số đã được gửi về email của bạn.');
      }
    } catch {
      setError('Lỗi kết nối máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyRegisterOtp = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setInfoMsg('');
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp: registerOtp, action: 'verify' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Mã OTP chưa hợp lệ.');
      } else {
        trackEvent(plan === 'mythos' ? 'submit_lead_mythos' : 'click_cta_free', {
          source: 'auth-modal-otp-verified',
          plan,
        });
        closeAuthModal();
        router.push('/workspace');
        router.refresh();
      }
    } catch {
      setError('Lỗi kết nối máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendRegisterOtp = async () => {
    if (resendCooldown > 0) return;
    setLoading(true);
    setError('');
    setInfoMsg('');
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, action: 'resend' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể gửi lại OTP.');
      } else {
        setResendCooldown(60);
        setInfoMsg(data.message || 'Đã gửi lại mã OTP mới.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotRequest = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setInfoMsg('');
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể gửi mã OTP.');
      } else {
        setForgotStep('verify');
        setInfoMsg(data.message);
      }
    } catch {
      setError('Lỗi kết nối máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotReset = async (e: FormEvent) => {
    e.preventDefault();
    const passCheck = evaluatePasswordRules(newPassword);
    if (!passCheck.isValid) {
      setError(passCheck.firstError || 'Mật khẩu mới chưa đạt chuẩn bảo mật.');
      return;
    }
    setLoading(true);
    setError('');
    setInfoMsg('');
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotEmail,
          otp: otpCode,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể đặt lại mật khẩu.');
      } else {
        setForgotStep('done');
      }
    } catch {
      setError('Lỗi kết nối máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={closeAuthModal}
    >
      <div
        className="w-full max-w-[440px] bg-white border border-[#CBD5E1] overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] bg-[#EFF6FF] flex items-center justify-between gap-3">
          <div>
            <h2 id="auth-modal-title" className="text-base font-bold text-[#0F172A]">
              {mode === 'login'
                ? 'Đăng nhập deepsi'
                : mode === 'register'
                  ? registerStep === 'otp'
                    ? 'Xác minh Email bằng OTP'
                    : 'Tạo tài khoản mới'
                  : 'Quên mật khẩu'}
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              {mode === 'login'
                ? 'Truy cập Workspace vận hành nhân sự AI của bạn'
                : mode === 'register'
                  ? registerStep === 'otp'
                    ? 'Nhập mã 6 chữ số đã gửi về email (hiệu lực 15 phút)'
                    : 'Đăng ký bằng Email để nhận 1 tỷ token Free mỗi tháng'
                  : 'Khôi phục quyền truy cập qua mã OTP gửi về Email'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Đóng"
            className="p-1.5 border border-[#CBD5E1] bg-white text-[#475569] hover:text-[#0F172A] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="grid grid-cols-3 border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`py-2.5 border-b-2 cursor-pointer ${
              mode === 'login'
                ? 'border-[#0369A1] text-[#0369A1] bg-white'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`py-2.5 border-b-2 cursor-pointer ${
              mode === 'register'
                ? 'border-[#0369A1] text-[#0369A1] bg-white'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            Đăng ký
          </button>
          <button
            type="button"
            onClick={() => switchMode('forgot')}
            className={`py-2.5 border-b-2 cursor-pointer ${
              mode === 'forgot'
                ? 'border-[#0369A1] text-[#0369A1] bg-white'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            Quên mật khẩu
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {error && (
            <div className="border border-[#FECACA] bg-[#FEF2F2] p-3 flex items-center gap-2 text-xs text-[#991B1B]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {infoMsg && (
            <div className="border border-[#BAE6FD] bg-[#EFF6FF] p-3 text-xs text-[#0369A1]">
              {infoMsg}
            </div>
          )}

          {/* LOGIN */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ban@email.com"
                  className="w-full border border-[#CBD5E1] px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-[#0F172A]">Mật khẩu</label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs text-[#0369A1] hover:underline cursor-pointer"
                  >
                    Quên mật khẩu?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu"
                    className="w-full border border-[#CBD5E1] pl-3 pr-10 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 bg-[#0369A1] hover:bg-[#075985] disabled:opacity-60 text-white text-sm font-semibold py-2.5 cursor-pointer"
              >
                {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
                <ArrowRight className="h-4 w-4" />
              </button>

              <p className="text-center text-xs text-[#64748B] pt-1">
                Chưa có tài khoản?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="text-[#0369A1] font-semibold hover:underline cursor-pointer"
                >
                  Đăng ký bằng Email
                </button>
              </p>

              <SocialAuthButtons plan={plan} cycle={billingCycle} agentSlug={agentSlug} />
            </form>
          )}

          {/* REGISTER */}
          {mode === 'register' && registerStep === 'form' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Họ và tên <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className="w-full border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Email <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ban@email.com"
                  className="w-full border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Mật khẩu <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 8 ký tự, chữ hoa, số & ký tự đặc biệt"
                  className="w-full border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
                />
                {password.length > 0 && (
                  <div className="mt-2">
                    <PasswordStrengthChecklist password={password} />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Nhập lại mật khẩu <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
                />
              </div>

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
                className="w-full inline-flex items-center justify-center gap-2 bg-[#0369A1] hover:bg-[#075985] disabled:opacity-50 text-white text-sm font-semibold py-2.5 cursor-pointer"
              >
                {loading ? 'Đang gửi mã OTP...' : 'Tiếp tục & Nhận mã OTP'}
                <ArrowRight className="h-4 w-4" />
              </button>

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

          {/* REGISTER STEP 2: VERIFY 6-DIGIT EMAIL OTP */}
          {mode === 'register' && registerStep === 'otp' && (
            <form onSubmit={handleVerifyRegisterOtp} className="space-y-4">
              <p className="text-xs text-[#475569] leading-relaxed">
                Chúng tôi đã gửi mã OTP 6 chữ số tới <strong>{email}</strong>. Nếu không xác minh
                trong vòng <strong>15 phút</strong>, tài khoản tạm sẽ tự động bị xóa khỏi hệ thống.
              </p>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Mã OTP 6 chữ số
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  value={registerOtp}
                  onChange={(e) => setRegisterOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full border border-[#CBD5E1] px-3 py-2.5 text-center font-mono text-lg font-bold tracking-[0.4em] text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading || registerOtp.length !== 6}
                className="w-full inline-flex items-center justify-center gap-2 bg-[#0369A1] hover:bg-[#075985] disabled:opacity-50 text-white text-sm font-semibold py-2.5 cursor-pointer"
              >
                {loading ? 'Đang xác minh...' : 'Xác minh OTP & Kích hoạt'}
                <ArrowRight className="h-4 w-4" />
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => setRegisterStep('form')}
                  className="text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  ← Đổi email khác
                </button>
                <button
                  type="button"
                  disabled={loading || resendCooldown > 0}
                  onClick={handleResendRegisterOtp}
                  className="text-[#0369A1] font-semibold disabled:text-[#94A3B8] hover:underline cursor-pointer"
                >
                  {resendCooldown > 0 ? `Gửi lại sau ${resendCooldown}s` : 'Gửi lại mã OTP'}
                </button>
              </div>
            </form>
          )}

          {/* FORGOT PASSWORD */}
          {mode === 'forgot' && (
            <div className="space-y-3.5">
              {forgotStep === 'request' && (
                <form onSubmit={handleForgotRequest} className="space-y-3.5">
                  <p className="text-xs text-[#475569]">
                    Nhập địa chỉ Email đã đăng ký để nhận mã OTP 6 số đặt lại mật khẩu.
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">Email</label>
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="ban@email.com"
                      className="w-full border border-[#CBD5E1] px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-[#0369A1] hover:bg-[#075985] disabled:opacity-60 text-white text-sm font-semibold py-2.5 cursor-pointer"
                  >
                    {loading ? 'Đang gửi...' : 'Gửi mã OTP'}
                  </button>
                </form>
              )}

              {forgotStep === 'verify' && (
                <form onSubmit={handleForgotReset} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                      Mã OTP 6 số
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full border border-[#CBD5E1] px-3 py-2 text-center font-mono text-base font-bold tracking-[0.35em] text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                      Mật khẩu mới
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Tối thiểu 8 ký tự, chữ hoa, số & ký tự đặc biệt"
                      className="w-full border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
                    />
                    <div className="mt-2">
                      <PasswordStrengthChecklist password={newPassword} />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading || otpCode.length !== 6}
                    className="w-full bg-[#0369A1] hover:bg-[#075985] disabled:opacity-50 text-white text-sm font-semibold py-2.5 cursor-pointer"
                  >
                    {loading ? 'Đang cập nhật...' : 'Xác nhận đặt lại mật khẩu'}
                  </button>
                </form>
              )}

              {forgotStep === 'done' && (
                <div className="border border-[#BAE6FD] bg-[#EFF6FF] p-4 flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 text-[#0369A1] shrink-0 mt-0.5" />
                  <div className="text-xs text-[#0F172A] space-y-2">
                    <p className="font-semibold">Đặt lại mật khẩu thành công!</p>
                    <p className="text-[#475569]">
                      Các phiên đăng nhập cũ đã được đăng xuất. Vui lòng đăng nhập lại bằng mật khẩu
                      mới.
                    </p>
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="text-xs font-semibold text-[#0369A1] underline cursor-pointer"
                    >
                      Quay lại đăng nhập →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
