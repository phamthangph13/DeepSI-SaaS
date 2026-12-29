import type { Metadata } from 'next';
import { AgentDirectoryClient } from '@/components/agents/AgentDirectoryClient';

export const metadata: Metadata = {
  title: 'Danh bạ vị trí Nhân sự AI',
  description:
    'Tra cứu toàn bộ thư viện vị trí nhân sự AI theo phòng ban, quy mô kinh doanh và gói Free / Mythos trên DeepSI-SaaS.',
};

export default function NhanSuAiDirectoryPage() {
  return (
    <div className="bg-white py-10 sm:py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="max-w-3xl border-b border-[#E2E8F0] pb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0369A1] mb-2">
            DANH BẠ NHÂN SỰ AI DEEPSI
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#0F172A] tracking-tight">
            Chọn đúng vị trí bạn đang thiếu
          </h1>
          <p className="mt-2.5 text-base text-[#475569] leading-relaxed">
            Lọc theo phòng ban, quy mô kinh doanh (Cá nhân, Hộ kinh doanh, Công ty SME) hoặc tìm
            trực tiếp đầu việc bạn muốn tự động hóa 24/7.
          </p>
        </div>

        <AgentDirectoryClient />
      </div>
    </div>
  );
}
