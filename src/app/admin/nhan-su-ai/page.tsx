'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2, CheckCircle2, AlertCircle, Search } from 'lucide-react';
import {
  DEPARTMENTS,
  STATUS_LABELS,
  TIER_LABELS,
  type AgentStatus,
  type AgentTier,
  type DepartmentId,
} from '@/data/agents';
import type { DynamicAgentRole } from '@/lib/cmsStore';
import { PixelAgentAvatar } from '@/components/shared/PixelAgentAvatar';

const SHIRT_OPTIONS = [
  '#0284C7',
  '#0EA5E9',
  '#0369A1',
  '#059669',
  '#0D9488',
  '#F97316',
  '#2563EB',
  '#475569',
];

const HAIR_OPTIONS = ['#0F172A', '#6B3E26', '#334155', '#78350F', '#D97706'];

export default function AdminAgentsPage() {
  const [agents, setAgents] = useState<DynamicAgentRole[]>([]);
  const [query, setQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<'all' | DepartmentId>('all');
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [newId, setNewId] = useState('AG-24');
  const [newTitle, setNewTitle] = useState('');
  const [newDept, setNewDept] = useState<DepartmentId>('sales-cskh');
  const [newTier, setNewTier] = useState<AgentTier>('mythos');
  const [newStatus, setNewStatus] = useState<AgentStatus>('available');
  const [newSummary, setNewSummary] = useState('');
  const [newTasks, setNewTasks] = useState('');
  const [newInputs, setNewInputs] = useState('');
  const [newApprovalNote, setNewApprovalNote] = useState('');
  const [newShirt, setNewShirt] = useState('#0284C7');
  const [newHair, setNewHair] = useState('#0F172A');
  const [featuredOnHome, setFeaturedOnHome] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAgents = async () => {
    const res = await fetch('/api/admin/agents');
    if (res.ok) {
      const data = await res.json();
      const list = (data.agents ?? []) as DynamicAgentRole[];
      setAgents(list);
      setNewId(`AG-${String(list.length + 1).padStart(2, '0')}`);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/admin/agents');
      if (!active) return;
      if (res.ok) {
        const data = await res.json();
        const list = (data.agents ?? []) as DynamicAgentRole[];
        setAgents(list);
        setNewId(`AG-${String(list.length + 1).padStart(2, '0')}`);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/admin/agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: newId,
          title: newTitle,
          department: newDept,
          tier: newTier,
          status: newStatus,
          summary: newSummary,
          tasks: newTasks
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          inputsNeeded: newInputs
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          humanApprovalNote: newApprovalNote.trim() || undefined,
          featuredOnHome,
          pixelShirt: newShirt,
          pixelHair: newHair,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể tạo vị trí nhân sự AI.');
      } else {
        setNotice(`Đã tạo thành công vị trí ${data.agent.id} — ${data.agent.title}.`);
        setNewTitle('');
        setNewSummary('');
        setNewTasks('');
        setNewInputs('');
        setNewApprovalNote('');
        setShowCreate(false);
        await loadAgents();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickPatch = async (id: string, updates: Partial<DynamicAgentRole>) => {
    setBusyId(id);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/admin/agents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, updates }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể cập nhật vị trí.');
      } else {
        setNotice(`Đã cập nhật vị trí ${id}.`);
        await loadAgents();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!window.confirm(`Xóa vĩnh viễn vị trí ${id} (${title}) khỏi thư viện nhân sự AI?`)) return;
    setBusyId(id);
    setNotice('');
    setError('');
    try {
      const res = await fetch(`/api/admin/agents?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || 'Không thể xóa vị trí.');
      } else {
        setNotice(`Đã xóa vị trí ${id} khỏi hệ thống.`);
        await loadAgents();
      }
    } finally {
      setBusyId(null);
    }
  };

  const filtered = agents.filter((a) => {
    if (deptFilter !== 'all' && a.department !== deptFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${a.id} ${a.title} ${a.summary}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
            Quản lý Thư viện Vị trí Nhân sự AI ({agents.length})
          </h2>
          <p className="text-sm text-[#475569] mt-0.5">
            Tạo mới, chỉnh gói/trạng thái hoặc thiết kế nhân vật Pixel đại diện cho từng vị trí hiển
            thị trong Client Workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs sm:text-sm font-semibold px-4 py-2.5 cursor-pointer shrink-0"
        >
          <Plus className="h-4 w-4" />
          {showCreate ? 'Đóng biểu mẫu' : 'Tạo vị trí AI mới'}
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

      {/* Create Form */}
      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border-2 border-[#0284C7] bg-white p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
            <h3 className="text-sm font-bold text-[#0F172A]">Thêm vị trí nhân sự AI mới</h3>
            <div className="flex items-center gap-3">
              <PixelAgentAvatar
                agentId={newId || 'AG-NEW'}
                active
                shirtColor={newShirt}
                hairColor={newHair}
                size={48}
              />
              <div className="text-[11px] text-[#475569]">
                <p className="font-mono font-bold text-[#0284C7]">{newId || 'AG-XX'}</p>
                <p>Xem trước Pixel Staff</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">Mã vị trí *</label>
              <input
                type="text"
                required
                value={newId}
                onChange={(e) => setNewId(e.target.value.toUpperCase())}
                placeholder="AG-24"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#334155] mb-1">
                Tên vị trí nhân sự AI *
              </label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="VD: Chuyên viên chăm sóc khách VIP Spa"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">Phòng ban</label>
              <select
                value={newDept}
                onChange={(e) => setNewDept(e.target.value as DepartmentId)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">Phạm vi gói</label>
              <select
                value={newTier}
                onChange={(e) => setNewTier(e.target.value as AgentTier)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
              >
                <option value="free-core">Free &amp; Mythos</option>
                <option value="mythos">Mythos</option>
                <option value="custom">Tùy chỉnh (IT dựng)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">Trạng thái</label>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as AgentStatus)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
              >
                <option value="available">Sẵn dùng</option>
                <option value="expanding">Đang mở rộng</option>
                <option value="on-request">Theo yêu cầu</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">
              Mô tả ngắn (1 dòng) *
            </label>
            <input
              type="text"
              required
              value={newSummary}
              onChange={(e) => setNewSummary(e.target.value)}
              placeholder="Mô tả rõ nghiệp vụ chính mà nhân sự AI này thực hiện trên nền tảng kết nối..."
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">
                Đầu việc đảm nhiệm (mỗi dòng 1 ý)
              </label>
              <textarea
                rows={3}
                value={newTasks}
                onChange={(e) => setNewTasks(e.target.value)}
                placeholder={'Trực tin nhắn 24/7 trên Fanpage/Zalo\nBóc tách SĐT và ghi sổ khách hàng'}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">
                Dữ liệu khách cần nạp (mỗi dòng 1 ý)
              </label>
              <textarea
                rows={3}
                value={newInputs}
                onChange={(e) => setNewInputs(e.target.value)}
                placeholder={'Bảng giá sản phẩm / dịch vụ\nKịch bản tư vấn & nội quy cửa hàng'}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">
              Ghi chú ranh giới con người duyệt cuối (tuỳ chọn, khuyến nghị cho HR/Tài chính)
            </label>
            <input
              type="text"
              value={newApprovalNote}
              onChange={(e) => setNewApprovalNote(e.target.value)}
              placeholder="VD: AI chỉ tổng hợp và soạn nháp; quản lý phê duyệt quyết định cuối cùng."
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <div>
              <p className="text-[11px] font-semibold text-[#475569] mb-1.5">Màu áo Pixel</p>
              <div className="flex items-center gap-1.5">
                {SHIRT_OPTIONS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setNewShirt(hex)}
                    style={{ backgroundColor: hex }}
                    className={`h-6 w-6 rounded-md cursor-pointer border-2 ${
                      newShirt === hex ? 'border-[#0F172A]' : 'border-white'
                    }`}
                    aria-label={`Chọn màu áo ${hex}`}
                  />
                ))}
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[#475569] mb-1.5">Màu tóc Pixel</p>
              <div className="flex items-center gap-1.5">
                {HAIR_OPTIONS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setNewHair(hex)}
                    style={{ backgroundColor: hex }}
                    className={`h-6 w-6 rounded-md cursor-pointer border-2 ${
                      newHair === hex ? 'border-[#0284C7]' : 'border-white'
                    }`}
                    aria-label={`Chọn màu tóc ${hex}`}
                  />
                ))}
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={featuredOnHome}
                onChange={(e) => setFeaturedOnHome(e.target.checked)}
                className="h-4 w-4 accent-[#0284C7]"
              />
              Nổi bật trên Trang chủ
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
              {submitting ? 'Đang lưu...' : 'Tạo vị trí nhân sự AI'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo mã AG-xx, tên vị trí..."
            className="w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-3 py-2 text-xs sm:text-sm"
          />
        </div>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value as 'all' | DepartmentId)}
          className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A]"
        >
          <option value="all">Tất cả phòng ban</option>
          {DEPARTMENTS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
      </div>

      {/* Roles List */}
      <div className="rounded-xl border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0] overflow-hidden">
        {filtered.map((a) => (
          <div key={a.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <PixelAgentAvatar
                agentId={a.id}
                active={a.status === 'available'}
                shirtColor={a.pixelShirt}
                hairColor={a.pixelHair}
                size={46}
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-bold text-[#0284C7]">{a.id}</span>
                  <h3 className="text-sm font-bold text-[#0F172A]">{a.title}</h3>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569]">
                    {DEPARTMENTS.find((d) => d.id === a.department)?.shortLabel || a.department}
                  </span>
                </div>
                <p className="text-xs text-[#475569] mt-1">{a.summary}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                aria-label={`Gói của ${a.id}`}
                disabled={busyId === a.id}
                value={a.tier}
                onChange={(e) => handleQuickPatch(a.id, { tier: e.target.value as AgentTier })}
                className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A]"
              >
                {(Object.keys(TIER_LABELS) as AgentTier[]).map((t) => (
                  <option key={t} value={t}>
                    {TIER_LABELS[t]}
                  </option>
                ))}
              </select>

              <select
                aria-label={`Trạng thái của ${a.id}`}
                disabled={busyId === a.id}
                value={a.status}
                onChange={(e) => handleQuickPatch(a.id, { status: e.target.value as AgentStatus })}
                className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A]"
              >
                {(Object.keys(STATUS_LABELS) as AgentStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={busyId === a.id}
                onClick={() => handleDelete(a.id, a.title)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                title="Xóa vị trí AI"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
