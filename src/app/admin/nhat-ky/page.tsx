'use client';

import { useEffect, useState } from 'react';
import { Search, Clock } from 'lucide-react';
import type { AuditLog } from '@/lib/saasStore';

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/admin/overview');
      if (!active) return;
      if (res.ok) {
        const data = await res.json();
        setLogs(data.auditLogs ?? []);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const filtered = logs.filter((l) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${l.action} ${l.detail} ${l.actorEmail} ${l.actorRole}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
          Nhật ký hệ thống (Audit Logs)
        </h2>
        <p className="text-sm text-[#475569] mt-0.5">
          Ghi nhận minh bạch mọi thao tác phân quyền, cập nhật nhân sự AI, phê duyệt kết nối nền
          tảng, thay đổi bảng giá và chính sách.
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Lọc theo hành động, email quản trị, chi tiết..."
          className="w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-3 py-2 text-xs sm:text-sm"
        />
      </div>

      <div className="rounded-xl border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0] overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#64748B]">Đang tải nhật ký...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            Không có bản ghi nhật ký nào khớp từ khóa.
          </div>
        ) : (
          filtered.map((log) => (
            <div
              key={log.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#EFF6FF] text-[#0369A1] border border-[#BAE6FD]">
                    {log.action}
                  </span>
                  <span className="text-xs font-semibold text-[#0F172A]">{log.detail}</span>
                </div>
                <p className="text-[11px] text-[#64748B] mt-1">
                  Thực hiện bởi <span className="font-mono text-[#334155]">{log.actorEmail}</span> (
                  {log.actorRole})
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B] shrink-0">
                <Clock className="h-3 w-3" />
                {new Date(log.createdAt).toLocaleString('vi-VN')}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
