'use client';

import { useEffect, useRef } from 'react';

export interface OfficeAgentDef {
  id: string;
  shortName: string;
  shirt: string;
  shirtShade: string;
  hair: string;
  hairHighlight: string;
  skin: string;
  pants: string;
  homeX: number; // logical coords in 448 x 148 panoramic space
  homeY: number;
  facing: 'up' | 'down' | 'left' | 'right';
}

export const OFFICE_AGENTS: OfficeAgentDef[] = [
  // Room 1 (Left: CSKH & Dữ liệu, x: 0..144)
  {
    id: 'AG-01',
    shortName: 'Trực chat',
    shirt: '#FFFFFF',
    shirtShade: '#CBD5E1',
    hair: '#6B3E26',
    hairHighlight: '#8D5524',
    skin: '#FDBA74',
    pants: '#1E293B',
    homeX: 46,
    homeY: 64,
    facing: 'up',
  },
  {
    id: 'AG-10',
    shortName: 'Ghi CRM',
    shirt: '#0EA5E9',
    shirtShade: '#0369A1',
    hair: '#1E293B',
    hairHighlight: '#475569',
    skin: '#FDE68A',
    pants: '#0F172A',
    homeX: 106,
    homeY: 64,
    facing: 'up',
  },
  // Room 2 (Center: Marketing & HR, x: 152..292)
  {
    id: 'AG-07',
    shortName: 'Bám lead',
    shirt: '#38BDF8',
    shirtShade: '#0284C7',
    hair: '#334155',
    hairHighlight: '#64748B',
    skin: '#FDE68A',
    pants: '#1E293B',
    homeX: 186,
    homeY: 84,
    facing: 'right',
  },
  {
    id: 'AG-02',
    shortName: 'Chốt đơn',
    shirt: '#F97316',
    shirtShade: '#C2410C',
    hair: '#0F172A',
    hairHighlight: '#334155',
    skin: '#FDBA74',
    pants: '#1E293B',
    homeX: 256,
    homeY: 84,
    facing: 'left',
  },
  // Room 3 (Right: Đặt lịch & Chăm sóc sau bán, x: 300..448)
  {
    id: 'AG-04',
    shortName: 'Đặt lịch',
    shirt: '#0284C7',
    shirtShade: '#0369A1',
    hair: '#0F172A',
    hairHighlight: '#334155',
    skin: '#FDE68A',
    pants: '#1E293B',
    homeX: 342,
    homeY: 76,
    facing: 'right',
  },
  {
    id: 'AG-03',
    shortName: 'Sau bán',
    shirt: '#0F172A',
    shirtShade: '#334155',
    hair: '#D97706',
    hairHighlight: '#FBBF24',
    skin: '#FDBA74',
    pants: '#334155',
    homeX: 396,
    homeY: 76,
    facing: 'left',
  },
];

// Two doorways connecting Room 1 <-> Room 2 <-> Room 3
const DOOR_1 = { x: 148, y: 102 };
const DOOR_2 = { x: 296, y: 102 };

export const HANDOFF_SPOTS: Record<
  string,
  { x: number; y: number; facing: 'up' | 'down' | 'left' | 'right' }
> = {
  'AG-01': { x: 46, y: 64, facing: 'up' },
  'AG-10': { x: 106, y: 64, facing: 'up' },
  'AG-07': { x: 186, y: 84, facing: 'right' },
  'AG-02': { x: 256, y: 84, facing: 'left' },
  'AG-04': { x: 342, y: 76, facing: 'right' },
  'AG-03': { x: 396, y: 76, facing: 'left' },
  MEETING_TABLE: { x: 369, y: 96, facing: 'up' },
  RECEPTION: { x: 406, y: 120, facing: 'down' },
};

interface AgentRuntime {
  def: OfficeAgentDef;
  x: number;
  y: number;
  facing: 'up' | 'down' | 'left' | 'right';
  waypoints: { x: number; y: number }[];
  targetFacing: 'up' | 'down' | 'left' | 'right';
  isMoving: boolean;
}

interface PixelOfficeCanvasProps {
  activeAgentId: string;
  targetSpotKey?: string;
  bubbleText: string;
  onSelectAgent: (agentId: string) => void;
}

const LOGICAL_W = 448;
const LOGICAL_H = 148;
const PX = 3; // 1344 x 444 crisp Retina backing buffer

function getRoom(x: number): 0 | 1 | 2 {
  if (x < 148) return 0;
  if (x < 296) return 1;
  return 2;
}

function buildPath(fromX: number, fromY: number, toX: number, toY: number) {
  const rFrom = getRoom(fromX);
  const rTo = getRoom(toX);
  const pts: { x: number; y: number }[] = [];

  if (rFrom !== rTo) {
    // Walk down to corridor y=102, pass through doorways cleanly
    pts.push({ x: fromX, y: 102 });
    if (rFrom < rTo) {
      if (rFrom === 0) pts.push({ x: DOOR_1.x + 12, y: DOOR_1.y });
      if (rTo === 2) pts.push({ x: DOOR_2.x + 12, y: DOOR_2.y });
    } else {
      if (rFrom === 2) pts.push({ x: DOOR_2.x - 12, y: DOOR_2.y });
      if (rTo === 0) pts.push({ x: DOOR_1.x - 12, y: DOOR_1.y });
    }
    pts.push({ x: toX, y: 102 });
  }
  pts.push({ x: toX, y: toY });
  return pts;
}

export function PixelOfficeCanvas({
  activeAgentId,
  targetSpotKey,
  bubbleText,
  onSelectAgent,
}: PixelOfficeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runtimesRef = useRef<AgentRuntime[]>(
    OFFICE_AGENTS.map((def) => ({
      def,
      x: def.homeX,
      y: def.homeY,
      facing: def.facing,
      waypoints: [],
      targetFacing: def.facing,
      isMoving: false,
    }))
  );
  const activeIdRef = useRef(activeAgentId);
  const bubbleRef = useRef(bubbleText);

  useEffect(() => {
    activeIdRef.current = activeAgentId;
    bubbleRef.current = bubbleText;

    runtimesRef.current.forEach((rt) => {
      if (rt.def.id === activeAgentId) {
        const spot =
          (targetSpotKey && HANDOFF_SPOTS[targetSpotKey]) ||
          HANDOFF_SPOTS[rt.def.id] || {
            x: rt.def.homeX,
            y: rt.def.homeY,
            facing: rt.def.facing,
          };
        rt.waypoints = buildPath(rt.x, rt.y, spot.x, spot.y);
        rt.targetFacing = spot.facing;
      } else {
        const dist = Math.hypot(rt.x - rt.def.homeX, rt.y - rt.def.homeY);
        if (dist > 2) {
          rt.waypoints = buildPath(rt.x, rt.y, rt.def.homeX, rt.def.homeY);
          rt.targetFacing = rt.def.facing;
        }
      }
    });
  }, [activeAgentId, targetSpotKey, bubbleText]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let tick = 0;

    const p = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x) * PX, Math.round(y) * PX, Math.round(w) * PX, Math.round(h) * PX);
    };

    const drawPlant = (x: number, y: number) => {
      p(x + 2, y + 9, 8, 5, '#451A03');
      p(x + 3, y + 10, 6, 3, '#92400E');
      p(x + 1, y + 8, 10, 2, '#78350F');
      p(x + 2, y + 8, 8, 1, '#D97706');
      p(x + 2, y + 2, 8, 6, '#14532D');
      p(x + 3, y + 2, 6, 5, '#15803D');
      p(x + 1, y + 4, 3, 3, '#16A34A');
      p(x + 8, y + 4, 3, 3, '#16A34A');
      p(x + 4, y + 0, 4, 3, '#22C55E');
    };

    const drawBookshelf = (x: number, y: number) => {
      p(x, y, 28, 16, '#451A03');
      p(x + 1, y + 1, 26, 14, '#78350F');
      p(x + 2, y + 2, 24, 5, '#1E293B');
      p(x + 2, y + 9, 24, 5, '#1E293B');
      const cols = ['#38BDF8', '#0284C7', '#E2E8F0', '#22C55E', '#FACC15', '#F97316'];
      cols.forEach((c, i) => {
        p(x + 3 + i * 3.5, y + 3, 2, 4, c);
        p(x + 3 + i * 3.5, y + 10, 2, 4, cols[(i + 2) % cols.length]);
      });
    };

    const drawChair = (x: number, y: number, color: string, shade: string) => {
      p(x, y, 10, 7, '#0F172A');
      p(x + 1, y + 1, 8, 5, shade);
      p(x + 1, y + 1, 8, 3, color);
    };

    const drawUpperDesk = (x: number, y: number, isActive: boolean, frame: number) => {
      p(x + 1, y + 13, 38, 2, '#CBD5E1');
      p(x, y, 40, 13, '#451A03');
      p(x + 1, y + 1, 38, 9, '#D97706');
      p(x + 1, y + 1, 38, 2, '#F59E0B');
      p(x + 1, y + 10, 38, 2, '#92400E');
      p(x + 2, y + 12, 3, 3, '#451A03');
      p(x + 35, y + 12, 3, 3, '#451A03');

      const mx = x + 12;
      const my = y - 8;
      p(mx, my, 16, 11, '#1E293B');
      p(mx + 1, my + 1, 14, 9, '#CBD5E1');
      p(mx + 2, my + 2, 12, 7, '#0F172A');
      const screenCol = isActive ? '#38BDF8' : '#4ADE80';
      p(mx + 3, my + 3, frame % 2 === 0 ? 8 : 5, 1, screenCol);
      p(mx + 3, my + 5, frame % 3 === 0 ? 5 : 9, 1, '#E0F2FE');
      p(mx + 3, my + 7, 7, 1, screenCol);
      p(mx + 6, my + 11, 4, 2, '#64748B');
      p(x + 13, y + 5, 12, 3, '#F8FAFC');
      p(x + 27, y + 5, 3, 3, '#E2E8F0');
    };

    const drawCharacter = (rt: AgentRuntime, isSelected: boolean, globalTick: number) => {
      const cx = Math.round(rt.x) - 6;
      const cy = Math.round(rt.y) - 14;
      const walkStep = rt.isMoving ? Math.floor(globalTick / 7) % 4 : 0;
      const walkBob = rt.isMoving && walkStep % 2 === 1 ? -1 : 0;
      const typeArm = !rt.isMoving && Math.floor(globalTick / 10) % 2 === 0 ? 1 : 0;

      // Ground shadow
      p(cx + 2, cy + 15, 8, 2, '#94A3B866');

      if (isSelected) {
        p(cx, cy + 14, 12, 3, '#0284C7');
        p(cx + 1, cy + 14, 10, 2, '#BAE6FD');
      }

      const leftLegY = walkStep === 1 ? -1 : 0;
      const rightLegY = walkStep === 3 ? -1 : 0;
      p(cx + 3, cy + 11, 2, 4 + leftLegY, rt.def.pants);
      p(cx + 7, cy + 11, 2, 4 + rightLegY, rt.def.pants);
      p(cx + 3, cy + 14 + leftLegY, 2, 1, '#0F172A');
      p(cx + 7, cy + 14 + rightLegY, 2, 1, '#0F172A');

      p(cx + 1, cy + 6 + walkBob, 10, 6, '#0F172A');
      p(cx + 2, cy + 6 + walkBob, 8, 5, rt.def.shirt);
      p(cx + 8, cy + 6 + walkBob, 2, 5, rt.def.shirtShade);

      p(cx + 1, cy + 6 + walkBob + typeArm, 1, 4, rt.def.shirtShade);
      p(cx + 10, cy + 6 + walkBob + (1 - typeArm), 1, 4, rt.def.shirtShade);
      p(cx + 1, cy + 10 + walkBob + typeArm, 1, 1, rt.def.skin);
      p(cx + 10, cy + 10 + walkBob + (1 - typeArm), 1, 1, rt.def.skin);

      p(cx + 2, cy + walkBob, 8, 6, '#0F172A');
      p(cx + 3, cy + 2 + walkBob, 6, 4, rt.def.skin);
      p(cx + 2, cy + walkBob, 8, 2, rt.def.hair);
      p(cx + 3, cy + walkBob, 4, 1, rt.def.hairHighlight);

      if (rt.facing === 'up') {
        p(cx + 2, cy + 1 + walkBob, 8, 4, rt.def.hair);
        p(cx + 3, cy + 1 + walkBob, 4, 1, rt.def.hairHighlight);
      } else if (rt.facing === 'left') {
        p(cx + 7, cy + 1 + walkBob, 3, 4, rt.def.hair);
        p(cx + 4, cy + 3 + walkBob, 1, 1, '#0F172A');
      } else if (rt.facing === 'right') {
        p(cx + 2, cy + 1 + walkBob, 3, 4, rt.def.hair);
        p(cx + 7, cy + 3 + walkBob, 1, 1, '#0F172A');
      } else {
        p(cx + 4, cy + 3 + walkBob, 1, 1, '#0F172A');
        p(cx + 7, cy + 3 + walkBob, 1, 1, '#0F172A');
      }
    };

    const drawLabelsAndBubble = (activeRt: AgentRuntime | undefined, bubble: string) => {
      // Room zone labels along bottom edge
      ctx.font = 'bold 16px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('01 · CSKH & DỮ LIỆU', 10 * PX, (LOGICAL_H - 4) * PX);
      ctx.fillText('02 · MARKETING & NHÂN SỰ', 160 * PX, (LOGICAL_H - 4) * PX);
      ctx.fillText('03 · HỌP & KHO-ĐIỀU HÀNH', 306 * PX, (LOGICAL_H - 4) * PX);

      // Character ID pills
      ctx.font = 'bold 17px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      runtimesRef.current.forEach((rt) => {
        const isSel = rt.def.id === activeIdRef.current;
        const lx = Math.round(rt.x) * PX;
        const ly = (Math.round(rt.y) + 7) * PX;
        const tag = rt.def.id;
        const tw = ctx.measureText(tag).width + 14;
        ctx.fillStyle = isSel ? '#0284C7' : '#0F172A';
        ctx.fillRect(lx - tw / 2, ly - 10, tw, 20);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(tag, lx, ly + 1);
      });

      // Speech bubble on active agent
      if (activeRt && bubble) {
        ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
        const textW = ctx.measureText(bubble).width;
        const bw = textW + 24;
        const bh = 32;
        const anchorX = Math.round(activeRt.x) * PX;
        const bx = Math.max(12, Math.min(LOGICAL_W * PX - bw - 12, anchorX - bw / 2));
        const by = Math.max(10, (Math.round(activeRt.y) - 29) * PX);

        ctx.fillStyle = '#0284C7';
        ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(bx, by, bw, bh);

        ctx.fillStyle = '#0284C7';
        ctx.fillRect(anchorX - 5, by + bh + 2, 10, 5);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(anchorX - 3, by + bh, 6, 5);

        ctx.fillStyle = '#0F172A';
        ctx.textAlign = 'left';
        ctx.fillText(bubble, bx + 12, by + bh / 2 + 1);
      }
    };

    const render = () => {
      tick += 1;

      runtimesRef.current.forEach((rt) => {
        if (rt.waypoints.length > 0) {
          const target = rt.waypoints[0];
          const dx = target.x - rt.x;
          const dy = target.y - rt.y;
          const dist = Math.hypot(dx, dy);
          const speed = 1.25;
          if (dist <= speed) {
            rt.x = target.x;
            rt.y = target.y;
            rt.waypoints.shift();
            if (rt.waypoints.length === 0) {
              rt.isMoving = false;
              rt.facing = rt.targetFacing;
            }
          } else {
            rt.isMoving = true;
            rt.x += (dx / dist) * speed;
            rt.y += (dy / dist) * speed;
            rt.facing =
              Math.abs(dx) > Math.abs(dy)
                ? dx > 0
                  ? 'right'
                  : 'left'
                : dy > 0
                  ? 'down'
                  : 'up';
          }
        } else {
          rt.isMoving = false;
        }
      });

      // --- FLOORS (3 Connected Clean Light Blue & White Rooms) ---
      // Room 1 (Left): Soft Ice Slate floor
      p(0, 22, 144, LOGICAL_H - 22, '#F8FAFC');
      for (let py = 22; py < LOGICAL_H; py += 12) p(0, py, 144, 1, '#E2E8F0');
      // Room 2 (Center): Crisp White Grid floor
      p(152, 22, 140, LOGICAL_H - 22, '#FFFFFF');
      for (let py = 22; py < LOGICAL_H; py += 14) p(152, py, 140, 1, '#EFF6FF');
      // Room 3 (Right): Light Blue Lounge + Checkered Strip
      p(300, 22, LOGICAL_W - 300, 94, '#E0F2FE');
      for (let py = 22; py < 116; py += 16) p(300, py, LOGICAL_W - 300, 1, '#BAE6FD');
      for (let cy = 116; cy < LOGICAL_H; cy += 8) {
        for (let cx = 300; cx < LOGICAL_W; cx += 8) {
          const dark = ((cx - 300) / 8 + (cy - 116) / 8) % 2 === 0;
          p(cx, cy, 8, 8, dark ? '#BAE6FD' : '#FFFFFF');
        }
      }

      // Top Wall across all 3 rooms
      p(0, 0, LOGICAL_W, 20, '#DBEAFE');
      p(0, 20, LOGICAL_W, 2, '#93C5FD');

      // Dividing Walls with wide Doorways (y: 88..116)
      [144, 292].forEach((wx) => {
        p(wx, 0, 8, 88, '#64748B');
        p(wx + 1, 2, 6, 84, '#CBD5E1');
        p(wx, 116, 8, LOGICAL_H - 116, '#64748B');
        p(wx + 1, 118, 6, LOGICAL_H - 120, '#CBD5E1');
        p(wx, 88, 8, 28, '#EFF6FF');
      });

      // --- WALL DECOR ---
      drawBookshelf(16, 3);
      // Wall clock
      p(69, 5, 10, 10, '#0F172A');
      p(70, 6, 8, 8, '#FFFFFF');
      p(73, 7, 2, 3, '#0284C7');
      p(73, 9, 3, 1, '#0F172A');
      drawBookshelf(98, 3);

      // Room 2 Whiteboard / KPI Board
      p(182, 3, 78, 14, '#0F172A');
      p(184, 5, 74, 10, '#FFFFFF');
      p(188, 8, 18, 2, '#0284C7');
      p(188, 11, 28, 2, '#93C5FD');
      p(226, 7, 26, 6, '#E0F2FE');

      // Room 3 Paintings
      p(322, 4, 16, 13, '#78350F');
      p(324, 6, 12, 9, '#FDE68A');
      p(354, 3, 36, 14, '#78350F');
      p(356, 5, 32, 10, '#E0F2FE');
      p(358, 8, 12, 7, '#0EA5E9');
      p(373, 7, 13, 8, '#0369A1');
      p(404, 4, 16, 13, '#78350F');
      p(406, 6, 12, 9, '#BAE6FD');

      // Potted Plants
      drawPlant(3, 8);
      drawPlant(130, 8);
      drawPlant(156, 8);
      drawPlant(278, 8);
      drawPlant(304, 8);
      drawPlant(432, 8);

      // --- FURNITURE ---
      const screenFrame = Math.floor(tick / 16);
      // Room 1 Desks
      drawUpperDesk(26, 42, activeIdRef.current === 'AG-01', screenFrame);
      drawChair(41, 60, '#38BDF8', '#0284C7');
      drawUpperDesk(86, 42, activeIdRef.current === 'AG-10', screenFrame);
      drawChair(101, 60, '#38BDF8', '#0284C7');

      // Room 2 Team 4-PC Table
      p(200, 44, 42, 48, '#451A03');
      p(201, 45, 40, 45, '#D97706');
      p(201, 45, 40, 2, '#F59E0B');
      // 4 PC monitors on team table
      p(203, 52, 7, 11, '#1E293B');
      p(204, 53, 5, 9, '#38BDF8');
      p(232, 52, 7, 11, '#1E293B');
      p(233, 53, 5, 9, '#4ADE80');
      p(203, 72, 7, 11, '#1E293B');
      p(204, 73, 5, 9, '#4ADE80');
      p(232, 72, 7, 11, '#1E293B');
      p(233, 73, 5, 9, '#38BDF8');
      // Side chairs
      drawChair(184, 54, '#0EA5E9', '#0369A1');
      drawChair(184, 74, '#0EA5E9', '#0369A1');
      drawChair(248, 54, '#0EA5E9', '#0369A1');
      drawChair(248, 74, '#0EA5E9', '#0369A1');

      // Room 3 Meeting Sofas & Coffee Table
      p(354, 46, 30, 10, '#0369A1');
      p(355, 47, 28, 8, '#38BDF8');
      p(354, 92, 30, 10, '#0369A1');
      p(355, 93, 28, 8, '#38BDF8');
      p(334, 58, 10, 30, '#0369A1');
      p(335, 59, 8, 28, '#38BDF8');
      p(394, 58, 10, 30, '#0369A1');
      p(395, 59, 8, 28, '#38BDF8');
      p(354, 62, 30, 22, '#451A03');
      p(355, 63, 28, 19, '#D97706');
      p(366, 70, 6, 6, '#0F172A');
      p(367, 71, 4, 4, '#FFFFFF');

      // Characters sorted by Y
      const sorted = [...runtimesRef.current].sort((a, b) => a.y - b.y);
      sorted.forEach((rt) => {
        drawCharacter(rt, rt.def.id === activeIdRef.current, tick);
      });

      const activeRt = runtimesRef.current.find((r) => r.def.id === activeIdRef.current);
      drawLabelsAndBubble(activeRt, bubbleRef.current);

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
    const clickY = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;

    let closestId: string | null = null;
    let closestDist = 30;
    runtimesRef.current.forEach((rt) => {
      const d = Math.hypot(rt.x - clickX, rt.y - clickY);
      if (d < closestDist) {
        closestDist = d;
        closestId = rt.def.id;
      }
    });

    if (closestId) {
      onSelectAgent(closestId);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      width={LOGICAL_W * PX}
      height={LOGICAL_H * PX}
      onClick={handleCanvasClick}
      className="w-full h-auto block cursor-pointer bg-[#F8FAFC]"
      aria-label="Văn phòng Pixel Office 3 phòng nơi các nhân sự AI di chuyển và làm việc"
    />
  );
}
