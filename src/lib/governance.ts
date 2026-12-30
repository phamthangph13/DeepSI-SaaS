import type { AgentRole, DepartmentId } from '@/data/agents';
import type { ToolExecutionMode } from '@/lib/agentTools';
import { getDefaultToolKeysForAgent } from '@/lib/agentTools';
import type { KnowledgeDoc } from '@/lib/saasStore';

export type OperatingSchedule = '24-7' | 'after-hours' | 'business-hours';
export type ApprovalMode = 'auto' | 'draft-approval';
export type AgentAutonomyMode = 'autonomous' | 'confirm-risky' | 'draft-only';
export type AgentChannelAccessLevel = 'none' | 'read' | 'reply' | 'full';
export type ScheduleFrequency = 'once' | 'daily' | 'weekly' | 'interval';
export type ScheduledTaskType =
  | 'auto_post'
  | 'lead_followup'
  | 'inventory_check'
  | 'periodic_report'
  | 'debt_reminder'
  | 'custom';

export interface PlatformPermissionSpec {
  key: string;
  label: string;
  description: string;
  defaultEnabled: boolean;
  riskLevel: 'low' | 'medium' | 'high';
}

export interface PlatformDataPolicy {
  docAccessMode: 'all-active' | 'selected';
  allowedDocIds: string[];
  maskPiiInLogs: boolean;
  autoCaptureCrm: boolean;
  retentionDays: 30 | 90 | 365;
}

export interface AgentActionPermission {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
}

export interface AgentForbiddenRule {
  id: string;
  label: string;
  enabled: boolean;
  isSystem?: boolean;
}

export interface ChannelDocOverride {
  mode: 'inherit' | 'custom';
  allowedDocIds: string[];
  deniedDocIds: string[];
}

export interface WorkflowAgentNodeConfig {
  profileMode?: 'inherit' | 'custom';
  useDefaultProfile?: boolean;
  customProfileDocIds?: string[];
  docAccessMode?: 'inherit' | 'custom';
  allowedDocIds?: string[];
  deniedDocIds?: string[];
  toolsMode?: 'inherit' | 'custom';
  enabledToolKeys?: string[];
  toolExecutionModes?: Record<string, ToolExecutionMode>;
  toolAssetBindings?: Record<string, string[]>;
  channelsMode?: 'inherit' | 'custom';
  allowedConnectionIds?: string[];
  deniedConnectionIds?: string[];
  autonomyMode?: 'inherit' | AgentAutonomyMode;
  extraInstruction?: string;
}

export function getNodeOverrideLabels(cfg?: WorkflowAgentNodeConfig | null): string[] {
  if (!cfg) return [];
  const labels: string[] = [];
  if (
    cfg.profileMode === 'custom' ||
    typeof cfg.useDefaultProfile === 'boolean' ||
    (Array.isArray(cfg.customProfileDocIds) && cfg.customProfileDocIds.length > 0) ||
    Boolean(cfg.extraInstruction?.trim())
  ) {
    labels.push('Hồ sơ .md');
  }
  if (
    cfg.docAccessMode === 'custom' ||
    (Array.isArray(cfg.deniedDocIds) && cfg.deniedDocIds.length > 0)
  ) {
    labels.push('SOP');
  }
  if (
    cfg.toolsMode === 'custom' ||
    (Array.isArray(cfg.enabledToolKeys) && cfg.enabledToolKeys.length > 0) ||
    (cfg.toolExecutionModes && Object.keys(cfg.toolExecutionModes).length > 0)
  ) {
    labels.push('Tools');
  }
  if (
    cfg.channelsMode === 'custom' ||
    (Array.isArray(cfg.allowedConnectionIds) && cfg.allowedConnectionIds.length > 0) ||
    (Array.isArray(cfg.deniedConnectionIds) && cfg.deniedConnectionIds.length > 0)
  ) {
    labels.push('Kênh');
  }
  if (cfg.autonomyMode && cfg.autonomyMode !== 'inherit') {
    labels.push(
      cfg.autonomyMode === 'draft-only'
        ? 'Chỉ nháp'
        : cfg.autonomyMode === 'confirm-risky'
          ? 'Hỏi duyệt'
          : 'Tự chạy'
    );
  }
  return labels;
}

export interface AllowedSpreadsheetRule {
  spreadsheetId: string;
  spreadsheetName: string;
  sheetTitles?: string[];
  sheetTitle?: string;
  access: 'read' | 'read-write';
}

export function getEffectiveSpreadsheetTabs(rule: AllowedSpreadsheetRule): string[] {
  if (Array.isArray(rule.sheetTitles) && rule.sheetTitles.length > 0) {
    return Array.from(new Set(rule.sheetTitles.map((t) => t.trim()).filter(Boolean)));
  }
  if (typeof rule.sheetTitle === 'string' && rule.sheetTitle.trim()) {
    return [rule.sheetTitle.trim()];
  }
  return [];
}

export interface AllowedDriveResourceRule {
  fileId: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
}

export interface WorkflowPlatformNodeConfig {
  // Google Sheets: chỉ cho AI can thiệp đúng các file/tab này
  sheetsAccessMode?: 'all' | 'selected';
  allowedSpreadsheets?: AllowedSpreadsheetRule[];

  // Google Drive: chỉ cho AI tìm & đọc đúng các thư mục / file PDF / Catalog này
  driveAccessMode?: 'all' | 'selected';
  allowedDriveFiles?: AllowedDriveResourceRule[];

  // Gmail: giới hạn thư mục đọc, lọc người gửi, và quyền gửi thư
  gmailAllowedFolders?: ('INBOX' | 'STARRED' | 'SENT' | 'ALL')[];
  gmailSendMode?: 'read-only' | 'draft-only' | 'auto-send';
  gmailSenderFilter?: string;

  // Telegram: chọn đúng Chat ID / Group ID đích để nhận đơn & thẻ duyệt
  telegramTargetChatIds?: Array<{ chatId: string; title: string }>;
  telegramAllowWorkflowCmd?: boolean;

  // Facebook / Instagram / Zalo: override quyền tương tác ngay trong Template này
  allowReplyDm?: boolean;
  allowReplyComment?: boolean;
  allowCommentToDm?: boolean;
  allowAutoPost?: boolean;
  approvalMode?: 'inherit' | 'auto' | 'draft-approval';

  // TikTok Shop: quyền tra sản phẩm & đơn hàng
  allowLookupProducts?: boolean;
  allowLookupOrders?: boolean;

  // Tài liệu SOP riêng cho kênh này trong Template
  channelDocAccessMode?: 'inherit' | 'selected';
  channelAllowedDocIds?: string[];
}

export interface WorkflowEdgeCondition {
  id: string;
  type: 'intent' | 'keyword' | 'event' | 'always';
  value: string;
}

export interface AgentPolicyDoc {
  userId: string;
  agentId: string;
  allowedActions: AgentActionPermission[];
  forbiddenRules: AgentForbiddenRule[];
  autonomyMode: AgentAutonomyMode;
  useDefaultProfile?: boolean;
  customProfileDocIds?: string[];
  customPersonaNote: string;
  channelAccess: Record<string, AgentChannelAccessLevel>;
  docAccessMode: 'all-active' | 'selected';
  allowedDocIds: string[];
  deniedDocIds?: string[];
  channelDocOverrides?: Record<string, ChannelDocOverride>;
  enabledToolKeys?: string[];
  toolExecutionModes?: Record<string, ToolExecutionMode>;
  toolAssetBindings?: Record<string, string[]>;
  sensitiveAccess: {
    financePricing: boolean;
    hrSalary: boolean;
    debtAccounting: boolean;
  };
  updatedAt: string;
}

/**
 * 3-Tier Document RBAC resolver — DENY ALWAYS WINS.
 */
export function resolveEffectiveDocs(input: {
  allDocs: KnowledgeDoc[];
  connectionId?: string;
  templateDocScopeMode?: 'all-active' | 'selected';
  templateAllowedDocIds?: string[];
  channelDocAccessMode?: 'all-active' | 'selected';
  channelAllowedDocIds?: string[];
  agentPolicy?: AgentPolicyDoc | null;
  nodeConfig?: WorkflowAgentNodeConfig;
}): {
  permittedDocs: KnowledgeDoc[];
  deniedDocs: KnowledgeDoc[];
  customProfileDocs: KnowledgeDoc[];
} {
  const activeKnowledge = input.allDocs.filter(
    (d) => d.active !== false && d.kind !== 'agent-custom'
  );
  const allCustomDocs = input.allDocs.filter(
    (d) => d.active !== false && d.kind === 'agent-custom'
  );

  // Tier 1: Channel / Template ceiling
  let pool = activeKnowledge;
  if (input.templateDocScopeMode === 'selected') {
    const allow = new Set(input.templateAllowedDocIds || []);
    pool = pool.filter((d) => allow.has(d.id));
  } else if (input.channelDocAccessMode === 'selected') {
    const allow = new Set(input.channelAllowedDocIds || []);
    pool = pool.filter((d) => allow.has(d.id));
  }

  // Tier 2: Agent Policy + per-channel pair override (Deny Always Wins)
  const denySet = new Set<string>(input.agentPolicy?.deniedDocIds || []);
  const pairOverride =
    input.connectionId && input.agentPolicy?.channelDocOverrides?.[input.connectionId];
  if (pairOverride && pairOverride.mode === 'custom') {
    for (const id of pairOverride.deniedDocIds || []) denySet.add(id);
    if (Array.isArray(pairOverride.allowedDocIds) && pairOverride.allowedDocIds.length > 0) {
      const allow = new Set(pairOverride.allowedDocIds);
      pool = pool.filter((d) => allow.has(d.id));
    }
  } else if (input.agentPolicy?.docAccessMode === 'selected') {
    const allow = new Set(input.agentPolicy.allowedDocIds || []);
    pool = pool.filter((d) => allow.has(d.id));
  }

  // Tier 3: Node-level Canvas override
  if (input.nodeConfig) {
    for (const id of input.nodeConfig.deniedDocIds || []) denySet.add(id);
    if (input.nodeConfig.docAccessMode === 'custom') {
      const allow = new Set(input.nodeConfig.allowedDocIds || []);
      pool = pool.filter((d) => allow.has(d.id));
    }
  }

  const permittedDocs = pool.filter((d) => !denySet.has(d.id));
  const deniedDocs = activeKnowledge.filter((d) => denySet.has(d.id));

  const hasCustomProfileOverride =
    input.nodeConfig?.profileMode === 'custom' ||
    (Array.isArray(input.nodeConfig?.customProfileDocIds) &&
      input.nodeConfig!.customProfileDocIds!.length > 0);
  const customIds = hasCustomProfileOverride
    ? input.nodeConfig?.customProfileDocIds || []
    : input.agentPolicy?.customProfileDocIds || [];
  const customMap = new Map(allCustomDocs.map((d) => [d.id, d]));
  const customProfileDocs = customIds
    .map((id) => customMap.get(id))
    .filter((d): d is KnowledgeDoc => Boolean(d));

  return { permittedDocs, deniedDocs, customProfileDocs };
}

export interface AgentScheduledTask {
  id: string;
  userId: string;
  agentId: string;
  connectionId?: string;
  title: string;
  taskType: ScheduledTaskType;
  prompt: string;
  scheduleType: ScheduleFrequency;
  timeOfDay: string; // HH:mm in Asia/Ho_Chi_Minh
  daysOfWeek?: number[]; // 0=CN, 1=T2 ... 6=T7
  runAtDate?: string; // YYYY-MM-DD (for 'once')
  intervalHours?: number; // 1, 2, 4, 6, 12 (for 'interval')
  timezone: 'Asia/Ho_Chi_Minh';
  requireApproval: boolean;
  enabled: boolean;
  lastRunAt?: string;
  lastStatus?: 'success' | 'draft_pending' | 'failed';
  lastOutput?: string;
  nextRunAt?: string;
  runCount: number;
  createdAt: string;
  updatedAt: string;
}

export const SCHEDULED_TASK_TYPE_LABELS: Record<ScheduledTaskType, string> = {
  auto_post: 'Soạn & đăng bài Fanpage tự động',
  lead_followup: 'Bám đuổi khách hỏi chưa chốt',
  inventory_check: 'Kiểm tra tồn kho & cảnh báo nhập hàng',
  periodic_report: 'Tổng hợp báo cáo kinh doanh định kỳ',
  debt_reminder: 'Nhắc lịch hẹn / công nợ đến hạn',
  custom: 'Tác vụ tùy chỉnh theo hướng dẫn',
};

export const CHANNEL_ACCESS_LABELS: Record<AgentChannelAccessLevel, string> = {
  none: 'Không truy cập',
  read: 'Chỉ đọc dữ liệu',
  reply: 'Đọc & Phản hồi khách',
  full: 'Toàn quyền vận hành',
};

export function detectPlatformFamily(slugOrName: string): string {
  const s = slugOrName.toLowerCase();
  if (s.includes('facebook') || s.includes('fanpage') || s.includes('messenger')) return 'facebook';
  if (s.includes('tiktok')) return 'tiktok-shop';
  if (s.includes('shopee')) return 'shopee';
  if (s.includes('zalo')) return 'zalo';
  if (s.includes('telegram') || s.includes('tg')) return 'telegram';
  if (s.includes('sheet')) return 'google-sheets';
  if (s.includes('gmail') || s.includes('mail')) return 'google-mail';
  if (s.includes('instagram')) return 'instagram';
  if (s.includes('widget') || s.includes('website') || s.includes('livechat')) return 'website-widget';
  return 'generic';
}

export function getPlatformPermissionSpecs(slugOrName: string): PlatformPermissionSpec[] {
  const family = detectPlatformFamily(slugOrName);
  switch (family) {
    case 'facebook':
    case 'telegram':
      if (family === 'telegram') {
        return [
          {
            key: 'auto_reply_dm',
            label: 'Tự động trả lời tin nhắn khách hàng trên Bot/Group Telegram 24/7',
            description: 'AI tự động phản hồi tin nhắn theo tài liệu SOP đã cấp phép.',
            defaultEnabled: true,
            riskLevel: 'low',
          },
          {
            key: 'telegram_workflow_builder',
            label: 'Cho phép tạo & điều khiển Agent Workflow ngay qua Telegram',
            description: 'Gõ /create, /workflows hoặc nhắn tự nhiên trên Telegram để tạo & bật/tắt sơ đồ Agent.',
            defaultEnabled: true,
            riskLevel: 'medium',
          },
          {
            key: 'notify_group_orders',
            label: 'Bắn thông báo đơn hàng / cảnh báo về Group Telegram nội bộ',
            description: 'Tự gửi tóm tắt đơn chốt, khách VIP hoặc ca cần xử lý vào nhóm.',
            defaultEnabled: true,
            riskLevel: 'low',
          },
        ];
      }
      return [
        {
          key: 'auto_reply_messenger',
          label: 'Tự động trả lời tin nhắn Messenger 24/7',
          description: 'AI tự động phản hồi inbox khách hàng theo tài liệu SOP đã cấp phép.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'auto_reply_comment',
          label: 'Tự động trả lời bình luận dưới bài viết',
          description: 'Phản hồi bình luận hỏi giá/tư vấn công khai và mời khách inbox.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'auto_post_feed',
          label: 'Đăng bài trực tiếp lên bảng tin Fanpage',
          description: 'Cho phép AI đăng bài theo lịch hẹn hoặc từ khung soạn bài.',
          defaultEnabled: true,
          riskLevel: 'medium',
        },
        {
          key: 'read_inbox_crm',
          label: 'Trích xuất SĐT & nhu cầu vào sổ khách hàng (CRM)',
          description: 'Tự rút tên, SĐT và sản phẩm khách hỏi từ hội thoại.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'escalate_complaints',
          label: 'Giữ ca khiếu nại / hoàn tiền cho quản lý duyệt',
          description: 'Khi khách khiếu nại hoặc đòi hoàn tiền, AI chỉ ghi nhận và không tự cam kết đền bù.',
          defaultEnabled: true,
          riskLevel: 'high',
        },
      ];
    case 'tiktok-shop':
    case 'shopee':
      return [
        {
          key: 'read_orders',
          label: 'Đọc trạng thái đơn hàng & giao vận',
          description: 'Theo dõi đơn mới, đơn chờ xác nhận và phát hiện đơn giao chậm.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'sync_inventory_alert',
          label: 'Theo dõi tồn kho & cảnh báo sắp hết hàng',
          description: 'Đọc số lượng SKU tồn và nhắc nhập hàng trước khi hết.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'auto_reply_buyer_chat',
          label: 'Trả lời tin nhắn khách mua trên sàn',
          description: 'Phản hồi câu hỏi về size, bảo hành, thời gian giao hàng.',
          defaultEnabled: true,
          riskLevel: 'medium',
        },
        {
          key: 'modify_product_stock',
          label: 'Cập nhật tồn kho / giá sản phẩm',
          description: 'Tắt mặc định để đảm bảo an toàn; chỉ bật khi muốn AI đồng bộ kho tự động.',
          defaultEnabled: false,
          riskLevel: 'high',
        },
      ];
    case 'instagram':
      return [
        {
          key: 'auto_reply_dm',
          label: 'Tự động trả lời tin nhắn DM Instagram 24/7',
          description: 'Phản hồi tin nhắn trực tiếp và Story reply trong cửa sổ 24 giờ theo SOP.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'auto_reply_comment',
          label: 'Tự động trả lời bình luận công khai dưới bài viết / Reels',
          description: 'Trả lời lịch sự các bình luận hỏi giá/thông tin sản phẩm.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'comment_to_dm',
          label: 'Tự động nhắn inbox riêng khi khách bình luận (Comment-to-DM)',
          description: 'Gửi Private Reply qua DM trong vòng 7 ngày kể từ lúc khách bình luận.',
          defaultEnabled: true,
          riskLevel: 'medium',
        },
        {
          key: 'auto_post_media',
          label: 'Đăng ảnh / Reels trực tiếp lên Instagram',
          description: 'Cho phép AI đăng bài kèm ảnh/video công khai theo lịch hoặc thủ công.',
          defaultEnabled: true,
          riskLevel: 'medium',
        },
        {
          key: 'capture_leads',
          label: 'Trích xuất SĐT & nhu cầu khách hàng vào CRM',
          description: 'Tự động gom thông tin khách quan tâm từ DM và bình luận.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
      ];
    case 'zalo':
    case 'website-widget':
      return [
        {
          key: 'auto_reply_chat',
          label: 'Tự động trả lời tin nhắn khách hàng 24/7',
          description: 'Trả lời nhanh theo bảng giá, chính sách và SOP đang kích hoạt.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'capture_leads',
          label: 'Ghi nhận thông tin liên hệ (Lead) vào CRM',
          description: 'Tự động lưu SĐT, nhu cầu và sản phẩm khách quan tâm.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'send_followup',
          label: 'Nhắn bám đuổi khách đã hỏi chưa chốt',
          description: 'Gửi tin nhắc lịch sự sau khoảng thời gian khách chưa phản hồi.',
          defaultEnabled: false,
          riskLevel: 'medium',
        },
      ];
    case 'google-sheets':
      return [
        {
          key: 'read_sheet_data',
          label: 'Đọc bảng giá, tồn kho & sổ công nợ từ Google Sheets',
          description: 'Cho phép nhân sự AI đọc dữ liệu mới nhất để báo cáo & trả lời khách.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'append_crm_rows',
          label: 'Tự động ghi thêm dòng đơn hàng / khách hàng mới',
          description: 'Chỉ thêm dòng mới vào cuối bảng, không ghi đè dữ liệu cũ.',
          defaultEnabled: true,
          riskLevel: 'medium',
        },
        {
          key: 'delete_or_overwrite_rows',
          label: 'Chỉnh sửa / xóa dòng dữ liệu cũ',
          description: 'Tắt mặc định để chống mất dữ liệu kế toán hoặc sổ khách hàng.',
          defaultEnabled: false,
          riskLevel: 'high',
        },
      ];
    case 'google-mail':
      return [
        {
          key: 'read_inbox_cv',
          label: 'Đọc email khách hàng & CV ứng viên gửi đến',
          description: 'Phân loại hộp thư, tóm tắt hồ sơ ứng viên và nhắc việc quan trọng.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'draft_replies',
          label: 'Soạn sẵn email phản hồi / lịch hẹn phỏng vấn',
          description: 'Chuẩn bị sẵn nội dung email đúng mẫu doanh nghiệp.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'send_email_directly',
          label: 'Gửi email trực tiếp ra bên ngoài không cần duyệt',
          description: 'Tắt mặc định nếu bạn muốn rà soát nội dung trước khi gửi.',
          defaultEnabled: false,
          riskLevel: 'high',
        },
      ];
    default:
      return [
        {
          key: 'read_events',
          label: 'Đọc sự kiện & dữ liệu từ Webhook',
          description: 'Nhận dữ liệu thời gian thực gửi về từ hệ thống ngoài.',
          defaultEnabled: true,
          riskLevel: 'low',
        },
        {
          key: 'auto_respond',
          label: 'Tự động gửi phản hồi hai chiều qua API',
          description: 'Cho phép AI phản hồi hoặc cập nhật trạng thái ngược lại hệ thống nguồn.',
          defaultEnabled: true,
          riskLevel: 'medium',
        },
      ];
  }
}

export function buildDefaultChannelPermissions(slugOrName: string): Record<string, boolean> {
  const specs = getPlatformPermissionSpecs(slugOrName);
  const out: Record<string, boolean> = {};
  for (const s of specs) {
    out[s.key] = s.defaultEnabled;
  }
  return out;
}

export function buildDefaultDataPolicy(): PlatformDataPolicy {
  return {
    docAccessMode: 'all-active',
    allowedDocIds: [],
    maskPiiInLogs: true,
    autoCaptureCrm: true,
    retentionDays: 90,
  };
}

export function buildDefaultAgentPolicy(
  userId: string,
  agent: Pick<AgentRole, 'id' | 'department' | 'tasks' | 'humanApprovalNote'>,
  existingAssignedConnectionIds: string[] = []
): AgentPolicyDoc {
  const allowedActions: AgentActionPermission[] = (agent.tasks || []).map((task, idx) => ({
    key: `task_${idx + 1}`,
    label: task,
    description: 'Đầu việc tiêu chuẩn thuộc phạm vi chức năng của vị trí này.',
    enabled: true,
  }));

  const deptGuardrails: Record<DepartmentId, string[]> = {
    'sales-cskh': [
      'Không tự ý giảm giá, tặng quà hoặc cam kết ưu đãi ngoài bảng giá SOP.',
      'Không tự ý duyệt hoàn tiền, hủy đơn hoặc đền bù khiếu nại khi chưa có quản lý xác nhận.',
      'Không tiết lộ thông tin cá nhân hoặc lịch sử mua hàng của khách này cho khách khác.',
    ],
    marketing: [
      'Không đăng nội dung cam kết sai sự thật, công kích đối thủ hoặc vi phạm chính sách quảng cáo.',
      'Không tự ý chạy ngân sách quảng cáo trả phí khi chưa được chủ phê duyệt.',
      'Không spam tin nhắn bám đuổi quá tần suất cho phép.',
    ],
    data: [
      'Không tự ý xóa, ghi đè hoặc xuất dữ liệu khách hàng ra bên ngoài hệ thống.',
      'Không tự bịa số liệu báo cáo khi dữ liệu gốc chưa đầy đủ.',
    ],
    hr: [
      'Không tự ý ra quyết định tuyển dụng, từ chối chính thức, kỷ luật hoặc sa thải nhân sự.',
      'Không tiết lộ mức lương, thưởng hoặc hồ sơ cá nhân của nhân viên cho người không có thẩm quyền.',
    ],
    'ops-finance': [
      'Không thay mặt kế toán ký duyệt chứng từ, lệnh chuyển khoản hoặc chốt công nợ cuối cùng.',
      'Không tự ý thay đổi giá bán niêm yết hoặc tạo đơn nhập hàng chưa qua phê duyệt.',
    ],
    executive: [
      'Không thay mặt Giám đốc/Chủ doanh nghiệp ký kết hợp đồng hay gửi cam kết pháp lý ra bên ngoài.',
      'Chỉ tóm tắt, nhắc việc và soạn nháp văn bản để lãnh đạo phê duyệt cuối.',
    ],
    custom: [
      'Không thực hiện các thao tác liên quan đến tiền bạc, hoàn tiền hoặc xóa dữ liệu khi chưa được duyệt.',
      'Luôn tuân thủ nghiêm ngặt tài liệu SOP được cấp quyền cho vị trí này.',
    ],
  };

  const baseRules = deptGuardrails[agent.department] || deptGuardrails.custom;
  const forbiddenRules: AgentForbiddenRule[] = baseRules.map((label, idx) => ({
    id: `sys_${idx + 1}`,
    label,
    enabled: true,
    isSystem: true,
  }));

  if (agent.humanApprovalNote) {
    forbiddenRules.push({
      id: 'sys_human_boundary',
      label: agent.humanApprovalNote,
      enabled: true,
      isSystem: true,
    });
  }

  const channelAccess: Record<string, AgentChannelAccessLevel> = {};
  for (const cid of existingAssignedConnectionIds) {
    channelAccess[cid] = 'reply';
  }

  return {
    userId,
    agentId: agent.id,
    allowedActions,
    forbiddenRules,
    autonomyMode:
      agent.department === 'hr' || agent.department === 'ops-finance'
        ? 'confirm-risky'
        : 'autonomous',
    useDefaultProfile: true,
    customProfileDocIds: [],
    customPersonaNote: '',
    channelAccess,
    docAccessMode: 'all-active',
    allowedDocIds: [],
    deniedDocIds: [],
    channelDocOverrides: {},
    enabledToolKeys: getDefaultToolKeysForAgent(agent.id),
    toolExecutionModes: {},
    toolAssetBindings: {},
    sensitiveAccess: {
      financePricing: agent.department === 'ops-finance' || agent.department === 'executive',
      hrSalary: agent.department === 'hr' || agent.department === 'executive',
      debtAccounting: agent.department === 'ops-finance' || agent.department === 'executive',
    },
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Checks if current time in Asia/Ho_Chi_Minh (UTC+7) falls within the chosen operating schedule.
 */
export function isWithinOperatingSchedule(schedule?: OperatingSchedule, now = new Date()): boolean {
  if (!schedule || schedule === '24-7') return true;
  const vnTime = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const hour = vnTime.getUTCHours();
  const isBusinessHours = hour >= 8 && hour < 18;
  if (schedule === 'business-hours') return isBusinessHours;
  if (schedule === 'after-hours') return !isBusinessHours;
  return true;
}

/**
 * Masks Vietnamese phone numbers and 12-digit ID numbers when PII masking is enabled.
 */
export function maskSensitivePii(text: string): string {
  if (!text) return text;
  // Mask 12-digit CCCD first
  let masked = text.replace(/\b(\d{3})\d{6}(\d{3})\b/g, '$1******$2');
  // Mask 10-digit VN phone numbers (0xxxxxxxxx or +84xxxxxxxxx)
  masked = masked.replace(/(?:\+84|0)(\d{2})\d{4}(\d{3})\b/g, '0$1****$2');
  return masked;
}

/**
 * Computes next run ISO timestamp (UTC) based on Asia/Ho_Chi_Minh (UTC+7) schedule config.
 */
export function computeNextRunAt(
  task: Pick<
    AgentScheduledTask,
    'scheduleType' | 'timeOfDay' | 'daysOfWeek' | 'runAtDate' | 'intervalHours' | 'enabled'
  >,
  fromDate = new Date()
): string | undefined {
  if (!task.enabled) return undefined;

  const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
  const [rawH, rawM] = (task.timeOfDay || '09:00').split(':').map((n) => Number(n));
  const hour = Number.isFinite(rawH) ? Math.min(23, Math.max(0, rawH)) : 9;
  const minute = Number.isFinite(rawM) ? Math.min(59, Math.max(0, rawM)) : 0;

  if (task.scheduleType === 'interval') {
    const hrs = Math.max(1, Math.min(24, Number(task.intervalHours) || 4));
    return new Date(fromDate.getTime() + hrs * 60 * 60 * 1000).toISOString();
  }

  if (task.scheduleType === 'once') {
    if (!task.runAtDate) return undefined;
    const [y, m, d] = task.runAtDate.split('-').map(Number);
    if (!y || !m || !d) return undefined;
    const targetUtcMs = Date.UTC(y, m - 1, d, hour, minute, 0) - VN_OFFSET_MS;
    if (targetUtcMs <= fromDate.getTime()) return undefined;
    return new Date(targetUtcMs).toISOString();
  }

  const vnNow = new Date(fromDate.getTime() + VN_OFFSET_MS);
  const startYear = vnNow.getUTCFullYear();
  const startMonth = vnNow.getUTCMonth();
  const startDay = vnNow.getUTCDate();

  if (task.scheduleType === 'daily') {
    let candidateUtcMs = Date.UTC(startYear, startMonth, startDay, hour, minute, 0) - VN_OFFSET_MS;
    if (candidateUtcMs <= fromDate.getTime()) {
      candidateUtcMs += 24 * 60 * 60 * 1000;
    }
    return new Date(candidateUtcMs).toISOString();
  }

  // Weekly
  const validDays =
    Array.isArray(task.daysOfWeek) && task.daysOfWeek.length > 0 ? task.daysOfWeek : [1, 3, 5];
  for (let offset = 0; offset <= 7; offset++) {
    const candidateVnMs = Date.UTC(startYear, startMonth, startDay + offset, hour, minute, 0);
    const candidateUtcMs = candidateVnMs - VN_OFFSET_MS;
    if (candidateUtcMs <= fromDate.getTime()) continue;
    const vnDayOfWeek = new Date(candidateVnMs).getUTCDay();
    if (validDays.includes(vnDayOfWeek)) {
      return new Date(candidateUtcMs).toISOString();
    }
  }
  return undefined;
}
