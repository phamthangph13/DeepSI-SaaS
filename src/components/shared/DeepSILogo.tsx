export function DeepSILogoMark({
  size = 32,
  variant = 'light',
}: {
  size?: number;
  variant?: 'light' | 'dark';
}) {
  const isDark = variant === 'dark';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Left vertical pill: white on dark surface, deep navy on light surface */}
      <rect x="2" y="4" width="9" height="32" rx="4.5" fill={isDark ? '#FFFFFF' : '#001E2B'} />
      {/* Right sky-blue D-curve */}
      <path
        d="M14 4H21C30.3888 4 38 11.1634 38 20C38 28.8366 30.3888 36 21 36H14V4Z"
        fill={isDark ? '#38BDF8' : '#0EA5E9'}
      />
      {/* Eye circle: dark navy on dark surface (matching PDF page 2), white on light surface */}
      <circle cx="24" cy="20" r="7.5" fill={isDark ? '#001E2B' : '#FFFFFF'} />
      {/* Sky-blue pupil */}
      <circle cx="25.5" cy="20" r="3.4" fill={isDark ? '#38BDF8' : '#0EA5E9'} />
    </svg>
  );
}

export function DeepSILogo({
  size = 30,
  variant = 'light',
}: {
  size?: number;
  variant?: 'light' | 'dark';
}) {
  const isDark = variant === 'dark';
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <DeepSILogoMark size={size} variant={variant} />
      <span className="text-[21px] font-bold tracking-tight lowercase leading-none">
        <span className={isDark ? 'text-white' : 'text-[#001E2B]'}>deep</span>
        <span className={isDark ? 'text-[#38BDF8]' : 'text-[#0EA5E9]'}>si</span>
      </span>
    </span>
  );
}
