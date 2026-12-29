'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Save, CheckCircle2, AlertCircle } from 'lucide-react';
import type { MythosCycleConfig } from '@/data/pricing';

function formatVnd(amount: number): string {
  return `${Math.max(0, Math.round(amount)).toLocaleString('vi-VN')}đ`;
}

export default function AdminPricingPage() {
  const [freeTokenLabel, setFreeTokenLabel] = useState('1B token / tháng (1 tỷ token)');
  const [cycles, setCycles] = useState<MythosCycleConfig[]>([]);
  const [updatedAt, setUpdatedAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/admin/pricing');
      if (!active) return;
      if (res.ok) {
        const data = await res.json();
        if (data.pricing) {
          setFreeTokenLabel(data.pricing.freeMonthlyTokenLabel);
          setCycles(data.pricing.mythosCycles ?? []);
          setUpdatedAt(data.pricing.updatedAt || '');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const updateCycleField = (
    idx: number,
    field: keyof MythosCycleConfig,
    value: string | number
  ) => {
    setCycles((prev) =>
      prev.map((c, i) => {
        if (i !== idx) return c;
        const next = { ...c, [field]: value };
        if (field === 'monthlyPriceVnd') {
          const monthly = Number(value) || 0;
          const total = monthly * c.months;
          const baseMonthly = prev[0]?.monthlyPriceVnd || monthly;
          const originalTotal = baseMonthly * c.months;
          next.monthlyPriceVnd = monthly;
          next.totalPriceVnd = total;
          next.originalTotalVnd = originalTotal;
          next.savingsVnd = Math.max(0, originalTotal - total);
          next.monthlyEquivalentDisplay = formatVnd(monthly);
          next.totalPaymentDisplay = `${formatVnd(total)} / ${c.months} tháng`;
        }
        return next;
      })
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/admin/pricing', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          freeMonthlyTokenLabel: freeTokenLabel,
          mythosCycles: cycles,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể lưu bảng giá.');
      } else {
        setUpdatedAt(data.pricing?.updatedAt || new Date().toISOString());
        setNotice('Đã lưu bảng giá Free & 4 chu kỳ Mythos vào MongoDB.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
            Quản lý Bảng giá Free &amp; Mythos
          </h2>
          <p className="text-sm text-[#475569] mt-0.5">
            Hệ thống giữ cấu trúc 2 gói duy nhất (Free &amp; Mythos 4 chu kỳ). Thay đổi giá theo
            tháng sẽ tự tính lại tổng tiền thanh toán QR.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving || cycles.length !== 4}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs sm:text-sm font-semibold px-4 py-2.5 cursor-pointer disabled:opacity-60 shrink-0"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Đang lưu...' : 'Lưu bảng giá'}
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

      {/* Free Plan Config */}
      <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0F172A]">Gói Free (0đ / tháng)</h3>
          {updatedAt && (
            <span className="text-[11px] font-mono text-[#64748B]">
              Cập nhật: {new Date(updatedAt).toLocaleString('vi-VN')}
            </span>
          )}
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#334155] mb-1">
            Nhãn hạn mức Token miễn phí hàng tháng
          </label>
          <input
            type="text"
            value={freeTokenLabel}
            onChange={(e) => setFreeTokenLabel(e.target.value)}
            className="w-full max-w-md rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm text-[#0F172A]"
          />
        </div>
      </div>

      {/* 4 Mythos Cycles */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cycles.map((c, idx) => (
          <div key={c.id} className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2.5">
              <div>
                <span className="font-mono text-[11px] font-bold text-[#0284C7] uppercase">
                  Chu kỳ {c.id}
                </span>
                <h3 className="text-base font-bold text-[#0F172A]">{c.label}</h3>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-[#0284C7]">{c.monthlyEquivalentDisplay}/th</p>
                <p className="text-[11px] text-[#64748B]">Tổng {formatVnd(c.totalPriceVnd)}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                  Giá quy đổi / tháng (VND)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={c.monthlyPriceVnd}
                  onChange={(e) => updateCycleField(idx, 'monthlyPriceVnd', Number(e.target.value))}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                  Nhãn nổi bật (Badge)
                </label>
                <input
                  type="text"
                  value={c.badge || ''}
                  onChange={(e) => updateCycleField(idx, 'badge', e.target.value)}
                  placeholder="Phổ biến / Tiết kiệm nhất"
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                Ghi chú tiết kiệm
              </label>
              <input
                type="text"
                value={c.discountNote}
                onChange={(e) => updateCycleField(idx, 'discountNote', e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                Quyền lợi IT Support đi kèm
              </label>
              <input
                type="text"
                value={c.itSupportBenefit}
                onChange={(e) => updateCycleField(idx, 'itSupportBenefit', e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
              />
            </div>
          </div>
        ))}
      </div>
    </form>
  );
}
