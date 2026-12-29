'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  CalendarClock,
  Activity,
  Save,
  Plus,
  Trash2,
  Play,
  CheckCircle2,
  AlertCircle,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { getDepartmentShortLabel } from '@/data/agents';
import { PixelAgentAvatar } from '@/components/shared/PixelAgentAvatar';
import { PlatformLogo } from '@/components/shared/PlatformLogo';
import { TierBadge } from '@/components/shared/Badge';
import type {
  DynamicAgentRole,
  PlatformConnection,
  SocialAutomationEvent,
} from '@/lib/cmsStore';
import {
  CHANNEL_ACCESS_LABELS,
  SCHEDULED_TASK_TYPE_LABELS,
  type AgentAutonomyMode,
  type AgentChannelAccessLevel,
  type AgentPolicyDoc,
  type AgentScheduledTask,
  type ScheduleFrequency,
  type ScheduledTaskType,
} from '@/lib/governance';
import type { KnowledgeDoc } from '@/lib/saasStore';

type TabKey = 'guardrails' | 'access' | 'schedules' | 'logs';

const DAY_LABELS = [
  { val: 1, label: 'T2' },
  { val: 2, label: 'T3' },
  { val: 3, label: 'T4' },
  { val: 4, label: 'T5' },
  { val: 5, label: 'T6' },
  { val: 6, label: 'T7' },
  { val: 0, label: 'CN' },
];

function describeSchedule(task: AgentScheduledTask): string {
  if (task.scheduleType === 'once') {
    return `Một lần: ${task.timeOfDay} ngày ${task.runAtDate || '—'}`;
  }
  if (task.scheduleType === 'daily') {
    return `Hằng ngày lúc ${task.timeOfDay} (Giờ VN)`;
  }
  if (task.scheduleType === 'interval') {
    return `Định kỳ mỗi ${task.intervalHours || 4} giờ`;
  }
  const days = (task.daysOfWeek || [1, 3, 5])
    .map((d) => DAY_LABELS.find((x) => x.val === d)?.label || String(d))
    .join(', ');
  return `Hằng tuần (${days}) lúc ${task.timeOfDay}`;
}

export default function AgentManagePage() {
  const params = useParams<{ agentId: string }>();
  const agentId = params?.agentId || '';

  const [tab, setTab] = useState<TabKey>('guardrails');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [agent, setAgent] = useState<DynamicAgentRole | null>(null);
  const [isActive, setIsActive] = useState(false);
  const [policy, setPolicy] = useState<AgentPolicyDoc | null>(null);
  const [connections, setConnections] = useState<PlatformConnection[]>([]);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>([]);
  const [schedules, setSchedules] = useState<AgentScheduledTask[]>([]);
  const [events, setEvents] = useState<SocialAutomationEvent[]>([]);

  // Inline add rule inputs
  const [newAllowedText, setNewAllowedText] = useState('');
  const [newForbiddenText, setNewForbiddenText] = useState('');

  // New schedule form state
  const [schTitle, setSchTitle] = useState('');
  const [schTaskType, setSchTaskType] = useState<ScheduledTaskType>('periodic_report');
  const [schConnectionId, setSchConnectionId] = useState('');
  const [schFreq, setSchFreq] = useState<ScheduleFrequency>('daily');
  const [schTime, setSchTime] = useState('08:30');
  const [schDate, setSchDate] = useState('');
  const [schDays, setSchDays] = useState<number[]>([1, 3, 5]);
  const [schIntervalHrs, setSchIntervalHrs] = useState(4);
  const [schPrompt, setSchPrompt] = useState('');
  const [schRequireApproval, setSchRequireApproval] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!agentId) return;
    const res = await fetch(`/api/workspace/agents/${encodeURIComponent(agentId)}/policy`);
    if (!res.ok) {
      setError('Không tìm thấy vị trí nhân sự AI này.');
      setAgent(null);
      return;
    }
    const data = await res.json();
    setAgent(data.agent);
    setIsActive(Boolean(data.isActive));
    setPolicy(data.policy);
    setConnections(data.connections || []);
    setKnowledgeDocs(data.knowledgeDocs || []);
    setSchedules(data.schedules || []);
    setEvents(data.events || []);
  }, [agentId]);

  useEffect(() => {
    if (!agentId) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/workspace/agents/${encodeURIComponent(agentId)}/policy`);
        if (!active) return;
        if (!res.ok) {
          setError('Không tìm thấy vị trí nhân sự AI này.');
          setAgent(null);
          return;
        }
        const data = await res.json();
        if (!active) return;
        setAgent(data.agent);
        setIsActive(Boolean(data.isActive));
        setPolicy(data.policy);
        setConnections(data.connections || []);
        setKnowledgeDocs(data.knowledgeDocs || []);
        setSchedules(data.schedules || []);
        setEvents(data.events || []);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [agentId]);

  const handleSavePolicy = async () => {
    if (!agent || !policy) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const res = await fetch(`/api/workspace/agents/${encodeURIComponent(agent.id)}/policy`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(policy),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể lưu chính sách nhân sự.');
      } else {
        setPolicy(data.policy);
        setNotice(
          'Đã lưu ma trận quyền Được phép / Không được phép & phân quyền truy cập (đã đồng bộ với các nền tảng).'
        );
      }
    } catch {
      setError('Không thể kết nối máy chủ. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSchedule = async () => {
    if (!agent) return;
    if (schTitle.trim().length < 3 || schPrompt.trim().length < 5) {
      setError('Vui lòng nhập tên tác vụ (tối thiểu 3 ký tự) và hướng dẫn chi tiết.');
      return;
    }
    setBusyKey('create-schedule');
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/workspace/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: agent.id,
          connectionId: schConnectionId || undefined,
          title: schTitle.trim(),
          taskType: schTaskType,
          prompt: schPrompt.trim(),
          scheduleType: schFreq,
          timeOfDay: schTime,
          runAtDate: schFreq === 'once' ? schDate : undefined,
          daysOfWeek: schFreq === 'weekly' ? schDays : undefined,
          intervalHours: schFreq === 'interval' ? schIntervalHrs : undefined,
          requireApproval: schRequireApproval,
          enabled: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể tạo tác vụ hẹn giờ.');
      } else {
        setSchedules((prev) => [data.task, ...prev]);
        setSchTitle('');
        setSchPrompt('');
        setNotice(`Đã tạo tác vụ hẹn giờ "${data.task.title}" cho ${agent.id}!`);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleSchedule = async (task: AgentScheduledTask) => {
    setBusyKey(`toggle-${task.id}`);
    try {
      const res = await fetch(`/api/workspace/schedules/${encodeURIComponent(task.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !task.enabled }),
      });
      if (res.ok) {
        const data = await res.json();
        setSchedules((prev) => prev.map((t) => (t.id === task.id ? data.task : t)));
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteSchedule = async (task: AgentScheduledTask) => {
    if (!window.confirm(`Xóa tác vụ hẹn giờ "${task.title}"?`)) return;
    setBusyKey(`del-${task.id}`);
    try {
      const res = await fetch(`/api/workspace/schedules/${encodeURIComponent(task.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setSchedules((prev) => prev.filter((t) => t.id !== task.id));
        setNotice(`Đã xóa lịch hẹn "${task.title}".`);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunScheduleNow = async (task: AgentScheduledTask) => {
    setBusyKey(`run-${task.id}`);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/workspace/schedules/${encodeURIComponent(task.id)}/run`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể chạy tác vụ.');
      } else {
        setNotice(
          `Đã thực thi tác vụ "${task.title}" (${
            data.status === 'success'
              ? 'Thành công'
              : data.status === 'draft_pending'
                ? 'Đã lưu nháp chờ duyệt'
                : 'Có lỗi từ nền tảng'
          }).`
        );
        await loadDetail();
      }
    } finally {
      setBusyKey(null);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-[#CBD5E1] bg-white p-10 text-center text-sm text-[#64748B]">
        Đang tải hồ sơ quản trị nhân sự AI...
      </div>
    );
  }

  if (!agent || !policy) {
    return (
      <div className="rounded-xl border border-[#CBD5E1] bg-white p-8 space-y-4 text-center">
        <p className="text-sm font-semibold text-[#0F172A]">{error || 'Không tìm thấy nhân sự.'}</p>
        <Link
          href="/workspace/nhan-su"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] text-white text-xs font-semibold px-4 py-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại danh sách nhân sự AI
        </Link>
      </div>
    );
  }

  const allowedCount = policy.allowedActions.filter((a) => a.enabled).length;
  const forbiddenCount = policy.forbiddenRules.filter((r) => r.enabled).length;
  const activeChannelCount = Object.values(policy.channelAccess).filter((v) => v !== 'none').length;

  return (
    <div className="space-y-5">
      {/* Breadcrumb + Top Identity Card */}
      <div className="space-y-3">
        <Link
          href="/workspace/nhan-su"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại 2. Đội ngũ Nhân sự AI
        </Link>

        <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <PixelAgentAvatar
              agentId={agent.id}
              active={isActive}
              shirtColor={agent.pixelShirt}
              hairColor={agent.pixelHair}
              size={52}
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold text-[#0369A1] bg-[#EFF6FF] border border-[#BAE6FD] px-2 py-0.5 rounded">
                  {agent.id}
                </span>
                <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#0F172A]">
                  {agent.title}
                </h2>
                <TierBadge tier={agent.tier} />
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                    isActive
                      ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                      : 'bg-[#F8FAFC] text-[#64748B] border-[#CBD5E1]'
                  }`}
                >
                  {isActive ? 'Đang bật' : 'Đang tắt'}
                </span>
              </div>
              <p className="text-xs text-[#475569]">
                {getDepartmentShortLabel(agent.department)} · {allowedCount} đầu việc được phép ·{' '}
                {forbiddenCount} rào chắn cấm · {activeChannelCount} nền tảng được truy cập ·{' '}
                {schedules.filter((s) => s.enabled).length} lịch hẹn đang chạy
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleSavePolicy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2.5 shrink-0 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Đang lưu...' : 'Lưu chính sách nhân sự'}
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#0369A1]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#B91C1C]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 4-Tab Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-[#E2E8F0] pb-2">
        {(
          [
            { key: 'guardrails', label: 'Được phép & Không được phép', icon: ShieldCheck },
            {
              key: 'access',
              label: `Quyền truy cập Kênh & SOP (${activeChannelCount})`,
              icon: KeyRound,
            },
            {
              key: 'schedules',
              label: `Tác vụ đặt lịch hẹn giờ (${schedules.length})`,
              icon: CalendarClock,
            },
            { key: 'logs', label: `Nhật ký hoạt động (${events.length})`, icon: Activity },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#0284C7] text-white border-[#0284C7]'
                  : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#EFF6FF]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ALLOWED VS FORBIDDEN MATRIX */}
      {tab === 'guardrails' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* LEFT: ALLOWED ACTIONS */}
            <div className="rounded-xl border border-[#BAE6FD] bg-white overflow-hidden">
              <div className="px-5 py-4 bg-[#EFF6FF] border-b border-[#BAE6FD] flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#0284C7]" />
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A]">
                    ĐƯỢC PHÉP LÀM ({allowedCount}/{policy.allowedActions.length})
                  </h3>
                  <p className="text-[11px] text-[#0369A1]">
                    Nhân sự AI chỉ thực hiện những đầu việc được tích chọn bên dưới.
                  </p>
                </div>
              </div>

              <div className="divide-y divide-[#E2E8F0]">
                {policy.allowedActions.map((act, idx) => (
                  <label
                    key={act.key}
                    className="p-3.5 sm:px-5 flex items-start justify-between gap-3 hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <span className="text-xs text-[#0F172A] leading-relaxed">{act.label}</span>
                    <input
                      type="checkbox"
                      checked={act.enabled}
                      onChange={(e) => {
                        const next = [...policy.allowedActions];
                        next[idx] = { ...act, enabled: e.target.checked };
                        setPolicy({ ...policy, allowedActions: next });
                      }}
                      className="h-4 w-4 accent-[#0284C7] mt-0.5 shrink-0"
                    />
                  </label>
                ))}
              </div>

              <div className="p-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex gap-2">
                <input
                  type="text"
                  value={newAllowedText}
                  onChange={(e) => setNewAllowedText(e.target.value)}
                  placeholder="Thêm đầu việc được phép làm..."
                  className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#0284C7]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const label = newAllowedText.trim();
                    if (!label) return;
                    setPolicy({
                      ...policy,
                      allowedActions: [
                        ...policy.allowedActions,
                        {
                          key: `custom_${Date.now()}`,
                          label,
                          description: 'Quyền bổ sung bởi quản trị viên.',
                          enabled: true,
                        },
                      ],
                    });
                    setNewAllowedText('');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3 py-1.5 cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm
                </button>
              </div>
            </div>

            {/* RIGHT: FORBIDDEN RULES (HARD GUARDRAILS) */}
            <div className="rounded-xl border border-[#FECACA] bg-white overflow-hidden">
              <div className="px-5 py-4 bg-[#FEF2F2] border-b border-[#FECACA] flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#DC2626]" />
                <div>
                  <h3 className="text-sm font-bold text-[#991B1B]">
                    KHÔNG ĐƯỢC PHÉP LÀM ({forbiddenCount}/{policy.forbiddenRules.length})
                  </h3>
                  <p className="text-[11px] text-[#B91C1C]">
                    Rào chắn cứng được nạp thẳng vào AI Engine — vi phạm sẽ bị từ chối &amp; chuyển
                    người thật.
                  </p>
                </div>
              </div>

              <div className="divide-y divide-[#E2E8F0]">
                {policy.forbiddenRules.map((rule, idx) => (
                  <div
                    key={rule.id}
                    className="p-3.5 sm:px-5 flex items-start justify-between gap-3 hover:bg-[#F8FAFC]"
                  >
                    <label className="flex items-start gap-2.5 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) => {
                          const next = [...policy.forbiddenRules];
                          next[idx] = { ...rule, enabled: e.target.checked };
                          setPolicy({ ...policy, forbiddenRules: next });
                        }}
                        className="h-4 w-4 accent-[#DC2626] mt-0.5 shrink-0"
                      />
                      <span className="text-xs text-[#0F172A] leading-relaxed">{rule.label}</span>
                    </label>
                    {!rule.isSystem && (
                      <button
                        type="button"
                        onClick={() =>
                          setPolicy({
                            ...policy,
                            forbiddenRules: policy.forbiddenRules.filter((r) => r.id !== rule.id),
                          })
                        }
                        className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                        title="Xóa luật cấm này"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="p-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex gap-2">
                <input
                  type="text"
                  value={newForbiddenText}
                  onChange={(e) => setNewForbiddenText(e.target.value)}
                  placeholder="Thêm điều cấm riêng (VD: Không báo giá sỉ dưới 50sp)..."
                  className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#DC2626]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const label = newForbiddenText.trim();
                    if (!label) return;
                    setPolicy({
                      ...policy,
                      forbiddenRules: [
                        ...policy.forbiddenRules,
                        { id: `rule_${Date.now()}`, label, enabled: true, isSystem: false },
                      ],
                    });
                    setNewForbiddenText('');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold px-3 py-1.5 cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm cấm
                </button>
              </div>
            </div>
          </div>

          {/* Autonomy & Persona Card */}
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#0F172A]">
                Mức độ tự chủ &amp; Con người kiểm soát (Human-in-the-Loop)
              </label>
              <select
                value={policy.autonomyMode}
                onChange={(e) =>
                  setPolicy({ ...policy, autonomyMode: e.target.value as AgentAutonomyMode })
                }
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A]"
              >
                <option value="autonomous">Tự động thực thi 24/7 trong phạm vi đã cho phép</option>
                <option value="confirm-risky">
                  Tự chạy việc thường · Chờ quản lý duyệt các thao tác rủi ro/tài chính
                </option>
                <option value="draft-only">
                  Chỉ soạn nháp lưu vào Nhật ký — tuyệt đối không tự gửi ra ngoài
                </option>
              </select>
              <p className="text-[11px] text-[#64748B]">
                Với các vị trí HR, lương thưởng hoặc kế toán công nợ, khuyến nghị chọn mức có người
                kiểm duyệt cuối.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#0F172A]">
                Giọng điệu &amp; Hướng dẫn riêng cho {agent.id}
              </label>
              <textarea
                rows={3}
                value={policy.customPersonaNote}
                onChange={(e) => setPolicy({ ...policy, customPersonaNote: e.target.value })}
                placeholder="VD: Luôn xưng 'em', gọi khách là 'anh/chị', báo giá kèm phí ship rõ ràng và mời để lại SĐT..."
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ACCESS CONTROL (PLATFORMS + SOP DOCS + SENSITIVE LOCKS) */}
      {tab === 'access' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Platform Access Matrix */}
          <div className="lg:col-span-7 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-bold text-[#0F172A]">
                Nền tảng nhân sự này được phép truy cập
              </h3>
              <p className="text-xs text-[#475569] mt-0.5">
                Phân cấp rõ từng kênh: Không truy cập, Chỉ đọc, Đọc &amp; Phản hồi, hoặc Toàn quyền.
                Tự động đồng bộ sang trang quản lý nền tảng.
              </p>
            </div>
            <div className="divide-y divide-[#E2E8F0]">
              {connections.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <p className="text-xs text-[#64748B]">Bạn chưa kết nối nền tảng nào.</p>
                  <Link
                    href="/workspace/kenh-ket-noi"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7] hover:underline"
                  >
                    Đi tới Bước 1 · Kết nối nền tảng →
                  </Link>
                </div>
              ) : (
                connections.map((conn) => {
                  const currentLevel: AgentChannelAccessLevel =
                    policy.channelAccess[conn.id] || 'none';
                  return (
                    <div
                      key={conn.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <PlatformLogo slugOrId={conn.platformName || conn.platformId} size={34} />
                        <div className="min-w-0">
                          <Link
                            href={`/workspace/kenh-ket-noi/${encodeURIComponent(conn.id)}`}
                            className="text-xs font-bold text-[#0F172A] hover:text-[#0284C7] inline-flex items-center gap-1"
                          >
                            {conn.platformName}
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                          <p className="text-[11px] text-[#64748B] truncate">{conn.accountLabel}</p>
                        </div>
                      </div>

                      <select
                        value={currentLevel}
                        onChange={(e) =>
                          setPolicy({
                            ...policy,
                            channelAccess: {
                              ...policy.channelAccess,
                              [conn.id]: e.target.value as AgentChannelAccessLevel,
                            },
                          })
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                          currentLevel === 'none'
                            ? 'border-[#CBD5E1] bg-white text-[#64748B]'
                            : 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1]'
                        }`}
                      >
                        {(Object.keys(CHANNEL_ACCESS_LABELS) as AgentChannelAccessLevel[]).map(
                          (lvl) => (
                            <option key={lvl} value={lvl}>
                              {CHANNEL_ACCESS_LABELS[lvl]}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: SOP Docs & Sensitive Data Locks */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-3.5">
              <h3 className="text-sm font-bold text-[#0F172A]">
                Kho tài liệu SOP được phép đọc
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPolicy({ ...policy, docAccessMode: 'all-active' })}
                  className={`rounded-lg border p-2.5 text-left text-xs cursor-pointer ${
                    policy.docAccessMode === 'all-active'
                      ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1] font-semibold'
                      : 'border-[#CBD5E1] bg-white text-[#475569]'
                  }`}
                >
                  Tất cả SOP đang bật
                </button>
                <button
                  type="button"
                  onClick={() => setPolicy({ ...policy, docAccessMode: 'selected' })}
                  className={`rounded-lg border p-2.5 text-left text-xs cursor-pointer ${
                    policy.docAccessMode === 'selected'
                      ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1] font-semibold'
                      : 'border-[#CBD5E1] bg-white text-[#475569]'
                  }`}
                >
                  Chọn đích danh file
                </button>
              </div>

              {policy.docAccessMode === 'selected' && (
                <div className="rounded-lg border border-[#E2E8F0] divide-y divide-[#E2E8F0] max-h-52 overflow-y-auto">
                  {knowledgeDocs.length === 0 ? (
                    <p className="p-3 text-xs text-[#64748B]">Chưa có tài liệu nào trong Kho SOP.</p>
                  ) : (
                    knowledgeDocs.map((doc) => {
                      const checked = policy.allowedDocIds.includes(doc.id);
                      return (
                        <label
                          key={doc.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#F8FAFC] cursor-pointer"
                        >
                          <span className="truncate font-medium text-[#0F172A]">{doc.title}</span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setPolicy({
                                ...policy,
                                allowedDocIds: e.target.checked
                                  ? [...policy.allowedDocIds, doc.id]
                                  : policy.allowedDocIds.filter((id) => id !== doc.id),
                              })
                            }
                            className="h-4 w-4 accent-[#0284C7] shrink-0"
                          />
                        </label>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#0F172A]">
                Khóa truy cập dữ liệu nhạy cảm
              </h3>
              <p className="text-xs text-[#64748B]">
                Chỉ mở quyền truy cập dữ liệu nội bộ cho những vị trí đúng phòng ban.
              </p>
              <label className="flex items-center justify-between gap-3 text-xs text-[#0F172A] cursor-pointer">
                <span>Dữ liệu giá nhập &amp; biên lợi nhuận</span>
                <input
                  type="checkbox"
                  checked={policy.sensitiveAccess.financePricing}
                  onChange={(e) =>
                    setPolicy({
                      ...policy,
                      sensitiveAccess: {
                        ...policy.sensitiveAccess,
                        financePricing: e.target.checked,
                      },
                    })
                  }
                  className="h-4 w-4 accent-[#0284C7]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-xs text-[#0F172A] cursor-pointer">
                <span>Hồ sơ ứng viên, hợp đồng &amp; bảng lương HR</span>
                <input
                  type="checkbox"
                  checked={policy.sensitiveAccess.hrSalary}
                  onChange={(e) =>
                    setPolicy({
                      ...policy,
                      sensitiveAccess: {
                        ...policy.sensitiveAccess,
                        hrSalary: e.target.checked,
                      },
                    })
                  }
                  className="h-4 w-4 accent-[#0284C7]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-xs text-[#0F172A] cursor-pointer">
                <span>Công nợ, thu chi &amp; chứng từ kế toán</span>
                <input
                  type="checkbox"
                  checked={policy.sensitiveAccess.debtAccounting}
                  onChange={(e) =>
                    setPolicy({
                      ...policy,
                      sensitiveAccess: {
                        ...policy.sensitiveAccess,
                        debtAccounting: e.target.checked,
                      },
                    })
                  }
                  className="h-4 w-4 accent-[#0284C7]"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SCHEDULED TASKS (CRON / TIMERS) */}
      {tab === 'schedules' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Creator Form */}
          <div className="lg:col-span-5 rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-3.5">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">
                Đặt lịch hẹn giờ mới cho {agent.id}
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Lên lịch chạy tự động theo giờ Việt Nam (không cần biết cú pháp Cron).
              </p>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#334155]">Tên tác vụ</label>
              <input
                type="text"
                value={schTitle}
                onChange={(e) => setSchTitle(e.target.value)}
                placeholder="VD: Đăng bài ưu đãi 19h30 hằng ngày..."
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#334155]">Loại tác vụ</label>
                <select
                  value={schTaskType}
                  onChange={(e) => setSchTaskType(e.target.value as ScheduledTaskType)}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs"
                >
                  {(Object.keys(SCHEDULED_TASK_TYPE_LABELS) as ScheduledTaskType[]).map((t) => (
                    <option key={t} value={t}>
                      {SCHEDULED_TASK_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#334155]">Kênh thực thi</label>
                <select
                  value={schConnectionId}
                  onChange={(e) => setSchConnectionId(e.target.value)}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs"
                >
                  <option value="">Nội bộ Workspace (Báo cáo / Nháp)</option>
                  {connections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.platformName} — {c.accountLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Frequency Picker */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#334155]">Tần suất lặp lại</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { key: 'once', label: '1 lần' },
                    { key: 'daily', label: 'Hằng ngày' },
                    { key: 'weekly', label: 'Hằng tuần' },
                    { key: 'interval', label: 'Định kỳ' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setSchFreq(f.key)}
                    className={`rounded-md py-1.5 text-xs font-semibold border cursor-pointer ${
                      schFreq === f.key
                        ? 'bg-[#0284C7] text-white border-[#0284C7]'
                        : 'bg-white text-[#475569] border-[#CBD5E1]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {schFreq === 'once' && (
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-[#64748B]">
                      Ngày chạy
                    </label>
                    <input
                      type="date"
                      value={schDate}
                      onChange={(e) => setSchDate(e.target.value)}
                      className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                )}

                {schFreq === 'interval' ? (
                  <div className="space-y-1 col-span-2">
                    <label className="block text-[11px] font-semibold text-[#64748B]">
                      Chạy lặp lại sau mỗi
                    </label>
                    <select
                      value={schIntervalHrs}
                      onChange={(e) => setSchIntervalHrs(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value={1}>Mỗi 1 giờ</option>
                      <option value={2}>Mỗi 2 giờ</option>
                      <option value={4}>Mỗi 4 giờ</option>
                      <option value={6}>Mỗi 6 giờ</option>
                      <option value={12}>Mỗi 12 giờ</option>
                    </select>
                  </div>
                ) : (
                  <div className={`space-y-1 ${schFreq === 'once' ? '' : 'col-span-2'}`}>
                    <label className="block text-[11px] font-semibold text-[#64748B]">
                      Giờ chạy (GMT+7)
                    </label>
                    <input
                      type="time"
                      value={schTime}
                      onChange={(e) => setSchTime(e.target.value)}
                      className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                )}
              </div>

              {schFreq === 'weekly' && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {DAY_LABELS.map((d) => {
                    const selected = schDays.includes(d.val);
                    return (
                      <button
                        key={d.val}
                        type="button"
                        onClick={() =>
                          setSchDays((prev) =>
                            prev.includes(d.val)
                              ? prev.filter((x) => x !== d.val)
                              : [...prev, d.val]
                          )
                        }
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold border cursor-pointer ${
                          selected
                            ? 'bg-[#EFF6FF] text-[#0284C7] border-[#0284C7]'
                            : 'bg-white text-[#64748B] border-[#CBD5E1]'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#334155]">
                Hướng dẫn chi tiết đầu việc AI cần làm
              </label>
              <textarea
                rows={3}
                value={schPrompt}
                onChange={(e) => setSchPrompt(e.target.value)}
                placeholder="VD: Đọc bảng giá SOP, viết 1 bài giới thiệu combo bán chạy nhất tuần này và kêu gọi khách inbox nhận mã giảm 10%..."
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={schRequireApproval}
                onChange={(e) => setSchRequireApproval(e.target.checked)}
                className="h-4 w-4 accent-[#0284C7]"
              />
              <span>Chỉ tạo bản nháp chờ chủ duyệt (không tự đăng/gửi thẳng)</span>
            </label>

            <button
              type="button"
              disabled={busyKey === 'create-schedule'}
              onClick={handleCreateSchedule}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold py-2.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {busyKey === 'create-schedule' ? 'Đang tạo lịch...' : 'Tạo tác vụ hẹn giờ'}
            </button>
          </div>

          {/* Existing Schedules List */}
          <div className="lg:col-span-7 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-bold text-[#0F172A]">
                Danh sách tác vụ hẹn giờ ({schedules.length})
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Bấm <strong>Chạy ngay</strong> để kiểm tra kết quả tức thì hoặc bật công tắc để hệ
                thống tự động chạy đúng lịch.
              </p>
            </div>

            <div className="divide-y divide-[#E2E8F0]">
              {schedules.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B]">
                  Nhân sự {agent.id} chưa có tác vụ hẹn giờ nào. Tạo lịch đầu tiên ở khung bên trái.
                </div>
              ) : (
                schedules.map((task) => {
                  const targetConn = connections.find((c) => c.id === task.connectionId);
                  return (
                    <div key={task.id} className="p-4 sm:px-5 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                                task.enabled
                                  ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                                  : 'bg-[#F8FAFC] text-[#64748B] border-[#CBD5E1]'
                              }`}
                            >
                              {task.enabled ? 'Đang bật' : 'Đã tắt'}
                            </span>
                            <h4 className="text-sm font-bold text-[#0F172A]">{task.title}</h4>
                            <span className="font-mono text-[10px] text-[#64748B]">{task.id}</span>
                          </div>
                          <p className="text-xs text-[#475569]">
                            {SCHEDULED_TASK_TYPE_LABELS[task.taskType]} · Kênh:{' '}
                            <strong className="text-[#0F172A]">
                              {targetConn ? targetConn.accountLabel : 'Nội bộ Workspace'}
                            </strong>
                            {task.requireApproval ? ' · Chờ duyệt' : ' · Chạy tự động'}
                          </p>
                          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0369A1]">
                            <Clock className="h-3.5 w-3.5" />
                            {describeSchedule(task)}
                            {task.nextRunAt && (
                              <span className="font-normal text-[#64748B]">
                                · Kế tiếp: {new Date(task.nextRunAt).toLocaleString('vi-VN')}
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyKey === `run-${task.id}`}
                            onClick={() => handleRunScheduleNow(task)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#EFF6FF] border border-[#0284C7] hover:bg-[#E0F2FE] text-[#0369A1] text-xs font-semibold px-3 py-1.5 cursor-pointer"
                          >
                            <Play className="h-3 w-3" />
                            {busyKey === `run-${task.id}` ? 'Đang chạy...' : 'Chạy ngay'}
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `toggle-${task.id}`}
                            onClick={() => handleToggleSchedule(task)}
                            className="rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#334155] text-xs font-semibold px-2.5 py-1.5 cursor-pointer"
                          >
                            {task.enabled ? 'Tắt' : 'Bật'}
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `del-${task.id}`}
                            onClick={() => handleDeleteSchedule(task)}
                            className="p-1.5 rounded-lg border border-[#E2E8F0] text-[#64748B] hover:text-[#DC2626] hover:border-[#FECACA] cursor-pointer"
                            title="Xóa lịch"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="text-xs text-[#475569] bg-[#F8FAFC] border border-[#E2E8F0] rounded px-3 py-2">
                        {task.prompt}
                      </p>

                      {task.lastOutput && (
                        <div className="rounded-md bg-[#EFF6FF] border border-[#BAE6FD] px-3 py-2 space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-[#0369A1] font-semibold">
                            <span>
                              Kết quả lần chạy gần nhất (đã chạy {task.runCount} lần)
                            </span>
                            {task.lastRunAt && (
                              <span className="font-mono">
                                {new Date(task.lastRunAt).toLocaleString('vi-VN')}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#0F172A] whitespace-pre-wrap line-clamp-4">
                            {task.lastOutput}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: AGENT EXECUTION LOGS */}
      {tab === 'logs' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0F172A]">
              Nhật ký thực thi của {agent.id} ({events.length})
            </h3>
            <button
              type="button"
              onClick={() => loadDetail()}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#334155] px-3 py-1.5 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Làm mới
            </button>
          </div>
          <div className="divide-y divide-[#E2E8F0]">
            {events.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#64748B]">
                Chưa có hoạt động nào từ {agent.id}. Thử tạo 1 tác vụ hẹn giờ ở Tab 3 và bấm Chạy
                ngay!
              </div>
            ) : (
              events.map((ev) => (
                <div key={ev.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#EFF6FF] border border-[#BAE6FD] px-2 py-0.5 text-[10px] font-bold text-[#0369A1]">
                        {ev.platformName}
                      </span>
                      <span className="text-[11px] font-mono text-[#64748B]">{ev.provider}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                          ev.status === 'success'
                            ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                            : ev.status === 'skipped_by_policy'
                              ? 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]'
                              : ev.status === 'draft_pending'
                                ? 'bg-[#EFF6FF] text-[#0369A1] border-[#BAE6FD]'
                                : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                        }`}
                      >
                        {ev.status === 'success'
                          ? 'Thành công'
                          : ev.status === 'skipped_by_policy'
                            ? 'Bị chặn bởi quyền'
                            : ev.status === 'draft_pending'
                              ? 'Nháp chờ duyệt'
                              : 'Lỗi'}
                      </span>
                      <span className="font-mono text-[10px] text-[#64748B]">
                        {new Date(ev.createdAt).toLocaleString('vi-VN')}
                      </span>
                    </div>
                  </div>
                  {ev.incomingText && (
                    <p className="text-xs text-[#475569] bg-[#F8FAFC] border border-[#E2E8F0] rounded px-3 py-1.5">
                      {ev.incomingText}
                    </p>
                  )}
                  <p className="text-xs text-[#0F172A] bg-[#EFF6FF] border border-[#BAE6FD] rounded px-3 py-1.5 whitespace-pre-wrap">
                    {ev.outputText}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
