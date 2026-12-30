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
  Wrench,
  FileCode2,
  Send,
  Check,
  Minus,
} from 'lucide-react';
import { getDepartmentShortLabel } from '@/data/agents';
import {
  AGENT_TOOL_REGISTRY,
  TOOL_GROUP_LABELS,
  getDefaultToolKeysForAgent,
  type ToolPlatformGroup,
} from '@/lib/agentTools';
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
  detectPlatformFamily,
  type AgentAutonomyMode,
  type AgentChannelAccessLevel,
  type AgentPolicyDoc,
  type AgentScheduledTask,
  type ScheduleFrequency,
  type ScheduledTaskType,
} from '@/lib/governance';
import type { AgentTemplateUsageSummary } from '@/lib/cmsStore';
import type { KnowledgeDoc } from '@/lib/saasStore';

type TabKey = 'profile' | 'rules' | 'access' | 'tools' | 'schedules' | 'logs';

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

  const [tab, setTab] = useState<TabKey>('profile');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [agent, setAgent] = useState<DynamicAgentRole | null>(null);
  const [isActive, setIsActive] = useState(false);
  const [policy, setPolicy] = useState<AgentPolicyDoc | null>(null);
  const [savedPolicyJson, setSavedPolicyJson] = useState<string>('');
  const [connections, setConnections] = useState<PlatformConnection[]>([]);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>([]);
  const [schedules, setSchedules] = useState<AgentScheduledTask[]>([]);
  const [events, setEvents] = useState<SocialAutomationEvent[]>([]);
  const [usedInTemplates, setUsedInTemplates] = useState<AgentTemplateUsageSummary[]>([]);
  const [showUnconnectedTools, setShowUnconnectedTools] = useState(false);
  const [quickTestTemplateId, setQuickTestTemplateId] = useState<string>('');

  // Inline add rule inputs
  const [newAllowedText, setNewAllowedText] = useState('');
  const [newForbiddenText, setNewForbiddenText] = useState('');

  // Quick Custom .md creation state
  const [creatingMd, setCreatingMd] = useState(false);
  const [newMdTitle, setNewMdTitle] = useState('');
  const [newMdContent, setNewMdContent] = useState('');
  const [savingMd, setSavingMd] = useState(false);

  // Quick DeepSI-M1 1-message live tester
  const [quickTestMsg, setQuickTestMsg] = useState('');
  const [quickTestRunning, setQuickTestRunning] = useState(false);
  const [quickTestOutput, setQuickTestOutput] = useState<{
    reply: string;
    provider: string;
    tokens: number;
    permitted: string[];
    denied: string[];
  } | null>(null);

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
    setSavedPolicyJson(JSON.stringify(data.policy));
    setConnections(data.connections || []);
    setKnowledgeDocs(data.knowledgeDocs || []);
    setSchedules(data.schedules || []);
    setEvents(data.events || []);
    const tplList = (data.usedInTemplates || []) as AgentTemplateUsageSummary[];
    setUsedInTemplates(tplList);
    setQuickTestTemplateId((prev) => {
      if (prev && tplList.some((t) => t.id === prev)) return prev;
      return tplList.find((t) => t.isRunning)?.id || tplList[0]?.id || '';
    });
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
        setSavedPolicyJson(JSON.stringify(data.policy));
        setConnections(data.connections || []);
        setKnowledgeDocs(data.knowledgeDocs || []);
        setSchedules(data.schedules || []);
        setEvents(data.events || []);
        const tplList = (data.usedInTemplates || []) as AgentTemplateUsageSummary[];
        setUsedInTemplates(tplList);
        setQuickTestTemplateId(tplList.find((t) => t.isRunning)?.id || tplList[0]?.id || '');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [agentId]);

  const isDirty = Boolean(policy && savedPolicyJson && JSON.stringify(policy) !== savedPolicyJson);

  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const handleSavePolicy = useCallback(async (overridePolicy?: AgentPolicyDoc): Promise<boolean> => {
    const target = overridePolicy ?? policy;
    if (!agent || !target) return false;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const res = await fetch(`/api/workspace/agents/${encodeURIComponent(agent.id)}/policy`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(target),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể lưu hồ sơ gốc nhân sự.');
        return false;
      } else {
        setPolicy(data.policy);
        setSavedPolicyJson(JSON.stringify(data.policy));
        setNotice(
          `Đã lưu Hồ sơ gốc của ${agent.id}! Các Node trên Canvas Bước 3 đang ở chế độ "Theo hồ sơ gốc" sẽ tự áp dụng ngay.`
        );
        return true;
      }
    } catch {
      setError('Không thể kết nối máy chủ. Vui lòng thử lại.');
      return false;
    } finally {
      setSaving(false);
    }
  }, [agent, policy]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!saving && policy && isDirty) void handleSavePolicy();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSavePolicy, isDirty, policy, saving]);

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

  const handleQuickCreateMd = async () => {
    if (!agent || !policy) return;
    if (newMdTitle.trim().length < 2 || newMdContent.trim().length < 10) {
      setError('Nhập tên file Custom .md (ít nhất 2 ký tự) và nội dung hướng dẫn.');
      return;
    }
    setSavingMd(true);
    setError('');
    try {
      const res = await fetch('/api/workspace/state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add-doc',
          kind: 'agent-custom',
          title: newMdTitle.trim(),
          content: newMdContent.trim(),
          targetAgentIds: [agent.id],
          active: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.doc) {
        const created = data.doc as KnowledgeDoc;
        setKnowledgeDocs((prev) => [created, ...prev]);
        setPolicy({
          ...policy,
          customProfileDocIds: [...(policy.customProfileDocIds || []), created.id],
        });
        setNewMdTitle('');
        setNewMdContent('');
        setCreatingMd(false);
        setNotice(`Đã tạo Custom "${created.title}" và gắn vào ${agent.id} (bấm Lưu chính sách nhân sự để chốt)!`);
      } else {
        setError(data.error || 'Không thể tạo Custom .md.');
      }
    } finally {
      setSavingMd(false);
    }
  };

  const handleQuickTestM1 = async () => {
    if (!agent || quickTestMsg.trim().length < 2) return;
    setQuickTestRunning(true);
    setError('');
    try {
      // Auto-save unsaved edits so the live test ALWAYS reflects what the user just configured
      if (isDirty) {
        const savedOk = await handleSavePolicy();
        if (!savedOk) return;
      }
      const res = await fetch('/api/workspace/workflows/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: agent.id,
          templateId: quickTestTemplateId || undefined,
          incomingText: quickTestMsg.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.result) {
        setError(data.error || 'Không thể chạy thử với DeepSI-M1.');
      } else {
        const firstStep = data.result.trace?.[0];
        setQuickTestOutput({
          reply: data.result.replyText || '',
          provider: data.result.provider || 'deepsi-m1',
          tokens: data.result.totalTokens || 0,
          permitted: firstStep?.permittedDocTitles || [],
          denied: firstStep?.deniedDocTitles || [],
        });
      }
    } finally {
      setQuickTestRunning(false);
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
  const enabledToolsList =
    policy.enabledToolKeys && policy.enabledToolKeys.length > 0
      ? policy.enabledToolKeys
      : getDefaultToolKeysForAgent(agent.id);
  const sopDocsOnly = knowledgeDocs.filter((d) => d.kind !== 'agent-custom' && d.active !== false);
  const customMdDocs = knowledgeDocs.filter((d) => d.kind === 'agent-custom' && d.active !== false);
  const customProfileIds = policy.customProfileDocIds || [];
  const deniedDocIds = policy.deniedDocIds || [];
  const toolExecModes = policy.toolExecutionModes || {};

  const cycleSopPermission = (docId: string) => {
    const isAllow = policy.docAccessMode === 'selected' && policy.allowedDocIds.includes(docId);
    const isDeny = deniedDocIds.includes(docId);
    const nextAllow = new Set(policy.allowedDocIds);
    const nextDeny = new Set(deniedDocIds);
    nextAllow.delete(docId);
    nextDeny.delete(docId);

    if (!isAllow && !isDeny) nextAllow.add(docId);
    else if (isAllow) nextDeny.add(docId);

    const allowArr = Array.from(nextAllow);
    setPolicy({
      ...policy,
      docAccessMode: allowArr.length > 0 ? 'selected' : 'all-active',
      allowedDocIds: allowArr,
      deniedDocIds: Array.from(nextDeny),
    });
  };

  const connectedFamilies = new Set<string>(['core']);
  for (const c of connections) {
    if (c.status === 'connected') {
      connectedFamilies.add(detectPlatformFamily(c.platformName || c.platformId));
    }
  }
  const allToolGroups = Object.keys(TOOL_GROUP_LABELS) as ToolPlatformGroup[];
  const connectedToolGroups = allToolGroups.filter((g) => connectedFamilies.has(g));
  const otherToolGroups = allToolGroups.filter((g) => !connectedFamilies.has(g));

  const renderToolGrid = (group: ToolPlatformGroup) => {
    const items = AGENT_TOOL_REGISTRY.filter((t) => t.group === group);
    if (items.length === 0) return null;
    return (
      <div key={group} className="space-y-2">
        <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0369A1]">
          {TOOL_GROUP_LABELS[group]} ({items.length})
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {items.map((tool) => {
            const on = enabledToolsList.includes(tool.key);
            const mode = toolExecModes[tool.key] || 'auto';
            return (
              <div
                key={tool.key}
                className={`rounded-lg border p-3 text-xs space-y-2 ${
                  on ? 'border-[#BAE6FD] bg-[#EFF6FF]' : 'border-[#E2E8F0] bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-start gap-2 cursor-pointer flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => {
                        const next = on
                          ? enabledToolsList.filter((k) => k !== tool.key)
                          : [...enabledToolsList, tool.key];
                        setPolicy({ ...policy, enabledToolKeys: next });
                      }}
                      className="mt-0.5 accent-[#0284C7] cursor-pointer"
                    />
                    <span className="min-w-0">
                      <strong className="block text-[#0F172A] leading-tight">{tool.label}</strong>
                      <span className="block text-[11px] text-[#64748B] mt-0.5">
                        {tool.description}
                      </span>
                    </span>
                  </label>
                  {tool.riskLevel === 'high' && (
                    <span className="rounded bg-[#FEF2F2] border border-[#FECACA] px-1.5 py-0.5 text-[9px] font-bold text-[#DC2626] shrink-0">
                      Rủi ro cao
                    </span>
                  )}
                </div>
                {on && tool.riskLevel !== 'low' && (
                  <div className="pt-2 border-t border-[#BAE6FD] flex items-center justify-between text-[11px]">
                    <span className="text-[#475569]">Chế độ thực thi:</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPolicy({
                          ...policy,
                          toolExecutionModes: {
                            ...toolExecModes,
                            [tool.key]: mode === 'auto' ? 'telegram-approval' : 'auto',
                          },
                        })
                      }
                      className={`rounded px-2 py-0.5 font-semibold border cursor-pointer ${
                        mode === 'telegram-approval'
                          ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                          : 'bg-white border-[#BAE6FD] text-[#0369A1]'
                      }`}
                    >
                      {mode === 'telegram-approval' ? 'Hỏi duyệt Telegram trước' : 'Tự chạy 100%'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className={`space-y-5 ${isDirty ? 'pb-20' : ''}`}>
      {/* Breadcrumb + Top Identity Card */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/workspace/nhan-su"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại 2. Đội ngũ Nhân sự AI
          </Link>
          <span className="text-[11px] font-semibold text-[#475569]">
            Tầng 1 · <strong className="text-[#0369A1]">Hồ sơ gốc</strong> (áp dụng mặc định cho mọi Quy trình ở Bước 3)
          </span>
        </div>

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
                {forbiddenCount} rào chắn cấm · {activeChannelCount} nền tảng ·{' '}
                {enabledToolsList.length}/{AGENT_TOOL_REGISTRY.length} công cụ ·{' '}
                {schedules.filter((s) => s.enabled).length} lịch hẹn
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSavePolicy()}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg disabled:opacity-50 text-white text-xs font-bold px-4 py-2.5 shrink-0 cursor-pointer ${
              isDirty ? 'bg-[#D97706] hover:bg-[#B45309]' : 'bg-[#0284C7] hover:bg-[#0369A1]'
            }`}
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Đang lưu...' : isDirty ? 'Lưu thay đổi*' : 'Đã lưu Hồ sơ gốc'}
          </button>
        </div>

        {/* Live Step 3 Template Usage Sync Strip */}
        <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-[#0369A1]">
            <span className="font-bold">Đang dùng trong Quy trình (Bước 3):</span>
            {usedInTemplates.length === 0 ? (
              <span className="text-[#475569]">
                Chưa được kéo vào sơ đồ nào — cấu hình ở đây sẽ tự dùng khi bạn thêm {agent.id} vào Canvas.
              </span>
            ) : (
              usedInTemplates.map((tpl) => (
                <Link
                  key={tpl.id}
                  href={`/workspace/phoi-hop?template=${encodeURIComponent(tpl.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#BAE6FD] bg-white hover:border-[#0284C7] px-2.5 py-1 text-[11px] font-semibold text-[#0F172A]"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${tpl.isRunning ? 'bg-[#059669]' : 'bg-[#94A3B8]'}`}
                  />
                  <span>{tpl.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                      tpl.overrideLabels.length > 0
                        ? 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]'
                        : 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]'
                    }`}
                  >
                    {tpl.overrideLabels.length > 0
                      ? `Ghi đè: ${tpl.overrideLabels.join(', ')}`
                      : 'Theo hồ sơ gốc'}
                  </span>
                  <ArrowRight className="h-3 w-3 text-[#0284C7]" />
                </Link>
              ))
            )}
          </div>
          {usedInTemplates.length === 0 && (
            <Link
              href="/workspace/phoi-hop"
              className="text-[11px] font-bold text-[#0284C7] hover:underline shrink-0"
            >
              Mở Canvas Bước 3 →
            </Link>
          )}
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

      {/* 6-Tab Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-[#E2E8F0] pb-2">
        {(
          [
            { key: 'profile', label: 'Hồ sơ & Test', icon: FileCode2 },
            {
              key: 'rules',
              label: `Được phép & Cấm (${allowedCount}/${forbiddenCount})`,
              icon: ShieldCheck,
            },
            {
              key: 'access',
              label: `Kênh & SOP (${activeChannelCount})`,
              icon: KeyRound,
            },
            {
              key: 'tools',
              label: `Công cụ AI (${enabledToolsList.length}/${AGENT_TOOL_REGISTRY.length})`,
              icon: Wrench,
            },
            {
              key: 'schedules',
              label: `Lịch hẹn (${schedules.length})`,
              icon: CalendarClock,
            },
            { key: 'logs', label: `Nhật ký (${events.length})`, icon: Activity },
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

      {/* TAB 1: PROFILE (.MD) + AUTONOMY + LIVE TEST */}
      {tab === 'profile' && (
        <div className="space-y-5">
          {/* Autonomy & Persona Card */}
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#0F172A]">
                Mức độ tự chủ mặc định (Human-in-the-Loop)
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
                  Tự chạy việc thường · Chờ quản lý duyệt các thao tác rủi ro cao
                </option>
                <option value="draft-only">
                  Chỉ soạn nháp chờ duyệt — tuyệt đối không tự gửi ra ngoài
                </option>
              </select>
              <p className="text-[11px] text-[#64748B]">
                Áp dụng mặc định trên mọi Quy trình (trừ khi bạn ghi đè riêng từng Node ở Bước 3).
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#0F172A]">
                Giọng điệu &amp; Ghi chú ngắn riêng cho {agent.id}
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

          {/* Custom .md Profile Picker & Quick DeepSI-M1 Tester */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileCode2 className="h-4 w-4 text-[#0284C7]" />
                  <h3 className="text-sm font-bold text-[#0F172A]">
                    Bộ Mặc định &amp; Hồ sơ Custom (.md)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCreatingMd((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#BAE6FD] bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold text-[#0369A1] cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> Tạo nhanh .md
                </button>
              </div>

              <label className="flex items-start gap-2.5 rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.useDefaultProfile !== false}
                  onChange={(e) => setPolicy({ ...policy, useDefaultProfile: e.target.checked })}
                  className="mt-0.5 accent-[#0284C7]"
                />
                <span>
                  <strong className="block text-[#0F172A]">
                    Dùng Bộ Mặc định DeepSI ({agent.id})
                  </strong>
                  <span className="text-[11px] text-[#475569]">
                    Tắt nếu muốn nhân sự vận hành 100% theo các file Custom <code>.md</code> bên
                    dưới.
                  </span>
                </span>
              </label>

              {creatingMd && (
                <div className="rounded-lg border border-[#0284C7] bg-[#F8FAFC] p-3 space-y-2">
                  <input
                    type="text"
                    value={newMdTitle}
                    onChange={(e) => setNewMdTitle(e.target.value)}
                    placeholder="Tên hồ sơ Custom (VD: Kịch bản tư vấn mỹ phẩm cao cấp)"
                    className="w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <textarea
                    rows={4}
                    value={newMdContent}
                    onChange={(e) => setNewMdContent(e.target.value)}
                    placeholder="# Phong cách tư vấn&#10;- Chào lịch sự theo tên khách&#10;- Hỏi tình trạng da trước khi đề xuất combo..."
                    className="w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[11px] font-mono"
                  />
                  <button
                    type="button"
                    disabled={savingMd}
                    onClick={handleQuickCreateMd}
                    className="w-full rounded-md bg-[#0284C7] text-white text-xs font-semibold py-2 cursor-pointer disabled:opacity-50"
                  >
                    {savingMd ? 'Đang lưu...' : 'Lưu vào Kho & Gắn cho nhân sự này'}
                  </button>
                </div>
              )}

              {customMdDocs.length === 0 ? (
                <p className="text-xs text-[#64748B] rounded-lg border border-dashed border-[#CBD5E1] p-3">
                  Chưa có file Custom <code>.md</code> nào. Bấm <strong>+ Tạo nhanh .md</strong>{' '}
                  hoặc tải file tại{' '}
                  <Link href="/workspace/du-lieu" className="text-[#0284C7] font-semibold underline">
                    Kho tài liệu
                  </Link>
                  .
                </p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {customMdDocs.map((doc) => {
                    const checked = customProfileIds.includes(doc.id);
                    return (
                      <label
                        key={doc.id}
                        className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-xs cursor-pointer ${
                          checked ? 'border-[#0284C7] bg-[#EFF6FF]' : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setPolicy({
                              ...policy,
                              customProfileDocIds: checked
                                ? customProfileIds.filter((id) => id !== doc.id)
                                : [...customProfileIds, doc.id],
                            })
                          }
                          className="mt-0.5 accent-[#0284C7]"
                        />
                        <span className="min-w-0">
                          <strong className="block text-[#0F172A] truncate">{doc.title}</strong>
                          <span className="text-[11px] text-[#64748B] line-clamp-1">
                            {doc.content.slice(0, 100)}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Quick DeepSI-M1 1-message Live Test (auto-saves edits + picks real template!) */}
            <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">
                  Test nhanh 1 câu với DeepSI-M1 ({agent.id})
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Tự động lưu thay đổi mới nhất trước khi chạy thử để phản ánh đúng giọng điệu, Custom{' '}
                  <code>.md</code> và phân quyền SOP.
                </p>
              </div>
              {usedInTemplates.length > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#475569] shrink-0">Chạy theo Quy trình:</span>
                  <select
                    value={quickTestTemplateId}
                    onChange={(e) => setQuickTestTemplateId(e.target.value)}
                    className="flex-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#0F172A]"
                  >
                    {usedInTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.isRunning ? '● ' : ''}
                        {t.name} ({t.id})
                      </option>
                    ))}
                    <option value="">Không dùng Quy trình (chỉ test Hồ sơ gốc)</option>
                  </select>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={quickTestMsg}
                  onChange={(e) => setQuickTestMsg(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleQuickTestM1();
                    }
                  }}
                  placeholder="VD: Xin chào, shop có những tài liệu và bảng giá gì?"
                  className="flex-1 rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:outline-none focus:border-[#0284C7]"
                />
                <button
                  type="button"
                  disabled={quickTestRunning || quickTestMsg.trim().length < 2}
                  onClick={() => void handleQuickTestM1()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold px-3.5 py-2 cursor-pointer shrink-0"
                >
                  <Send className="h-3.5 w-3.5" />
                  {quickTestRunning ? 'Đang chạy...' : isDirty ? 'Lưu & Thử' : 'Thử ngay'}
                </button>
              </div>

              {quickTestOutput && (
                <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#0369A1]">
                    <span>Engine: {quickTestOutput.provider}</span>
                    <span>{quickTestOutput.tokens.toLocaleString('vi-VN')} token</span>
                  </div>
                  <p className="text-[#0F172A] whitespace-pre-wrap leading-relaxed">
                    {quickTestOutput.reply}
                  </p>
                  <div className="pt-1.5 border-t border-[#BAE6FD] flex flex-wrap gap-2 text-[10px]">
                    <span className="text-[#047857] font-semibold">
                      Đã đọc ({quickTestOutput.permitted.length}):{' '}
                      {quickTestOutput.permitted.join(', ') || 'Không có'}
                    </span>
                    {quickTestOutput.denied.length > 0 && (
                      <span className="text-[#DC2626] font-semibold">
                        Đã chặn ({quickTestOutput.denied.length}):{' '}
                        {quickTestOutput.denied.join(', ')}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ALLOWED VS FORBIDDEN MATRIX */}
      {tab === 'rules' && (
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
      )}

      {/* TAB 3: ACCESS CONTROL (PLATFORMS + SOP DOCS) */}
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
                          {usedInTemplates.some((t) => t.targetConnectionIds.includes(conn.id)) && (
                            <p className="text-[10px] font-semibold text-[#047857] mt-0.5">
                              Đang nối trong Quy trình:{' '}
                              {usedInTemplates
                                .filter((t) => t.targetConnectionIds.includes(conn.id))
                                .map((t) => t.name)
                                .join(', ')}
                            </p>
                          )}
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

          {/* Right: 3-State SOP Document Allow / Deny Matrix */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-3.5">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">
                  Phân quyền Tài liệu SOP (Cho phép / Cấm xem)
                </h3>
                <p className="text-xs text-[#475569] mt-0.5">
                  Bấm vào từng tài liệu để xoay vòng:{' '}
                  <strong>Mặc định → ✓ Chỉ cho xem → ✕ Cấm xem tuyệt đối</strong>. Tài liệu{' '}
                  <strong className="text-[#DC2626]">Cấm xem</strong> sẽ bị chặn cứng trên mọi kênh!
                </p>
              </div>

              {sopDocsOnly.length === 0 ? (
                <p className="p-4 text-xs text-[#64748B] text-center border border-dashed border-[#CBD5E1] rounded-lg">
                  Chưa có tài liệu SOP nào trong Kho tài liệu.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-96 overflow-y-auto pr-0.5">
                  {sopDocsOnly.map((doc) => {
                    const isAllow =
                      policy.docAccessMode === 'selected' && policy.allowedDocIds.includes(doc.id);
                    const isDeny = deniedDocIds.includes(doc.id);
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => cycleSopPermission(doc.id)}
                        className={`w-full text-left rounded-lg border p-2.5 flex items-center justify-between gap-2 cursor-pointer ${
                          isAllow
                            ? 'border-[#0284C7] bg-[#EFF6FF]'
                            : isDeny
                              ? 'border-[#DC2626] bg-[#FEF2F2]'
                              : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0F172A] truncate">
                            {doc.title}
                          </p>
                          <p className="font-mono text-[10px] text-[#64748B]">{doc.category}</p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                            isAllow
                              ? 'bg-[#0284C7] text-white'
                              : isDeny
                                ? 'bg-[#DC2626] text-white'
                                : 'bg-[#F1F5F9] text-[#64748B]'
                          }`}
                        >
                          {isAllow ? (
                            <>
                              <Check className="h-3 w-3" /> Cho phép
                            </>
                          ) : isDeny ? (
                            <>
                              <ShieldAlert className="h-3 w-3" /> Cấm xem
                            </>
                          ) : (
                            <>
                              <Minus className="h-3 w-3" /> Mặc định
                            </>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 border-t border-[#E2E8F0] text-[11px] text-[#475569]">
                Cần phân quyền sâu hơn theo từng Kênh × Nhân sự? Mở{' '}
                <Link href="/workspace/du-lieu" className="font-semibold text-[#0284C7] underline">
                  Ma trận Phân quyền tại Kho tài liệu →
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: 36 AI TOOLS DEFAULT CONFIG (CONNECTED FIRST!) */}
      {tab === 'tools' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">
                Danh sách Công cụ mặc định cho {agent.id} ({enabledToolsList.length} / {AGENT_TOOL_REGISTRY.length} đang bật)
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Hiển thị trước công cụ của <strong>các nền tảng bạn đã kết nối</strong>. Cấu hình này
                áp dụng mặc định cho mọi Quy trình trừ khi Node trên Canvas Bước 3 bật{' '}
                <em>Ghi đè riêng</em>.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setPolicy({
                  ...policy,
                  enabledToolKeys: getDefaultToolKeysForAgent(agent.id),
                })
              }
              className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#0369A1] cursor-pointer shrink-0"
            >
              Khôi phục mặc định vị trí
            </button>
          </div>

          <div className="space-y-5">
            {connectedToolGroups.map((g) => renderToolGrid(g))}

            {otherToolGroups.length > 0 && (
              <div className="pt-3 border-t border-[#E2E8F0] space-y-3">
                <button
                  type="button"
                  onClick={() => setShowUnconnectedTools((v) => !v)}
                  className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#EFF6FF] px-3.5 py-2 text-xs font-semibold text-[#475569] cursor-pointer"
                >
                  {showUnconnectedTools
                    ? 'Thu gọn công cụ nền tảng chưa kết nối'
                    : `Hiện thêm công cụ nền tảng chưa kết nối (${otherToolGroups.length} nhóm)`}
                </button>
                {showUnconnectedTools && (
                  <div className="space-y-5">{otherToolGroups.map((g) => renderToolGrid(g))}</div>
                )}
              </div>
            )}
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

      {/* Sticky Bottom Unsaved-Changes Save Bar */}
      {isDirty && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-32px)] max-w-2xl rounded-xl border-2 border-[#D97706] bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#92400E]">
            <strong className="block text-[#0F172A]">
              Bạn có thay đổi chưa lưu cho Hồ sơ gốc {agent.id}
            </strong>
            <span>Nhấn Ctrl/Cmd+S hoặc nút bên phải để áp dụng ngay (tự đồng bộ sang Bước 3).</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                if (savedPolicyJson) setPolicy(JSON.parse(savedPolicyJson) as AgentPolicyDoc);
              }}
              className="rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#475569] cursor-pointer"
            >
              Hoàn tác
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSavePolicy()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D97706] hover:bg-[#B45309] disabled:opacity-50 text-white px-4 py-2 text-xs font-bold cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Đang lưu...' : 'Lưu hồ sơ gốc ngay'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
