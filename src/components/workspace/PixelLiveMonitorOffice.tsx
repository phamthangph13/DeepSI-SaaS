'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Play,
  Pause,
  RotateCcw,
  Send,
  Users,
  Bot,
  Clock,
  CheckCircle2,
  ShieldAlert,
  Wrench,
  ArrowRight,
  Radio,
} from 'lucide-react';
import type { AgentWorkflowTemplate, PlatformConnection } from '@/lib/cmsStore';
import type { AgentLiveRunDoc, LiveRunStage } from '@/lib/liveMonitor';
import { PixelAgentAvatar } from '@/components/shared/PixelAgentAvatar';

interface AgentCardState {
  id: string;
  title: string;
  pixelShirt?: string;
  pixelHair?: string;
  isOnline: boolean;
  state: 'working' | 'waiting_approval' | 'just_replied' | 'standby' | 'offline';
  currentStage: LiveRunStage | null;
  activeToolKey: string | null;
  activityText: string;
  handledToday: number;
  activeRunId: string | null;
}

interface MonitorApiPayload {
  ok: boolean;
  serverTime: string;
  activeRuns: AgentLiveRunDoc[];
  recentRuns: AgentLiveRunDoc[];
  agentCards: AgentCardState[];
  runningTemplatesCount: number;
  totalTemplatesCount: number;
  pendingApprovalsCount: number;
  connectionsCount: number;
}

interface OfficeAgentSpot {
  id: string;
  shortName: string;
  shirt: string;
  shirtShade: string;
  hair: string;
  hairHighlight: string;
  skin: string;
  pants: string;
  homeX: number;
  homeY: number;
  facing: 'up' | 'down' | 'left' | 'right';
}

const LOGICAL_W = 560;
const LOGICAL_H = 204;
const PX = 3; // 1680 x 612 crisp Retina buffer

// Room boundaries: Zone 0 (Reception: 0..136), Zone 1 (Chat & Sales: 144..284), Zone 2 (Booking & After-Sales: 292..424), Zone 3 (CRM & Tool Hub: 432..560)
const CORRIDOR_Y = 152;
const DOORS_X = [140, 288, 428];

const OFFICE_AGENT_SPOTS: OfficeAgentSpot[] = [
  {
    id: 'AG-01',
    shortName: 'Trực chat',
    shirt: '#0284C7',
    shirtShade: '#0369A1',
    hair: '#6B3E26',
    hairHighlight: '#8D5524',
    skin: '#FDBA74',
    pants: '#1E293B',
    homeX: 184,
    homeY: 74,
    facing: 'up',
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
    homeX: 248,
    homeY: 74,
    facing: 'up',
  },
  {
    id: 'AG-04',
    shortName: 'Đặt lịch',
    shirt: '#0EA5E9',
    shirtShade: '#0284C7',
    hair: '#1E293B',
    hairHighlight: '#475569',
    skin: '#FDE68A',
    pants: '#1E293B',
    homeX: 326,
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
    homeX: 392,
    homeY: 76,
    facing: 'left',
  },
  {
    id: 'AG-07',
    shortName: 'Bám lead',
    shirt: '#0D9488',
    shirtShade: '#0F766E',
    hair: '#334155',
    hairHighlight: '#64748B',
    skin: '#FDE68A',
    pants: '#1E293B',
    homeX: 358,
    homeY: 118,
    facing: 'up',
  },
  {
    id: 'AG-10',
    shortName: 'Ghi CRM',
    shirt: '#2563EB',
    shirtShade: '#1D4ED8',
    hair: '#1E293B',
    hairHighlight: '#475569',
    skin: '#FDE68A',
    pants: '#0F172A',
    homeX: 470,
    homeY: 84,
    facing: 'up',
  },
];

const TOOL_STATIONS = {
  sheets: { x: 526, y: 66, label: 'SHEETS', color: '#16A34A' },
  drive: { x: 526, y: 98, label: 'DRIVE', color: '#2563EB' },
  gmail: { x: 526, y: 130, label: 'GMAIL', color: '#DC2626' },
  other: { x: 472, y: 126, label: 'SHOP/TG', color: '#0284C7' },
} as const;

const RECEPTION_AGENT_SPOT = { x: 102, y: 92, facing: 'left' as const };
const CUSTOMER_ENTRANCE = { x: 14, y: 150 };
const CUSTOMER_QUEUE_SPOTS = [
  { x: 58, y: 84 },
  { x: 54, y: 114 },
  { x: 34, y: 96 },
  { x: 34, y: 126 },
  { x: 74, y: 126 },
];

const CUSTOMER_COLORS = [
  { shirt: '#7C3AED', shade: '#5B21B6', hair: '#1E293B', skin: '#FDE68A' },
  { shirt: '#DB2777', shade: '#9D174D', hair: '#451A03', skin: '#FDBA74' },
  { shirt: '#059669', shade: '#047857', hair: '#0F172A', skin: '#FED7AA' },
  { shirt: '#D97706', shade: '#B45309', hair: '#334155', skin: '#FDE68A' },
  { shirt: '#4F46E5', shade: '#3730A3', hair: '#6B3E26', skin: '#FDBA74' },
];

const CHANNEL_BADGES: Record<string, { short: string; color: string }> = {
  facebook: { short: 'FB', color: '#1877F2' },
  instagram: { short: 'IG', color: '#E1306C' },
  zalo: { short: 'ZL', color: '#0068FF' },
  telegram: { short: 'TG', color: '#0284C7' },
  scheduled: { short: 'CRON', color: '#059669' },
  simulator: { short: 'TEST', color: '#7C3AED' },
};

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function getZone(x: number): 0 | 1 | 2 | 3 {
  if (x < 140) return 0;
  if (x < 288) return 1;
  if (x < 428) return 2;
  return 3;
}

function buildOfficePath(fromX: number, fromY: number, toX: number, toY: number) {
  const zFrom = getZone(fromX);
  const zTo = getZone(toX);
  const pts: Array<{ x: number; y: number }> = [];
  if (zFrom !== zTo) {
    pts.push({ x: fromX, y: CORRIDOR_Y });
    if (zFrom < zTo) {
      for (let z = zFrom; z < zTo; z++) {
        pts.push({ x: DOORS_X[z] + 10, y: CORRIDOR_Y });
      }
    } else {
      for (let z = zFrom - 1; z >= zTo; z--) {
        pts.push({ x: DOORS_X[z] - 10, y: CORRIDOR_Y });
      }
    }
    pts.push({ x: toX, y: CORRIDOR_Y });
  }
  pts.push({ x: toX, y: toY });
  return pts;
}

function mapToolToStation(toolKey?: string | null): keyof typeof TOOL_STATIONS | null {
  if (!toolKey) return null;
  if (toolKey.startsWith('sheets_')) return 'sheets';
  if (toolKey.startsWith('drive_')) return 'drive';
  if (toolKey.startsWith('gmail_')) return 'gmail';
  if (toolKey.startsWith('tiktok_') || toolKey.startsWith('tg_') || toolKey === 'schedule_followup_task') {
    return 'other';
  }
  return null;
}

function stageBadgeMeta(stage: LiveRunStage): { label: string; cls: string } {
  switch (stage) {
    case 'customer_arrived':
      return { label: 'Khách vào quầy', cls: 'bg-[#EFF6FF] text-[#0369A1] border-[#BAE6FD]' };
    case 'thinking':
      return { label: 'Đang phân tích M1', cls: 'bg-[#EFF6FF] text-[#0284C7] border-[#7DD3FC]' };
    case 'tool_calling':
      return { label: 'Đang gọi Tool', cls: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]' };
    case 'handoff':
      return { label: 'Bàn giao nhân sự', cls: 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]' };
    case 'waiting_approval':
      return { label: 'Chờ chủ duyệt', cls: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]' };
    case 'replied':
      return { label: 'Đã trả lời xong', cls: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]' };
    case 'failed':
      return { label: 'Lỗi thực thi', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' };
    default:
      return { label: 'Bỏ qua', cls: 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]' };
  }
}

interface AgentSpriteRuntime {
  def: OfficeAgentSpot;
  x: number;
  y: number;
  facing: 'up' | 'down' | 'left' | 'right';
  waypoints: Array<{ x: number; y: number }>;
  targetFacing: 'up' | 'down' | 'left' | 'right';
  isMoving: boolean;
  isOnline: boolean;
  state: AgentCardState['state'];
  bubble: string;
}

interface CustomerSpriteRuntime {
  customerKey: string;
  runId: string;
  customerId: string;
  customerName: string;
  channelFamily: string;
  x: number;
  y: number;
  waypoints: Array<{ x: number; y: number }>;
  facing: 'up' | 'down' | 'left' | 'right';
  isMoving: boolean;
  bubble: string;
  replied: boolean;
  leaving: boolean;
}

export function PixelLiveMonitorOffice({
  templates,
  connections,
}: {
  templates: AgentWorkflowTemplate[];
  connections: PlatformConnection[];
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [payload, setPayload] = useState<MonitorApiPayload | null>(null);
  const [polling, setPolling] = useState(true);
  const [selectedAgentId, setSelectedAgentId] = useState<string>('AG-01');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  // Replay mode state
  const [replayRun, setReplayRun] = useState<AgentLiveRunDoc | null>(null);
  const [replayStepIdx, setReplayStepIdx] = useState(0);

  // Direct Live Pixel Test state
  const [testMsg, setTestMsg] = useState('');
  const [testTplId, setTestTplId] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [testNotice, setTestNotice] = useState('');

  // Mutable animation refs
  const agentsRef = useRef<AgentSpriteRuntime[]>(
    OFFICE_AGENT_SPOTS.map((def) => ({
      def,
      x: def.homeX,
      y: def.homeY,
      facing: def.facing,
      waypoints: [],
      targetFacing: def.facing,
      isMoving: false,
      isOnline: false,
      state: 'offline',
      bubble: '',
    }))
  );
  const customersRef = useRef<CustomerSpriteRuntime[]>([]);
  const activeStationsRef = useRef<Set<keyof typeof TOOL_STATIONS>>(new Set());
  const handoffLinksRef = useRef<Array<{ fromId: string; toId: string }>>([]);
  const selectedAgentRef = useRef<string>(selectedAgentId);

  useEffect(() => {
    selectedAgentRef.current = selectedAgentId;
  }, [selectedAgentId]);

  const fetchLive = useCallback(async () => {
    try {
      const res = await fetch('/api/workspace/monitor/live', { cache: 'no-store' });
      if (!res.ok) return;
      const data: MonitorApiPayload = await res.json();
      setPayload(data);
    } catch {
      // Silently retry on next poll tick
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const tickFetch = () => {
      if (!mounted) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void fetchLive();
    };
    tickFetch();
    if (!polling) return () => { mounted = false; };
    const timer = window.setInterval(tickFetch, 2500);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [fetchLive, polling]);

  // Replay step timer
  useEffect(() => {
    if (!replayRun) return;
    if (replayStepIdx >= replayRun.steps.length - 1) {
      const endTimer = window.setTimeout(() => {
        setReplayRun(null);
        setReplayStepIdx(0);
      }, 3200);
      return () => window.clearTimeout(endTimer);
    }
    const nextTimer = window.setTimeout(() => {
      setReplayStepIdx((i) => i + 1);
    }, 2200);
    return () => window.clearTimeout(nextTimer);
  }, [replayRun, replayStepIdx]);

  // Compute effective displayed runs (Replay overrides live runs cleanly while playing)
  const displayedRuns: AgentLiveRunDoc[] = useMemo(() => {
    if (replayRun) {
      const step = replayRun.steps[Math.min(replayStepIdx, replayRun.steps.length - 1)];
      const prevStep = replayStepIdx > 0 ? replayRun.steps[replayStepIdx - 1] : null;
      return [
        {
          ...replayRun,
          stage: step?.stage || replayRun.stage,
          status:
            step?.stage === 'replied'
              ? 'completed'
              : step?.stage === 'waiting_approval'
                ? 'waiting_approval'
                : 'running',
          currentAgentId: step?.agentId || replayRun.currentAgentId,
          currentAgentTitle: step?.agentTitle || replayRun.currentAgentTitle,
          previousAgentId:
            step?.stage === 'handoff' ? prevStep?.agentId || replayRun.previousAgentId : undefined,
          activeToolKey: step?.toolKey,
          activityText: step?.description || replayRun.activityText,
        },
      ];
    }
    return payload?.activeRuns || [];
  }, [payload?.activeRuns, replayRun, replayStepIdx]);

  // Synchronize live/replay state -> Pixel Agent & Pixel Customer waypoints
  useEffect(() => {
    const cards = payload?.agentCards || [];
    const activeStations = new Set<keyof typeof TOOL_STATIONS>();
    const handoffLinks: Array<{ fromId: string; toId: string }> = [];

    // 1. Update Agent targets & speech bubbles
    agentsRef.current.forEach((rt) => {
      const card = cards.find((c) => c.id === rt.def.id);
      rt.isOnline = Boolean(card?.isOnline || displayedRuns.some((r) => r.currentAgentId === rt.def.id));
      const runForAgent = displayedRuns.find((r) => r.currentAgentId === rt.def.id);

      let targetX = rt.def.homeX;
      let targetY = rt.def.homeY;
      let targetFacing: 'up' | 'down' | 'left' | 'right' = rt.def.facing;
      let bubble = '';
      let state: AgentCardState['state'] = card?.state || (rt.isOnline ? 'standby' : 'offline');

      if (runForAgent) {
        state =
          runForAgent.stage === 'waiting_approval'
            ? 'waiting_approval'
            : runForAgent.stage === 'replied'
              ? 'just_replied'
              : 'working';
        bubble = runForAgent.activityText;

        if (runForAgent.stage === 'customer_arrived' || runForAgent.stage === 'replied') {
          targetX = RECEPTION_AGENT_SPOT.x;
          targetY = RECEPTION_AGENT_SPOT.y;
          targetFacing = 'left';
        } else if (runForAgent.stage === 'tool_calling') {
          const stKey = mapToolToStation(runForAgent.activeToolKey);
          if (stKey) {
            activeStations.add(stKey);
            const st = TOOL_STATIONS[stKey];
            targetX = st.x - 16;
            targetY = st.y + 4;
            targetFacing = 'right';
          }
        } else if (runForAgent.stage === 'handoff' && runForAgent.previousAgentId) {
          handoffLinks.push({ fromId: runForAgent.previousAgentId, toId: rt.def.id });
          const targetDef = OFFICE_AGENT_SPOTS.find((a) => a.id === rt.def.id);
          if (targetDef) {
            targetX = targetDef.homeX;
            targetY = targetDef.homeY + 12;
            targetFacing = 'down';
          }
        }
      } else {
        // Check if this agent is currently handing off TO another agent
        const handingOff = displayedRuns.find(
          (r) => r.stage === 'handoff' && r.previousAgentId === rt.def.id
        );
        if (handingOff) {
          const dest = OFFICE_AGENT_SPOTS.find((a) => a.id === handingOff.currentAgentId);
          if (dest) {
            targetX = dest.homeX - 18;
            targetY = dest.homeY + 12;
            targetFacing = 'right';
            bubble = `Bàn giao → ${dest.id}`;
            state = 'working';
          }
        }
      }

      rt.state = state;
      rt.bubble = bubble;
      const dist = Math.hypot(rt.x - targetX, rt.y - targetY);
      if (dist > 3) {
        rt.waypoints = buildOfficePath(rt.x, rt.y, targetX, targetY);
        rt.targetFacing = targetFacing;
      }
    });

    activeStationsRef.current = activeStations;
    handoffLinksRef.current = handoffLinks;

    // 2. Sync Pixel Customers strictly deduplicated by unique customerKey (channelFamily:customerId)
    const uniqueByCustomer: AgentLiveRunDoc[] = [];
    const seenCustKeys = new Set<string>();
    for (const r of displayedRuns) {
      const ck = `${r.channelFamily}:${r.customerId}`;
      if (seenCustKeys.has(ck)) continue;
      seenCustKeys.add(ck);
      uniqueByCustomer.push(r);
      if (uniqueByCustomer.length >= 5) break;
    }
    const activeCustKeys = new Set(uniqueByCustomer.map((r) => `${r.channelFamily}:${r.customerId}`));

    // Mark departed customers as leaving toward doorway
    customersRef.current.forEach((c) => {
      if (!activeCustKeys.has(c.customerKey) && !c.leaving) {
        c.leaving = true;
        c.bubble = '';
        c.waypoints = [{ x: CUSTOMER_ENTRANCE.x, y: CUSTOMER_ENTRANCE.y }];
      }
    });

    // Spawn or update active customers in place (same customer = same pixel person!)
    uniqueByCustomer.forEach((run, idx) => {
      const ck = `${run.channelFamily}:${run.customerId}`;
      const spot = CUSTOMER_QUEUE_SPOTS[idx % CUSTOMER_QUEUE_SPOTS.length];
      const existing = customersRef.current.find((c) => c.customerKey === ck);
      const shortQ = `${run.incomingText.slice(0, 34)}${run.incomingText.length > 34 ? '…' : ''}`;
      const replied = run.stage === 'replied' || run.status === 'completed';

      if (existing) {
        existing.runId = run.id;
        existing.customerName = run.customerName;
        existing.leaving = false;
        existing.replied = replied;
        existing.bubble = replied ? 'Đã nhận phản hồi ✓' : shortQ;
        if (Math.hypot(existing.x - spot.x, existing.y - spot.y) > 4 && existing.waypoints.length === 0) {
          existing.waypoints = [{ x: spot.x, y: spot.y }];
        }
      } else {
        customersRef.current.push({
          customerKey: ck,
          runId: run.id,
          customerId: run.customerId,
          customerName: run.customerName,
          channelFamily: run.channelFamily,
          x: CUSTOMER_ENTRANCE.x,
          y: CUSTOMER_ENTRANCE.y,
          waypoints: [{ x: spot.x, y: spot.y }],
          facing: 'right',
          isMoving: true,
          bubble: replied ? 'Đã nhận phản hồi ✓' : shortQ,
          replied,
          leaving: false,
        });
      }
    });
  }, [displayedRuns, payload?.agentCards]);

  // 60fps Crisp Pixel Canvas Loop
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
      p(x + 2, y + 2, 8, 6, '#15803D');
      p(x + 1, y + 4, 3, 3, '#16A34A');
      p(x + 8, y + 4, 3, 3, '#16A34A');
      p(x + 4, y + 0, 4, 3, '#22C55E');
    };

    const drawDesk = (x: number, y: number, working: boolean, frame: number) => {
      p(x + 1, y + 13, 36, 2, '#CBD5E1');
      p(x, y, 38, 13, '#451A03');
      p(x + 1, y + 1, 36, 9, '#D97706');
      p(x + 1, y + 1, 36, 2, '#F59E0B');
      p(x + 1, y + 10, 36, 2, '#92400E');
      // Monitor
      const mx = x + 11;
      const my = y - 8;
      p(mx, my, 16, 11, '#1E293B');
      p(mx + 1, my + 1, 14, 9, '#CBD5E1');
      p(mx + 2, my + 2, 12, 7, '#0F172A');
      const col = working ? '#38BDF8' : '#4ADE80';
      p(mx + 3, my + 3, frame % 2 === 0 ? 8 : 5, 1, col);
      p(mx + 3, my + 5, frame % 3 === 0 ? 4 : 9, 1, '#E0F2FE');
      p(mx + 3, my + 7, working ? 9 : 5, 1, col);
      p(mx + 6, my + 11, 4, 2, '#64748B');
      // Keyboard
      p(x + 12, y + 5, 12, 3, '#F8FAFC');
    };

    const drawChair = (x: number, y: number) => {
      p(x, y, 10, 7, '#0F172A');
      p(x + 1, y + 1, 8, 5, '#0284C7');
      p(x + 1, y + 1, 8, 3, '#38BDF8');
    };

    const drawToolTerminal = (
      key: keyof typeof TOOL_STATIONS,
      active: boolean,
      globalTick: number
    ) => {
      const st = TOOL_STATIONS[key];
      const x = st.x - 10;
      const y = st.y - 12;
      const blink = active && Math.floor(globalTick / 8) % 2 === 0;
      // Cabinet
      p(x, y, 22, 18, active ? st.color : '#334155');
      p(x + 1, y + 1, 20, 16, '#0F172A');
      p(x + 2, y + 2, 18, 9, active ? '#1E293B' : '#1E293B');
      // Screen bars
      p(x + 4, y + 4, active ? 12 : 7, 1, active ? '#38BDF8' : '#64748B');
      p(x + 4, y + 6, active ? 9 : 11, 1, active ? '#E0F2FE' : '#475569');
      p(x + 4, y + 8, active ? 14 : 6, 1, active ? st.color : '#475569');
      // Status LED
      p(x + 16, y + 13, 3, 2, blink ? '#4ADE80' : active ? st.color : '#475569');
      p(x + 3, y + 13, 8, 2, '#334155');

      // Label under terminal
      ctx.font = 'bold 13px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = active ? st.color : '#475569';
      ctx.fillText(st.label, (st.x + 1) * PX, (y + 19) * PX);
    };

    const drawPixelPerson = (opts: {
      x: number;
      y: number;
      shirt: string;
      shirtShade: string;
      hair: string;
      hairHighlight: string;
      skin: string;
      pants: string;
      facing: 'up' | 'down' | 'left' | 'right';
      isMoving: boolean;
      working: boolean;
      dimmed?: boolean;
      highlightColor?: string;
      globalTick: number;
    }) => {
      const cx = Math.round(opts.x) - 6;
      const cy = Math.round(opts.y) - 14;
      const walkStep = opts.isMoving ? Math.floor(opts.globalTick / 6) % 4 : 0;
      const walkBob = opts.isMoving && walkStep % 2 === 1 ? -1 : 0;
      const typeArm = opts.working && !opts.isMoving && Math.floor(opts.globalTick / 7) % 2 === 0 ? 1 : 0;

      ctx.save();
      if (opts.dimmed) ctx.globalAlpha = 0.45;

      // Ground shadow
      p(cx + 2, cy + 15, 8, 2, '#94A3B866');
      if (opts.highlightColor) {
        p(cx - 1, cy + 14, 14, 3, opts.highlightColor);
        p(cx, cy + 14, 12, 2, '#FFFFFF');
      }

      const leftLegY = walkStep === 1 ? -1 : 0;
      const rightLegY = walkStep === 3 ? -1 : 0;
      p(cx + 3, cy + 11, 2, 4 + leftLegY, opts.pants);
      p(cx + 7, cy + 11, 2, 4 + rightLegY, opts.pants);
      p(cx + 3, cy + 14 + leftLegY, 2, 1, '#0F172A');
      p(cx + 7, cy + 14 + rightLegY, 2, 1, '#0F172A');

      // Torso
      p(cx + 1, cy + 6 + walkBob, 10, 6, '#0F172A');
      p(cx + 2, cy + 6 + walkBob, 8, 5, opts.shirt);
      p(cx + 8, cy + 6 + walkBob, 2, 5, opts.shirtShade);

      // Arms
      p(cx + 1, cy + 6 + walkBob + typeArm, 1, 4, opts.shirtShade);
      p(cx + 10, cy + 6 + walkBob + (1 - typeArm), 1, 4, opts.shirtShade);
      p(cx + 1, cy + 10 + walkBob + typeArm, 1, 1, opts.skin);
      p(cx + 10, cy + 10 + walkBob + (1 - typeArm), 1, 1, opts.skin);

      // Head
      p(cx + 2, cy + walkBob, 8, 6, '#0F172A');
      p(cx + 3, cy + 2 + walkBob, 6, 4, opts.skin);
      p(cx + 2, cy + walkBob, 8, 2, opts.hair);
      p(cx + 3, cy + walkBob, 4, 1, opts.hairHighlight);

      if (opts.facing === 'up') {
        p(cx + 2, cy + 1 + walkBob, 8, 4, opts.hair);
      } else if (opts.facing === 'left') {
        p(cx + 7, cy + 1 + walkBob, 3, 4, opts.hair);
        p(cx + 4, cy + 3 + walkBob, 1, 1, '#0F172A');
      } else if (opts.facing === 'right') {
        p(cx + 2, cy + 1 + walkBob, 3, 4, opts.hair);
        p(cx + 7, cy + 3 + walkBob, 1, 1, '#0F172A');
      } else {
        p(cx + 4, cy + 3 + walkBob, 1, 1, '#0F172A');
        p(cx + 7, cy + 3 + walkBob, 1, 1, '#0F172A');
      }
      ctx.restore();
    };

    const drawSpeechBubble = (anchorX: number, anchorY: number, text: string, borderCol: string) => {
      const clipped = text.length > 44 ? `${text.slice(0, 44)}…` : text;
      ctx.font = 'bold 17px system-ui, -apple-system, sans-serif';
      const tw = ctx.measureText(clipped).width;
      const bw = tw + 20;
      const bh = 28;
      const bx = Math.max(10, Math.min(LOGICAL_W * PX - bw - 10, anchorX - bw / 2));
      const by = Math.max(8, anchorY - bh - 12);

      ctx.fillStyle = borderCol;
      ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bx, by, bw, bh);
      // Pointer triangle
      ctx.fillStyle = borderCol;
      ctx.fillRect(anchorX - 4, by + bh + 2, 8, 4);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(anchorX - 2, by + bh, 4, 4);

      ctx.fillStyle = '#0F172A';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(clipped, bx + 10, by + bh / 2 + 1);
    };

    const render = () => {
      tick += 1;

      // Move Agents along waypoints
      agentsRef.current.forEach((rt) => {
        if (rt.waypoints.length > 0) {
          const target = rt.waypoints[0];
          const dx = target.x - rt.x;
          const dy = target.y - rt.y;
          const dist = Math.hypot(dx, dy);
          const speed = 1.6;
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

      // Move Pixel Customers along waypoints & prune ones who exited
      customersRef.current = customersRef.current.filter((c) => {
        if (c.waypoints.length > 0) {
          const target = c.waypoints[0];
          const dx = target.x - c.x;
          const dy = target.y - c.y;
          const dist = Math.hypot(dx, dy);
          const speed = 1.35;
          if (dist <= speed) {
            c.x = target.x;
            c.y = target.y;
            c.waypoints.shift();
            if (c.waypoints.length === 0) {
              c.isMoving = false;
              c.facing = c.leaving ? 'left' : 'right';
              if (c.leaving) return false;
            }
          } else {
            c.isMoving = true;
            c.x += (dx / dist) * speed;
            c.y += (dy / dist) * speed;
            c.facing = dx >= 0 ? 'right' : 'left';
          }
        } else {
          c.isMoving = false;
          if (c.leaving) return false;
        }
        return true;
      });

      // --- 4 CONNECTED ROOM FLOORS (FLAT LIGHT BLUE + WHITE) ---
      // Zone 0: Reception (Light Blue Checkered Entrance)
      p(0, 22, 136, LOGICAL_H - 22, '#EFF6FF');
      for (let py = 22; py < LOGICAL_H; py += 14) p(0, py, 136, 1, '#DBEAFE');
      // Zone 1: Chat & Sales (Crisp White)
      p(144, 22, 140, LOGICAL_H - 22, '#FFFFFF');
      for (let py = 22; py < LOGICAL_H; py += 14) p(144, py, 140, 1, '#F1F5F9');
      // Zone 2: Booking & After-Sales (Soft Ice Slate)
      p(292, 22, 132, LOGICAL_H - 22, '#F8FAFC');
      for (let py = 22; py < LOGICAL_H; py += 14) p(292, py, 132, 1, '#E2E8F0');
      // Zone 3: CRM & Tool Hub (Cool Sky Tint)
      p(432, 22, LOGICAL_W - 432, LOGICAL_H - 22, '#E0F2FE');
      for (let py = 22; py < LOGICAL_H; py += 14) p(432, py, LOGICAL_W - 432, 1, '#BAE6FD');

      // Corridor mat across all 4 zones
      p(0, CORRIDOR_Y - 8, LOGICAL_W, 18, '#DBEAFE55');

      // Top Wall across entire office
      p(0, 0, LOGICAL_W, 20, '#DBEAFE');
      p(0, 20, LOGICAL_W, 2, '#93C5FD');

      // Entrance Portal Door (Left Wall)
      p(0, 130, 8, 36, '#0284C7');
      p(1, 132, 6, 32, '#E0F2FE');

      // Dividing Walls with Corridor Doorways (y: 136..168)
      [136, 284, 424].forEach((wx) => {
        p(wx, 0, 8, 136, '#64748B');
        p(wx + 1, 2, 6, 132, '#CBD5E1');
        p(wx, 168, 8, LOGICAL_H - 168, '#64748B');
        p(wx + 1, 170, 6, LOGICAL_H - 172, '#CBD5E1');
        p(wx, 136, 8, 32, '#EFF6FF');
      });

      // Wall Channel Portal Sign (Zone 0)
      p(14, 4, 108, 13, '#0F172A');
      p(15, 5, 106, 11, '#FFFFFF');
      const portals = [
        { lbl: 'FB', x: 26, col: '#1877F2' },
        { lbl: 'IG', x: 52, col: '#E1306C' },
        { lbl: 'ZL', x: 78, col: '#0068FF' },
        { lbl: 'TG', x: 104, col: '#0284C7' },
      ];
      ctx.font = 'bold 14px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      portals.forEach((pt) => {
        p(pt.x - 10, 6, 20, 9, pt.col);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(pt.lbl, pt.x * PX, 10.5 * PX);
      });

      // Zone 1 KPI Board
      p(174, 4, 80, 13, '#0F172A');
      p(176, 6, 76, 9, '#FFFFFF');
      p(180, 8, 22, 2, '#0284C7');
      p(180, 11, 36, 2, '#93C5FD');
      p(224, 7, 24, 6, '#DCFCE7');

      // Zone 2 Wall Art
      p(330, 4, 56, 13, '#78350F');
      p(332, 6, 52, 9, '#E0F2FE');
      p(335, 8, 18, 5, '#0EA5E9');
      p(357, 7, 22, 6, '#0369A1');

      // Zone 3 Server Header
      p(456, 4, 82, 13, '#0F172A');
      p(458, 6, 78, 9, '#0369A1');
      ctx.font = 'bold 13px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText('TOOL HUB LIVE', 497 * PX, 10.5 * PX);

      // Potted Plants
      drawPlant(3, 28);
      drawPlant(122, 28);
      drawPlant(148, 28);
      drawPlant(270, 28);
      drawPlant(296, 28);
      drawPlant(410, 28);

      // Zone 0 Reception Counter
      p(84, 54, 14, 64, '#451A03');
      p(85, 55, 12, 62, '#D97706');
      p(85, 55, 3, 62, '#F59E0B');
      p(87, 76, 8, 10, '#1E293B');
      p(88, 77, 6, 8, '#38BDF8');

      // Zone 1 Desks (AG-01, AG-02)
      const frame = Math.floor(tick / 14);
      const ag01 = agentsRef.current.find((a) => a.def.id === 'AG-01');
      const ag02 = agentsRef.current.find((a) => a.def.id === 'AG-02');
      const ag10 = agentsRef.current.find((a) => a.def.id === 'AG-10');
      drawDesk(165, 50, ag01?.state === 'working', frame);
      drawChair(179, 70);
      drawDesk(229, 50, ag02?.state === 'working', frame);
      drawChair(243, 70);

      // Zone 2 Team Collaboration Table (AG-04, AG-03, AG-07)
      p(338, 56, 42, 42, '#451A03');
      p(339, 57, 40, 40, '#D97706');
      p(339, 57, 40, 2, '#F59E0B');
      p(343, 64, 9, 10, '#1E293B');
      p(344, 65, 7, 8, '#38BDF8');
      p(366, 64, 9, 10, '#1E293B');
      p(367, 65, 7, 8, '#4ADE80');
      drawChair(321, 70);
      drawChair(387, 70);
      drawChair(353, 112);

      // Zone 3 CRM Desk (AG-10) + 4 Tool Terminals
      drawDesk(451, 58, ag10?.state === 'working', frame);
      drawChair(465, 78);
      (['sheets', 'drive', 'gmail', 'other'] as const).forEach((stKey) => {
        drawToolTerminal(stKey, activeStationsRef.current.has(stKey), tick);
      });

      // Handoff dashed beam between handing-off agents
      handoffLinksRef.current.forEach((link) => {
        const fromRt = agentsRef.current.find((a) => a.def.id === link.fromId);
        const toRt = agentsRef.current.find((a) => a.def.id === link.toId);
        if (!fromRt || !toRt) return;
        ctx.save();
        ctx.strokeStyle = '#7C3AED';
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 8]);
        ctx.lineDashOffset = -(tick % 18);
        ctx.beginPath();
        ctx.moveTo(fromRt.x * PX, (fromRt.y - 6) * PX);
        ctx.lineTo(toRt.x * PX, (toRt.y - 6) * PX);
        ctx.stroke();
        ctx.restore();
      });

      // Draw all Pixel Characters sorted by Y (Agents + Customers!)
      type Renderable = { y: number; draw: () => void };
      const drawList: Renderable[] = [];

      agentsRef.current.forEach((rt) => {
        // Only render Pixel Agents who are on-duty in a running Template (or actively replaying/working)
        if (!rt.isOnline && rt.state === 'offline') return;
        drawList.push({
          y: rt.y,
          draw: () => {
            const isSel = rt.def.id === selectedAgentRef.current;
            const hl =
              rt.state === 'waiting_approval'
                ? '#D97706'
                : rt.state === 'working'
                  ? '#059669'
                  : isSel
                    ? '#0284C7'
                    : undefined;
            drawPixelPerson({
              x: rt.x,
              y: rt.y,
              shirt: rt.def.shirt,
              shirtShade: rt.def.shirtShade,
              hair: rt.def.hair,
              hairHighlight: rt.def.hairHighlight,
              skin: rt.def.skin,
              pants: rt.def.pants,
              facing: rt.facing,
              isMoving: rt.isMoving,
              working: rt.state === 'working',
              dimmed: false,
              highlightColor: hl,
              globalTick: tick,
            });
            // Agent ID Tag
            ctx.font = 'bold 15px ui-monospace, SFMono-Regular, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const tag = rt.def.id;
            const tw = ctx.measureText(tag).width + 12;
            const lx = Math.round(rt.x) * PX;
            const ly = (Math.round(rt.y) + 7) * PX;
            ctx.fillStyle =
              rt.state === 'working'
                ? '#059669'
                : rt.state === 'waiting_approval'
                  ? '#D97706'
                  : isSel
                    ? '#0284C7'
                    : '#0F172A';
            ctx.fillRect(lx - tw / 2, ly - 9, tw, 18);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(tag, lx, ly + 1);
          },
        });
      });

      customersRef.current.forEach((c) => {
        drawList.push({
          y: c.y,
          draw: () => {
            const palette = CUSTOMER_COLORS[hashStr(c.customerId) % CUSTOMER_COLORS.length];
            drawPixelPerson({
              x: c.x,
              y: c.y,
              shirt: palette.shirt,
              shirtShade: palette.shade,
              hair: palette.hair,
              hairHighlight: palette.hair,
              skin: palette.skin,
              pants: '#334155',
              facing: c.facing,
              isMoving: c.isMoving,
              working: false,
              highlightColor: c.replied ? '#059669' : '#7C3AED',
              globalTick: tick,
            });
            // Channel Badge Pill under customer (shows real customer name cleanly)
            const chMeta = CHANNEL_BADGES[c.channelFamily] || CHANNEL_BADGES.facebook;
            ctx.font = 'bold 13px ui-monospace, SFMono-Regular, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const cleanName =
              c.customerName.length > 16 ? `${c.customerName.slice(0, 15)}…` : c.customerName;
            const label = `${chMeta.short} · ${cleanName}`;
            const tw = ctx.measureText(label).width + 14;
            const lx = Math.max(tw / 2 + 6, Math.min(134 * PX - tw / 2, Math.round(c.x) * PX));
            const ly = (Math.round(c.y) + 7) * PX;
            ctx.fillStyle = chMeta.color;
            ctx.fillRect(lx - tw / 2, ly - 8, tw, 16);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(label, lx, ly + 1);
          },
        });
      });

      drawList.sort((a, b) => a.y - b.y).forEach((item) => item.draw());

      // Speech bubbles on top layer (offset customer bubble slightly left & agent slightly right so they never collide)
      customersRef.current.forEach((c) => {
        if (c.bubble && !c.leaving) {
          drawSpeechBubble(
            Math.round(c.x) * PX,
            (Math.round(c.y) - 18) * PX,
            c.bubble,
            c.replied ? '#059669' : '#7C3AED'
          );
        }
      });
      agentsRef.current.forEach((rt) => {
        if (rt.bubble) {
          drawSpeechBubble(
            Math.round(rt.x) * PX,
            (Math.round(rt.y) - 34) * PX,
            rt.bubble,
            rt.state === 'waiting_approval' ? '#D97706' : '#0284C7'
          );
        }
      });

      // Zone labels along bottom edge
      ctx.font = 'bold 15px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('01 · SẢNH KHÁCH HÀNG', 10 * PX, (LOGICAL_H - 4) * PX);
      ctx.fillText('02 · TRỰC CHAT & CHỐT ĐƠN', 152 * PX, (LOGICAL_H - 4) * PX);
      ctx.fillText('03 · ĐẶT LỊCH & HẬU MÃI', 300 * PX, (LOGICAL_H - 4) * PX);
      ctx.fillText('04 · CRM & TRẠM CÔNG CỤ', 440 * PX, (LOGICAL_H - 4) * PX);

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

    // Check Customers first
    for (const c of customersRef.current) {
      if (Math.hypot(c.x - clickX, c.y - clickY) < 22) {
        setSelectedRunId(c.runId);
        return;
      }
    }
    // Check Agents (only on-duty or active agents shown in office)
    let bestId: string | null = null;
    let bestDist = 28;
    for (const a of agentsRef.current) {
      if (!a.isOnline && a.state === 'offline') continue;
      const d = Math.hypot(a.x - clickX, a.y - clickY);
      if (d < bestDist) {
        bestDist = d;
        bestId = a.def.id;
      }
    }
    if (bestId) setSelectedAgentId(bestId);
  };

  const handleLivePixelTest = async () => {
    if (testMsg.trim().length < 2) return;
    setSendingTest(true);
    setTestNotice('');
    setReplayRun(null);
    try {
      // Trigger async call while polling picks up every live step in real time!
      const req = fetch('/api/workspace/monitor/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          incomingText: testMsg.trim(),
          templateId: testTplId || undefined,
          customerName: 'Khách Test',
        }),
      });
      // Kick immediate refresh after 350ms so Customer Pixel appears right away
      window.setTimeout(() => void fetchLive(), 350);
      const res = await req;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTestNotice(data.error || 'Không thể chạy thử.');
      } else {
        setTestMsg('');
        setTestNotice('Đã hoàn tất phiên test trực tiếp trên văn phòng Pixel!');
        await fetchLive();
      }
    } finally {
      setSendingTest(false);
    }
  };

  const agentCards = useMemo(() => {
    const raw = payload?.agentCards || [];
    return [...raw].sort((a, b) => Number(b.isOnline) - Number(a.isOnline));
  }, [payload]);
  const recentRuns = payload?.recentRuns || [];
  const workingCount = agentCards.filter((a) => a.state === 'working').length;
  const onlineCount = agentCards.filter((a) => a.isOnline).length;

  const focusedRun =
    replayRun ||
    recentRuns.find((r) => r.id === selectedRunId) ||
    displayedRuns[0] ||
    recentRuns[0] ||
    null;

  return (
    <div className="space-y-4">
      {/* Top KPI + Live Polling + Direct Live Test Strip */}
      <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-bold ${
                replayRun
                  ? 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]'
                  : polling
                    ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                    : 'bg-[#F8FAFC] text-[#64748B] border-[#CBD5E1]'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${polling && !replayRun ? 'animate-pulse' : ''}`} />
              {replayRun
                ? `Đang phát lại Replay (${replayStepIdx + 1}/${replayRun.steps.length})`
                : polling
                  ? 'Giám sát Live (2.5s)'
                  : 'Đã tạm dừng Live'}
            </span>

            <span className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-semibold text-[#0F172A]">
              <Bot className="h-3.5 w-3.5 text-[#0284C7]" />
              {workingCount} đang xử lý · {onlineCount}/{agentCards.length || 6} trực ca
            </span>

            <span className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-semibold text-[#0F172A]">
              <Users className="h-3.5 w-3.5 text-[#7C3AED]" />
              {displayedRuns.length} khách tại sảnh
            </span>

            {(payload?.pendingApprovalsCount ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1 font-bold text-[#B45309]">
                <ShieldAlert className="h-3.5 w-3.5" />
                {payload?.pendingApprovalsCount} chờ duyệt
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {replayRun && (
              <button
                type="button"
                onClick={() => {
                  setReplayRun(null);
                  setReplayStepIdx(0);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DDD6FE] bg-[#F5F3FF] px-3 py-1.5 text-xs font-semibold text-[#6D28D9] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Quay về Live
              </button>
            )}
            <button
              type="button"
              onClick={() => setPolling((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#334155] cursor-pointer"
            >
              {polling ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {polling ? 'Tạm dừng' : 'Bật Live'}
            </button>
          </div>
        </div>

        {/* Inline Direct Test Bar (sends a real DeepSI-M1 run directly onto the Pixel Canvas!) */}
        <div className="pt-3 border-t border-[#E2E8F0] flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <select
            value={testTplId}
            onChange={(e) => setTestTplId(e.target.value)}
            className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-2 text-xs font-semibold text-[#0F172A] sm:w-56"
          >
            <option value="">Template đang chạy mặc định</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.isRunning ? '● ' : ''}
                {t.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={testMsg}
            onChange={(e) => setTestMsg(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleLivePixelTest();
              }
            }}
            placeholder="Gõ 1 câu khách hỏi (VD: Cho mình xem bảng giá / file PnL) để xem Khách Pixel & Agent Pixel tương tác..."
            className="flex-1 rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
          />
          <button
            type="button"
            disabled={sendingTest || testMsg.trim().length < 2}
            onClick={handleLivePixelTest}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white px-4 py-2 text-xs font-bold cursor-pointer shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            {sendingTest ? 'Đang chạy trên Pixel...' : 'Thử trên Pixel Office'}
          </button>
        </div>
        {testNotice && (
          <p className="text-[11px] font-semibold text-[#0369A1]">{testNotice}</p>
        )}
      </div>

      {/* Full-Width Panoramic 4-Zone Pixel Office Canvas */}
      <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
          <span className="font-semibold text-[#0F172A]">
            Bản đồ Văn phòng AI 24/7 — Bấm vào Nhân sự Pixel hoặc Khách hàng Pixel để xem chi tiết
          </span>
          <div className="flex flex-wrap items-center gap-3 text-[10px] font-semibold">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#7C3AED]" /> Khách hàng Pixel
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#059669]" /> Đang xử lý
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#D97706]" /> Chờ chủ duyệt
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#0284C7]" /> Trực ca sẵn sàng
            </span>
          </div>
        </div>
        <canvas
          ref={canvasRef}
          width={LOGICAL_W * PX}
          height={LOGICAL_H * PX}
          onClick={handleCanvasClick}
          className="w-full h-auto block cursor-pointer bg-[#F8FAFC]"
          aria-label="Phòng giám sát thực tế Pixel Office hiển thị nhân sự AI và khách hàng đang tương tác"
        />
      </div>

      {/* Bottom 2-Column Live Inspector: Agent Cards (Left) + Real Timeline & Replay History (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Live Status of 6 Agents */}
        <div className="lg:col-span-5 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
              Đội ngũ Nhân sự AI ({onlineCount}/{agentCards.length || 6} đang trực)
            </h3>
          </div>
          <div className="divide-y divide-[#E2E8F0]">
            {agentCards.map((ag) => {
              const selected = selectedAgentId === ag.id;
              return (
                <button
                  key={ag.id}
                  type="button"
                  onClick={() => {
                    setSelectedAgentId(ag.id);
                    if (ag.activeRunId) setSelectedRunId(ag.activeRunId);
                  }}
                  className={`w-full text-left p-3 flex items-start gap-3 cursor-pointer transition-colors ${
                    selected ? 'bg-[#EFF6FF]' : 'bg-white hover:bg-[#F8FAFC]'
                  }`}
                >
                  <PixelAgentAvatar
                    agentId={ag.id}
                    active={ag.isOnline || ag.state === 'working'}
                    shirtColor={ag.pixelShirt}
                    hairColor={ag.pixelHair}
                    size={38}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F172A] truncate">
                        <span className="font-mono text-[#0369A1] mr-1">{ag.id}</span>
                        {ag.title}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                          ag.state === 'working'
                            ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                            : ag.state === 'waiting_approval'
                              ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                              : ag.state === 'just_replied'
                                ? 'bg-[#EFF6FF] text-[#0369A1] border-[#BAE6FD]'
                                : ag.isOnline
                                  ? 'bg-[#F8FAFC] text-[#0284C7] border-[#BAE6FD]'
                                  : 'bg-[#F8FAFC] text-[#94A3B8] border-[#E2E8F0]'
                        }`}
                      >
                        {ag.state === 'working'
                          ? 'Đang xử lý'
                          : ag.state === 'waiting_approval'
                            ? 'Chờ duyệt'
                            : ag.state === 'just_replied'
                              ? 'Vừa xong'
                              : ag.isOnline
                                ? 'Trực ca'
                                : 'Nghỉ ca'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#475569] line-clamp-2 leading-snug">
                      {ag.activityText}
                    </p>
                    <p className="text-[10px] font-mono text-[#64748B]">
                      Hôm nay: {ag.handledToday} ca
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Active/Selected Run Step-by-Step Timeline + Real Past Runs Replay */}
        <div className="lg:col-span-7 space-y-4">
          {/* Selected Run Detailed Timeline */}
          <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#EFF6FF] flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-[#0284C7]" />
                  {focusedRun
                    ? `Diễn biến trực tiếp · ${focusedRun.customerName} (${focusedRun.channelLabel})`
                    : 'Diễn biến trực tiếp'}
                </h3>
                {focusedRun && (
                  <p className="text-[11px] text-[#475569] truncate mt-0.5">
                    Khách hỏi: &ldquo;{focusedRun.incomingText}&rdquo;
                  </p>
                )}
              </div>
              {focusedRun && !replayRun && (
                <button
                  type="button"
                  onClick={() => {
                    setReplayRun(focusedRun);
                    setReplayStepIdx(0);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[#0284C7] bg-white hover:bg-[#E0F2FE] px-2.5 py-1 text-[11px] font-bold text-[#0369A1] cursor-pointer shrink-0"
                >
                  <Play className="h-3 w-3" /> Xem lại trên Pixel
                </button>
              )}
            </div>

            {!focusedRun ? (
              <div className="p-6 text-center space-y-2 text-xs text-[#64748B]">
                <p className="font-semibold text-[#0F172A]">
                  Văn phòng Pixel đang sẵn sàng — chưa có phiên xử lý nào gần đây
                </p>
                <p>
                  Nhắn tin vào Fanpage / Zalo / Telegram đã bật, hoặc gõ 1 câu vào ô{' '}
                  <strong>Thử trên Pixel Office</strong> phía trên để xem Khách hàng Pixel và Nhân
                  sự AI Pixel di chuyển &amp; làm việc trực tiếp!
                </p>
              </div>
            ) : (
              <div className="p-4 space-y-3">
                <div className="space-y-2">
                  {focusedRun.steps.map((st, idx) => {
                    const meta = stageBadgeMeta(st.stage);
                    const isReplayCurrent = replayRun?.id === focusedRun.id && replayStepIdx === idx;
                    return (
                      <div
                        key={`${st.at}-${idx}`}
                        className={`rounded-lg border px-3 py-2 text-xs flex items-start justify-between gap-2 ${
                          isReplayCurrent
                            ? 'border-[#0284C7] bg-[#EFF6FF]'
                            : 'border-[#E2E8F0] bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold border ${meta.cls}`}
                            >
                              {meta.label}
                            </span>
                            <span className="font-mono text-[10px] font-bold text-[#0369A1]">
                              {st.agentId}
                            </span>
                            {st.toolKey && (
                              <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded px-1.5 py-0.5">
                                <Wrench className="h-2.5 w-2.5" />
                                {st.toolKey}
                              </span>
                            )}
                            {st.targetAgentId && (
                              <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[#6D28D9]">
                                <ArrowRight className="h-3 w-3" />
                                {st.targetAgentId}
                              </span>
                            )}
                          </div>
                          <p className="text-[#0F172A] leading-snug">{st.description}</p>
                        </div>
                        <span className="font-mono text-[10px] text-[#64748B] shrink-0">
                          {new Date(st.at).toLocaleTimeString('vi-VN')}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {focusedRun.replyPreview && (
                  <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3 text-xs space-y-1">
                    <p className="font-bold text-[#0369A1] flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
                      Phản hồi gửi ra khách ({focusedRun.totalTokens.toLocaleString('vi-VN')} token)
                    </p>
                    <p className="text-[#0F172A] whitespace-pre-wrap leading-relaxed">
                      {focusedRun.replyPreview}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Recent Real Runs List with 1-Click Pixel Replay */}
          <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                Các ca xử lý thật gần nhất ({recentRuns.length}) · Bấm để phát lại trên Pixel
              </h3>
              <span className="text-[10px] font-mono text-[#64748B]">
                {connections.length} kênh kết nối
              </span>
            </div>
            <div className="divide-y divide-[#E2E8F0] max-h-64 overflow-y-auto">
              {recentRuns.length === 0 ? (
                <p className="p-4 text-center text-xs text-[#64748B]">Chưa có ca nào được ghi nhận.</p>
              ) : (
                recentRuns.map((run) => {
                  const meta = stageBadgeMeta(run.stage);
                  const active = focusedRun?.id === run.id;
                  return (
                    <div
                      key={run.id}
                      onClick={() => {
                        setReplayRun(null);
                        setSelectedRunId(run.id);
                        setSelectedAgentId(run.currentAgentId);
                      }}
                      className={`px-4 py-2.5 flex items-center justify-between gap-2 cursor-pointer text-xs ${
                        active ? 'bg-[#EFF6FF]' : 'bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold border ${meta.cls}`}>
                            {meta.label}
                          </span>
                          <span className="font-bold text-[#0F172A] truncate">
                            {run.customerName}
                          </span>
                          <span className="font-mono text-[10px] text-[#0369A1]">
                            → {run.currentAgentId}
                          </span>
                          {run.isSimulation && (
                            <span className="rounded bg-[#F5F3FF] text-[#6D28D9] px-1 py-0.5 text-[9px] font-bold">
                              Test
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                          {run.incomingText}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="hidden sm:inline-flex items-center gap-0.5 font-mono text-[10px] text-[#64748B]">
                          <Clock className="h-3 w-3" />
                          {new Date(run.updatedAt).toLocaleTimeString('vi-VN')}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedRunId(run.id);
                            setReplayRun(run);
                            setReplayStepIdx(0);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#BAE6FD] bg-white hover:bg-[#EFF6FF] px-2 py-1 text-[10px] font-bold text-[#0369A1] cursor-pointer"
                          title="Diễn lại ca này từng bước trên văn phòng Pixel"
                        >
                          <Play className="h-2.5 w-2.5" /> Replay
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
