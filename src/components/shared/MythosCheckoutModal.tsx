'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X, CheckCircle2, Copy, Check, ArrowRight } from 'lucide-react';
import { useAuthModal } from '@/components/auth/AuthModalContext';
import { MYTHOS_CYCLES, type MythosCycleConfig } from '@/data/pricing';
import { trackEvent } from '@/lib/tracking';

function FlatQRPlaceholder({ code }: { code: string }) {
  // Crisp flat SVG QR-style matrix (0 gradients) ready to swap with PayOS / SePay / VNPay QR URL
  const pattern = [
    [1, 1, 1, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1],
    [1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1],
    [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    [1, 0, 0, 0, 1, 0, 1, 1, 1, 0, 0, 0, 1],
    [1, 1, 1, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1],
    [0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0],
    [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0],
    [0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1],
    [1, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1],
    [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1],
    [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1, 0],
    [1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1],
    [1, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  ];

  return (
    <div className="inline-flex flex-col items-center border border-[#CBD5E1] bg-white p-3">
      <svg
        width="148"
        height="148"
        viewBox="0 0 13 13"
        shapeRendering="crispEdges"
        aria-label={`Mã QR thanh toán ${code}`}
      >
        <rect width="13" height="13" fill="#FFFFFF" />
        {pattern.map((row, y) =>
          row.map((cell, x) =>
            cell ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#0F172A" /> : null
          )
        )}
      </svg>
      <span className="mt-2 font-mono text-[10px] font-semibold text-[#0369A1]">
        VietQR · {code}
      </span>
    </div>
  );
}

export function MythosCheckoutModal() {
  const router = useRouter();
  const { isCheckoutOpen, cycle, setCycle, closeCheckoutModal, openAuthModal } = useAuthModal();
  const [cycles, setCycles] = useState<MythosCycleConfig[]>(MYTHOS_CYCLES);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [paid, setPaid] = useState(false);
  const [needsAuth, setNeedsAuth] = useState(false);

  useEffect(() => {
    if (!isCheckoutOpen) return;
    let active = true;
    (async () => {
      const res = await fetch('/api/public/catalog');
      if (!active || !res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.pricing?.mythosCycles) && data.pricing.mythosCycles.length === 4) {
        setCycles(data.pricing.mythosCycles);
      }
    })();
    return () => {
      active = false;
    };
  }, [isCheckoutOpen]);

  const activeCycle = cycles.find((c) => c.id === cycle) ?? cycles[2] ?? MYTHOS_CYCLES[2];
  const transferCode = `DEEPSI MYTHOS ${cycle.toUpperCase()}`;

  useEffect(() => {
    if (!isCheckoutOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCheckoutModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCheckoutOpen, closeCheckoutModal]);

  if (!isCheckoutOpen) return null;

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(transferCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleConfirmPayment = async () => {
    setConfirming(true);
    setNeedsAuth(false);
    try {
      const stateRes = await fetch('/api/workspace/state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'switch-plan', plan: 'mythos', billingCycle: cycle }),
      });

      if (stateRes.status === 401) {
        setNeedsAuth(true);
        return;
      }

      trackEvent('submit_lead_mythos', { source: 'qr-checkout', cycle });
      setPaid(true);
    } finally {
      setConfirming(false);
    }
  };

  const handleGoToWorkspace = () => {
    setPaid(false);
    closeCheckoutModal();
    router.push('/workspace');
    router.refresh();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
      onClick={closeCheckoutModal}
    >
      <div
        className="w-full max-w-[500px] bg-white border border-[#CBD5E1] overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] bg-[#EFF6FF] flex items-center justify-between gap-3">
          <div>
            <span className="font-mono text-[11px] font-semibold text-[#0369A1] uppercase">
              THANH TOÁN TỰ ĐỘNG QUA QR
            </span>
            <h2 id="checkout-modal-title" className="text-base sm:text-lg font-bold text-[#0F172A]">
              Kích hoạt Gói Mythos — Không giới hạn Token
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setPaid(false);
              closeCheckoutModal();
            }}
            aria-label="Đóng"
            className="p-1.5 border border-[#CBD5E1] bg-white text-[#475569] hover:text-[#0F172A] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {paid ? (
            <div className="border border-[#BAE6FD] bg-[#EFF6FF] p-5 space-y-4 text-center">
              <CheckCircle2 className="h-8 w-8 text-[#059669] mx-auto" />
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#0F172A]">
                  Đã kích hoạt Gói Mythos ({activeCycle.label})!
                </h3>
                <p className="text-xs sm:text-sm text-[#475569]">
                  Toàn bộ đội ngũ nhân sự CSKH &amp; Sales AI trên DeepSI-M1 và hạn mức không giới hạn token đã sẵn sàng trong
                  Workspace của bạn.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGoToWorkspace}
                className="w-full inline-flex items-center justify-center gap-2 bg-[#0369A1] hover:bg-[#075985] text-white text-sm font-semibold py-3 cursor-pointer"
              >
                Vào Workspace sử dụng ngay
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <>
              {/* Cycle Selector */}
              <div>
                <p className="text-xs font-semibold text-[#0F172A] mb-1.5">Chọn chu kỳ thanh toán:</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {cycles.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCycle(c.id)}
                      className={`py-2 px-1.5 text-xs font-semibold border cursor-pointer ${
                        cycle === c.id
                          ? 'bg-[#0369A1] text-white border-[#0369A1]'
                          : 'bg-[#F8FAFC] text-[#0F172A] border-[#CBD5E1] hover:bg-[#EFF6FF]'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* QR + Bank Info */}
              <div className="border border-[#CBD5E1] bg-[#F8FAFC] p-4 flex flex-col sm:flex-row items-center gap-4">
                <FlatQRPlaceholder code={cycle.toUpperCase()} />

                <div className="flex-1 w-full space-y-2 text-xs">
                  <div>
                    <span className="text-[#64748B]">Gói dịch vụ:</span>
                    <p className="font-bold text-[#0F172A] text-sm">
                      Mythos · {activeCycle.label}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Tổng thanh toán 1 lần:</span>
                    <p className="font-bold text-[#0369A1] text-base">
                      {activeCycle.totalPriceVnd.toLocaleString('vi-VN')}đ
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      Quy đổi {activeCycle.monthlyEquivalentDisplay}/tháng · {activeCycle.discountNote}
                    </p>
                  </div>
                  <div className="pt-1 border-t border-[#E2E8F0]">
                    <span className="text-[#64748B]">Nội dung chuyển khoản:</span>
                    <div className="mt-1 flex items-center justify-between gap-2 border border-[#CBD5E1] bg-white px-2.5 py-1.5">
                      <span className="font-mono font-bold text-[#0F172A]">{transferCode}</span>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="inline-flex items-center gap-1 text-[#0369A1] font-semibold cursor-pointer"
                      >
                        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied ? 'Đã chép' : 'Chép'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-[#64748B] leading-relaxed">
                Quét mã VietQR bằng ứng dụng ngân hàng bất kỳ. Hệ thống tự động đối soát và kích
                hoạt gói Mythos ngay sau khi nhận giao dịch (sẵn sàng gắn PayOS / SePay / VNPay).
              </p>

              {needsAuth && (
                <div className="border border-[#BAE6FD] bg-[#EFF6FF] p-3 text-xs text-[#0F172A] flex items-center justify-between gap-2">
                  <span>Vui lòng đăng nhập hoặc đăng ký tài khoản Email để kích hoạt gói Mythos.</span>
                  <button
                    type="button"
                    onClick={() => openAuthModal({ mode: 'register', plan: 'mythos', cycle })}
                    className="font-semibold text-[#0369A1] underline shrink-0 cursor-pointer"
                  >
                    Đăng nhập / Đăng ký
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={confirming}
                onClick={handleConfirmPayment}
                className="w-full inline-flex items-center justify-center gap-2 bg-[#0369A1] hover:bg-[#075985] disabled:opacity-60 text-white text-sm font-semibold py-3 cursor-pointer"
              >
                {confirming ? 'Đang xác nhận giao dịch...' : 'Tôi đã chuyển khoản — Kích hoạt Mythos'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
