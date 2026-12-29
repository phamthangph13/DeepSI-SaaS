export type BillingCycleId = '1m' | '3m' | '6m' | '1y';

export interface MythosCycleConfig {
  id: BillingCycleId;
  label: string;
  months: number;
  badge?: string;
  targetAudience: string;
  description: string;
  discountNote: string;
  monthlyPriceVnd: number;
  totalPriceVnd: number;
  originalTotalVnd: number;
  savingsVnd: number;
  monthlyEquivalentDisplay: string;
  totalPaymentDisplay: string;
  isPlaceholderPrice: boolean;
  itSupportBenefit: string;
  roleScopeNote: string;
}

export const FREE_PLAN = {
  id: 'free',
  name: 'Gói Free',
  tagline: 'Bắt đầu trải nghiệm & vận hành thật',
  priceDisplay: '0đ',
  periodDisplay: '/ tháng',
  tokenLimit: '1B token / tháng (1 tỷ token)',
  ctaLabel: 'Nhận 1B Token Free',
  highlights: [
    'Giới hạn 1 tỷ token/tháng — đủ để chạy thử nghiệm và vận hành quy mô nhỏ.',
    'Truy cập các vị trí nhân sự AI cốt lõi tiêu chuẩn (trực chat, đặt lịch, nhập liệu cơ bản, onboarding).',
    'Model AI tiêu chuẩn tối ưu tốc độ & chi phí.',
    'Kết nối các kênh phổ biến ở mức cơ bản.',
    'Quyền quản trị cơ bản cho cá nhân / nhóm nhỏ.',
    'Tài liệu hướng dẫn, mẫu sẵn & hỗ trợ cộng đồng/ticket tiêu chuẩn.',
  ],
} as const;

export const MYTHOS_CYCLES: MythosCycleConfig[] = [
  {
    id: '1m',
    label: '1 Tháng',
    months: 1,
    targetAudience: 'Kiểm chứng thực tế trước khi cam kết dài',
    description: 'Thử trọn quyền lực Mythos, linh hoạt theo tháng.',
    discountNote: 'Giá gốc niêm yết',
    monthlyPriceVnd: 549_000,
    totalPriceVnd: 549_000,
    originalTotalVnd: 549_000,
    savingsVnd: 0,
    monthlyEquivalentDisplay: '549.000đ',
    totalPaymentDisplay: 'Thanh toán 1 lần: 549.000đ / 1 tháng',
    isPlaceholderPrice: false,
    itSupportBenefit: 'Hỗ trợ cài đặt cơ bản 1 kênh chính cùng IT Support.',
    roleScopeNote: 'Toàn bộ đội ngũ CSKH & Sales AI + phối hợp đa Agent tự động trên DeepSI-M1.',
  },
  {
    id: '3m',
    label: '3 Tháng',
    months: 3,
    targetAudience: 'Chạy trọn 1 chiến dịch / 1 quý kinh doanh',
    description: 'Chạy trọn một chiến dịch kinh doanh, nhẹ chi phí hơn.',
    discountNote: 'Giảm 11% · Tiết kiệm 180.000đ',
    monthlyPriceVnd: 489_000,
    totalPriceVnd: 1_467_000,
    originalTotalVnd: 1_647_000,
    savingsVnd: 180_000,
    monthlyEquivalentDisplay: '489.000đ',
    totalPaymentDisplay: 'Thanh toán 1 lần: 1.467.000đ / 3 tháng (giá gốc 1.647.000đ)',
    isPlaceholderPrice: false,
    itSupportBenefit: 'Kết nối đa kênh & rà soát kịch bản 1 lần cùng IT Support.',
    roleScopeNote: 'Toàn bộ thư viện vị trí + kết nối đa kênh mở rộng.',
  },
  {
    id: '6m',
    label: '6 Tháng',
    months: 6,
    badge: 'Phổ biến',
    targetAudience: 'Hộ kinh doanh / SME chạy ổn định',
    description: 'Chu kỳ cân bằng nhất — giảm sâu kèm IT Support cài đặt đồng bộ.',
    discountNote: 'Giảm 20% · Tiết kiệm 660.000đ',
    monthlyPriceVnd: 439_000,
    totalPriceVnd: 2_634_000,
    originalTotalVnd: 3_294_000,
    savingsVnd: 660_000,
    monthlyEquivalentDisplay: '439.000đ',
    totalPaymentDisplay: 'Thanh toán 1 lần: 2.634.000đ / 6 tháng (giá gốc 3.294.000đ)',
    isPlaceholderPrice: false,
    itSupportBenefit: 'Thiết lập trọn gói ban đầu 1-1 & tối ưu định kỳ theo dữ liệu thật.',
    roleScopeNote: 'Toàn bộ thư viện + phối hợp nối tiếp nhiều vị trí.',
  },
  {
    id: '1y',
    label: '1 Năm',
    months: 12,
    badge: 'Tiết kiệm nhất',
    targetAudience: 'Doanh nghiệp số hóa dài hạn',
    description: 'Khóa giá tốt cả năm, ưu tiên hỗ trợ và tối ưu quy trình dài hạn.',
    discountNote: 'Giảm 31% · Tiết kiệm 2.040.000đ',
    monthlyPriceVnd: 379_000,
    totalPriceVnd: 4_548_000,
    originalTotalVnd: 6_588_000,
    savingsVnd: 2_040_000,
    monthlyEquivalentDisplay: '379.000đ',
    totalPaymentDisplay: 'Thanh toán 1 lần: 4.548.000đ / 12 tháng (giá gốc 6.588.000đ)',
    isPlaceholderPrice: false,
    itSupportBenefit: 'Thiết lập trọn gói, ưu tiên SLA & hỗ trợ dựng vị trí tùy biến riêng.',
    roleScopeNote: 'Toàn bộ thư viện + ưu tiên dựng vị trí AI thiết kế riêng.',
  },
];

export interface ComparisonRow {
  criterion: string;
  freeValue: string;
  mythosValue: string;
}

export const PLAN_COMPARISON_MATRIX: ComparisonRow[] = [
  {
    criterion: 'Hạn mức Token AI',
    freeValue: 'Giới hạn 1B token / tháng (1 tỷ token/tháng)',
    mythosValue: 'Không giới hạn token (kèm Fair Use Policy)',
  },
  {
    criterion: 'Phạm vi vị trí nhân sự AI',
    freeValue: 'Các vị trí cốt lõi tiêu chuẩn để trải nghiệm và vận hành thật',
    mythosValue: 'Toàn bộ thư viện vị trí mở rộng + chạy nối tiếp + dựng vị trí riêng cùng IT Support',
  },
  {
    criterion: 'Model AI & ưu tiên',
    freeValue: 'Model tiêu chuẩn tối ưu tốc độ & chi phí',
    mythosValue: 'Ưu tiên model suy luận mạnh hơn, băng thông ưu tiên khung giờ cao điểm',
  },
  {
    criterion: 'Kênh & tích hợp',
    freeValue: 'Các kênh phổ biến ở mức cơ bản',
    mythosValue: 'Đa kênh mở rộng, kết nối API / phần mềm bán hàng, kế toán hoặc HRM sẵn có',
  },
  {
    criterion: 'Bảo mật & phân quyền',
    freeValue: 'Quyền quản trị cơ bản cho cá nhân / nhóm nhỏ',
    mythosValue: 'Phân quyền chi tiết theo vai trò (HR, lương, hồ sơ ứng viên) + nhật ký thao tác',
  },
  {
    criterion: 'Hỗ trợ IT Support',
    freeValue: 'Hướng dẫn, mẫu sẵn & hỗ trợ cộng đồng/ticket tiêu chuẩn',
    mythosValue: 'IT Support đồng hành triển khai 1-1, tinh chỉnh kịch bản & ưu tiên xử lý sự cố (SLA)',
  },
];

export function getMythosCycle(id: BillingCycleId): MythosCycleConfig {
  return MYTHOS_CYCLES.find((c) => c.id === id) ?? MYTHOS_CYCLES[2];
}
