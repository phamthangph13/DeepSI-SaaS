'use client';

function detectBrand(slugOrId: string): string {
  const s = slugOrId.toLowerCase();
  if (s.includes('facebook') || s.includes('fb') || s.includes('messenger')) return 'facebook';
  if (s.includes('zalo')) return 'zalo';
  if (s.includes('sheet') || s.includes('crm') || s.includes('google')) return 'sheets';
  if (s.includes('shopee')) return 'shopee';
  if (s.includes('tiktok')) return 'tiktok';
  if (s.includes('email') || s.includes('gmail') || s.includes('mail') || s.includes('hrm'))
    return 'email';
  if (s.includes('insta') || s.includes('ig')) return 'instagram';
  if (s.includes('telegram') || s.includes('tg')) return 'telegram';
  if (s.includes('web') || s.includes('chat')) return 'website';
  return 'generic';
}

export function PlatformLogo({
  slugOrId,
  size = 32,
}: {
  slugOrId: string;
  size?: number;
}) {
  const brand = detectBrand(slugOrId);
  const iconSize = Math.round(size * 0.62);
  const radius = size >= 30 ? 'rounded-lg' : 'rounded-md';

  if (brand === 'facebook') {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radius} bg-[#1877F2] text-white shrink-0`}
        aria-hidden="true"
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M13.5 21v-8.2h2.75l.41-3.2H13.5V7.55c0-.93.26-1.56 1.59-1.56h1.7V3.13A22.7 22.7 0 0 0 14.32 3c-2.45 0-4.12 1.49-4.12 4.24v2.36H7.45v3.2h2.75V21h3.3z" />
        </svg>
      </span>
    );
  }

  if (brand === 'zalo') {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radius} bg-[#0068FF] text-white shrink-0 font-sans font-extrabold select-none`}
        aria-hidden="true"
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
          <path
            d="M4.5 6.5h15l-11 11h11"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  if (brand === 'sheets') {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radius} bg-[#0F9D58] text-white shrink-0`}
        aria-hidden="true"
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
          <rect x="4" y="3" width="16" height="18" rx="2" stroke="currentColor" strokeWidth="2" />
          <line x1="4" y1="9" x2="20" y2="9" stroke="currentColor" strokeWidth="1.8" />
          <line x1="4" y1="15" x2="20" y2="15" stroke="currentColor" strokeWidth="1.8" />
          <line x1="10" y1="9" x2="10" y2="21" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </span>
    );
  }

  if (brand === 'shopee') {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radius} bg-[#EE4D2D] text-white shrink-0`}
        aria-hidden="true"
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
          <path
            d="M6 8h12l-1 12H7L6 8z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M9 8V6a3 3 0 0 1 6 0v2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M14 12.2c0-.9-.8-1.4-2-1.4s-2 .5-2 1.3c0 .9.9 1.2 2 1.4 1.1.2 2 .6 2 1.5 0 .9-.8 1.5-2 1.5s-2-.5-2-1.4"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }

  if (brand === 'tiktok') {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radius} bg-[#0F172A] text-white shrink-0`}
        aria-hidden="true"
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5 2.59 2.59 0 0 1-2.59-2.59 2.59 2.59 0 0 1 2.59-2.59c.27 0 .53.04.77.12V9.68a5.7 5.7 0 0 0-.77-.05 5.68 5.68 0 0 0-5.68 5.68A5.68 5.68 0 0 0 9.86 21a5.68 5.68 0 0 0 5.68-5.68V9.02a7.34 7.34 0 0 0 4.28 1.37V7.3a4.28 4.28 0 0 1-3.22-1.48z" />
        </svg>
      </span>
    );
  }

  if (brand === 'email') {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radius} bg-[#EA4335] text-white shrink-0`}
        aria-hidden="true"
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
          <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="2" />
          <path
            d="M4 7l8 6 8-6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  if (brand === 'instagram') {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radius} bg-[#E1306C] text-white shrink-0`}
        aria-hidden="true"
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
          <rect x="4" y="4" width="16" height="16" rx="4" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="12" r="3.5" stroke="currentColor" strokeWidth="2" />
          <circle cx="17" cy="7" r="1" fill="currentColor" />
        </svg>
      </span>
    );
  }

  if (brand === 'telegram') {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radius} bg-[#229ED9] text-white shrink-0`}
        aria-hidden="true"
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M20.66 4.35L3.3 11.04c-1.18.47-1.17 1.13-.22 1.43l4.46 1.39 10.31-6.5c.49-.3.93-.14.56.19l-8.35 7.54-.31 4.65c.46 0 .66-.21.92-.46l2.2-2.14 4.58 3.38c.84.46 1.45.22 1.66-.78l3-14.15c.31-1.24-.47-1.8-1.45-1.24z" />
        </svg>
      </span>
    );
  }

  // Website LiveChat / Generic
  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center ${radius} bg-[#0284C7] text-white shrink-0`}
      aria-hidden="true"
    >
      <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
        <path
          d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.4 0-2.72-.34-3.88-.94L3 20.5l1.44-5.12A8.46 8.46 0 0 1 4 11.5 8.5 8.5 0 1 1 21 11.5z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle cx="9.5" cy="11.5" r="1" fill="currentColor" />
        <circle cx="12.5" cy="11.5" r="1" fill="currentColor" />
        <circle cx="15.5" cy="11.5" r="1" fill="currentColor" />
      </svg>
    </span>
  );
}
