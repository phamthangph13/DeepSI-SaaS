'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Plug,
  CheckCircle2,
  Trash2,
  AlertCircle,
  Lock,
  Copy,
  Check,
  ExternalLink,
  ArrowRight,
  X,
  Plus,
} from 'lucide-react';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { useAuthModal } from '@/components/auth/AuthModalContext';
import {
  QuickConnectModal,
  type EnrichedPlatform,
} from '@/components/workspace/QuickConnectModal';
import { PlatformLogo } from '@/components/shared/PlatformLogo';
import type { PlatformConnection } from '@/lib/cmsStore';

const CATEGORY_LABELS: Record<EnrichedPlatform['category'], string> = {
  messaging: 'CSKH',
  crm: 'Dữ liệu',
  ecommerce: 'Sàn TMĐT',
  'hr-ops': 'HR & Vận hành',
};

export default function WorkspacePlatformsPage() {
  const { user } = useWorkspace();
  const { openCheckoutModal } = useAuthModal();

  const [platforms, setPlatforms] = useState<EnrichedPlatform[]>([]);
  const [connections, setConnections] = useState<PlatformConnection[]>([]);
  const [filter, setFilter] = useState<'all' | 'connected'>('all');
  const [quickModalPlatform, setQuickModalPlatform] = useState<EnrichedPlatform | null>(null);
  const [copiedWidgetId, setCopiedWidgetId] = useState<string | null>(null);
  const [pickPageIds, setPickPageIds] = useState<string[]>([]);
  const [selectedPickIds, setSelectedPickIds] = useState<string[]>([]);
  const [savingPick, setSavingPick] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadData = async () => {
    const res = await fetch('/api/workspace/platforms');
    if (res.ok) {
      const data = await res.json();
      setPlatforms(data.platforms ?? []);
      setConnections(data.connections ?? []);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/workspace/platforms');
      if (!active) return;
      if (res.ok) {
        const data = await res.json();
        const loadedPlatforms = (data.platforms ?? []) as EnrichedPlatform[];
        setPlatforms(loadedPlatforms);
        setConnections(data.connections ?? []);

        if (typeof window !== 'undefined') {
          const sp = new URLSearchParams(window.location.search);
          const connectedId = sp.get('connected');
          const setupId = sp.get('setupPlatform');
          const oauthErr = sp.get('oauthError');
          const pickPagesRaw = sp.get('pickPages');

          if (pickPagesRaw) {
            const ids = pickPagesRaw
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
            if (ids.length > 1) {
              setPickPageIds(ids);
              setSelectedPickIds(ids);
              setNotice(
                `Đã đồng bộ ${ids.length} Fanpage từ Facebook! Chọn những Fanpage bạn muốn bật chạy ngay.`
              );
            }
          } else if (connectedId) {
            const p = loadedPlatforms.find((item) => item.id === connectedId);
            setNotice(`Đã kết nối tự động 1-Click với ${p?.name || connectedId}.`);
          } else if (setupId) {
            const p = loadedPlatforms.find((item) => item.id === setupId);
            if (p) setQuickModalPlatform(p);
          } else if (oauthErr) {
            setError(`Không thể hoàn tất đăng nhập OAuth (${oauthErr}). Vui lòng thử lại.`);
          }

          if (connectedId || setupId || oauthErr || pickPagesRaw) {
            window.history.replaceState({}, '', '/workspace/kenh-ket-noi');
          }
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleOneClickConnect = (platform: EnrichedPlatform) => {
    setError('');
    setNotice('');
    if (!platform.allowedPlans.includes(user.plan)) {
      openCheckoutModal('6m');
      return;
    }
    if (platform.oauth.configured && platform.oauth.autoConnectType !== 'quick') {
      window.location.assign(platform.oauth.startUrl);
      return;
    }
    setQuickModalPlatform(platform);
  };

  const handleDisconnect = async (conn: PlatformConnection) => {
    if (!window.confirm(`Ngắt kết nối ${conn.platformName} (${conn.accountLabel})?`)) return;
    await fetch(`/api/workspace/platforms?id=${encodeURIComponent(conn.id)}`, {
      method: 'DELETE',
    });
    setNotice(`Đã ngắt kết nối ${conn.accountLabel}.`);
    await loadData();
  };

  const handleCopySnippet = async (connId: string, snippet: string) => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedWidgetId(connId);
      setTimeout(() => setCopiedWidgetId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleApplyPagePicker = async () => {
    setSavingPick(true);
    try {
      await Promise.all(
        pickPageIds.map((cid) =>
          fetch(`/api/workspace/platforms/${encodeURIComponent(cid)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ isPaused: !selectedPickIds.includes(cid) }),
          })
        )
      );
      setPickPageIds([]);
      setNotice(
        `Đã kích hoạt ${selectedPickIds.length}/${pickPageIds.length} Fanpage. Các trang bỏ chọn đã tạm dừng.`
      );
      await loadData();
    } finally {
      setSavingPick(false);
    }
  };

  const connectedCount = connections.filter((c) => c.status === 'connected').length;
  const visiblePlatforms =
    filter === 'connected'
      ? platforms.filter((p) => connections.some((c) => c.platformId === p.id))
      : platforms;

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0284C7]">
            Bước 1 / 4 · Nguồn dữ liệu &amp; Kênh bán hàng
          </p>
          <h2 className="font-serif text-2xl font-semibold text-[#0F172A] mt-0.5">
            Kết nối nền tảng 1-Click
          </h2>
        </div>

        <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-white p-0.5 text-xs shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
              filter === 'all' ? 'bg-[#EFF6FF] text-[#0284C7]' : 'text-[#64748B]'
            }`}
          >
            Tất cả ({platforms.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('connected')}
            className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
              filter === 'connected' ? 'bg-[#EFF6FF] text-[#0284C7]' : 'text-[#64748B]'
            }`}
          >
            Đã nối ({connectedCount})
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-[#0369A1]">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#991B1B]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Compact 3-Column Platform Grid */}
      {visiblePlatforms.length === 0 ? (
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-8 text-center text-sm text-[#64748B]">
          Chưa có nền tảng nào trong mục này.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {visiblePlatforms.map((platform) => {
            const platformConns = connections.filter((c) => c.platformId === platform.id);
            const hasConnected = platformConns.length > 0;
            const locked = !platform.allowedPlans.includes(user.plan);

            return (
              <div
                key={platform.id}
                className={`rounded-xl border bg-white p-4 flex flex-col justify-between gap-3 transition-colors ${
                  hasConnected ? 'border-[#7DD3FC]' : 'border-[#CBD5E1] hover:border-[#94A3B8]'
                }`}
              >
                <div className="space-y-2.5">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlatformLogo slugOrId={platform.slug || platform.id} size={34} />
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[#0F172A] truncate">
                          {platform.name}
                        </h3>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569]">
                            {CATEGORY_LABELS[platform.category]}
                          </span>
                          {hasConnected && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857]">
                              {platformConns.length} kênh
                            </span>
                          )}
                          {locked && !hasConnected && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EFF6FF] border border-[#BAE6FD] text-[#0369A1]">
                              <Lock className="h-2.5 w-2.5" />
                              Mythos
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Short Eligibility + Description */}
                  <p className="text-[11px] font-medium text-[#0369A1] bg-[#EFF6FF] border border-[#BAE6FD] rounded-md px-2 py-1 line-clamp-1">
                    {platform.oauth.accountEligibilityNote}
                  </p>
                  <p className="text-xs text-[#64748B] leading-relaxed line-clamp-2">
                    {platform.description}
                  </p>

                  {/* Compact Multi-Asset List inside Card */}
                  {hasConnected && (
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] divide-y divide-[#E2E8F0] overflow-hidden">
                      {platformConns.map((conn) => (
                        <div key={conn.id} className="px-2.5 py-2 bg-white space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${
                                  conn.isPaused ? 'bg-[#D97706]' : 'bg-[#059669]'
                                }`}
                                title={conn.isPaused ? 'Đang tạm dừng' : 'Đang chạy'}
                              />
                              <span
                                className="text-xs font-semibold text-[#0F172A] truncate"
                                title={conn.accountLabel}
                              >
                                {conn.accountLabel}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {conn.widgetSnippet && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopySnippet(conn.id, conn.widgetSnippet || '')
                                  }
                                  className="p-1 rounded border border-[#BAE6FD] bg-[#EFF6FF] text-[#0284C7] cursor-pointer"
                                  title="Copy mã nhúng"
                                >
                                  {copiedWidgetId === conn.id ? (
                                    <Check className="h-3 w-3" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                </button>
                              )}
                              <Link
                                href={`/workspace/kenh-ket-noi/${encodeURIComponent(conn.id)}`}
                                className="rounded-md bg-[#EFF6FF] border border-[#BAE6FD] hover:bg-[#E0F2FE] text-[#0369A1] text-[11px] font-semibold px-2 py-0.5"
                              >
                                Quản lý
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleDisconnect(conn)}
                                className="p-1 rounded border border-[#E2E8F0] text-[#94A3B8] hover:text-[#DC2626] hover:border-[#FECACA] cursor-pointer"
                                title="Ngắt kết nối"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Card Footer CTA */}
                <button
                  type="button"
                  onClick={() => handleOneClickConnect(platform)}
                  className={`w-full inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold px-3 py-2 cursor-pointer transition-colors ${
                    locked
                      ? 'border border-[#CBD5E1] bg-white text-[#475569] hover:border-[#0284C7]'
                      : hasConnected
                        ? 'border border-[#0284C7] bg-[#EFF6FF] hover:bg-[#E0F2FE] text-[#0369A1]'
                        : 'bg-[#0284C7] hover:bg-[#0369A1] text-white'
                  }`}
                >
                  {locked ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      Mở với Mythos
                    </>
                  ) : hasConnected ? (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      Thêm tài khoản / trang
                    </>
                  ) : platform.oauth.configured &&
                    platform.oauth.autoConnectType === 'oauth' ? (
                    <>
                      <ExternalLink className="h-3.5 w-3.5" />
                      {platform.oauth.buttonLabel}
                    </>
                  ) : (
                    <>
                      <Plug className="h-3.5 w-3.5" />
                      {platform.oauth.buttonLabel}
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Next Step Banner */}
      <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-[#0369A1]">
          <strong>Bước tiếp theo:</strong> Chọn các vị trí Nhân sự AI và tích chọn kênh/Fanpage phụ
          trách.
        </p>
        <Link
          href="/workspace/nhan-su"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3.5 py-2 shrink-0 self-start sm:self-auto"
        >
          Sang Nhân sự AI
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {quickModalPlatform && (
        <QuickConnectModal
          platform={quickModalPlatform}
          defaultAccountName={`${user.businessName || 'Cửa hàng'} — ${quickModalPlatform.name}`}
          onClose={() => setQuickModalPlatform(null)}
          onSuccess={async () => {
            await loadData();
            setNotice(`Đã kết nối tự động với ${quickModalPlatform.name}.`);
          }}
        />
      )}

      {/* Multi-Fanpage Picker Modal after Facebook 1-Click OAuth */}
      {pickPageIds.length > 1 && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] bg-[#EFF6FF] flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#0369A1]">
                  Đồng bộ nhiều Fanpage Facebook
                </p>
                <h3 className="font-serif text-lg font-semibold text-[#0F172A]">
                  Chọn Fanpage muốn bật chạy ngay ({selectedPickIds.length}/{pickPageIds.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPickPageIds([])}
                className="p-1.5 rounded-lg border border-[#BAE6FD] bg-white text-[#475569] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-[#475569]">
                Tài khoản Facebook của bạn quản lý nhiều Fanpage. Tích chọn 1 hoặc nhiều trang bạn
                muốn bật chạy tự động (trang bỏ chọn sẽ tạm dừng để bạn bật lại sau).
              </p>
              <div className="rounded-lg border border-[#E2E8F0] divide-y divide-[#E2E8F0] max-h-64 overflow-y-auto">
                {pickPageIds.map((cid) => {
                  const c = connections.find((item) => item.id === cid);
                  if (!c) return null;
                  const checked = selectedPickIds.includes(cid);
                  return (
                    <label
                      key={cid}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PlatformLogo slugOrId="facebook-fanpage" size={26} />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0F172A] truncate">
                            {c.accountLabel}
                          </p>
                          <p className="text-[10px] font-mono text-[#64748B]">
                            Page ID: {c.providerAccountId}
                          </p>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedPickIds((prev) =>
                            e.target.checked ? [...prev, cid] : prev.filter((x) => x !== cid)
                          )
                        }
                        className="h-4 w-4 accent-[#0284C7] shrink-0"
                      />
                    </label>
                  );
                })}
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedPickIds(
                      selectedPickIds.length === pickPageIds.length ? [] : [...pickPageIds]
                    )
                  }
                  className="text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
                >
                  {selectedPickIds.length === pickPageIds.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                </button>
                <button
                  type="button"
                  disabled={savingPick}
                  onClick={handleApplyPagePicker}
                  className="rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 cursor-pointer"
                >
                  {savingPick ? 'Đang áp dụng...' : 'Áp dụng lựa chọn'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
