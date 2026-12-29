'use client';

import { useRef } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { WorkflowEdge } from '@/lib/cmsStore';
import type { WorkflowEdgeCondition } from '@/lib/governance';

const CSKH_SALES_INTENT_CHIPS = [
  'Khách hỏi giá / mua hàng',
  'Khách xin chiết khấu / mua sỉ',
  'Khách để lại SĐT / địa chỉ chốt đơn',
  'Khách muốn đặt lịch hẹn',
  'Khách hỏi vận đơn / đổi trả',
  'Khách khiếu nại / đòi hoàn tiền',
  'Khách hỏi giá nhưng chưa chốt sau 4h',
];

const CONDITION_TYPE_LABELS: Record<WorkflowEdgeCondition['type'], string> = {
  intent: 'Ý định khách (AI)',
  keyword: 'Từ khóa tức thì',
  event: 'Sự kiện nền tảng',
  always: 'Luôn chuyển tiếp',
};

export function WorkflowConditionEditor({
  edge,
  fromLabel,
  toLabel,
  onChangeEdge,
  onDelete,
  onClose,
}: {
  edge: WorkflowEdge;
  fromLabel: string;
  toLabel: string;
  onChangeEdge: (updated: WorkflowEdge) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const seqRef = useRef(1);
  const conditions: WorkflowEdgeCondition[] =
    Array.isArray(edge.conditions) && edge.conditions.length > 0
      ? edge.conditions
      : [{ id: 'c-init', type: 'intent', value: edge.trigger || 'Khách hỏi giá / mua hàng' }];

  const syncEdge = (
    nextConds: WorkflowEdgeCondition[],
    patch?: Partial<Pick<WorkflowEdge, 'matchMode' | 'priority'>>
  ) => {
    const summary = nextConds
      .map((c) => (c.type === 'always' ? 'Luôn chuyển tiếp' : c.value.trim()))
      .filter(Boolean)
      .join(
        (patch?.matchMode ?? edge.matchMode ?? 'any') === 'all' ? ' + ' : ' hoặc '
      );
    onChangeEdge({
      ...edge,
      ...patch,
      conditions: nextConds,
      trigger: summary || 'Khi có tin nhắn mới',
    });
  };

  const addCondition = (type: WorkflowEdgeCondition['type'], value = '') => {
    seqRef.current += 1;
    const next: WorkflowEdgeCondition[] = [
      ...conditions,
      { id: `c-${conditions.length + 1}-${seqRef.current}`, type, value },
    ];
    syncEdge(next);
  };

  const updateCond = (id: string, patch: Partial<WorkflowEdgeCondition>) => {
    const next = conditions.map((c) => (c.id === id ? { ...c, ...patch } : c));
    syncEdge(next);
  };

  const removeCond = (id: string) => {
    const next = conditions.filter((c) => c.id !== id);
    syncEdge(next.length > 0 ? next : [{ id: 'c-always', type: 'always', value: 'Luôn chuyển tiếp' }]);
  };

  return (
    <div
      data-canvas-ui
      className="absolute top-3 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-xl rounded-xl border-2 border-[#0284C7] bg-white p-3.5 space-y-2.5"
    >
      {/* Clear Vietnamese Header (no raw ag-AG-01 IDs!) */}
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-[#0F172A] truncate">
          Điều kiện chuyển tiếp:{' '}
          <span className="text-[#0284C7]">{fromLabel}</span> →{' '}
          <span className="text-[#0284C7]">{toLabel}</span>
        </p>
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            value={edge.priority ?? 1}
            onChange={(e) => syncEdge(conditions, { priority: Number(e.target.value) })}
            className="rounded border border-[#CBD5E1] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-semibold text-[#334155]"
            title="Độ ưu tiên khi có nhiều nhánh"
          >
            <option value={1}>Ưu tiên 1</option>
            <option value={2}>Ưu tiên 2</option>
            <option value={3}>Ưu tiên 3</option>
          </select>
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] px-2 py-0.5 text-[10px] font-semibold cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            Xóa dây
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-0.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Match mode + quick CSKH & Sales chips */}
      <div className="flex flex-wrap items-center gap-1">
        {conditions.length > 1 && (
          <button
            type="button"
            onClick={() =>
              syncEdge(conditions, {
                matchMode: (edge.matchMode || 'any') === 'any' ? 'all' : 'any',
              })
            }
            className="rounded-md bg-[#EFF6FF] border border-[#0284C7] px-2 py-0.5 text-[10px] font-bold text-[#0369A1] cursor-pointer mr-1"
          >
            {(edge.matchMode || 'any') === 'any' ? 'Khớp BẤT KỲ (OR)' : 'Khớp TẤT CẢ (AND)'}
          </button>
        )}
        {CSKH_SALES_INTENT_CHIPS.map((chip) => {
          const active = conditions.some((c) => c.value === chip);
          return (
            <button
              key={chip}
              type="button"
              onClick={() => {
                if (conditions.length === 1 && conditions[0].type === 'intent') {
                  updateCond(conditions[0].id, { value: chip });
                } else {
                  addCondition('intent', chip);
                }
              }}
              className={`px-2 py-0.5 rounded-full text-[10px] font-medium border cursor-pointer ${
                active
                  ? 'bg-[#0284C7] text-white border-[#0284C7]'
                  : 'bg-[#F8FAFC] text-[#475569] border-[#CBD5E1] hover:border-[#0284C7]'
              }`}
            >
              {chip}
            </button>
          );
        })}
      </div>

      {/* Dynamic condition rows */}
      <div className="space-y-1.5 max-h-36 overflow-y-auto">
        {conditions.map((c) => (
          <div key={c.id} className="flex items-center gap-1.5">
            <select
              value={c.type}
              onChange={(e) =>
                updateCond(c.id, { type: e.target.value as WorkflowEdgeCondition['type'] })
              }
              className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 text-[11px] font-semibold text-[#0F172A] shrink-0"
            >
              {Object.entries(CONDITION_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            {c.type === 'always' ? (
              <span className="flex-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] text-[#475569]">
                Luôn chuyển tiếp sang bước kế tiếp
              </span>
            ) : (
              <input
                type="text"
                value={c.value}
                onChange={(e) => updateCond(c.id, { value: e.target.value })}
                placeholder={
                  c.type === 'keyword'
                    ? 'Nhập từ khóa cách nhau dấu phẩy (VD: giá sỉ, đại lý, hoàn tiền)'
                    : c.type === 'event'
                      ? 'VD: Bình luận mới / Khách gửi ảnh PDF / Im lặng sau 4h'
                      : 'Nhập điều kiện tùy chỉnh tự do bằng tiếng Việt...'
                }
                className="flex-1 rounded-md border border-[#CBD5E1] px-2.5 py-1 text-xs text-[#0F172A]"
              />
            )}
            <button
              type="button"
              onClick={() => removeCond(c.id)}
              className="p-1 text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
              title="Xóa điều kiện này"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* Add condition row buttons */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#E2E8F0]">
        <button
          type="button"
          onClick={() => addCondition('intent', '')}
          className="inline-flex items-center gap-1 rounded-md border border-[#BAE6FD] bg-[#EFF6FF] px-2 py-1 text-[10px] font-semibold text-[#0369A1] cursor-pointer"
        >
          <Plus className="h-3 w-3" /> Thêm ý định AI
        </button>
        <button
          type="button"
          onClick={() => addCondition('keyword', '')}
          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 text-[10px] font-semibold text-[#334155] cursor-pointer"
        >
          <Plus className="h-3 w-3" /> Thêm từ khóa tức thì
        </button>
        <button
          type="button"
          onClick={() => addCondition('event', 'Bình luận mới dưới bài viết')}
          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 text-[10px] font-semibold text-[#334155] cursor-pointer"
        >
          <Plus className="h-3 w-3" /> Thêm sự kiện
        </button>
      </div>
    </div>
  );
}
