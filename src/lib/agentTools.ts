export type ToolPlatformGroup =
  | 'core'
  | 'facebook'
  | 'instagram'
  | 'zalo'
  | 'telegram'
  | 'google-sheets'
  | 'google-mail'
  | 'tiktok-shop'
  | 'shopee'
  | 'website-widget';

export type ToolActionType = 'read' | 'write' | 'communicate' | 'orchestrate';
export type ToolRiskLevel = 'low' | 'medium' | 'high';
export type ToolExecutionMode = 'auto' | 'telegram-approval';

export interface AgentToolSpec {
  key: string;
  label: string;
  description: string;
  group: ToolPlatformGroup;
  actionType: ToolActionType;
  riskLevel: ToolRiskLevel;
  defaultForAgents: string[];
  requiresAssetBinding?: boolean;
  openaiParameters: Record<string, unknown>;
}

export const TOOL_GROUP_LABELS: Record<ToolPlatformGroup, string> = {
  core: 'Điều phối & An toàn (Core)',
  facebook: 'Facebook Fanpage & Messenger',
  instagram: 'Instagram Business & DM',
  zalo: 'Zalo Official Account',
  telegram: 'Telegram Bot & Group',
  'google-sheets': 'Google Sheets CRM & Lịch hẹn',
  'google-mail': 'Gmail & Google Drive',
  'tiktok-shop': 'TikTok Shop / Sàn TMĐT',
  shopee: 'Shopee Open Platform',
  'website-widget': 'Website LiveChat Widget',
};

export const AGENT_TOOL_REGISTRY: AgentToolSpec[] = [
  // ==================== 1. CORE MULTI-AGENT & SAFETY (5) ====================
  {
    key: 'handoff_to_agent',
    label: 'Chuyển ca sang Nhân sự AI khác',
    description: 'Bàn giao hội thoại đúng cạnh nối trên Canvas kèm tóm tắt ngữ cảnh & ý định khách.',
    group: 'core',
    actionType: 'orchestrate',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02', 'AG-03', 'AG-04', 'AG-05', 'AG-06', 'AG-07'],
    openaiParameters: {
      type: 'object',
      properties: {
        targetAgentId: { type: 'string', description: 'Mã nhân sự đích (VD: AG-02, AG-03, AG-04, AG-10)' },
        reason: { type: 'string', description: 'Lý do chuyển ca khớp điều kiện' },
        summary: { type: 'string', description: 'Tóm tắt nhu cầu khách hàng cho nhân sự tiếp nhận' },
      },
      required: ['targetAgentId', 'reason', 'summary'],
    },
  },
  {
    key: 'escalate_to_human',
    label: 'Tạm dừng AI & Gọi quản lý vào xử lý',
    description: 'Khóa AI trên ca khó/khiếu nại hoàn tiền/vượt quyền và bắn cảnh báo cho quản lý.',
    group: 'core',
    actionType: 'orchestrate',
    riskLevel: 'medium',
    defaultForAgents: ['AG-01', 'AG-02', 'AG-03', 'AG-04', 'AG-06'],
    openaiParameters: {
      type: 'object',
      properties: {
        reason: { type: 'string', description: 'Lý do cần người thật can thiệp' },
        customerSummary: { type: 'string', description: 'Tóm tắt ngắn gọn tình huống và yêu cầu khách' },
      },
      required: ['reason', 'customerSummary'],
    },
  },
  {
    key: 'search_sop_knowledge',
    label: 'Tra cứu sâu Kho tài liệu SOP được cấp phép',
    description: 'Tìm kiếm chi tiết trong các tài liệu SOP mà nhân sự được phép đọc (tuyệt đối chặn tài liệu Cấm xem).',
    group: 'core',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02', 'AG-03', 'AG-04', 'AG-05', 'AG-06', 'AG-07', 'AG-10'],
    openaiParameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Từ khóa cần tra trong SOP (VD: chiết khấu, bảo hành, giá combo)' },
      },
      required: ['query'],
    },
  },
  {
    key: 'extract_customer_profile',
    label: 'Bóc tách hồ sơ khách (Tên, SĐT, Địa chỉ, Nhu cầu)',
    description: 'Chuẩn hóa thông tin khách hàng thành cấu trúc sạch để chốt đơn và đồng bộ CRM.',
    group: 'core',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02', 'AG-04', 'AG-10'],
    openaiParameters: {
      type: 'object',
      properties: {
        customerName: { type: 'string' },
        phone: { type: 'string' },
        address: { type: 'string' },
        productInterest: { type: 'string' },
        budgetOrNote: { type: 'string' },
      },
      required: ['productInterest'],
    },
  },
  {
    key: 'schedule_followup_task',
    label: 'Tự hẹn giờ bám đuổi / nhắc lịch tương lai',
    description: 'Tạo lịch nhắc sau 4h/20h hoặc nhắc trước giờ hẹn 2 tiếng cho khách chưa chốt.',
    group: 'core',
    actionType: 'write',
    riskLevel: 'medium',
    defaultForAgents: ['AG-04', 'AG-07'],
    openaiParameters: {
      type: 'object',
      properties: {
        delayHours: { type: 'number', description: 'Số giờ chờ trước khi gửi nhắc (VD: 4 hoặc 20)' },
        followupMessage: { type: 'string', description: 'Nội dung tin nhắn nhắc nhẹ dự kiến' },
        reason: { type: 'string' },
      },
      required: ['delayHours', 'followupMessage'],
    },
  },

  // ==================== 2. FACEBOOK FANPAGE & MESSENGER (6) ====================
  {
    key: 'fb_reply_messenger',
    label: 'Trả lời tin nhắn Messenger (24h)',
    description: 'Phản hồi inbox khách hàng trên Fanpage trong cửa sổ 24 giờ của Meta.',
    group: 'facebook',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02', 'AG-03', 'AG-04', 'AG-05', 'AG-06', 'AG-07'],
    openaiParameters: {
      type: 'object',
      properties: { message: { type: 'string' } },
      required: ['message'],
    },
  },
  {
    key: 'fb_send_media_attachment',
    label: 'Gửi ảnh sản phẩm / bảng giá / PDF qua Messenger',
    description: 'Gửi kèm hình ảnh hoặc tài liệu PDF từ Catalog / Google Drive vào khung chat Messenger.',
    group: 'facebook',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02', 'AG-03'],
    openaiParameters: {
      type: 'object',
      properties: {
        mediaUrl: { type: 'string', description: 'URL ảnh/PDF công khai' },
        caption: { type: 'string' },
      },
      required: ['mediaUrl'],
    },
  },
  {
    key: 'fb_reply_comment',
    label: 'Trả lời bình luận công khai dưới bài viết',
    description: 'Trả lời ngắn gọn bình luận hỏi giá/tư vấn dưới bài Ads/Fanpage và mời inbox.',
    group: 'facebook',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02'],
    openaiParameters: {
      type: 'object',
      properties: { commentText: { type: 'string' } },
      required: ['commentText'],
    },
  },
  {
    key: 'fb_private_reply_comment',
    label: 'Comment-to-Inbox (Nhắn riêng khách bình luận)',
    description: 'Khách bình luận hỏi giá dưới bài viết → AI tự nhắn tin báo giá riêng vào Messenger.',
    group: 'facebook',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-05'],
    openaiParameters: {
      type: 'object',
      properties: { message: { type: 'string' } },
      required: ['message'],
    },
  },
  {
    key: 'fb_hide_or_delete_spam',
    label: 'Ẩn / Xóa bình luận spam & SĐT đối thủ',
    description: 'Bảo vệ bài chạy quảng cáo khỏi spam/link rác (có thể bật chế độ duyệt Telegram).',
    group: 'facebook',
    actionType: 'write',
    riskLevel: 'high',
    defaultForAgents: ['AG-05'],
    openaiParameters: {
      type: 'object',
      properties: {
        commentId: { type: 'string' },
        reason: { type: 'string' },
      },
      required: ['commentId', 'reason'],
    },
  },
  {
    key: 'fb_publish_post',
    label: 'Soạn & Đăng bài bán hàng lên Fanpage',
    description: 'Đăng bài khuyến mãi/bán hàng lên bảng tin Fanpage hoặc gửi nháp duyệt.',
    group: 'facebook',
    actionType: 'write',
    riskLevel: 'high',
    defaultForAgents: [],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        topic: { type: 'string' },
      },
      required: ['message'],
    },
  },

  // ==================== 3. INSTAGRAM BUSINESS & DM (5) ====================
  {
    key: 'ig_reply_dm',
    label: 'Trả lời tin nhắn Instagram DM (24h)',
    description: 'Tư vấn sản phẩm, báo giá và chốt đơn trực tiếp trong hộp thư DM Instagram.',
    group: 'instagram',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02', 'AG-03', 'AG-04', 'AG-06'],
    openaiParameters: {
      type: 'object',
      properties: { message: { type: 'string' } },
      required: ['message'],
    },
  },
  {
    key: 'ig_reply_comment',
    label: 'Trả lời bình luận dưới bài đăng / Reels',
    description: 'Phản hồi nhanh bình luận dưới bài ảnh/Reels Instagram.',
    group: 'instagram',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-05'],
    openaiParameters: {
      type: 'object',
      properties: { message: { type: 'string' } },
      required: ['message'],
    },
  },
  {
    key: 'ig_comment_to_dm',
    label: 'Comment-to-DM Instagram (Nhắn riêng từ Reels)',
    description: 'Khách bình luận từ khóa dưới Reels → AI tự bắn báo giá & link chốt đơn vào DM.',
    group: 'instagram',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-05'],
    openaiParameters: {
      type: 'object',
      properties: { message: { type: 'string' } },
      required: ['message'],
    },
  },
  {
    key: 'ig_get_recent_media',
    label: 'Đọc danh sách bài đăng / Reels gần nhất',
    description: 'Giúp AI biết chính xác sản phẩm khách đang hỏi thuộc bài đăng/Reels nào.',
    group: 'instagram',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02'],
    openaiParameters: {
      type: 'object',
      properties: { limit: { type: 'number' } },
    },
  },
  {
    key: 'ig_publish_photo_post',
    label: 'Đăng ảnh sản phẩm / ưu đãi lên Instagram',
    description: 'Xuất bản 2 bước (Media Container → Publish) lên tài khoản Instagram Business.',
    group: 'instagram',
    actionType: 'write',
    riskLevel: 'high',
    defaultForAgents: [],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: {
        caption: { type: 'string' },
        imageUrl: { type: 'string' },
      },
      required: ['caption', 'imageUrl'],
    },
  },

  // ==================== 4. ZALO OFFICIAL ACCOUNT (4) ====================
  {
    key: 'zalo_reply_cs_message',
    label: 'Gửi tin nhắn tư vấn khách hàng (Zalo CS v3 · 48h)',
    description: 'Phản hồi, xác nhận đơn, nhắc lịch hẹn & CSKH trên Zalo OA.',
    group: 'zalo',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02', 'AG-03', 'AG-04', 'AG-05', 'AG-06', 'AG-07'],
    openaiParameters: {
      type: 'object',
      properties: { message: { type: 'string' } },
      required: ['message'],
    },
  },
  {
    key: 'zalo_send_media_file',
    label: 'Gửi ảnh sản phẩm / PDF qua Zalo OA',
    description: 'Gửi hình ảnh sản phẩm, hướng dẫn sử dụng hoặc hóa đơn PDF vào khung chat Zalo.',
    group: 'zalo',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02', 'AG-03'],
    openaiParameters: {
      type: 'object',
      properties: { fileUrl: { type: 'string' }, caption: { type: 'string' } },
      required: ['fileUrl'],
    },
  },
  {
    key: 'zalo_get_follower_profile',
    label: 'Tra cứu hồ sơ người quan tâm Zalo OA',
    description: 'Đọc tên hiển thị & nhãn phân loại khách hàng trên Zalo OA.',
    group: 'zalo',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-03', 'AG-10'],
    openaiParameters: {
      type: 'object',
      properties: { userId: { type: 'string' } },
    },
  },
  {
    key: 'zalo_tag_follower',
    label: 'Gắn thẻ phân nhóm khách hàng trên Zalo OA',
    description: 'Tự gắn thẻ Khách mới / Chờ chốt / Đã mua / VIP / Khiếu nại để lọc chăm sóc lại.',
    group: 'zalo',
    actionType: 'write',
    riskLevel: 'medium',
    defaultForAgents: ['AG-02', 'AG-03', 'AG-10'],
    openaiParameters: {
      type: 'object',
      properties: {
        tagName: { type: 'string', description: 'VD: Khách VIP, Chờ chốt, Đã mua, Khiếu nại' },
      },
      required: ['tagName'],
    },
  },

  // ==================== 5. TELEGRAM BOT & GROUP (4) ====================
  {
    key: 'tg_reply_chat',
    label: 'Trả lời tin nhắn khách trên Bot / Group Telegram',
    description: 'Phản hồi 24/7 không bị giới hạn cửa sổ thời gian.',
    group: 'telegram',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02', 'AG-03', 'AG-04', 'AG-06'],
    openaiParameters: {
      type: 'object',
      properties: { message: { type: 'string' } },
      required: ['message'],
    },
  },
  {
    key: 'tg_notify_team_group',
    label: 'Bắn thông báo đơn mới / khách nóng vào Group Telegram',
    description: 'Gửi ngay tóm tắt đơn chốt (Tên, SĐT, SP, Tổng tiền) hoặc sự cố về nhóm Telegram chủ shop.',
    group: 'telegram',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-02', 'AG-03', 'AG-04', 'AG-05', 'AG-06', 'AG-10'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: {
        severity: { type: 'string', enum: ['info', 'order', 'urgent'] },
        title: { type: 'string' },
        summary: { type: 'string' },
      },
      required: ['title', 'summary'],
    },
  },
  {
    key: 'tg_send_approval_card',
    label: 'Gửi thẻ Duyệt nhanh (Inline Buttons) sang Telegram',
    description: 'Xin chủ shop bấm [Duyệt] / [Từ chối] trực tiếp trên Telegram cho chiết khấu đặc biệt hoặc bài đăng.',
    group: 'telegram',
    actionType: 'orchestrate',
    riskLevel: 'low',
    defaultForAgents: ['AG-02', 'AG-03', 'AG-06'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        details: { type: 'string' },
      },
      required: ['title', 'details'],
    },
  },
  {
    key: 'tg_send_document_or_photo',
    label: 'Gửi báo cáo PDF / ảnh hóa đơn vào Telegram',
    description: 'Đính kèm tài liệu hoặc hình ảnh trực tiếp vào nhóm Telegram.',
    group: 'telegram',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-03', 'AG-10'],
    openaiParameters: {
      type: 'object',
      properties: { fileUrl: { type: 'string' }, caption: { type: 'string' } },
      required: ['fileUrl'],
    },
  },

  // ==================== 6. GOOGLE SHEETS CRM & BOOKING (4) ====================
  {
    key: 'sheets_read_rows',
    label: 'Tra cứu dữ liệu Google Sheets (Tồn kho / Giá / Lịch trống)',
    description: 'Đọc dữ liệu sống từ bảng tính để kiểm tra lịch trống, tồn kho hoặc lịch sử khách theo SĐT.',
    group: 'google-sheets',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02', 'AG-03', 'AG-04', 'AG-05', 'AG-06', 'AG-07', 'AG-10'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Từ khóa tìm trong bảng (SĐT, tên SP, ngày hẹn)' },
      },
      required: ['query'],
    },
  },
  {
    key: 'sheets_append_order',
    label: 'Tự ghi dòng Đơn hàng / Lead CRM / Lịch hẹn vào Sheets',
    description: 'Ghi thêm dòng mới vào Google Sheets (Thời gian, Kênh, Tên, SĐT, SP, Giá trị, Trạng thái).',
    group: 'google-sheets',
    actionType: 'write',
    riskLevel: 'medium',
    defaultForAgents: ['AG-02', 'AG-04', 'AG-06', 'AG-10'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: {
        customerName: { type: 'string' },
        phone: { type: 'string' },
        items: { type: 'string', description: 'Sản phẩm / dịch vụ hoặc khung giờ đặt lịch' },
        totalAmount: { type: 'string' },
        status: { type: 'string', description: 'VD: Đơn nháp, Đã xác nhận, Chờ tư vấn' },
        note: { type: 'string' },
      },
      required: ['customerName', 'items'],
    },
  },
  {
    key: 'sheets_update_row_status',
    label: 'Cập nhật trạng thái dòng trong Google Sheets',
    description: 'Cập nhật trạng thái đơn hoặc đổi giờ hẹn trên dòng đã có trong bảng tính.',
    group: 'google-sheets',
    actionType: 'write',
    riskLevel: 'high',
    defaultForAgents: ['AG-04', 'AG-06', 'AG-10'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: {
        lookupPhoneOrId: { type: 'string' },
        newStatus: { type: 'string' },
        note: { type: 'string' },
      },
      required: ['lookupPhoneOrId', 'newStatus'],
    },
  },
  {
    key: 'sheets_summarize_metrics',
    label: 'Tổng hợp số liệu đơn hàng / doanh thu từ Sheets',
    description: 'Đếm nhanh tổng đơn, doanh thu tạm tính và ca chưa chốt từ sổ Google Sheets.',
    group: 'google-sheets',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-10'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: {
        period: { type: 'string', description: 'VD: hôm nay, tuần này' },
      },
    },
  },

  // ==================== 7. GMAIL & GOOGLE DRIVE (4) ====================
  {
    key: 'gmail_search_threads',
    label: 'Tìm kiếm & Đọc lịch sử Email khách hàng',
    description: 'Tra lại các chuỗi email báo giá, đặt hàng hoặc khiếu nại trước đó trên Gmail.',
    group: 'google-mail',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-02', 'AG-03', 'AG-10'],
    openaiParameters: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    key: 'gmail_send_or_reply',
    label: 'Gửi Email báo giá / Xác nhận đơn qua Gmail',
    description: 'Gửi thư báo giá chuyên nghiệp hoặc trả lời đúng luồng threadId của khách B2B.',
    group: 'google-mail',
    actionType: 'communicate',
    riskLevel: 'high',
    defaultForAgents: ['AG-02', 'AG-04'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: {
        to: { type: 'string' },
        subject: { type: 'string' },
        body: { type: 'string' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  {
    key: 'gmail_label_or_archive',
    label: 'Gắn sao / Phân loại / Xử lý Spam trên Gmail',
    description: 'Tự gắn sao email đặt hàng lớn hoặc dọn thư rác.',
    group: 'google-mail',
    actionType: 'write',
    riskLevel: 'medium',
    defaultForAgents: ['AG-01', 'AG-10'],
    openaiParameters: {
      type: 'object',
      properties: {
        messageId: { type: 'string' },
        action: { type: 'string', enum: ['star', 'spam', 'trash', 'mark_read'] },
      },
      required: ['messageId', 'action'],
    },
  },
  {
    key: 'drive_search_and_read_file',
    label: 'Tìm Catalog / Bảng giá PDF trên Google Drive',
    description: 'Tìm đúng file PDF/Ảnh trên Drive để lấy thông tin hoặc gửi link cho khách.',
    group: 'google-mail',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02', 'AG-03'],
    openaiParameters: {
      type: 'object',
      properties: { keyword: { type: 'string' } },
      required: ['keyword'],
    },
  },

  // ==================== 8. TIKTOK SHOP / E-COMMERCE (3) ====================
  {
    key: 'tiktok_search_products',
    label: 'Tra giá & tồn kho SKU thực tế trên TikTok Shop',
    description: 'Kiểm tra số lượng tồn kho và giá bán thật của từng SKU trước khi chốt đơn.',
    group: 'tiktok-shop',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: { keyword: { type: 'string' } },
    },
  },
  {
    key: 'tiktok_lookup_order',
    label: 'Tra chi tiết đơn hàng & mã vận đơn TikTok Shop',
    description: 'Tra nhanh trạng thái đơn hàng, đơn vị vận chuyển và mã vận đơn trả lời khách.',
    group: 'tiktok-shop',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-03', 'AG-04'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: { orderIdOrKeyword: { type: 'string' } },
    },
  },
  {
    key: 'tiktok_list_pending_orders',
    label: 'Quét đơn chờ thanh toán / chờ giao / bị hủy TikTok Shop',
    description: 'Hỗ trợ xác nhận đơn và chủ động CSKH khi đơn hàng gặp sự cố.',
    group: 'tiktok-shop',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-03', 'AG-04', 'AG-10'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['UNPAID', 'AWAITING_SHIPMENT', 'IN_TRANSIT', 'CANCELLED'],
        },
      },
    },
  },
  {
    key: 'tiktok_lookup_returns',
    label: 'Tra yêu cầu hoàn hàng / trả hàng / hoàn tiền TikTok Shop',
    description: 'Kiểm tra trạng thái hoàn trả, lý do khách gửi và bằng chứng ảnh lỗi trên TikTok Shop.',
    group: 'tiktok-shop',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-03', 'AG-06'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: {
        orderId: { type: 'string' },
      },
    },
  },

  // ==================== 8B. SHOPEE OPEN PLATFORM (3) ====================
  {
    key: 'shopee_search_products',
    label: 'Tra giá & tồn kho sản phẩm Shopee',
    description: 'Lấy danh sách sản phẩm đang bán trên gian hàng Shopee đã kết nối.',
    group: 'shopee',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: { keyword: { type: 'string' } },
    },
  },
  {
    key: 'shopee_lookup_order',
    label: 'Tra chi tiết đơn hàng Shopee',
    description: 'Tra trạng thái đơn hàng và mã vận đơn Shopee theo mã ordersn.',
    group: 'shopee',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-03', 'AG-04'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: { orderSn: { type: 'string' } },
      required: ['orderSn'],
    },
  },
  {
    key: 'shopee_list_pending_orders',
    label: 'Quét đơn Shopee chờ xác nhận / giao / hoàn',
    description: 'Liệt kê các đơn hàng Shopee cần xử lý nhanh để hỗ trợ CSKH & kho.',
    group: 'shopee',
    actionType: 'read',
    riskLevel: 'low',
    defaultForAgents: ['AG-03', 'AG-04', 'AG-10'],
    requiresAssetBinding: true,
    openaiParameters: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['UNPAID', 'READY_TO_SHIP', 'PROCESSED', 'SHIPPED', 'TO_RETURN', 'CANCELLED'],
        },
      },
    },
  },

  // ==================== 9. WEBSITE LIVECHAT WIDGET (1) ====================
  {
    key: 'web_capture_lead_form',
    label: 'Bật thẻ thu SĐT / Email nhanh trên Website Widget',
    description: 'Thu thông tin khách vãng lai trực tiếp trong khung chat website và chuyển về Sales.',
    group: 'website-widget',
    actionType: 'communicate',
    riskLevel: 'low',
    defaultForAgents: ['AG-01', 'AG-02'],
    openaiParameters: {
      type: 'object',
      properties: { promptText: { type: 'string' } },
    },
  },
];

export function getToolByKey(key: string): AgentToolSpec | undefined {
  return AGENT_TOOL_REGISTRY.find((t) => t.key === key);
}

export function getDefaultToolKeysForAgent(agentId: string): string[] {
  const matched = AGENT_TOOL_REGISTRY.filter((t) => t.defaultForAgents.includes(agentId)).map(
    (t) => t.key
  );
  return matched.length > 0
    ? matched
    : ['handoff_to_agent', 'escalate_to_human', 'search_sop_knowledge'];
}

export function buildOpenAIToolsForKeys(toolKeys: string[]) {
  const unique = Array.from(new Set(toolKeys));
  return unique
    .map((key) => getToolByKey(key))
    .filter((t): t is AgentToolSpec => Boolean(t))
    .map((t) => ({
      type: 'function' as const,
      function: {
        name: t.key,
        description: `${t.label}: ${t.description}`,
        parameters: t.openaiParameters,
      },
    }));
}
