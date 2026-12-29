'use client';

import { useEffect, useState } from 'react';
import { Search, CheckCircle2, AlertCircle } from 'lucide-react';
import type { PlanTier, UserRole, UserStatus } from '@/lib/saasStore';

interface AdminUserRow {
  id: string;
  fullName: string;
  email: string;
  businessName: string;
  plan: PlanTier;
  billingCycle: string;
  role: UserRole;
  status: UserStatus;
  tokensUsedThisMonth: number;
  activeAgentsCount: number;
  createdAt: string;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const loadUsers = async () => {
    const res = await fetch('/api/admin/overview');
    if (res.ok) {
      const data = await res.json();
      setUsers(data.users ?? []);
    }
    setLoading(false);
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/admin/overview');
      if (!active) return;
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users ?? []);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleUpdate = async (
    userId: string,
    payload: { role?: UserRole; status?: UserStatus; plan?: PlanTier }
  ) => {
    setBusyId(userId);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, ...payload }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Không thể cập nhật tài khoản.');
      } else {
        await loadUsers();
        setNotice('Đã cập nhật quyền / gói dịch vụ / trạng thái tài khoản thành công.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const filtered = users.filter((u) => {
    if (roleFilter !== 'all' && u.role !== roleFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${u.email} ${u.fullName} ${u.businessName} ${u.role} ${u.plan}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
          Quản lý Người dùng &amp; Phân quyền 3 Role
        </h2>
        <p className="text-sm text-[#475569] mt-1">
          Cấp quyền User, IT Support hoặc Administrator, nâng/hạ gói Free &amp; Mythos và tạm khóa
          tài khoản vi phạm.
        </p>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3 flex items-center gap-2 text-xs text-[#0369A1]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 flex items-center gap-2 text-xs text-[#B91C1C]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo email, tên khách, tên cửa hàng..."
            className="w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-3 py-2 text-xs sm:text-sm text-[#0F172A]"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'user', label: 'User' },
              { id: 'it_support', label: 'IT Support' },
              { id: 'admin', label: 'Administrator' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer shrink-0 ${
                roleFilter === tab.id
                  ? 'bg-[#0284C7] text-white border-[#0284C7]'
                  : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wider text-[#475569]">
              <th className="px-4 py-3">Tài khoản</th>
              <th className="px-4 py-3">Vai trò (Role)</th>
              <th className="px-4 py-3">Gói dịch vụ</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3">Hoạt động</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] text-xs">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[#64748B]">
                  Đang tải danh sách tài khoản...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[#64748B]">
                  Không tìm thấy tài khoản nào khớp bộ lọc.
                </td>
              </tr>
            ) : (
              filtered.map((u) => (
                <tr key={u.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3.5">
                    <p className="font-semibold text-[#0F172A]">{u.fullName}</p>
                    <p className="text-[11px] text-[#475569] font-mono">{u.email}</p>
                    <p className="text-[11px] text-[#64748B] mt-0.5">{u.businessName}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <select
                      aria-label={`Vai trò của ${u.email}`}
                      disabled={busyId === u.id}
                      value={u.role}
                      onChange={(e) => handleUpdate(u.id, { role: e.target.value as UserRole })}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A]"
                    >
                      <option value="user">User (Khách hàng)</option>
                      <option value="it_support">IT Support</option>
                      <option value="admin">Administrator</option>
                    </select>
                  </td>
                  <td className="px-4 py-3.5">
                    <select
                      aria-label={`Gói của ${u.email}`}
                      disabled={busyId === u.id}
                      value={u.plan}
                      onChange={(e) => handleUpdate(u.id, { plan: e.target.value as PlanTier })}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A]"
                    >
                      <option value="free">Free (1B token/th)</option>
                      <option value="mythos">Mythos (Không giới hạn)</option>
                    </select>
                  </td>
                  <td className="px-4 py-3.5">
                    <button
                      type="button"
                      disabled={busyId === u.id}
                      onClick={() =>
                        handleUpdate(u.id, {
                          status: u.status === 'active' ? 'suspended' : 'active',
                        })
                      }
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${
                        u.status === 'active'
                          ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                          : 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                      }`}
                    >
                      {u.status === 'active' ? 'Đang hoạt động' : 'Đang tạm khóa'}
                    </button>
                  </td>
                  <td className="px-4 py-3.5 text-[11px] text-[#475569] font-mono">
                    <p>{u.activeAgentsCount} nhân sự bật</p>
                    <p className="text-[#64748B]">
                      {u.tokensUsedThisMonth.toLocaleString('vi-VN')} token
                    </p>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
