'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2, CheckCircle2, AlertCircle, Plug, ShieldCheck } from 'lucide-react';
import type { PlatformConnection, PlatformItem } from '@/lib/cmsStore';
import type { PlanTier } from '@/lib/saasStore';
import { PlatformLogo } from '@/components/shared/PlatformLogo';

const CATEGORY_LABELS: Record<PlatformItem['category'], string> = {
  messaging: 'Nhắn tin & CSKH',
  crm: 'CRM & Dữ liệu',
  ecommerce: 'Sàn TMĐT',
  'hr-ops': 'HR & Vận hành',
};

export default function AdminPlatformsPage() {
  const [tab, setTab] = useState<'platforms' | 'connections'>('platforms');
  const [platforms, setPlatforms] = useState<PlatformItem[]>([]);
  const [connections, setConnections] = useState<PlatformConnection[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});

  // Create platform form
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<PlatformItem['category']>('messaging');
  const [description, setDescription] = useState('');
  const [allowFree, setAllowFree] = useState(true);
  const [allowMythos, setAllowMythos] = useState(true);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAll = async () => {
    const [pRes, cRes] = await Promise.all([
      fetch('/api/admin/platforms'),
      fetch('/api/support/connections'),
    ]);
    if (pRes.ok) {
      const pData = await pRes.json();
      setPlatforms(pData.platforms ?? []);
    }
    if (cRes.ok) {
      const cData = await cRes.json();
      setConnections(cData.connections ?? []);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const [pRes, cRes] = await Promise.all([
        fetch('/api/admin/platforms'),
        fetch('/api/support/connections'),
      ]);
      if (!active) return;
      if (pRes.ok) {
        const pData = await pRes.json();
        setPlatforms(pData.platforms ?? []);
      }
      if (cRes.ok) {
        const cData = await cRes.json();
        setConnections(cData.connections ?? []);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleCreatePlatform = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setNotice('');
    setError('');
    try {
      const allowedPlans: PlanTier[] = [];
      if (allowFree) allowedPlans.push('free');
      if (allowMythos) allowedPlans.push('mythos');

      const res = await fetch('/api/admin/platforms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          category,
          description,
          allowedPlans: allowedPlans.length > 0 ? allowedPlans : ['mythos'],
          enabled: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể thêm nền tảng.');
      } else {
        setNotice(`Đã thêm nền tảng ${data.platform.name} (${data.platform.id}).`);
        setName('');
        setDescription('');
        setShowCreate(false);
        await loadAll();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdatePlatform = async (id: string, updates: Partial<PlatformItem>) => {
    setBusyId(id);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/admin/platforms', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, updates }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || 'Không thể cập nhật nền tảng.');
      } else {
        setNotice(`Đã cập nhật cấu hình nền tảng ${id}.`);
        await loadAll();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePlatform = async (id: string, platformName: string) => {
    if (!window.confirm(`Xóa nền tảng "${platformName}" (${id}) khỏi hệ thống DeepSI?`)) return;
    setBusyId(id);
    setNotice('');
    setError('');
    try {
      const res = await fetch(`/api/admin/platforms?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || 'Không thể xóa nền tảng.');
      } else {
        setNotice(`Đã xóa nền tảng ${platformName}.`);
        await loadAll();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleConnectionStatus = async (
    connectionId: string,
    status: PlatformConnection['status']
  ) => {
    setBusyId(connectionId);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/support/connections', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connectionId,
          status,
          adminNote: notes[connectionId],
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || 'Không thể cập nhật quyền kết nối.');
      } else {
        setNotice(`Đã cập nhật quyền kết nối ${connectionId} → ${status}.`);
        await loadAll();
      }
    } finally {
      setBusyId(null);
    }
  };

  const activeConnCount = connections.filter((c) => c.status === 'connected').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
            Quản lý Nền tảng được phép kết nối
          </h2>
          <p className="text-sm text-[#475569] mt-0.5">
            Hệ thống tự động 100%: Admin quyết định nền tảng nào (Facebook, Zalo OA, Shopee, CRM...)
            được mở và gói nào được phép kết nối — khách hàng tự kết nối tức thì không cần duyệt tay.
          </p>
        </div>
        {tab === 'platforms' && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs sm:text-sm font-semibold px-4 py-2.5 cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" />
            {showCreate ? 'Đóng biểu mẫu' : 'Thêm nền tảng mới'}
          </button>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-3">
        <button
          type="button"
          onClick={() => setTab('platforms')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
            tab === 'platforms'
              ? 'bg-[#0284C7] text-white border-[#0284C7]'
              : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F8FAFC]'
          }`}
        >
          <Plug className="h-3.5 w-3.5" />
          Danh mục nền tảng ({platforms.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('connections')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
            tab === 'connections'
              ? 'bg-[#0284C7] text-white border-[#0284C7]'
              : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F8FAFC]'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          Giám sát kết nối đang chạy ({activeConnCount}/{connections.length})
        </button>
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

      {tab === 'platforms' ? (
        <div className="space-y-4">
          {showCreate && (
            <form
              onSubmit={handleCreatePlatform}
              className="rounded-xl border-2 border-[#0284C7] bg-white p-5 space-y-4"
            >
              <h3 className="text-sm font-bold text-[#0F172A]">Thêm nền tảng tích hợp mới</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">
                    Tên nền tảng *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="VD: Instagram DM, KiotViet, Sapo POS..."
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Nhóm</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PlatformItem['category'])}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
                  >
                    <option value="messaging">Nhắn tin &amp; CSKH</option>
                    <option value="crm">CRM &amp; Dữ liệu</option>
                    <option value="ecommerce">Sàn TMĐT</option>
                    <option value="hr-ops">HR &amp; Vận hành</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Mô tả công dụng cho khách hàng *
                </label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Mô tả cách nhân sự AI vận hành khi khách cấp quyền kết nối nền tảng này..."
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs text-[#334155]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowFree}
                    onChange={(e) => setAllowFree(e.target.checked)}
                    className="h-4 w-4 accent-[#0284C7]"
                  />
                  Cho phép gói Free
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowMythos}
                    onChange={(e) => setAllowMythos(e.target.checked)}
                    className="h-4 w-4 accent-[#0284C7]"
                  />
                  Cho phép gói Mythos
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#475569] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white px-5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Đang lưu...' : 'Thêm nền tảng'}
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0] overflow-hidden">
            {platforms.map((p) => {
              const hasFree = p.allowedPlans.includes('free');
              const hasMythos = p.allowedPlans.includes('mythos');
              return (
                <div
                  key={p.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <PlatformLogo slugOrId={p.slug || p.id} size={38} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#0284C7]">{p.id}</span>
                        <h3 className="text-sm font-bold text-[#0F172A]">{p.name}</h3>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569]">
                          {CATEGORY_LABELS[p.category]}
                        </span>
                      </div>
                      <p className="text-xs text-[#475569] mt-1">{p.description}</p>
                      <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded bg-[#EFF6FF] text-[#0369A1] border border-[#BAE6FD]">
                          Gói được phép: {p.allowedPlans.map((pl) => pl.toUpperCase()).join(', ')}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]">
                          Tự động 100% (không cần duyệt tay)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => handleUpdatePlatform(p.id, { enabled: !p.enabled })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        p.enabled
                          ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                          : 'bg-[#F8FAFC] text-[#64748B] border-[#CBD5E1]'
                      }`}
                    >
                      {p.enabled ? 'Đang mở cho khách' : 'Đang ẩn'}
                    </button>

                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() =>
                        handleUpdatePlatform(p.id, {
                          allowedPlans: hasFree ? ['mythos'] : ['free', 'mythos'],
                        })
                      }
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#334155] cursor-pointer"
                    >
                      {hasFree && hasMythos ? 'Giới hạn chỉ Mythos' : 'Mở cho cả Free'}
                    </button>

                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => handleDeletePlatform(p.id, p.name)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xóa
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0] overflow-hidden">
          {connections.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">
              Chưa có khách hàng nào gửi yêu cầu kết nối nền tảng.
            </div>
          ) : (
            connections.map((c) => (
              <div key={c.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#0F172A]">
                      {c.platformName} — <span className="text-[#0284C7]">{c.accountLabel}</span>
                    </p>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Khách: {c.businessName} ({c.userEmail}) · Gói {c.userPlan.toUpperCase()} ·
                      Nhân sự gán: {c.assignedAgentIds.join(', ') || 'Chưa gán'}
                    </p>
                  </div>
                  <span
                    className={`font-mono text-xs font-bold px-2.5 py-1 rounded border ${
                      c.status === 'connected'
                        ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                        : 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                    }`}
                  >
                    {c.status === 'connected' ? 'Đang chạy 24/7' : 'Đã tạm ngắt'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={notes[c.id] ?? c.adminNote ?? ''}
                    onChange={(e) => setNotes((p) => ({ ...p, [c.id]: e.target.value }))}
                    placeholder="Ghi chú vận hành / lý do tạm ngắt (nếu có)..."
                    className="flex-1 rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A]"
                  />
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => handleConnectionStatus(c.id, 'connected')}
                    className="rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold px-3.5 py-2 cursor-pointer"
                  >
                    Mở lại kết nối
                  </button>
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => handleConnectionStatus(c.id, 'revoked')}
                    className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-xs font-semibold px-3.5 py-2 cursor-pointer"
                  >
                    Tạm ngắt
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
