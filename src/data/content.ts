export const HERO_CONTENT = {
  eyebrow: 'THƯ VIỆN NHÂN SỰ AI VẬN HÀNH 24/7',
  headline: 'Tuyển đúng vị trí bạn thiếu. Không phải trả lương trực ca.',
  subheadline:
    'DeepSI-SaaS là thư viện các vị trí nhân sự AI sẵn sàng làm việc 24/7 — từ trực chat, bán hàng, marketing, dữ liệu, nhân sự đến theo dõi kho và công nợ. Chọn vị trí cần dùng, nạp tài liệu của bạn, có IT Support hỗ trợ triển khai từ đầu.',
  primaryCta: 'Nhận 1B Token Free',
  secondaryCta: 'Xem gói Mythos',
  shiftBoardTitle: 'Bảng ca trực 24/7',
  shiftBoardSubtitle: 'Đa phòng ban đang vận hành song song',
  shiftBoardFooter: '+ nhiều vị trí khác đang hoạt động trong danh bạ',
} as const;

export const PROBLEM_CONTENT = {
  title: 'Không phải bạn thiếu khách hay thiếu cố gắng.',
  subtitle: 'Bạn chỉ đang tự làm tay quá nhiều việc không nên cần tới sức người:',
  items: [
    {
      beforeTitle: '23 giờ đêm khách hỏi giá',
      beforeDesc: 'Sáng hôm sau mở máy trả lời thì khách đã chốt mua ở cửa hàng khác.',
      afterLabel: 'Khi bật DeepSI',
      afterDesc: 'Trực chat 24/7 phản hồi đúng bảng giá trong vài giây, giữ thông tin và tạo đơn nháp sẵn.',
    },
    {
      beforeTitle: 'Tin nhắn nằm rải rác nhiều kênh',
      beforeDesc: 'Zalo, Fanpage, sàn thương mại — không ai nhớ khách nào đã hỏi món gì.',
      afterLabel: 'Khi bật DeepSI',
      afterDesc: 'Trích xuất CRM tự rút tên, SĐT, nhu cầu và lý do chưa mua vào một sổ chung.',
    },
    {
      beforeTitle: 'Cứ có nhân sự mới là nói lại từ đầu',
      beforeDesc: 'Quy trình, nội quy, ca trực, ngày nghỉ nằm hết trong đầu chủ cửa hàng.',
      afterLabel: 'Khi bật DeepSI',
      afterDesc: 'Trợ lý Onboarding & Điều phối lịch ca giải đáp 24/7 theo SOP và tổng hợp đề xuất đổi ca.',
    },
    {
      beforeTitle: 'Quản cả vận hành lẫn hậu phương',
      beforeDesc: 'Vừa lọc CV, vừa canh tồn kho, vừa nhắc công nợ nên rất dễ sót việc quan trọng.',
      afterLabel: 'Khi bật DeepSI',
      afterDesc: 'Các vị trí AI chuyên trách sàng lọc sơ bộ, cảnh báo tồn kho và nhắc công nợ đúng hạn.',
    },
    {
      beforeTitle: 'Muốn thử AI nhưng ngại phức tạp',
      beforeDesc: 'Chưa kịp cài API hay viết prompt đã bỏ cuộc, hoặc lo bị tính tiền lắt nhắt từng câu.',
      afterLabel: 'Khi bật DeepSI',
      afterDesc: 'Có sẵn mẫu theo ngành, IT Support cài cùng 1-1 và 2 gói minh bạch: Free 1B token hoặc Mythos không giới hạn.',
    },
  ],
} as const;

export const DIRECTORY_CONTENT = {
  title: 'Không chỉ 3–4 tính năng cố định. Đây là cả một danh bạ vị trí AI.',
  description:
    'Cần người trực tin nhắn ban đêm? Cần người lọc CV đầu giờ sáng? Hay cần người nhắc công nợ, cảnh báo tồn kho cuối tuần? Bật đúng vị trí bạn đang quá tải — và tắt bất cứ lúc nào khi không còn cần.',
  customRoleTitle: 'Ngành của bạn có đầu việc lặp lại không nằm trong danh sách?',
  customRoleDescription:
    'Gửi mô tả công việc — đội IT Support của DeepSI sẽ đóng gói thành một vị trí AI riêng cho bạn.',
  customRoleCta: 'Đặt IT dựng vị trí riêng',
  viewAllCta: 'Xem toàn bộ danh bạ vị trí',
} as const;

export const IT_SUPPORT_CONTENT = {
  title: 'Không bán phần mềm rồi để bạn tự bơi.',
  description:
    'Có tài khoản là một chuyện, chạy được vào việc thật lại là chuyện khác. Đội ngũ IT Support của DeepSI hỗ trợ trực tiếp từ bước kết nối kênh, nạp tài liệu đến chạy thử kịch bản thực tế — bạn chỉ cần lo sản phẩm và khách hàng.',
  steps: [
    {
      step: '01',
      title: 'Chọn mô hình & vị trí cần bật',
      description: 'Xác định mô hình (Cá nhân, Hộ kinh doanh, SME) và chọn đúng các vị trí đang quá tải.',
    },
    {
      step: '02',
      title: 'Nạp tài liệu nền tảng',
      description: 'Đưa vào bảng giá, danh sách sản phẩm, nội quy, SOP hoặc lịch ca — không cần viết prompt phức tạp.',
    },
    {
      step: '03',
      title: 'Kết nối & tinh chỉnh cùng IT Support',
      description: 'Đội ngũ kỹ thuật hỗ trợ đấu nối kênh chat, sổ CRM/Google Sheets và chạy thử kịch bản thực tế.',
    },
    {
      step: '04',
      title: 'Vận hành 24/7 & mở rộng sang Mythos',
      description: 'Hệ thống chạy xuyên đêm theo ranh giới duyệt của bạn; dễ dàng nâng cấp Mythos khi tăng quy mô.',
    },
  ],
} as const;

export const PRICING_CONTENT = {
  title: 'Hai gói duy nhất. Không phí ẩn, không đếm từng câu chat.',
  subtitle:
    'Trải nghiệm các vị trí cốt lõi với 1 tỷ token miễn phí mỗi tháng. Khi cần không giới hạn token, phối hợp nhiều vị trí nối tiếp nhau và IT đồng hành riêng — nâng cấp lên Mythos theo chu kỳ phù hợp.',
  fairUseLinkText: 'Xem chính sách sử dụng hợp lý (Fair Use Policy)',
} as const;

export const AD_HOOKS_REFERENCE = [
  {
    targetRoute: '/nhan-su-ai',
    hook: 'Quán nhỏ nhưng đầu việc thì đủ cả một công ty: vừa phải bán hàng, marketing, lọc CV, vừa phải lo tồn kho với công nợ. Thay vì cố gánh hết một mình, bật đúng vị trí nhân sự AI bạn đang thiếu trên DeepSI.',
  },
  {
    targetRoute: '/pricing',
    hook: 'Khách hỏi lúc 1h sáng → Trực chat chốt thông tin → Dữ liệu tự ghi sổ → Marketing tự bám lại → Sáng ra Trợ lý gửi báo cáo gọn trên màn hình. Đó là cách nhiều vị trí AI trên DeepSI làm việc cùng nhau khi bạn đang ngủ.',
  },
  {
    targetRoute: '/trien-khai?type=custom-role',
    hook: 'Đừng gò quy trình của bạn vào một phần mềm cứng nhắc. Bạn mô tả công việc đang tốn nhiều giờ nhất mỗi ngày — IT của DeepSI dựng sẵn đúng vị trí AI đó để chạy cho bạn.',
  },
] as const;
