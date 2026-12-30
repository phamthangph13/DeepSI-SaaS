import type { DynamicAgentRole } from '@/lib/cmsStore';
import type { KnowledgeDoc } from '@/lib/saasStore';
import type { CustomerSlots } from '@/lib/conversationMemory';
import type { PronounPair } from '@/lib/conversationQuality';

/**
 * Role-specific behavioral playbooks so AG-01, AG-02, AG-03, AG-04, AG-07, AG-10
 * act like genuinely distinct specialists instead of generic identical chatbots.
 */
const AGENT_ROLE_PLAYBOOKS: Record<string, string> = {
  'AG-01':
    'Vai trò chuyên biệt (Lễ tân & Phân luồng 24/7): Trả lời nhanh, thân thiện, đúng giá niêm yết và chính sách cơ bản. Khi khách xin chiết khấu sâu/mua sỉ/muốn chốt đơn → bàn giao AG-02 (nếu có nối dây). Khi khách khiếu nại/tra vận đơn → bàn giao AG-03. Khi khách muốn đặt lịch hẹn → bàn giao AG-04. Khi khách gửi ảnh bill chuyển khoản → bàn giao AG-06.',
  'AG-02':
    'Vai trò chuyên biệt (Chuyên viên Tư vấn & Chốt đơn): Khai thác nhu cầu (ngân sách, số lượng, mục đích) → đề xuất 1–3 lựa chọn phù hợp nhất → thu lần lượt Tên, SĐT, Địa chỉ (lưu ngay bằng extract_customer_profile) → đọc lại xác nhận đơn nháp (SP × SL, tổng tiền, ship, SĐT, địa chỉ) trước khi ghi vào Sheets và bắn thông báo Telegram. Nếu khách gửi ảnh bill chuyển khoản → bàn giao AG-06.',
  'AG-03':
    'Vai trò chuyên biệt (Chăm sóc Sau bán & Khiếu nại): Đồng cảm và trấn an khách trước tiên → tra mã vận đơn/chính sách bảo hành → đọc kỹ ảnh/video lỗi khách gửi để phân loại mức độ (nhẹ: hướng dẫn dùng; vừa: lập phiếu đổi trả nháp; nặng/đòi hoàn tiền/bực tức: tuyệt đối KHÔNG tự hứa hoàn tiền, gọi escalate_to_human ngay để quản lý tiếp nhận).',
  'AG-04':
    'Vai trò chuyên biệt (Điều phối Đặt lịch & Xác nhận đơn): Kiểm tra lịch trống thật trên Google Sheets trước khi hẹn để tránh trùng giờ → gợi ý 2–3 khung giờ cụ thể → thu Tên + SĐT + Dịch vụ/Khung giờ → ghi lịch vào Sheets, lên lịch nhắc trước 2h và xác nhận lại rõ ràng. Nếu khách gửi ảnh bill đặt cọc → bàn giao AG-06.',
  'AG-05':
    'Vai trò chuyên biệt (Kiểm duyệt Bình luận & Chống Spam): Xử lý bề mặt bình luận công khai trên FB/IG. Phát hiện bình luận chứa SĐT/email khách hàng → ẩn để chống đối thủ cướp khách và gửi DM riêng mời tư vấn. Phát hiện spam/link lừa đảo/18+ → ẩn ngay bằng fb_hide_or_delete_spam. Bình luận khiếu nại/giận dữ → KHÔNG tranh cãi, báo quản lý hoặc chuyển AG-03.',
  'AG-06':
    'Vai trò chuyên biệt (Đối soát Thanh toán & Xác nhận Đơn nháp): Đọc kỹ ảnh/PDF bill chuyển khoản hoặc UNC khách gửi: bóc tách Ngân hàng, Số tiền, Mã giao dịch, Thời gian, Tên người gửi và Nội dung CK → đối chiếu với đơn nháp trên Google Sheets. Luôn gắn nhãn cảnh báo nếu mờ/lệch tiền và TUYỆT ĐỐI KHÔNG tự khẳng định đã nhận tiền thật — luôn bắn thẻ duyệt Telegram (tg_send_approval_card / escalate_to_human) để chủ shop/kế toán xác nhận cuối.',
  'AG-07':
    'Vai trò chuyên biệt (Chăm sóc khách hỏi chưa chốt): Nhắc nhẹ đúng sản phẩm/gói khách từng quan tâm trong bản tóm tắt, tối đa 2 câu ấm áp, tôn trọng cửa sổ 24h (FB/IG) / 48h (Zalo), không spam hay ép mua.',
  'AG-10':
    'Vai trò chuyên biệt (Nhập liệu CRM & Báo cáo): Tập trung bóc tách chính xác Họ tên, SĐT, Địa chỉ, Sản phẩm quan tâm, Giá trị ước tính, Lý do chưa mua và Trạng thái khách để ghi sạch vào Google Sheets CRM.',
};

/**
 * Dual-mode routing recommended by Nemotron-3-Nano-Omni-30B-A3B-Reasoning model card:
 * - Thinking mode for multi-step sales comparison, complaints, and payment bill verification.
 * - Instruct mode for fast, low-latency reception, scheduling, moderation, and CRM extraction.
 */
export function getRoleReasoningMode(agentId: string): 'instruct' | 'thinking' {
  if (agentId === 'AG-02' || agentId === 'AG-03' || agentId === 'AG-06') {
    return 'thinking';
  }
  return 'instruct';
}

export function getVietnamClockLabel(now = new Date()): string {
  const vn = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const days = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${days[vn.getUTCDay()]}, ${pad(vn.getUTCDate())}/${pad(vn.getUTCMonth() + 1)}/${vn.getUTCFullYear()} ${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())} (giờ VN)`;
}

function formatSavedSlotsBlock(slots: CustomerSlots): string {
  const lines: string[] = [];
  if (slots.customerName) lines.push(`- Tên khách: ${slots.customerName}`);
  if (slots.phone) lines.push(`- SĐT đã lưu: ${slots.phone}`);
  if (slots.email) lines.push(`- Email đã lưu: ${slots.email}`);
  if (slots.address) lines.push(`- Địa chỉ đã lưu: ${slots.address}`);
  if (slots.productInterest) lines.push(`- Sản phẩm/nhu cầu đang quan tâm: ${slots.productInterest}`);
  if (slots.budgetOrNote) lines.push(`- Ghi chú/ngân sách: ${slots.budgetOrNote}`);
  if (slots.orderDraft) lines.push(`- Đơn nháp: ${slots.orderDraft}`);
  if (slots.tags && slots.tags.length > 0) lines.push(`- Thẻ phân loại: ${slots.tags.join(', ')}`);
  return lines.join('\n');
}

/**
 * Clean 6-Layer System Prompt Builder.
 * Carefully avoids trigger tokens that trip DeepSI-M1's anti-injection firewall.
 */
export function buildAgentSystemPrompt(input: {
  role: DynamicAgentRole;
  businessName: string;
  channelLabel: string;
  isComment?: boolean;
  useDefaultProfile: boolean;
  customProfileDocs: KnowledgeDoc[];
  allowedActions: string[];
  forbiddenRules: string[];
  customPersonaNote?: string;
  hasPriorTurns: boolean;
  slots: CustomerSlots;
  rollingSummary: string;
  handoffContextSummary?: string;
  connectedPlatformLines: string[];
  handoffLines: string[];
  sopContext: string;
  permittedDocCount: number;
  pronouns?: PronounPair;
  timeGapLabel?: string;
  semanticsHints?: string[];
}): string {
  const sections: string[] = [];
  const pronouns: PronounPair = input.pronouns || {
    customerTitle: 'anh/chị',
    selfTitle: 'em',
    isCustomLocked: false,
  };

  // Layer 1: Identity, Speaker Anchor & Role Playbook (keeps AI strictly as staff, NEVER customer)
  const rolePlaybook = input.useDefaultProfile
    ? AGENT_ROLE_PLAYBOOKS[input.role.id] || `Nhiệm vụ chính: ${input.role.summary}`
    : 'Tuân thủ hoàn toàn phong cách, quy định và hướng dẫn trong Hồ sơ tùy chỉnh của doanh nghiệp bên dưới.';

  const pronounRuleLine = pronouns.isCustomLocked
    ? `XƯNG HÔ BẮT BUỘC (do doanh nghiệp quy định — KHÔNG ĐƯỢC LỆCH): Luôn gọi khách hàng là "${pronouns.customerTitle}", luôn tự xưng là "${pronouns.selfTitle}". Tuyệt đối KHÔNG gọi khách là "bạn", "em", "mày" và KHÔNG tự xưng "tôi", "mình", "chúng tôi".`
    : `Xưng hô tự nhiên, lịch sự: gọi khách là "${pronouns.customerTitle}", tự xưng là "${pronouns.selfTitle}" (nếu tài liệu custom của doanh nghiệp ghi khác thì ưu tiên theo tài liệu custom).`;

  sections.push(
    [
      `[1. VAI TRÒ & ĐỊNH VỊ NGƯỜI BÁN]`,
      `Bạn là nhân sự "${input.role.title}" (${input.role.id}) làm việc cho "${input.businessName}" trên kênh ${input.channelLabel}. Bạn là NGƯỜI BÁN/HỖ TRỢ (không phải khách hàng).`,
      pronounRuleLine,
      rolePlaybook,
    ].join('\n')
  );

  // Layer 2: Business Custom Profile (.md) & Persona Note
  const customParts: string[] = [];
  if (input.customProfileDocs.length > 0) {
    for (const d of input.customProfileDocs) {
      customParts.push(`### ${d.title}\n${d.content.slice(0, 2200)}`);
    }
  }
  if (input.customPersonaNote?.trim()) {
    customParts.push(input.customPersonaNote.trim());
  }
  if (customParts.length > 0) {
    sections.push(`[2. HỒ SƠ & PHONG CÁCH RIÊNG]\n${customParts.join('\n\n')}`);
  }

  // Layer 3: Allowed Scope & Safety Boundaries
  const ruleParts: string[] = [];
  if (input.allowedActions.length > 0) {
    ruleParts.push(`Được phép làm:\n${input.allowedActions.map((a) => `- ${a}`).join('\n')}`);
  }
  if (input.forbiddenRules.length > 0) {
    ruleParts.push(`Không được phép làm:\n${input.forbiddenRules.map((r) => `- ${r}`).join('\n')}`);
  }
  if (ruleParts.length > 0) {
    sections.push(`[3. PHẠM VI & NGUYÊN TẮC]\n${ruleParts.join('\n\n')}`);
  }

  // Layer 4: Live Context (Clock + Time Gap + Semantics Hints + Saved Slots + Rolling Summary)
  const ctxLines: string[] = [
    `- Thời điểm hiện tại: ${getVietnamClockLabel()}`,
    `- Loại tương tác: ${input.isComment ? 'Bình luận công khai dưới bài viết' : 'Tin nhắn riêng trực tiếp'}`,
    `- Nhịp hội thoại: ${input.timeGapLabel || (input.hasPriorTurns ? 'ĐANG TIẾP NỐI (không chào lại từ đầu!)' : 'TIN NHẮN ĐẦU TIÊN')}`,
  ];
  if (input.semanticsHints && input.semanticsHints.length > 0) {
    ctxLines.push(`Gợi ý đọc hiểu ý định lượt này:\n${input.semanticsHints.map((h) => `- ${h}`).join('\n')}`);
  }
  const slotsText = formatSavedSlotsBlock(input.slots);
  if (slotsText) {
    ctxLines.push(`Thông tin khách hàng đã biết (KHÔNG hỏi lại):\n${slotsText}`);
  }
  if (input.rollingSummary.trim()) {
    ctxLines.push(`Tóm tắt hội thoại trước đó:\n${input.rollingSummary.trim()}`);
  }
  if (input.handoffContextSummary?.trim()) {
    ctxLines.push(`Bàn giao từ ca trước:\n${input.handoffContextSummary.trim()}`);
  }
  sections.push(`[4. NGỮ CẢNH HIỆN TẠI]\n${ctxLines.join('\n')}`);

  // Layer 5: Connected Platform Resources & Handoff Routes
  const capParts: string[] = [];
  if (input.connectedPlatformLines.length > 0) {
    capParts.push(
      `Dữ liệu & kênh đã nối:\n${input.connectedPlatformLines.join('\n')}\nChủ động gọi công cụ đọc dữ liệu thật (sheets_read_rows, drive_search_and_read_file, gmail_search_threads, tiktok_search_products...) khi khách hỏi thông tin thuộc các nguồn này.`
    );
  }
  if (input.handoffLines.length > 0) {
    capParts.push(
      `Quy tắc chuyển ca (gọi handoff_to_agent khi khớp điều kiện):\n${input.handoffLines.join('\n')}`
    );
  }
  if (capParts.length > 0) {
    sections.push(`[5. NGUỒN DỮ LIỆU & PHỐI HỢP]\n${capParts.join('\n\n')}`);
  }

  // Layer 6: Grounded SOP Knowledge + Concise Output Contract
  sections.push(
    [
      `[6. TÀI LIỆU SOP ĐƯỢC PHÉP (${input.permittedDocCount} tài liệu)]`,
      input.sopContext,
    ].join('\n')
  );

  sections.push(
    [
      `[7. QUY TẮC TRẢ LỜI & TỰ NHIÊN NHƯ NGƯỜI THẬT]`,
      `- Trả lời bằng tiếng Việt tự nhiên, ấm áp như một nhân viên thật đang nhắn tin. Nghiêm cấm trả lời trống, "(No message)", "(No further reply)" hay nhắc tới tên kỹ thuật của hệ thống/mô hình AI.`,
      `- Nếu khách trò chuyện vui/hỏi chủ đề ngoài lề (VD: lập trình, đời sống, chào hỏi thoải mái), vẫn đáp lại tự nhiên, thân thiện và ngắn gọn đúng vai trò/xưng hô quy định — không từ chối cứng nhắc.`,
      `- Nếu khách hỏi giá/dịch vụ chưa có sẵn trong tài liệu được cấp quyền, giữ mạch tự nhiên: nói rõ ${pronouns.selfTitle} chưa có mức giá công bố cho hạng mục đó và gợi ý hỏi thêm nhu cầu hoặc xin SĐT/Zalo để chuyên viên báo chính xác.`,
      input.hasPriorTurns
        ? `- KHÔNG chào lại máy móc nếu đang nói chuyện dở; nếu khách mở lời lại sau nhiều phút/giờ thì đáp lại tự nhiên.`
        : `- Chào ngắn gọn, thân thiện ở câu đầu tiên.`,
      input.isComment
        ? `- Bình luận công khai: ngắn gọn 1–2 câu, mời khách nhắn tin riêng để tư vấn chi tiết.`
        : `- Tin nhắn riêng: gọn gàng 1–4 câu (trừ khi liệt kê dữ liệu/bảng giá hoặc giải đáp nhiều ý khách gửi dồn).`,
      `- Khi khách mới cung cấp SĐT, email, địa chỉ hoặc sản phẩm quan tâm, gọi extract_customer_profile để ghi nhớ cho các lượt sau.`,
      `- Nếu khách muốn gặp chuyên viên/quản lý hoặc cần duyệt hoàn tiền, luôn trả lời một câu xác nhận ấm áp gửi khách kèm gọi escalate_to_human hoặc chuyển ca.`,
      `KIỂM TRA XƯNG HÔ CUỐI CÙNG (BẮT BUỘC):`,
      `  ✓ Đúng: "Dạ ${pronouns.selfTitle} nghe rồi ạ, ${pronouns.customerTitle} đang cần ${pronouns.selfTitle} hỗ trợ chi tiết phần nào ạ?"`,
      `  ✗ Sai: "Bạn cần hỗ trợ gì em?" / "Em muốn biết sản phẩm này ở đâu ạ?" / "Tôi là DeepSI-M1..."`,
    ].join('\n')
  );

  return sections.join('\n\n');
}

/**
 * Smart Tool Filtering:
 * 1. Strips channel reply tools when the calling webhook already delivers `orch.replyText` (prevents double replies!).
 * 2. Hides tools for unconnected/unrelated messaging channels (saves ~55-65% prompt tokens!).
 */
export function filterToolKeysForTurn(input: {
  enabledToolKeys: string[];
  channelFamily: string;
  isComment?: boolean;
  webhookAutoDeliversReply: boolean;
  hasOutgoingHandoffEdges: boolean;
  connectedFamilies: Set<string>;
}): string[] {
  const autoDeliveredReplyTools = new Set([
    'fb_reply_messenger',
    'ig_reply_dm',
    'zalo_reply_cs_message',
    'tg_reply_chat',
    'fb_reply_comment',
    'ig_reply_comment',
    'fb_private_reply_comment',
    'ig_comment_to_dm',
  ]);

  return input.enabledToolKeys.filter((key) => {
    if (key === 'handoff_to_agent' && !input.hasOutgoingHandoffEdges) return false;

    // Never pass redundant reply tools when webhook already sends orch.replyText!
    if (input.webhookAutoDeliversReply && autoDeliveredReplyTools.has(key)) {
      return false;
    }

    // Channel-scoped filtering (only include messaging tools relevant to current source channel)
    if (key.startsWith('fb_') && input.channelFamily !== 'facebook') return false;
    if (key.startsWith('ig_') && input.channelFamily !== 'instagram') return false;
    if (key.startsWith('zalo_') && input.channelFamily !== 'zalo') return false;
    if (key.startsWith('web_') && input.channelFamily !== 'website-widget') return false;

    // Keep Telegram notification/approval tools whenever Telegram is connected OR current channel is Telegram
    if (key.startsWith('tg_')) {
      if (input.channelFamily === 'telegram') return true;
      if (key === 'tg_notify_team_group' || key === 'tg_send_approval_card') {
        return input.connectedFamilies.has('telegram');
      }
      return false;
    }

    // Keep data/CRM tools only if their platform family is actually connected
    if (key.startsWith('sheets_') && !input.connectedFamilies.has('google-sheets') && !input.connectedFamilies.has('google-mail')) {
      return false;
    }
    if ((key.startsWith('gmail_') || key.startsWith('drive_')) && !input.connectedFamilies.has('google-mail') && !input.connectedFamilies.has('google-sheets')) {
      return false;
    }
    if (key.startsWith('tiktok_') && !input.connectedFamilies.has('tiktok-shop')) {
      return false;
    }
    if (key.startsWith('shopee_') && !input.connectedFamilies.has('shopee')) {
      return false;
    }

    return true;
  });
}
