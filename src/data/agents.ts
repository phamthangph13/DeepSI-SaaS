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
  { id: 'marketing', label: 'Marketing & Nội dung', shortLabel: 'Marketing' },
  { id: 'data', label: 'Dữ liệu & Báo cáo', shortLabel: 'Dữ liệu' },
  { id: 'hr', label: 'Nhân sự (HR) & Đào tạo', shortLabel: 'Nhân sự' },
  { id: 'ops-finance', label: 'Vận hành, Kho & Tài chính', shortLabel: 'Vận hành & Tài chính' },
  { id: 'executive', label: 'Điều hành', shortLabel: 'Điều hành' },
  { id: 'custom', label: 'Vị trí thiết kế riêng', shortLabel: 'Vị trí riêng' },
];

export const BUSINESS_MODELS: { id: BusinessModelId; label: string; description: string }[] = [
  {
    id: 'ca-nhan',
    label: 'Cá nhân / Freelancer',
    description: 'Người bán tự do, creator, chuyên gia tư vấn cần AI phụ trách trực tin nhắn & nội dung.',
  },
  {
    id: 'ho-kinh-doanh',
    label: 'Hộ kinh doanh / Cửa hàng',
    description: 'Shop bán lẻ, F&B, spa, phòng khám cần chốt lịch, bám lead, canh kho và lịch ca.',
  },
  {
    id: 'doanh-nghiep',
    label: 'Công ty / SME',
    description: 'Đội ngũ nhiều phòng ban cần chuẩn hóa HR, dữ liệu CRM, đối soát và phân quyền chặt chẽ.',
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

export const AGENTS: AgentRole[] = [
  {
    id: 'AG-01',
    slug: 'nhan-vien-truc-chat-24-7',
    title: 'Nhân viên trực chat 24/7',
    department: 'sales-cskh',
    summary: 'Phản hồi đa kênh (Fanpage, Zalo OA, Web, sàn) xuyên đêm theo bảng giá riêng.',
    tasks: [
      'Tiếp nhận và trả lời tin nhắn khách hàng tức thì ngoài giờ hành chính, cuối tuần và ngày lễ.',
      'Tra cứu đúng giá bán, tồn trạng thái cơ bản, chính sách giao hàng và đổi trả từ tài liệu cửa hàng.',
      'Phân loại mức độ gấp của hội thoại và gắn thẻ chuyển người thật xử lý khi có tình huống nhạy cảm.',
    ],
    inputsNeeded: ['Bảng giá sản phẩm / dịch vụ', 'FAQ thường gặp của cửa hàng', 'Chính sách bảo hành & vận chuyển'],
    humanApprovalNote: 'Với khiếu nại hoàn tiền hoặc đơn giá trị lớn, AI giữ thông tin và chuyển quản lý xác nhận.',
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
    summary: 'Gợi ý sản phẩm phù hợp, giải đáp chính sách, tạo đơn nháp và giữ ca khó cho người thật.',
    tasks: [
      'Hỏi nhu cầu (ngân sách, kích cỡ, mục đích dùng) để đề xuất đúng 1–3 lựa chọn phù hợp nhất.',
      'Giải thích rõ khuyến mãi, combo và điều kiện áp dụng theo từng thời điểm.',
      'Thu thập đủ tên, SĐT, địa chỉ giao hàng và lập đơn nháp gửi nhân viên duyệt xuất kho.',
    ],
    inputsNeeded: ['Catalog sản phẩm kèm thông số', 'Bảng kịch bản tư vấn mẫu', 'Quy tắc áp dụng voucher/combo'],
    humanApprovalNote: 'AI tạo đơn nháp; nhân viên bán hàng hoặc chủ shop kiểm tra và bấm xác nhận giao.',
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'free-core',
    status: 'available',
    featuredOnHome: false,
    relatedSlugs: ['nhan-vien-truc-chat-24-7', 'tro-ly-dieu-phoi-giao-van-trang-thai-don'],
  },
  {
    id: 'AG-03',
    slug: 'chuyen-vien-cham-soc-sau-ban-khieu-nai',
    title: 'Chuyên viên chăm sóc sau bán & khiếu nại sơ cấp',
    department: 'sales-cskh',
    summary: 'Hỏi thăm trải nghiệm, tiếp nhận phản hồi lỗi và chuyển tiếp ngay cho quản lý khi cần.',
    tasks: [
      'Gửi tin nhắn hỏi thăm sau khi khách nhận hàng hoặc sử dụng dịch vụ theo lịch định sẵn.',
      'Hướng dẫn sử dụng, bảo quản và tiếp nhận hình ảnh/mô tả lỗi sơ cấp từ khách hàng.',
      'Tổng hợp hồ sơ sự cố kèm mức độ ưu tiên để bộ phận CSKH người thật giải quyết nhanh.',
    ],
    inputsNeeded: ['Hướng dẫn sử dụng & bảo quản', 'Quy trình tiếp nhận đổi trả', 'Danh sách đầu mối xử lý sự cố'],
    humanApprovalNote: 'Mọi quyết định đền bù, hoàn tiền hoặc xử lý khiếu nại leo thang đều do quản lý phê duyệt.',
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: false,
    relatedSlugs: ['nhan-vien-truc-chat-24-7', 'chuyen-vien-cham-lai-khach-cu'],
  },
  {
    id: 'AG-04',
    slug: 'dieu-phoi-vien-dat-lich-xac-nhan-don',
    title: 'Điều phối viên đặt lịch & xác nhận đơn',
    department: 'sales-cskh',
    summary: 'Xác nhận lịch hẹn spa/phòng khám/F&B, nhắc giờ hẹn và hạn chế khách bỏ lịch.',
    tasks: [
      'Kiểm tra khung giờ trống theo ca làm việc và gợi ý lịch hẹn phù hợp cho khách.',
      'Gửi tin nhắn xác nhận lịch tự động và nhắc trước giờ hẹn để giảm tỷ lệ khách quên.',
      'Hỗ trợ khách dời lịch gọn gàng và cập nhật lại trạng thái trống cho lễ tân.',
    ],
    inputsNeeded: ['Khung giờ mở cửa & lịch phòng/ghế', 'Danh sách dịch vụ kèm thời lượng', 'Quy định đặt cọc (nếu có)'],
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'free-core',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['nhan-vien-truc-chat-24-7', 'dieu-phoi-vien-lich-ca-nghi-phep'],
  },
  {
    id: 'AG-05',
    slug: 'chuyen-vien-sang-tao-noi-dung-da-kenh',
    title: 'Chuyên viên sáng tạo nội dung đa kênh',
    department: 'marketing',
    summary: 'Lên lịch và soạn khung bài đăng mạng xã hội đúng giọng điệu ngành hàng.',
    tasks: [
      'Đề xuất lịch nội dung theo tuần dựa trên mùa vụ, sản phẩm chủ lực và chương trình ưu đãi.',
      'Soạn bản nháp bài đăng Facebook, Zalo, bài chia sẻ kiến thức đúng văn phong thương hiệu.',
      'Biến tấu 1 thông điệp gốc thành nhiều phiên bản phù hợp từng kênh đăng tải.',
    ],
    inputsNeeded: ['Tài liệu định vị & giọng văn thương hiệu', 'Danh sách sản phẩm trọng tâm', 'Lịch khuyến mãi tháng'],
    humanApprovalNote: 'Nội dung AI soạn ở trạng thái bản nháp để chủ shop/marketing duyệt trước khi xuất bản.',
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'free-core',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['chuyen-vien-kich-ban-video-ngan-quang-cao', 'chuyen-vien-theo-doi-xu-huong-thi-truong'],
  },
  {
    id: 'AG-06',
    slug: 'chuyen-vien-kich-ban-video-ngan-quang-cao',
    title: 'Chuyên viên kịch bản video ngắn / quảng cáo',
    department: 'marketing',
    summary: 'Viết hook, bố cục kịch bản ngắn và biến thể thông điệp để test quảng cáo.',
    tasks: [
      'Viết 3–5 câu mở đầu (hook) đánh trúng vấn đề khách hàng cho TikTok, Reels, Shorts.',
      'Chia sẵn bố cục cảnh quay, lời thoại và chữ hiển thị trên màn hình dễ quay bằng điện thoại.',
      'Tạo nhiều biến thể nội dung quảng cáo (A/B) để đội ngũ chạy ads kiểm tra hiệu quả.',
    ],
    inputsNeeded: ['Điểm mạnh sản phẩm & phản hồi khách thật', 'Tệp khách hàng mục tiêu', 'Ví dụ video từng hiệu quả'],
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: false,
    relatedSlugs: ['chuyen-vien-sang-tao-noi-dung-da-kenh', 'chuyen-vien-theo-doi-xu-huong-thi-truong'],
  },
  {
    id: 'AG-07',
    slug: 'nhan-vien-bam-duoi-khach-hoi-chua-chot',
    title: 'Nhân viên bám đuổi khách hỏi chưa chốt',
    department: 'marketing',
    summary: 'Tự động follow-up khách đã hỏi giá nhưng chưa mua đúng khung giờ hợp lý.',
    tasks: [
      'Nhận diện các hội thoại khách hỏi giá rồi im lặng để xếp hàng chờ chăm sóc lại.',
      'Gửi tin nhắn nhắc nhẹ đúng ngữ cảnh (giải đáp thêm băn khoăn, báo sắp hết suất ưu đãi).',
      'Dừng gửi ngay lập tức khi khách phản hồi hoặc đã hoàn tất đặt hàng.',
    ],
    inputsNeeded: ['Quy tắc thời gian nhắc lại (vd: sau 4h, 24h)', 'Chính sách ưu đãi giữ chân', 'Tần suất gửi tối đa tránh làm phiền'],
    humanApprovalNote: 'Tuân thủ giới hạn tần suất và chính sách nền tảng; quản lý cấu hình ngưỡng gửi.',
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: false,
    relatedSlugs: ['nhan-vien-truc-chat-24-7', 'chuyen-vien-trich-xuat-nhap-lieu-crm'],
  },
  {
    id: 'AG-08',
    slug: 'chuyen-vien-cham-lai-khach-cu',
    title: 'Chuyên viên chăm lại khách cũ & nhắc ưu đãi',
    department: 'marketing',
    summary: 'Gửi lời nhắc tái mua hàng, sinh nhật và chương trình ưu đãi theo từng nhóm khách.',
    tasks: [
      'Tính chu kỳ tiêu dùng sản phẩm để nhắc khách cũ mua lại đúng thời điểm sắp hết hàng.',
      'Gửi thông điệp chúc mừng sinh nhật, tri ân khách thân thiết kèm mã ưu đãi cá nhân hóa.',
      'Ghi nhận phản hồi khách cũ để cập nhật lại tệp khách còn nhu cầu.',
    ],
    inputsNeeded: ['Lịch sử mua hàng cơ bản', 'Chu kỳ tái mua theo nhóm sản phẩm', 'Chương trình khách hàng thân thiết'],
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: false,
    relatedSlugs: ['chuyen-vien-phan-tich-hanh-vi-phan-nhom-khach', 'chuyen-vien-cham-soc-sau-ban-khieu-nai'],
  },
  {
    id: 'AG-09',
    slug: 'chuyen-vien-theo-doi-xu-huong-thi-truong',
    title: 'Chuyên viên theo dõi xu hướng & phản hồi thị trường',
    department: 'marketing',
    summary: 'Gom câu hỏi phổ biến, bình luận và phản ứng khách hàng để gợi ý góc nội dung mới.',
    tasks: [
      'Tổng hợp các câu hỏi khách lặp lại nhiều nhất trong tuần từ tin nhắn và bình luận.',
      'Nhóm các lý do khách chê đắt, chần chừ hoặc so sánh với đối thủ.',
      'Đề xuất chủ đề bài viết, video giải đáp trúng thẳng thắc mắc thực tế của người mua.',
    ],
    inputsNeeded: ['Dữ liệu hội thoại & bình luận các kênh', 'Danh sách sản phẩm mới sắp ra mắt'],
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'expanding',
    featuredOnHome: false,
    relatedSlugs: ['chuyen-vien-sang-tao-noi-dung-da-kenh', 'tro-ly-tong-hop-bao-cao-kinh-doanh'],
  },
  {
    id: 'AG-10',
    slug: 'chuyen-vien-trich-xuat-nhap-lieu-crm',
    title: 'Chuyên viên trích xuất & nhập liệu CRM',
    department: 'data',
    summary: 'Tự rút tên, SĐT, sản phẩm quan tâm và lý do chưa mua từ hội thoại vào sổ khách hàng.',
    tasks: [
      'Đọc xuyên suốt lịch sử chat để bóc tách họ tên, SĐT, khu vực và nhu cầu cụ thể.',
      'Điền tự động vào bảng Google Sheets hoặc CRM sẵn có theo đúng định dạng cột.',
      'Gắn nhãn nguồn khách và lý do từ chối mua để đội ngũ không phải nhập tay cuối ngày.',
    ],
    inputsNeeded: ['Mẫu cột dữ liệu CRM / Google Sheets đang dùng', 'Danh sách thẻ phân loại khách'],
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'free-core',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['nhan-vien-truc-chat-24-7', 'chuyen-vien-phan-tich-hanh-vi-phan-nhom-khach'],
  },
  {
    id: 'AG-11',
    slug: 'chuyen-vien-phan-tich-hanh-vi-phan-nhom-khach',
    title: 'Chuyên viên phân tích hành vi & phân nhóm khách',
    department: 'data',
    summary: 'Phân loại khách mới, tiềm năng, trung thành và nhóm có dấu hiệu rời bỏ.',
    tasks: [
      'Gắn nhãn khách hàng theo tần suất mua, giá trị đơn trung bình và mức độ tương tác.',
      'Phát hiện sớm nhóm khách từng mua đều nhưng đã lâu không quay lại.',
      'Đề xuất danh sách từng phân khúc để chuyển sang bộ phận chăm sóc hoặc gửi ưu đãi.',
    ],
    inputsNeeded: ['Dữ liệu đơn hàng / sổ khách hàng', 'Tiêu chí xếp hạng khách (VIP, mới, ngủ đông)'],
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: false,
    relatedSlugs: ['chuyen-vien-trich-xuat-nhap-lieu-crm', 'chuyen-vien-cham-lai-khach-cu'],
  },
  {
    id: 'AG-12',
    slug: 'tro-ly-tong-hop-bao-cao-kinh-doanh',
    title: 'Trợ lý tổng hợp báo cáo kinh doanh định kỳ',
    department: 'data',
    summary: 'Xuất báo cáo ngày/tuần: mặt hàng hỏi nhiều, giờ cao điểm và điểm nghẽn chốt đơn.',
    tasks: [
      'Gom số lượng tin nhắn mới, số ca chuyển đơn nháp và tỷ lệ phản hồi theo từng ca.',
      'Chỉ ra top 5 sản phẩm được hỏi nhiều nhất nhưng tỷ lệ chốt còn thấp.',
      'Gửi bản tóm tắt gọn cuối ngày hoặc đầu tuần cho chủ shop/quản lý.',
    ],
    inputsNeeded: ['Nguồn dữ liệu hội thoại & đơn hàng', 'Khung giờ nhận báo cáo mong muốn'],
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: false,
    relatedSlugs: ['chuyen-vien-trich-xuat-nhap-lieu-crm', 'tro-ly-tong-hop-viec-nhac-lich-ceo'],
  },
  {
    id: 'AG-13',
    slug: 'chuyen-vien-tuyen-dung-sang-loc-cv',
    title: 'Chuyên viên tuyển dụng & sàng lọc CV',
    department: 'hr',
    summary: 'Soạn JD, đọc/chấm sơ bộ CV, gợi ý câu hỏi phỏng vấn và gửi lịch hẹn ứng viên.',
    tasks: [
      'Chuẩn hóa mô tả công việc (JD) rõ trách nhiệm và yêu cầu thực tế theo từng vị trí.',
      'Đọc và tóm tắt hàng loạt CV, đánh dấu điểm phù hợp hoặc thiếu hụt so với tiêu chí.',
      'Gợi ý bộ câu hỏi phỏng vấn trọng tâm và soạn thư mời phỏng vấn gửi ứng viên.',
    ],
    inputsNeeded: ['Yêu cầu tuyển dụng từng vị trí', 'Thang tiêu chí ưu tiên của quản lý', 'Khung giờ phỏng vấn trống'],
    humanApprovalNote: 'AI chỉ phụ trách sàng lọc sơ bộ, tóm tắt và sắp lịch; quyết định chọn/loại ứng viên do quản lý duyệt.',
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['tro-ly-onboarding-giai-dap-noi-quy-sop', 'chuyen-vien-nhac-han-hop-dong-hanh-chinh-hr'],
  },
  {
    id: 'AG-14',
    slug: 'tro-ly-onboarding-giai-dap-noi-quy-sop',
    title: 'Trợ lý Onboarding & giải đáp nội quy/SOP',
    department: 'hr',
    summary: 'Hỏi đáp 24/7 theo sổ tay nhân viên, gửi checklist tuần đầu và bài kiểm tra nhanh.',
    tasks: [
      'Trả lời tức thì mọi thắc mắc của nhân viên mới về quy trình làm việc, đồng phục, chấm công.',
      'Gửi lộ trình học việc và checklist đầu việc cần hoàn thành trong 7–14 ngày đầu.',
      'Tạo bài kiểm tra ngắn giúp quản lý nắm được nhân sự mới đã hiểu đúng SOP hay chưa.',
    ],
    inputsNeeded: ['Sổ tay nhân viên / nội quy công ty', 'Tài liệu quy trình (SOP) các bộ phận', 'Checklist đào tạo mẫu'],
    humanApprovalNote: 'Quản lý trực tiếp đánh giá kết quả thử việc và phê duyệt cấp quyền chính thức.',
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'free-core',
    status: 'available',
    featuredOnHome: false,
    relatedSlugs: ['chuyen-vien-tuyen-dung-sang-loc-cv', 'dieu-phoi-vien-lich-ca-nghi-phep'],
  },
  {
    id: 'AG-15',
    slug: 'dieu-phoi-vien-lich-ca-nghi-phep',
    title: 'Điều phối viên lịch ca, nghỉ phép & đổi ca',
    department: 'hr',
    summary: 'Tiếp nhận và phân loại yêu cầu đổi ca/nghỉ phép, tổng hợp sơ bộ bảng công.',
    tasks: [
      'Tiếp nhận tin nhắn xin nghỉ phép, đi muộn hoặc đổi ca từ nhân viên theo mẫu thống nhất.',
      'Kiểm tra xem ca đó có bị thiếu người so với định biên tối thiểu hay không.',
      'Tổng hợp danh sách đề xuất đổi ca và bảng công sơ bộ trình quản lý bấm duyệt.',
    ],
    inputsNeeded: ['Lịch phân ca tuần/tháng', 'Định biên nhân sự tối thiểu mỗi ca', 'Quy định nghỉ phép'],
    humanApprovalNote: 'AI tổng hợp và cảnh báo thiếu ca; quản lý cửa hàng/HR duyệt cuối yêu cầu nghỉ phép & tính công.',
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['tro-ly-onboarding-giai-dap-noi-quy-sop', 'tro-ly-theo-doi-hieu-suat-khao-sat'],
  },
  {
    id: 'AG-16',
    slug: 'chuyen-vien-nhac-han-hop-dong-hanh-chinh-hr',
    title: 'Chuyên viên nhắc hạn hợp đồng & hành chính HR',
    department: 'hr',
    summary: 'Nhắc hạn thử việc, gia hạn hợp đồng và soạn nháp thủ tục hành chính nhân sự.',
    tasks: [
      'Theo dõi mốc hết hạn thử việc, hợp đồng lao động và nhắc trước 15–30 ngày.',
      'Soạn nháp quyết định tiếp nhận, gia hạn hoặc thông báo hành chính theo mẫu có sẵn.',
      'Nhắc nhân sự bổ sung giấy tờ hồ sơ còn thiếu khi nhận việc.',
    ],
    inputsNeeded: ['Danh sách mốc ngày hợp đồng (ẩn thông tin nhạy cảm nếu cần)', 'Biểu mẫu văn bản HR chuẩn'],
    humanApprovalNote: 'Mọi văn bản hợp đồng, lương thưởng và quyết định nhân sự đều do HR/Ban giám đốc kiểm tra và ký duyệt.',
    businessModels: ['doanh-nghiep'],
    tier: 'mythos',
    status: 'expanding',
    featuredOnHome: false,
    relatedSlugs: ['chuyen-vien-tuyen-dung-sang-loc-cv', 'tro-ly-ra-soat-bieu-mau-hop-dong'],
  },
  {
    id: 'AG-17',
    slug: 'tro-ly-theo-doi-hieu-suat-khao-sat',
    title: 'Trợ lý theo dõi hiệu suất & khảo sát đội ngũ',
    department: 'hr',
    summary: 'Thu thập báo cáo công việc định kỳ, khảo sát hài lòng và gom vấn đề nội bộ nổi bật.',
    tasks: [
      'Nhắc nhân sự gửi báo cáo tiến độ tuần/tháng đúng hạn mà quản lý không cần giục tay.',
      'Thực hiện khảo sát nhanh mức độ hài lòng hoặc khó khăn trong quy trình làm việc.',
      'Tóm tắt các vướng mắc lặp lại để quản lý xử lý kịp thời.',
    ],
    inputsNeeded: ['Mẫu báo cáo định kỳ của nhóm', 'Lịch nhắc báo cáo', 'Bộ câu hỏi khảo sát nội bộ'],
    humanApprovalNote: 'AI gom dữ liệu và tóm tắt khách quan; việc đánh giá KPI hay khen thưởng/kỷ luật thuộc quyền quản lý.',
    businessModels: ['doanh-nghiep'],
    tier: 'mythos',
    status: 'expanding',
    featuredOnHome: false,
    relatedSlugs: ['dieu-phoi-vien-lich-ca-nghi-phep', 'tro-ly-tong-hop-viec-nhac-lich-ceo'],
  },
  {
    id: 'AG-18',
    slug: 'tro-ly-dieu-phoi-giao-van-trang-thai-don',
    title: 'Trợ lý điều phối giao vận & trạng thái đơn',
    department: 'ops-finance',
    summary: 'Theo dõi tiến độ đơn giao, phát hiện đơn chậm và thông báo chủ động cho khách/nội bộ.',
    tasks: [
      'Rà soát trạng thái vận đơn định kỳ để phát hiện sớm đơn kẹt kho hoặc giao chậm.',
      'Nhắc nhân viên kho xử lý đơn hoàn hoặc liên hệ bưu cục kịp thời.',
      'Cập nhật thông tin hành trình chủ động cho khách hàng khi có thay đổi.',
    ],
    inputsNeeded: ['Dữ liệu mã vận đơn / phần mềm bán hàng', 'Ngưỡng thời gian cảnh báo đơn chậm'],
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: false,
    relatedSlugs: ['chuyen-vien-tu-van-chot-don', 'nhan-vien-theo-doi-ton-kho-canh-bao'],
  },
  {
    id: 'AG-19',
    slug: 'nhan-vien-theo-doi-ton-kho-canh-bao',
    title: 'Nhân viên theo dõi tồn kho & cảnh báo nhập hàng',
    department: 'ops-finance',
    summary: 'Theo dõi tốc độ bán và nhắc sớm khi mã hàng sắp chạm ngưỡng tồn tối thiểu.',
    tasks: [
      'Đối chiếu số lượng bán ra với tồn kho hiện tại để ước tính số ngày bán còn lại.',
      'Gửi cảnh báo ngay khi mặt hàng chủ lực xuống dưới mức tồn kho an toàn.',
      'Gợi ý số lượng cần nhập dự kiến dựa trên tốc độ tiêu thụ gần nhất.',
    ],
    inputsNeeded: ['Bảng tồn kho hoặc kết nối phần mềm bán hàng', 'Định mức tồn tối thiểu từng SKU', 'Thời gian giao hàng của NCC'],
    humanApprovalNote: 'AI cảnh báo và gợi ý số lượng; chủ cửa hàng hoặc bộ phận thu mua duyệt đặt hàng nhà cung cấp.',
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['tro-ly-dieu-phoi-giao-van-trang-thai-don', 'tro-ly-doi-soat-thu-chi-cong-no'],
  },
  {
    id: 'AG-20',
    slug: 'tro-ly-doi-soat-thu-chi-cong-no',
    title: 'Trợ lý đối soát thu chi, chứng từ & nhắc công nợ',
    department: 'ops-finance',
    summary: 'Rà soát bảng thu chi/công nợ và nhắc khoản đến hạn (hỗ trợ hành chính, không thay kế toán ký duyệt).',
    tasks: [
      'Tổng hợp danh sách hóa đơn đến hạn thanh toán hoặc công nợ khách hàng quá hạn.',
      'Soạn tin nhắn/email nhắc thanh toán lịch sự theo đúng mốc ngày quá hạn.',
      'Đánh dấu các khoản thu chi lệch khớp hoặc thiếu chứng từ để kế toán kiểm tra nhanh.',
    ],
    inputsNeeded: ['Bảng theo dõi công nợ & hạn thanh toán', 'Mẫu thông báo nhắc nợ theo cấp độ'],
    humanApprovalNote: 'Hỗ trợ hành chính & nhắc việc: AI không tự chuyển khoản và không thay thế kế toán ký duyệt chứng từ.',
    businessModels: ['ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: true,
    relatedSlugs: ['nhan-vien-theo-doi-ton-kho-canh-bao', 'tro-ly-tong-hop-viec-nhac-lich-ceo'],
  },
  {
    id: 'AG-21',
    slug: 'tro-ly-tong-hop-viec-nhac-lich-ceo',
    title: 'Trợ lý tổng hợp việc & nhắc lịch cho chủ/CEO',
    department: 'executive',
    summary: 'Tóm tắt tình hình cuối ngày, rà tin nhắn tồn đọng và nhắc đầu việc ưu tiên.',
    tasks: [
      'Gửi bản tin 3 phút mỗi tối/sáng: doanh thu sơ bộ, việc tồn đọng, phản hồi cần chú ý.',
      'Nhắc lịch họp, hạn xử lý hợp đồng hoặc đầu việc quan trọng của người điều hành.',
      'Rà soát nhanh các nhóm chat nội bộ để lọc ra vấn đề cần chủ doanh nghiệp ra quyết định.',
    ],
    inputsNeeded: ['Báo cáo từ các vị trí AI khác', 'Danh sách đầu việc ưu tiên của lãnh đạo'],
    humanApprovalNote: 'Mọi quyết định điều hành chiến lược thuộc quyền chủ doanh nghiệp/CEO.',
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'mythos',
    status: 'available',
    featuredOnHome: false,
    relatedSlugs: ['tro-ly-tong-hop-bao-cao-kinh-doanh', 'tro-ly-doi-soat-thu-chi-cong-no'],
  },
  {
    id: 'AG-22',
    slug: 'tro-ly-ra-soat-bieu-mau-hop-dong',
    title: 'Trợ lý rà soát biểu mẫu & hợp đồng cơ bản',
    department: 'executive',
    summary: 'Kiểm tra cấu trúc biểu mẫu lặp lại và hỗ trợ soạn thảo văn bản nội bộ thông dụng.',
    tasks: [
      'Điền thông tin đối tác/khách hàng vào biểu mẫu báo giá, biên bản bàn giao, hợp đồng mẫu.',
      'Rà soát lỗi thiếu trường thông tin, sai ngày tháng hoặc số liệu không khớp trong văn bản.',
      'Soạn nháp công văn, thông báo nội bộ theo văn phong chuẩn mực.',
    ],
    inputsNeeded: ['Bộ biểu mẫu & hợp đồng chuẩn của công ty', 'Thông tin đối tác cần điền'],
    humanApprovalNote: 'AI hỗ trợ rà lỗi hình thức và soạn nháp; người có thẩm quyền hoặc pháp chế kiểm duyệt trước khi ký.',
    businessModels: ['doanh-nghiep'],
    tier: 'mythos',
    status: 'expanding',
    featuredOnHome: false,
    relatedSlugs: ['chuyen-vien-nhac-han-hop-dong-hanh-chinh-hr', 'tro-ly-tong-hop-viec-nhac-lich-ceo'],
  },
  {
    id: 'AG-23',
    slug: 'vi-tri-thiet-ke-rieng-theo-mo-hinh-nganh',
    title: 'Vị trí thiết kế riêng theo mô hình ngành',
    department: 'custom',
    summary: 'Đóng gói quy trình lặp lại đặc thù (nha khoa, spa, đào tạo, kho vận…) cùng IT Support.',
    tasks: [
      'Khảo sát quy trình lặp lại đang tốn nhiều giờ nhất mỗi ngày tại doanh nghiệp của bạn.',
      'Đội IT Support của DeepSI thiết kế luồng xử lý, dữ liệu đầu vào và quy tắc duyệt riêng.',
      'Chạy thử nghiệm thực tế, tinh chỉnh câu chữ và bàn giao thành 1 vị trí AI cố định trong hệ thống.',
    ],
    inputsNeeded: ['Mô tả đầu việc lặp lại của ngành hàng', 'Tài liệu/biểu mẫu thực tế đang sử dụng'],
    humanApprovalNote: 'Thiết kế rõ điểm dừng để nhân sự hoặc quản lý duyệt trước các bước nhạy cảm.',
    businessModels: ['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep'],
    tier: 'custom',
    status: 'on-request',
    featuredOnHome: true,
    relatedSlugs: ['nhan-vien-truc-chat-24-7', 'tro-ly-tong-hop-viec-nhac-lich-ceo'],
  },
];

export function getAgentBySlug(slug: string): AgentRole | undefined {
  return AGENTS.find((agent) => agent.slug === slug);
}

export function getDepartmentLabel(id: DepartmentId): string {
  return DEPARTMENTS.find((d) => d.id === id)?.label ?? id;
}

export function getDepartmentShortLabel(id: DepartmentId): string {
  return DEPARTMENTS.find((d) => d.id === id)?.shortLabel ?? id;
}
