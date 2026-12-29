'use client';

const SHIRT_PALETTE = [
  '#0284C7',
  '#0EA5E9',
  '#0369A1',
  '#059669',
  '#0D9488',
  '#F97316',
  '#475569',
  '#2563EB',
];

const HAIR_PALETTE = ['#0F172A', '#6B3E26', '#334155', '#78350F', '#1E293B', '#D97706'];
const SKIN_PALETTE = ['#FDE68A', '#FDBA74', '#FED7AA'];

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function PixelAgentAvatar({
  agentId,
  active = false,
  shirtColor,
  hairColor,
  size = 44,
}: {
  agentId: string;
  active?: boolean;
  shirtColor?: string;
  hairColor?: string;
  size?: number;
}) {
  const h = hashId(agentId);
  const shirt = shirtColor || SHIRT_PALETTE[h % SHIRT_PALETTE.length];
  const hair = hairColor || HAIR_PALETTE[(h >> 3) % HAIR_PALETTE.length];
  const skin = SKIN_PALETTE[(h >> 5) % SKIN_PALETTE.length];

  return (
    <div
      className={`relative inline-flex items-center justify-center rounded-lg border shrink-0 ${
        active ? 'border-[#0284C7] bg-[#EFF6FF]' : 'border-[#E2E8F0] bg-[#F8FAFC]'
      }`}
      style={{ width: size, height: size }}
    >
      <svg
        width={Math.round(size * 0.78)}
        height={Math.round(size * 0.78)}
        viewBox="0 0 12 14"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        {/* Hair */}
        <rect x="2" y="1" width="8" height="2" fill={hair} />
        <rect x="2" y="2" width="1" height="2" fill={hair} />
        <rect x="9" y="2" width="1" height="2" fill={hair} />
        {/* Head */}
        <rect x="3" y="3" width="6" height="4" fill={skin} />
        {/* Eyes */}
        <rect x="4" y="4" width="1" height="1" fill="#0F172A" />
        <rect x="7" y="4" width="1" height="1" fill="#0F172A" />
        {/* Torso / Shirt */}
        <rect x="2" y="7" width="8" height="4" fill={shirt} />
        {/* Arms */}
        <rect x="1" y={active ? 7 : 8} width="1" height="3" fill={shirt} />
        <rect x="10" y={active ? 8 : 7} width="1" height="3" fill={shirt} />
        {/* Hands */}
        <rect x="1" y={active ? 10 : 11} width="1" height="1" fill={skin} />
        <rect x="10" y={active ? 11 : 10} width="1" height="1" fill={skin} />
        {/* Pants */}
        <rect x="3" y="11" width="2" height="2" fill="#1E293B" />
        <rect x="7" y="11" width="2" height="2" fill="#1E293B" />
      </svg>

      {active && (
        <span
          className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-[#059669] border-2 border-white"
          title="Đang trực ca 24/7"
        />
      )}
    </div>
  );
}
