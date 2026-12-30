import {
  findActiveTemplateForConnection,
  getAgentPolicy,
  listAgentRoles,
  listUserConnections,
  type AgentWorkflowTemplate,
  type DynamicAgentRole,
  type PlatformConnection,
  type WorkflowEdge,
  type WorkflowNode,
} from '@/lib/cmsStore';
import {
  detectPlatformFamily,
  getEffectiveSpreadsheetTabs,
  resolveEffectiveDocs,
  type WorkflowEdgeCondition,
  type WorkflowPlatformNodeConfig,
} from '@/lib/governance';
import { updateUser, type SaaSUser } from '@/lib/saasStore';
import {
  buildKnowledgeContext,
  callDeepSIM1,
  generateCustomerReply,
  type DeepSIMessage,
  type DeepSIMessagePart,
} from '@/lib/aiEngine';
import {
  buildOpenAIToolsForKeys,
  getDefaultToolKeysForAgent,
  getToolByKey,
} from '@/lib/agentTools';
import { executeRealToolAction } from '@/lib/toolExecutor';
import { createPendingApproval } from '@/lib/approvals';
import {
  pushLiveRunStep,
  startLiveRun,
  type LiveRunChannelFamily,
} from '@/lib/liveMonitor';
import {
  compactConversationThread,
  loadConversationContext,
  preflightTrimHistoryToBudget,
  recordTurnAndCheckCompact,
  redactSensitiveSecrets,
} from '@/lib/conversationMemory';
import {
  buildAgentSystemPrompt,
  filterToolKeysForTurn,
  getRoleReasoningMode,
} from '@/lib/promptBuilder';
import {
  buildNaturalFallbackReply,
  buildSafeHandoffReply,
  buildTurnSemanticsHint,
  detectIdentityLeak,
  extractPronounPair,
  hasRoleReversal,
  isDegenerateOrMetaReply,
  type PronounPair,
} from '@/lib/conversationQuality';

export interface ExecutedToolLog {
  toolKey: string;
  toolLabel: string;
  args: Record<string, unknown>;
  outcome: string;
  simulated: boolean;
}

export interface AgentExecutionStep {
  stepIndex: number;
  agentId: string;
  agentTitle: string;
  usedDefaultProfile: boolean;
  customProfileTitles: string[];
  permittedDocTitles: string[];
  deniedDocTitles: string[];
  enabledToolsCount: number;
  toolLogs: ExecutedToolLog[];
  handoffToAgentId?: string;
  handoffReason?: string;
  tokensUsed: number;
  durationMs: number;
}

export interface OrchestratorResult {
  replyText: string;
  finalAgentId: string;
  finalAgentTitle: string;
  provider: 'deepsi-m1' | 'gemini' | 'openai' | 'sop-fallback';
  totalTokens: number;
  escalatedToHuman: boolean;
  templateId?: string;
  templateName?: string;
  pendingApprovalIds: string[];
  effectiveApprovalMode?: 'auto' | 'draft-approval';
  threadId?: string;
  skippedByHumanPause?: boolean;
  shouldCompact?: boolean;
  trace: AgentExecutionStep[];
}

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function describeEdgeConditions(edge: WorkflowEdge): string {
  const parts: string[] = [];
  if (Array.isArray(edge.conditions) && edge.conditions.length > 0) {
    for (const c of edge.conditions) {
      if (c.type === 'keyword') parts.push(`Từ khóa: [${c.value}]`);
      else if (c.type === 'intent') parts.push(`Ý định: ${c.value}`);
      else if (c.type === 'event') parts.push(`Sự kiện: ${c.value}`);
      else if (c.type === 'always') parts.push('Luôn chuyển tiếp');
    }
    return `${edge.matchMode === 'all' ? '(Khớp TẤT CẢ) ' : ''}${parts.join(' ; ')}`;
  }
  return edge.trigger || 'Khi cần chuyển tiếp chuyên môn';
}

function checkKeywordFastMatch(edge: WorkflowEdge, incomingText: string): boolean {
  if (!Array.isArray(edge.conditions) || edge.conditions.length === 0) return false;
  const norm = normalizeText(incomingText);
  const keywordConds = edge.conditions.filter((c: WorkflowEdgeCondition) => c.type === 'keyword');
  if (keywordConds.length === 0) return false;
  // Honor matchMode='all' (all keyword conditions must match) vs default 'any'
  const matchesSingle = (c: WorkflowEdgeCondition) =>
    c.value
      .split(',')
      .map((kw) => normalizeText(kw.trim()))
      .filter((kw) => kw.length >= 2)
      .some((kw) => norm.includes(kw));
  return edge.matchMode === 'all'
    ? keywordConds.every(matchesSingle)
    : keywordConds.some(matchesSingle);
}

/**
 * Core Multi-Agent Orchestrator powered by DeepSI-M1.
 * Executes Canvas workflow graph (Agent Nodes + Platform Node Resource Scoping + Conditions + 3-Tier Document RBAC + Custom .md + 36-Tool Registry + Real Approvals).
 */
export async function runAgenticWorkflow(input: {
  user: SaaSUser;
  connection?: PlatformConnection | null;
  incomingText: string;
  isComment?: boolean;
  targetRecipientId?: string;
  targetCommentId?: string;
  customerName?: string;
  agentIdOverride?: string;
  templateOverride?: AgentWorkflowTemplate | null;
  dryRun?: boolean;
  recordLiveMonitor?: boolean;
  persistMemory?: boolean;
  webhookAutoDeliversReply?: boolean;
  autoCompact?: boolean;
  mediaParts?: DeepSIMessagePart[];
  mediaCount?: number;
  mediaTokensEstimate?: number;
  sensitiveMediaWarning?: boolean;
}): Promise<OrchestratorResult> {
  const dryRun = Boolean(input.dryRun);
  const trackLive = !dryRun || Boolean(input.recordLiveMonitor);
  const shouldPersistMemory =
    input.persistMemory ?? (!dryRun && Boolean(input.connection && input.targetRecipientId));
  const safeIncomingText = redactSensitiveSecrets(input.incomingText);
  const [allRoles, allConnections] = await Promise.all([
    listAgentRoles(),
    listUserConnections(input.user.id),
  ]);

  const template =
    input.templateOverride ??
    (input.connection
      ? await findActiveTemplateForConnection(input.user.id, input.connection.id)
      : null);

  const channelLabel = input.connection
    ? `${input.connection.platformName} (${input.connection.accountLabel})`
    : 'Kênh thử nghiệm';

  // Map every Platform Node's platformConfig by connectionId (refId)
  const platformConfigsByConnId = new Map<string, WorkflowPlatformNodeConfig>();
  if (template) {
    for (const node of template.nodes) {
      if (node.kind === 'platform' && node.platformConfig) {
        platformConfigsByConnId.set(node.refId, node.platformConfig);
        // Also map by actual connection id if refId was platformId
        const matched = allConnections.find(
          (c) => c.id === node.refId || c.platformId === node.refId
        );
        if (matched) platformConfigsByConnId.set(matched.id, node.platformConfig);
      }
    }
  }

  const sourcePlatformConfig = input.connection
    ? platformConfigsByConnId.get(input.connection.id)
    : undefined;

  // Determine effective approvalMode (will be refined per active agent node & policy inside loop)
  let effectiveApprovalMode: 'auto' | 'draft-approval' =
    sourcePlatformConfig?.approvalMode && sourcePlatformConfig.approvalMode !== 'inherit'
      ? sourcePlatformConfig.approvalMode
      : input.connection?.approvalMode === 'draft-approval'
        ? 'draft-approval'
        : 'auto';

  const rawFamily = input.connection
    ? detectPlatformFamily(input.connection.platformName || input.connection.platformId)
    : 'simulator';
  const channelFamily: LiveRunChannelFamily =
    rawFamily === 'facebook' ||
    rawFamily === 'instagram' ||
    rawFamily === 'zalo' ||
    rawFamily === 'telegram'
      ? rawFamily
      : dryRun
        ? 'simulator'
        : 'scheduled';
  const customerId =
    input.targetRecipientId ||
    input.targetCommentId ||
    (dryRun ? `sim-${Date.now().toString(36)}` : `cust-${Date.now().toString(36)}`);
  const customerName =
    input.customerName ||
    (input.targetRecipientId
      ? `Khách #${input.targetRecipientId.slice(-4)}`
      : dryRun
        ? 'Khách thử nghiệm'
        : 'Tác vụ tự động');

  // Load 4-tier encrypted Token-Budget conversation memory (256K ceiling, default 32K)
  const memCtx =
    input.connection && input.targetRecipientId && !input.isComment
      ? await loadConversationContext({
          userId: input.user.id,
          connectionId: input.connection.id,
          channelFamily: rawFamily,
          customerId: input.targetRecipientId,
          customerName,
          memoryBudgetOverride: template?.memoryBudgetTokens,
        })
      : null;

  // Respect escalation / manual human takeover pause (AI stays silent so manager handles the customer!)
  if (memCtx?.isPausedByHuman && !dryRun) {
    return {
      replyText: '',
      finalAgentId: memCtx.activeAgentId || 'AG-01',
      finalAgentTitle: 'Đã tạm dừng nhường quản lý',
      provider: 'deepsi-m1',
      totalTokens: 0,
      escalatedToHuman: true,
      templateId: template?.id,
      templateName: template?.name,
      pendingApprovalIds: [],
      effectiveApprovalMode,
      threadId: memCtx.threadId,
      skippedByHumanPause: true,
      trace: [],
    };
  }

  // Determine starting Agent Node (keep activeAgentId from memory if still present in this workflow!)
  let currentNode: WorkflowNode | undefined;
  if (input.agentIdOverride) {
    currentNode = template?.nodes.find(
      (n) => n.kind === 'agent' && n.refId === input.agentIdOverride
    );
  } else if (memCtx?.activeAgentId && template && !input.isComment) {
    currentNode = template.nodes.find(
      (n) => n.kind === 'agent' && n.refId === memCtx.activeAgentId
    );
  }
  if (!currentNode && template && template.nodes.length > 0) {
    const platNode = input.connection
      ? template.nodes.find(
          (n) =>
            n.kind === 'platform' &&
            (n.refId === input.connection!.id || n.refId === input.connection!.platformId)
        )
      : template.nodes.find((n) => n.kind === 'platform');

    if (platNode) {
      const firstEdge = template.edges
        .filter((e) => e.fromNodeId === platNode.id)
        .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))[0];
      if (firstEdge) {
        currentNode = template.nodes.find(
          (n) => n.id === firstEdge.toNodeId && n.kind === 'agent'
        );
      }
    }
    if (!currentNode) {
      currentNode = template.nodes.find((n) => n.kind === 'agent');
    }
  }

  const fallbackAgentId =
    input.agentIdOverride ||
    (memCtx?.activeAgentId && !input.isComment ? memCtx.activeAgentId : undefined) ||
    input.connection?.assignedAgentIds[0] ||
    input.user.activeAgentIds[0] ||
    allRoles[0]?.id ||
    'AG-01';

  const resolveRole = (agentId: string): DynamicAgentRole =>
    allRoles.find((r) => r.id === agentId) ||
    allRoles[0] || {
      id: agentId,
      slug: 'nhan-vien-truc-chat-24-7',
      title: 'Nhân viên trực chat 24/7',
      department: 'sales-cskh',
      summary: 'Nhân sự CSKH & Sales 24/7',
      tasks: [],
      inputsNeeded: [],
      businessModels: ['ho-kinh-doanh'],
      tier: 'free-core',
      status: 'available',
      featuredOnHome: true,
    };

  const trace: AgentExecutionStep[] = [];
  const pendingApprovalIds: string[] = [];
  const visitedNodeIds = new Set<string>();
  let totalTokens = 0;
  let escalatedToHuman = false;
  let handoffContextSummary = '';
  let finalReply = '';
  let finalAgentId = currentNode?.refId || fallbackAgentId;
  let finalAgentTitle = resolveRole(finalAgentId).title;
  let usedProvider: OrchestratorResult['provider'] = 'deepsi-m1';
  let activePronouns: PronounPair = {
    customerTitle: 'anh/chị',
    selfTitle: 'em',
    isCustomLocked: false,
  };
  let activeSemantics: ReturnType<typeof buildTurnSemanticsHint> | null = null;
  const effectiveBrandName =
    input.connection?.accountLabel &&
    !/^(CON-|PAGE-|TG-|ZL-)/i.test(input.connection.accountLabel.trim())
      ? input.connection.accountLabel.trim()
      : input.user.businessName;
  const workflowStartMs = Date.now();

  const MAX_HOPS = 3;

  const connectedFamilies = new Set<string>(['core']);
  for (const c of allConnections) {
    if (c.status === 'connected') {
      connectedFamilies.add(detectPlatformFamily(c.platformName || c.platformId));
    }
  }

  const liveRunId = trackLive
    ? await startLiveRun({
        userId: input.user.id,
        channelFamily,
        channelLabel,
        customerId,
        customerName: memCtx?.slots.customerName || customerName,
        incomingText: safeIncomingText,
        agentId: finalAgentId,
        agentTitle: finalAgentTitle,
        templateId: template?.id,
        templateName: template?.name,
        isSimulation: dryRun,
      })
    : null;

  for (let hop = 0; hop < MAX_HOPS; hop++) {
    const stepStart = Date.now();
    const agentId = currentNode?.refId || fallbackAgentId;
    const role = resolveRole(agentId);
    finalAgentId = role.id;
    finalAgentTitle = role.title;
    if (currentNode) visitedNodeIds.add(currentNode.id);

    const policy = await getAgentPolicy(input.user.id, role);
    const nodeCfg = currentNode?.nodeConfig;

    // Effective autonomy mode: Node override > Global Agent Policy > Platform Node > Connection setting
    const effectiveAutonomyMode =
      nodeCfg?.autonomyMode && nodeCfg.autonomyMode !== 'inherit'
        ? nodeCfg.autonomyMode
        : policy.autonomyMode;
    if (effectiveAutonomyMode === 'draft-only') {
      effectiveApprovalMode = 'draft-approval';
    }

    // Platform Node channel SOP restriction takes precedence over Step 1 connection dataPolicy
    const effectiveChannelDocMode =
      sourcePlatformConfig?.channelDocAccessMode === 'selected'
        ? 'selected'
        : input.connection?.dataPolicy?.docAccessMode;
    const effectiveChannelAllowedDocs =
      sourcePlatformConfig?.channelDocAccessMode === 'selected'
        ? sourcePlatformConfig.channelAllowedDocIds
        : input.connection?.dataPolicy?.allowedDocIds;

    // 1. 3-Tier Document RBAC (Deny Always Wins!)
    const { permittedDocs, deniedDocs, customProfileDocs } = resolveEffectiveDocs({
      allDocs: input.user.knowledgeDocs,
      connectionId: input.connection?.id,
      templateDocScopeMode: template?.docScopeMode,
      templateAllowedDocIds: template?.allowedDocIds,
      channelDocAccessMode: effectiveChannelDocMode,
      channelAllowedDocIds: effectiveChannelAllowedDocs,
      agentPolicy: policy,
      nodeConfig: nodeCfg,
    });

    const useDefaultProfile =
      nodeCfg?.profileMode === 'custom' && typeof nodeCfg.useDefaultProfile === 'boolean'
        ? nodeCfg.useDefaultProfile
        : typeof nodeCfg?.useDefaultProfile === 'boolean'
          ? nodeCfg.useDefaultProfile
          : policy.useDefaultProfile ?? true;

    // 2. Effective Enabled Tools & Execution Modes (Explicit toolsMode='custom' overrides even if empty!)
    const hasCustomToolsOverride =
      nodeCfg?.toolsMode === 'custom' ||
      (Array.isArray(nodeCfg?.enabledToolKeys) && nodeCfg!.enabledToolKeys!.length > 0);
    const enabledToolKeys = hasCustomToolsOverride
      ? nodeCfg?.enabledToolKeys || []
      : policy.enabledToolKeys && policy.enabledToolKeys.length > 0
        ? policy.enabledToolKeys
        : getDefaultToolKeysForAgent(role.id);

    const effectiveToolModes =
      nodeCfg?.toolsMode === 'custom' && nodeCfg.toolExecutionModes
        ? nodeCfg.toolExecutionModes
        : {
            ...(policy.toolExecutionModes || {}),
            ...(nodeCfg?.toolExecutionModes || {}),
          };

    // Build effective allowed/denied connection sets syncing: Node override > Canvas wired platforms > Global policy.channelAccess
    const wiredConnIdsForNode = new Set<string>();
    if (template && currentNode) {
      for (const edge of template.edges) {
        if (edge.fromNodeId !== currentNode.id && edge.toNodeId !== currentNode.id) continue;
        const otherId = edge.fromNodeId === currentNode.id ? edge.toNodeId : edge.fromNodeId;
        const pNode = template.nodes.find((n) => n.id === otherId && n.kind === 'platform');
        if (!pNode) continue;
        const matched = allConnections.find(
          (c) => c.id === pNode.refId || c.platformId === pNode.refId
        );
        if (matched) wiredConnIdsForNode.add(matched.id);
      }
    }

    const hasCustomChannelsOverride =
      nodeCfg?.channelsMode === 'custom' ||
      (Array.isArray(nodeCfg?.allowedConnectionIds) && nodeCfg!.allowedConnectionIds!.length > 0) ||
      (Array.isArray(nodeCfg?.deniedConnectionIds) && nodeCfg!.deniedConnectionIds!.length > 0);

    const effectiveAllowedConnSet: Set<string> | null =
      hasCustomChannelsOverride &&
      Array.isArray(nodeCfg?.allowedConnectionIds) &&
      nodeCfg!.allowedConnectionIds!.length > 0
        ? new Set(nodeCfg!.allowedConnectionIds!)
        : null;

    const effectiveDeniedConnSet = new Set<string>();
    if (hasCustomChannelsOverride) {
      for (const cid of nodeCfg?.deniedConnectionIds || []) effectiveDeniedConnSet.add(cid);
    } else {
      for (const [cid, level] of Object.entries(policy.channelAccess || {})) {
        // Explicit Canvas wire grants access inside this Template unless Node explicitly denies it
        if (level === 'none' && !wiredConnIdsForNode.has(cid)) {
          effectiveDeniedConnSet.add(cid);
        }
      }
    }

    // 3. Outgoing Handoff Edges from this Agent Node
    const outgoingEdges =
      template && currentNode
        ? template.edges
            .filter((e) => e.fromNodeId === currentNode!.id)
            .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))
            .map((e) => ({
              edge: e,
              targetNode: template.nodes.find((n) => n.id === e.toNodeId && n.kind === 'agent'),
            }))
            .filter(
              (item): item is { edge: WorkflowEdge; targetNode: WorkflowNode } =>
                Boolean(item.targetNode) && !visitedNodeIds.has(item.targetNode!.id)
            )
        : [];

    // Fast-path deterministic keyword match if client configured explicit keyword trigger on an edge
    const fastMatchedEdge = outgoingEdges.find((item) =>
      checkKeywordFastMatch(item.edge, input.incomingText)
    );
    if (fastMatchedEdge && hop < MAX_HOPS - 1) {
      const targetRole = resolveRole(fastMatchedEdge.targetNode.refId);
      trace.push({
        stepIndex: hop + 1,
        agentId: role.id,
        agentTitle: role.title,
        usedDefaultProfile: useDefaultProfile,
        customProfileTitles: customProfileDocs.map((d) => d.title),
        permittedDocTitles: permittedDocs.map((d) => d.title),
        deniedDocTitles: deniedDocs.map((d) => d.title),
        enabledToolsCount: enabledToolKeys.length,
        toolLogs: [
          {
            toolKey: 'handoff_to_agent',
            toolLabel: 'Chuyển ca nhanh theo Từ khóa khớp điều kiện',
            args: {
              targetAgentId: targetRole.id,
              condition: describeEdgeConditions(fastMatchedEdge.edge),
            },
            outcome: `Khớp từ khóa điều kiện → chuyển ngay sang ${targetRole.id} (${targetRole.title})`,
            simulated: dryRun,
          },
        ],
        handoffToAgentId: targetRole.id,
        handoffReason: describeEdgeConditions(fastMatchedEdge.edge),
        tokensUsed: 0,
        durationMs: Date.now() - stepStart,
      });
      handoffContextSummary = `Chuyển từ ${role.title} do khớp từ khóa điều kiện: ${describeEdgeConditions(fastMatchedEdge.edge)}`;
      await pushLiveRunStep(liveRunId, {
        stage: 'handoff',
        agentId: targetRole.id,
        agentTitle: targetRole.title,
        previousAgentId: role.id,
        targetAgentId: targetRole.id,
        description: `${role.id} chuyển nhanh khách cho ${targetRole.id} (${describeEdgeConditions(fastMatchedEdge.edge)})`,
      });
      currentNode = fastMatchedEdge.targetNode;
      continue;
    }

    // 4. Build System Prompt strictly grounded in Permitted Docs & Custom .md
    const permittedDocIds = permittedDocs.map((d) => d.id);
    const deniedDocIds = deniedDocs.map((d) => d.id);
    const sopContext = buildKnowledgeContext(
      input.user.knowledgeDocs,
      permittedDocIds,
      deniedDocIds
    );
    const handoffLines = outgoingEdges.map((item, idx) => {
      const targetRole = resolveRole(item.targetNode.refId);
      return `${idx + 1}. Chuyển tới "${targetRole.id}" (${targetRole.title}) KHI: ${describeEdgeConditions(item.edge)}`;
    });

    // 3B. Connected Platform Resources & Client Edge Conditions attached to this Agent Node!
    const connectedPlatformLines: string[] = [];
    if (template && currentNode) {
      const attachedEdges = template.edges.filter(
        (e) => e.toNodeId === currentNode!.id || e.fromNodeId === currentNode!.id
      );
      for (const edge of attachedEdges) {
        const otherId = edge.fromNodeId === currentNode.id ? edge.toNodeId : edge.fromNodeId;
        const pNode = template.nodes.find((n) => n.id === otherId && n.kind === 'platform');
        if (!pNode) continue;
        const pConn = allConnections.find(
          (c) => c.id === pNode.refId || c.platformId === pNode.refId
        );
        if (!pConn) continue;
        const pCfg = pNode.platformConfig;
        const details: string[] = [];
        if (pCfg?.allowedSpreadsheets && pCfg.allowedSpreadsheets.length > 0) {
          details.push(
            `Google Sheets được phép: ${pCfg.allowedSpreadsheets
              .map((s) => {
                const tabs = getEffectiveSpreadsheetTabs(s);
                const tabStr =
                  tabs.length > 0 ? ` (Tabs: ${tabs.join(', ')})` : ' (Tất cả tab)';
                return `"${s.spreadsheetName}"${tabStr} [${s.access === 'read-write' ? 'Đọc+Ghi' : 'Chỉ đọc'}]`;
              })
              .join(', ')}`
          );
        } else if (detectPlatformFamily(pConn.platformName || pConn.platformId) === 'google-sheets') {
          details.push('Toàn bộ Google Sheets & Google Drive của tài khoản này');
        }
        if (pCfg?.allowedDriveFiles && pCfg.allowedDriveFiles.length > 0) {
          details.push(
            `Google Drive được phép: ${pCfg.allowedDriveFiles.map((f) => `"${f.name}"`).join(', ')}`
          );
        }
        if (pCfg?.gmailSendMode) {
          details.push(`Gmail chế độ: ${pCfg.gmailSendMode}`);
        }
        connectedPlatformLines.push(
          `- Nền tảng "${pConn.platformName} (${pConn.accountLabel})" · Điều kiện chủ doanh nghiệp thiết lập: [${describeEdgeConditions(edge)}]${details.length > 0 ? ` · Phạm vi dữ liệu: ${details.join(' ; ')}` : ''}`
        );
      }
    }

    const customPersonaMerged = [
      template ? `Đang chạy theo Quy trình: "${template.name}".` : '',
      policy.customPersonaNote,
      nodeCfg?.extraInstruction || '',
    ]
      .filter(Boolean)
      .join('\n');
    activePronouns = extractPronounPair(customProfileDocs, customPersonaMerged);
    activeSemantics = buildTurnSemanticsHint({
      incomingText: safeIncomingText,
      hasPriorTurns: Boolean(memCtx?.hasPriorTurns),
      lastActivityAtIso: memCtx?.lastAgentReplyAt || memCtx?.lastCustomerMessageAt,
      pronouns: activePronouns,
    });

    const systemPrompt = buildAgentSystemPrompt({
      role,
      businessName: effectiveBrandName,
      channelLabel,
      isComment: input.isComment,
      useDefaultProfile,
      customProfileDocs,
      allowedActions: policy.allowedActions.filter((a) => a.enabled).map((a) => a.label),
      forbiddenRules: policy.forbiddenRules.filter((r) => r.enabled).map((r) => r.label),
      customPersonaNote: customPersonaMerged,
      hasPriorTurns: Boolean(memCtx?.hasPriorTurns),
      slots: memCtx?.slots || { customerName },
      rollingSummary: memCtx?.rollingSummary || '',
      handoffContextSummary,
      connectedPlatformLines,
      handoffLines,
      sopContext,
      permittedDocCount: permittedDocs.length,
      pronouns: activePronouns,
      timeGapLabel: activeSemantics.timeGapLabel,
      semanticsHints: activeSemantics.hints,
    });

    // Smart Context Tool Filtering (prevents double-replies & slashes token usage by ~55-65%)
    const effectiveToolKeys = filterToolKeysForTurn({
      enabledToolKeys,
      channelFamily: rawFamily,
      isComment: input.isComment,
      webhookAutoDeliversReply: input.webhookAutoDeliversReply ?? !dryRun,
      hasOutgoingHandoffEdges: outgoingEdges.length > 0,
      connectedFamilies,
    });
    const openaiTools = buildOpenAIToolsForKeys(effectiveToolKeys);

    // Token-Budget multi-turn history injection with pre-flight 200K ceiling guard
    const trimmedHistory = preflightTrimHistoryToBudget({
      systemPrompt,
      incomingText: safeIncomingText,
      history: (memCtx?.recentMessages || []).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      reservedTokens: 28_000 + Math.max(0, input.mediaTokensEstimate ?? 0),
    });
    const historyMsgs: DeepSIMessage[] = trimmedHistory.map((m) => ({
      role: m.role,
      content: m.content,
    }));
    const userMessageContent: string | DeepSIMessagePart[] =
      input.mediaParts && input.mediaParts.length > 0
        ? [{ type: 'text', text: safeIncomingText }, ...input.mediaParts]
        : safeIncomingText;
    const messages: DeepSIMessage[] = [
      { role: 'system', content: systemPrompt },
      ...historyMsgs,
      { role: 'user', content: userMessageContent },
    ];

    await pushLiveRunStep(liveRunId, {
      stage: 'thinking',
      agentId: role.id,
      agentTitle: role.title,
      description: `${role.id} đang đọc ${permittedDocs.length} SOP${input.mediaCount ? ` + ${input.mediaCount} ảnh/file` : ''} & phân tích yêu cầu khách...`,
    });

    const reasoningMode = getRoleReasoningMode(role.id);
    // Route AG-03 (complaints) & AG-06 (bill check) to deep_reasoning (deepsi-s1),
    // and AG-01/02/04/05/07 to live_chat (qwen4-35b-a3b: 3.2-4.3s, natural VN!)
    const roleTaskTier =
      role.id === 'AG-03' || role.id === 'AG-06'
        ? 'deep_reasoning'
        : role.id === 'AG-10'
          ? 'background'
          : 'live_chat';
    const hasActiveMedia = Boolean(input.mediaParts && input.mediaParts.length > 0);
    let m1 = await callDeepSIM1({
      messages,
      tools: openaiTools,
      reasoningMode,
      taskTier: roleTaskTier,
      maxTokens: reasoningMode === 'thinking' ? 4096 : 2048,
      timeoutMs: hasActiveMedia ? 14_000 : 22_000,
    });

    // Fast-fail graceful recovery if upstream vision times out (instead of hanging to Vercel 60s kill!)
    if (!m1.ok && hasActiveMedia) {
      const textOnlyMessages: DeepSIMessage[] = [
        { role: 'system', content: systemPrompt },
        ...historyMsgs,
        {
          role: 'user',
          content:
            `${safeIncomingText}\n\n` +
            `[Hệ thống: Hiện chưa đọc trực tiếp được nội dung hình ảnh/tệp đính kèm từ máy chủ thị giác trong lượt này. Hãy xin lỗi khách nhẹ nhàng đúng xưng hô, xác nhận đã nhận tệp, và mời khách mô tả ngắn nội dung/nhu cầu bằng chữ hoặc chờ nhân viên kiểm tra trực tiếp.]`,
        },
      ];
      m1 = await callDeepSIM1({
        messages: textOnlyMessages,
        tools: openaiTools,
        reasoningMode: 'instruct',
        taskTier: 'live_chat',
        maxTokens: 2048,
        timeoutMs: 18_000,
      });
    }

    const stepToolLogs: ExecutedToolLog[] = [];
    let stepTokens = m1.totalTokens;
    let handoffTargetNode: WorkflowNode | undefined;
    let handoffReason = '';

    if (m1.ok) {
      usedProvider = 'deepsi-m1';

      if (m1.toolCalls.length > 0) {
        const assistantMsg: DeepSIMessage = {
          role: 'assistant',
          content: m1.content || null,
          tool_calls: m1.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function',
            function: { name: tc.name, arguments: JSON.stringify(tc.args) },
          })),
        };
        const followUpMsgs: DeepSIMessage[] = [...messages, assistantMsg];

        for (const tc of m1.toolCalls) {
          const spec = getToolByKey(tc.name);
          if (tc.name === 'handoff_to_agent') {
            const targetId = String(tc.args.targetAgentId || '');
            const matchedOut = outgoingEdges.find(
              (o) =>
                o.targetNode.refId === targetId ||
                resolveRole(o.targetNode.refId).id.toLowerCase() === targetId.toLowerCase()
            );
            if (matchedOut) {
              handoffTargetNode = matchedOut.targetNode;
              handoffReason = String(tc.args.reason || describeEdgeConditions(matchedOut.edge));
              handoffContextSummary = String(tc.args.summary || handoffReason);
              stepToolLogs.push({
                toolKey: tc.name,
                toolLabel: spec?.label || tc.name,
                args: tc.args,
                outcome: `Bàn giao thành công sang ${matchedOut.targetNode.refId}`,
                simulated: dryRun,
              });
              break;
            }
          }

          if (tc.name === 'escalate_to_human') {
            escalatedToHuman = true;
          }

          const needsApproval =
            effectiveToolModes[tc.name] === 'telegram-approval' ||
            tc.name === 'tg_send_approval_card' ||
            (effectiveAutonomyMode === 'confirm-risky' && spec?.riskLevel === 'high');

          await pushLiveRunStep(liveRunId, {
            stage: needsApproval ? 'waiting_approval' : 'tool_calling',
            agentId: role.id,
            agentTitle: role.title,
            activeToolKey: tc.name,
            description: needsApproval
              ? `${role.id} đang tạo thẻ xin duyệt cho "${spec?.label || tc.name}"...`
              : `${role.id} đang chạy công cụ: ${spec?.label || tc.name}`,
          });

          let outcome: string;
          if (needsApproval) {
            if (dryRun) {
              outcome = `[Mô phỏng Duyệt] Thao tác "${spec?.label || tc.name}" sẽ được đẩy sang Hàng đợi Duyệt & gửi Thẻ Inline Buttons sang Telegram trước khi thực thi.`;
            } else {
              const created = await createPendingApproval({
                userId: input.user.id,
                kind: 'tool_action',
                title:
                  tc.name === 'tg_send_approval_card'
                    ? String(tc.args.title || 'Yêu cầu duyệt từ AI')
                    : spec?.label || tc.name,
                summary:
                  tc.name === 'tg_send_approval_card'
                    ? String(tc.args.details || JSON.stringify(tc.args))
                    : JSON.stringify(tc.args),
                agentId: role.id,
                agentTitle: role.title,
                connectionId: input.connection?.id,
                connectionLabel: channelLabel,
                platformFamily: input.connection
                  ? detectPlatformFamily(
                      input.connection.platformName || input.connection.platformId
                    )
                  : undefined,
                toolKey: tc.name === 'tg_send_approval_card' ? undefined : tc.name,
                toolArgs: tc.args,
                targetRecipientId: input.targetRecipientId,
                targetCommentId: input.targetCommentId,
                templateId: template?.id,
              });
              pendingApprovalIds.push(created.id);
              outcome = `Đã đẩy yêu cầu duyệt (${created.id}) sang Hàng đợi Duyệt & gửi thẻ duyệt sang Telegram. Chờ quản lý bấm Duyệt để thực thi thật.`;
            }
          } else {
            outcome = await executeRealToolAction({
              toolKey: tc.name,
              args: tc.args,
              user: input.user,
              agentId: role.id,
              allConnections,
              platformConfigsByConnId,
              sourceConnection: input.connection,
              sourceChannelFamily: rawFamily,
              targetRecipientId: input.targetRecipientId,
              customerName: memCtx?.slots.customerName || customerName,
              targetCommentId: input.targetCommentId,
              allowedConnIds: effectiveAllowedConnSet,
              deniedConnIds: effectiveDeniedConnSet,
              permittedDocsText: sopContext,
              sourceChannelLabel: channelLabel,
              dryRun,
            });
          }

          stepToolLogs.push({
            toolKey: tc.name,
            toolLabel: spec?.label || tc.name,
            args: tc.args,
            outcome,
            simulated: dryRun,
          });
          followUpMsgs.push({
            role: 'tool',
            tool_call_id: tc.id,
            name: tc.name,
            content: outcome,
          });
        }

        if (handoffTargetNode && hop < MAX_HOPS - 1) {
          totalTokens += stepTokens;
          trace.push({
            stepIndex: hop + 1,
            agentId: role.id,
            agentTitle: role.title,
            usedDefaultProfile: useDefaultProfile,
            customProfileTitles: customProfileDocs.map((d) => d.title),
            permittedDocTitles: permittedDocs.map((d) => d.title),
            deniedDocTitles: deniedDocs.map((d) => d.title),
            enabledToolsCount: effectiveToolKeys.length,
            toolLogs: stepToolLogs,
            handoffToAgentId: handoffTargetNode.refId,
            handoffReason,
            tokensUsed: stepTokens,
            durationMs: Date.now() - stepStart,
          });
          await pushLiveRunStep(liveRunId, {
            stage: 'handoff',
            agentId: handoffTargetNode.refId,
            agentTitle: resolveRole(handoffTargetNode.refId).title,
            previousAgentId: role.id,
            targetAgentId: handoffTargetNode.refId,
            description: `${role.id} bàn giao ca sang ${handoffTargetNode.refId}: ${handoffReason.slice(0, 80)}`,
            totalTokens,
          });
          currentNode = handoffTargetNode;
          continue;
        }

        // Multi-round tool loop with strict wall-clock guard (keeps well inside Vercel 60s limit!)
        const workflowDeadlineMs = workflowStartMs + 42_000;
        let curMsgs: DeepSIMessage[] = followUpMsgs;
        let roundM1 = await callDeepSIM1({
          messages: curMsgs,
          tools: Date.now() < workflowDeadlineMs - 16_000 ? openaiTools : undefined,
          reasoningMode: 'instruct',
          taskTier: 'live_chat',
          maxTokens: 2048,
          timeoutMs: Math.max(10_000, Math.min(20_000, workflowDeadlineMs - Date.now())),
        });
        stepTokens += roundM1.totalTokens;

        let extraRound = 0;
        while (
          roundM1.ok &&
          roundM1.toolCalls.length > 0 &&
          extraRound < 1 &&
          Date.now() < workflowDeadlineMs - 12_000
        ) {
          extraRound += 1;
          const nextAssistant: DeepSIMessage = {
            role: 'assistant',
            content: roundM1.content || null,
            tool_calls: roundM1.toolCalls.map((tc) => ({
              id: tc.id,
              type: 'function',
              function: { name: tc.name, arguments: JSON.stringify(tc.args) },
            })),
          };
          curMsgs = [...curMsgs, nextAssistant];
          for (const tc of roundM1.toolCalls) {
            if (tc.name === 'handoff_to_agent') continue;
            const spec = getToolByKey(tc.name);
            if (tc.name === 'escalate_to_human') escalatedToHuman = true;
            const needsAppr =
              effectiveToolModes[tc.name] === 'telegram-approval' ||
              tc.name === 'tg_send_approval_card' ||
              (effectiveAutonomyMode === 'confirm-risky' && spec?.riskLevel === 'high');
            let extraOutcome: string;
            if (needsAppr && !dryRun) {
              const created = await createPendingApproval({
                userId: input.user.id,
                kind: 'tool_action',
                title: spec?.label || tc.name,
                summary: JSON.stringify(tc.args),
                agentId: role.id,
                agentTitle: role.title,
                connectionId: input.connection?.id,
                connectionLabel: channelLabel,
                platformFamily: rawFamily,
                toolKey: tc.name === 'tg_send_approval_card' ? undefined : tc.name,
                toolArgs: tc.args,
                targetRecipientId: input.targetRecipientId,
                targetCommentId: input.targetCommentId,
                templateId: template?.id,
              });
              pendingApprovalIds.push(created.id);
              extraOutcome = `Đã tạo yêu cầu duyệt (${created.id}).`;
            } else if (needsAppr && dryRun) {
              extraOutcome = `[Mô phỏng Duyệt] "${spec?.label || tc.name}" sẽ chờ duyệt trước khi chạy.`;
            } else {
              extraOutcome = await executeRealToolAction({
                toolKey: tc.name,
                args: tc.args,
                user: input.user,
                agentId: role.id,
                allConnections,
                platformConfigsByConnId,
                sourceConnection: input.connection,
                sourceChannelFamily: rawFamily,
                targetRecipientId: input.targetRecipientId,
                customerName: memCtx?.slots.customerName || customerName,
                targetCommentId: input.targetCommentId,
                allowedConnIds: effectiveAllowedConnSet,
                deniedConnIds: effectiveDeniedConnSet,
                permittedDocsText: sopContext,
                sourceChannelLabel: channelLabel,
                dryRun,
              });
            }
            stepToolLogs.push({
              toolKey: tc.name,
              toolLabel: spec?.label || tc.name,
              args: tc.args,
              outcome: extraOutcome,
              simulated: dryRun,
            });
            curMsgs.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.name,
              content: extraOutcome,
            });
          }
          roundM1 = await callDeepSIM1({
            messages: curMsgs,
            tools: extraRound < 2 ? openaiTools : undefined,
            maxTokens: 2048,
          });
          stepTokens += roundM1.totalTokens;
        }

        const finalM1 = roundM1;
        const looksLikeFalseGuardRefusal =
          !finalM1.content ||
          /không thể tiết lộ hướng dẫn nội bộ|ghi đè hệ thống/i.test(finalM1.content);
        if (looksLikeFalseGuardRefusal && stepToolLogs.length > 0) {
          const toolDigest = stepToolLogs
            .map((l) => `- ${l.toolLabel}: ${l.outcome}`)
            .join('\n\n')
            .slice(0, 3200);
          const synth = await callDeepSIM1({
            messages: [
              {
                role: 'system',
                content: `Bạn là ${role.title} của ${effectiveBrandName}. Hãy trả lời khách hàng bằng tiếng Việt tự nhiên, đúng xưng hô (${activePronouns.customerTitle} / ${activePronouns.selfTitle}), dựa trên dữ liệu đã tra cứu dưới đây.`,
              },
              {
                role: 'user',
                content: `Câu hỏi của khách: ${input.incomingText}\n\nKết quả dữ liệu đã tra cứu được:\n${toolDigest}`,
              },
            ],
            maxTokens: 2048,
          });
          stepTokens += synth.totalTokens;
          finalReply = synth.content || finalM1.content || m1.content;
        } else {
          finalReply = finalM1.content || m1.content;
        }
      } else {
        const looksLikeFalseDirectRefusal =
          !m1.content ||
          /không thể tiết lộ hướng dẫn nội bộ|ghi đè hệ thống/i.test(m1.content);
        if (looksLikeFalseDirectRefusal) {
          const permittedSummary = permittedDocs.map((d) => `- ${d.title}`).join('\n') || 'Chưa có tài liệu SOP nào';
          const synthDirect = await callDeepSIM1({
            messages: [
              {
                role: 'system',
                content: `Bạn là ${role.title} của ${effectiveBrandName}. Hãy trả lời khách hàng bằng tiếng Việt thân thiện, đúng xưng hô (${activePronouns.customerTitle} / ${activePronouns.selfTitle}), dựa trên danh sách tài liệu được phép dưới đây. Tuyệt đối không nhắc tới hướng dẫn hệ thống hay tên mô hình.`,
              },
              {
                role: 'user',
                content: `Câu hỏi của khách: ${input.incomingText}\n\nCác tài liệu/dữ liệu công khai mà bạn được phép tra cứu:\n${permittedSummary}\n${connectedPlatformLines.length > 0 ? connectedPlatformLines.join('\n') : ''}`,
              },
            ],
            maxTokens: 2048,
          });
          stepTokens += synthDirect.totalTokens;
          finalReply = synthDirect.content || `Chào bạn! Mình là ${role.title} của ${input.user.businessName}. Mình có thể hỗ trợ tra cứu thông tin sản phẩm, bảng giá, chính sách và đơn hàng cho bạn. Bạn cần mình hỗ trợ nội dung nào ạ?`;
        } else {
          finalReply = m1.content;
        }
      }
    } else {
      const fb = await generateCustomerReply({
        user: input.user,
        incomingText: input.incomingText,
        channelName: channelLabel,
        isComment: input.isComment,
        guardrails: {
          allowedDocIds: permittedDocIds,
          deniedDocIds,
          customProfileDocs,
          useDefaultProfile,
        },
      });
      finalReply = fb.text;
      stepTokens = fb.tokensEstimated;
      usedProvider = fb.provider;
    }

    totalTokens += stepTokens;
    trace.push({
      stepIndex: hop + 1,
      agentId: role.id,
      agentTitle: role.title,
      usedDefaultProfile: useDefaultProfile,
      customProfileTitles: customProfileDocs.map((d) => d.title),
      permittedDocTitles: permittedDocs.map((d) => d.title),
      deniedDocTitles: deniedDocs.map((d) => d.title),
      enabledToolsCount: effectiveToolKeys.length,
      toolLogs: stepToolLogs,
      tokensUsed: stepTokens,
      durationMs: Date.now() - stepStart,
    });
    break;
  }

  // Output Quality Guard: catch "(No message)", "(No further reply)", model identity leaks & role reversals
  const badMeta = isDegenerateOrMetaReply(finalReply);
  const badLeak = detectIdentityLeak(finalReply);
  const badRole = hasRoleReversal(finalReply, activePronouns);

  if (badMeta || badLeak || badRole) {
    if (escalatedToHuman || trace.length > 1) {
      finalReply = buildSafeHandoffReply({
        brandName: effectiveBrandName,
        pronouns: activePronouns,
        escalatedToHuman,
        targetAgentTitle: trace.length > 1 ? finalAgentTitle : undefined,
      });
    } else {
      const repair = await callDeepSIM1({
        messages: [
          {
            role: 'system',
            content:
              `Bạn là nhân sự hỗ trợ khách hàng của "${effectiveBrandName}" (KHÔNG phải khách hàng). ` +
              `BẮT BUỘC gọi khách là "${activePronouns.customerTitle}", tự xưng là "${activePronouns.selfTitle}". ` +
              `Trả lời tự nhiên bằng tiếng Việt 1–3 câu. Tuyệt đối KHÔNG nhắc tên mô hình kỹ thuật, KHÔNG trả "(No message)". ` +
              (activeSemantics?.isUrgentPing
                ? `Khách đang gọi/giục vì chờ trả lời — hãy xin lỗi ngắn vì để ${activePronouns.customerTitle} đợi rồi hỗ trợ tiếp ngay.`
                : ''),
          },
          { role: 'user', content: safeIncomingText },
        ],
        reasoningMode: 'instruct',
        maxTokens: 2048,
        timeoutMs: 22_000,
      });
      if (
        repair.ok &&
        repair.content &&
        !isDegenerateOrMetaReply(repair.content) &&
        !detectIdentityLeak(repair.content) &&
        !hasRoleReversal(repair.content, activePronouns)
      ) {
        finalReply = repair.content;
        totalTokens += repair.totalTokens;
      } else {
        finalReply = buildNaturalFallbackReply({
          brandName: effectiveBrandName,
          pronouns: activePronouns,
          isUrgentPing: activeSemantics?.isUrgentPing,
        });
      }
    }
  }

  if (input.sensitiveMediaWarning) {
    finalReply +=
      '\n\n(Lưu ý bảo mật: Hệ thống đã tự động ẩn thông tin nhạy cảm như số CCCD/thẻ/OTP để bảo vệ bạn — vui lòng không gửi ảnh mặt thẻ hoặc mã OTP qua tin nhắn nhé!)';
  }

  if (!dryRun && totalTokens > 0) {
    await updateUser(input.user.id, (u) => ({
      ...u,
      tokensUsedThisMonth: u.tokensUsedThisMonth + totalTokens,
    }));
  }

  // Persist encrypted conversation turn & trigger rolling auto-compaction if threshold hit
  let persistedThreadId: string | undefined = memCtx?.threadId;
  let shouldCompact = false;
  if (shouldPersistMemory && input.connection && input.targetRecipientId && !input.isComment) {
    try {
      const saved = await recordTurnAndCheckCompact({
        userId: input.user.id,
        connectionId: input.connection.id,
        channelFamily: rawFamily,
        customerId: input.targetRecipientId,
        customerName: memCtx?.slots.customerName || customerName,
        userText: safeIncomingText,
        assistantText: finalReply,
        agentId: finalAgentId,
        retentionDays: input.connection.dataPolicy?.retentionDays || 90,
        stage: escalatedToHuman ? 'escalated' : undefined,
        memoryBudgetTokens: template?.memoryBudgetTokens,
        mediaCount: input.mediaCount,
        mediaTokensEstimate: input.mediaTokensEstimate,
      });
      persistedThreadId = saved.threadId;
      shouldCompact = saved.shouldCompact;
      if (shouldCompact && input.autoCompact) {
        await compactConversationThread(saved.threadId, { userId: input.user.id });
      }
    } catch {
      // Never break customer delivery if memory persistence fails transiently
    }
  }

  const finalWaiting =
    pendingApprovalIds.length > 0 || effectiveApprovalMode === 'draft-approval';
  await pushLiveRunStep(liveRunId, {
    stage: finalWaiting ? 'waiting_approval' : 'replied',
    status: finalWaiting ? 'waiting_approval' : 'completed',
    agentId: finalAgentId,
    agentTitle: finalAgentTitle,
    description: finalWaiting
      ? `${finalAgentId} đã soạn xong, đang chờ chủ duyệt (${pendingApprovalIds[0] || 'Nháp'})`
      : `${finalAgentId} đã phản hồi khách hàng xong (${totalTokens.toLocaleString('vi-VN')} token)`,
    replyPreview: finalReply,
    totalTokens,
  });

  return {
    replyText: finalReply,
    finalAgentId,
    finalAgentTitle,
    provider: usedProvider,
    totalTokens,
    escalatedToHuman,
    templateId: template?.id,
    templateName: template?.name,
    pendingApprovalIds,
    effectiveApprovalMode,
    threadId: persistedThreadId,
    shouldCompact,
    trace,
  };
}
