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
  messaging: 'Nhắn tin & CSKH',
  crm: 'CRM & Dữ liệu',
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
                `Đã đồng bộ ${ids.length} Fanpage từ Facebook! Chọn những Fanpage bạn muốn bật chạy ngay bên dưới.`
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
    setNotice(`Đã ngắt kết nối ${conn.platformName}.`);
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
        `Đã kích hoạt ${selectedPickIds.length}/${pickPageIds.length} Fanpage. Các trang chưa chọn đã chuyển sang Tạm dừng (bật lại bất cứ lúc nào).`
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
    <div className="space-y-5">
      {/* Clean Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0284C7]">
            Bước 1 / 4 · Nguồn dữ liệu &amp; Kênh bán hàng
          </p>
          <h2 className="font-serif text-2xl font-semibold text-[#0F172A] mt-0.5">
            Kết nối nền tảng 1-Click
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
            Đăng nhập 1 lần để nối các kênh bán hàng &amp; làm việc. Sau khi nối xong, sang mục{' '}
            <Link href="/workspace/nhan-su" className="text-[#0284C7] font-semibold hover:underline">
              Nhân sự AI
            </Link>{' '}
            để chọn ai trực kênh nào.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-white p-0.5 text-xs">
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
              Đã kết nối ({connectedCount})
            </button>
          </div>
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

      {/* Clean Compact Platform List */}
      <div className="rounded-xl border border-[#CBD5E1] bg-white divide-y divide-[#E2E8F0] overflow-hidden">
        {visiblePlatforms.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            Chưa có nền tảng nào trong mục này.
          </div>
        ) : (
          visiblePlatforms.map((platform) => {
            const platformConns = connections.filter((c) => c.platformId === platform.id);
            const hasConnected = platformConns.length > 0;
            const locked = !platform.allowedPlans.includes(user.plan);

            return (
              <div key={platform.id} className="p-4 sm:px-5 space-y-3 hover:bg-[#F8FAFC]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <PlatformLogo slugOrId={platform.slug || platform.id} size={40} />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-[#0F172A]">{platform.name}</h3>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569]">
                          {CATEGORY_LABELS[platform.category]}
                        </span>
                        {hasConnected && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857]">
                            {platformConns.length} kênh đã nối
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                            platform.oauth.personalFriendly
                              ? 'bg-[#EFF6FF] border-[#BAE6FD] text-[#0369A1]'
                              : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#64748B]'
                          }`}
                        >
                          {platform.oauth.accountEligibilityNote}
                        </span>
                        {locked && !hasConnected && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#EFF6FF] border border-[#BAE6FD] text-[#0369A1]">
                            <Lock className="h-2.5 w-2.5" />
                            Mythos
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#64748B]">{platform.description}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOneClickConnect(platform)}
                      className={`inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold px-3.5 py-2 cursor-pointer transition-colors ${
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
                </div>

                {/* Multi-Asset Sub-list: Every Fanpage / Shop / Sheet / Gmail under this Platform */}
                {hasConnected && (
                  <div className="sm:pl-[54px] space-y-2">
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] divide-y divide-[#E2E8F0] overflow-hidden">
                      {platformConns.map((conn) => (
                        <div key={conn.id} className="p-3 space-y-2 bg-white">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-[#0F172A]">
                                  {conn.accountLabel}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border text-[10px] font-bold px-2 py-0.5 ${
                                    conn.isPaused
                                      ? 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]'
                                      : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                                  }`}
                                >
                                  {conn.isPaused ? 'Tạm dừng' : 'Đang chạy'}
                                </span>
                                <span className="font-mono text-[10px] text-[#94A3B8]">
                                  {conn.id}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#64748B]">
                                {conn.assignedAgentIds.length > 0
                                  ? `${conn.assignedAgentIds.length} nhân sự trực (${conn.assignedAgentIds.join(', ')})`
                                  : 'Chưa gán nhân sự trực tiếp · Có thể gắn trong Template Bước 3'}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <Link
                                href={`/workspace/kenh-ket-noi/${encodeURIComponent(conn.id)}`}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold px-3 py-1.5"
                              >
                                Quản lý
                                <ArrowRight className="h-3.5 w-3.5" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleDisconnect(conn)}
                                className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#DC2626] hover:border-[#FECACA] cursor-pointer"
                                title="Ngắt kết nối kênh này"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {conn.widgetSnippet && (
                            <div className="rounded-md border border-[#BAE6FD] bg-[#EFF6FF] px-3 py-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <code className="text-[11px] font-mono text-[#0F172A] truncate">
                                {conn.widgetSnippet}
                              </code>
                              <button
                                type="button"
                                onClick={() => handleCopySnippet(conn.id, conn.widgetSnippet || '')}
                                className="inline-flex items-center gap-1 rounded bg-white border border-[#BAE6FD] px-2 py-0.5 text-[11px] font-semibold text-[#0284C7] cursor-pointer shrink-0 self-start sm:self-auto"
                              >
                                {copiedWidgetId === conn.id ? (
                                  <>
                                    <Check className="h-3 w-3" />
                                    Đã copy
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    Copy mã nhúng
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Next Step Banner */}
      <div className="rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-[#0369A1]">
          <strong>Bước tiếp theo:</strong> Chọn các vị trí Nhân sự AI và tích chọn kênh phụ trách
          (1 nhân sự có thể trực nhiều nền tảng cùng lúc).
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
