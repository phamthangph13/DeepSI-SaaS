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

          if (connectedId) {
            const p = loadedPlatforms.find((item) => item.id === connectedId);
            setNotice(`Đã kết nối tự động 1-Click với ${p?.name || connectedId}.`);
          } else if (setupId) {
            const p = loadedPlatforms.find((item) => item.id === setupId);
            if (p) setQuickModalPlatform(p);
          } else if (oauthErr) {
            setError(`Không thể hoàn tất đăng nhập OAuth (${oauthErr}). Vui lòng thử lại.`);
          }

          if (connectedId || setupId || oauthErr) {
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
            const conn = connections.find((c) => c.platformId === platform.id);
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
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                            platform.oauth.personalFriendly
                              ? 'bg-[#EFF6FF] border-[#BAE6FD] text-[#0369A1]'
                              : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#64748B]'
                          }`}
                        >
                          {platform.oauth.accountEligibilityNote}
                        </span>
                        {locked && !conn && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#EFF6FF] border border-[#BAE6FD] text-[#0369A1]">
                            <Lock className="h-2.5 w-2.5" />
                            Mythos
                          </span>
                        )}
                      </div>

                      {conn ? (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#475569]">
                          <span>
                            Tài khoản: <strong className="text-[#0F172A]">{conn.accountLabel}</strong>
                          </span>
                          <span className="text-[#CBD5E1]">·</span>
                          <Link
                            href="/workspace/nhan-su"
                            className="text-[#0284C7] font-semibold hover:underline"
                          >
                            {conn.assignedAgentIds.length > 0
                              ? `${conn.assignedAgentIds.length} nhân sự AI đang trực (${conn.assignedAgentIds.join(', ')})`
                              : 'Chưa gán nhân sự → Gán ngay'}
                          </Link>
                        </div>
                      ) : (
                        <p className="text-xs text-[#64748B]">{platform.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {conn ? (
                      <>
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg border text-xs font-semibold px-2.5 py-1.5 ${
                            conn.isPaused
                              ? 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]'
                              : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {conn.isPaused ? 'Tạm dừng' : 'Đã kết nối'}
                        </span>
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
                          className="p-2 rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#DC2626] hover:border-[#FECACA] cursor-pointer"
                          title="Ngắt kết nối"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOneClickConnect(platform)}
                        className={`inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold px-3.5 py-2 cursor-pointer transition-colors ${
                          locked
                            ? 'border border-[#CBD5E1] bg-white text-[#475569] hover:border-[#0284C7]'
                            : 'bg-[#0284C7] hover:bg-[#0369A1] text-white'
                        }`}
                      >
                        {locked ? (
                          <>
                            <Lock className="h-3.5 w-3.5" />
                            Mở với Mythos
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
                    )}
                  </div>
                </div>

                {/* Inline Embed Code only for Website LiveChat */}
                {conn?.widgetSnippet && (
                  <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <code className="text-[11px] font-mono text-[#0F172A] truncate">
                      {conn.widgetSnippet}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopySnippet(conn.id, conn.widgetSnippet || '')}
                      className="inline-flex items-center gap-1 rounded-md bg-white border border-[#BAE6FD] px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] cursor-pointer shrink-0 self-start sm:self-auto"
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
    </div>
  );
}
