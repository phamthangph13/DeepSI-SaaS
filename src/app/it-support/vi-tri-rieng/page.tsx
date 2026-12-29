'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { SupportTicket } from '@/lib/saasStore';

export default function ITSupportCustomRolesPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');

  useEffect(() => {
    fetch('/api/support/tickets')
      .then((r) => r.json())
      .then((d) => {
        if (d.tickets) {
          setTickets((d.tickets as SupportTicket[]).filter((t) => t.type === 'custom-role'));
        }
      })
      .catch(() => {});
  }, []);

  const handleUpdate = async (ticketId: string, status: SupportTicket['status']) => {
    const res = await fetch('/api/support/tickets', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticketId, status, itNote: notes[ticketId] }),
    });
    const data = await res.json();
    if (res.ok && data.ticket) {
      setTickets((prev) => prev.map((t) => (t.id === ticketId ? data.ticket : t)));
      setNotice(`Đã cập nhật yêu cầu vị trí riêng ${ticketId}.`);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
          Yêu cầu dựng vị trí AI thiết kế riêng
        </h2>
        <p className="text-sm text-[#475569]">
          Danh sách các nghiệp vụ đặc thù ngành hàng khách gửi lên để đóng gói thành nhân sự AI riêng.
        </p>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3 flex items-center gap-2 text-xs text-[#0369A1]">
          <CheckCircle2 className="h-4 w-4" />
          <span>{notice}</span>
        </div>
      )}

      <div className="rounded-xl border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0] overflow-hidden">
        {tickets.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            Chưa có yêu cầu dựng vị trí AI riêng nào.
          </div>
        ) : (
          tickets.map((tk) => (
            <div key={tk.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-[#0F172A]">
                  <span className="font-mono text-[#0369A1] mr-2">{tk.id}</span>
                  {tk.subject} — <span className="font-normal text-[#64748B]">{tk.businessName}</span>
                </p>
                <span className="font-mono text-xs font-semibold text-[#0369A1]">{tk.status}</span>
              </div>
              <p className="text-sm text-[#334155] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3">
                {tk.description}
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={notes[tk.id] ?? tk.itNote ?? ''}
                  onChange={(e) => setNotes((p) => ({ ...p, [tk.id]: e.target.value }))}
                  placeholder="Ghi chú bàn giao mã vị trí mới cho khách..."
                  className="flex-1 rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A]"
                />
                <button
                  type="button"
                  onClick={() => handleUpdate(tk.id, 'in_progress')}
                  className="rounded-lg border border-[#0284C7] bg-[#EFF6FF] text-[#0369A1] text-xs font-semibold px-3 py-2 cursor-pointer"
                >
                  Đang đóng gói
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdate(tk.id, 'resolved')}
                  className="rounded-lg bg-[#059669] text-white text-xs font-semibold px-3 py-2 cursor-pointer"
                >
                  Đã bàn giao
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
