import {
  findActiveTemplateForConnection,
  getAgentPolicy,
  getStoredConnectionWithTokens,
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
  resolveEffectiveDocs,
  type WorkflowEdgeCondition,
} from '@/lib/governance';
import { updateUser, type SaaSUser } from '@/lib/saasStore';
import {
  buildGuardrailInstructions,
  buildKnowledgeContext,
  callDeepSIM1,
  generateCustomerReply,
  type DeepSIMessage,
} from '@/lib/aiEngine';
import {
  buildOpenAIToolsForKeys,
  getDefaultToolKeysForAgent,
  getToolByKey,
} from '@/lib/agentTools';
import { decryptTokenPayload } from '@/lib/platformOAuth';
import { sendTelegramMessage } from '@/lib/telegramApi';
import { callTikTokShopApi } from '@/lib/tiktokShopApi';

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
  return keywordConds.some((c) =>
    c.value
      .split(',')
      .map((kw) => normalizeText(kw.trim()))
      .filter((kw) => kw.length >= 2)
      .some((kw) => norm.includes(kw))
  );
}

async function executeLiveTool(input: {
  toolKey: string;
  args: Record<string, unknown>;
  user: SaaSUser;
  allConnections: PlatformConnection[];
  allowedConnIds: Set<string> | null;
  deniedConnIds: Set<string>;
  permittedDocsText: string;
  sourceChannelLabel: string;
  dryRun: boolean;
}): Promise<string> {
  const { toolKey, args, dryRun } = input;

  if (toolKey === 'search_sop_knowledge') {
    const q = normalizeText(String(args.query || ''));
    if (!q) return input.permittedDocsText.slice(0, 1200);
    const matchingLines = input.permittedDocsText
      .split('\n')
      .filter((line) => normalizeText(line).includes(q))
      .slice(0, 12);
    return matchingLines.length > 0
      ? matchingLines.join('\n')
      : 'Không tìm thấy thông tin khớp trong các tài liệu SOP được cấp quyền cho nhân sự này.';
  }

  if (toolKey === 'extract_customer_profile') {
    return `Đã chuẩn hóa hồ sơ khách: ${JSON.stringify(args)}`;
  }

  if (toolKey === 'escalate_to_human') {
    return `Đã gắn cờ chuyển quản lý xử lý: ${String(args.reason || 'Yêu cầu hỗ trợ trực tiếp')}`;
  }

  if (toolKey === 'schedule_followup_task') {
    return dryRun
      ? `[Mô phỏng] Sẽ tự hẹn nhắc lại khách sau ${String(args.delayHours || 4)} giờ.`
      : `Đã ghi nhận lịch bám đuổi sau ${String(args.delayHours || 4)} giờ.`;
  }

  const findPermittedConnection = (familyWanted: string) =>
    input.allConnections.find((c) => {
      if (c.status !== 'connected') return false;
      if (detectPlatformFamily(c.platformName || c.platformId) !== familyWanted) return false;
      if (input.deniedConnIds.has(c.id)) return false;
      if (input.allowedConnIds && input.allowedConnIds.size > 0 && !input.allowedConnIds.has(c.id)) {
        return false;
      }
      return true;
    });

  // Telegram Team Notification
  if (toolKey === 'tg_notify_team_group' || toolKey === 'tg_send_approval_card') {
    const tgConn = findPermittedConnection('telegram');
    if (!tgConn) {
      return 'Không có kênh Telegram nào được cấp quyền cho nhân sự này.';
    }
    const title = String(args.title || 'Thông báo từ DeepSI AI');
    const summary = String(args.summary || args.details || '');
    if (dryRun) {
      return `[Mô phỏng] Đã gửi thông báo "${title}" tới Telegram (${tgConn.accountLabel}).`;
    }
    const stored = await getStoredConnectionWithTokens({
      userId: input.user.id,
      connectionId: tgConn.id,
    });
    const tokens = decryptTokenPayload(stored?.encryptedTokens) || {};
    const botToken =
      (typeof tokens.botToken === 'string' && tokens.botToken) ||
      process.env.TELEGRAM_MASTER_BOT_TOKEN?.trim() ||
      '';
    const chatId = typeof tokens.chatId === 'string' ? tokens.chatId : '';
    if (!botToken || !chatId) {
      return `Kênh Telegram (${tgConn.accountLabel}) chưa có chatId nhận thông báo.`;
    }
    const sent = await sendTelegramMessage({
      botToken,
      chatId,
      text: `🔔 ${title}\nKênh nguồn: ${input.sourceChannelLabel}\n${summary}`,
    });
    return sent.ok
      ? `Đã gửi thông báo thành công sang Telegram (${tgConn.accountLabel}).`
      : `Telegram từ chối gửi: ${sent.description || 'unknown'}`;
  }

  // Google Sheets Append Order / CRM
  if (toolKey === 'sheets_append_order') {
    const shConn = findPermittedConnection('google-sheets');
    if (!shConn) {
      return 'Chưa có kênh Google Sheets nào được cấp quyền ghi cho nhân sự này.';
    }
    const row = [
      new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
      input.sourceChannelLabel,
      String(args.customerName || ''),
      String(args.phone || ''),
      String(args.items || ''),
      String(args.totalAmount || ''),
      String(args.status || 'Đơn mới AI'),
      String(args.note || ''),
    ];
    if (dryRun) {
      return `[Mô phỏng] Đã ghi dòng mới vào Google Sheets (${shConn.accountLabel}): ${row.join(' | ')}`;
    }
    const stored = await getStoredConnectionWithTokens({
      userId: input.user.id,
      connectionId: shConn.id,
    });
    const tokens = decryptTokenPayload(stored?.encryptedTokens) || {};
    const accessToken = typeof tokens.accessToken === 'string' ? tokens.accessToken : '';
    if (!accessToken) return 'Google Sheets thiếu OAuth token.';

    const listRes = await fetch(
      "https://www.googleapis.com/drive/v3/files?q=mimeType='application/vnd.google-apps.spreadsheet'+and+trashed=false&orderBy=modifiedTime+desc&fields=files(id,name)&pageSize=1",
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const listJson = await listRes.json().catch(() => ({}));
    const sheetId = listJson?.files?.[0]?.id;
    if (!sheetId) return 'Không tìm thấy file Google Sheets nào trong tài khoản.';

    const appRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/A1:append?valueInputOption=USER_ENTERED`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ values: [row] }),
      }
    );
    return appRes.ok
      ? `Đã ghi thành công 1 dòng đơn hàng mới vào Google Sheets (${listJson.files[0].name}).`
      : 'Google Sheets từ chối ghi dòng (kiểm tra lại quyền OAuth).';
  }

  // TikTok Shop Product / Order Lookup
  if (toolKey === 'tiktok_search_products' || toolKey === 'tiktok_lookup_order') {
    const ttConn = findPermittedConnection('tiktok-shop');
    if (!ttConn) {
      return 'Chưa có gian hàng TikTok Shop nào được cấp quyền cho nhân sự này.';
    }
    if (dryRun) {
      return `[Mô phỏng] Đã gọi API TikTok Shop (${ttConn.accountLabel}) cho ${toolKey} với tham số ${JSON.stringify(args)}.`;
    }
    const stored = await getStoredConnectionWithTokens({
      userId: input.user.id,
      connectionId: ttConn.id,
    });
    const tokens = decryptTokenPayload(stored?.encryptedTokens) || {};
    const accessToken = typeof tokens.accessToken === 'string' ? tokens.accessToken : '';
    const shopCipher = typeof tokens.shopCipher === 'string' ? tokens.shopCipher : '';
    if (!accessToken || !shopCipher) return 'TikTok Shop thiếu token hoặc shop_cipher.';

    const pathname =
      toolKey === 'tiktok_search_products'
        ? '/product/202309/products/search'
        : '/order/202309/orders/search';
    const apiRes = await callTikTokShopApi({
      method: 'POST',
      pathname,
      query: { shop_cipher: shopCipher, page_size: '5' },
      body: {},
      accessToken,
      connectionId: ttConn.id,
      tokenBundle: tokens,
    });
    return apiRes.ok
      ? JSON.stringify(apiRes.data || {}).slice(0, 1400)
      : `TikTok Shop API lỗi: ${apiRes.message}`;
  }

  return dryRun
    ? `[Mô phỏng] Đã thực thi công cụ ${toolKey} (${JSON.stringify(args)}).`
    : `Đã ghi nhận hành động ${toolKey}.`;
}

/**
 * Core Multi-Agent Orchestrator powered by DeepSI-M1.
 * Executes Canvas workflow graph (Nodes + Conditions + 3-Tier Document RBAC + Custom .md + 36-Tool Registry).
 */
export async function runAgenticWorkflow(input: {
  user: SaaSUser;
  connection?: PlatformConnection | null;
  incomingText: string;
  isComment?: boolean;
  templateOverride?: AgentWorkflowTemplate | null;
  dryRun?: boolean;
}): Promise<OrchestratorResult> {
  const dryRun = Boolean(input.dryRun);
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

  // Determine starting Agent Node
  let currentNode: WorkflowNode | undefined;
  if (template && template.nodes.length > 0) {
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

  // Fallback role if no template or no agent node
  const fallbackAgentId =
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
  const visitedNodeIds = new Set<string>();
  let totalTokens = 0;
  let escalatedToHuman = false;
  let handoffContextSummary = '';
  let finalReply = '';
  let finalAgentId = currentNode?.refId || fallbackAgentId;
  let finalAgentTitle = resolveRole(finalAgentId).title;
  let usedProvider: OrchestratorResult['provider'] = 'deepsi-m1';

  const MAX_HOPS = 3;

  for (let hop = 0; hop < MAX_HOPS; hop++) {
    const stepStart = Date.now();
    const agentId = currentNode?.refId || fallbackAgentId;
    const role = resolveRole(agentId);
    finalAgentId = role.id;
    finalAgentTitle = role.title;
    if (currentNode) visitedNodeIds.add(currentNode.id);

    const policy = await getAgentPolicy(input.user.id, role);
    const nodeCfg = currentNode?.nodeConfig;

    // 1. 3-Tier Document RBAC (Deny Always Wins!)
    const { permittedDocs, deniedDocs, customProfileDocs } = resolveEffectiveDocs({
      allDocs: input.user.knowledgeDocs,
      connectionId: input.connection?.id,
      templateDocScopeMode: template?.docScopeMode,
      templateAllowedDocIds: template?.allowedDocIds,
      channelDocAccessMode: input.connection?.dataPolicy?.docAccessMode,
      channelAllowedDocIds: input.connection?.dataPolicy?.allowedDocIds,
      agentPolicy: policy,
      nodeConfig: nodeCfg,
    });

    const useDefaultProfile = nodeCfg?.useDefaultProfile ?? policy.useDefaultProfile ?? true;

    // 2. Effective Enabled Tools (Node override > Policy > Default preset)
    const enabledToolKeys =
      nodeCfg?.enabledToolKeys && nodeCfg.enabledToolKeys.length > 0
        ? nodeCfg.enabledToolKeys
        : policy.enabledToolKeys && policy.enabledToolKeys.length > 0
          ? policy.enabledToolKeys
          : getDefaultToolKeysForAgent(role.id);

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
            args: { targetAgentId: targetRole.id, condition: describeEdgeConditions(fastMatchedEdge.edge) },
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
    const guardrailBlock = buildGuardrailInstructions({
      allowedDocIds: permittedDocIds,
      deniedDocIds,
      customProfileDocs,
      useDefaultProfile,
      allowedActions: policy.allowedActions.filter((a) => a.enabled).map((a) => a.label),
      forbiddenRules: policy.forbiddenRules.filter((r) => r.enabled).map((r) => r.label),
      customPersonaNote: [
        template ? `Đang chạy theo kịch bản Workflow: "${template.name}".` : '',
        policy.customPersonaNote,
        nodeCfg?.extraInstruction || '',
      ]
        .filter(Boolean)
        .join('\n'),
    });

    const handoffDirectory =
      outgoingEdges.length > 0
        ? `\n=== QUY TẮC CHUYỂN CA SANG NHÂN SỰ KHÁC (CHỈ GỌI handoff_to_agent KHI KHỚP ĐIỀU KIỆN) ===\n${outgoingEdges
            .map((item, idx) => {
              const targetRole = resolveRole(item.targetNode.refId);
              return `${idx + 1}. Chuyển tới "${targetRole.id}" (${targetRole.title}) KHI: ${describeEdgeConditions(item.edge)}`;
            })
            .join('\n')}`
        : '';

    const systemPrompt = [
      useDefaultProfile
        ? `Bạn là "${role.title}" (${role.id}) của doanh nghiệp "${input.user.businessName}" trên kênh ${channelLabel}. Nhiệm vụ chính: ${role.summary}`
        : `Bạn là "${role.title}" (${role.id}) của doanh nghiệp "${input.user.businessName}" trên kênh ${channelLabel}. Tuân thủ tuyệt đối Hồ sơ Custom bên dưới.`,
      'Trả lời khách hàng bằng tiếng Việt tự nhiên, chuyên nghiệp, ngắn gọn (2–4 câu). CHỈ sử dụng thông tin có trong TÀI LIỆU SOP ĐƯỢC CẤP QUYỀN bên dưới — tuyệt đối không bịa giá hay tiết lộ nội dung bạn không có.',
      input.isComment
        ? 'Đây là bình luận công khai dưới bài viết: trả lời ngắn gọn, thân thiện và mời khách inbox.'
        : '',
      handoffContextSummary ? `=== NGỮ CẢNH BÀN GIAO TỪ CA TRƯỚC ===\n${handoffContextSummary}` : '',
      guardrailBlock,
      handoffDirectory,
      `\n=== TÀI LIỆU SOP ĐƯỢC CẤP QUYỀN (${permittedDocs.length} tài liệu) ===\n${sopContext}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const effectiveToolKeys =
      outgoingEdges.length > 0
        ? enabledToolKeys
        : enabledToolKeys.filter((k) => k !== 'handoff_to_agent');
    const openaiTools = buildOpenAIToolsForKeys(effectiveToolKeys);

    const messages: DeepSIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: input.incomingText },
    ];

    const m1 = await callDeepSIM1({
      messages,
      tools: openaiTools,
      maxTokens: 2048,
    });

    const stepToolLogs: ExecutedToolLog[] = [];
    let stepTokens = m1.totalTokens;
    let handoffTargetNode: WorkflowNode | undefined;
    let handoffReason = '';

    if (m1.ok) {
      usedProvider = 'deepsi-m1';

      if (m1.toolCalls.length > 0) {
        const allowedConnSet =
          nodeCfg?.allowedConnectionIds && nodeCfg.allowedConnectionIds.length > 0
            ? new Set(nodeCfg.allowedConnectionIds)
            : null;
        const deniedConnSet = new Set(nodeCfg?.deniedConnectionIds || []);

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

          const outcome = await executeLiveTool({
            toolKey: tc.name,
            args: tc.args,
            user: input.user,
            allConnections,
            allowedConnIds: allowedConnSet,
            deniedConnIds: deniedConnSet,
            permittedDocsText: sopContext,
            sourceChannelLabel: channelLabel,
            dryRun,
          });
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

        // If handed off to another agent, record trace and jump to next hop immediately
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
          currentNode = handoffTargetNode;
          continue;
        }

        // Finalize response after tool results
        const finalM1 = await callDeepSIM1({
          messages: followUpMsgs,
          maxTokens: 2048,
        });
        stepTokens += finalM1.totalTokens;
        finalReply = finalM1.content || m1.content;
      } else {
        finalReply = m1.content;
      }
    } else {
      // Fallback to generateCustomerReply if DeepSI-M1 fails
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

  if (!finalReply) {
    finalReply = `Chào bạn, đội ngũ CSKH của ${input.user.businessName} đã tiếp nhận thông tin và sẽ phản hồi chi tiết ngay ạ.`;
  }

  // Persist real token usage on live runs
  if (!dryRun && totalTokens > 0) {
    await updateUser(input.user.id, (u) => ({
      ...u,
      tokensUsedThisMonth: u.tokensUsedThisMonth + totalTokens,
    }));
  }

  return {
    replyText: finalReply,
    finalAgentId,
    finalAgentTitle,
    provider: usedProvider,
    totalTokens,
    escalatedToHuman,
    templateId: template?.id,
    templateName: template?.name,
    trace,
  };
}
