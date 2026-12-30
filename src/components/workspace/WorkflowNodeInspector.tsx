'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  X,
  Bot,
  FileText,
  Wrench,
  Plug,
  Check,
  Minus,
  ShieldAlert,
  ShieldCheck,
  Plus,
  Save,
  ExternalLink,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import type { DynamicAgentRole, PlatformConnection, WorkflowNode } from '@/lib/cmsStore';
import type { KnowledgeDoc } from '@/lib/saasStore';
import {
  CHANNEL_ACCESS_LABELS,
  detectPlatformFamily,
  getNodeOverrideLabels,
  type AgentAutonomyMode,
  type AgentPolicyDoc,
  type WorkflowAgentNodeConfig,
} from '@/lib/governance';
import {
  AGENT_TOOL_REGISTRY,
  TOOL_GROUP_LABELS,
  getDefaultToolKeysForAgent,
  type ToolPlatformGroup,
} from '@/lib/agentTools';

const AUTONOMY_LABELS: Record<AgentAutonomyMode, string> = {
  autonomous: 'Tự động thực thi 24/7 trong phạm vi cho phép',
  'confirm-risky': 'Tự chạy việc thường · Chờ chủ duyệt thao tác rủi ro cao',
  'draft-only': 'Chỉ soạn nháp chờ duyệt — không tự gửi ra ngoài',
};

type InspectorTab = 'custom' | 'docs' | 'tools' | 'channels' | 'autonomy';

function ModeToggle({
  mode,
  agentId,
  onSelectInherit,
  onSelectCustom,
}: {
  mode: 'inherit' | 'custom';
  agentId: string;
  onSelectInherit: () => void;
  onSelectCustom: () => void;
}) {
  return (
    <div className="grid grid-cols-2 rounded-lg border border-[#CBD5E1] bg-[#F1F5F9] p-0.5 text-[10px] font-bold">
      <button
        type="button"
        onClick={onSelectInherit}
        className={`rounded-md py-1.5 px-2 cursor-pointer transition-colors ${
          mode === 'inherit'
            ? 'bg-white text-[#047857] border border-[#A7F3D0]'
            : 'text-[#64748B] hover:text-[#0F172A]'
        }`}
      >
        Theo hồ sơ gốc ({agentId})
      </button>
      <button
        type="button"
        onClick={onSelectCustom}
        className={`rounded-md py-1.5 px-2 cursor-pointer transition-colors ${
          mode === 'custom'
            ? 'bg-white text-[#B45309] border border-[#FDE68A]'
            : 'text-[#64748B] hover:text-[#0F172A]'
        }`}
      >
        Ghi đè riêng Quy trình
      </button>
    </div>
  );
}

export function WorkflowNodeInspector({
  node,
  agent,
  connections,
  wiredConnectionIds = [],
  knowledgeDocs,
  onChangeConfig,
  onQuickCreateCustomDoc,
  onSaveNow,
  saving,
  isDirty,
  onClose,
}: {
  node: WorkflowNode;
  agent?: DynamicAgentRole;
  connections: PlatformConnection[];
  wiredConnectionIds?: string[];
  knowledgeDocs: KnowledgeDoc[];
  onChangeConfig: (nextCfg: WorkflowAgentNodeConfig | undefined) => void;
  onQuickCreateCustomDoc: (title: string, content: string, agentId: string) => Promise<string | null>;
  onSaveNow?: () => void;
  saving?: boolean;
  isDirty?: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<InspectorTab>('custom');
  const [showOtherTools, setShowOtherTools] = useState(false);
  const [creatingMd, setCreatingMd] = useState(false);
  const [newMdTitle, setNewMdTitle] = useState('');
  const [newMdContent, setNewMdContent] = useState('');
  const [savingMd, setSavingMd] = useState(false);

  // Live fetched global AgentPolicyDoc so this Node ALWAYS shows real inherited settings!
  const [globalPolicy, setGlobalPolicy] = useState<AgentPolicyDoc | null>(null);
  const [loadingPolicy, setLoadingPolicy] = useState(true);

  const loadPolicy = async (targetAgentId: string) => {
    setLoadingPolicy(true);
    try {
      const res = await fetch(`/api/workspace/agents/${encodeURIComponent(targetAgentId)}/policy`);
      if (res.ok) {
        const data = await res.json();
        setGlobalPolicy(data.policy || null);
      }
    } finally {
      setLoadingPolicy(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/workspace/agents/${encodeURIComponent(node.refId)}/policy`);
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          if (active) setGlobalPolicy(data.policy || null);
        }
      } finally {
        if (active) setLoadingPolicy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [node.refId]);

  const cfg: WorkflowAgentNodeConfig = node.nodeConfig || {};
  const overrideLabels = getNodeOverrideLabels(cfg);
  const wiredSet = new Set(wiredConnectionIds);

  // Global defaults pulled straight from /workspace/nhan-su/[agentId]
  const globalUseDefault = globalPolicy?.useDefaultProfile !== false;
  const globalCustomDocIds = globalPolicy?.customProfileDocIds || [];
  const globalAllowedDocIds = globalPolicy?.allowedDocIds || [];
  const globalDeniedDocIds = globalPolicy?.deniedDocIds || [];
  const globalEnabledTools =
    globalPolicy?.enabledToolKeys && globalPolicy.enabledToolKeys.length > 0
      ? globalPolicy.enabledToolKeys
      : getDefaultToolKeysForAgent(node.refId);
  const globalToolModes = globalPolicy?.toolExecutionModes || {};
  const globalAutonomy: AgentAutonomyMode = globalPolicy?.autonomyMode || 'autonomous';
  const globalChannelAccess = globalPolicy?.channelAccess || {};

  // Explicit per-section modes (backwards-compatible with old saved configs)
  const profileMode: 'inherit' | 'custom' =
    cfg.profileMode === 'custom' ||
    typeof cfg.useDefaultProfile === 'boolean' ||
    (Array.isArray(cfg.customProfileDocIds) && cfg.customProfileDocIds.length > 0)
      ? cfg.profileMode === 'inherit'
        ? 'inherit'
        : 'custom'
      : 'inherit';

  const docMode: 'inherit' | 'custom' =
    cfg.docAccessMode === 'custom' ||
    (Array.isArray(cfg.deniedDocIds) && cfg.deniedDocIds.length > 0)
      ? 'custom'
      : 'inherit';

  const toolsMode: 'inherit' | 'custom' =
    cfg.toolsMode === 'custom' ||
    (Array.isArray(cfg.enabledToolKeys) && cfg.enabledToolKeys.length > 0) ||
    (cfg.toolExecutionModes && Object.keys(cfg.toolExecutionModes).length > 0)
      ? cfg.toolsMode === 'inherit'
        ? 'inherit'
        : 'custom'
      : 'inherit';

  const channelsMode: 'inherit' | 'custom' =
    cfg.channelsMode === 'custom' ||
    (Array.isArray(cfg.allowedConnectionIds) && cfg.allowedConnectionIds.length > 0) ||
    (Array.isArray(cfg.deniedConnectionIds) && cfg.deniedConnectionIds.length > 0)
      ? cfg.channelsMode === 'inherit'
        ? 'inherit'
        : 'custom'
      : 'inherit';

  const autonomyModeSetting: 'inherit' | AgentAutonomyMode = cfg.autonomyMode || 'inherit';

  // Effective values shown accurately in UI
  const effUseDefaultProfile =
    profileMode === 'custom'
      ? (cfg.useDefaultProfile ?? globalUseDefault)
      : globalUseDefault;
  const effCustomProfileDocIds =
    profileMode === 'custom'
      ? (cfg.customProfileDocIds ?? globalCustomDocIds)
      : globalCustomDocIds;
  const effAllowedDocIds =
    docMode === 'custom' ? (cfg.allowedDocIds ?? globalAllowedDocIds) : globalAllowedDocIds;
  const effDeniedDocIds =
    docMode === 'custom' ? (cfg.deniedDocIds ?? globalDeniedDocIds) : globalDeniedDocIds;
  const effEnabledToolKeys =
    toolsMode === 'custom' ? (cfg.enabledToolKeys ?? globalEnabledTools) : globalEnabledTools;
  const effToolModes =
    toolsMode === 'custom' ? (cfg.toolExecutionModes ?? globalToolModes) : globalToolModes;
  const effAllowedConnIds = cfg.allowedConnectionIds || [];
  const effDeniedConnIds = cfg.deniedConnectionIds || [];

  const sopDocs = knowledgeDocs.filter((d) => d.kind !== 'agent-custom' && d.active !== false);
  const customDocs = knowledgeDocs.filter((d) => d.kind === 'agent-custom' && d.active !== false);

  const connectedFamilies = new Set<string>(['core']);
  for (const c of connections) {
    if (c.status === 'connected') {
      connectedFamilies.add(detectPlatformFamily(c.platformName || c.platformId));
    }
  }

  const update = (patch: Partial<WorkflowAgentNodeConfig>) => {
    onChangeConfig({ ...cfg, ...patch });
  };

  const resetAllOverrides = () => {
    onChangeConfig(undefined);
  };

  const enableProfileOverride = () => {
    update({
      profileMode: 'custom',
      useDefaultProfile: globalUseDefault,
      customProfileDocIds: [...globalCustomDocIds],
    });
  };
  const resetProfileOverride = () => {
    const next = { ...cfg };
    delete next.profileMode;
    delete next.useDefaultProfile;
    delete next.customProfileDocIds;
    onChangeConfig(Object.keys(next).length > 0 ? next : undefined);
  };

  const enableDocOverride = () => {
    update({
      docAccessMode: 'custom',
      allowedDocIds: [...globalAllowedDocIds],
      deniedDocIds: [...globalDeniedDocIds],
    });
  };
  const resetDocOverride = () => {
    const next = { ...cfg };
    delete next.docAccessMode;
    delete next.allowedDocIds;
    delete next.deniedDocIds;
    onChangeConfig(Object.keys(next).length > 0 ? next : undefined);
  };

  const enableToolsOverride = () => {
    update({
      toolsMode: 'custom',
      enabledToolKeys: [...globalEnabledTools],
      toolExecutionModes: { ...globalToolModes },
    });
  };
  const resetToolsOverride = () => {
    const next = { ...cfg };
    delete next.toolsMode;
    delete next.enabledToolKeys;
    delete next.toolExecutionModes;
    onChangeConfig(Object.keys(next).length > 0 ? next : undefined);
  };

  const enableChannelsOverride = () => {
    const initAllowed = Object.entries(globalChannelAccess)
      .filter(([, v]) => v !== 'none')
      .map(([k]) => k);
    const initDenied = Object.entries(globalChannelAccess)
      .filter(([k, v]) => v === 'none' && !wiredSet.has(k))
      .map(([k]) => k);
    update({
      channelsMode: 'custom',
      allowedConnectionIds: Array.from(new Set([...initAllowed, ...wiredConnectionIds])),
      deniedConnectionIds: initDenied,
    });
  };
  const resetChannelsOverride = () => {
    const next = { ...cfg };
    delete next.channelsMode;
    delete next.allowedConnectionIds;
    delete next.deniedConnectionIds;
    onChangeConfig(Object.keys(next).length > 0 ? next : undefined);
  };

  const toggleCustomDoc = (docId: string) => {
    const next = effCustomProfileDocIds.includes(docId)
      ? effCustomProfileDocIds.filter((id) => id !== docId)
      : [...effCustomProfileDocIds, docId];
    update({
      profileMode: 'custom',
      useDefaultProfile: effUseDefaultProfile,
      customProfileDocIds: next,
    });
  };

  const cycleDocPermission = (docId: string) => {
    const isAllow = effAllowedDocIds.includes(docId);
    const isDeny = effDeniedDocIds.includes(docId);
    const nextAllow = new Set(effAllowedDocIds);
    const nextDeny = new Set(effDeniedDocIds);
    nextAllow.delete(docId);
    nextDeny.delete(docId);

    if (!isAllow && !isDeny) nextAllow.add(docId);
    else if (isAllow) nextDeny.add(docId);

    update({
      docAccessMode: 'custom',
      allowedDocIds: Array.from(nextAllow),
      deniedDocIds: Array.from(nextDeny),
    });
  };

  const toggleTool = (key: string) => {
    const next = effEnabledToolKeys.includes(key)
      ? effEnabledToolKeys.filter((k) => k !== key)
      : [...effEnabledToolKeys, key];
    update({
      toolsMode: 'custom',
      enabledToolKeys: next,
      toolExecutionModes: { ...effToolModes },
    });
  };

  const toggleToolMode = (key: string) => {
    const cur = effToolModes[key] || 'auto';
    update({
      toolsMode: 'custom',
      enabledToolKeys: [...effEnabledToolKeys],
      toolExecutionModes: {
        ...effToolModes,
        [key]: cur === 'auto' ? 'telegram-approval' : 'auto',
      },
    });
  };

  const cycleConnPermission = (connId: string) => {
    const isAllow = effAllowedConnIds.includes(connId);
    const isDeny = effDeniedConnIds.includes(connId);
    const nextAllow = new Set(effAllowedConnIds);
    const nextDeny = new Set(effDeniedConnIds);
    nextAllow.delete(connId);
    nextDeny.delete(connId);

    if (!isAllow && !isDeny) nextAllow.add(connId);
    else if (isAllow) nextDeny.add(connId);

    update({
      channelsMode: 'custom',
      allowedConnectionIds: Array.from(nextAllow),
      deniedConnectionIds: Array.from(nextDeny),
    });
  };

  const handleSaveQuickMd = async () => {
    if (newMdTitle.trim().length < 2 || newMdContent.trim().length < 10) return;
    setSavingMd(true);
    try {
      const createdId = await onQuickCreateCustomDoc(
        newMdTitle.trim(),
        newMdContent.trim(),
        node.refId
      );
      if (createdId) {
        // Append to effective list so global .md files are NEVER wiped!
        const baseIds = effCustomProfileDocIds;
        update({
          profileMode: 'custom',
          useDefaultProfile: effUseDefaultProfile,
          customProfileDocIds: Array.from(new Set([...baseIds, createdId])),
        });
        setNewMdTitle('');
        setNewMdContent('');
        setCreatingMd(false);
      }
    } finally {
      setSavingMd(false);
    }
  };

  const allGroups = Object.keys(TOOL_GROUP_LABELS) as ToolPlatformGroup[];
  const activeGroups = allGroups.filter((g) => connectedFamilies.has(g));
  const inactiveGroups = allGroups.filter((g) => !connectedFamilies.has(g));

  const renderToolGroup = (group: ToolPlatformGroup, readOnly: boolean) => {
    const items = AGENT_TOOL_REGISTRY.filter((t) => t.group === group);
    if (items.length === 0) return null;
    return (
      <div key={group} className="space-y-1.5">
        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#0369A1]">
          {TOOL_GROUP_LABELS[group]} ({items.length})
        </p>
        <div className="space-y-1.5">
          {items.map((tool) => {
            const on = effEnabledToolKeys.includes(tool.key);
            const execMode = effToolModes[tool.key] || 'auto';
            return (
              <div
                key={tool.key}
                className={`rounded-lg border p-2.5 text-xs ${
                  on ? 'border-[#BAE6FD] bg-[#EFF6FF]' : 'border-[#E2E8F0] bg-white'
                } ${readOnly ? 'opacity-80' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <label
                    className={`flex items-start gap-2 flex-1 min-w-0 ${
                      readOnly ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={readOnly}
                      onChange={() => !readOnly && toggleTool(tool.key)}
                      className="mt-0.5 accent-[#0284C7]"
                    />
                    <span className="min-w-0">
                      <span className="font-semibold text-[#0F172A] block leading-tight">
                        {tool.label}
                      </span>
                      <span className="text-[10px] text-[#64748B] block mt-0.5 leading-snug">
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
                  <div className="mt-2 pt-1.5 border-t border-[#BAE6FD] flex items-center justify-between text-[10px]">
                    <span className="text-[#475569]">Chế độ thực thi:</span>
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => !readOnly && toggleToolMode(tool.key)}
                      className={`rounded px-2 py-0.5 font-semibold border ${
                        readOnly ? 'cursor-default' : 'cursor-pointer'
                      } ${
                        execMode === 'telegram-approval'
                          ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                          : 'bg-white border-[#BAE6FD] text-[#0369A1]'
                      }`}
                    >
                      {execMode === 'telegram-approval' ? 'Hỏi duyệt Telegram trước' : 'Tự chạy 100%'}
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
    <aside
      data-canvas-ui
      className="w-[350px] sm:w-[395px] shrink-0 border-l border-[#CBD5E1] bg-white flex flex-col min-h-0 z-40 absolute right-0 inset-y-0"
    >
      {/* Header + Sync Status + Link to Global Profile */}
      <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#EFF6FF] space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="font-mono text-[10px] font-bold text-[#0284C7] uppercase">
              Node Nhân sự · {node.refId}
            </span>
            <h3 className="text-xs font-bold text-[#0F172A] truncate">
              {agent?.title || node.refId}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#BAE6FD] bg-white p-1 text-[#475569] hover:text-[#0F172A] cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
              overrideLabels.length > 0
                ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                : 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
            }`}
          >
            {overrideLabels.length > 0
              ? `Ghi đè riêng: ${overrideLabels.join(', ')}`
              : 'Đang đồng bộ Hồ sơ gốc'}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadPolicy(node.refId)}
              className="inline-flex items-center gap-0.5 text-[#0369A1] hover:underline font-semibold cursor-pointer"
              title="Tải lại Hồ sơ gốc mới nhất"
            >
              <RefreshCw className={`h-3 w-3 ${loadingPolicy ? 'animate-spin' : ''}`} />
            </button>
            <Link
              href={`/workspace/nhan-su/${encodeURIComponent(node.refId)}`}
              target="_blank"
              className="inline-flex items-center gap-0.5 font-bold text-[#0284C7] hover:underline"
            >
              Hồ sơ gốc <ExternalLink className="h-2.5 w-2.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* 5 Sub-tabs */}
      <div className="grid grid-cols-5 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-semibold">
        {[
          { id: 'custom' as const, label: 'Hồ sơ', icon: Bot, badge: profileMode === 'custom' },
          { id: 'docs' as const, label: 'SOP', icon: FileText, badge: docMode === 'custom' },
          {
            id: 'tools' as const,
            label: `Tools`,
            icon: Wrench,
            badge: toolsMode === 'custom',
          },
          {
            id: 'channels' as const,
            label: 'Kênh',
            icon: Plug,
            badge: channelsMode === 'custom',
          },
          {
            id: 'autonomy' as const,
            label: 'Tự chủ',
            icon: ShieldCheck,
            badge: autonomyModeSetting !== 'inherit',
          },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-2 px-1 flex flex-col items-center gap-0.5 border-b-2 cursor-pointer relative ${
                active
                  ? 'border-[#0284C7] bg-white text-[#0284C7]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {t.badge && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#D97706] absolute top-1.5 right-2" />
              )}
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {loadingPolicy && !globalPolicy ? (
          <div className="p-6 text-center text-xs text-[#64748B]">
            Đang đồng bộ Hồ sơ gốc của {node.refId}...
          </div>
        ) : (
          <>
            {/* TAB 1: CUSTOM .MD + DEFAULT PROFILE */}
            {tab === 'custom' && (
              <div className="space-y-3">
                <ModeToggle
                  mode={profileMode}
                  agentId={node.refId}
                  onSelectInherit={resetProfileOverride}
                  onSelectCustom={enableProfileOverride}
                />

                {profileMode === 'inherit' ? (
                  <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-[11px] space-y-1.5 text-[#065F46]">
                    <p className="font-bold">
                      Đang kế thừa Hồ sơ gốc từ /workspace/nhan-su/{node.refId}:
                    </p>
                    <p>
                      • Bộ Mặc định DeepSI:{' '}
                      <strong>{globalUseDefault ? 'Đang BẬT' : 'Đang TẮT'}</strong>
                    </p>
                    <p>
                      • File Custom <code>.md</code> đang dùng ({globalCustomDocIds.length}):{' '}
                      <strong>
                        {globalCustomDocIds.length === 0
                          ? 'Không có'
                          : globalCustomDocIds
                              .map((id) => customDocs.find((d) => d.id === id)?.title || id)
                              .join(', ')}
                      </strong>
                    </p>
                    {globalPolicy?.customPersonaNote && (
                      <p>• Giọng điệu gốc: &ldquo;{globalPolicy.customPersonaNote}&rdquo;</p>
                    )}
                    <p className="text-[10px] pt-1 text-[#047857]">
                      Muốn đổi riêng cho Quy trình này, bấm tab <strong>Ghi đè riêng Quy trình</strong> ở trên.
                    </p>
                  </div>
                ) : (
                  <>
                    <label className="flex items-start gap-2 rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={effUseDefaultProfile}
                        onChange={(e) =>
                          update({
                            profileMode: 'custom',
                            useDefaultProfile: e.target.checked,
                            customProfileDocIds: effCustomProfileDocIds,
                          })
                        }
                        className="mt-0.5 accent-[#0284C7]"
                      />
                      <span>
                        <strong className="text-[#0F172A] block">
                          Dùng Bộ Mặc định DeepSI ({node.refId})
                        </strong>
                        <span className="text-[11px] text-[#475569]">
                          Tắt để chạy 100% theo các file Custom <code>.md</code> bên dưới.
                        </span>
                      </span>
                    </label>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#0F172A]">
                          Hồ sơ Custom (.md) ({effCustomProfileDocIds.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setCreatingMd((v) => !v)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          Tạo nhanh .md
                        </button>
                      </div>

                      {creatingMd && (
                        <div className="rounded-lg border border-[#0284C7] bg-[#F8FAFC] p-2.5 space-y-2">
                          <input
                            type="text"
                            value={newMdTitle}
                            onChange={(e) => setNewMdTitle(e.target.value)}
                            placeholder="Tên file Custom (VD: Kịch bản chốt đơn Spa)"
                            className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                          />
                          <textarea
                            rows={4}
                            value={newMdContent}
                            onChange={(e) => setNewMdContent(e.target.value)}
                            placeholder="# Quy tắc riêng&#10;- Luôn xưng em, chào tên khách..."
                            className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[11px] font-mono"
                          />
                          <button
                            type="button"
                            disabled={savingMd}
                            onClick={handleSaveQuickMd}
                            className="w-full rounded bg-[#0284C7] text-white text-xs font-semibold py-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {savingMd ? 'Đang lưu...' : 'Lưu vào Kho & Gắn thêm vào Node'}
                          </button>
                        </div>
                      )}

                      {customDocs.length === 0 ? (
                        <p className="text-[11px] text-[#64748B] rounded-lg border border-dashed border-[#CBD5E1] p-3">
                          Chưa có file Custom <code>.md</code> nào.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {customDocs.map((doc) => {
                            const checked = effCustomProfileDocIds.includes(doc.id);
                            return (
                              <label
                                key={doc.id}
                                className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs cursor-pointer ${
                                  checked ? 'border-[#0284C7] bg-[#EFF6FF]' : 'border-[#E2E8F0] bg-white'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleCustomDoc(doc.id)}
                                  className="mt-0.5 accent-[#0284C7]"
                                />
                                <span className="min-w-0">
                                  <span className="font-semibold text-[#0F172A] block truncate">
                                    {doc.title}
                                  </span>
                                  <span className="text-[10px] text-[#64748B] line-clamp-2">
                                    {doc.content.slice(0, 110)}
                                  </span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                    Ghi chú bổ sung nhanh riêng cho Quy trình này
                  </label>
                  <textarea
                    rows={3}
                    value={cfg.extraInstruction || ''}
                    onChange={(e) => update({ extraInstruction: e.target.value })}
                    placeholder="VD: Chỉ trong Quy trình này, luôn mời khách để lại SĐT nhận mã giảm 5%..."
                    className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            )}

            {/* TAB 2: DOCUMENT ALLOW / DENY PER NODE */}
            {tab === 'docs' && (
              <div className="space-y-2.5">
                <ModeToggle
                  mode={docMode}
                  agentId={node.refId}
                  onSelectInherit={resetDocOverride}
                  onSelectCustom={enableDocOverride}
                />

                {docMode === 'inherit' ? (
                  <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-[11px] text-[#065F46] space-y-1">
                    <p className="font-bold">Đang kế thừa quyền SOP từ Hồ sơ gốc {node.refId}:</p>
                    <p>
                      • Chế độ:{' '}
                      <strong>
                        {globalPolicy?.docAccessMode === 'selected'
                          ? `Chỉ cho xem ${globalAllowedDocIds.length} tài liệu`
                          : 'Tất cả tài liệu đang bật'}
                      </strong>
                    </p>
                    <p>
                      • Đang cấm cứng:{' '}
                      <strong>
                        {globalDeniedDocIds.length === 0
                          ? 'Không có'
                          : globalDeniedDocIds
                              .map((id) => sopDocs.find((d) => d.id === id)?.title || id)
                              .join(', ')}
                      </strong>
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-2.5 text-[11px] text-[#0369A1]">
                    Bấm vào từng tài liệu để xoay vòng:{' '}
                    <strong>Mặc định → ✓ Chỉ cho xem → ✕ Cấm xem</strong>.
                  </div>
                )}

                {sopDocs.length === 0 ? (
                  <p className="text-xs text-[#64748B] p-4 text-center">Chưa có tài liệu SOP nào.</p>
                ) : (
                  <div className="space-y-1.5">
                    {sopDocs.map((doc) => {
                      const isAllow = effAllowedDocIds.includes(doc.id);
                      const isDeny = effDeniedDocIds.includes(doc.id);
                      const readOnly = docMode === 'inherit';
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          disabled={readOnly}
                          onClick={() => !readOnly && cycleDocPermission(doc.id)}
                          className={`w-full text-left rounded-lg border p-2.5 flex items-center justify-between gap-2 ${
                            readOnly ? 'cursor-default opacity-85' : 'cursor-pointer'
                          } ${
                            isAllow
                              ? 'border-[#0284C7] bg-[#EFF6FF]'
                              : isDeny
                                ? 'border-[#DC2626] bg-[#FEF2F2]'
                                : 'border-[#E2E8F0] bg-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#0F172A] truncate">{doc.title}</p>
                            <p className="text-[10px] font-mono text-[#64748B]">{doc.category}</p>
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
              </div>
            )}

            {/* TAB 3: 36 TOOLS */}
            {tab === 'tools' && (
              <div className="space-y-3.5">
                <ModeToggle
                  mode={toolsMode}
                  agentId={node.refId}
                  onSelectInherit={resetToolsOverride}
                  onSelectCustom={enableToolsOverride}
                />

                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#475569]">
                    Đang bật{' '}
                    <strong className="text-[#0284C7]">{effEnabledToolKeys.length}</strong> /{' '}
                    {AGENT_TOOL_REGISTRY.length} công cụ
                    {toolsMode === 'inherit' ? ' (từ Hồ sơ gốc)' : ' (riêng Quy trình này)'}
                  </span>
                  {toolsMode === 'custom' && (
                    <button
                      type="button"
                      onClick={() => update({ toolsMode: 'custom', enabledToolKeys: [] })}
                      className="text-[11px] font-semibold text-[#DC2626] hover:underline cursor-pointer"
                    >
                      Tắt hết
                    </button>
                  )}
                </div>

                {activeGroups.map((g) => renderToolGroup(g, toolsMode === 'inherit'))}

                {inactiveGroups.length > 0 && (
                  <div className="pt-2 border-t border-[#E2E8F0] space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setShowOtherTools((v) => !v)}
                      className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] py-1.5 text-[11px] font-semibold text-[#475569] cursor-pointer"
                    >
                      {showOtherTools
                        ? 'Thu gọn công cụ các nền tảng chưa kết nối'
                        : `Mở thêm công cụ nền tảng khác (${inactiveGroups.length} nhóm)`}
                    </button>
                    {showOtherTools &&
                      inactiveGroups.map((g) => renderToolGroup(g, toolsMode === 'inherit'))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: PER-CHANNEL ACCESS */}
            {tab === 'channels' && (
              <div className="space-y-2.5">
                <ModeToggle
                  mode={channelsMode}
                  agentId={node.refId}
                  onSelectInherit={resetChannelsOverride}
                  onSelectCustom={enableChannelsOverride}
                />

                <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-2.5 text-[11px] text-[#0369A1]">
                  Kênh <strong>đang nối dây trực tiếp</strong> vào Node này trên sơ đồ luôn được
                  cấp quyền trong phạm vi Quy trình (trừ khi bạn chủ động đặt <strong>✕ Cấm</strong>).
                </div>

                {connections.length === 0 ? (
                  <p className="text-xs text-[#64748B] text-center p-4">
                    Chưa có tài sản nào kết nối.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {connections.map((c) => {
                      const isWired = wiredSet.has(c.id);
                      const globalLvl = globalChannelAccess[c.id] || 'none';
                      const isAllow =
                        channelsMode === 'custom'
                          ? effAllowedConnIds.includes(c.id)
                          : isWired || globalLvl !== 'none';
                      const isDeny =
                        channelsMode === 'custom'
                          ? effDeniedConnIds.includes(c.id)
                          : !isWired && globalLvl === 'none';

                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={channelsMode === 'inherit'}
                          onClick={() => channelsMode === 'custom' && cycleConnPermission(c.id)}
                          className={`w-full text-left rounded-lg border p-2.5 flex items-center justify-between gap-2 ${
                            channelsMode === 'inherit' ? 'cursor-default' : 'cursor-pointer'
                          } ${
                            isDeny
                              ? 'border-[#DC2626] bg-[#FEF2F2]'
                              : isAllow
                                ? 'border-[#0284C7] bg-[#EFF6FF]'
                                : 'border-[#E2E8F0] bg-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#0F172A] truncate">
                              {c.accountLabel}
                            </p>
                            <p className="text-[10px] text-[#64748B] truncate">
                              {c.platformName}
                              {isWired ? ' · Đang nối dây trên sơ đồ' : ''}
                              {channelsMode === 'inherit' && !isWired
                                ? ` · Gốc: ${CHANNEL_ACCESS_LABELS[globalLvl]}`
                                : ''}
                            </p>
                          </div>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                              isDeny
                                ? 'bg-[#DC2626] text-white'
                                : isAllow
                                  ? 'bg-[#0284C7] text-white'
                                  : 'bg-[#F1F5F9] text-[#64748B]'
                            }`}
                          >
                            {isDeny ? '✕ Cấm' : isAllow ? '✓ Cho phép' : 'Mặc định'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: AUTONOMY OVERRIDE */}
            {tab === 'autonomy' && (
              <div className="space-y-3">
                <ModeToggle
                  mode={autonomyModeSetting === 'inherit' ? 'inherit' : 'custom'}
                  agentId={node.refId}
                  onSelectInherit={() => {
                    const next = { ...cfg };
                    delete next.autonomyMode;
                    onChangeConfig(Object.keys(next).length > 0 ? next : undefined);
                  }}
                  onSelectCustom={() => update({ autonomyMode: globalAutonomy })}
                />

                {autonomyModeSetting === 'inherit' ? (
                  <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-xs text-[#065F46] space-y-1">
                    <p className="font-bold">Đang kế thừa mức độ tự chủ từ Hồ sơ gốc:</p>
                    <p>{AUTONOMY_LABELS[globalAutonomy]}</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(Object.keys(AUTONOMY_LABELS) as AgentAutonomyMode[]).map((m) => (
                      <label
                        key={m}
                        className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs cursor-pointer ${
                          autonomyModeSetting === m
                            ? 'border-[#0284C7] bg-[#EFF6FF]'
                            : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`autonomy-${node.id}`}
                          checked={autonomyModeSetting === m}
                          onChange={() => update({ autonomyMode: m })}
                          className="mt-0.5 accent-[#0284C7]"
                        />
                        <span className="font-medium text-[#0F172A]">{AUTONOMY_LABELS[m]}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Sticky Footer */}
      <div className="px-3.5 py-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          {overrideLabels.length > 0 && (
            <button
              type="button"
              onClick={resetAllOverrides}
              className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] hover:bg-[#FEF3C7] px-2.5 py-1.5 text-[11px] font-semibold text-[#B45309] cursor-pointer"
              title="Gỡ mọi ghi đè để Node kế thừa 100% Hồ sơ gốc"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#475569] cursor-pointer"
          >
            Đóng
          </button>
        </div>
        {onSaveNow && (
          <button
            type="button"
            disabled={saving}
            onClick={onSaveNow}
            className={`inline-flex items-center gap-1.5 rounded-lg disabled:opacity-50 text-white px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
              isDirty ? 'bg-[#D97706] hover:bg-[#B45309]' : 'bg-[#0284C7] hover:bg-[#0369A1]'
            }`}
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Đang lưu...' : isDirty ? 'Lưu quy trình*' : 'Lưu quy trình'}
          </button>
        )}
      </div>
    </aside>
  );
}
