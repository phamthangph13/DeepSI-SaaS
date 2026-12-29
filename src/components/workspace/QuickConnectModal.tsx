'use client';

import { useState, type FormEvent } from 'react';
import { X, Plug, ShieldCheck, Copy, Check, ExternalLink } from 'lucide-react';
import type { PlatformItem } from '@/lib/cmsStore';
import type { PlatformOAuthDescriptor } from '@/lib/platformOAuth';
import { PlatformLogo } from '@/components/shared/PlatformLogo';

export interface EnrichedPlatform extends PlatformItem {
  oauth: PlatformOAuthDescriptor & {
    startUrl: string;
    callbackUrl: string;
  };
}

export function QuickConnectModal({
  platform,
  defaultAccountName,
  onClose,
  onSuccess,
}: {
  platform: EnrichedPlatform;
  defaultAccountName: string;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}) {
  const isTelegram = platform.oauth.provider === 'telegram';
  const [accountLabel, setAccountLabel] = useState(defaultAccountName);
  const [tgMode, setTgMode] = useState<'bot_token' | 'deep_link'>('bot_token');
  const [tgBotToken, setTgBotToken] = useState('');
  const [tgDeepLink, setTgDeepLink] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [copiedCb, setCopiedCb] = useState(false);

  const handleCopyCallback = async () => {
    try {
      await navigator.clipboard.writeText(platform.oauth.callbackUrl);
      setCopiedCb(true);
      setTimeout(() => setCopiedCb(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleTelegramDeepLink = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/workspace/telegram/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'deep_link', platformId: platform.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể tạo Deep Link Telegram.');
        return;
      }
      setTgDeepLink(data.deepLinkUrl || '');
      if (data.deepLinkUrl) {
        window.open(data.deepLinkUrl, '_blank', 'noopener,noreferrer');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleQuickConnect = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (isTelegram) {
        const res = await fetch('/api/workspace/telegram/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'bot_token',
            platformId: platform.id,
            botToken: tgBotToken.trim(),
            accountLabel: accountLabel.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Không thể kết nối Bot Telegram.');
          return;
        }
        await onSuccess();
        onClose();
        return;
      }

      const res = await fetch('/api/workspace/platforms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platformId: platform.id,
          accountLabel: accountLabel.trim(),
          assignedAgentIds: [],
          createNew: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể kết nối nền tảng.');
        return;
      }
      await onSuccess();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[#CBD5E1] bg-white overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E2E8F0] bg-[#EFF6FF] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <PlatformLogo slugOrId={platform.slug || platform.id} size={38} />
            <div className="min-w-0">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#0369A1]">
                {platform.oauth.protocolLabel}
              </span>
              <h3 className="font-serif text-lg font-semibold text-[#0F172A] truncate">
                Kết nối {platform.name}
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

        <form onSubmit={handleQuickConnect} className="p-5 space-y-4">
          <div className="rounded-lg border border-[#BAE6FD] bg-[#F8FAFC] p-3.5 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-[#0369A1]">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Quyền OAuth chính thức được yêu cầu</span>
            </div>
            <p className="text-[#475569] leading-relaxed">{platform.oauth.docsNote}</p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {platform.oauth.scopes.map((sc) => (
                <span
                  key={sc}
                  className="font-mono text-[10px] px-2 py-0.5 rounded bg-white border border-[#CBD5E1] text-[#334155]"
                >
                  {sc}
                </span>
              ))}
            </div>
          </div>

          {!platform.oauth.configured && platform.oauth.envKeys.length > 0 && (
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2 text-[11px] text-[#475569]">
              <p className="font-semibold text-[#0F172A]">
                Chế độ kết nối nhanh (chưa nạp khóa App OAuth trong môi trường server)
              </p>
              <p>
                Khi bạn thêm{' '}
                <span className="font-mono text-[#0369A1]">
                  {platform.oauth.envKeys.join(', ')}
                </span>{' '}
                vào <code className="font-mono">.env.local</code>, nút 1-Click sẽ tự mở trang đăng
                nhập chính thức của {platform.name}.
              </p>
              <div className="flex items-center gap-1.5 bg-white border border-[#CBD5E1] rounded px-2 py-1">
                <code className="text-[10px] font-mono truncate flex-1 text-[#334155]">
                  {platform.oauth.callbackUrl}
                </code>
                <button
                  type="button"
                  onClick={handleCopyCallback}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0284C7] cursor-pointer shrink-0"
                >
                  {copiedCb ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedCb ? 'Đã copy' : 'Copy Callback'}
                </button>
              </div>
            </div>
          )}

          {isTelegram ? (
            <div className="space-y-3.5">
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setTgMode('bot_token');
                  }}
                  className={`rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
                    tgMode === 'bot_token'
                      ? 'bg-[#0284C7] text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  Bot riêng (@BotFather)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setTgMode('deep_link');
                  }}
                  className={`rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
                    tgMode === 'deep_link'
                      ? 'bg-[#0284C7] text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  Bot DeepSI 1-Click
                </button>
              </div>

              {tgMode === 'bot_token' ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                      Telegram Bot Token (lấy từ @BotFather) *
                    </label>
                    <input
                      type="text"
                      required
                      value={tgBotToken}
                      onChange={(e) => setTgBotToken(e.target.value)}
                      placeholder="VD: 7428192011:AAHxxxxxxxxxxxxxxxxxxxxxxxx"
                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-mono text-[#0F172A]"
                    />
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      Mở Telegram tìm <strong>@BotFather</strong> → gõ <code>/newbot</code> → dán
                      Token vào đây. Hệ thống tự xác thực và cài Webhook 24/7 + lệnh tạo Workflow{' '}
                      <code>/create</code>.
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                      Tên hiển thị (tuỳ chọn, mặc định lấy @username của Bot)
                    </label>
                    <input
                      type="text"
                      value={accountLabel}
                      onChange={(e) => setAccountLabel(e.target.value)}
                      placeholder="VD: Bot CSKH & Tạo Workflow DeepSI"
                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A]"
                    />
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3.5 space-y-2.5 text-xs text-[#0369A1]">
                  <p className="font-semibold text-[#0F172A]">
                    Liên kết 1-Click với Bot chính thức của DeepSI
                  </p>
                  <p className="leading-relaxed">
                    Bấm nút bên dưới để mở Telegram và nhấn <strong>Start</strong>. Sau 2 giây, bạn
                    có thể nhắn <code>/create</code>, <code>/workflows</code>, <code>/status</code>{' '}
                    để tạo &amp; điều khiển Agent Workflow ngay trên điện thoại.
                  </p>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleTelegramDeepLink}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold py-2.5 cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {saving ? 'Đang tạo liên kết...' : 'Mở Telegram & Liên kết 1-Click'}
                  </button>
                  {tgDeepLink && (
                    <a
                      href={tgDeepLink}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-center font-mono text-[11px] underline text-[#0284C7] break-all"
                    >
                      {tgDeepLink}
                    </a>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                Tên Fanpage / OA / Gian hàng / Tài khoản muốn kết nối *
              </label>
              <input
                type="text"
                required
                value={accountLabel}
                onChange={(e) => setAccountLabel(e.target.value)}
                placeholder={`VD: ${platform.name} chính thức của cửa hàng`}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2.5 text-sm text-[#0F172A]"
              />
            </div>
          )}

          {error && (
            <p className="text-xs text-[#DC2626] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#475569] cursor-pointer"
            >
              Hủy
            </button>
            {!isTelegram && platform.oauth.configured && (
              <a
                href={platform.oauth.startUrl}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#0284C7] bg-[#EFF6FF] text-[#0369A1] px-4 py-2 text-xs font-semibold"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Mở OAuth chính thức
              </a>
            )}
            {!(isTelegram && tgMode === 'deep_link') && (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Plug className="h-3.5 w-3.5" />
                {saving
                  ? 'Đang kích hoạt...'
                  : isTelegram
                    ? 'Kết nối Bot & Cài Webhook 24/7'
                    : 'Xác nhận kết nối 1-Click'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
