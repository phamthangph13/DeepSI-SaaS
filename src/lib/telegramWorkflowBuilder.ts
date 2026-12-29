import crypto from 'node:crypto';
import { getDb } from '@/lib/mongodb';
import {
  createUserWorkflowTemplate,
  listAgentRoles,
  listUserConnections,
  listUserWorkflowTemplates,
  setWorkflowTemplatesRunningState,
  type AgentWorkflowTemplate,
  type WorkflowEdge,
  type WorkflowNode,
} from '@/lib/cmsStore';
import type { OperatingSchedule } from '@/lib/governance';
import type { SaaSUser } from '@/lib/saasStore';
import {
  answerTelegramCallbackQuery,
  sendTelegramMessage,
  type TelegramInlineButton,
} from '@/lib/telegramApi';
import {
  approveAndExecutePendingApproval,
  rejectPendingApproval,
} from '@/lib/approvals';

interface TelegramWorkflowDraft {
  id: string;
  userId: string;
  chatId: string;
  name: string;
  description: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  targetConnectionIds: string[];
  docScopeMode: 'all-active' | 'selected';
  allowedDocIds: string[];
  operatingSchedule: OperatingSchedule;
  summaryLines: string[];
  createdAt: string;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function normalizeVi(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export function isWorkflowCommandText(text: string): boolean {
  const t = text.trim();
  const n = normalizeVi(t);
  return (
    t.startsWith('/start') ||
    t.startsWith('/help') ||
    t.startsWith('/create') ||
    t.startsWith('/workflows') ||
    t.startsWith('/status') ||
    t.startsWith('/run') ||
    n.startsWith('tao workflow') ||
    n.startsWith('tao luong') ||
    n.startsWith('lap workflow') ||
    n.startsWith('tao so do')
  );
}

async function buildWorkflowDraftFromPrompt(
  user: SaaSUser,
  chatId: string,
  promptText: string
): Promise<TelegramWorkflowDraft> {
  const [connections, roles] = await Promise.all([
    listUserConnections(user.id),
    listAgentRoles(),
  ]);

  const normPrompt = normalizeVi(promptText);

  // 1. Match specific connected channels mentioned in prompt (fallback: all connected channels up to 2)
  const matchedConns = connections.filter((c) => {
    const labelN = normalizeVi(c.accountLabel);
    const platN = normalizeVi(c.platformName);
    return (
      (labelN.length >= 3 && normPrompt.includes(labelN)) ||
      (platN.includes('facebook') && (normPrompt.includes('facebook') || normPrompt.includes('fanpage') || normPrompt.includes('fb'))) ||
      (platN.includes('instagram') && (normPrompt.includes('instagram') || normPrompt.includes('ig'))) ||
      (platN.includes('zalo') && normPrompt.includes('zalo')) ||
      (platN.includes('telegram') && normPrompt.includes('telegram')) ||
      (platN.includes('tiktok') && normPrompt.includes('tiktok')) ||
      (platN.includes('shopee') && normPrompt.includes('shopee')) ||
      ((platN.includes('email') || platN.includes('gmail')) && (normPrompt.includes('gmail') || normPrompt.includes('email'))) ||
      (platN.includes('sheet') && normPrompt.includes('sheet'))
    );
  });
  const chosenConns = matchedConns.length > 0 ? matchedConns : connections.slice(0, 2);

  // 2. Match Agent Roles mentioned in prompt (fallback: user's active agents or first 2 roles)
  const matchedRoles = roles.filter((r) => {
    const nameN = normalizeVi(r.title);
    const idN = normalizeVi(r.id);
    if (normPrompt.includes(idN) || normPrompt.includes(nameN)) return true;
    const keywords = [
      { match: ['truc chat', 'cskh', 'tra loi', 'inbox'], target: 'truc chat' },
      { match: ['chot don', 'tu van', 'ban hang', 'sales'], target: 'chot don' },
      { match: ['content', 'dang bai', 'bai viet', 'marketing'], target: 'content' },
      { match: ['kho', 'ton kho', 'van don'], target: 'kho' },
      { match: ['ke toan', 'cong no', 'hoa don'], target: 'cong no' },
      { match: ['tuyen dung', 'cv', 'hr', 'nhan su'], target: 'tuyen dung' },
    ];
    for (const kw of keywords) {
      if (kw.match.some((m) => normPrompt.includes(m)) && nameN.includes(kw.target)) {
        return true;
      }
    }
    return false;
  });

  const chosenRoles =
    matchedRoles.length > 0
      ? matchedRoles.slice(0, 4)
      : roles
          .filter((r) => user.activeAgentIds.includes(r.id))
          .slice(0, 2);
  const finalRoles = chosenRoles.length > 0 ? chosenRoles : roles.slice(0, 2);

  // 3. Match SOP docs if user explicitly named any
  const activeDocs = user.knowledgeDocs.filter((d) => d.active !== false);
  const matchedDocs = activeDocs.filter((d) => {
    const titleN = normalizeVi(d.title);
    return titleN.length >= 3 && normPrompt.includes(titleN);
  });
  const docScopeMode: 'all-active' | 'selected' = matchedDocs.length > 0 ? 'selected' : 'all-active';
  const allowedDocIds = matchedDocs.map((d) => d.id);

  // 4. Operating schedule detection
  let operatingSchedule: OperatingSchedule = '24-7';
  if (normPrompt.includes('hanh chinh') || normPrompt.includes('8h') || normPrompt.includes('ban ngay')) {
    operatingSchedule = 'business-hours';
  } else if (normPrompt.includes('ngoai gio') || normPrompt.includes('dem') || normPrompt.includes('toi')) {
    operatingSchedule = 'after-hours';
  }

  // 5. Build clean Canvas nodes & edges
  const nodes: WorkflowNode[] = [];
  const edges: WorkflowEdge[] = [];

  chosenConns.forEach((conn, idx) => {
    nodes.push({
      id: `node-ch-${idx + 1}`,
      kind: 'platform',
      refId: conn.id,
      x: 40,
      y: 48 + idx * 120,
    });
  });

  finalRoles.forEach((role, idx) => {
    nodes.push({
      id: `node-ag-${idx + 1}`,
      kind: 'agent',
      refId: role.id,
      x: 340 + idx * 260,
      y: 80 + (idx % 2) * 80,
    });
  });

  // Connect channels -> first agent
  if (finalRoles.length > 0) {
    chosenConns.forEach((_, idx) => {
      edges.push({
        id: `edge-ch-${idx + 1}`,
        fromNodeId: `node-ch-${idx + 1}`,
        toNodeId: 'node-ag-1',
        trigger: 'Khi có tin nhắn / yêu cầu mới',
      });
    });
    // Chain agents sequentially
    for (let i = 0; i < finalRoles.length - 1; i++) {
      edges.push({
        id: `edge-ag-${i + 1}`,
        fromNodeId: `node-ag-${i + 1}`,
        toNodeId: `node-ag-${i + 2}`,
        trigger: 'Chuyển tiếp xử lý & chốt bước tiếp theo',
      });
    }
  }

  const cleanTitle = promptText
    .replace(/^\/create\s*/i, '')
    .replace(/^(tạo|lập)\s+(workflow|luồng|sơ đồ)\s*/i, '')
    .trim();
  const name =
    cleanTitle.length >= 6
      ? cleanTitle.slice(0, 56) + (cleanTitle.length > 56 ? '…' : '')
      : `Workflow Telegram · ${chosenConns[0]?.accountLabel || 'Đa kênh'}`;

  const scheduleLabel =
    operatingSchedule === 'business-hours'
      ? 'Giờ hành chính (08:00–18:00)'
      : operatingSchedule === 'after-hours'
        ? 'Trực ngoài giờ / Ca đêm'
        : 'Chạy 24/7 liên tục';

  const summaryLines = [
    `📌 <b>Tên kịch bản:</b> ${escapeHtml(name)}`,
    `📡 <b>Tài sản áp dụng (${chosenConns.length}):</b> ${
      chosenConns.length > 0
        ? chosenConns.map((c) => escapeHtml(c.accountLabel)).join(', ')
        : 'Chưa có kênh nào kết nối'
    }`,
    `🤖 <b>Nhân sự AI (${finalRoles.length}):</b> ${finalRoles
      .map((r) => `${escapeHtml(r.id)} (${escapeHtml(r.title)})`)
      .join(' → ')}`,
    `📚 <b>Kho tài liệu SOP:</b> ${
      docScopeMode === 'selected'
        ? matchedDocs.map((d) => escapeHtml(d.title)).join(', ')
        : `Tất cả tài liệu đang bật (${activeDocs.length} tài liệu)`
    }`,
    `⏰ <b>Lịch hoạt động:</b> ${scheduleLabel}`,
  ];

  const draft: TelegramWorkflowDraft = {
    id: `TGWF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    userId: user.id,
    chatId,
    name,
    description: `Tạo nhanh qua Telegram: ${promptText.slice(0, 180)}`,
    nodes,
    edges,
    targetConnectionIds: chosenConns.map((c) => c.id),
    docScopeMode,
    allowedDocIds,
    operatingSchedule,
    summaryLines,
    createdAt: new Date().toISOString(),
  };

  const db = await getDb();
  await db.collection<TelegramWorkflowDraft>('telegram_workflow_drafts').insertOne(draft);
  return draft;
}

export async function handleTelegramWorkflowCommand(input: {
  botToken: string;
  user: SaaSUser;
  chatId: string;
  text: string;
  appOrigin: string;
}): Promise<boolean> {
  const trimmed = input.text.trim();
  const norm = normalizeVi(trimmed);

  // /help or /start (without link code)
  if (trimmed === '/help' || trimmed === '/start') {
    await sendTelegramMessage({
      botToken: input.botToken,
      chatId: input.chatId,
      parseMode: 'HTML',
      text: [
        `👋 Xin chào <b>${escapeHtml(input.user.fullName || input.user.email)}</b>!`,
        `Trợ lý <b>DeepSI Workflow</b> đã sẵn sàng. Bạn có thể điều khiển hệ thống ngay tại đây:`,
        ``,
        `• <code>/create &lt;mô tả&gt;</code> — Tạo Agent Workflow mới bằng tiếng Việt tự nhiên`,
        `  <i>VD: /create Tạo workflow cho Fanpage DeepSI dùng trực chat 24/7 + chốt đơn, chạy giờ hành chính</i>`,
        `• <code>/workflows</code> — Xem danh sách &amp; Bật / Tạm dừng từng Workflow`,
        `• <code>/status</code> — Kiểm tra trạng thái kênh kết nối &amp; hạn mức token`,
        `• Hoặc nhắn thẳng: <i>"Tạo workflow cho Zalo OA dùng nhân viên trực chat..."</i>`,
      ].join('\n'),
    });
    return true;
  }

  // /status
  if (trimmed.startsWith('/status')) {
    const [connections, templates] = await Promise.all([
      listUserConnections(input.user.id),
      listUserWorkflowTemplates(input.user.id),
    ]);
    const runningCount = templates.filter((t) => t.isRunning).length;
    const tokenLine =
      input.user.monthlyTokenLimit === null
        ? `Gói <b>Mythos</b> (Không giới hạn token)`
        : `Gói <b>Free</b> (${input.user.tokensUsedThisMonth.toLocaleString('vi-VN')} / ${input.user.monthlyTokenLimit.toLocaleString('vi-VN')} token)`;

    await sendTelegramMessage({
      botToken: input.botToken,
      chatId: input.chatId,
      parseMode: 'HTML',
      text: [
        `📊 <b>Trạng thái Workspace DeepSI</b>`,
        `• Tài khoản: ${escapeHtml(input.user.email)}`,
        `• ${tokenLine}`,
        `• Tài sản đã kết nối: <b>${connections.length}</b> (${connections
          .slice(0, 6)
          .map((c) => escapeHtml(c.accountLabel))
          .join(', ') || 'chưa có'})`,
        `• Sơ đồ Workflow: <b>${runningCount}/${templates.length}</b> đang chạy`,
      ].join('\n'),
      inlineKeyboard: [
        [{ text: '🌐 Mở Workspace DeepSI', url: `${input.appOrigin}/workspace/van-hanh` }],
      ],
    });
    return true;
  }

  // /workflows
  if (trimmed.startsWith('/workflows')) {
    const templates = await listUserWorkflowTemplates(input.user.id);
    if (templates.length === 0) {
      await sendTelegramMessage({
        botToken: input.botToken,
        chatId: input.chatId,
        parseMode: 'HTML',
        text: `Chưa có sơ đồ Workflow nào. Gõ <code>/create Tạo workflow cho ...</code> để tạo ngay nhé!`,
      });
      return true;
    }

    const lines = templates.slice(0, 10).map((t, i) => {
      const icon = t.isRunning ? '🟢' : '⏸️';
      return `${i + 1}. ${icon} <b>${escapeHtml(t.name)}</b> (${t.nodes.length} khối)`;
    });

    const buttons: TelegramInlineButton[][] = templates.slice(0, 6).map((t) => [
      {
        text: `${t.isRunning ? '⏸ Tạm dừng' : '▶️ Bật chạy'}: ${t.name.slice(0, 26)}`,
        callback_data: `wf_toggle:${t.id}`,
      },
    ]);
    buttons.push([{ text: '✏️ Mở Canvas Web', url: `${input.appOrigin}/workspace/phoi-hop` }]);

    await sendTelegramMessage({
      botToken: input.botToken,
      chatId: input.chatId,
      parseMode: 'HTML',
      text: `🗂 <b>Danh sách Agent Workflow của bạn (${templates.length}):</b>\n\n${lines.join('\n')}`,
      inlineKeyboard: buttons,
    });
    return true;
  }

  // /create or natural "Tạo workflow ..."
  if (
    trimmed.startsWith('/create') ||
    norm.startsWith('tao workflow') ||
    norm.startsWith('tao luong') ||
    norm.startsWith('lap workflow') ||
    norm.startsWith('tao so do')
  ) {
    const desc = trimmed.replace(/^\/create\s*/i, '').trim();
    if (desc.length < 4) {
      await sendTelegramMessage({
        botToken: input.botToken,
        chatId: input.chatId,
        parseMode: 'HTML',
        text: `Nhập mô tả luồng bạn muốn tạo sau lệnh <code>/create</code>.\nVD: <code>/create Fanpage DeepSI dùng trực chat 24/7 + chốt đơn, chạy 24/7</code>`,
      });
      return true;
    }

    const draft = await buildWorkflowDraftFromPrompt(input.user, input.chatId, desc);
    await sendTelegramMessage({
      botToken: input.botToken,
      chatId: input.chatId,
      parseMode: 'HTML',
      text: [
        `✨ <b>Bản nháp Agent Workflow đã sẵn sàng:</b>`,
        ``,
        ...draft.summaryLines,
        ``,
        `Bấm nút bên dưới để lưu &amp; kích hoạt ngay hoặc mở Canvas tinh chỉnh thêm:`,
      ].join('\n'),
      inlineKeyboard: [
        [
          { text: '✅ Lưu & Kích hoạt ngay', callback_data: `wf_save:${draft.id}` },
          { text: '❌ Hủy', callback_data: `wf_cancel:${draft.id}` },
        ],
        [{ text: '✏️ Mở Canvas Web', url: `${input.appOrigin}/workspace/phoi-hop` }],
      ],
    });
    return true;
  }

  return false;
}

export async function handleTelegramCallbackQuery(input: {
  botToken: string;
  user: SaaSUser;
  chatId: string;
  callbackQueryId: string;
  data: string;
  appOrigin: string;
}): Promise<void> {
  const [prefix, targetId] = input.data.split(':');

  if (prefix === 'wf_save' && targetId) {
    const db = await getDb();
    const draft = await db
      .collection<TelegramWorkflowDraft>('telegram_workflow_drafts')
      .findOne({ id: targetId, userId: input.user.id });

    if (!draft) {
      await answerTelegramCallbackQuery({
        botToken: input.botToken,
        callbackQueryId: input.callbackQueryId,
        text: 'Bản nháp đã hết hạn hoặc đã được lưu.',
      });
      return;
    }

    const created: AgentWorkflowTemplate = await createUserWorkflowTemplate({
      userId: input.user.id,
      name: draft.name,
      description: draft.description,
      nodes: draft.nodes,
      edges: draft.edges,
      targetConnectionIds: draft.targetConnectionIds,
      docScopeMode: draft.docScopeMode,
      allowedDocIds: draft.allowedDocIds,
      operatingSchedule: draft.operatingSchedule,
    });
    await setWorkflowTemplatesRunningState({
      userId: input.user.id,
      templateIds: [created.id],
      isRunning: true,
    });
    await db.collection('telegram_workflow_drafts').deleteOne({ id: draft.id });

    await answerTelegramCallbackQuery({
      botToken: input.botToken,
      callbackQueryId: input.callbackQueryId,
      text: 'Đã lưu và kích hoạt Workflow!',
    });

    await sendTelegramMessage({
      botToken: input.botToken,
      chatId: input.chatId,
      parseMode: 'HTML',
      text: `✅ Đã lưu và <b>kích hoạt chạy</b> kịch bản <b>${escapeHtml(created.name)}</b>!\nGõ <code>/workflows</code> bất cứ lúc nào để quản lý.`,
      inlineKeyboard: [
        [{ text: '🚀 Xem trên trang Vận hành', url: `${input.appOrigin}/workspace/van-hanh` }],
      ],
    });
    return;
  }

  if (prefix === 'wf_cancel' && targetId) {
    const db = await getDb();
    await db
      .collection('telegram_workflow_drafts')
      .deleteOne({ id: targetId, userId: input.user.id });
    await answerTelegramCallbackQuery({
      botToken: input.botToken,
      callbackQueryId: input.callbackQueryId,
      text: 'Đã hủy bản nháp.',
    });
    await sendTelegramMessage({
      botToken: input.botToken,
      chatId: input.chatId,
      text: '❌ Đã hủy bản nháp Workflow.',
    });
    return;
  }

  if (prefix === 'wf_toggle' && targetId) {
    const templates = await listUserWorkflowTemplates(input.user.id);
    const tpl = templates.find((t) => t.id === targetId);
    if (!tpl) {
      await answerTelegramCallbackQuery({
        botToken: input.botToken,
        callbackQueryId: input.callbackQueryId,
        text: 'Không tìm thấy kịch bản.',
      });
      return;
    }
    const nextState = !tpl.isRunning;
    await setWorkflowTemplatesRunningState({
      userId: input.user.id,
      templateIds: [tpl.id],
      isRunning: nextState,
    });
    await answerTelegramCallbackQuery({
      botToken: input.botToken,
      callbackQueryId: input.callbackQueryId,
      text: nextState ? 'Đã bật chạy!' : 'Đã tạm dừng!',
    });
    await sendTelegramMessage({
      botToken: input.botToken,
      chatId: input.chatId,
      parseMode: 'HTML',
      text: `${nextState ? '🟢 Đã BẬT CHẠY' : '⏸️ Đã TẠM DỪNG'} kịch bản <b>${escapeHtml(tpl.name)}</b>.`,
    });
    return;
  }

  if (prefix === 'app_ok' && targetId) {
    const res = await approveAndExecutePendingApproval(input.user.id, targetId);
    await answerTelegramCallbackQuery({
      botToken: input.botToken,
      callbackQueryId: input.callbackQueryId,
      text: res.ok ? 'Đã duyệt & thực thi thật!' : 'Thực thi có lỗi, xem chi tiết trong chat.',
    });
    await sendTelegramMessage({
      botToken: input.botToken,
      chatId: input.chatId,
      parseMode: 'HTML',
      text: `${res.ok ? '✅' : '⚠️'} <b>Kết quả duyệt ${escapeHtml(targetId)}:</b>\n${escapeHtml(res.outcome)}`,
    });
    return;
  }

  if (prefix === 'app_no' && targetId) {
    const rej = await rejectPendingApproval(input.user.id, targetId);
    await answerTelegramCallbackQuery({
      botToken: input.botToken,
      callbackQueryId: input.callbackQueryId,
      text: rej ? 'Đã từ chối thao tác!' : 'Yêu cầu đã được xử lý trước đó.',
    });
    await sendTelegramMessage({
      botToken: input.botToken,
      chatId: input.chatId,
      parseMode: 'HTML',
      text: `❌ Đã từ chối yêu cầu duyệt <b>${escapeHtml(targetId)}</b>.`,
    });
  }
}
