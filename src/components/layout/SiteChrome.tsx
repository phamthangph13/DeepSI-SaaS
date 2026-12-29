'use client';

import { Suspense, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { MobileStickyCTA } from '@/components/layout/MobileStickyCTA';

const APP_SHELL_PREFIXES = ['/workspace', '/it-support', '/admin'];

function SiteChromeInner({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '';
  const isAppShell = APP_SHELL_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (isAppShell) {
    return <main className="flex-1">{children}</main>;
  }

  return (
    <>
      <Header />
      <main className="flex-1">{children}</main>
      <Footer />
      <MobileStickyCTA />
    </>
  );
}

export function SiteChrome({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<main className="flex-1">{children}</main>}>
      <SiteChromeInner>{children}</SiteChromeInner>
    </Suspense>
  );
}
