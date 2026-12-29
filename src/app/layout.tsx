import type { Metadata } from 'next';
import { Be_Vietnam_Pro, JetBrains_Mono, Source_Serif_4 } from 'next/font/google';
import './globals.css';
import { siteConfig } from '@/data/siteConfig';
import { SiteChrome } from '@/components/layout/SiteChrome';
import { AuthModalProvider } from '@/components/auth/AuthModalContext';
import { AuthModalSheet } from '@/components/auth/AuthModalSheet';
import { MythosCheckoutModal } from '@/components/shared/MythosCheckoutModal';

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-be-vietnam',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const sourceSerif = Source_Serif_4({
  subsets: ['vietnamese', 'latin'],
  weight: ['500', '600', '700'],
  variable: '--font-source-serif',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} — ${siteConfig.slogan}`,
    template: `%s | ${siteConfig.shortName}`,
  },
  description: siteConfig.description,
  openGraph: {
    title: `${siteConfig.name} — ${siteConfig.slogan}`,
    description: siteConfig.description,
    type: 'website',
    locale: 'vi_VN',
  },
  other: {
    'zalo-platform-site-verification': 'RSESEBln7I5g-iPux_n3HpNZvsxPbZKpDpCt',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      className={`${beVietnamPro.variable} ${jetbrainsMono.variable} ${sourceSerif.variable}`}
      data-volume="quiet"
    >
      <body className="min-h-screen flex flex-col bg-white text-[#0F172A] antialiased">
        <AuthModalProvider>
          <SiteChrome>{children}</SiteChrome>
          <AuthModalSheet />
          <MythosCheckoutModal />
        </AuthModalProvider>
      </body>
    </html>
  );
}
