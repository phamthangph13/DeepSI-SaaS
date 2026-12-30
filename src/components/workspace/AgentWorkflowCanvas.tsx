'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  Save,
  Plus,
  Link2,
  Trash2,
  Sparkles,
  CheckCircle2,
  X,
  ArrowRight,
  Maximize2,
  ZoomIn,
  ZoomOut,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutGrid,
  Search,
  Play,
  FolderPlus,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
  Pencil,
} from 'lucide-react';
import { DEPARTMENTS } from '@/data/agents';
import type {
  AgentWorkflowTemplate,
  DynamicAgentRole,
  PlatformConnection,
  WorkflowEdge,
  WorkflowNode,
} from '@/lib/cmsStore';
import type { OperatingSchedule } from '@/lib/governance';
import type { KnowledgeDoc } from '@/lib/saasStore';
import { PixelAgentAvatar } from '@/components/shared/PixelAgentAvatar';
import { PlatformLogo } from '@/components/shared/PlatformLogo';
import {
  TemplateScopeModal,
  type TemplateScopePayload,
} from '@/components/workspace/TemplateScopeModal';
import { WorkflowNodeInspector } from '@/components/workspace/WorkflowNodeInspector';
import { WorkflowPlatformNodeInspector } from '@/components/workspace/WorkflowPlatformNodeInspector';
import { WorkflowConditionEditor } from '@/components/workspace/WorkflowConditionEditor';
import {
  detectPlatformFamily,
  getEffectiveSpreadsheetTabs,
  getNodeOverrideLabels,
} from '@/lib/governance';

const NODE_W = 220;
const NODE_H = 100;

const STARTER_BLUEPRINTS = [
  {
    id: 'sales-night',
    label: 'Shop Online 24/7',
    desc: 'Kênh chat → Trực chat → Chốt đơn → Ghi CRM Sheets',
    agentIds: ['AG-01', 'AG-02', 'AG-10'] as const,
    triggers: ['Khách xin chiết khấu / mua sỉ', 'Khách để lại SĐT / địa chỉ chốt đơn'],
  },
  {
    id: 'booking-spa',
    label: 'Đặt lịch & Bám lead',
    desc: 'Kênh chat → Trực chat → Đặt lịch hẹn → Bám đuổi lead',
    agentIds: ['AG-01', 'AG-04', 'AG-07'] as const,
    triggers: ['Khách muốn đặt lịch hẹn', 'Khách hỏi giá nhưng chưa chốt sau 4h'],
  },
  {
    id: 'after-sales',
    label: 'Hậu mãi & Khiếu nại',
    desc: 'Kênh chat → Trực chat → Tra đơn & Sau bán → Ghi CRM',
    agentIds: ['AG-01', 'AG-03', 'AG-10'] as const,
    triggers: ['Khách hỏi vận đơn / đổi trả', 'Luôn ghi nhận vào sổ CRM'],
  },
] as const;

function computeAutoLayout(nodes: WorkflowNode[], edges: WorkflowEdge[]): WorkflowNode[] {
  if (nodes.length === 0) return nodes;
  const depth = new Map<string, number>();

  for (const n of nodes) {
    depth.set(n.id, n.kind === 'platform' ? 0 : 1);
  }

  for (let pass = 0; pass < nodes.length; pass++) {
    for (const e of edges) {
      const dFrom = depth.get(e.fromNodeId);
      const dTo = depth.get(e.toNodeId);
      if (dFrom !== undefined && dTo !== undefined && dTo <= dFrom) {
        depth.set(e.toNodeId, Math.min(5, dFrom + 1));
      }
    }
  }

  const columns = new Map<number, WorkflowNode[]>();
  for (const n of nodes) {
    const col = depth.get(n.id) ?? 1;
    const list = columns.get(col) ?? [];
    list.push(n);
    columns.set(col, list);
  }

  const colKeys = Array.from(columns.keys()).sort((a, b) => a - b);
  const colGap = 248;
  const rowGap = 114;

  const positioned = new Map<string, { x: number; y: number }>();
  const maxRows = Math.max(...colKeys.map((k) => columns.get(k)?.length ?? 1));
  const totalHeight = maxRows * rowGap;

  colKeys.forEach((colKey, colIdx) => {
    const colNodes = columns.get(colKey) ?? [];
    const colHeight = colNodes.length * rowGap;
    const startY = Math.max(40, (totalHeight - colHeight) / 2 + 40);
    colNodes.forEach((n, rowIdx) => {
      positioned.set(n.id, {
        x: 40 + colIdx * colGap,
        y: Math.round(startY + rowIdx * rowGap),
      });
    });
  });

  return nodes.map((n) => {
    const pos = positioned.get(n.id);
    return pos ? { ...n, x: pos.x, y: pos.y } : n;
  });
}

function buildBlueprintGraph(
  blueprintId: (typeof STARTER_BLUEPRINTS)[number]['id'],
  connections: PlatformConnection[],
  agents: DynamicAgentRole[]
): { nodes: WorkflowNode[]; edges: WorkflowEdge[] } {
  const tpl = STARTER_BLUEPRINTS.find((t) => t.id === blueprintId);
  if (!tpl) return { nodes: [], edges: [] };

  const rawNodes: WorkflowNode[] = [];
  const nextEdges: WorkflowEdge[] = [];
  const plts = connections.slice(0, 2);

  plts.forEach((c) => {
    rawNodes.push({ id: `plt-${c.id}`, kind: 'platform', refId: c.id, x: 0, y: 0 });
  });

  const chosenAgents: string[] = [];
  for (const wantedId of tpl.agentIds) {
    const candidate = agents.find((a) => a.id === wantedId);
    if (candidate) chosenAgents.push(candidate.id);
  }
  if (chosenAgents.length === 0) {
    agents.slice(0, 3).forEach((a) => chosenAgents.push(a.id));
  }

  chosenAgents.forEach((agId) => {
    rawNodes.push({ id: `ag-${agId}`, kind: 'agent', refId: agId, x: 0, y: 0 });
  });

  if (chosenAgents[0]) {
    plts.forEach((c) => {
      nextEdges.push({
        id: `e-p-${c.id}-${chosenAgents[0]}`,
        fromNodeId: `plt-${c.id}`,
        toNodeId: `ag-${chosenAgents[0]}`,
        trigger: 'Khi có tin nhắn / bình luận mới',
        conditions: [{ id: `c-in-${c.id}`, type: 'event', value: 'Khi có tin nhắn / bình luận mới' }],
      });
    });
  }

  for (let i = 0; i < chosenAgents.length - 1; i++) {
    const trig = tpl.triggers[i] || 'Chuyển giao tự động';
    nextEdges.push({
      id: `e-tpl-${i}-${chosenAgents[i]}-${chosenAgents[i + 1]}`,
      fromNodeId: `ag-${chosenAgents[i]}`,
      toNodeId: `ag-${chosenAgents[i + 1]}`,
      trigger: trig,
      priority: i + 1,
      conditions: [{ id: `c-tpl-${i}`, type: 'intent', value: trig }],
    });
  }

  return { nodes: computeAutoLayout(rawNodes, nextEdges), edges: nextEdges };
}

export function AgentWorkflowCanvas({
  connections,
  agents,
  activeAgentIds,
  knowledgeDocs = [],
}: {
  connections: PlatformConnection[];
  agents: DynamicAgentRole[];
  activeAgentIds: string[];
  knowledgeDocs?: KnowledgeDoc[];
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null);

  // Multi-template state
  const [templates, setTemplates] = useState<AgentWorkflowTemplate[]>([]);
  const [activeTemplateId, setActiveTemplateId] = useState<string>('');
  const [templateName, setTemplateName] = useState('Sơ đồ bán hàng 24/7');
  const [templateDesc, setTemplateDesc] = useState('');
  const [nodes, setNodes] = useState<WorkflowNode[]>([]);
  const [edges, setEdges] = useState<WorkflowEdge[]>([]);
  const [targetConnectionIds, setTargetConnectionIds] = useState<string[]>([]);
  const [docScopeMode, setDocScopeMode] = useState<'all-active' | 'selected'>('all-active');
  const [allowedDocIds, setAllowedDocIds] = useState<string[]>([]);
  const [operatingSchedule, setOperatingSchedule] = useState<OperatingSchedule>('24-7');
  const [showScopeModal, setShowScopeModal] = useState(false);

  // Create template modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [showBlueprintsMenu, setShowBlueprintsMenu] = useState(false);
  const [newTplName, setNewTplName] = useState('');
  const [newTplDesc, setNewTplDesc] = useState('');
  const [newTplBlueprint, setNewTplBlueprint] = useState<
    'empty' | (typeof STARTER_BLUEPRINTS)[number]['id']
  >('sales-night');
  const [creatingTpl, setCreatingTpl] = useState(false);

  // Viewport pan & zoom
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [fitVersion, setFitVersion] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [paletteTab, setPaletteTab] = useState<'agents' | 'platforms'>('agents');
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteOnlyActive, setPaletteOnlyActive] = useState(false);
  const [openDeptId, setOpenDeptId] = useState<string>('sales-cskh');

  const [connectingFromId, setConnectingFromId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [extraCustomDocs, setExtraCustomDocs] = useState<KnowledgeDoc[]>([]);
  const allKnowledgeDocs = [
    ...extraCustomDocs,
    ...knowledgeDocs.filter((d) => !extraCustomDocs.some((e) => e.id === d.id)),
  ];
  const [draggingNode, setDraggingNode] = useState<{
    nodeId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const [panning, setPanning] = useState<{
    startClientX: number;
    startClientY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState('');
  const [isDirty, setIsDirty] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const initialLoadedRef = useRef(false);

  const syncTemplateUrl = useCallback((tplId: string) => {
    if (typeof window === 'undefined' || !tplId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('template') !== tplId) {
      url.searchParams.set('template', tplId);
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const triggerFit = useCallback(() => {
    setFitVersion((v) => v + 1);
  }, []);

  const selectTemplateIntoEditor = useCallback(
    (tpl: AgentWorkflowTemplate, skipConfirm = false) => {
      if (!skipConfirm && isDirty) {
        const ok = window.confirm(
          'Quy trình hiện tại có thay đổi chưa lưu. Chuyển quy trình sẽ mất thay đổi chưa lưu. Tiếp tục?'
        );
        if (!ok) return;
      }
      setActiveTemplateId(tpl.id);
      setTemplateName(tpl.name);
      setTemplateDesc(tpl.description || '');
      setNodes(tpl.nodes ?? []);
      setEdges(tpl.edges ?? []);
      setTargetConnectionIds(tpl.targetConnectionIds ?? []);
      setDocScopeMode(tpl.docScopeMode === 'selected' ? 'selected' : 'all-active');
      setAllowedDocIds(tpl.allowedDocIds ?? []);
      setOperatingSchedule(tpl.operatingSchedule || '24-7');
      setSelectedEdgeId(null);
      setSelectedNodeId(null);
      setConnectingFromId(null);
      setIsDirty(false);
      setSaveError('');
      syncTemplateUrl(tpl.id);
      triggerFit();
    },
    [isDirty, syncTemplateUrl, triggerFit]
  );

  // Warn browser reload / tab close when unsaved edits exist
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  // Auto-fit nodes cleanly in viewport
  useEffect(() => {
    if (fitVersion === 0) return;
    const el = viewportRef.current;
    if (!el || nodes.length === 0) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const rect = el.getBoundingClientRect();
    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const maxX = Math.max(...nodes.map((n) => n.x + NODE_W));
    const maxY = Math.max(...nodes.map((n) => n.y + NODE_H));

    const contentW = Math.max(200, maxX - minX);
    const contentH = Math.max(120, maxY - minY);
    const padX = 56;
    const padY = 64;

    const scaleX = (rect.width - padX * 2) / contentW;
    const scaleY = (rect.height - padY * 2) / contentH;
    const nextZoom = Math.max(0.55, Math.min(1.05, Math.min(scaleX, scaleY)));

    const centerX = minX + contentW / 2;
    const centerY = minY + contentH / 2;

    setZoom(Math.round(nextZoom * 100) / 100);
    setPan({
      x: Math.round(rect.width / 2 - centerX * nextZoom),
      y: Math.round(rect.height / 2 - centerY * nextZoom),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitVersion]);

  // Load user's saved workflow templates ONCE on mount (never reset unsaved edits on parent re-renders)
  useEffect(() => {
    if (initialLoadedRef.current) return;
    initialLoadedRef.current = true;
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/workspace/workflows');
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          const list = (data.templates ?? []) as AgentWorkflowTemplate[];
          setTemplates(list);

          const requestedId =
            typeof window !== 'undefined'
              ? new URLSearchParams(window.location.search).get('template')
              : null;

          if (list.length > 0) {
            const target = list.find((t) => t.id === requestedId) || list[0];
            setActiveTemplateId(target.id);
            setTemplateName(target.name);
            setTemplateDesc(target.description || '');
            setNodes(target.nodes ?? []);
            setEdges(target.edges ?? []);
            setTargetConnectionIds(target.targetConnectionIds ?? []);
            setDocScopeMode(target.docScopeMode === 'selected' ? 'selected' : 'all-active');
            setAllowedDocIds(target.allowedDocIds ?? []);
            setOperatingSchedule(target.operatingSchedule || '24-7');
            setIsDirty(false);
            syncTemplateUrl(target.id);
            triggerFit();
          } else if (agents.length > 0) {
            const draft = buildBlueprintGraph('sales-night', connections, agents);
            setNodes(draft.nodes);
            setEdges(draft.edges);
            setTemplateName('Kịch bản bán hàng ca đêm');
            setIsDirty(true);
            triggerFit();
          }
        }
      } finally {
        if (active) setLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveTemplate = useCallback(async (overrideScope?: TemplateScopePayload) => {
    setSaving(true);
    setNotice('');
    setSaveError('');
    try {
      const canvasPlatformConnIds = nodes
        .filter((n) => n.kind === 'platform')
        .map((n) => connections.find((c) => c.id === n.refId || c.platformId === n.refId)?.id)
        .filter((id): id is string => Boolean(id));
      const baseScope = overrideScope ?? {
        targetConnectionIds,
        docScopeMode,
        allowedDocIds,
        operatingSchedule,
      };
      const mergedTargetConnectionIds = overrideScope
        ? overrideScope.targetConnectionIds
        : Array.from(new Set([...baseScope.targetConnectionIds, ...canvasPlatformConnIds]));
      const scope = {
        ...baseScope,
        targetConnectionIds: mergedTargetConnectionIds,
      };
      const res = await fetch('/api/workspace/workflows', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: activeTemplateId || undefined,
          name: templateName.trim() || 'Quy trình phối hợp 24/7',
          description: templateDesc,
          nodes,
          edges,
          ...scope,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.template) {
        const saved = data.template as AgentWorkflowTemplate;
        setActiveTemplateId(saved.id);
        setNodes(saved.nodes ?? []);
        setEdges(saved.edges ?? []);
        setTargetConnectionIds(saved.targetConnectionIds ?? []);
        setTemplates((prev) => {
          const exists = prev.some((t) => t.id === saved.id);
          return exists ? prev.map((t) => (t.id === saved.id ? saved : t)) : [saved, ...prev];
        });
        setIsDirty(false);
        setEditingName(false);
        syncTemplateUrl(saved.id);
        setNotice(`Đã lưu trọn vẹn "${saved.name}"!`);
        setTimeout(() => setNotice(''), 3500);
      } else {
        setSaveError(data.error || `Lưu thất bại (HTTP ${res.status}). Vui lòng thử lại.`);
      }
    } catch {
      setSaveError('Lỗi mạng khi lưu quy trình. Kiểm tra kết nối và bấm Lưu lại.');
    } finally {
      setSaving(false);
    }
  }, [
    activeTemplateId,
    allowedDocIds,
    connections,
    docScopeMode,
    edges,
    nodes,
    operatingSchedule,
    syncTemplateUrl,
    targetConnectionIds,
    templateDesc,
    templateName,
  ]);

  // Support Ctrl+S / Cmd+S to save canvas immediately
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!saving) void handleSaveTemplate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveTemplate, saving]);

  const handleCreateTemplate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTplName.trim()) return;
    setCreatingTpl(true);
    try {
      const starter =
        newTplBlueprint === 'empty'
          ? { nodes: [], edges: [] }
          : buildBlueprintGraph(newTplBlueprint, connections, agents);

      const res = await fetch('/api/workspace/workflows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newTplName.trim(),
          description: newTplDesc.trim(),
          nodes: starter.nodes,
          edges: starter.edges,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const created = data.template as AgentWorkflowTemplate;
        setTemplates((prev) => [created, ...prev]);
        selectTemplateIntoEditor(created, true);
        setNewTplName('');
        setNewTplDesc('');
        setShowCreateModal(false);
        setNotice(`Đã tạo quy trình mới "${created.name}"!`);
        setTimeout(() => setNotice(''), 2500);
      }
    } finally {
      setCreatingTpl(false);
    }
  };

  const handleDeleteActiveTemplate = async () => {
    if (!activeTemplateId) return;
    if (!window.confirm(`Xóa quy trình "${templateName}" khỏi danh sách?`)) return;
    const res = await fetch(`/api/workspace/workflows?id=${encodeURIComponent(activeTemplateId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const remaining = templates.filter((t) => t.id !== activeTemplateId);
      setTemplates(remaining);
      if (remaining.length > 0) {
        selectTemplateIntoEditor(remaining[0], true);
      } else {
        setActiveTemplateId('');
        setTemplateName('Quy trình phối hợp mới');
        setTemplateDesc('');
        setNodes([]);
        setEdges([]);
        setIsDirty(false);
      }
      setNotice('Đã xóa quy trình.');
      setTimeout(() => setNotice(''), 2000);
    }
  };

  const applyBlueprint = (blueprintId: (typeof STARTER_BLUEPRINTS)[number]['id']) => {
    const graph = buildBlueprintGraph(blueprintId, connections, agents);
    setNodes(graph.nodes);
    setEdges(graph.edges);
    setSelectedEdgeId(null);
    setSelectedNodeId(null);
    setConnectingFromId(null);
    setIsDirty(true);
    triggerFit();
  };

  const handleAutoLayout = () => {
    const laidOut = computeAutoLayout(nodes, edges);
    setNodes(laidOut);
    setIsDirty(true);
    triggerFit();
  };

  const addNodeToCanvas = (kind: 'platform' | 'agent', refId: string) => {
    const id = `${kind === 'platform' ? 'plt' : 'ag'}-${refId}`;
    if (nodes.some((n) => n.id === id)) return;
    const next = [
      ...nodes,
      {
        id,
        kind,
        refId,
        x: kind === 'platform' ? 40 : 280 + (nodes.length % 3) * 220,
        y: 60 + Math.floor(nodes.length / 3) * 110,
      },
    ];
    const laidOut = computeAutoLayout(next, edges);
    setNodes(laidOut);
    setIsDirty(true);
    if (kind === 'platform') {
      const matchedConn = connections.find((c) => c.id === refId);
      if (matchedConn) {
        setTargetConnectionIds((prev) =>
          prev.includes(matchedConn.id) ? prev : [...prev, matchedConn.id]
        );
      }
    }
    triggerFit();
  };

  const removeNode = (nodeId: string) => {
    setNodes((prev) => prev.filter((n) => n.id !== nodeId));
    setEdges((prev) => prev.filter((e) => e.fromNodeId !== nodeId && e.toNodeId !== nodeId));
    if (connectingFromId === nodeId) setConnectingFromId(null);
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
    setIsDirty(true);
  };

  const handleConnectTarget = (targetNodeId: string) => {
    if (!connectingFromId || connectingFromId === targetNodeId) {
      setConnectingFromId(null);
      return;
    }
    const exists = edges.some(
      (e) => e.fromNodeId === connectingFromId && e.toNodeId === targetNodeId
    );
    if (!exists) {
      const fromNode = nodes.find((n) => n.id === connectingFromId);
      const newEdge: WorkflowEdge = {
        id: `e-${connectingFromId}-to-${targetNodeId}`,
        fromNodeId: connectingFromId,
        toNodeId: targetNodeId,
        trigger: fromNode?.kind === 'platform' ? 'Khi có tin nhắn mới' : 'Khi khách để lại SĐT',
      };
      setEdges((prev) => [...prev, newEdge]);
      setSelectedEdgeId(newEdge.id);
      setIsDirty(true);
    }
    setConnectingFromId(null);
  };

  const handlePointerMoveViewport = (clientX: number, clientY: number) => {
    if (draggingNode) {
      const dx = (clientX - draggingNode.startClientX) / zoom;
      const dy = (clientY - draggingNode.startClientY) / zoom;
      setNodes((prev) =>
        prev.map((n) =>
          n.id === draggingNode.nodeId
            ? { ...n, x: Math.round(draggingNode.origX + dx), y: Math.round(draggingNode.origY + dy) }
            : n
        )
      );
      setIsDirty(true);
      return;
    }
    if (panning) {
      setPan({
        x: Math.round(panning.origPanX + (clientX - panning.startClientX)),
        y: Math.round(panning.origPanY + (clientY - panning.startClientY)),
      });
    }
  };

  const selectedEdge = edges.find((e) => e.id === selectedEdgeId) || null;
  const activeTemplateObj = templates.find((t) => t.id === activeTemplateId) || null;

  const filteredPaletteAgents = [
    ...agents.filter((a) => activeAgentIds.includes(a.id)),
    ...agents.filter((a) => !activeAgentIds.includes(a.id)),
  ].filter((a) => {
    if (paletteOnlyActive && !activeAgentIds.includes(a.id)) return false;
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return true;
    return `${a.id} ${a.title}`.toLowerCase().includes(q);
  });

  const groupedDepartments = DEPARTMENTS.map((dept) => ({
    ...dept,
    items: filteredPaletteAgents.filter((a) => a.department === dept.id),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="h-full w-full flex flex-col bg-[#F8FAFC] overflow-hidden">
      {/* Compact Non-Overflowing Studio Top Bar (Save & Run ALWAYS visible!) */}
      <div className="min-h-[48px] shrink-0 border-b border-[#E2E8F0] bg-white px-2.5 sm:px-3 py-1.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 relative z-30">
        {/* Left: Palette toggle + Template Switcher + Compact Actions */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setPaletteOpen((v) => !v)}
            className="p-1.5 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0284C7] cursor-pointer shrink-0"
            title={paletteOpen ? 'Ẩn kho khối' : 'Mở kho khối'}
          >
            {paletteOpen ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </button>

          {editingName ? (
            <div className="flex items-center gap-1 min-w-0">
              <input
                type="text"
                autoFocus
                value={templateName}
                onChange={(e) => {
                  setTemplateName(e.target.value);
                  setIsDirty(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Escape') setEditingName(false);
                }}
                onBlur={() => setEditingName(false)}
                placeholder="Đặt tên quy trình..."
                className="w-44 sm:w-52 rounded-md border border-[#0284C7] focus:outline-none bg-white px-2 py-1 text-xs font-semibold text-[#0F172A]"
              />
            </div>
          ) : (
            <select
              aria-label="Chọn quy trình phối hợp"
              value={activeTemplateId}
              onChange={(e) => {
                const found = templates.find((t) => t.id === e.target.value);
                if (found) selectTemplateIntoEditor(found);
              }}
              className="min-w-[120px] max-w-[180px] sm:max-w-[230px] truncate rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1.5 text-xs font-semibold text-[#0F172A]"
            >
              {templates.length === 0 ? (
                <option value="">Bản nháp mới (chưa lưu)</option>
              ) : (
                templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.isRunning ? '● ' : ''}
                    {t.name}
                  </option>
                ))
              )}
            </select>
          )}

          <button
            type="button"
            onClick={() => setEditingName((v) => !v)}
            className="p-1.5 rounded-md border border-[#E2E8F0] bg-white hover:border-[#0284C7] text-[#475569] hover:text-[#0284C7] cursor-pointer shrink-0"
            title="Đổi tên quy trình"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1 rounded-md border border-[#BAE6FD] bg-[#EFF6FF] hover:bg-[#E0F2FE] px-2 py-1.5 text-[11px] font-semibold text-[#0369A1] cursor-pointer whitespace-nowrap shrink-0"
            title="Tạo quy trình mới"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Mới</span>
          </button>

          {/* Compact Starter Blueprints Popover */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowBlueprintsMenu((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#0284C7] px-2 py-1.5 text-[11px] font-semibold text-[#475569] cursor-pointer whitespace-nowrap"
              title="Áp nhanh mẫu sơ đồ gợi ý"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#0284C7]" />
              <span className="hidden xl:inline">Mẫu</span>
            </button>
            {showBlueprintsMenu && (
              <div className="absolute left-0 top-full mt-1.5 w-60 rounded-xl border border-[#CBD5E1] bg-white p-1.5 z-50 space-y-1">
                <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                  Áp nhanh sơ đồ mẫu
                </p>
                {STARTER_BLUEPRINTS.map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => {
                      applyBlueprint(bp.id);
                      setShowBlueprintsMenu(false);
                    }}
                    className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-[#EFF6FF] cursor-pointer"
                  >
                    <span className="block text-xs font-semibold text-[#0F172A]">{bp.label}</span>
                    <span className="block text-[10px] text-[#64748B]">{bp.desc}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {activeTemplateId && (
            <button
              type="button"
              onClick={handleDeleteActiveTemplate}
              className="p-1.5 rounded-md border border-[#E2E8F0] bg-white hover:text-[#DC2626] hover:border-[#FECACA] text-[#64748B] cursor-pointer shrink-0"
              title="Xóa quy trình đang chọn"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Right: ALWAYS-VISIBLE Scope + Primary Save + Run */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowScopeModal(true)}
            className="inline-flex items-center gap-1 rounded-md border border-[#BAE6FD] bg-[#EFF6FF] hover:bg-[#E0F2FE] text-[#0369A1] px-2.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
            title="Chọn Fanpage/Shop và bộ tài liệu SOP áp dụng cho Quy trình này"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>
              {targetConnectionIds.length} kênh ·{' '}
              {docScopeMode === 'selected' ? `${allowedDocIds.length} SOP` : 'All SOP'}
            </span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveTemplate()}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap ${
              isDirty
                ? 'bg-[#D97706] hover:bg-[#B45309] text-white'
                : 'bg-[#0284C7] hover:bg-[#0369A1] text-white'
            }`}
            title="Lưu toàn bộ thay đổi trên Canvas (Ctrl+S / Cmd+S)"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Đang lưu...' : isDirty ? 'Lưu*' : 'Lưu'}</span>
          </button>

          <Link
            href="/workspace/van-hanh"
            className="inline-flex items-center gap-1 rounded-md border border-[#059669] bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#047857] px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap"
            title="Sang Bước 4 để bật chạy quy trình"
          >
            <Play className="h-3 w-3" />
            <span>Chạy</span>
          </Link>
        </div>
      </div>

      {/* Main Full-Height Workspace Area */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* Compact Collapsible Left Palette (Wide enough for full readable Vietnamese names) */}
        {paletteOpen && (
          <aside className="w-[280px] shrink-0 border-r border-[#E2E8F0] bg-white flex flex-col min-h-0 z-30 absolute md:static inset-y-0 left-0">
            <div className="p-2.5 border-b border-[#E2E8F0] space-y-2">
              <div className="grid grid-cols-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPaletteTab('agents')}
                  className={`py-1 rounded-md font-semibold cursor-pointer ${
                    paletteTab === 'agents'
                      ? 'bg-white text-[#0284C7] border border-[#BAE6FD]'
                      : 'text-[#64748B]'
                  }`}
                >
                  Nhân sự ({agents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPaletteTab('platforms')}
                  className={`py-1 rounded-md font-semibold cursor-pointer ${
                    paletteTab === 'platforms'
                      ? 'bg-white text-[#0284C7] border border-[#BAE6FD]'
                      : 'text-[#64748B]'
                  }`}
                >
                  Kênh ({connections.length})
                </button>
              </div>

              {paletteTab === 'agents' && (
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="h-3 w-3 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={paletteQuery}
                      onChange={(e) => setPaletteQuery(e.target.value)}
                      placeholder="Tìm nhân sự..."
                      className="w-full rounded-md border border-[#CBD5E1] bg-white pl-7 pr-2 py-1 text-[11px] text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPaletteOnlyActive((v) => !v)}
                    className={`rounded-md border px-2 py-1 text-[10px] font-semibold cursor-pointer shrink-0 ${
                      paletteOnlyActive
                        ? 'bg-[#EFF6FF] text-[#0284C7] border-[#BAE6FD]'
                        : 'bg-white text-[#64748B] border-[#CBD5E1]'
                    }`}
                  >
                    Đang bật
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {paletteTab === 'platforms' ? (
                connections.length === 0 ? (
                  <div className="p-3 text-center space-y-2">
                    <p className="text-[11px] text-[#64748B]">Chưa nối nền tảng nào.</p>
                    <Link
                      href="/workspace/kenh-ket-noi"
                      className="inline-block rounded-md bg-[#0284C7] text-white text-[11px] font-semibold px-3 py-1.5"
                    >
                      + Kết nối 1-Click
                    </Link>
                  </div>
                ) : (
                  Array.from(
                    connections.reduce((map, c) => {
                      const key = c.platformName || c.platformId;
                      const list = map.get(key) ?? [];
                      list.push(c);
                      map.set(key, list);
                      return map;
                    }, new Map<string, PlatformConnection[]>())
                  ).map(([platName, items]) => (
                    <div
                      key={platName}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] overflow-hidden"
                    >
                      <div className="px-2.5 py-1.5 flex items-center justify-between gap-1.5 border-b border-[#E2E8F0]">
                        <span className="flex items-center gap-1.5 min-w-0 text-[10px] font-bold text-[#334155]">
                          <PlatformLogo slugOrId={platName} size={16} />
                          <span className="truncate">{platName}</span>
                        </span>
                        <span className="font-mono text-[10px] font-semibold text-[#0369A1] bg-white border border-[#E2E8F0] px-1.5 rounded">
                          {items.length}
                        </span>
                      </div>
                      <div className="p-1.5 space-y-1 bg-white">
                        {items.map((c) => {
                          const exists = nodes.some(
                            (n) => n.kind === 'platform' && (n.refId === c.id || n.id === `plt-${c.id}`)
                          );
                          return (
                            <button
                              key={c.id}
                              type="button"
                              disabled={exists}
                              onClick={() => addNodeToCanvas('platform', c.id)}
                              className="w-full flex items-center justify-between gap-2 rounded-md border border-[#BAE6FD] bg-[#EFF6FF] hover:border-[#0284C7] disabled:opacity-40 px-2 py-1.5 text-left cursor-pointer"
                              title={`${c.platformName}: ${c.accountLabel}`}
                            >
                              <span className="min-w-0">
                                <span className="flex items-center gap-1.5 text-[11px] font-bold text-[#0F172A]">
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                      c.isPaused ? 'bg-[#D97706]' : 'bg-[#059669]'
                                    }`}
                                  />
                                  <span className="truncate">{c.accountLabel}</span>
                                </span>
                                <span className="block font-mono text-[9px] text-[#64748B] truncate">
                                  {c.id}
                                </span>
                              </span>
                              <Plus className="h-3.5 w-3.5 text-[#0284C7] shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )
              ) : groupedDepartments.length === 0 ? (
                <p className="p-3 text-center text-[11px] text-[#64748B]">
                  Không tìm thấy vị trí phù hợp.
                </p>
              ) : (
                groupedDepartments.map((group) => {
                  const isSearching = paletteQuery.trim().length > 0 || paletteOnlyActive;
                  const isOpen = isSearching || openDeptId === group.id;
                  return (
                    <div
                      key={group.id}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenDeptId(isOpen ? '' : group.id)}
                        className="w-full px-2.5 py-2 flex items-center justify-between gap-1 text-left text-[11px] font-bold text-[#334155] hover:bg-[#EFF6FF] cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 text-[#0284C7] shrink-0" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-[#94A3B8] shrink-0" />
                          )}
                          <span className="truncate">{group.shortLabel}</span>
                        </span>
                        <span className="font-mono text-[10px] font-semibold text-[#0369A1] bg-white border border-[#E2E8F0] px-1.5 rounded">
                          {group.items.length}
                        </span>
                      </button>

                      {isOpen && (
                        <div className="p-1.5 pt-0 space-y-1 bg-white border-t border-[#E2E8F0]">
                          {group.items.map((ag) => {
                            const exists = nodes.some((n) => n.id === `ag-${ag.id}`);
                            const enabled = activeAgentIds.includes(ag.id);
                            return (
                              <button
                                key={ag.id}
                                type="button"
                                disabled={exists}
                                onClick={() => addNodeToCanvas('agent', ag.id)}
                                className={`w-full flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left cursor-pointer disabled:opacity-40 ${
                                  enabled
                                    ? 'border-[#BAE6FD] bg-[#EFF6FF] hover:border-[#0284C7]'
                                    : 'border-[#E2E8F0] bg-white hover:border-[#0284C7]'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <PixelAgentAvatar
                                    agentId={ag.id}
                                    active={enabled}
                                    shirtColor={ag.pixelShirt}
                                    hairColor={ag.pixelHair}
                                    size={28}
                                  />
                                  <span className="min-w-0">
                                    <span className="block font-mono text-[10px] font-bold text-[#0369A1]">
                                      {ag.id}
                                    </span>
                                    <span className="block text-[11px] font-medium text-[#0F172A] leading-snug">
                                      {ag.title}
                                    </span>
                                  </span>
                                </span>
                                <Plus className="h-3.5 w-3.5 text-[#0284C7] shrink-0" />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* Full-Bleed Pan & Zoom Viewport */}
        <div
          ref={viewportRef}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('[data-canvas-ui]')) return;
            setSelectedEdgeId(null);
            setPanning({
              startClientX: e.clientX,
              startClientY: e.clientY,
              origPanX: pan.x,
              origPanY: pan.y,
            });
          }}
          onPointerMove={(e) => handlePointerMoveViewport(e.clientX, e.clientY)}
          onPointerUp={() => {
            setDraggingNode(null);
            setPanning(null);
          }}
          onPointerLeave={() => {
            setDraggingNode(null);
            setPanning(null);
          }}
          className="flex-1 relative overflow-hidden select-none touch-none bg-[#F8FAFC] cursor-grab active:cursor-grabbing"
        >
          {/* Architectural SVG Dot Grid */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none">
            <defs>
              <pattern id="deepsi-studio-grid" width="22" height="22" patternUnits="userSpaceOnUse">
                <rect x="0" y="0" width="2" height="2" fill="#CBD5E1" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#deepsi-studio-grid)" />
          </svg>

          {/* Top-Left Running Pill */}
          {activeTemplateObj && (
            <div
              data-canvas-ui
              className="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 rounded-full border bg-white px-3 py-1 text-[11px] font-semibold border-[#E2E8F0] text-[#334155]"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  activeTemplateObj.isRunning ? 'bg-[#059669]' : 'bg-[#94A3B8]'
                }`}
              />
              <span>{activeTemplateObj.isRunning ? 'Đang chạy 24/7' : 'Đang tạm dừng'}</span>
            </div>
          )}

          {/* Top-Center Floating Notification / Error / Connecting Prompt */}
          {(saveError || notice || connectingFromId) && (
            <div
              data-canvas-ui
              className={`absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full border bg-white px-4 py-1.5 text-xs font-semibold ${
                saveError
                  ? 'border-[#DC2626] text-[#DC2626]'
                  : 'border-[#0284C7] text-[#0369A1]'
              }`}
            >
              {saveError ? (
                <>
                  <span>{saveError}</span>
                  <button
                    type="button"
                    onClick={() => setSaveError('')}
                    className="ml-1 rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[10px] text-[#DC2626] cursor-pointer"
                  >
                    Đóng
                  </button>
                </>
              ) : connectingFromId ? (
                <>
                  <Link2 className="h-3.5 w-3.5 text-[#0284C7]" />
                  <span>Bấm vào Nhân sự AI đích để nối luồng</span>
                  <button
                    type="button"
                    onClick={() => setConnectingFromId(null)}
                    className="ml-1 rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[10px] text-[#0369A1] cursor-pointer"
                  >
                    Hủy
                  </button>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
                  <span>{notice}</span>
                </>
              )}
            </div>
          )}

          {/* Transformed Infinite Plane */}
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
            }}
            className="absolute inset-0"
          >
            {/* Wires Layer */}
            <svg className="overflow-visible absolute top-0 left-0 w-1 h-1 pointer-events-none">
              <defs>
                <marker
                  id="deepsi-arrow-v2"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#0284C7" />
                </marker>
              </defs>
              {edges.map((edge) => {
                const from = nodes.find((n) => n.id === edge.fromNodeId);
                const to = nodes.find((n) => n.id === edge.toNodeId);
                if (!from || !to) return null;

                const x1 = from.x + NODE_W;
                const y1 = from.y + NODE_H / 2;
                const x2 = to.x;
                const y2 = to.y + NODE_H / 2;
                const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
                const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                const isSelected = selectedEdgeId === edge.id;

                return (
                  <path
                    key={edge.id}
                    d={pathD}
                    fill="none"
                    stroke={isSelected ? '#0369A1' : '#0284C7'}
                    strokeWidth={isSelected ? 3 : 2}
                    markerEnd="url(#deepsi-arrow-v2)"
                  />
                );
              })}
            </svg>

            {/* Clickable Wire Trigger Pills */}
            {edges.map((edge) => {
              const from = nodes.find((n) => n.id === edge.fromNodeId);
              const to = nodes.find((n) => n.id === edge.toNodeId);
              if (!from || !to) return null;
              const midX = (from.x + NODE_W + to.x) / 2;
              const midY = (from.y + to.y) / 2 + NODE_H / 2;
              const isSelected = selectedEdgeId === edge.id;
              return (
                <button
                  key={`lbl-${edge.id}`}
                  data-canvas-ui
                  type="button"
                  onClick={() => setSelectedEdgeId(isSelected ? null : edge.id)}
                  style={{
                    left: midX,
                    top: midY,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`absolute z-10 max-w-[155px] truncate rounded-full px-2.5 py-0.5 text-[10px] font-semibold border cursor-pointer ${
                    isSelected
                      ? 'bg-[#0284C7] text-white border-[#0369A1]'
                      : 'bg-white text-[#0369A1] border-[#BAE6FD] hover:border-[#0284C7]'
                  }`}
                >
                  {edge.trigger}
                </button>
              );
            })}

            {/* Nodes */}
            {nodes.map((node) => {
              const isPlatform = node.kind === 'platform';
              const conn = isPlatform
                ? connections.find((c) => c.id === node.refId || c.platformId === node.refId)
                : undefined;
              const siblingConns =
                isPlatform && conn
                  ? connections.filter((c) => c.platformId === conn.platformId)
                  : [];
              const agent = !isPlatform ? agents.find((a) => a.id === node.refId) : undefined;
              const isSource = connectingFromId === node.id;
              const canBeTarget = Boolean(
                connectingFromId && connectingFromId !== node.id && !isPlatform
              );

              return (
                <div
                  key={node.id}
                  data-canvas-ui
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if ((e.target as HTMLElement).closest('button')) return;
                    if (canBeTarget) {
                      handleConnectTarget(node.id);
                      return;
                    }
                    setDraggingNode({
                      nodeId: node.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origX: node.x,
                      origY: node.y,
                    });
                  }}
                  style={{
                    left: node.x,
                    top: node.y,
                    width: NODE_W,
                    minHeight: NODE_H,
                  }}
                  className={`absolute z-20 rounded-xl border p-2.5 bg-white transition-colors ${
                    isSource
                      ? 'border-2 border-[#0284C7] bg-[#EFF6FF]'
                      : canBeTarget
                        ? 'border-2 border-[#059669] bg-[#ECFDF5] cursor-pointer'
                        : isPlatform
                          ? 'border-[#0284C7] bg-[#EFF6FF] cursor-grab active:cursor-grabbing'
                          : 'border-[#CBD5E1] hover:border-[#0284C7] cursor-grab active:cursor-grabbing'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      {isPlatform ? (
                        <PlatformLogo
                          slugOrId={conn?.platformName || node.refId}
                          size={30}
                        />
                      ) : (
                        <PixelAgentAvatar
                          agentId={node.refId}
                          active={activeAgentIds.includes(node.refId)}
                          shirtColor={agent?.pixelShirt}
                          hairColor={agent?.pixelHair}
                          size={30}
                        />
                      )}
                      <div className="min-w-0">
                        <p className="font-mono text-[9px] font-bold text-[#0369A1] leading-none truncate">
                          {isPlatform ? conn?.platformName || 'KÊNH KẾT NỐI' : node.refId}
                        </p>
                        {isPlatform && siblingConns.length > 1 ? (
                          <select
                            data-canvas-ui
                            value={conn?.id || ''}
                            onPointerDown={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const nextConnId = e.target.value;
                              setNodes((prev) =>
                                prev.map((n) =>
                                  n.id === node.id ? { ...n, refId: nextConnId } : n
                                )
                              );
                              setIsDirty(true);
                              setTargetConnectionIds((prev) =>
                                Array.from(
                                  new Set([
                                    ...prev.filter((id) => id !== conn?.id),
                                    nextConnId,
                                  ])
                                )
                              );
                            }}
                            className="mt-0.5 w-full max-w-[130px] rounded border border-[#BAE6FD] bg-white px-1 py-0.5 text-[10px] font-bold text-[#0F172A] cursor-pointer"
                          >
                            {siblingConns.map((sc) => (
                              <option key={sc.id} value={sc.id}>
                                {sc.accountLabel}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <p className="text-[11px] font-bold text-[#0F172A] leading-tight line-clamp-2 mt-0.5">
                            {isPlatform
                              ? conn?.accountLabel || conn?.platformName || node.refId
                              : agent?.title || node.refId}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeNode(node.id)}
                      className="p-0.5 text-[#94A3B8] hover:text-[#DC2626] cursor-pointer shrink-0"
                      title="Gỡ khối"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>

                  {/* Compact Configuration Summary Badges */}
                  {(() => {
                    const badges: string[] = [];
                    if (isPlatform && node.platformConfig) {
                      const p = node.platformConfig;
                      const fam = detectPlatformFamily(conn?.platformName || node.refId);
                      if (fam === 'google-sheets' || fam === 'google-mail') {
                        if (p.allowedSpreadsheets && p.allowedSpreadsheets.length > 0) {
                          const totalTabs = p.allowedSpreadsheets.reduce(
                            (sum, r) => sum + getEffectiveSpreadsheetTabs(r).length,
                            0
                          );
                          badges.push(
                            totalTabs > 0
                              ? `Sheets: ${p.allowedSpreadsheets.length} file (${totalTabs} tab)`
                              : `Sheets: ${p.allowedSpreadsheets.length} file`
                          );
                        }
                        if (p.allowedDriveFiles && p.allowedDriveFiles.length > 0) {
                          badges.push(`Drive: ${p.allowedDriveFiles.length} tệp`);
                        }
                        if (p.gmailSendMode) {
                          badges.push(
                            p.gmailSendMode === 'auto-send'
                              ? 'Mail: Tự gửi'
                              : p.gmailSendMode === 'read-only'
                                ? 'Mail: Chỉ đọc'
                                : 'Mail: Nháp'
                          );
                        }
                      } else if (fam === 'telegram') {
                        if (p.telegramTargetChatIds && p.telegramTargetChatIds.length > 0) {
                          badges.push(`TG: ${p.telegramTargetChatIds.length} nhóm`);
                        }
                      } else {
                        if (p.approvalMode === 'draft-approval') badges.push('Duyệt nháp');
                        if (p.allowReplyComment === false) badges.push('Tắt Cmt');
                        if (p.allowAutoPost === false) badges.push('Tắt Đăng bài');
                      }
                      if (p.channelDocAccessMode === 'selected') {
                        badges.push(`${p.channelAllowedDocIds?.length || 0} SOP`);
                      }
                    } else if (!isPlatform) {
                      const ov = getNodeOverrideLabels(node.nodeConfig);
                      if (ov.length > 0) {
                        badges.push(`Ghi đè: ${ov.join(', ')}`);
                      } else {
                        badges.push('Theo hồ sơ gốc');
                      }
                    }
                    if (badges.length === 0) return null;
                    return (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {badges.slice(0, 3).map((b) => (
                          <span
                            key={b}
                            className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold truncate max-w-[190px] ${
                              b.startsWith('Ghi đè:')
                                ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                                : b === 'Theo hồ sơ gốc'
                                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                                  : 'bg-[#F1F5F9] border-[#E2E8F0] text-[#334155]'
                            }`}
                          >
                            {b}
                          </span>
                        ))}
                      </div>
                    );
                  })()}

                  <div className="mt-1.5 pt-1 border-t border-[#E2E8F0] flex items-center justify-between">
                    {canBeTarget ? (
                      <button
                        type="button"
                        onClick={() => handleConnectTarget(node.id)}
                        className="w-full rounded bg-[#059669] text-white text-[10px] font-bold py-0.5 cursor-pointer"
                      >
                        Bấm để nối vào đây
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedEdgeId(null);
                            setSelectedNodeId(selectedNodeId === node.id ? null : node.id);
                          }}
                          className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                            selectedNodeId === node.id
                              ? 'bg-[#0284C7] text-white'
                              : 'bg-[#F8FAFC] text-[#0369A1] border border-[#CBD5E1] hover:border-[#0284C7]'
                          }`}
                          title={
                            isPlatform
                              ? 'Cấu hình File Google Sheets / Drive / Gmail / Group Telegram & Quyền Kênh cho Node này'
                              : 'Cấu hình Custom .md, Tài liệu Cho phép/Cấm xem, 36 Tools & Quyền kênh cho Node này'
                          }
                        >
                          <SlidersHorizontal className="h-2.5 w-2.5" />
                          Cấu hình
                        </button>
                        <button
                          type="button"
                          onClick={() => setConnectingFromId(isSource ? null : node.id)}
                          className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                            isSource
                              ? 'bg-[#0284C7] text-white'
                              : 'bg-[#EFF6FF] text-[#0369A1] border border-[#BAE6FD]'
                          }`}
                        >
                          <ArrowRight className="h-2.5 w-2.5" />
                          {isSource ? 'Đang nối' : '+ Nối'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Empty State */}
          {loaded && nodes.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 pointer-events-none">
              <p className="text-sm font-semibold text-[#334155]">Quy trình đang trống</p>
              <p className="text-xs text-[#64748B] mt-1">
                Bấm thêm Kênh &amp; Nhân sự ở cột trái hoặc chọn một mẫu gợi ý phía trên.
              </p>
            </div>
          )}

          {/* Flexible Condition Builder for Selected Edge */}
          {selectedEdge && (() => {
            const resolveLabel = (nid: string) => {
              const nd = nodes.find((x) => x.id === nid);
              if (!nd) return nid;
              if (nd.kind === 'platform') {
                const c = connections.find((x) => x.id === nd.refId || x.platformId === nd.refId);
                return c ? c.accountLabel : nd.refId;
              }
              const ag = agents.find((x) => x.id === nd.refId);
              return ag ? `${ag.id} (${ag.title})` : nd.refId;
            };
            return (
              <WorkflowConditionEditor
                edge={selectedEdge}
                fromLabel={resolveLabel(selectedEdge.fromNodeId)}
                toLabel={resolveLabel(selectedEdge.toNodeId)}
                onChangeEdge={(updated) => {
                  setEdges((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
                  setIsDirty(true);
                }}
                onDelete={() => {
                  setEdges((prev) => prev.filter((e) => e.id !== selectedEdge.id));
                  setSelectedEdgeId(null);
                  setIsDirty(true);
                }}
                onClose={() => setSelectedEdgeId(null)}
              />
            );
          })()}

          {/* Slide-over Per-Node Inspector (Agent Node OR Platform Node) */}
          {selectedNodeId && (() => {
            const inspectedNode = nodes.find((n) => n.id === selectedNodeId);
            if (!inspectedNode) return null;

            if (inspectedNode.kind === 'platform') {
              const inspectedConn = connections.find(
                (c) => c.id === inspectedNode.refId || c.platformId === inspectedNode.refId
              );
              return (
                <WorkflowPlatformNodeInspector
                  node={inspectedNode}
                  connection={inspectedConn}
                  knowledgeDocs={allKnowledgeDocs}
                  onChangePlatformConfig={(nextPlatformCfg) => {
                    setNodes((prev) =>
                      prev.map((n) =>
                        n.id === inspectedNode.id ? { ...n, platformConfig: nextPlatformCfg } : n
                      )
                    );
                    setIsDirty(true);
                  }}
                  onSaveNow={() => handleSaveTemplate()}
                  saving={saving}
                  onClose={() => setSelectedNodeId(null)}
                />
              );
            }

            const inspectedAgent = agents.find((a) => a.id === inspectedNode.refId);
            const wiredConnIds = edges
              .filter(
                (e) => e.fromNodeId === inspectedNode.id || e.toNodeId === inspectedNode.id
              )
              .map((e) => (e.fromNodeId === inspectedNode.id ? e.toNodeId : e.fromNodeId))
              .map((otherId) => nodes.find((n) => n.id === otherId && n.kind === 'platform'))
              .filter((p): p is WorkflowNode => Boolean(p))
              .map(
                (p) =>
                  connections.find((c) => c.id === p.refId || c.platformId === p.refId)?.id ||
                  p.refId
              );
            return (
              <WorkflowNodeInspector
                node={inspectedNode}
                agent={inspectedAgent}
                connections={connections}
                wiredConnectionIds={wiredConnIds}
                knowledgeDocs={allKnowledgeDocs}
                isDirty={isDirty}
                onChangeConfig={(nextCfg) => {
                  setNodes((prev) =>
                    prev.map((n) => {
                      if (n.id !== inspectedNode.id) return n;
                      const clone = { ...n };
                      if (nextCfg) clone.nodeConfig = nextCfg;
                      else delete clone.nodeConfig;
                      return clone;
                    })
                  );
                  setIsDirty(true);
                }}
                onSaveNow={() => handleSaveTemplate()}
                saving={saving}
                onQuickCreateCustomDoc={async (title, content, agentId) => {
                  const res = await fetch('/api/workspace/state', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      action: 'add-doc',
                      kind: 'agent-custom',
                      title,
                      content,
                      targetAgentIds: [agentId],
                      active: true,
                    }),
                  });
                  const data = await res.json().catch(() => ({}));
                  if (res.ok && data.doc) {
                    setExtraCustomDocs((prev) => [data.doc as KnowledgeDoc, ...prev]);
                    setNotice(`Đã tạo Custom "${title}" và gắn cho ${agentId}!`);
                    return (data.doc as KnowledgeDoc).id;
                  }
                  return null;
                }}
                onClose={() => setSelectedNodeId(null)}
              />
            );
          })()}

          {/* Floating Bottom-Right Zoom & Overview HUD */}
          <div
            data-canvas-ui
            className="absolute bottom-3 right-3 z-20 hidden sm:flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-mono text-[#475569]"
          >
            <span className="px-1.5 text-[#64748B]">
              {templates.length} quy trình · {nodes.length} khối · {edges.length} luồng
            </span>
            <span className="h-3.5 w-px bg-[#E2E8F0]" />
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 100) / 100))}
              className="p-1 hover:text-[#0284C7] cursor-pointer"
              title="Thu nhỏ"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="w-9 text-center font-semibold text-[#0F172A]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.3, Math.round((z + 0.1) * 100) / 100))}
              className="p-1 hover:text-[#0284C7] cursor-pointer"
              title="Phóng to"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleAutoLayout}
              className="p-1 hover:text-[#0284C7] cursor-pointer"
              title="Tự sắp xếp sơ đồ ngay ngắn"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={triggerFit}
              className="p-1 hover:text-[#0284C7] cursor-pointer"
              title="Vừa khung"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Create New Template Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateTemplate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#CBD5E1] bg-white overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#EFF6FF] flex items-center justify-between">
              <h3 className="font-serif text-lg font-semibold text-[#0F172A]">
                Tạo Quy trình phối hợp mới
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-md border border-[#BAE6FD] bg-white text-[#475569] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Tên quy trình *
                </label>
                <input
                  type="text"
                  required
                  value={newTplName}
                  onChange={(e) => setNewTplName(e.target.value)}
                  placeholder="VD: Kịch bản bán hàng ca đêm / Flash Sale cuối tuần"
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Mô tả ngắn (tuỳ chọn)
                </label>
                <input
                  type="text"
                  value={newTplDesc}
                  onChange={(e) => setNewTplDesc(e.target.value)}
                  placeholder="Áp dụng cho khung giờ 22h-7h hoặc chiến dịch mới..."
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  Khởi tạo từ mẫu
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewTplBlueprint('empty')}
                    className={`rounded-lg border p-2.5 text-left text-xs cursor-pointer ${
                      newTplBlueprint === 'empty'
                        ? 'border-[#0284C7] bg-[#EFF6FF] font-semibold text-[#0369A1]'
                        : 'border-[#CBD5E1] bg-white text-[#475569]'
                    }`}
                  >
                    Sơ đồ trống
                  </button>
                  {STARTER_BLUEPRINTS.map((bp) => (
                    <button
                      key={bp.id}
                      type="button"
                      onClick={() => setNewTplBlueprint(bp.id)}
                      className={`rounded-lg border p-2.5 text-left text-xs cursor-pointer ${
                        newTplBlueprint === bp.id
                          ? 'border-[#0284C7] bg-[#EFF6FF] font-semibold text-[#0369A1]'
                          : 'border-[#CBD5E1] bg-white text-[#475569]'
                      }`}
                    >
                      {bp.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#475569] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creatingTpl}
                  className="rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {creatingTpl ? 'Đang tạo...' : 'Tạo & Mở thiết kế'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {showScopeModal && (
        <TemplateScopeModal
          templateName={templateName || 'Quy trình phối hợp 24/7'}
          connections={connections}
          knowledgeDocs={allKnowledgeDocs.filter((d) => d.kind !== 'agent-custom')}
          initialScope={{
            targetConnectionIds,
            docScopeMode,
            allowedDocIds,
            operatingSchedule,
          }}
          saving={saving}
          onClose={() => setShowScopeModal(false)}
          onSave={async (scope) => {
            setTargetConnectionIds(scope.targetConnectionIds);
            setDocScopeMode(scope.docScopeMode);
            setAllowedDocIds(scope.allowedDocIds);
            setOperatingSchedule(scope.operatingSchedule);
            setShowScopeModal(false);
            if (activeTemplateId) {
              await handleSaveTemplate(scope);
            }
          }}
        />
      )}
    </div>
  );
}
