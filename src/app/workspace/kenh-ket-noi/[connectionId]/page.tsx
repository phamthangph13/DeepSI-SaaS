'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Shield,
  Database,
  Bot,
  Activity,
  PauseCircle,
  PlayCircle,
  Save,
  CheckCircle2,
  AlertCircle,
  Trash2,
  RefreshCw,
  Download,
  Sparkles,
  Send,
  Copy,
  Check,
  Clock,
  Play,
  ExternalLink,
} from 'lucide-react';
import { PlatformLogo } from '@/components/shared/PlatformLogo';
import { PixelAgentAvatar } from '@/components/shared/PixelAgentAvatar';
import { PlatformLiveHub } from '@/components/workspace/PlatformLiveHub';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import type {
  DynamicAgentRole,
  PlatformConnection,
  SocialAutomationEvent,
} from '@/lib/cmsStore';
import type {
  AgentScheduledTask,
  ApprovalMode,
  OperatingSchedule,
  PlatformDataPolicy,
  PlatformPermissionSpec,
} from '@/lib/governance';
import { SCHEDULED_TASK_TYPE_LABELS } from '@/lib/governance';
import type { KnowledgeDoc } from '@/lib/saasStore';

type TabKey = 'live' | 'permissions' | 'data' | 'agents' | 'activity';

interface PlatformDetailResponse {
  connection: PlatformConnection;
  platformFamily: string;
  permissionSpecs: PlatformPermissionSpec[];
  oauth: {
    protocolLabel: string;
    configured: boolean;
    autoConnectType: string;
    startUrl: string;
  };
  agents: DynamicAgentRole[];
  knowledgeDocs: KnowledgeDoc[];
  events: SocialAutomationEvent[];
  schedules: AgentScheduledTask[];
}

export default function PlatformManagePage() {
  const params = useParams<{ connectionId: string }>();
  const router = useRouter();
  const { user } = useWorkspace();
  const connectionId = params?.connectionId || '';

  const [tab, setTab] = useState<TabKey>('live');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [connection, setConnection] = useState<PlatformConnection | null>(null);
  const [platformFamily, setPlatformFamily] = useState('generic');
  const [permissionSpecs, setPermissionSpecs] = useState<PlatformPermissionSpec[]>([]);
  const [oauthInfo, setOauthInfo] = useState<PlatformDetailResponse['oauth'] | null>(null);
  const [agents, setAgents] = useState<DynamicAgentRole[]>([]);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>([]);
  const [events, setEvents] = useState<SocialAutomationEvent[]>([]);
  const [schedules, setSchedules] = useState<AgentScheduledTask[]>([]);

  // Editable form state
  const [accountLabel, setAccountLabel] = useState('');
  const [isPaused, setIsPaused] = useState(false);
  const [channelPermissions, setChannelPermissions] = useState<Record<string, boolean>>({});
  const [operatingSchedule, setOperatingSchedule] = useState<OperatingSchedule>('24-7');
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>('auto');
  const [dataPolicy, setDataPolicy] = useState<PlatformDataPolicy>({
    docAccessMode: 'all-active',
    allowedDocIds: [],
    maskPiiInLogs: true,
    autoCaptureCrm: true,
    retentionDays: 90,
  });
  const [widgetGreeting, setWidgetGreeting] = useState('');
  const [assignedAgentIds, setAssignedAgentIds] = useState<string[]>([]);

  // Quick Facebook / Instagram post state
  const [postTopic, setPostTopic] = useState('');
  const [postMessage, setPostMessage] = useState('');
  const [postImageUrl, setPostImageUrl] = useState('');
  const [copiedWidget, setCopiedWidget] = useState(false);

  const applyDetailPayload = useCallback(
    (data: PlatformDetailResponse) => {
      setConnection(data.connection);
      setPlatformFamily(data.platformFamily);
      setPermissionSpecs(data.permissionSpecs || []);
      setOauthInfo(data.oauth || null);
      setAgents(data.agents || []);
      setKnowledgeDocs(data.knowledgeDocs || []);
      setEvents(data.events || []);
      setSchedules(data.schedules || []);

      setAccountLabel(data.connection.accountLabel || '');
      setIsPaused(Boolean(data.connection.isPaused));
      setChannelPermissions(data.connection.channelPermissions || {});
      setOperatingSchedule(data.connection.operatingSchedule || '24-7');
      setApprovalMode(data.connection.approvalMode || 'auto');
      setDataPolicy(
        data.connection.dataPolicy || {
          docAccessMode: 'all-active',
          allowedDocIds: [],
          maskPiiInLogs: true,
          autoCaptureCrm: true,
          retentionDays: 90,
        }
      );
      setWidgetGreeting(
        data.connection.widgetGreeting ||
          `Xin chào! Trợ lý AI của ${user.businessName} sẵn sàng hỗ trợ bạn 24/7.`
      );
      setAssignedAgentIds(data.connection.assignedAgentIds || []);
    },
    [user.businessName]
  );

  const loadDetail = useCallback(async () => {
    if (!connectionId) return;
    const res = await fetch(`/api/workspace/platforms/${encodeURIComponent(connectionId)}`);
    if (!res.ok) {
      setError('Không tìm thấy kết nối nền tảng này hoặc bạn không có quyền truy cập.');
      setConnection(null);
      return;
    }
    const data: PlatformDetailResponse = await res.json();
    applyDetailPayload(data);
  }, [connectionId, applyDetailPayload]);

  useEffect(() => {
    if (!connectionId) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/workspace/platforms/${encodeURIComponent(connectionId)}`);
        if (!active) return;
        if (!res.ok) {
          setError('Không tìm thấy kết nối nền tảng này hoặc bạn không có quyền truy cập.');
          setConnection(null);
          return;
        }
        const data: PlatformDetailResponse = await res.json();
        if (!active) return;
        applyDetailPayload(data);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [connectionId, applyDetailPayload]);

  const handleSave = async (overridePause?: boolean) => {
    if (!connection) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const nextPaused = overridePause !== undefined ? overridePause : isPaused;
      const res = await fetch(`/api/workspace/platforms/${encodeURIComponent(connection.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountLabel,
          isPaused: nextPaused,
          channelPermissions,
          operatingSchedule,
          approvalMode,
          dataPolicy,
          widgetGreeting,
          assignedAgentIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể lưu cấu hình nền tảng.');
      } else {
        setConnection(data.connection);
        setIsPaused(Boolean(data.connection.isPaused));
        setNotice(
          overridePause !== undefined
            ? nextPaused
              ? 'Đã tạm dừng vận hành tự động trên nền tảng này (OAuth vẫn được giữ).'
              : 'Đã bật lại vận hành tự động 24/7 cho nền tảng này.'
            : 'Đã lưu cấu hình quyền hạn, dữ liệu và nhân sự cho nền tảng!'
        );
      }
    } catch {
      setError('Không thể kết nối máy chủ. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    if (!connection) return;
    if (
      !window.confirm(
        `Ngắt kết nối hoàn toàn khỏi "${connection.accountLabel}"? Token OAuth của kênh này sẽ bị xóa khỏi hệ thống.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/workspace/platforms/${encodeURIComponent(connection.id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      router.push('/workspace/kenh-ket-noi');
    }
  };

  const handleClearLogs = async () => {
    if (!connection) return;
    if (!window.confirm('Xóa toàn bộ nhật ký hoạt động của nền tảng này?')) return;
    setBusyKey('clear-logs');
    try {
      const res = await fetch(`/api/workspace/platforms/${encodeURIComponent(connection.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear-logs' }),
      });
      if (res.ok) {
        setEvents([]);
        setNotice('Đã xóa sạch nhật ký dữ liệu của nền tảng này.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleExportLogs = () => {
    if (!connection) return;
    const blob = new Blob([JSON.stringify({ connection, events }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deepsi-${connection.platformId}-logs.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleQuickDraftPost = async () => {
    if (!connection || postTopic.trim().length < 4) {
      setError('Vui lòng nhập chủ đề bài viết (ít nhất 4 ký tự).');
      return;
    }
    setBusyKey('draft');
    setError('');
    try {
      const res = await fetch('/api/workspace/social/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'draft',
          connectionId: connection.id,
          topic: postTopic.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Không thể soạn bài lúc này.');
      else setPostMessage(data.draft || '');
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickPublishPost = async () => {
    if (!connection || postMessage.trim().length < 5) return;
    setBusyKey('publish');
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/workspace/social/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'publish',
          connectionId: connection.id,
          topic: postTopic.trim(),
          message: postMessage.trim(),
          imageUrl: platformFamily === 'instagram' ? postImageUrl.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Meta từ chối đăng bài.');
      } else {
        setNotice(
          `Đã đăng bài lên ${platformFamily === 'instagram' ? 'Instagram' : 'Fanpage'} thành công! Mã bài viết: ${data.postId}`
        );
        setPostTopic('');
        setPostMessage('');
        setPostImageUrl('');
        await loadDetail();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunScheduleNow = async (taskId: string) => {
    setBusyKey(`run-${taskId}`);
    setNotice('');
    setError('');
    try {
      const res = await fetch(`/api/workspace/schedules/${encodeURIComponent(taskId)}/run`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok) {
        setNotice(`Đã chạy tác vụ lịch hẹn (${data.status === 'success' ? 'Thành công' : 'Đã lưu nháp'}).`);
        await loadDetail();
      } else {
        setError(data.error || 'Không thể chạy tác vụ.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-[#CBD5E1] bg-white p-10 text-center text-sm text-[#64748B]">
        Đang tải trang quản lý nền tảng...
      </div>
    );
  }

  if (!connection) {
    return (
      <div className="rounded-xl border border-[#CBD5E1] bg-white p-8 space-y-4 text-center">
        <p className="text-sm font-semibold text-[#0F172A]">{error || 'Không tìm thấy nền tảng.'}</p>
        <Link
          href="/workspace/kenh-ket-noi"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] text-white text-xs font-semibold px-4 py-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại danh sách nền tảng
        </Link>
      </div>
    );
  }

  const enabledPermCount = permissionSpecs.filter((s) => channelPermissions[s.key] !== false).length;

  return (
    <div className="space-y-5">
      {/* Breadcrumb + Top Header */}
      <div className="space-y-3">
        <Link
          href="/workspace/kenh-ket-noi"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại 1. Kết nối nền tảng
        </Link>

        <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <PlatformLogo slugOrId={connection.platformName || connection.platformId} size={44} />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#0F172A]">
                  {connection.platformName}
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                    isPaused
                      ? 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]'
                      : 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isPaused ? 'bg-[#D97706]' : 'bg-[#059669]'
                    }`}
                  />
                  {isPaused ? 'Đang tạm dừng' : 'Đang vận hành'}
                </span>
                <span className="text-[11px] font-mono text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] px-2 py-0.5 rounded">
                  {connection.id}
                </span>
              </div>
              <p className="text-xs text-[#475569]">
                Tài khoản: <strong className="text-[#0F172A]">{connection.accountLabel}</strong> ·{' '}
                {enabledPermCount}/{permissionSpecs.length} quyền đang bật ·{' '}
                {assignedAgentIds.length} nhân sự AI phụ trách
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(!isPaused)}
              className={`inline-flex items-center gap-1.5 rounded-lg border text-xs font-semibold px-3.5 py-2 cursor-pointer ${
                isPaused
                  ? 'border-[#059669] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]'
                  : 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E] hover:bg-[#FDE68A]'
              }`}
            >
              {isPaused ? (
                <>
                  <PlayCircle className="h-3.5 w-3.5" />
                  Bật chạy lại
                </>
              ) : (
                <>
                  <PauseCircle className="h-3.5 w-3.5" />
                  Tạm dừng kênh
                </>
              )}
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Đang lưu...' : 'Lưu cấu hình'}
            </button>
          </div>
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

      {/* 5-Tab Bar with Live Hub Default */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-[#E2E8F0] pb-2">
        {(
          [
            { key: 'live', label: 'Dữ liệu thực & Thao tác', icon: PlayCircle },
            { key: 'permissions', label: 'Quyền hạn & Kênh', icon: Shield },
            { key: 'data', label: 'SOP & Bảo mật', icon: Database },
            {
              key: 'agents',
              label: `Nhân sự AI (${assignedAgentIds.length})`,
              icon: Bot,
            },
            {
              key: 'activity',
              label: `Nhật ký & Lịch hẹn (${events.length})`,
              icon: Activity,
            },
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

      {/* TAB 0 (DEFAULT): LIVE DATA & MANUAL CONTROL HUB */}
      {tab === 'live' && (
        <PlatformLiveHub
          connection={connection}
          platformFamily={platformFamily}
          reconnectUrl={oauthInfo?.startUrl}
        />
      )}

      {/* TAB 1: PERMISSIONS & CHANNEL GUARDRAILS */}
      {tab === 'permissions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-bold text-[#0F172A]">
                Quyền thực thi trên {connection.platformName}
              </h3>
              <p className="text-xs text-[#475569] mt-0.5">
                Bật hoặc tắt từng hành động AI được phép làm trên kênh này. Thay đổi có hiệu lực
                ngay tại Webhook &amp; bộ máy thực thi.
              </p>
            </div>
            <div className="divide-y divide-[#E2E8F0]">
              {permissionSpecs.map((spec) => {
                const enabled = channelPermissions[spec.key] !== false;
                return (
                  <label
                    key={spec.key}
                    className="p-4 sm:px-5 flex items-start justify-between gap-4 hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs sm:text-sm font-semibold text-[#0F172A]">
                          {spec.label}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                            spec.riskLevel === 'high'
                              ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                              : spec.riskLevel === 'medium'
                                ? 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]'
                                : 'bg-[#EFF6FF] text-[#0369A1] border-[#BAE6FD]'
                          }`}
                        >
                          {spec.riskLevel === 'high'
                            ? 'Nhạy cảm'
                            : spec.riskLevel === 'medium'
                              ? 'Cần lưu ý'
                              : 'An toàn'}
                        </span>
                      </div>
                      <p className="text-xs text-[#64748B]">{spec.description}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) =>
                        setChannelPermissions((prev) => ({
                          ...prev,
                          [spec.key]: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-[#0284C7] mt-1 shrink-0"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-5">
            {/* Operating Hours & Approval Mode */}
            <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#0F172A]">Khung giờ &amp; Chế độ duyệt</h3>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#334155]">
                  Tên hiển thị nội bộ của kênh
                </label>
                <input
                  type="text"
                  value={accountLabel}
                  onChange={(e) => setAccountLabel(e.target.value)}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#334155]">
                  Khung giờ AI hoạt động (Giờ Việt Nam)
                </label>
                <select
                  value={operatingSchedule}
                  onChange={(e) => setOperatingSchedule(e.target.value as OperatingSchedule)}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                >
                  <option value="24-7">Chạy liên tục 24/7 (khuyên dùng)</option>
                  <option value="after-hours">Chỉ trực ngoài giờ hành chính (18:00 – 08:00)</option>
                  <option value="business-hours">Chỉ trực giờ hành chính (08:00 – 18:00)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#334155]">
                  Chế độ thực thi phản hồi / bài đăng
                </label>
                <select
                  value={approvalMode}
                  onChange={(e) => setApprovalMode(e.target.value as ApprovalMode)}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                >
                  <option value="auto">Tự động phản hồi &amp; thực thi ngay</option>
                  <option value="draft-approval">
                    AI chỉ soạn nháp lưu vào Nhật ký (không gửi thẳng ra ngoài)
                  </option>
                </select>
              </div>
            </div>

            {/* OAuth Health Card */}
            <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#0F172A]">Thông tin kỹ thuật &amp; OAuth</h3>
              <div className="space-y-2 text-xs text-[#475569]">
                <div className="flex justify-between gap-2">
                  <span>Giao thức:</span>
                  <span className="font-semibold text-[#0F172A]">
                    {oauthInfo?.protocolLabel || connection.authMethod || 'OAuth 2.0'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Mã tài khoản gốc:</span>
                  <span className="font-mono text-[#0F172A]">
                    {connection.providerAccountId || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Webhook nhận sự kiện:</span>
                  <span className="font-semibold text-[#047857]">
                    {connection.webhookSubscribed ? 'Đã đăng ký' : 'Chưa kích hoạt'}
                  </span>
                </div>
                {connection.scopes && connection.scopes.length > 0 && (
                  <div className="pt-1">
                    <p className="text-[11px] font-semibold text-[#64748B] mb-1.5">
                      OAuth Scopes đã cấp:
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {connection.scopes.map((sc) => (
                        <span
                          key={sc}
                          className="font-mono text-[10px] rounded bg-[#F8FAFC] border border-[#E2E8F0] px-1.5 py-0.5 text-[#334155]"
                        >
                          {sc}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center gap-2">
                {oauthInfo?.configured && oauthInfo.autoConnectType === 'oauth' && (
                  <a
                    href={oauthInfo.startUrl}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#0284C7] bg-[#EFF6FF] hover:bg-[#E0F2FE] text-[#0369A1] text-xs font-semibold px-3 py-1.5"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Cấp quyền lại (Reconnect)
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] text-xs font-semibold px-3 py-1.5 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Ngắt kết nối
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DATA SCOPE, PRIVACY & PLATFORM QUICK CONSOLE */}
      {tab === 'data' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* SOP Knowledge Scope */}
          <div className="lg:col-span-6 rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">
                Phạm vi tài liệu SOP kênh này được phép đọc
              </h3>
              <p className="text-xs text-[#475569] mt-0.5">
                Giới hạn đúng tài liệu mà AI được dùng khi trả lời khách hoặc đăng bài trên kênh này
                (tránh rò rỉ tài liệu HR/nội bộ ra ngoài).
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDataPolicy((p) => ({ ...p, docAccessMode: 'all-active' }))}
                className={`rounded-lg border p-3 text-left text-xs cursor-pointer ${
                  dataPolicy.docAccessMode === 'all-active'
                    ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1] font-semibold'
                    : 'border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                Tất cả tài liệu đang bật
                <span className="block text-[11px] font-normal text-[#64748B] mt-0.5">
                  Tự cập nhật khi thêm SOP mới
                </span>
              </button>
              <button
                type="button"
                onClick={() => setDataPolicy((p) => ({ ...p, docAccessMode: 'selected' }))}
                className={`rounded-lg border p-3 text-left text-xs cursor-pointer ${
                  dataPolicy.docAccessMode === 'selected'
                    ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1] font-semibold'
                    : 'border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                Chỉ chọn đích danh từng file
                <span className="block text-[11px] font-normal text-[#64748B] mt-0.5">
                  Kiểm soát chặt dữ liệu kênh
                </span>
              </button>
            </div>

            {dataPolicy.docAccessMode === 'selected' && (
              <div className="rounded-lg border border-[#E2E8F0] divide-y divide-[#E2E8F0] max-h-60 overflow-y-auto">
                {knowledgeDocs.length === 0 ? (
                  <div className="p-4 text-xs text-[#64748B]">
                    Kho tài liệu đang trống.{' '}
                    <Link href="/workspace/du-lieu" className="text-[#0284C7] font-semibold underline">
                      Tải SOP lên ngay →
                    </Link>
                  </div>
                ) : (
                  knowledgeDocs.map((doc) => {
                    const checked = dataPolicy.allowedDocIds.includes(doc.id);
                    return (
                      <label
                        key={doc.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0F172A] truncate">
                            {doc.title}
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            {doc.category} · {doc.active !== false ? 'Đang bật' : 'Đang tắt'}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setDataPolicy((p) => ({
                              ...p,
                              allowedDocIds: e.target.checked
                                ? [...p.allowedDocIds, doc.id]
                                : p.allowedDocIds.filter((id) => id !== doc.id),
                            }))
                          }
                          className="h-4 w-4 accent-[#0284C7] shrink-0"
                        />
                      </label>
                    );
                  })
                )}
              </div>
            )}

            {/* Privacy & Retention */}
            <div className="pt-3 border-t border-[#E2E8F0] space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Bảo mật dữ liệu &amp; Lưu trữ log
              </h4>
              <label className="flex items-center justify-between gap-3 text-xs text-[#0F172A] cursor-pointer">
                <span>Ẩn số điện thoại &amp; CCCD (PII) trong nhật ký hoạt động</span>
                <input
                  type="checkbox"
                  checked={dataPolicy.maskPiiInLogs}
                  onChange={(e) =>
                    setDataPolicy((p) => ({ ...p, maskPiiInLogs: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#0284C7]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-xs text-[#0F172A] cursor-pointer">
                <span>Tự động trích xuất khách hàng tiềm năng vào sổ CRM</span>
                <input
                  type="checkbox"
                  checked={dataPolicy.autoCaptureCrm}
                  onChange={(e) =>
                    setDataPolicy((p) => ({ ...p, autoCaptureCrm: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#0284C7]"
                />
              </label>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-[#334155]">Thời hạn lưu lịch sử kênh:</span>
                <select
                  value={dataPolicy.retentionDays}
                  onChange={(e) =>
                    setDataPolicy((p) => ({
                      ...p,
                      retentionDays: Number(e.target.value) as 30 | 90 | 365,
                    }))
                  }
                  className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs"
                >
                  <option value={30}>30 ngày</option>
                  <option value={90}>90 ngày</option>
                  <option value={365}>365 ngày</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleExportLogs}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#334155] text-xs font-semibold px-3 py-1.5 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Xuất dữ liệu JSON
                </button>
                <button
                  type="button"
                  disabled={busyKey === 'clear-logs'}
                  onClick={handleClearLogs}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] text-xs font-semibold px-3 py-1.5 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa log kênh này
                </button>
              </div>
            </div>
          </div>

          {/* Right: Platform-Specific Quick Console */}
          <div className="lg:col-span-6 rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4">
            {platformFamily === 'facebook' || platformFamily === 'instagram' ? (
              <>
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A]">
                    Đăng bài trực tiếp lên {connection.accountLabel}
                  </h3>
                  <p className="text-xs text-[#475569] mt-0.5">
                    AI chỉ đọc đúng phạm vi SOP bạn đã chọn bên trái để soạn và đăng lên{' '}
                    {platformFamily === 'instagram' ? 'Instagram (yêu cầu link ảnh công khai)' : 'Fanpage'}.
                  </p>
                </div>
                <div className="space-y-2.5">
                  <input
                    type="text"
                    value={postTopic}
                    onChange={(e) => setPostTopic(e.target.value)}
                    placeholder="Nhập chủ đề bài đăng (VD: Ưu đãi cuối tuần giảm 15%)..."
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                  />
                  {platformFamily === 'instagram' && (
                    <input
                      type="url"
                      value={postImageUrl}
                      onChange={(e) => setPostImageUrl(e.target.value)}
                      placeholder="URL ảnh công khai (https://...jpg hoặc .png) — bắt buộc với Instagram"
                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                    />
                  )}
                  <button
                    type="button"
                    disabled={busyKey === 'draft'}
                    onClick={handleQuickDraftPost}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#0284C7] bg-[#EFF6FF] hover:bg-[#E0F2FE] text-[#0369A1] text-xs font-semibold px-3.5 py-2 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {busyKey === 'draft' ? 'AI đang soạn...' : 'AI soạn bài theo SOP kênh này'}
                  </button>
                  <textarea
                    rows={7}
                    value={postMessage}
                    onChange={(e) => setPostMessage(e.target.value)}
                    placeholder={
                      platformFamily === 'instagram'
                        ? 'Nội dung caption Instagram...'
                        : 'Nội dung bài đăng Facebook Fanpage...'
                    }
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] leading-relaxed focus:outline-none focus:border-[#0284C7]"
                  />
                  <button
                    type="button"
                    disabled={
                      busyKey === 'publish' ||
                      postMessage.trim().length < 5 ||
                      (platformFamily === 'instagram' && !postImageUrl.trim())
                    }
                    onClick={handleQuickPublishPost}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {busyKey === 'publish'
                      ? 'Đang đăng...'
                      : platformFamily === 'instagram'
                        ? 'Đăng ảnh lên Instagram ngay'
                        : 'Đăng lên Fanpage ngay'}
                  </button>
                </div>
              </>
            ) : platformFamily === 'website-widget' ? (
              <>
                <h3 className="text-sm font-bold text-[#0F172A]">
                  Cấu hình khung chat Website LiveChat
                </h3>
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#334155]">
                    Câu chào tự động khi khách mở website
                  </label>
                  <textarea
                    rows={3}
                    value={widgetGreeting}
                    onChange={(e) => setWidgetGreeting(e.target.value)}
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A]"
                  />
                </div>
                {connection.widgetSnippet && (
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#334155]">
                      Mã nhúng HTML (dán trước thẻ &lt;/body&gt;)
                    </label>
                    <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3 flex items-center justify-between gap-2">
                      <code className="text-[11px] font-mono text-[#0F172A] break-all">
                        {connection.widgetSnippet}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(connection.widgetSnippet || '');
                          setCopiedWidget(true);
                          setTimeout(() => setCopiedWidget(false), 1800);
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-white border border-[#BAE6FD] px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] shrink-0 cursor-pointer"
                      >
                        {copiedWidget ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copiedWidget ? 'Đã copy' : 'Copy'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                <h3 className="text-sm font-bold text-[#0F172A]">
                  Trạng thái đồng bộ dữ liệu {connection.platformName}
                </h3>
                <p className="text-xs text-[#475569]">
                  Kết nối này đang đồng bộ dữ liệu tự động theo đúng danh sách quyền bạn đã bật ở
                  Tab 1 và danh sách Nhân sự AI phụ trách ở Tab 3.
                </p>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">ID tài nguyên đồng bộ:</span>
                    <span className="font-mono font-semibold text-[#0F172A]">
                      {connection.providerAccountId || connection.id}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Cập nhật gần nhất:</span>
                    <span className="text-[#0F172A]">
                      {new Date(connection.updatedAt).toLocaleString('vi-VN')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Tác vụ hẹn giờ đang gắn kênh:</span>
                    <span className="font-semibold text-[#0284C7]">{schedules.length} tác vụ</span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ASSIGNED AGENTS */}
      {tab === 'agents' && (
        <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">
                Nhân sự AI được phép hoạt động trên {connection.accountLabel}
              </h3>
              <p className="text-xs text-[#475569] mt-0.5">
                Tích chọn để giao/gỡ kênh ngay lập tức, sau đó bấm <strong>Lưu cấu hình</strong>{' '}
                (hoặc mở trang riêng của nhân sự để đặt luật cấm &amp; lịch hẹn giờ).
              </p>
            </div>
          </div>

          <div className="divide-y divide-[#E2E8F0]">
            {agents.map((ag) => {
              const assigned = assignedAgentIds.includes(ag.id);
              const isUserEnabled = user.activeAgentIds.includes(ag.id);
              return (
                <div
                  key={ag.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC]"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <PixelAgentAvatar
                      agentId={ag.id}
                      active={assigned && isUserEnabled}
                      shirtColor={ag.pixelShirt}
                      hairColor={ag.pixelHair}
                      size={40}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#0369A1] bg-[#EFF6FF] border border-[#BAE6FD] px-1.5 py-0.5 rounded">
                          {ag.id}
                        </span>
                        <span className="text-sm font-semibold text-[#0F172A]">{ag.title}</span>
                        {!isUserEnabled && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#CBD5E1] text-[#64748B]">
                            Chưa bật ở Bước 2
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#64748B] mt-0.5">{ag.summary}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setAssignedAgentIds((prev) =>
                          prev.includes(ag.id) ? prev.filter((x) => x !== ag.id) : [...prev, ag.id]
                        )
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                        assigned
                          ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                          : 'bg-white text-[#475569] border-[#CBD5E1] hover:border-[#0284C7]'
                      }`}
                    >
                      {assigned ? 'Đang phụ trách' : '+ Giao kênh này'}
                    </button>
                    <Link
                      href={`/workspace/nhan-su/${encodeURIComponent(ag.id)}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white hover:border-[#0284C7] text-[#0284C7] text-xs font-semibold px-3 py-1.5"
                    >
                      Quyền &amp; Lịch
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: ACTIVITY LOGS & CHANNEL SCHEDULES */}
      {tab === 'activity' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Channel Scheduled Tasks */}
          <div className="lg:col-span-5 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">
                  Tác vụ hẹn giờ trên kênh này ({schedules.length})
                </h3>
                <p className="text-xs text-[#64748B]">
                  Tạo thêm tác vụ hẹn giờ trong trang quản lý của từng Nhân sự AI.
                </p>
              </div>
            </div>
            <div className="divide-y divide-[#E2E8F0]">
              {schedules.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <p className="text-xs text-[#64748B]">
                    Chưa có tác vụ hẹn giờ nào gắn vào nền tảng này.
                  </p>
                  {assignedAgentIds[0] && (
                    <Link
                      href={`/workspace/nhan-su/${encodeURIComponent(assignedAgentIds[0])}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7] hover:underline"
                    >
                      Đặt lịch cho {assignedAgentIds[0]} →
                    </Link>
                  )}
                </div>
              ) : (
                schedules.map((sch) => (
                  <div key={sch.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#0F172A]">{sch.title}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {sch.agentId} · {SCHEDULED_TASK_TYPE_LABELS[sch.taskType]}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyKey === `run-${sch.id}`}
                        onClick={() => handleRunScheduleNow(sch.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#0284C7] bg-[#EFF6FF] hover:bg-[#E0F2FE] text-[#0369A1] text-[11px] font-semibold px-2.5 py-1 cursor-pointer shrink-0"
                      >
                        <Play className="h-3 w-3" />
                        Chạy ngay
                      </button>
                    </div>
                    <p className="inline-flex items-center gap-1 text-[11px] text-[#475569]">
                      <Clock className="h-3 w-3 text-[#0284C7]" />
                      {sch.nextRunAt
                        ? `Lần chạy tới: ${new Date(sch.nextRunAt).toLocaleString('vi-VN')}`
                        : sch.enabled
                          ? 'Đang chờ lịch'
                          : 'Đang tắt'}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Channel Real-time Activity Logs */}
          <div className="lg:col-span-7 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F172A]">
                Nhật ký vận hành kênh ({events.length})
              </h3>
              <button
                type="button"
                onClick={() => loadDetail()}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#334155] px-2.5 py-1.5 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Làm mới
              </button>
            </div>
            <div className="divide-y divide-[#E2E8F0] max-h-[540px] overflow-y-auto">
              {events.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B]">
                  Chưa có hoạt động nào được ghi nhận trên nền tảng này.
                </div>
              ) : (
                events.map((ev) => (
                  <div key={ev.id} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-[#EFF6FF] border border-[#BAE6FD] px-2 py-0.5 text-[10px] font-bold text-[#0369A1]">
                          {ev.kind === 'auto_post'
                            ? 'Đăng bài'
                            : ev.kind === 'comment_reply'
                              ? 'Bình luận'
                              : ev.kind === 'scheduled_task'
                                ? 'Lịch hẹn'
                                : 'Messenger'}
                        </span>
                        {ev.agentId && (
                          <span className="font-mono text-[10px] font-bold text-[#334155]">
                            {ev.agentId}
                          </span>
                        )}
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
                    {ev.errorMessage && (
                      <p className="text-[11px] text-[#B91C1C]">{ev.errorMessage}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
