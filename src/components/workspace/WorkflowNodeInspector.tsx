'use client';

import { useState } from 'react';
import {
  X,
  Bot,
  FileText,
  Wrench,
  Plug,
  Check,
  Minus,
  ShieldAlert,
  Plus,
  Save,
} from 'lucide-react';
import type { DynamicAgentRole, PlatformConnection, WorkflowNode } from '@/lib/cmsStore';
import type { KnowledgeDoc } from '@/lib/saasStore';
import {
  detectPlatformFamily,
  type WorkflowAgentNodeConfig,
} from '@/lib/governance';
import {
  AGENT_TOOL_REGISTRY,
  TOOL_GROUP_LABELS,
  getDefaultToolKeysForAgent,
  type ToolPlatformGroup,
} from '@/lib/agentTools';

export function WorkflowNodeInspector({
  node,
  agent,
  connections,
  knowledgeDocs,
  onChangeConfig,
  onQuickCreateCustomDoc,
  onSaveNow,
  saving,
  onClose,
}: {
  node: WorkflowNode;
  agent?: DynamicAgentRole;
  connections: PlatformConnection[];
  knowledgeDocs: KnowledgeDoc[];
  onChangeConfig: (nextCfg: WorkflowAgentNodeConfig) => void;
  onQuickCreateCustomDoc: (title: string, content: string, agentId: string) => Promise<string | null>;
  onSaveNow?: () => void;
  saving?: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'custom' | 'docs' | 'tools' | 'channels'>('custom');
  const [showOtherTools, setShowOtherTools] = useState(false);
  const [creatingMd, setCreatingMd] = useState(false);
  const [newMdTitle, setNewMdTitle] = useState('');
  const [newMdContent, setNewMdContent] = useState('');
  const [savingMd, setSavingMd] = useState(false);

  const cfg: WorkflowAgentNodeConfig = node.nodeConfig || {};
  const useDefaultProfile = cfg.useDefaultProfile !== false;
  const customProfileDocIds = cfg.customProfileDocIds || [];
  const allowedDocIds = cfg.allowedDocIds || [];
  const deniedDocIds = cfg.deniedDocIds || [];
  const enabledToolKeys =
    cfg.enabledToolKeys && cfg.enabledToolKeys.length > 0
      ? cfg.enabledToolKeys
      : getDefaultToolKeysForAgent(node.refId);
  const toolExecutionModes = cfg.toolExecutionModes || {};
  const allowedConnIds = cfg.allowedConnectionIds || [];
  const deniedConnIds = cfg.deniedConnectionIds || [];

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

  const toggleCustomDoc = (docId: string) => {
    const next = customProfileDocIds.includes(docId)
      ? customProfileDocIds.filter((id) => id !== docId)
      : [...customProfileDocIds, docId];
    update({ customProfileDocIds: next });
  };

  const cycleDocPermission = (docId: string) => {
    const isAllow = cfg.docAccessMode === 'custom' && allowedDocIds.includes(docId);
    const isDeny = deniedDocIds.includes(docId);
    const nextAllow = new Set(allowedDocIds);
    const nextDeny = new Set(deniedDocIds);
    nextAllow.delete(docId);
    nextDeny.delete(docId);

    if (!isAllow && !isDeny) {
      nextAllow.add(docId);
    } else if (isAllow) {
      nextDeny.add(docId);
    }
    const allowArr = Array.from(nextAllow);
    update({
      docAccessMode: allowArr.length > 0 ? 'custom' : 'inherit',
      allowedDocIds: allowArr,
      deniedDocIds: Array.from(nextDeny),
    });
  };

  const toggleTool = (key: string) => {
    const next = enabledToolKeys.includes(key)
      ? enabledToolKeys.filter((k) => k !== key)
      : [...enabledToolKeys, key];
    update({ enabledToolKeys: next });
  };

  const toggleToolMode = (key: string) => {
    const cur = toolExecutionModes[key] || 'auto';
    update({
      toolExecutionModes: {
        ...toolExecutionModes,
        [key]: cur === 'auto' ? 'telegram-approval' : 'auto',
      },
    });
  };

  const cycleConnPermission = (connId: string) => {
    const isAllow = allowedConnIds.includes(connId);
    const isDeny = deniedConnIds.includes(connId);
    const nextAllow = new Set(allowedConnIds);
    const nextDeny = new Set(deniedConnIds);
    nextAllow.delete(connId);
    nextDeny.delete(connId);

    if (!isAllow && !isDeny) nextAllow.add(connId);
    else if (isAllow) nextDeny.add(connId);

    update({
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
        update({ customProfileDocIds: [...customProfileDocIds, createdId] });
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

  const renderToolGroup = (group: ToolPlatformGroup) => {
    const items = AGENT_TOOL_REGISTRY.filter((t) => t.group === group);
    if (items.length === 0) return null;
    return (
      <div key={group} className="space-y-1.5">
        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#0369A1]">
          {TOOL_GROUP_LABELS[group]} ({items.length})
        </p>
        <div className="space-y-1.5">
          {items.map((tool) => {
            const on = enabledToolKeys.includes(tool.key);
            const execMode = toolExecutionModes[tool.key] || 'auto';
            return (
              <div
                key={tool.key}
                className={`rounded-lg border p-2.5 text-xs ${
                  on ? 'border-[#BAE6FD] bg-[#EFF6FF]' : 'border-[#E2E8F0] bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-start gap-2 cursor-pointer flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => toggleTool(tool.key)}
                      className="mt-0.5 accent-[#0284C7] cursor-pointer"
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
                      onClick={() => toggleToolMode(tool.key)}
                      className={`rounded px-2 py-0.5 font-semibold cursor-pointer border ${
                        execMode === 'telegram-approval'
                          ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                          : 'bg-white border-[#BAE6FD] text-[#0369A1]'
                      }`}
                    >
                      {execMode === 'telegram-approval'
                        ? 'Hỏi duyệt Telegram trước'
                        : 'Tự chạy 100%'}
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
      className="w-[340px] sm:w-[370px] shrink-0 border-l border-[#CBD5E1] bg-white flex flex-col min-h-0 z-40 absolute right-0 inset-y-0"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#EFF6FF] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="font-mono text-[10px] font-bold text-[#0284C7] uppercase">
            Cấu hình riêng cho Node · {node.refId}
          </span>
          <h3 className="text-xs font-bold text-[#0F172A] truncate">
            {agent?.title || node.refId}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-[#BAE6FD] bg-white p-1 text-[#475569] hover:text-[#0F172A] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 4 Sub-tabs */}
      <div className="grid grid-cols-4 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-semibold">
        {[
          { id: 'custom' as const, label: 'Custom .md', icon: Bot },
          { id: 'docs' as const, label: 'Tài liệu', icon: FileText },
          { id: 'tools' as const, label: `Tools (${enabledToolKeys.length})`, icon: Wrench },
          { id: 'channels' as const, label: 'Quyền Kênh', icon: Plug },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-2 px-1 flex flex-col items-center gap-0.5 border-b-2 cursor-pointer ${
                active
                  ? 'border-[#0284C7] bg-white text-[#0284C7]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {/* TAB 1: CUSTOM .MD + DEFAULT PROFILE */}
        {tab === 'custom' && (
          <div className="space-y-3">
            <label className="flex items-start gap-2 rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={useDefaultProfile}
                onChange={(e) => update({ useDefaultProfile: e.target.checked })}
                className="mt-0.5 accent-[#0284C7]"
              />
              <span>
                <strong className="text-[#0F172A] block">Dùng Bộ Mặc định DeepSI ({node.refId})</strong>
                <span className="text-[11px] text-[#475569]">
                  Tắt nếu bạn muốn nhân sự chạy 100% theo các file Custom <code>.md</code> bên dưới.
                </span>
              </span>
            </label>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0F172A]">
                  Hồ sơ Custom (.md) gắn cho Node ({customProfileDocIds.length})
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
                    placeholder="# Quy tắc riêng&#10;- Luôn xưng em, chào tên khách&#10;- Hỏi số lượng trước khi báo chiết khấu..."
                    className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[11px] font-mono"
                  />
                  <button
                    type="button"
                    disabled={savingMd}
                    onClick={handleSaveQuickMd}
                    className="w-full rounded bg-[#0284C7] text-white text-xs font-semibold py-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {savingMd ? 'Đang lưu...' : 'Lưu vào Kho & Gắn vào Node này'}
                  </button>
                </div>
              )}

              {customDocs.length === 0 ? (
                <p className="text-[11px] text-[#64748B] rounded-lg border border-dashed border-[#CBD5E1] p-3">
                  Chưa có file Custom <code>.md</code> nào. Bấm <strong>+ Tạo nhanh .md</strong> ở
                  trên hoặc tải file <code>.md</code> tại mục Kho tài liệu.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {customDocs.map((doc) => {
                    const checked = customProfileDocIds.includes(doc.id);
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

            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                Ghi chú bổ sung nhanh riêng cho Template này
              </label>
              <textarea
                rows={3}
                value={cfg.extraInstruction || ''}
                onChange={(e) => update({ extraInstruction: e.target.value })}
                placeholder="VD: Không giảm giá quá 10%, luôn xin SĐT trước khi kết thúc..."
                className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
        )}

        {/* TAB 2: DOCUMENT ALLOW / DENY PER NODE */}
        {tab === 'docs' && (
          <div className="space-y-2.5">
            <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-2.5 text-[11px] text-[#0369A1]">
              Bấm vào từng tài liệu để đổi trạng thái:{' '}
              <strong>Theo kênh → ✓ Chỉ cho xem → ✕ Cấm xem</strong>. Tài liệu{' '}
              <strong className="text-[#DC2626]">Cấm xem</strong> bị chặn tuyệt đối ở Node này!
            </div>

            {sopDocs.length === 0 ? (
              <p className="text-xs text-[#64748B] p-4 text-center">Chưa có tài liệu SOP nào.</p>
            ) : (
              <div className="space-y-1.5">
                {sopDocs.map((doc) => {
                  const isAllow = cfg.docAccessMode === 'custom' && allowedDocIds.includes(doc.id);
                  const isDeny = deniedDocIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => cycleDocPermission(doc.id)}
                      className={`w-full text-left rounded-lg border p-2.5 flex items-center justify-between gap-2 cursor-pointer ${
                        isAllow
                          ? 'border-[#0284C7] bg-[#EFF6FF]'
                          : isDeny
                            ? 'border-[#DC2626] bg-[#FEF2F2]'
                            : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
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
                            <Minus className="h-3 w-3" /> Theo kênh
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

        {/* TAB 3: 36 TOOLS SMART FILTERING */}
        {tab === 'tools' && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#475569]">
                Đang bật <strong className="text-[#0284C7]">{enabledToolKeys.length}</strong> / 36
                công cụ
              </span>
              <button
                type="button"
                onClick={() => update({ enabledToolKeys: getDefaultToolKeysForAgent(node.refId) })}
                className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
              >
                Khôi phục mặc định vị trí
              </button>
            </div>

            {activeGroups.map((g) => renderToolGroup(g))}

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
                {showOtherTools && inactiveGroups.map((g) => renderToolGroup(g))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: PER-CHANNEL ACCESS FOR THIS AGENT NODE */}
        {tab === 'channels' && (
          <div className="space-y-2.5">
            <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-2.5 text-[11px] text-[#0369A1]">
              Chọn tài sản cụ thể nhân sự này được phép tương tác (ghi Google Sheets, bắn Telegram,
              tra TikTok Shop...) hoặc <strong>Cấm truy cập</strong>.
            </div>
            {connections.length === 0 ? (
              <p className="text-xs text-[#64748B] text-center p-4">Chưa có tài sản nào kết nối.</p>
            ) : (
              <div className="space-y-1.5">
                {connections.map((c) => {
                  const isAllow = allowedConnIds.includes(c.id);
                  const isDeny = deniedConnIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => cycleConnPermission(c.id)}
                      className={`w-full text-left rounded-lg border p-2.5 flex items-center justify-between gap-2 cursor-pointer ${
                        isAllow
                          ? 'border-[#0284C7] bg-[#EFF6FF]'
                          : isDeny
                            ? 'border-[#DC2626] bg-[#FEF2F2]'
                            : 'border-[#E2E8F0] bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0F172A] truncate">
                          {c.accountLabel}
                        </p>
                        <p className="text-[10px] text-[#64748B] truncate">{c.platformName}</p>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                          isAllow
                            ? 'bg-[#0284C7] text-white'
                            : isDeny
                              ? 'bg-[#DC2626] text-white'
                              : 'bg-[#F1F5F9] text-[#64748B]'
                        }`}
                      >
                        {isAllow ? '✓ Cho phép' : isDeny ? '✕ Cấm' : 'Mặc định'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sticky Save Footer */}
      {onSaveNow && (
        <div className="px-3.5 py-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#475569] cursor-pointer"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onSaveNow}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white px-3.5 py-1.5 text-xs font-bold cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Đang lưu...' : 'Lưu template ngay'}
          </button>
        </div>
      )}
    </aside>
  );
}
