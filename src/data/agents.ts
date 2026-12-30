export type DepartmentId =
  | 'sales-cskh'
  | 'marketing'
  | 'data'
  | 'hr'
  | 'ops-finance'
  | 'executive'
  | 'custom';

export type BusinessModelId = 'ca-nhan' | 'ho-kinh-doanh' | 'doanh-nghiep';
export type AgentTier = 'free-core' | 'mythos' | 'custom';
export type AgentStatus = 'available' | 'expanding' | 'on-request';

export interface AgentRole {
  id: string;
  slug: string;
  title: string;
  department: DepartmentId;
  summary: string;
  tasks: string[];
  inputsNeeded: string[];
  humanApprovalNote?: string;
  businessModels: BusinessModelId[];
  tier: AgentTier;
  status: AgentStatus;
  featuredOnHome: boolean;
  relatedSlugs?: string[];
}

export const DEPARTMENTS: { id: DepartmentId; label: string; shortLabel: string }[] = [
  { id: 'sales-cskh', label: 'Kinh doanh & CSKH', shortLabel: 'CSKH & Sales' },
];

export const BUSINESS_MODELS: { id: BusinessModelId; label: string; description: string }[] = [
  {
    id: 'ca-nhan',
    label: 'Cá nhân / Người bán tự do',
    description: 'Người bán online, creator, tư vấn viên cần AI trực tin nhắn, chốt đơn & ghi sổ tự động 24/7.',
  },
  {
    id: 'ho-kinh-doanh',
    label: 'Hộ kinh doanh / Cửa hàng',
    description: 'Shop bán lẻ, F&B, spa, phòng khám cần trực đa kênh, đặt lịch, bám đuổi khách chưa chốt và CSKH sau bán.',
  },
  {
    id: 'doanh-nghiep',
    label: 'Công ty / Doanh nghiệp SME',
    description: 'Đội kinh doanh đa thương hiệu/Fanpage cần phân quyền tài liệu chặt chẽ, tự ghi CRM và báo cáo tức thì.',
  },
];

export const TIER_LABELS: Record<AgentTier, string> = {
  'free-core': 'Free & Mythos',
  mythos: 'Mythos',
  custom: 'Tùy chỉnh',
};

export const STATUS_LABELS: Record<AgentStatus, string> = {
  available: 'Sẵn dùng',
  expanding: 'Đang mở rộng',
  'on-request': 'Theo yêu cầu',
};

export const CSKH_SALES_AGENT_IDS = [
  'AG-01',
  'AG-02',
  'AG-03',
  'AG-04',
  'AG-05',
  'AG-06',
  'AG-07',
  'AG-10',
] as const;

export const AGENTS: AgentRole[] = [
  {
    id: 'AG-01',
    slug: 'nhan-vien-truc-chat-24-7',
    title: 'Nhân viên trực chat 24/7',
    department: 'sales-cskh',
    summary: 'Tầng tiếp nhận đầu tiên trên Fanpage, Instagram, Zalo OA, Telegram & Web: trả lời FAQ/giá niêm yết và chuyển ca đúng người.',
    tasks: [
      'Tiếp nhận & phản hồi tin nhắn, bình luận công khai và Comment-to-DM 24/7 trong vài giây.',
      'Tra cứu đúng giá niêm yết, tồn kho cơ bản, chính sách vận chuyển từ tài liệu được cấp quyền.',
      'Nhận diện ý định khách (mua sỉ, xin ưu đãi, đặt lịch, khiếu nại) để tự bàn giao sang AG-02, AG-03 hoặc AG-04.',
    ],
    inputsNeeded: ['Bảng giá niêm yết', 'FAQ thường gặp', 'Chính sách vận chuyển & bảo hành'],
    humanApprovalNote: 'Với khiếu nại hoàn tiền hoặc ca vượt thẩm quyền, AI tự giữ thông tin và bắn cảnh báo Telegram cho quản lý.',
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'free-core',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['chuyen-vien-tu-van-chot-don', 'nhan-vien-bam-duoi-khach-hoi-chua-chot', 'chuyen-vien-trich-xuat-nhap-lieu-crm'],
  },
  {
    id: 'AG-02',
    slug: 'chuyen-vien-tu-van-chot-don',
    title: 'Chuyên viên tư vấn & chốt đơn',
    department: 'sales-cskh',
    summary: 'Tư vấn chuyên sâu theo nhu cầu, áp dụng ưu đãi/chiết khấu đúng SOP, xin đủ thông tin và tự đẩy đơn sang Google Sheets + Telegram.',
    tasks: [
      'Khai thác nhu cầu (ngân sách, số lượng, mục đích dùng) và gợi ý đúng 1–3 gói/sản phẩm phù hợp nhất.',
      'Áp dụng đúng chính sách combo/chiết khấu theo tài liệu nội bộ Sales (được phép tách riêng khỏi AG-01).',
      'Thu thập đủ Tên, SĐT, địa chỉ giao hàng → tự ghi đơn vào Google Sheets và bắn thông báo chốt đơn về Telegram.',
    ],
    inputsNeeded: ['Catalog sản phẩm chi tiết', 'Kịch bản chốt đơn (.md)', 'Chính sách ưu đãi & chiết khấu'],
    humanApprovalNote: 'Hỗ trợ chạy tự động 100% hoặc gửi thẻ duyệt nhanh kèm nút bấm sang Telegram chủ shop.',
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'free-core',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['nhan-vien-truc-chat-24-7', 'dieu-phoi-vien-dat-lich-xac-nhan-don', 'chuyen-vien-trich-xuat-nhap-lieu-crm'],
  },
  {
    id: 'AG-03',
    slug: 'chuyen-vien-cham-soc-sau-ban-khieu-nai',
    title: 'Chuyên viên chăm sóc sau bán & khiếu nại',
    department: 'sales-cskh',
    summary: 'Tra cứu mã vận đơn TikTok Shop/Sheets, hướng dẫn sử dụng, tiếp nhận lỗi sơ cấp và báo ngay quản lý khi có ca nhạy cảm.',
    tasks: [
      'Tra cứu trực tiếp tình trạng đơn hàng & vận đơn TikTok Shop / Google Sheets trả lời khách tức thì.',
      'Hướng dẫn sử dụng, bảo quản và thu thập ảnh/video mô tả lỗi sản phẩm từ khách hàng.',
      'Tự gắn thẻ mức độ ưu tiên và bắn cảnh báo khẩn về Telegram khi khách đòi hoàn tiền / đánh giá xấu.',
    ],
    inputsNeeded: ['Hướng dẫn sử dụng & bảo hành', 'Quy trình đổi trả', 'Kênh TikTok Shop / Sổ đơn Sheets'],
    humanApprovalNote: 'Mọi cam kết đền bù hoặc hoàn tiền đều giữ lại cho quản lý bấm duyệt.',
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['nhan-vien-truc-chat-24-7', 'nhan-vien-bam-duoi-khach-hoi-chua-chot'],
  },
  {
    id: 'AG-04',
    slug: 'dieu-phoi-vien-dat-lich-xac-nhan-don',
    title: 'Điều phối viên đặt lịch & xác nhận đơn',
    department: 'sales-cskh',
    summary: 'Kiểm tra lịch trống trên Google Sheets, chốt lịch hẹn spa/phòng khám/tư vấn, xác nhận đơn trước xuất kho và nhắc lịch tự động.',
    tasks: [
      'Đọc khung giờ trống thực tế trên Google Sheets và gợi ý khung giờ đẹp cho khách.',
      'Ghi lịch hẹn mới vào sổ, gửi tin nhắn xác nhận qua Messenger/Zalo OA và đặt lịch nhắc trước giờ hẹn.',
      'Hỗ trợ khách dời lịch gọn gàng và cập nhật lại trạng thái ngay trên bảng tính.',
    ],
    inputsNeeded: ['Bảng lịch trống Google Sheets', 'Danh mục dịch vụ kèm thời lượng', 'Quy định đặt cọc (nếu có)'],
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'free-core',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['nhan-vien-truc-chat-24-7', 'chuyen-vien-tu-van-chot-don'],
  },
  {
    id: 'AG-05',
    slug: 'chuyen-vien-kiem-duyet-binh-luan-chong-spam',
    title: 'Kiểm duyệt bình luận & chống spam',
    department: 'sales-cskh',
    summary: 'Canh gác bề mặt bình luận công khai trên FB/IG: tự ẩn SĐT chống đối thủ cướp khách, ẩn spam/lừa đảo và chuyển Comment sạch sang DM.',
    tasks: [
      'Tự phát hiện & ẩn bình luận chứa SĐT/Email của khách để đối thủ không cướp đơn dưới bài Ads.',
      'Ẩn spam, link lừa đảo, nội dung tiêu cực/18+ theo bộ quy tắc cộng đồng của shop.',
      'Gom khách bình luận hỏi giá thật chuyển sang tin nhắn riêng (Comment-to-DM) và báo AG-03 khi có review tiêu cực.',
    ],
    inputsNeeded: ['Quy tắc kiểm duyệt bình luận', 'Danh sách từ khóa cấm / spam'],
    humanApprovalNote: 'Thao tác xóa/ẩn bình luận nhạy cảm có thể bật chế độ duyệt nhanh qua Telegram.',
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['nhan-vien-truc-chat-24-7', 'chuyen-vien-cham-soc-sau-ban-khieu-nai'],
  },
  {
    id: 'AG-06',
    slug: 'chuyen-vien-soat-bill-xac-nhan-don',
    title: 'Soát bill chuyển khoản & xác nhận đơn',
    department: 'sales-cskh',
    summary: 'Đọc ảnh/PDF bill chuyển khoản & UNC bằng AI thị giác, đối chiếu với đơn nháp Google Sheets và bắn thẻ duyệt 1 chạm sang Telegram chống bill giả.',
    tasks: [
      'Trích xuất Ngân hàng, Số tiền, Mã giao dịch, Thời gian và Nội dung CK từ ảnh/PDF bill khách gửi.',
      'Đối chiếu tự động với số tiền đơn nháp trên Google Sheets và gắn nhãn cảnh báo nếu mờ hoặc lệch tiền.',
      'Bắn thẻ duyệt 1 chạm sang Telegram cho chủ shop/kế toán xác nhận cuối — tuyệt đối không tự báo đã nhận tiền thật.',
    ],
    inputsNeeded: ['Thông tin STK nhận tiền của shop', 'Sổ đơn nháp / cọc Google Sheets'],
    humanApprovalNote: 'Bắt buộc duyệt thủ công (high-risk) trước khi xác nhận thanh toán thành công cho khách.',
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['chuyen-vien-tu-van-chot-don', 'dieu-phoi-vien-dat-lich-xac-nhan-don', 'chuyen-vien-trich-xuat-nhap-lieu-crm'],
  },
  {
    id: 'AG-07',
    slug: 'nhan-vien-bam-duoi-khach-hoi-chua-chot',
    title: 'Nhân viên bám đuổi khách hỏi chưa chốt',
    department: 'sales-cskh',
    summary: 'Tự động nhắc nhẹ khách đã hỏi giá nhưng im lặng đúng khung giờ vàng trong cửa sổ 24h/48h, dừng ngay khi khách phản hồi.',
    tasks: [
      'Nhận diện các hội thoại khách đã hỏi giá hoặc nhận báo giá nhưng chưa chốt đơn.',
      'Gửi tin nhắn nhắc nhẹ đúng ngữ cảnh (giải đáp băn khoăn, báo suất ưu đãi sắp hết) theo lịch hẹn.',
      'Tự dừng chăm sóc ngay khi khách nhắn lại hoặc chuyển tiếp về AG-02 để chốt đơn.',
    ],
    inputsNeeded: ['Kịch bản nhắc nhẹ (.md)', 'Chính sách ưu đãi giữ chân', 'Quy tắc khung giờ nhắc lại'],
    humanApprovalNote: 'Tuân thủ nghiêm ngặt cửa sổ 24h (Facebook/IG) và 48h (Zalo OA) để không vi phạm spam.',
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['chuyen-vien-tu-van-chot-don', 'chuyen-vien-trich-xuat-nhap-lieu-crm'],
  },
  {
    id: 'AG-10',
    slug: 'chuyen-vien-trich-xuat-nhap-lieu-crm',
    title: 'Chuyên viên trích xuất & nhập liệu CRM',
    department: 'sales-cskh',
    summary: 'Chạy ngầm sau mỗi hội thoại: tự bóc tách Tên, SĐT, sản phẩm, giá trị đơn, lý do chưa mua đổ thẳng vào Google Sheets & báo cáo Telegram.',
    tasks: [
      'Bóc tách tự động Họ tên, SĐT, địa chỉ, sản phẩm quan tâm và trạng thái chốt từ lịch sử chat đa kênh.',
      'Ghi sạch vào đúng cột Google Sheets CRM / Sổ đơn hàng không cần nhân viên nhập tay cuối ngày.',
      'Tổng hợp nhanh số đơn & doanh thu tạm tính gửi về nhóm Telegram chủ shop cuối ngày.',
    ],
    inputsNeeded: ['File Google Sheets CRM / Sổ đơn', 'Quy tắc gắn thẻ phân loại khách'],
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'free-core',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['chuyen-vien-tu-van-chot-don', 'nhan-vien-bam-duoi-khach-hoi-chua-chot'],
  },
];

export function getAgentBySlug(slug: string): AgentRole | undefined {
  return AGENTS.find((a) => a.slug === slug);
}

export function getAgentsByDepartment(dept: DepartmentId): AgentRole[] {
  return AGENTS.filter((a) => a.department === dept);
}

export function getDepartmentLabel(dept: DepartmentId): string {
  return DEPARTMENTS.find((d) => d.id === dept)?.label ?? 'Kinh doanh & CSKH';
}

export function getDepartmentShortLabel(dept: DepartmentId): string {
  return DEPARTMENTS.find((d) => d.id === dept)?.shortLabel ?? 'CSKH & Sales';
}
