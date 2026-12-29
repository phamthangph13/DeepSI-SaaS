import { Suspense } from 'react';
import type { Metadata } from 'next';
import { RegisterFormClient } from '@/components/auth/RegisterFormClient';

export const metadata: Metadata = {
  title: 'Đăng ký tài khoản DeepSI SaaS',
  description:
    'Tạo tài khoản DeepSI-SaaS miễn phí (1B token/tháng) hoặc gói Mythos để vận hành đội ngũ nhân sự AI 24/7 ngay trên website.',
};

export default function DangKyPage() {
  return (
    <div className="bg-white py-10 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <Suspense
          fallback={
            <div className="border border-[#E2E8F0] p-6 text-sm text-[#475569]">
              Đang tải biểu mẫu đăng ký...
            </div>
          }
        >
          <RegisterFormClient />
        </Suspense>
      </div>
    </div>
  );
}
