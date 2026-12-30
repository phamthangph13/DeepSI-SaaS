import {
  createScheduledTask,
  getStoredConnectionWithTokens,
  type PlatformConnection,
} from '@/lib/cmsStore';
import {
  detectPlatformFamily,
  getEffectiveSpreadsheetTabs,
  type AllowedSpreadsheetRule,
  type WorkflowPlatformNodeConfig,
} from '@/lib/governance';
import type { SaaSUser } from '@/lib/saasStore';
import { decryptTokenPayload } from '@/lib/platformOAuth';
import { encodeGmailMime, fetchWithGoogleAutoRefresh } from '@/lib/googleWorkspaceApi';
import { callTelegramApi, sendTelegramMessage } from '@/lib/telegramApi';
import { callTikTokShopApi } from '@/lib/tiktokShopApi';
import { callShopeeOpenApi } from '@/lib/shopeeApi';
import { callZaloOaApi, sendZaloCustomerMessage } from '@/lib/zaloOaApi';
import {
  DEFAULT_ESCALATION_PAUSE_HOURS,
  setThreadHumanPause,
  updateCustomerSlots,
} from '@/lib/conversationMemory';
import { ingestIncomingAttachments, inferAttachmentKind } from '@/lib/mediaIngestion';

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export interface RealToolExecutionInput {
  toolKey: string;
  args: Record<string, unknown>;
  user: SaaSUser;
  agentId: string;
  allConnections: PlatformConnection[];
  platformConfigsByConnId: Map<string, WorkflowPlatformNodeConfig>;
  sourceConnection?: PlatformConnection | null;
  sourceChannelFamily?: string;
  targetRecipientId?: string;
  customerName?: string;
  targetCommentId?: string;
  allowedConnIds: Set<string> | null;
  deniedConnIds: Set<string>;
  permittedDocsText: string;
  sourceChannelLabel: string;
  dryRun: boolean;
}

export async function executeRealToolAction(input: RealToolExecutionInput): Promise<string> {
  const { toolKey, args, dryRun } = input;

  // ==================== 1. CORE TOOLS ====================
  if (toolKey === 'search_sop_knowledge') {
    const q = normalizeText(String(args.query || ''));
    if (!q) return input.permittedDocsText.slice(0, 1400);
    const matchingLines = input.permittedDocsText
      .split('\n')
      .filter((line) => normalizeText(line).includes(q))
      .slice(0, 14);
    return matchingLines.length > 0
      ? matchingLines.join('\n')
      : 'Không tìm thấy thông tin khớp trong các tài liệu SOP được cấp quyền cho nhân sự này.';
  }

  if (toolKey === 'extract_customer_profile') {
    const slots = {
      customerName:
        typeof args.customerName === 'string' && args.customerName.trim()
          ? args.customerName.trim()
          : input.customerName,
      phone: typeof args.phone === 'string' ? args.phone.trim() : undefined,
      email: typeof args.email === 'string' ? args.email.trim() : undefined,
      address: typeof args.address === 'string' ? args.address.trim() : undefined,
      productInterest:
        typeof args.productInterest === 'string' ? args.productInterest.trim() : undefined,
      budgetOrNote: typeof args.budgetOrNote === 'string' ? args.budgetOrNote.trim() : undefined,
    };
    if (!dryRun && input.sourceConnection && input.targetRecipientId) {
      await updateCustomerSlots({
        userId: input.user.id,
        connectionId: input.sourceConnection.id,
        channelFamily:
          input.sourceChannelFamily ||
          detectPlatformFamily(input.sourceConnection.platformName || input.sourceConnection.platformId),
        customerId: input.targetRecipientId,
        slots,
        stage: slots.phone && slots.address ? 'closing' : 'collecting_info',
        retentionDays: input.sourceConnection.dataPolicy?.retentionDays || 90,
      });
      return `Đã lưu hồ sơ khách hàng (đã mã hóa bảo mật) vào bộ nhớ hội thoại: ${Object.entries(slots)
        .filter(([, v]) => Boolean(v))
        .map(([k, v]) => `${k}=${v}`)
        .join(', ')}`;
    }
    return `[Mô phỏng] Sẽ lưu hồ sơ khách hàng đã mã hóa: ${JSON.stringify(slots)}`;
  }

  if (toolKey === 'escalate_to_human') {
    const reason = String(args.reason || 'Yêu cầu quản lý hỗ trợ trực tiếp');
    const summary = String(args.customerSummary || '');
    if (dryRun) {
      return `[Mô phỏng] Sẽ tạm khóa AI ${DEFAULT_ESCALATION_PAUSE_HOURS} giờ trên hội thoại này và bắn cảnh báo khẩn về Telegram: "${reason}"`;
    }
    let pauseNote = 'Chưa có channelId/recipientId để khóa AI.';
    if (input.sourceConnection && input.targetRecipientId) {
      const paused = await setThreadHumanPause({
        userId: input.user.id,
        connectionId: input.sourceConnection.id,
        channelFamily:
          input.sourceChannelFamily ||
          detectPlatformFamily(input.sourceConnection.platformName || input.sourceConnection.platformId),
        customerId: input.targetRecipientId,
        pause: true,
        pauseHours: DEFAULT_ESCALATION_PAUSE_HOURS,
        reason,
      });
      pauseNote = `Đã tạm khóa AI trên hội thoại ${paused.threadId} trong ${DEFAULT_ESCALATION_PAUSE_HOURS} giờ để quản lý trực tiếp xử lý.`;
    }
    // Also send real Telegram alert if user has Telegram connected
    const tgConn = input.allConnections.find(
      (c) =>
        c.status === 'connected' &&
        detectPlatformFamily(c.platformName || c.platformId) === 'telegram'
    );
    let tgNote = '';
    if (tgConn) {
      const storedTg = await getStoredConnectionWithTokens({
        userId: input.user.id,
        connectionId: tgConn.id,
      });
      const tgTokens = decryptTokenPayload(storedTg?.encryptedTokens);
      const botToken = typeof tgTokens?.botToken === 'string' ? tgTokens.botToken : '';
      const chatId =
        typeof tgTokens?.ownerChatId === 'string' && tgTokens.ownerChatId
          ? tgTokens.ownerChatId
          : storedTg?.providerAccountId?.replace(/^tg-chat-/, '') || '';
      if (botToken && chatId && /^-?\d+$/.test(chatId)) {
        const sent = await sendTelegramMessage({
          botToken,
          chatId,
          text: `🚨 <b>CẦN QUẢN LÝ CAN THIỆP (${input.agentId})</b>\n• Kênh: ${input.sourceChannelLabel}\n• Khách: ${input.customerName || input.targetRecipientId || 'Khách hàng'}\n• Lý do: ${reason}${summary ? `\n• Tóm tắt: ${summary}` : ''}\n<i>AI đã tự tạm dừng ${DEFAULT_ESCALATION_PAUSE_HOURS} giờ trên hội thoại này.</i>`,
        });
        tgNote = sent.ok ? ' Đã bắn cảnh báo khẩn sang Telegram.' : '';
      }
    }
    return `${pauseNote}${tgNote}`;
  }

  if (toolKey === 'schedule_followup_task') {
    const delayHours = Math.max(1, Math.min(168, Number(args.delayHours) || 4));
    const followupMessage = String(args.followupMessage || 'Hỏi thăm lại khách hàng chưa chốt');
    const reason = String(args.reason || 'Tự động bám đuổi lead');
    if (dryRun) {
      return `[Mô phỏng] Sẽ tạo lịch hẹn thật trong MongoDB sau ${delayHours} giờ: "${followupMessage.slice(0, 120)}"`;
    }
    const targetUtc = new Date(Date.now() + delayHours * 60 * 60 * 1000);
    const vnTarget = new Date(targetUtc.getTime() + 7 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const runAtDate = `${vnTarget.getUTCFullYear()}-${pad(vnTarget.getUTCMonth() + 1)}-${pad(vnTarget.getUTCDate())}`;
    const timeOfDay = `${pad(vnTarget.getUTCHours())}:${pad(vnTarget.getUTCMinutes())}`;
    const created = await createScheduledTask({
      userId: input.user.id,
      agentId: input.agentId,
      connectionId: input.sourceConnection?.id,
      title: `Bám đuổi tự động (${delayHours}h): ${reason.slice(0, 60)}`,
      taskType: 'lead_followup',
      prompt: followupMessage,
      scheduleType: 'once',
      timeOfDay,
      runAtDate,
      requireApproval: false,
      enabled: true,
    });
    return `Đã tạo lịch bám đuổi thật ${created.id} (chạy lúc ${timeOfDay} ngày ${runAtDate} giờ VN).`;
  }

  if (toolKey === 'web_capture_lead_form') {
    if (!dryRun && input.sourceConnection && input.targetRecipientId) {
      await updateCustomerSlots({
        userId: input.user.id,
        connectionId: input.sourceConnection.id,
        channelFamily: 'website-widget',
        customerId: input.targetRecipientId,
        slots: { tags: ['lead_form_sent'] },
        stage: 'collecting_info',
      });
    }
    return `Đã kích hoạt thẻ thu SĐT/Email trên Website Widget: "${String(args.promptText || 'Để lại SĐT để nhận báo giá')}"`;
  }

  const findPermittedConnection = (familiesWanted: string[]) => {
    // Prefer sourceConnection if it matches one of the wanted families and isn't denied
    if (input.sourceConnection && input.sourceConnection.status === 'connected') {
      const srcFam = detectPlatformFamily(
        input.sourceConnection.platformName || input.sourceConnection.platformId
      );
      if (
        familiesWanted.includes(srcFam) &&
        !input.deniedConnIds.has(input.sourceConnection.id) &&
        (!input.allowedConnIds ||
          input.allowedConnIds.size === 0 ||
          input.allowedConnIds.has(input.sourceConnection.id))
      ) {
        return input.sourceConnection;
      }
    }
    return input.allConnections.find((c) => {
      if (c.status !== 'connected') return false;
      const fam = detectPlatformFamily(c.platformName || c.platformId);
      if (!familiesWanted.includes(fam)) return false;
      if (input.deniedConnIds.has(c.id)) return false;
      if (input.allowedConnIds && input.allowedConnIds.size > 0 && !input.allowedConnIds.has(c.id)) {
        return false;
      }
      return true;
    });
  };

  // ==================== 2. GOOGLE SHEETS TOOLS (STRICT RESOURCE SCOPING!) ====================
  if (
    toolKey === 'sheets_read_rows' ||
    toolKey === 'sheets_append_order' ||
    toolKey === 'sheets_update_row_status' ||
    toolKey === 'sheets_summarize_metrics'
  ) {
    const shConn = findPermittedConnection(['google-sheets', 'google-mail']);
    if (!shConn) {
      return 'Chưa có kênh Google Sheets / Google Workspace nào được cấp quyền cho nhân sự này.';
    }

    const pCfg = input.platformConfigsByConnId.get(shConn.id);
    const isWriteTool = toolKey === 'sheets_append_order' || toolKey === 'sheets_update_row_status';
    const configuredRules: AllowedSpreadsheetRule[] = pCfg?.allowedSpreadsheets || [];
    const strictSelected =
      pCfg?.sheetsAccessMode === 'selected' || configuredRules.length > 0;

    if (strictSelected) {
      if (configuredRules.length === 0) {
        return 'Bị chặn bởi phân quyền Canvas: Node Google Sheets đang đặt chế độ "Chỉ các file đã chọn" nhưng chưa chọn file nào.';
      }
      if (isWriteTool) {
        const writable = configuredRules.filter((r) => r.access === 'read-write');
        if (writable.length === 0) {
          return 'Bị chặn bởi phân quyền Canvas: Các file Google Sheets được cấp phép đều ở chế độ "Chỉ đọc" (read), không cho phép ghi/sửa dữ liệu.';
        }
      }
    }

    const rawQuery = String(args.query || '').trim();
    const normQuery = normalizeText(rawQuery);
    const matchesRule = (r: AllowedSpreadsheetRule) => {
      if (!normQuery) return false;
      if (normalizeText(r.spreadsheetName).includes(normQuery)) return true;
      const ruleTabs = getEffectiveSpreadsheetTabs(r);
      return ruleTabs.some((t) => normalizeText(t).includes(normQuery));
    };
    const chosenRule = strictSelected
      ? (isWriteTool
          ? configuredRules.find((r) => r.access === 'read-write' && matchesRule(r)) ||
            configuredRules.find((r) => r.access === 'read-write')
          : configuredRules.find(matchesRule) || configuredRules[0]) || null
      : null;

    const allowedTabsForRule = chosenRule ? getEffectiveSpreadsheetTabs(chosenRule) : [];

    if (dryRun) {
      const tabsDesc =
        allowedTabsForRule.length > 0 ? ` / Tabs: ${allowedTabsForRule.join(', ')}` : ' / Tất cả tab';
      const targetLabel = chosenRule
        ? `${chosenRule.spreadsheetName}${tabsDesc} (${chosenRule.access})`
        : `Google Sheets (${shConn.accountLabel})`;
      return `[Mô phỏng] Thực thi ${toolKey} trên ${targetLabel} với tham số ${JSON.stringify(args)}.`;
    }

    const stored = await getStoredConnectionWithTokens({
      userId: input.user.id,
      connectionId: shConn.id,
    });
    const tokens = decryptTokenPayload(stored?.encryptedTokens) || {};
    if (typeof tokens.accessToken !== 'string' || !tokens.accessToken) {
      return 'Google Sheets thiếu OAuth token. Vui lòng cấp quyền lại ở Bước 1.';
    }

    let spreadsheetId = chosenRule?.spreadsheetId || '';
    let spreadsheetName = chosenRule?.spreadsheetName || shConn.accountLabel;

    // When mode is 'all', match spreadsheet by name first if query mentions a filename, else list recent spreadsheets
    if (!spreadsheetId && !strictSelected) {
      const listRes = await fetchWithGoogleAutoRefresh(
        "https://www.googleapis.com/drive/v3/files?q=mimeType='application/vnd.google-apps.spreadsheet'+and+trashed=false&orderBy=modifiedTime+desc&fields=files(id,name)&pageSize=25",
        { method: 'GET' },
        shConn.id,
        tokens
      );
      const listJson = await listRes.json().catch(() => ({}));
      const allSheets: Array<{ id: string; name: string }> = Array.isArray(listJson?.files)
        ? listJson.files
        : [];
      const byName =
        normQuery && !['all', '*', 'danh sach', 'list'].includes(normQuery)
          ? allSheets.find(
              (f) =>
                normalizeText(f.name).includes(normQuery) ||
                normQuery
                  .split(/\s+/)
                  .filter((w) => w.length >= 2)
                  .some((w) => normalizeText(f.name).includes(w))
            )
          : undefined;
      const picked = byName || allSheets[0];
      spreadsheetId = picked?.id || '';
      spreadsheetName = picked?.name || spreadsheetName;

      if (
        toolKey === 'sheets_read_rows' &&
        allSheets.length > 0 &&
        (!normQuery || /danh sach|list|file|tat ca|all|\*/.test(normQuery)) &&
        !byName
      ) {
        return `Danh sách Google Sheets được cấp phép (${allSheets.length} file):\n${allSheets
          .map((f) => `- ${f.name} (ID: ${f.id})`)
          .join('\n')}`;
      }
    }

    if (!spreadsheetId) {
      return 'Không tìm thấy file Google Sheets hợp lệ nào để thao tác.';
    }

    // Resolve actual spreadsheet tabs, then intersect strictly with allowedTabsForRule when restricted
    let actualTabs: string[] = [];
    const metaRes = await fetchWithGoogleAutoRefresh(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
      { method: 'GET' },
      shConn.id,
      tokens
    );
    if (metaRes.ok) {
      const metaJson = await metaRes.json().catch(() => ({}));
      actualTabs = Array.isArray(metaJson?.sheets)
        ? metaJson.sheets
            .map((s: { properties?: { title?: string } }) => s?.properties?.title)
            .filter((t: unknown): t is string => typeof t === 'string' && t.length > 0)
        : [];
    }

    const candidateTabs =
      allowedTabsForRule.length > 0
        ? allowedTabsForRule
        : actualTabs.length > 0
          ? actualTabs
          : ['Sheet1'];

    // Pick best matching tab if query matches a tab title
    const tabMatchedByQuery = normQuery
      ? candidateTabs.find(
          (t) =>
            normalizeText(t).includes(normQuery) ||
            normQuery
              .split(/\s+/)
              .filter((w) => w.length >= 2)
              .some((w) => normalizeText(t).includes(w))
        )
      : undefined;
    const sheetTab = tabMatchedByQuery || candidateTabs[0] || 'Sheet1';

    if (toolKey === 'sheets_append_order') {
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
      const range = `${sheetTab}!A1`;
      const appRes = await fetchWithGoogleAutoRefresh(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ values: [row] }),
        },
        shConn.id,
        tokens
      );
      return appRes.ok
        ? `Đã ghi thành công 1 dòng mới vào "${spreadsheetName}" (Tab ${sheetTab}).`
        : `Google Sheets từ chối ghi dòng vào "${spreadsheetName}" (HTTP ${appRes.status}).`;
    }

    // Multi-tab batchGet for sheets_read_rows when multiple tabs are permitted & no single tab exclusively matched
    if (toolKey === 'sheets_read_rows' && !tabMatchedByQuery && candidateTabs.length > 1) {
      const tabsToFetch = candidateTabs.slice(0, 4);
      const rangesQuery = tabsToFetch
        .map((t) => `ranges=${encodeURIComponent(`'${t.replace(/'/g, "''")}'!A1:Z45`)}`)
        .join('&');
      const batchRes = await fetchWithGoogleAutoRefresh(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${rangesQuery}`,
        { method: 'GET' },
        shConn.id,
        tokens
      );
      if (batchRes.ok) {
        const batchJson = await batchRes.json().catch(() => ({}));
        const valueRanges: Array<{ range?: string; values?: string[][] }> = Array.isArray(
          batchJson.valueRanges
        )
          ? batchJson.valueRanges
          : [];
        const sections = valueRanges
          .map((vr, idx) => {
            const tabLabel = tabsToFetch[idx] || vr.range || `Tab ${idx + 1}`;
            const vRows = (vr.values || []).filter((r) =>
              r.some((c) => String(c).trim().length > 0)
            );
            const matched = normQuery
              ? vRows.filter((r) => normalizeText(r.join(' ')).includes(normQuery))
              : [];
            const shown = (matched.length > 0 ? matched : vRows).slice(0, 15);
            if (shown.length === 0) return `--- Tab "${tabLabel}": (Trống) ---`;
            return `--- Tab "${tabLabel}" ---\n${shown.map((r) => r.join(' | ')).join('\n')}`;
          })
          .join('\n\n');
        return `Bảng tính "${spreadsheetName}" (Các tab được phép: ${candidateTabs.join(', ')}):\n${sections}`.slice(
          0,
          3000
        );
      }
    }

    // Read rows for read_rows, summarize_metrics, or update_row_status
    const readRes = await fetchWithGoogleAutoRefresh(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${sheetTab.replace(/'/g, "''")}'!A1:Z200`)}`,
      { method: 'GET' },
      shConn.id,
      tokens
    );
    const readJson = await readRes.json().catch(() => ({}));
    if (!readRes.ok) {
      return `Google Sheets từ chối đọc "${spreadsheetName}" (HTTP ${readRes.status}).`;
    }
    const rows: string[][] = Array.isArray(readJson.values) ? readJson.values : [];

    if (toolKey === 'sheets_read_rows') {
      const q = normalizeText(String(args.query || ''));
      const nameMatched = Boolean(q && normalizeText(spreadsheetName).includes(q));
      const header = rows[0] ? rows[0].join(' | ') : '';
      // If query matched the spreadsheet's own name (e.g. "pnl"), return top rows directly instead of filtering cell text for "pnl"!
      const candidateRows = nameMatched
        ? rows.slice(1, 35)
        : rows.slice(1).filter((r) => !q || normalizeText(r.join(' ')).includes(q)).slice(0, 25);
      const finalRows = (candidateRows.length > 0 ? candidateRows : rows.slice(1, 25)).map((r) =>
        r.join(' | ')
      );
      return finalRows.length > 0
        ? `Nội dung bảng tính "${spreadsheetName}" (Tab: ${sheetTab}):\nHeader: ${header}\n${finalRows.join('\n')}`.slice(
            0,
            2600
          )
        : `Bảng tính "${spreadsheetName}" (Tab: ${sheetTab}) hiện chưa có dữ liệu.`;
    }

    if (toolKey === 'sheets_summarize_metrics') {
      const dataRows = rows.slice(1).filter((r) => r.some((cell) => String(cell).trim().length > 0));
      let numericTotal = 0;
      for (const r of dataRows) {
        for (const cell of r) {
          const cleaned = String(cell).replace(/[^\d]/g, '');
          const n = Number(cleaned);
          if (cleaned.length >= 4 && cleaned.length <= 10 && Number.isFinite(n) && !String(cell).startsWith('0')) {
            numericTotal += n;
            break;
          }
        }
      }
      const recent = dataRows.slice(-5).map((r) => r.join(' | ')).join('\n');
      return `Tổng hợp "${spreadsheetName}" (${sheetTab}): Tổng ${dataRows.length} dòng dữ liệu; tổng giá trị ước tính ${numericTotal.toLocaleString('vi-VN')}đ.\n5 dòng gần nhất:\n${recent}`;
    }

    // sheets_update_row_status
    const needle = normalizeText(String(args.lookupPhoneOrId || ''));
    const newStatus = String(args.newStatus || '');
    const note = String(args.note || '');
    if (!needle) return 'Thiếu SĐT hoặc mã dòng cần cập nhật trong Google Sheets.';
    const rowIdx = rows.findIndex(
      (r, idx) => idx > 0 && normalizeText(r.join(' ')).includes(needle)
    );
    if (rowIdx === -1) {
      return `Không tìm thấy dòng khớp "${String(args.lookupPhoneOrId)}" trong "${spreadsheetName}" (${sheetTab}).`;
    }
    const existingRow = [...rows[rowIdx]];
    while (existingRow.length < 7) existingRow.push('');
    existingRow[6] = newStatus;
    if (note) existingRow[7] = note;
    const rowNum = rowIdx + 1;
    const updRes = await fetchWithGoogleAutoRefresh(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${sheetTab}!A${rowNum}:H${rowNum}`)}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: [existingRow.slice(0, 8)] }),
      },
      shConn.id,
      tokens
    );
    return updRes.ok
      ? `Đã cập nhật dòng ${rowNum} của "${spreadsheetName}" (${sheetTab}) sang trạng thái "${newStatus}".`
      : `Google Sheets từ chối cập nhật dòng ${rowNum} (HTTP ${updRes.status}).`;
  }

  // ==================== 3. GOOGLE DRIVE & GMAIL TOOLS ====================
  if (
    toolKey === 'drive_search_and_read_file' ||
    toolKey === 'gmail_search_threads' ||
    toolKey === 'gmail_send_or_reply' ||
    toolKey === 'gmail_label_or_archive'
  ) {
    const gConn = findPermittedConnection(['google-mail', 'google-sheets']);
    if (!gConn) {
      return 'Chưa có kênh Google Workspace (Gmail / Drive) nào được cấp quyền cho nhân sự này.';
    }
    const pCfg = input.platformConfigsByConnId.get(gConn.id);

    if (toolKey === 'gmail_send_or_reply' && pCfg?.gmailSendMode === 'read-only') {
      return 'Bị chặn bởi phân quyền Canvas: Node Gmail đang đặt chế độ "Chỉ đọc", cấm gửi hoặc tạo nháp email.';
    }

    if (dryRun) {
      return `[Mô phỏng] Thực thi ${toolKey} trên ${gConn.accountLabel} với tham số ${JSON.stringify(args)}.`;
    }

    const stored = await getStoredConnectionWithTokens({
      userId: input.user.id,
      connectionId: gConn.id,
    });
    const tokens = decryptTokenPayload(stored?.encryptedTokens) || {};
    if (typeof tokens.accessToken !== 'string' || !tokens.accessToken) {
      return 'Google Workspace thiếu OAuth token. Vui lòng cấp quyền lại ở Bước 1.';
    }

    if (toolKey === 'drive_search_and_read_file') {
      const kw = String(args.keyword || '').trim().replace(/'/g, "\\'");
      const allowedDrive = pCfg?.allowedDriveFiles || [];
      const strictDrive = pCfg?.driveAccessMode === 'selected' || allowedDrive.length > 0;
      if (strictDrive && allowedDrive.length === 0) {
        return 'Bị chặn bởi phân quyền Canvas: Node Google Drive đang chọn chế độ giới hạn nhưng chưa chọn tệp/thư mục nào.';
      }

      let matchedFiles: Array<{ id: string; name: string; mimeType: string; webViewLink?: string }> = [];

      if (strictDrive) {
        const directFiles = allowedDrive.filter((f) => !f.isFolder);
        const folders = allowedDrive.filter((f) => f.isFolder);
        const normKw = normalizeText(kw);
        for (const f of directFiles) {
          if (!normKw || normalizeText(f.name).includes(normKw)) {
            matchedFiles.push({
              id: f.fileId,
              name: f.name,
              mimeType: f.mimeType,
              webViewLink: `https://drive.google.com/file/d/${f.fileId}/view`,
            });
          }
        }
        if (folders.length > 0) {
          const parentClause = folders.map((fd) => `'${fd.fileId}' in parents`).join(' or ');
          const qParts = ['trashed = false', `(${parentClause})`];
          if (kw) qParts.push(`name contains '${kw}'`);
          const fRes = await fetchWithGoogleAutoRefresh(
            `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qParts.join(' and '))}&fields=files(id,name,mimeType,webViewLink)&pageSize=10`,
            { method: 'GET' },
            gConn.id,
            tokens
          );
          const fJson = await fRes.json().catch(() => ({}));
          if (Array.isArray(fJson.files)) {
            matchedFiles = [...matchedFiles, ...fJson.files];
          }
        }
      } else {
        const q = kw ? `trashed = false and name contains '${kw}'` : 'trashed = false';
        const fRes = await fetchWithGoogleAutoRefresh(
          `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,webViewLink)&orderBy=modifiedTime+desc&pageSize=8`,
          { method: 'GET' },
          gConn.id,
          tokens
        );
        const fJson = await fRes.json().catch(() => ({}));
        matchedFiles = Array.isArray(fJson.files) ? fJson.files : [];
      }

      if (matchedFiles.length === 0) {
        return `Không tìm thấy tệp nào khớp "${kw}" trong phạm vi Google Drive được cấp phép.`;
      }

      // Extract real readable content from the top matched file (Google Docs, Sheets, PDF, Images, Text/CSV/MD/JSON!)
      const first = matchedFiles[0];
      let excerpt = '';
      if (first.mimeType === 'application/vnd.google-apps.document') {
        const expRes = await fetchWithGoogleAutoRefresh(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(first.id)}/export?mimeType=text/plain`,
          { method: 'GET' },
          gConn.id,
          tokens
        );
        if (expRes.ok) {
          excerpt = `\n=== NỘI DUNG FILE "${first.name}" ===\n${(await expRes.text()).slice(0, 6_000)}`;
        }
      } else if (first.mimeType === 'application/vnd.google-apps.spreadsheet') {
        const metaRes = await fetchWithGoogleAutoRefresh(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(first.id)}?fields=sheets.properties.title`,
          { method: 'GET' },
          gConn.id,
          tokens
        );
        let tabName = 'Sheet1';
        if (metaRes.ok) {
          const metaJson = await metaRes.json().catch(() => ({}));
          tabName = metaJson?.sheets?.[0]?.properties?.title || 'Sheet1';
        }
        const valRes = await fetchWithGoogleAutoRefresh(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(first.id)}/values/${encodeURIComponent(`${tabName}!A1:Z120`)}`,
          { method: 'GET' },
          gConn.id,
          tokens
        );
        if (valRes.ok) {
          const valJson = await valRes.json().catch(() => ({}));
          const sRows: string[][] = Array.isArray(valJson.values) ? valJson.values : [];
          const formatted = sRows
            .filter((r) => r.some((c) => String(c).trim().length > 0))
            .slice(0, 100)
            .map((r) => r.join(' | '))
            .join('\n');
          excerpt = formatted
            ? `\n=== NỘI DUNG BẢNG TÍNH "${first.name}" (Tab: ${tabName}) ===\n${formatted.slice(0, 6_500)}`
            : `\n(Bảng tính "${first.name}" chưa có dòng dữ liệu nào)`;
        }
      } else if (
        first.mimeType.startsWith('text/') ||
        first.mimeType === 'application/json'
      ) {
        const dlRes = await fetchWithGoogleAutoRefresh(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(first.id)}?alt=media`,
          { method: 'GET' },
          gConn.id,
          tokens
        );
        if (dlRes.ok) {
          excerpt = `\n=== NỘI DUNG FILE "${first.name}" ===\n${(await dlRes.text()).slice(0, 6_000)}`;
        }
      } else if (
        first.mimeType === 'application/pdf' ||
        first.mimeType.startsWith('image/') ||
        first.mimeType.startsWith('audio/')
      ) {
        const dlRes = await fetchWithGoogleAutoRefresh(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(first.id)}?alt=media`,
          { method: 'GET' },
          gConn.id,
          tokens
        );
        if (dlRes.ok) {
          const ab = await dlRes.arrayBuffer();
          if (ab.byteLength <= 4 * 1024 * 1024) {
            // Never trigger nested LLM Vision inside toolExecutor (prevents hitting Vercel 60s limit)
            const mediaRes = await ingestIncomingAttachments(
              [
                {
                  kind: inferAttachmentKind(first.mimeType, first.name),
                  name: first.name,
                  mimeType: first.mimeType,
                  base64: Buffer.from(ab).toString('base64'),
                  sourcePlatform: 'Google Drive',
                },
              ],
              { maxAttachments: 1, summarizeImagesForMemory: false }
            );
            if (mediaRes.summaryText) {
              excerpt = `\n=== NỘI DUNG TRÍCH XUẤT "${first.name}" ===\n${mediaRes.summaryText.slice(0, 6_000)}`;
            }
          } else {
            excerpt = `\n(Tệp "${first.name}" dung lượng > 4MB — gửi link để khách/nhân viên mở trực tiếp)`;
          }
        }
      }

      const listText = matchedFiles
        .slice(0, 10)
        .map((f) => `- ${f.name} (${f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`})`)
        .join('\n');
      return `Tìm thấy ${matchedFiles.length} tệp được cấp phép trên Google Drive:\n${listText}${excerpt}`;
    }

    if (toolKey === 'gmail_search_threads') {
      const qParts = [String(args.query || '').trim()];
      if (pCfg?.gmailSenderFilter) qParts.push(`from:${pCfg.gmailSenderFilter}`);
      const folders = pCfg?.gmailAllowedFolders || ['INBOX'];
      const params = new URLSearchParams({ maxResults: '6' });
      if (qParts.filter(Boolean).length > 0) params.set('q', qParts.filter(Boolean).join(' '));
      if (!folders.includes('ALL') && folders.length === 1) {
        params.set('labelIds', folders[0]);
      }
      const listRes = await fetchWithGoogleAutoRefresh(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
        { method: 'GET' },
        gConn.id,
        tokens
      );
      const listJson = await listRes.json().catch(() => ({}));
      const msgs: Array<{ id: string }> = Array.isArray(listJson.messages) ? listJson.messages : [];
      if (msgs.length === 0) return `Không tìm thấy email khớp "${String(args.query || '')}".`;

      const lines = await Promise.all(
        msgs.slice(0, 5).map(async (m) => {
          const dRes = await fetchWithGoogleAutoRefresh(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
            { method: 'GET' },
            gConn.id,
            tokens
          );
          const d = await dRes.json().catch(() => ({}));
          const headers: Array<{ name: string; value: string }> = d?.payload?.headers || [];
          const getH = (n: string) =>
            headers.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value || '';
          return `[ID:${m.id}] ${getH('Subject') || '(Không tiêu đề)'} — Từ: ${getH('From')} — ${d.snippet || ''}`;
        })
      );
      return lines.join('\n');
    }

    if (toolKey === 'gmail_send_or_reply') {
      const to = String(args.to || '').trim();
      const subject = String(args.subject || 'Phản hồi từ DeepSI');
      const body = String(args.body || '');
      if (!to || !body) return 'Thiếu địa chỉ email người nhận hoặc nội dung thư.';
      const raw = encodeGmailMime(to, subject, body);
      const sendMode = pCfg?.gmailSendMode || (gConn.channelPermissions?.send_email_directly ? 'auto-send' : 'draft-only');

      if (sendMode === 'draft-only') {
        const draftRes = await fetchWithGoogleAutoRefresh(
          'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: { raw } }),
          },
          gConn.id,
          tokens
        );
        return draftRes.ok
          ? `Đã tạo thành công Email Nháp trong Gmail (tới ${to} — "${subject}") chờ bạn kiểm tra và gửi.`
          : `Gmail từ chối tạo thư nháp (HTTP ${draftRes.status}).`;
      }

      const sendRes = await fetchWithGoogleAutoRefresh(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ raw }),
        },
        gConn.id,
        tokens
      );
      return sendRes.ok
        ? `Đã gửi thành công email tới ${to} ("${subject}").`
        : `Gmail từ chối gửi email (HTTP ${sendRes.status}).`;
    }

    if (toolKey === 'gmail_label_or_archive') {
      const messageId = String(args.messageId || '').trim();
      const action = String(args.action || '');
      if (!messageId) return 'Thiếu messageId Gmail cần gắn nhãn.';
      const payload =
        action === 'star'
          ? { addLabelIds: ['STARRED'] }
          : action === 'spam'
            ? { addLabelIds: ['SPAM'], removeLabelIds: ['INBOX'] }
            : action === 'trash'
              ? { addLabelIds: ['TRASH'], removeLabelIds: ['INBOX'] }
              : { removeLabelIds: ['UNREAD'] };
      const modRes = await fetchWithGoogleAutoRefresh(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        gConn.id,
        tokens
      );
      return modRes.ok
        ? `Đã cập nhật nhãn Gmail (${action}) cho thư ${messageId}.`
        : `Gmail từ chối sửa nhãn (HTTP ${modRes.status}).`;
    }
  }

  // ==================== 4. TELEGRAM TOOLS ====================
  if (
    toolKey === 'tg_notify_team_group' ||
    toolKey === 'tg_send_approval_card' ||
    toolKey === 'tg_reply_chat' ||
    toolKey === 'tg_send_document_or_photo'
  ) {
    const tgConn = findPermittedConnection(['telegram']);
    if (!tgConn) {
      return 'Không có kênh Telegram nào được cấp quyền cho nhân sự này.';
    }
    const pCfg = input.platformConfigsByConnId.get(tgConn.id);
    const configuredChats = pCfg?.telegramTargetChatIds || [];

    if (dryRun) {
      const targetDesc =
        configuredChats.length > 0
          ? configuredChats.map((c) => c.title).join(', ')
          : tgConn.accountLabel;
      return `[Mô phỏng] Đã thực thi ${toolKey} sang Telegram (${targetDesc}).`;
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
    const targetChatIds =
      toolKey === 'tg_reply_chat' && input.targetRecipientId
        ? [input.targetRecipientId]
        : configuredChats.length > 0
          ? configuredChats.map((c) => c.chatId)
          : typeof tokens.chatId === 'string' && tokens.chatId
            ? [tokens.chatId]
            : [];

    if (!botToken || targetChatIds.length === 0) {
      return `Kênh Telegram (${tgConn.accountLabel}) chưa cấu hình Chat ID đích (chọn Group trong Node Telegram ở Bước 3).`;
    }

    if (toolKey === 'tg_send_document_or_photo') {
      const fileUrl = String(args.fileUrl || '').trim();
      const caption = String(args.caption || '');
      if (!fileUrl) return 'Thiếu URL ảnh/tài liệu gửi Telegram.';
      const isImage = /\.(png|jpe?g|webp|gif)(\?|$)/i.test(fileUrl);
      const sent = await callTelegramApi(
        botToken,
        isImage ? 'sendPhoto' : 'sendDocument',
        isImage
          ? { chat_id: targetChatIds[0], photo: fileUrl, caption }
          : { chat_id: targetChatIds[0], document: fileUrl, caption }
      );
      return sent.ok
        ? `Đã gửi tệp đính kèm sang Telegram (${targetChatIds[0]}).`
        : `Telegram từ chối gửi tệp: ${sent.description || 'unknown'}`;
    }

    const text =
      toolKey === 'tg_reply_chat'
        ? String(args.message || '')
        : `🔔 ${String(args.title || 'Thông báo từ DeepSI AI')}\nKênh nguồn: ${input.sourceChannelLabel}\n${String(args.summary || args.details || '')}`;

    let sentCount = 0;
    for (const cid of targetChatIds.slice(0, 5)) {
      const r = await sendTelegramMessage({ botToken, chatId: cid, text });
      if (r.ok) sentCount++;
    }
    return sentCount > 0
      ? `Đã gửi thành công sang ${sentCount} nhóm/chat Telegram.`
      : 'Telegram từ chối gửi tin nhắn (kiểm tra Bot Token & Chat ID).';
  }

  // ==================== 5. TIKTOK SHOP TOOLS ====================
  if (
    toolKey === 'tiktok_search_products' ||
    toolKey === 'tiktok_lookup_order' ||
    toolKey === 'tiktok_list_pending_orders' ||
    toolKey === 'tiktok_lookup_returns'
  ) {
    const ttConn = findPermittedConnection(['tiktok-shop']);
    if (!ttConn) {
      return 'Chưa có gian hàng TikTok Shop nào được cấp quyền cho nhân sự này.';
    }
    const pCfg = input.platformConfigsByConnId.get(ttConn.id);
    if (toolKey === 'tiktok_search_products' && pCfg?.allowLookupProducts === false) {
      return 'Bị chặn bởi phân quyền Canvas: Quyền tra sản phẩm TikTok Shop đang tắt.';
    }
    if (
      (toolKey === 'tiktok_lookup_order' ||
        toolKey === 'tiktok_list_pending_orders' ||
        toolKey === 'tiktok_lookup_returns') &&
      pCfg?.allowLookupOrders === false
    ) {
      return 'Bị chặn bởi phân quyền Canvas: Quyền tra đơn hàng/hoàn hàng TikTok Shop đang tắt.';
    }
    if (dryRun) {
      return `[Mô phỏng] Gọi TikTok Shop API (${ttConn.accountLabel}) cho ${toolKey}: ${JSON.stringify(args)}.`;
    }

    const stored = await getStoredConnectionWithTokens({
      userId: input.user.id,
      connectionId: ttConn.id,
    });
    const tokens = decryptTokenPayload(stored?.encryptedTokens) || {};
    const accessToken = typeof tokens.accessToken === 'string' ? tokens.accessToken : '';
    const shopCipher = typeof tokens.shopCipher === 'string' ? tokens.shopCipher : '';
    if (!accessToken || !shopCipher) return 'TikTok Shop thiếu OAuth token hoặc shop_cipher.';

    const isProd = toolKey === 'tiktok_search_products';
    const isReturns = toolKey === 'tiktok_lookup_returns';
    const body: Record<string, unknown> = {};
    if (toolKey === 'tiktok_list_pending_orders' && typeof args.status === 'string') {
      body.order_status = args.status;
    }
    if (isReturns && typeof args.orderId === 'string' && args.orderId.trim()) {
      body.order_ids = [args.orderId.trim()];
    }

    const apiRes = await callTikTokShopApi({
      method: 'POST',
      pathname: isProd
        ? '/product/202309/products/search'
        : isReturns
          ? '/return_refund/202309/returns/search'
          : '/order/202309/orders/search',
      query: { shop_cipher: shopCipher, page_size: '10' },
      body,
      accessToken,
      connectionId: ttConn.id,
      tokenBundle: tokens,
    });
    return apiRes.ok
      ? JSON.stringify(apiRes.data || {}).slice(0, 1800)
      : `TikTok Shop API lỗi: ${apiRes.message}`;
  }

  // ==================== 5B. SHOPEE OPEN PLATFORM TOOLS ====================
  if (
    toolKey === 'shopee_search_products' ||
    toolKey === 'shopee_lookup_order' ||
    toolKey === 'shopee_list_pending_orders'
  ) {
    const spConn = findPermittedConnection(['shopee']);
    if (!spConn) {
      return 'Chưa có gian hàng Shopee nào được cấp quyền cho nhân sự này.';
    }
    if (dryRun) {
      return `[Mô phỏng] Gọi Shopee Open API (${spConn.accountLabel}) cho ${toolKey}: ${JSON.stringify(args)}.`;
    }
    const stored = await getStoredConnectionWithTokens({
      userId: input.user.id,
      connectionId: spConn.id,
    });
    const tokens = decryptTokenPayload(stored?.encryptedTokens) || {};
    const accessToken = typeof tokens.accessToken === 'string' ? tokens.accessToken : '';
    const shopId = String(tokens.shopId || spConn.platformId || '');
    if (!accessToken || !shopId) {
      return 'Shopee đang chờ xác thực OAuth (thiếu accessToken hoặc shop_id).';
    }

    if (toolKey === 'shopee_search_products') {
      const apiRes = await callShopeeOpenApi({
        method: 'GET',
        path: '/api/v2/product/get_item_list',
        query: { offset: '0', page_size: '10', item_status: 'NORMAL' },
        accessToken,
        shopId,
        connectionId: spConn.id,
        tokenBundle: tokens,
      });
      return apiRes.ok
        ? JSON.stringify(apiRes.data || {}).slice(0, 1800)
        : `Shopee API lỗi: ${apiRes.message}`;
    }

    if (toolKey === 'shopee_lookup_order') {
      const orderSn = String(args.orderSn || '').trim();
      if (!orderSn) return 'Vui lòng cung cấp mã đơn hàng Shopee (orderSn).';
      const apiRes = await callShopeeOpenApi({
        method: 'GET',
        path: '/api/v2/order/get_order_detail',
        query: { order_sn_list: orderSn, response_optional_fields: 'item_list,total_amount,order_status' },
        accessToken,
        shopId,
        connectionId: spConn.id,
        tokenBundle: tokens,
      });
      return apiRes.ok
        ? JSON.stringify(apiRes.data || {}).slice(0, 1800)
        : `Shopee API lỗi: ${apiRes.message}`;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const apiRes = await callShopeeOpenApi({
      method: 'GET',
      path: '/api/v2/order/get_order_list',
      query: {
        time_range_field: 'create_time',
        time_from: String(nowSec - 7 * 86_400),
        time_to: String(nowSec),
        page_size: '15',
        ...(typeof args.status === 'string' && args.status ? { order_status: args.status } : {}),
      },
      accessToken,
      shopId,
      connectionId: spConn.id,
      tokenBundle: tokens,
    });
    return apiRes.ok
      ? JSON.stringify(apiRes.data || {}).slice(0, 1800)
      : `Shopee API lỗi: ${apiRes.message}`;
  }

  // ==================== 6. FACEBOOK TOOLS ====================
  if (toolKey.startsWith('fb_')) {
    const fbConn = findPermittedConnection(['facebook']);
    if (!fbConn) return 'Chưa có Fanpage Facebook nào được cấp quyền cho nhân sự này.';
    const pCfg = input.platformConfigsByConnId.get(fbConn.id);
    if (toolKey === 'fb_publish_post' && pCfg?.allowAutoPost === false) {
      return 'Bị chặn bởi phân quyền Canvas: Quyền đăng bài Facebook đang tắt trên Node này.';
    }
    if (toolKey === 'fb_reply_comment' && pCfg?.allowReplyComment === false) {
      return 'Bị chặn bởi phân quyền Canvas: Quyền trả lời bình luận Facebook đang tắt.';
    }
    if (toolKey === 'fb_private_reply_comment' && pCfg?.allowCommentToDm === false) {
      return 'Bị chặn bởi phân quyền Canvas: Quyền Comment-to-Inbox đang tắt.';
    }
    if (dryRun) {
      return `[Mô phỏng] Thực thi ${toolKey} trên Fanpage ${fbConn.accountLabel}: ${JSON.stringify(args)}.`;
    }

    const stored = await getStoredConnectionWithTokens({
      userId: input.user.id,
      connectionId: fbConn.id,
    });
    const tokens = decryptTokenPayload(stored?.encryptedTokens) || {};
    const pageId = (typeof tokens.pageId === 'string' && tokens.pageId) || fbConn.providerAccountId || '';
    const pageAccessToken = typeof tokens.pageAccessToken === 'string' ? tokens.pageAccessToken : '';
    if (!pageId || !pageAccessToken) return 'Fanpage Facebook thiếu Page Access Token.';

    if (toolKey === 'fb_publish_post') {
      const msg = String(args.message || '');
      const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ message: msg, access_token: pageAccessToken }),
      });
      const j = await res.json().catch(() => ({}));
      return res.ok ? `Đã đăng bài thành công lên Fanpage (Post ID: ${j.id}).` : `Meta từ chối đăng bài: ${j?.error?.message || res.status}`;
    }

    if (toolKey === 'fb_hide_or_delete_spam') {
      const cid = String(args.commentId || input.targetCommentId || '');
      if (!cid) return 'Thiếu commentId để ẩn bình luận spam.';
      const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(cid)}`, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ is_hidden: 'true', access_token: pageAccessToken }),
      });
      return res.ok ? `Đã ẩn bình luận spam ${cid}.` : `Meta từ chối ẩn bình luận (HTTP ${res.status}).`;
    }

    if (toolKey === 'fb_reply_comment') {
      const cid = String(args.commentId || input.targetCommentId || '');
      const text = String(args.commentText || '');
      if (!cid || !text) return 'Thiếu commentId hoặc nội dung trả lời bình luận.';
      const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(cid)}/comments`, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ message: text, access_token: pageAccessToken }),
      });
      return res.ok ? `Đã trả lời bình luận ${cid}.` : `Meta từ chối trả lời bình luận (HTTP ${res.status}).`;
    }

    if (toolKey === 'fb_private_reply_comment') {
      const cid = String(args.commentId || input.targetCommentId || '');
      const text = String(args.message || '');
      if (!cid || !text) return 'Thiếu commentId hoặc nội dung tin nhắn riêng.';
      const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/messages`, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient: { comment_id: cid },
          message: { text },
          access_token: pageAccessToken,
        }),
      });
      return res.ok ? `Đã gửi tin nhắn riêng từ bình luận ${cid}.` : `Meta từ chối Comment-to-Inbox (HTTP ${res.status}).`;
    }

    if (toolKey === 'fb_send_media_attachment' || toolKey === 'fb_reply_messenger') {
      const recipientId = input.targetRecipientId || '';
      if (!recipientId) return 'Phản hồi Messenger sẽ được gửi trực tiếp qua luồng hội thoại hiện tại.';
      const messageBody =
        toolKey === 'fb_send_media_attachment'
          ? {
              attachment: {
                type: /\.(pdf|docx?|xlsx?)(\?|$)/i.test(String(args.mediaUrl || '')) ? 'file' : 'image',
                payload: { url: String(args.mediaUrl || ''), is_reusable: true },
              },
            }
          : { text: String(args.message || '') };
      const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/messages`, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient: { id: recipientId },
          messaging_type: 'RESPONSE',
          message: messageBody,
          access_token: pageAccessToken,
        }),
      });
      return res.ok ? 'Đã gửi thành công qua Messenger.' : `Meta từ chối gửi Messenger (HTTP ${res.status}).`;
    }
  }

  // ==================== 7. INSTAGRAM TOOLS ====================
  if (toolKey.startsWith('ig_')) {
    const igConn = findPermittedConnection(['instagram']);
    if (!igConn) return 'Chưa có tài khoản Instagram Business nào được cấp quyền.';
    const pCfg = input.platformConfigsByConnId.get(igConn.id);
    if (toolKey === 'ig_publish_photo_post' && pCfg?.allowAutoPost === false) {
      return 'Bị chặn bởi phân quyền Canvas: Quyền đăng ảnh Instagram đang tắt.';
    }
    if (dryRun) {
      return `[Mô phỏng] Thực thi ${toolKey} trên Instagram (${igConn.accountLabel}): ${JSON.stringify(args)}.`;
    }
    const stored = await getStoredConnectionWithTokens({
      userId: input.user.id,
      connectionId: igConn.id,
    });
    const tokens = decryptTokenPayload(stored?.encryptedTokens) || {};
    const igUserId = (typeof tokens.igUserId === 'string' && tokens.igUserId) || igConn.providerAccountId || '';
    const igToken =
      (typeof tokens.igAccessToken === 'string' && tokens.igAccessToken) ||
      (typeof tokens.pageAccessToken === 'string' ? tokens.pageAccessToken : '');
    if (!igUserId || !igToken) return 'Instagram thiếu Access Token.';

    if (toolKey === 'ig_get_recent_media') {
      const limit = Math.max(1, Math.min(12, Number(args.limit) || 5));
      const res = await fetch(
        `https://${tokens.apiHost === 'graph.instagram.com' ? 'graph.instagram.com' : 'graph.facebook.com'}/v21.0/${encodeURIComponent(igUserId)}/media?fields=id,caption,media_type,permalink,timestamp&limit=${limit}&access_token=${encodeURIComponent(igToken)}`,
        { signal: AbortSignal.timeout(8_000) }
      );
      const j = await res.json().catch(() => ({}));
      return res.ok ? JSON.stringify(j.data || []).slice(0, 1400) : `Instagram API lỗi (HTTP ${res.status}).`;
    }

    if (toolKey === 'ig_publish_photo_post') {
      const imageUrl = String(args.imageUrl || '').trim();
      const caption = String(args.caption || '');
      if (!imageUrl) return 'Thiếu imageUrl để đăng lên Instagram.';
      const igHost = tokens.apiHost === 'graph.instagram.com' ? 'graph.instagram.com' : 'graph.facebook.com';
      const createRes = await fetch(`https://${igHost}/v21.0/${encodeURIComponent(igUserId)}/media`, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ image_url: imageUrl, caption, access_token: igToken }),
      });
      const createJson = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !createJson.id) {
        return `Instagram từ chối tạo container ảnh: ${createJson?.error?.message || createRes.status}`;
      }
      const pubRes = await fetch(`https://${igHost}/v21.0/${encodeURIComponent(igUserId)}/media_publish`, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ creation_id: String(createJson.id), access_token: igToken }),
      });
      const pubJson = await pubRes.json().catch(() => ({}));
      return pubRes.ok
        ? `Đã đăng ảnh thành công lên Instagram (Media ID: ${pubJson.id}).`
        : `Instagram từ chối xuất bản bài viết: ${pubJson?.error?.message || pubRes.status}`;
    }

    if (toolKey === 'ig_reply_comment' || toolKey === 'ig_comment_to_dm') {
      const cid = input.targetCommentId || '';
      const msg = String(args.message || '');
      if (!cid || !msg) return 'Thiếu commentId Instagram để thực thi.';
      const igHost = tokens.apiHost === 'graph.instagram.com' ? 'graph.instagram.com' : 'graph.facebook.com';
      if (toolKey === 'ig_reply_comment') {
        const res = await fetch(`https://${igHost}/v21.0/${encodeURIComponent(cid)}/replies`, {
          method: 'POST',
          signal: AbortSignal.timeout(8_000),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ message: msg, access_token: igToken }),
        });
        return res.ok ? `Đã trả lời bình luận Instagram ${cid}.` : `Instagram từ chối trả lời bình luận (HTTP ${res.status}).`;
      }
      const res = await fetch(`https://${igHost}/v21.0/${encodeURIComponent(igUserId)}/messages`, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient: { comment_id: cid },
          message: { text: msg },
          access_token: igToken,
        }),
      });
      return res.ok ? `Đã gửi Instagram Comment-to-DM cho bình luận ${cid}.` : `Instagram từ chối gửi DM (HTTP ${res.status}).`;
    }

    if (toolKey === 'ig_reply_dm') {
      const rid = input.targetRecipientId || '';
      if (!rid) return 'Phản hồi Instagram DM sẽ được gửi trực tiếp qua luồng hội thoại hiện tại.';
      const igHost = tokens.apiHost === 'graph.instagram.com' ? 'graph.instagram.com' : 'graph.facebook.com';
      const res = await fetch(`https://${igHost}/v21.0/${encodeURIComponent(igUserId)}/messages`, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient: { id: rid },
          message: { text: String(args.message || '') },
          access_token: igToken,
        }),
      });
      return res.ok ? 'Đã gửi tin nhắn Instagram DM.' : `Instagram từ chối gửi DM (HTTP ${res.status}).`;
    }
  }

  // ==================== 8. ZALO OA TOOLS ====================
  if (toolKey.startsWith('zalo_')) {
    const zaloConn = findPermittedConnection(['zalo']);
    if (!zaloConn) return 'Chưa có Zalo Official Account nào được cấp quyền.';
    if (dryRun) {
      return `[Mô phỏng] Thực thi ${toolKey} trên Zalo OA (${zaloConn.accountLabel}): ${JSON.stringify(args)}.`;
    }
    const stored = await getStoredConnectionWithTokens({
      userId: input.user.id,
      connectionId: zaloConn.id,
    });
    const tokens = decryptTokenPayload(stored?.encryptedTokens) || {};
    if (typeof tokens.accessToken !== 'string' || !tokens.accessToken) {
      return 'Zalo OA thiếu OAuth token.';
    }

    if (toolKey === 'zalo_get_follower_profile') {
      const uid = String(args.userId || input.targetRecipientId || '');
      if (!uid) return 'Thiếu Zalo userId để tra cứu hồ sơ.';
      const res = await callZaloOaApi({
        url: `https://openapi.zalo.me/v3.0/oa/user/detail?data=${encodeURIComponent(JSON.stringify({ user_id: uid }))}`,
        method: 'GET',
        connectionId: zaloConn.id,
        tokenBundle: tokens,
      });
      return res.ok ? JSON.stringify(res.data || {}).slice(0, 1000) : `Zalo API lỗi: ${res.message}`;
    }

    if (toolKey === 'zalo_tag_follower') {
      const uid = input.targetRecipientId || '';
      const tagName = String(args.tagName || '').trim();
      if (!uid || !tagName) return 'Thiếu userId hoặc tên thẻ để gắn nhãn Zalo OA.';
      const res = await callZaloOaApi({
        url: 'https://openapi.zalo.me/v2.0/oa/tag/tagfollower',
        method: 'POST',
        body: { user_id: uid, tag_name: tagName },
        connectionId: zaloConn.id,
        tokenBundle: tokens,
      });
      return res.ok ? `Đã gắn thẻ "${tagName}" cho khách hàng trên Zalo OA.` : `Zalo từ chối gắn thẻ: ${res.message}`;
    }

    if (toolKey === 'zalo_reply_cs_message' || toolKey === 'zalo_send_media_file') {
      const uid = input.targetRecipientId || '';
      if (!uid) return 'Phản hồi Zalo OA sẽ được gửi trực tiếp qua luồng hội thoại hiện tại.';
      const text =
        toolKey === 'zalo_send_media_file'
          ? `${String(args.caption || 'Tài liệu đính kèm')}: ${String(args.fileUrl || '')}`
          : String(args.message || '');
      const res = await sendZaloCustomerMessage({
        connectionId: zaloConn.id,
        tokenBundle: tokens,
        userId: uid,
        text,
      });
      return res.ok ? 'Đã gửi tin nhắn Zalo OA thành công.' : `Zalo từ chối gửi tin: ${res.message}`;
    }
  }

  return `Công cụ "${toolKey}" chưa có kết nối hoặc tham số đích phù hợp để thực thi.`;
}
