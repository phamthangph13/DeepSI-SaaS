'use client';

import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { SocialAuthButtons } from '@/components/auth/SocialAuthButtons';

const OAUTH_ERROR_MAP: Record<string, string> = {
  google_not_configured: 'Chưa cấu hình GOOGLE_CLIENT_ID trong biến môi trường.',
  facebook_not_configured: 'Chưa cấu hình FACEBOOK_APP_ID trong biến môi trường.',
  oauth_cancelled: 'Bạn đã hủy đăng nhập mạng xã hội.',
  oauth_email_required: 'Tài khoản Google/Facebook cần cấp quyền chia sẻ Email để đăng nhập.',
  oauth_state_invalid: 'Phiên xác thực OAuth không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.',
  oauth_failed: 'Đăng nhập qua Google/Facebook thất bại. Vui lòng thử lại.',
};

function DangNhapForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const oauthErrorKey = searchParams.get('error');
  const rawNext = searchParams.get('next') || '/workspace';
  const safeNext = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/workspace';
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(
    oauthErrorKey ? OAUTH_ERROR_MAP[oauthErrorKey] || 'Đăng nhập thất bại.' : ''
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: contact, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Email hoặc mật khẩu chưa chính xác.');
      } else {
        router.push(safeNext);
        router.refresh();
      }
    } catch {
      setError('Không thể kết nối máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="border border-[#CBD5E1] bg-white p-6 space-y-4">
      <div>
        <label htmlFor="login-contact" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
          Email
        </label>
        <input
          id="login-contact"
          type="email"
          required
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          placeholder="ban@email.com"
          className="w-full border border-[#CBD5E1] px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
        />
      </div>

      <div>
        <label htmlFor="login-pass" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
          Mật khẩu
        </label>
        <input
          id="login-pass"
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••"
          className="w-full border border-[#CBD5E1] px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#0369A1] focus:outline-none"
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
        disabled={loading}
        className="w-full inline-flex items-center justify-center gap-2 bg-[#0369A1] hover:bg-[#075985] disabled:opacity-60 text-white font-semibold text-sm px-5 py-3 cursor-pointer"
      >
        {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
        <ArrowRight className="h-4 w-4" />
      </button>

      <SocialAuthButtons />

      <p className="text-center text-xs text-[#64748B] pt-1">
        Chưa có tài khoản?{' '}
        <Link href="/dang-ky" className="text-[#0369A1] font-semibold hover:underline">
          Đăng ký miễn phí (1B token/tháng)
        </Link>
      </p>
    </form>
  );
}

export default function DangNhapPage() {
  return (
    <div className="bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-md px-4 sm:px-6 space-y-6">
        <div className="border-b border-[#E2E8F0] pb-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0369A1] mb-1.5">
            ĐĂNG NHẬP HỆ THỐNG
          </p>
          <h1 className="text-2xl font-bold text-[#0F172A]">Vào Workspace deepsi</h1>
          <p className="mt-1 text-sm text-[#475569]">
            Quản lý các vị trí nhân sự AI đang chạy, kho tài liệu và hạn mức token của bạn.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="border border-[#CBD5E1] p-6 text-sm text-[#475569]">Đang tải...</div>
          }
        >
          <DangNhapForm />
        </Suspense>
      </div>
    </div>
  );
}
