'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { X, SlidersHorizontal, Database, Clock, CheckCircle2 } from 'lucide-react';
import { PlatformLogo } from '@/components/shared/PlatformLogo';
import type { PlatformConnection } from '@/lib/cmsStore';
import type { OperatingSchedule } from '@/lib/governance';
import type { KnowledgeDoc } from '@/lib/saasStore';

export interface TemplateScopePayload {
  targetConnectionIds: string[];
  docScopeMode: 'all-active' | 'selected';
  allowedDocIds: string[];
  operatingSchedule: OperatingSchedule;
}

export function TemplateScopeModal({
  templateName,
  connections,
  knowledgeDocs,
  initialScope,
  saving = false,
  onClose,
  onSave,
}: {
  templateName: string;
  connections: PlatformConnection[];
  knowledgeDocs: KnowledgeDoc[];
  initialScope: TemplateScopePayload;
  saving?: boolean;
  onClose: () => void;
  onSave: (scope: TemplateScopePayload) => Promise<void> | void;
}) {
  const [targetConnectionIds, setTargetConnectionIds] = useState<string[]>(
    initialScope.targetConnectionIds
  );
  const [docScopeMode, setDocScopeMode] = useState<'all-active' | 'selected'>(
    initialScope.docScopeMode
  );
  const [allowedDocIds, setAllowedDocIds] = useState<string[]>(initialScope.allowedDocIds);
  const [operatingSchedule, setOperatingSchedule] = useState<OperatingSchedule>(
    initialScope.operatingSchedule
  );

  const sopDocsOnly = useMemo(
    () => knowledgeDocs.filter((d) => d.kind !== 'agent-custom'),
    [knowledgeDocs]
  );

  const activeConnections = useMemo(
    () => connections.filter((c) => c.status === 'connected'),
    [connections]
  );

  // Group multi-asset connections by platformName (e.g. Facebook Fanpage -> [Page A, Page B, Page C])
  const groupedPlatforms = useMemo(() => {
    const map = new Map<string, PlatformConnection[]>();
    for (const c of activeConnections) {
      const key = c.platformName || c.platformId;
      const list = map.get(key) ?? [];
      list.push(c);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [activeConnections]);

  const toggleConn = (id: string) => {
    setTargetConnectionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const togglePlatformGroup = (items: PlatformConnection[]) => {
    const ids = items.map((i) => i.id);
    const allSelected = ids.every((id) => targetConnectionIds.includes(id));
    if (allSelected) {
      setTargetConnectionIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setTargetConnectionIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const handleSubmit = async () => {
    await onSave({
      targetConnectionIds,
      docScopeMode,
      allowedDocIds,
      operatingSchedule,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-[#CBD5E1] bg-white overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] bg-[#EFF6FF] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal className="h-4 w-4 text-[#0284C7] shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#0369A1]">
                Phạm vi áp dụng của Quy trình
              </p>
              <h3 className="font-serif text-lg font-semibold text-[#0F172A] truncate">
                {templateName}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-[#BAE6FD] bg-white text-[#475569] hover:text-[#0F172A] cursor-pointer"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* 1. Multi-Asset Channel Picker */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-[#0F172A]">
                  1. Chọn 1 hoặc nhiều Kênh / Fanpage / Shop áp dụng ({targetConnectionIds.length}/
                  {activeConnections.length})
                </h4>
                <p className="text-[11px] text-[#64748B]">
                  Quy trình này sẽ chỉ chạy trên đúng những trang/tài khoản bạn tích chọn bên dưới.
                </p>
              </div>
              {activeConnections.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setTargetConnectionIds(
                      targetConnectionIds.length === activeConnections.length
                        ? []
                        : activeConnections.map((c) => c.id)
                    )
                  }
                  className="text-[11px] font-semibold text-[#0284C7] hover:underline shrink-0 cursor-pointer"
                >
                  {targetConnectionIds.length === activeConnections.length
                    ? 'Bỏ chọn hết'
                    : 'Chọn tất cả'}
                </button>
              )}
            </div>

            {groupedPlatforms.length === 0 ? (
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs text-[#64748B]">
                Bạn chưa kết nối nền tảng nào.{' '}
                <Link href="/workspace/kenh-ket-noi" className="text-[#0284C7] font-semibold underline">
                  Đi tới Bước 1 kết nối →
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                {groupedPlatforms.map(([platformName, items]) => {
                  const selectedInGroup = items.filter((i) =>
                    targetConnectionIds.includes(i.id)
                  ).length;
                  const allInGroup = selectedInGroup === items.length;
                  return (
                    <div
                      key={platformName}
                      className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden"
                    >
                      <div className="px-3.5 py-2 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <PlatformLogo slugOrId={platformName} size={20} />
                          <span className="text-xs font-bold text-[#0F172A] truncate">
                            {platformName}
                          </span>
                          <span className="text-[10px] font-semibold text-[#0369A1] bg-[#EFF6FF] border border-[#BAE6FD] px-1.5 py-0.5 rounded">
                            {selectedInGroup}/{items.length}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => togglePlatformGroup(items)}
                          className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer shrink-0"
                        >
                          {allInGroup ? 'Bỏ nhóm' : 'Chọn cả nhóm'}
                        </button>
                      </div>
                      <div className="divide-y divide-[#E2E8F0]">
                        {items.map((conn) => {
                          const checked = targetConnectionIds.includes(conn.id);
                          return (
                            <label
                              key={conn.id}
                              className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-[#0F172A] truncate">
                                    {conn.accountLabel}
                                  </span>
                                  {conn.isPaused && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                                      Đang tạm dừng
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] font-mono text-[#64748B]">{conn.id}</p>
                              </div>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleConn(conn.id)}
                                className="h-4 w-4 accent-[#0284C7] shrink-0"
                              />
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Template-Specific SOP Data Scope */}
          <div className="space-y-2.5 pt-3 border-t border-[#E2E8F0]">
            <div className="flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-[#0284C7]" />
              <h4 className="text-xs font-bold text-[#0F172A]">
                2. Bộ tài liệu SOP riêng cho Quy trình này
              </h4>
            </div>
            <p className="text-[11px] text-[#64748B]">
              Tách biệt dữ liệu giữa các thương hiệu/nhánh (VD: Quy trình bán lẻ chỉ đọc Bảng giá lẻ,
              tuyệt đối không đọc Bảng giá sỉ).
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDocScopeMode('all-active')}
                className={`rounded-lg border p-2.5 text-left text-xs cursor-pointer ${
                  docScopeMode === 'all-active'
                    ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1] font-semibold'
                    : 'border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                Dùng tất cả SOP đang bật
              </button>
              <button
                type="button"
                onClick={() => setDocScopeMode('selected')}
                className={`rounded-lg border p-2.5 text-left text-xs cursor-pointer ${
                  docScopeMode === 'selected'
                    ? 'border-[#0284C7] bg-[#EFF6FF] text-[#0369A1] font-semibold'
                    : 'border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                Chỉ chọn đích danh từng file ({allowedDocIds.length})
              </button>
            </div>

            {docScopeMode === 'selected' && (
              <div className="rounded-lg border border-[#E2E8F0] divide-y divide-[#E2E8F0] max-h-48 overflow-y-auto">
                {sopDocsOnly.length === 0 ? (
                  <p className="p-3 text-xs text-[#64748B]">
                    Kho tài liệu SOP đang trống.{' '}
                    <Link href="/workspace/du-lieu" className="text-[#0284C7] font-semibold underline">
                      Tải tài liệu SOP →
                    </Link>
                  </p>
                ) : (
                  sopDocsOnly.map((doc) => {
                    const checked = allowedDocIds.includes(doc.id);
                    return (
                      <label
                        key={doc.id}
                        className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#F8FAFC] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#0F172A] truncate">{doc.title}</p>
                          <p className="text-[10px] text-[#64748B]">
                            {doc.category} · {doc.active !== false ? 'Đang bật' : 'Đang tắt'}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setAllowedDocIds((prev) =>
                              e.target.checked
                                ? [...prev, doc.id]
                                : prev.filter((id) => id !== doc.id)
                            )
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

          {/* 3. Template Operating Hours */}
          <div className="space-y-2 pt-3 border-t border-[#E2E8F0]">
            <div className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[#0284C7]" />
              <h4 className="text-xs font-bold text-[#0F172A]">
                3. Khung giờ áp dụng của Quy trình (Giờ Việt Nam)
              </h4>
            </div>
            <select
              value={operatingSchedule}
              onChange={(e) => setOperatingSchedule(e.target.value as OperatingSchedule)}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A]"
            >
              <option value="24-7">Chạy liên tục 24/7</option>
              <option value="after-hours">Chỉ chạy ngoài giờ hành chính (18:00 – 08:00)</option>
              <option value="business-hours">Chỉ chạy giờ hành chính (08:00 – 18:00)</option>
            </select>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-[#64748B]">
            Rào chắn cấm cứng của từng Nhân sự AI vẫn luôn được bảo vệ khi chạy Quy trình.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#CBD5E1] bg-white text-[#475569] text-xs font-semibold px-3.5 py-2 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {saving ? 'Đang lưu...' : 'Áp dụng phạm vi'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
