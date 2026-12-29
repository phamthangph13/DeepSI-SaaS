'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { PlatformConnection } from '@/lib/cmsStore';

export default function ITSupportConnectionsPage() {
  const [connections, setConnections] = useState<PlatformConnection[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const load = async () => {
    const res = await fetch('/api/support/connections');
    if (res.ok) {
      const data = await res.json();
      setConnections(data.connections ?? []);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/support/connections');
      if (!active) return;
      if (res.ok) {
        const data = await res.json();
        setConnections(data.connections ?? []);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleStatus = async (id: string, status: PlatformConnection['status']) => {
    setBusyId(id);
    setNotice('');
    try {
      const res = await fetch('/api/support/connections', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionId: id, status, adminNote: notes[id] }),
      });
      if (res.ok) {
        await load();
        setNotice(`Đã cập nhật trạng thái kết nối ${id} → ${status}.`);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
          Giám sát &amp; Hỗ trợ kỹ thuật kết nối nền tảng
        </h2>
        <p className="text-sm text-[#475569]">
          Khách hàng tự kết nối 100% với các nền tảng Admin cho phép. IT Support dùng màn hình này
          để hỗ trợ kỹ thuật, ghi chú hoặc tạm ngắt kênh gặp lỗi.
        </p>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3 flex items-center gap-2 text-xs text-[#0369A1]">
          <CheckCircle2 className="h-4 w-4" />
          <span>{notice}</span>
        </div>
      )}

      <div className="rounded-xl border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0] overflow-hidden">
        {connections.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            Chưa có yêu cầu kết nối nền tảng nào từ khách hàng.
          </div>
        ) : (
          connections.map((c) => (
            <div key={c.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-[#0F172A]">
                    {c.platformName} — <span className="text-[#0284C7]">{c.accountLabel}</span>
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Khách: {c.businessName} ({c.userEmail}) · Gói {c.userPlan.toUpperCase()} · Nhân
                    sự gán: {c.assignedAgentIds.join(', ') || 'Chưa gán'}
                  </p>
                </div>
                <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-[#EFF6FF] text-[#0369A1] border border-[#BAE6FD]">
                  {c.status}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={notes[c.id] ?? c.adminNote ?? ''}
                  onChange={(e) => setNotes((p) => ({ ...p, [c.id]: e.target.value }))}
                  placeholder="Ghi chú xác nhận kết nối / hướng dẫn gửi khách..."
                  className="flex-1 rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A]"
                />
                <button
                  type="button"
                  disabled={busyId === c.id}
                  onClick={() => handleStatus(c.id, 'connected')}
                  className="rounded-lg bg-[#059669] text-white text-xs font-semibold px-3.5 py-2 cursor-pointer"
                >
                  Kích hoạt lại
                </button>
                <button
                  type="button"
                  disabled={busyId === c.id}
                  onClick={() => handleStatus(c.id, 'revoked')}
                  className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-xs font-semibold px-3.5 py-2 cursor-pointer"
                >
                  Tạm ngắt
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
