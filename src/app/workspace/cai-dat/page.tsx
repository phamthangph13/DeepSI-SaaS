'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { BUSINESS_MODELS, type BusinessModelId } from '@/data/agents';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { evaluatePasswordRules } from '@/lib/passwordPolicy';
import { PasswordStrengthChecklist } from '@/components/shared/PasswordStrengthChecklist';

export default function WorkspaceSettingsPage() {
  const { user, setUser } = useWorkspace();

  const [fullName, setFullName] = useState(user.fullName);
  const [businessName, setBusinessName] = useState(user.businessName);
  const [businessModel, setBusinessModel] = useState<BusinessModelId>(user.businessModel);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/workspace/state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update-profile', fullName, businessName, businessModel }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể cập nhật hồ sơ.');
      } else if (data.user) {
        setUser(data.user);
        setNotice('Đã cập nhật thông tin doanh nghiệp thành công.');
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    const passCheck = evaluatePasswordRules(newPassword);
    if (!passCheck.isValid) {
      setError(passCheck.firstError || 'Mật khẩu mới chưa đạt chuẩn bảo mật.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setChangingPass(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể đổi mật khẩu.');
      } else {
        setNotice(data.message || 'Đã đổi mật khẩu thành công.');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
      }
    } finally {
      setChangingPass(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3.5 flex items-center gap-2 text-xs sm:text-sm text-[#0369A1]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3.5 flex items-center gap-2 text-xs sm:text-sm text-[#991B1B]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-xl border border-[#CBD5E1] bg-white p-6 space-y-4"
      >
        <div>
          <h2 className="font-serif text-xl font-semibold text-[#0F172A]">Thông tin doanh nghiệp</h2>
          <p className="text-xs text-[#64748B]">Email đăng nhập: {user.email}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Họ và tên</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">
              Tên cửa hàng / Công ty
            </label>
            <input
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#0F172A] mb-1">Mô hình kinh doanh</label>
          <select
            value={businessModel}
            onChange={(e) => setBusinessModel(e.target.value as BusinessModelId)}
            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
          >
            {BUSINESS_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-60 text-white text-xs font-semibold px-4 py-2.5 cursor-pointer"
        >
          {savingProfile ? 'Đang lưu...' : 'Lưu thay đổi'}
        </button>
      </form>

      {/* Change Password Form */}
      <form
        onSubmit={handleChangePassword}
        className="rounded-xl border border-[#CBD5E1] bg-white p-6 space-y-4"
      >
        <div>
          <h2 className="font-serif text-xl font-semibold text-[#0F172A]">Đổi mật khẩu</h2>
          <p className="text-xs text-[#64748B]">
            Sau khi đổi mật khẩu, tất cả các phiên đăng nhập trên thiết bị khác sẽ tự động đăng xuất.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#0F172A] mb-1">
            Mật khẩu hiện tại
          </label>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Mật khẩu mới</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">
              Nhập lại mật khẩu mới
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
            />
          </div>
        </div>

        {newPassword.length > 0 && <PasswordStrengthChecklist password={newPassword} />}

        <button
          type="submit"
          disabled={changingPass}
          className="rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-60 text-white text-xs font-semibold px-4 py-2.5 cursor-pointer"
        >
          {changingPass ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
        </button>
      </form>
    </div>
  );
}
