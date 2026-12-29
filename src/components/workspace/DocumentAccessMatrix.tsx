'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck, Check, X, Minus, RefreshCw, AlertCircle } from 'lucide-react';
import type { KnowledgeDoc } from '@/lib/saasStore';
import type { DynamicAgentRole, PlatformConnection } from '@/lib/cmsStore';
import type { AgentPolicyDoc } from '@/lib/governance';

type CellState = 'allow' | 'deny' | 'inherit';

export function DocumentAccessMatrix({ knowledgeDocs }: { knowledgeDocs: KnowledgeDoc[] }) {
  const [agents, setAgents] = useState<DynamicAgentRole[]>([]);
  const [connections, setConnections] = useState<PlatformConnection[]>([]);
  const [policies, setPolicies] = useState<Record<string, AgentPolicyDoc>>({});
  const [selectedConnId, setSelectedConnId] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [savingCell, setSavingCell] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const sopDocs = knowledgeDocs.filter((d) => d.kind !== 'agent-custom' && d.active !== false);

  const loadMatrix = async () => {
    setLoading(true);
    setError('');
    try {
      const [catRes, platRes] = await Promise.all([
        fetch('/api/public/catalog'),
        fetch('/api/workspace/platforms'),
      ]);
      const catJson = await catRes.json().catch(() => ({}));
      const platJson = await platRes.json().catch(() => ({}));
      const loadedAgents: DynamicAgentRole[] = Array.isArray(catJson.agents) ? catJson.agents : [];
      const loadedConns: PlatformConnection[] = Array.isArray(platJson.connections)
        ? platJson.connections.filter((c: PlatformConnection) => c.status === 'connected')
        : [];
      setAgents(loadedAgents);
      setConnections(loadedConns);

      const policyEntries = await Promise.all(
        loadedAgents.map(async (ag) => {
          const r = await fetch(`/api/workspace/agents/${encodeURIComponent(ag.id)}/policy`);
          if (!r.ok) return [ag.id, null] as const;
          const j = await r.json().catch(() => ({}));
          return [ag.id, (j.policy as AgentPolicyDoc) || null] as const;
        })
      );
      const map: Record<string, AgentPolicyDoc> = {};
      for (const [id, pol] of policyEntries) {
        if (pol) map[id] = pol;
      }
      setPolicies(map);
    } catch {
      setError('Không thể tải Ma trận phân quyền tài liệu.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      if (!active) return;
      await loadMatrix();
    })();
    return () => {
      active = false;
    };
  }, []);

  const getCellState = (agentId: string, docId: string): CellState => {
    const pol = policies[agentId];
    if (!pol) return 'inherit';

    if (selectedConnId === 'ALL') {
      if ((pol.deniedDocIds || []).includes(docId)) return 'deny';
      if (pol.docAccessMode === 'selected' && (pol.allowedDocIds || []).includes(docId)) {
        return 'allow';
      }
      return 'inherit';
    }

    const ov = pol.channelDocOverrides?.[selectedConnId];
    if (ov && ov.mode === 'custom') {
      if ((ov.deniedDocIds || []).includes(docId)) return 'deny';
      if ((ov.allowedDocIds || []).includes(docId)) return 'allow';
      return 'inherit';
    }
    if ((pol.deniedDocIds || []).includes(docId)) return 'deny';
    return 'inherit';
  };

  const cycleCellState = async (agentId: string, docId: string) => {
    const pol = policies[agentId];
    if (!pol) return;
    const current = getCellState(agentId, docId);
    const next: CellState =
      current === 'inherit' ? 'allow' : current === 'allow' ? 'deny' : 'inherit';

    const cellKey = `${agentId}:${docId}`;
    setSavingCell(cellKey);
    setNotice('');
    setError('');

    try {
      let payload: Partial<AgentPolicyDoc> = {};

      if (selectedConnId === 'ALL') {
        const nextAllowed = new Set(pol.allowedDocIds || []);
        const nextDenied = new Set(pol.deniedDocIds || []);
        nextAllowed.delete(docId);
        nextDenied.delete(docId);
        if (next === 'allow') nextAllowed.add(docId);
        if (next === 'deny') nextDenied.add(docId);

        payload = {
          docAccessMode: nextAllowed.size > 0 ? 'selected' : 'all-active',
          allowedDocIds: Array.from(nextAllowed),
          deniedDocIds: Array.from(nextDenied),
        };
      } else {
        const existingOverrides = { ...(pol.channelDocOverrides || {}) };
        const curOv = existingOverrides[selectedConnId] || {
          mode: 'custom' as const,
          allowedDocIds: [],
          deniedDocIds: [],
        };
        const nextAllowed = new Set(curOv.allowedDocIds || []);
        const nextDenied = new Set(curOv.deniedDocIds || []);
        nextAllowed.delete(docId);
        nextDenied.delete(docId);
        if (next === 'allow') nextAllowed.add(docId);
        if (next === 'deny') nextDenied.add(docId);

        existingOverrides[selectedConnId] = {
          mode: nextAllowed.size > 0 || nextDenied.size > 0 ? 'custom' : 'inherit',
          allowedDocIds: Array.from(nextAllowed),
          deniedDocIds: Array.from(nextDenied),
        };
        payload = { channelDocOverrides: existingOverrides };
      }

      const res = await fetch(`/api/workspace/agents/${encodeURIComponent(agentId)}/policy`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Không thể lưu quyền tài liệu.');
      } else if (data.policy) {
        setPolicies((prev) => ({ ...prev, [agentId]: data.policy }));
        setNotice('Đã cập nhật Ma trận phân quyền tài liệu (Deny Always Wins).');
      }
    } finally {
      setSavingCell(null);
    }
  };

  return (
    <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#0284C7]" />
            Ma trận Phân quyền Tài liệu (Tài liệu × Nhân sự CSKH &amp; Sales)
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Bấm vào từng ô để chuyển trạng thái: <strong>Theo kênh</strong> →{' '}
            <strong className="text-[#0369A1]">✓ Chỉ cho phép xem</strong> →{' '}
            <strong className="text-[#DC2626]">✕ Cấm xem tuyệt đối</strong>. Nguyên tắc{' '}
            <strong>Cấm xem luôn thắng</strong> — tài liệu bị cấm sẽ không bao giờ gửi vào DeepSI-M1.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <select
            value={selectedConnId}
            onChange={(e) => setSelectedConnId(e.target.value)}
            className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A]"
          >
            <option value="ALL">Phạm vi: Quyền mặc định toàn Workspace</option>
            {connections.map((c) => (
              <option key={c.id} value={c.id}>
                Riêng tài sản: {c.accountLabel} ({c.platformName})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={loadMatrix}
            className="rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] p-1.5 text-[#475569] cursor-pointer"
            title="Tải lại ma trận"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] px-3 py-2 text-xs text-[#0369A1]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#DC2626] flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-xs text-[#64748B]">Đang tải ma trận phân quyền...</div>
      ) : sopDocs.length === 0 ? (
        <div className="p-8 text-center text-xs text-[#64748B] rounded-lg border border-dashed border-[#CBD5E1]">
          Chưa có tài liệu SOP nào đang bật. Hãy thêm tài liệu ở Tab &quot;Tài liệu Nghiệp vụ&quot;
          trước.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-3.5 py-2.5 font-bold text-[#0F172A] min-w-[220px]">
                  Tài liệu SOP ({sopDocs.length})
                </th>
                {agents.map((ag) => (
                  <th key={ag.id} className="px-2.5 py-2.5 text-center min-w-[120px]">
                    <p className="font-mono text-[10px] font-bold text-[#0284C7]">{ag.id}</p>
                    <p className="text-[11px] font-semibold text-[#0F172A] line-clamp-1">
                      {ag.title}
                    </p>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {sopDocs.map((doc) => (
                <tr key={doc.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-3.5 py-2.5">
                    <p className="font-semibold text-[#0F172A]">{doc.title}</p>
                    <p className="text-[10px] text-[#64748B] font-mono">{doc.category}</p>
                  </td>
                  {agents.map((ag) => {
                    const st = getCellState(ag.id, doc.id);
                    const busy = savingCell === `${ag.id}:${doc.id}`;
                    return (
                      <td key={ag.id} className="px-2 py-2 text-center">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void cycleCellState(ag.id, doc.id)}
                          className={`inline-flex items-center justify-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold border cursor-pointer transition-colors w-[94px] ${
                            st === 'allow'
                              ? 'bg-[#EFF6FF] border-[#0284C7] text-[#0369A1]'
                              : st === 'deny'
                                ? 'bg-[#FEF2F2] border-[#DC2626] text-[#DC2626]'
                                : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#64748B] hover:border-[#0284C7]'
                          }`}
                        >
                          {st === 'allow' ? (
                            <>
                              <Check className="h-3 w-3" /> Cho phép
                            </>
                          ) : st === 'deny' ? (
                            <>
                              <X className="h-3 w-3" /> Cấm xem
                            </>
                          ) : (
                            <>
                              <Minus className="h-3 w-3" /> Theo kênh
                            </>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
