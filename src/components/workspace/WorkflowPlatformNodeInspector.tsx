'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  X,
  Table2,
  FolderOpen,
  Mail,
  Send,
  SlidersHorizontal,
  FileText,
  RefreshCw,
  Search,
  Check,
  Plus,
  Trash2,
  AlertCircle,
  Save,
} from 'lucide-react';
import type { PlatformConnection, WorkflowNode } from '@/lib/cmsStore';
import type { KnowledgeDoc } from '@/lib/saasStore';
import {
  detectPlatformFamily,
  getEffectiveSpreadsheetTabs,
  type AllowedDriveResourceRule,
  type AllowedSpreadsheetRule,
  type WorkflowPlatformNodeConfig,
} from '@/lib/governance';

interface LiveSpreadsheet {
  id: string;
  name: string;
  modifiedTime?: string;
}

interface LiveDriveFile {
  id: string;
  name: string;
  mimeType: string;
  kind?: string;
}

interface LiveTelegramChat {
  id: string;
  customerId: string;
  customerName: string;
  snippet?: string;
}

export function WorkflowPlatformNodeInspector({
  node,
  connection,
  knowledgeDocs,
  onChangePlatformConfig,
  onSaveNow,
  saving,
  onClose,
}: {
  node: WorkflowNode;
  connection?: PlatformConnection;
  knowledgeDocs: KnowledgeDoc[];
  onChangePlatformConfig: (nextCfg: WorkflowPlatformNodeConfig) => void;
  onSaveNow?: () => void;
  saving?: boolean;
  onClose: () => void;
}) {
  const family = detectPlatformFamily(
    connection?.platformName || connection?.platformId || node.refId
  );
  const isGoogle = family === 'google-sheets' || family === 'google-mail';
  const isTelegram = family === 'telegram';
  const isSocial = family === 'facebook' || family === 'instagram' || family === 'zalo';
  const isEcom = family === 'tiktok-shop' || family === 'shopee';

  const defaultTab =
    family === 'google-sheets'
      ? 'sheets'
      : family === 'google-mail'
        ? 'gmail'
        : isTelegram
          ? 'telegram'
          : 'channel';

  const [tab, setTab] = useState<'sheets' | 'drive' | 'gmail' | 'telegram' | 'channel' | 'docs'>(
    defaultTab
  );

  const cfg: WorkflowPlatformNodeConfig = node.platformConfig || {};
  const update = (patch: Partial<WorkflowPlatformNodeConfig>) => {
    onChangePlatformConfig({ ...cfg, ...patch });
  };

  // Live fetched sub-resources
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [sheetsError, setSheetsError] = useState('');
  const [spreadsheets, setSpreadsheets] = useState<LiveSpreadsheet[]>([]);
  const [sheetSearch, setSheetSearch] = useState('');
  const [tabsBySpreadsheet, setTabsBySpreadsheet] = useState<Record<string, string[]>>({});
  const [loadingTabsFor, setLoadingTabsFor] = useState<string | null>(null);
  const [manualTabBySheet, setManualTabBySheet] = useState<Record<string, string>>({});

  const [loadingDrive, setLoadingDrive] = useState(false);
  const [driveError, setDriveError] = useState('');
  const [driveFiles, setDriveFiles] = useState<LiveDriveFile[]>([]);
  const [driveSearch, setDriveSearch] = useState('');

  const [loadingTg, setLoadingTg] = useState(false);
  const [tgChats, setTgChats] = useState<LiveTelegramChat[]>([]);
  const [manualChatId, setManualChatId] = useState('');
  const [manualChatTitle, setManualChatTitle] = useState('');

  const sopDocs = knowledgeDocs.filter((d) => d.kind !== 'agent-custom' && d.active !== false);

  const fetchSheets = useCallback(async () => {
    if (!connection) return;
    setLoadingSheets(true);
    setSheetsError('');
    try {
      const res = await fetch(
        `/api/workspace/platforms/${encodeURIComponent(connection.id)}/live?view=sheets`
      );
      const data = await res.json().catch(() => ({}));
      if (data.apiError) setSheetsError(data.apiError);
      setSpreadsheets(Array.isArray(data.spreadsheets) ? data.spreadsheets : []);
      if (data.activeSpreadsheetId && Array.isArray(data.sheetTabs)) {
        setTabsBySpreadsheet((prev) => ({
          ...prev,
          [data.activeSpreadsheetId]: data.sheetTabs,
        }));
      }
    } catch {
      setSheetsError('Không thể tải danh sách Google Sheets.');
    } finally {
      setLoadingSheets(false);
    }
  }, [connection]);

  const fetchTabsForSpreadsheet = async (spreadsheetId: string) => {
    if (!connection) return;
    setLoadingTabsFor(spreadsheetId);
    try {
      const res = await fetch(
        `/api/workspace/platforms/${encodeURIComponent(connection.id)}/live?view=sheets&spreadsheetId=${encodeURIComponent(spreadsheetId)}`
      );
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.sheetTabs)) {
        setTabsBySpreadsheet((prev) => ({ ...prev, [spreadsheetId]: data.sheetTabs }));
      }
    } finally {
      setLoadingTabsFor(null);
    }
  };

  const fetchDrive = useCallback(
    async (q = '') => {
      if (!connection) return;
      setLoadingDrive(true);
      setDriveError('');
      try {
        const qs = q.trim() ? `&q=${encodeURIComponent(q.trim())}` : '';
        const res = await fetch(
          `/api/workspace/platforms/${encodeURIComponent(connection.id)}/live?view=drive${qs}`
        );
        const data = await res.json().catch(() => ({}));
        if (data.apiError) setDriveError(data.apiError);
        setDriveFiles(Array.isArray(data.driveFiles) ? data.driveFiles : []);
      } catch {
        setDriveError('Không thể tải danh sách tệp Google Drive.');
      } finally {
        setLoadingDrive(false);
      }
    },
    [connection]
  );

  const fetchTelegramChats = useCallback(async () => {
    if (!connection) return;
    setLoadingTg(true);
    try {
      const res = await fetch(
        `/api/workspace/platforms/${encodeURIComponent(connection.id)}/live`
      );
      const data = await res.json().catch(() => ({}));
      setTgChats(Array.isArray(data.conversations) ? data.conversations : []);
    } finally {
      setLoadingTg(false);
    }
  }, [connection]);

  useEffect(() => {
    if (!connection) return;
    let active = true;
    (async () => {
      if (tab === 'sheets' && spreadsheets.length === 0) {
        const res = await fetch(
          `/api/workspace/platforms/${encodeURIComponent(connection.id)}/live?view=sheets`
        );
        if (!active) return;
        const data = await res.json().catch(() => ({}));
        if (data.apiError) setSheetsError(data.apiError);
        setSpreadsheets(Array.isArray(data.spreadsheets) ? data.spreadsheets : []);
        if (data.activeSpreadsheetId && Array.isArray(data.sheetTabs)) {
          setTabsBySpreadsheet((prev) => ({
            ...prev,
            [data.activeSpreadsheetId]: data.sheetTabs,
          }));
        }
        // Also preload tabs for all currently selected spreadsheets
        const alreadySelected = (node.platformConfig?.allowedSpreadsheets || []).map(
          (r) => r.spreadsheetId
        );
        for (const sid of alreadySelected) {
          if (!active || sid === data.activeSpreadsheetId) continue;
          const tRes = await fetch(
            `/api/workspace/platforms/${encodeURIComponent(connection.id)}/live?view=sheets&spreadsheetId=${encodeURIComponent(sid)}`
          );
          if (!active) return;
          const tData = await tRes.json().catch(() => ({}));
          if (Array.isArray(tData.sheetTabs)) {
            setTabsBySpreadsheet((prev) => ({ ...prev, [sid]: tData.sheetTabs }));
          }
        }
      } else if (tab === 'drive' && driveFiles.length === 0) {
        const res = await fetch(
          `/api/workspace/platforms/${encodeURIComponent(connection.id)}/live?view=drive`
        );
        if (!active) return;
        const data = await res.json().catch(() => ({}));
        if (data.apiError) setDriveError(data.apiError);
        setDriveFiles(Array.isArray(data.driveFiles) ? data.driveFiles : []);
      } else if (tab === 'telegram' && tgChats.length === 0) {
        const res = await fetch(
          `/api/workspace/platforms/${encodeURIComponent(connection.id)}/live`
        );
        if (!active) return;
        const data = await res.json().catch(() => ({}));
        setTgChats(Array.isArray(data.conversations) ? data.conversations : []);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, connection?.id]);

  // Sheets helpers
  const allowedSpreadsheets: AllowedSpreadsheetRule[] = cfg.allowedSpreadsheets || [];
  const sheetsAccessMode = cfg.sheetsAccessMode || (allowedSpreadsheets.length > 0 ? 'selected' : 'all');

  const toggleSpreadsheet = (file: LiveSpreadsheet) => {
    const exists = allowedSpreadsheets.some((s) => s.spreadsheetId === file.id);
    const next = exists
      ? allowedSpreadsheets.filter((s) => s.spreadsheetId !== file.id)
      : [
          ...allowedSpreadsheets,
          {
            spreadsheetId: file.id,
            spreadsheetName: file.name,
            access: 'read-write' as const,
          },
        ];
    update({
      sheetsAccessMode: 'selected',
      allowedSpreadsheets: next,
    });
    if (!exists && !tabsBySpreadsheet[file.id]) {
      void fetchTabsForSpreadsheet(file.id);
    }
  };

  const updateSpreadsheetRule = (
    spreadsheetId: string,
    patch: Partial<AllowedSpreadsheetRule>
  ) => {
    update({
      sheetsAccessMode: 'selected',
      allowedSpreadsheets: allowedSpreadsheets.map((s) =>
        s.spreadsheetId === spreadsheetId ? { ...s, ...patch } : s
      ),
    });
  };

  // Drive helpers
  const allowedDriveFiles: AllowedDriveResourceRule[] = cfg.allowedDriveFiles || [];
  const driveAccessMode = cfg.driveAccessMode || (allowedDriveFiles.length > 0 ? 'selected' : 'all');

  const toggleDriveFile = (file: LiveDriveFile) => {
    const exists = allowedDriveFiles.some((f) => f.fileId === file.id);
    const next = exists
      ? allowedDriveFiles.filter((f) => f.fileId !== file.id)
      : [
          ...allowedDriveFiles,
          {
            fileId: file.id,
            name: file.name,
            mimeType: file.mimeType,
            isFolder: file.mimeType === 'application/vnd.google-apps.folder',
          },
        ];
    update({
      driveAccessMode: 'selected',
      allowedDriveFiles: next,
    });
  };

  // Gmail helpers
  const gmailFolders = cfg.gmailAllowedFolders || ['INBOX'];
  const gmailSendMode = cfg.gmailSendMode || 'draft-only';
  const toggleGmailFolder = (folder: 'INBOX' | 'STARRED' | 'SENT' | 'ALL') => {
    const next = gmailFolders.includes(folder)
      ? gmailFolders.filter((f) => f !== folder)
      : [...gmailFolders, folder];
    update({ gmailAllowedFolders: next.length > 0 ? next : ['INBOX'] });
  };

  // Telegram helpers
  const tgTargets = cfg.telegramTargetChatIds || [];
  const toggleTelegramTarget = (chatId: string, title: string) => {
    const exists = tgTargets.some((c) => c.chatId === chatId);
    const next = exists
      ? tgTargets.filter((c) => c.chatId !== chatId)
      : [...tgTargets, { chatId, title }];
    update({ telegramTargetChatIds: next });
  };
  const addManualTgChat = () => {
    const cid = manualChatId.trim();
    if (!cid) return;
    if (!tgTargets.some((c) => c.chatId === cid)) {
      update({
        telegramTargetChatIds: [
          ...tgTargets,
          { chatId: cid, title: manualChatTitle.trim() || `Chat ${cid}` },
        ],
      });
    }
    setManualChatId('');
    setManualChatTitle('');
  };

  // Channel SOP Docs
  const channelDocMode = cfg.channelDocAccessMode || 'inherit';
  const channelDocIds = cfg.channelAllowedDocIds || [];
  const toggleChannelDoc = (docId: string) => {
    const next = channelDocIds.includes(docId)
      ? channelDocIds.filter((id) => id !== docId)
      : [...channelDocIds, docId];
    update({
      channelDocAccessMode: 'selected',
      channelAllowedDocIds: next,
    });
  };

  const tabsList = isGoogle
    ? [
        { id: 'sheets' as const, label: `Sheets (${allowedSpreadsheets.length})`, icon: Table2 },
        { id: 'drive' as const, label: `Drive (${allowedDriveFiles.length})`, icon: FolderOpen },
        { id: 'gmail' as const, label: 'Gmail', icon: Mail },
        { id: 'docs' as const, label: 'SOP Kênh', icon: FileText },
      ]
    : isTelegram
      ? [
          { id: 'telegram' as const, label: `Group (${tgTargets.length})`, icon: Send },
          { id: 'docs' as const, label: 'SOP Kênh', icon: FileText },
        ]
      : [
          { id: 'channel' as const, label: 'Quyền Kênh', icon: SlidersHorizontal },
          { id: 'docs' as const, label: 'SOP Kênh', icon: FileText },
        ];

  const filteredSheets = spreadsheets.filter((s) =>
    !sheetSearch.trim()
      ? true
      : s.name.toLowerCase().includes(sheetSearch.trim().toLowerCase())
  );

  return (
    <aside
      data-canvas-ui
      className="w-[350px] sm:w-[390px] shrink-0 border-l border-[#CBD5E1] bg-white flex flex-col min-h-0 z-40 absolute right-0 inset-y-0"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#EFF6FF] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="font-mono text-[10px] font-bold text-[#0284C7] uppercase">
            Cấu hình tài nguyên Kênh · {connection?.platformName || family}
          </span>
          <h3 className="text-xs font-bold text-[#0F172A] truncate">
            {connection?.accountLabel || node.refId}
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

      {/* Sub-tabs */}
      <div
        className={`grid border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-semibold ${
          tabsList.length === 4 ? 'grid-cols-4' : 'grid-cols-2'
        }`}
      >
        {tabsList.map((t) => {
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
              <span className="truncate max-w-full">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {/* ==================== GOOGLE SHEETS TAB ==================== */}
        {tab === 'sheets' && (
          <div className="space-y-3">
            <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-2.5 text-[11px] text-[#0369A1]">
              Chỉ định đích danh các file <strong>Google Sheets</strong> mà nhân sự AI trong
              Quy trình này được phép <strong>Chỉ đọc</strong> hoặc <strong>Đọc &amp; Ghi</strong>.
              File đặt <em>Chỉ đọc</em> sẽ chặn cứng mọi thao tác ghi đơn!
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => update({ sheetsAccessMode: 'selected' })}
                className={`rounded-lg border px-2.5 py-2 font-semibold cursor-pointer ${
                  sheetsAccessMode === 'selected'
                    ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1]'
                    : 'border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                Chỉ các file đã chọn ({allowedSpreadsheets.length})
              </button>
              <button
                type="button"
                onClick={() => update({ sheetsAccessMode: 'all' })}
                className={`rounded-lg border px-2.5 py-2 font-semibold cursor-pointer ${
                  sheetsAccessMode === 'all'
                    ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1]'
                    : 'border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                Toàn bộ Sheets trên Drive
              </button>
            </div>

            {allowedSpreadsheets.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-[#0F172A]">
                  Đã cấp quyền ({allowedSpreadsheets.length} file):
                </p>
                {allowedSpreadsheets.map((rule) => {
                  const knownTabs = tabsBySpreadsheet[rule.spreadsheetId] || [];
                  const selectedTabs = getEffectiveSpreadsheetTabs(rule);
                  const allVisibleTabs = Array.from(new Set([...knownTabs, ...selectedTabs]));
                  const isAllTabs = selectedTabs.length === 0;
                  const manualTabVal = manualTabBySheet[rule.spreadsheetId] || '';

                  const toggleTabForRule = (tabName: string) => {
                    const nextTabs = selectedTabs.includes(tabName)
                      ? selectedTabs.filter((t) => t !== tabName)
                      : [...selectedTabs, tabName];
                    updateSpreadsheetRule(rule.spreadsheetId, {
                      sheetTitles: nextTabs.length > 0 ? nextTabs : undefined,
                      sheetTitle: nextTabs[0] || undefined,
                    });
                  };

                  return (
                    <div
                      key={rule.spreadsheetId}
                      className="rounded-lg border border-[#0284C7] bg-[#EFF6FF] p-2.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0F172A] truncate">
                            {rule.spreadsheetName}
                          </p>
                          <p className="font-mono text-[9px] text-[#64748B] truncate">
                            ID: {rule.spreadsheetId}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            update({
                              allowedSpreadsheets: allowedSpreadsheets.filter(
                                (s) => s.spreadsheetId !== rule.spreadsheetId
                              ),
                            })
                          }
                          className="text-[#64748B] hover:text-[#DC2626] p-0.5 cursor-pointer"
                          title="Gỡ file này"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-[#475569] mb-0.5">
                          Quyền can thiệp
                        </label>
                        <select
                          value={rule.access}
                          onChange={(e) =>
                            updateSpreadsheetRule(rule.spreadsheetId, {
                              access: e.target.value === 'read-write' ? 'read-write' : 'read',
                            })
                          }
                          className="w-full rounded border border-[#BAE6FD] bg-white px-2 py-1 text-[11px] font-semibold text-[#0F172A]"
                        >
                          <option value="read">Chỉ đọc (An toàn)</option>
                          <option value="read-write">Đọc &amp; Ghi dòng</option>
                        </select>
                      </div>

                      {/* Multi-Tab Picker */}
                      <div className="space-y-1.5 pt-1 border-t border-[#BAE6FD]">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold text-[#0369A1]">
                            Tab được phép ({isAllTabs ? 'Tất cả tab' : `${selectedTabs.length} tab`})
                          </span>
                          <div className="flex items-center gap-2 text-[10px]">
                            {knownTabs.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSpreadsheetRule(rule.spreadsheetId, {
                                    sheetTitles:
                                      selectedTabs.length === knownTabs.length
                                        ? undefined
                                        : [...knownTabs],
                                    sheetTitle:
                                      selectedTabs.length === knownTabs.length
                                        ? undefined
                                        : knownTabs[0],
                                  })
                                }
                                className="font-semibold text-[#0284C7] hover:underline cursor-pointer"
                              >
                                {selectedTabs.length === knownTabs.length ? 'Bỏ chọn' : 'Chọn hết'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => fetchTabsForSpreadsheet(rule.spreadsheetId)}
                              className="font-semibold text-[#0284C7] hover:underline cursor-pointer"
                            >
                              {loadingTabsFor === rule.spreadsheetId ? 'Đang tải...' : 'Tải tab'}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateSpreadsheetRule(rule.spreadsheetId, {
                                sheetTitles: undefined,
                                sheetTitle: undefined,
                              })
                            }
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                              isAllTabs
                                ? 'bg-[#0284C7] text-white border-[#0284C7]'
                                : 'bg-white text-[#475569] border-[#CBD5E1] hover:border-[#0284C7]'
                            }`}
                          >
                            {isAllTabs ? '✓ ' : ''}Tất cả tab
                          </button>

                          {allVisibleTabs.map((tabName) => {
                            const active = selectedTabs.includes(tabName);
                            return (
                              <button
                                key={tabName}
                                type="button"
                                onClick={() => toggleTabForRule(tabName)}
                                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold cursor-pointer max-w-[160px] truncate ${
                                  active
                                    ? 'bg-[#0284C7] text-white border-[#0284C7]'
                                    : 'bg-white text-[#0F172A] border-[#BAE6FD] hover:border-[#0284C7]'
                                }`}
                                title={tabName}
                              >
                                {active ? '✓ ' : '+ '}
                                {tabName}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex gap-1 pt-0.5">
                          <input
                            type="text"
                            value={manualTabVal}
                            onChange={(e) =>
                              setManualTabBySheet((prev) => ({
                                ...prev,
                                [rule.spreadsheetId]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && manualTabVal.trim()) {
                                e.preventDefault();
                                toggleTabForRule(manualTabVal.trim());
                                setManualTabBySheet((prev) => ({
                                  ...prev,
                                  [rule.spreadsheetId]: '',
                                }));
                              }
                            }}
                            placeholder="Hoặc gõ thêm tên tab..."
                            className="flex-1 rounded border border-[#BAE6FD] bg-white px-2 py-1 text-[10px] text-[#0F172A]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!manualTabVal.trim()) return;
                              toggleTabForRule(manualTabVal.trim());
                              setManualTabBySheet((prev) => ({
                                ...prev,
                                [rule.spreadsheetId]: '',
                              }));
                            }}
                            className="rounded border border-[#0284C7] bg-white px-2 py-1 text-[10px] font-bold text-[#0369A1] cursor-pointer"
                          >
                            + Tab
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-[#E2E8F0]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#0F172A]">
                  Danh sách Google Sheets thật từ tài khoản
                </span>
                <button
                  type="button"
                  onClick={() => fetchSheets()}
                  disabled={loadingSheets}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingSheets ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
              </div>

              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={sheetSearch}
                  onChange={(e) => setSheetSearch(e.target.value)}
                  placeholder="Tìm tên bảng tính..."
                  className="w-full rounded-lg border border-[#CBD5E1] pl-8 pr-2.5 py-1.5 text-xs"
                />
              </div>

              {sheetsError && (
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-[11px] text-[#DC2626] flex items-start gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{sheetsError}</span>
                </div>
              )}

              {loadingSheets ? (
                <p className="text-xs text-[#64748B] py-4 text-center">
                  Đang đồng bộ danh sách Google Sheets...
                </p>
              ) : filteredSheets.length === 0 ? (
                <p className="text-[11px] text-[#64748B] py-4 text-center border border-dashed border-[#CBD5E1] rounded-lg">
                  Chưa tìm thấy file Google Sheets nào.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                  {filteredSheets.map((s) => {
                    const selected = allowedSpreadsheets.some((r) => r.spreadsheetId === s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleSpreadsheet(s)}
                        className={`w-full text-left rounded-lg border p-2 flex items-center justify-between gap-2 cursor-pointer ${
                          selected
                            ? 'border-[#0284C7] bg-[#EFF6FF]'
                            : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0F172A] truncate">{s.name}</p>
                          <p className="font-mono text-[9px] text-[#64748B] truncate">{s.id}</p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-0.5 rounded px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                            selected ? 'bg-[#0284C7] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                          }`}
                        >
                          {selected ? (
                            <>
                              <Check className="h-3 w-3" /> Đã chọn
                            </>
                          ) : (
                            '+ Chọn'
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== GOOGLE DRIVE TAB ==================== */}
        {tab === 'drive' && (
          <div className="space-y-3">
            <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-2.5 text-[11px] text-[#0369A1]">
              Giới hạn đúng các <strong>Thư mục, Catalog PDF, Bảng giá Docs</strong> trên Google
              Drive mà AI được phép tra cứu.
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => update({ driveAccessMode: 'selected' })}
                className={`rounded-lg border px-2.5 py-2 font-semibold cursor-pointer ${
                  driveAccessMode === 'selected'
                    ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1]'
                    : 'border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                Chỉ tệp/thư mục chọn ({allowedDriveFiles.length})
              </button>
              <button
                type="button"
                onClick={() => update({ driveAccessMode: 'all' })}
                className={`rounded-lg border px-2.5 py-2 font-semibold cursor-pointer ${
                  driveAccessMode === 'all'
                    ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1]'
                    : 'border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                Toàn bộ Drive
              </button>
            </div>

            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="h-3.5 w-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={driveSearch}
                  onChange={(e) => setDriveSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void fetchDrive(driveSearch);
                    }
                  }}
                  placeholder="Tìm tên tệp hoặc thư mục..."
                  className="w-full rounded-lg border border-[#CBD5E1] pl-8 pr-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => fetchDrive(driveSearch)}
                className="rounded-lg border border-[#0284C7] bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#0369A1] cursor-pointer"
              >
                Tìm
              </button>
            </div>

            {driveError && (
              <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-[11px] text-[#DC2626]">
                {driveError}
              </div>
            )}

            {loadingDrive ? (
              <p className="text-xs text-[#64748B] py-4 text-center">
                Đang tải tệp từ Google Drive...
              </p>
            ) : (
              <div className="space-y-1.5 max-h-80 overflow-y-auto pr-0.5">
                {driveFiles.map((f) => {
                  const selected = allowedDriveFiles.some((r) => r.fileId === f.id);
                  const isFolder = f.mimeType === 'application/vnd.google-apps.folder';
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => toggleDriveFile(f)}
                      className={`w-full text-left rounded-lg border p-2 flex items-center justify-between gap-2 cursor-pointer ${
                        selected
                          ? 'border-[#0284C7] bg-[#EFF6FF]'
                          : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0F172A] truncate">
                          {isFolder ? '[Thư mục] ' : ''}
                          {f.name}
                        </p>
                        <p className="font-mono text-[9px] text-[#64748B] truncate">
                          {f.kind || f.mimeType}
                        </p>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                          selected ? 'bg-[#0284C7] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                        }`}
                      >
                        {selected ? '✓ Cho phép' : '+ Chọn'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== GMAIL TAB ==================== */}
        {tab === 'gmail' && (
          <div className="space-y-3.5">
            <div>
              <p className="text-xs font-bold text-[#0F172A] mb-1.5">
                Thư mục Gmail AI được phép đọc
              </p>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {(
                  [
                    { id: 'INBOX', label: 'Hộp thư đến (INBOX)' },
                    { id: 'STARRED', label: 'Gắn dấu sao' },
                    { id: 'SENT', label: 'Thư đã gửi' },
                    { id: 'ALL', label: 'Tất cả thư' },
                  ] as const
                ).map((item) => {
                  const on = gmailFolders.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleGmailFolder(item.id)}
                      className={`rounded-lg border px-2.5 py-2 text-left font-semibold cursor-pointer ${
                        on
                          ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1]'
                          : 'border-[#CBD5E1] bg-white text-[#475569]'
                      }`}
                    >
                      {on ? '✓ ' : ''}
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-[#0F172A] mb-1.5">Chế độ gửi email của AI</p>
              <div className="space-y-1.5">
                {(
                  [
                    {
                      id: 'read-only',
                      label: 'Chỉ đọc — Cấm gửi email',
                      desc: 'AI chỉ được đọc/tra cứu hộp thư, không gửi hoặc tạo nháp.',
                    },
                    {
                      id: 'draft-only',
                      label: 'Tạo nháp / Chờ duyệt (Khuyên dùng)',
                      desc: 'AI soạn sẵn vào Gmail Draft hoặc gửi thẻ duyệt trước khi phát đi.',
                    },
                    {
                      id: 'auto-send',
                      label: 'Tự động gửi email 100%',
                      desc: 'AI gửi trực tiếp báo giá, xác nhận đơn hoặc trả lời khách.',
                    },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-2 rounded-lg border p-2.5 cursor-pointer text-xs ${
                      gmailSendMode === opt.id
                        ? 'border-[#0284C7] bg-[#EFF6FF]'
                        : 'border-[#E2E8F0] bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="gmailSendMode"
                      checked={gmailSendMode === opt.id}
                      onChange={() => update({ gmailSendMode: opt.id })}
                      className="mt-0.5 accent-[#0284C7]"
                    />
                    <span>
                      <strong className="block text-[#0F172A]">{opt.label}</strong>
                      <span className="text-[11px] text-[#64748B]">{opt.desc}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Lọc theo người gửi / tên miền (tùy chọn)
              </label>
              <input
                type="text"
                value={cfg.gmailSenderFilter || ''}
                onChange={(e) => update({ gmailSenderFilter: e.target.value })}
                placeholder="VD: @doitac.vn hoặc donhang@..."
                className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
        )}

        {/* ==================== TELEGRAM TAB ==================== */}
        {tab === 'telegram' && (
          <div className="space-y-3.5">
            <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-2.5 text-[11px] text-[#0369A1]">
              Chọn đúng <strong>Group / Chat Telegram</strong> nhận báo đơn, cảnh báo khiếu nại và{' '}
              <strong>Thẻ Duyệt 1-chạm</strong> từ Quy trình này.
            </div>

            <label className="flex items-start gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.telegramAllowWorkflowCmd !== false}
                onChange={(e) => update({ telegramAllowWorkflowCmd: e.target.checked })}
                className="mt-0.5 accent-[#0284C7]"
              />
              <span>
                <strong className="block text-[#0F172A]">
                  Cho phép điều khiển Workflow qua lệnh Telegram
                </strong>
                <span className="text-[11px] text-[#64748B]">
                  Nhận lệnh <code>/workflows</code>, <code>/create</code> và nút duyệt trực tiếp.
                </span>
              </span>
            </label>

            {tgTargets.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-[#0F172A]">
                  Nhóm/Chat đích đã chọn ({tgTargets.length}):
                </p>
                {tgTargets.map((t) => (
                  <div
                    key={t.chatId}
                    className="rounded-lg border border-[#0284C7] bg-[#EFF6FF] px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0F172A] truncate">{t.title}</p>
                      <p className="font-mono text-[10px] text-[#0369A1]">{t.chatId}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleTelegramTarget(t.chatId, t.title)}
                      className="text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5 pt-2 border-t border-[#E2E8F0]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#0F172A]">
                  Hội thoại gần đây của Bot
                </span>
                <button
                  type="button"
                  onClick={() => fetchTelegramChats()}
                  className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                >
                  Làm mới
                </button>
              </div>
              {loadingTg ? (
                <p className="text-xs text-[#64748B] py-3 text-center">Đang tải...</p>
              ) : tgChats.length === 0 ? (
                <p className="text-[11px] text-[#64748B] p-2.5 rounded-lg border border-dashed border-[#CBD5E1]">
                  Chưa thấy tin nhắn đến Bot. Nhắn 1 câu vào Bot/Group rồi bấm Làm mới, hoặc nhập
                  Chat ID thủ công bên dưới.
                </p>
              ) : (
                <div className="space-y-1">
                  {tgChats.map((c) => {
                    const selected = tgTargets.some((t) => t.chatId === c.customerId);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleTelegramTarget(c.customerId, c.customerName)}
                        className={`w-full text-left rounded-lg border p-2 flex items-center justify-between gap-2 cursor-pointer ${
                          selected
                            ? 'border-[#0284C7] bg-[#EFF6FF]'
                            : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0F172A] truncate">
                            {c.customerName}
                          </p>
                          <p className="font-mono text-[10px] text-[#64748B]">{c.customerId}</p>
                        </div>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            selected ? 'bg-[#0284C7] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                          }`}
                        >
                          {selected ? '✓ Đích' : '+ Chọn'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-[#E2E8F0] space-y-1.5">
              <p className="text-[11px] font-bold text-[#0F172A]">Thêm nhanh theo Chat ID</p>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={manualChatId}
                  onChange={(e) => setManualChatId(e.target.value)}
                  placeholder="Chat ID (VD: -100...)"
                  className="rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-mono"
                />
                <input
                  type="text"
                  value={manualChatTitle}
                  onChange={(e) => setManualChatTitle(e.target.value)}
                  placeholder="Tên nhóm (VD: Nhóm Sales)"
                  className="rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={addManualTgChat}
                className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-[#0284C7] bg-[#EFF6FF] py-1.5 text-xs font-semibold text-[#0369A1] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Thêm Group/Chat đích
              </button>
            </div>
          </div>
        )}

        {/* ==================== SOCIAL / ECOM CHANNEL PERMISSIONS TAB ==================== */}
        {tab === 'channel' && (
          <div className="space-y-3">
            <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-2.5 text-[11px] text-[#0369A1]">
              Ghi đè quyền thao tác cho tài sản này <strong>riêng trong Quy trình đang mở</strong>.
            </div>

            {isSocial && (
              <div className="space-y-2">
                <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] p-2.5 text-xs cursor-pointer">
                  <span className="font-semibold text-[#0F172A]">
                    Tự động trả lời Tin nhắn (Inbox / DM)
                  </span>
                  <input
                    type="checkbox"
                    checked={cfg.allowReplyDm !== false}
                    onChange={(e) => update({ allowReplyDm: e.target.checked })}
                    className="accent-[#0284C7] h-4 w-4"
                  />
                </label>

                {(family === 'facebook' || family === 'instagram') && (
                  <>
                    <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] p-2.5 text-xs cursor-pointer">
                      <span className="font-semibold text-[#0F172A]">
                        Trả lời Bình luận công khai
                      </span>
                      <input
                        type="checkbox"
                        checked={cfg.allowReplyComment !== false}
                        onChange={(e) => update({ allowReplyComment: e.target.checked })}
                        className="accent-[#0284C7] h-4 w-4"
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] p-2.5 text-xs cursor-pointer">
                      <span className="font-semibold text-[#0F172A]">
                        Nhắn riêng khi khách bình luận (Comment-to-DM)
                      </span>
                      <input
                        type="checkbox"
                        checked={cfg.allowCommentToDm !== false}
                        onChange={(e) => update({ allowCommentToDm: e.target.checked })}
                        className="accent-[#0284C7] h-4 w-4"
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] p-2.5 text-xs cursor-pointer">
                      <span className="font-semibold text-[#0F172A]">
                        Cho phép đăng bài tự động
                      </span>
                      <input
                        type="checkbox"
                        checked={cfg.allowAutoPost !== false}
                        onChange={(e) => update({ allowAutoPost: e.target.checked })}
                        className="accent-[#0284C7] h-4 w-4"
                      />
                    </label>
                  </>
                )}

                <div className="pt-1">
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Chế độ duyệt phản hồi trên kênh này
                  </label>
                  <select
                    value={cfg.approvalMode || 'inherit'}
                    onChange={(e) =>
                      update({
                        approvalMode: e.target.value as 'inherit' | 'auto' | 'draft-approval',
                      })
                    }
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs font-semibold text-[#0F172A]"
                  >
                    <option value="inherit">Kế thừa cài đặt mặc định ở Bước 1</option>
                    <option value="auto">Tự động gửi ngay 24/7</option>
                    <option value="draft-approval">Lưu bản nháp chờ duyệt trước khi gửi</option>
                  </select>
                </div>
              </div>
            )}

            {isEcom && (
              <div className="space-y-2">
                <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] p-2.5 text-xs cursor-pointer">
                  <span className="font-semibold text-[#0F172A]">
                    Cho phép AI tra sản phẩm &amp; tồn kho SKU
                  </span>
                  <input
                    type="checkbox"
                    checked={cfg.allowLookupProducts !== false}
                    onChange={(e) => update({ allowLookupProducts: e.target.checked })}
                    className="accent-[#0284C7] h-4 w-4"
                  />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-[#E2E8F0] p-2.5 text-xs cursor-pointer">
                  <span className="font-semibold text-[#0F172A]">
                    Cho phép AI tra đơn hàng &amp; mã vận đơn
                  </span>
                  <input
                    type="checkbox"
                    checked={cfg.allowLookupOrders !== false}
                    onChange={(e) => update({ allowLookupOrders: e.target.checked })}
                    className="accent-[#0284C7] h-4 w-4"
                  />
                </label>
              </div>
            )}

            {!isSocial && !isEcom && (
              <p className="text-xs text-[#64748B]">
                Kênh này sử dụng cài đặt mặc định từ Bước 1. Bạn có thể giới hạn tài liệu SOP ở tab{' '}
                <strong>SOP Kênh</strong>.
              </p>
            )}
          </div>
        )}

        {/* ==================== CHANNEL SOP DOCS TAB ==================== */}
        {tab === 'docs' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => update({ channelDocAccessMode: 'inherit' })}
                className={`rounded-lg border px-2.5 py-2 font-semibold cursor-pointer ${
                  channelDocMode === 'inherit'
                    ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1]'
                    : 'border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                Theo phạm vi Quy trình
              </button>
              <button
                type="button"
                onClick={() => update({ channelDocAccessMode: 'selected' })}
                className={`rounded-lg border px-2.5 py-2 font-semibold cursor-pointer ${
                  channelDocMode === 'selected'
                    ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1]'
                    : 'border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                Chọn riêng ({channelDocIds.length})
              </button>
            </div>

            {channelDocMode === 'selected' && (
              <div className="space-y-1.5">
                {sopDocs.length === 0 ? (
                  <p className="text-xs text-[#64748B] text-center py-4">
                    Chưa có tài liệu SOP nào.
                  </p>
                ) : (
                  sopDocs.map((doc) => {
                    const checked = channelDocIds.includes(doc.id);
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
                          onChange={() => toggleChannelDoc(doc.id)}
                          className="mt-0.5 accent-[#0284C7]"
                        />
                        <span className="min-w-0">
                          <span className="font-semibold text-[#0F172A] block truncate">
                            {doc.title}
                          </span>
                          <span className="font-mono text-[10px] text-[#64748B]">
                            {doc.category}
                          </span>
                        </span>
                      </label>
                    );
                  })
                )}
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
            {saving ? 'Đang lưu...' : 'Lưu quy trình ngay'}
          </button>
        </div>
      )}
    </aside>
  );
}
