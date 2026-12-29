'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { PolicyDoc } from '@/lib/cmsStore';

export function LivePolicyOverride({
  slug,
  fallback,
}: {
  slug: PolicyDoc['slug'];
  fallback: ReactNode;
}) {
  const [livePolicy, setLivePolicy] = useState<PolicyDoc | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/public/catalog');
      if (!active || !res.ok) return;
      const data = await res.json();
      const found = (data.policies as PolicyDoc[] | undefined)?.find((p) => p.slug === slug);
      if (found && found.content?.trim()) {
        setLivePolicy(found);
      }
    })();
    return () => {
      active = false;
    };
  }, [slug]);

  if (!livePolicy) return <>{fallback}</>;

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E2E8F0] pb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0369A1] mb-2">
          CHÍNH SÁCH CHÍNH THỨC DEEPSI
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
          {livePolicy.title}
        </h1>
        {livePolicy.subtitle && (
          <p className="mt-2 text-sm text-[#475569]">{livePolicy.subtitle}</p>
        )}
        {livePolicy.updatedAt && (
          <p className="mt-1.5 font-mono text-[11px] text-[#64748B]">
            Cập nhật lần cuối: {new Date(livePolicy.updatedAt).toLocaleString('vi-VN')}
          </p>
        )}
      </div>

      <div className="text-sm sm:text-base text-[#334155] leading-relaxed whitespace-pre-wrap">
        {livePolicy.content}
      </div>
    </div>
  );
}
