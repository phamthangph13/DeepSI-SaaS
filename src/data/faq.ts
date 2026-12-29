export interface FAQItem {
  id: string;
  question: string;
  answer: string;
}

export const FAQ_ITEMS: FAQItem[] = [
  {
    id: 'free-1b-token',
    question: 'Gói Free tặng hẳn 1B token/tháng có điều kiện ẩn không?',
    answer:
      'Không thu phí ẩn. 1 tỷ token mỗi tháng đủ để trải nghiệm vận hành thực tế ở quy mô nhỏ và vừa. Gói Free chỉ giới hạn ở cấu hình kênh cơ bản, nhóm vị trí cốt lõi, model tiêu chuẩn và mức hỗ trợ IT nâng cao.',
  },
  {
    id: 'non-tech-friendly',
    question: 'Chủ cửa hàng không rành công nghệ có tự triển khai được không?',
    answer:
      'Có. Hệ thống có sẵn mẫu theo từng mô hình và vị trí; bạn chỉ cần nạp bảng giá, danh sách sản phẩm hoặc quy trình sẵn có. Nếu ngại thao tác kỹ thuật, đội IT Support hỗ trợ thiết lập trực tiếp cùng bạn.',
  },
  {
    id: 'mythos-fair-use',
    question: 'Token không giới hạn ở gói Mythos có bị cắt giữa chừng không?',
    answer:
      'Với nhu cầu kinh doanh thực tế, bạn dùng thoải mái không cần canh từng lượt. Hệ thống chỉ áp dụng chính sách Fair Use để chặn hành vi spam bot tự động bất thường, đảm bảo tốc độ ổn định cho tất cả khách hàng.',
  },
  {
    id: 'data-security',
    question: 'Dữ liệu khách hàng và hồ sơ nhân sự có an toàn không?',
    answer:
      'Mỗi tài khoản tách biệt kho dữ liệu riêng, có phân quyền theo vai trò (đặc biệt chi tiết trên gói Mythos) và chỉ quản lý mới có quyền duyệt cuối với các quyết định tuyển dụng, ca trực hay tài chính.',
  },
  {
    id: 'billing-cycle-choice',
    question: 'Nên chọn gói Mythos 1 tháng hay 6 tháng / 1 năm?',
    answer:
      'Nếu muốn tự kiểm chứng thực tế trước, bạn có thể bắt đầu từ gói Free hoặc Mythos 1 tháng. Khi đã thấy hiệu quả và muốn IT Support đồng hành xuyên suốt với chi phí quy đổi mỗi tháng thấp nhất, chu kỳ 6 tháng hoặc 1 năm luôn tối ưu hơn.',
  },
];
