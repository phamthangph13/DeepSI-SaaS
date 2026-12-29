import { Suspense } from 'react';
import type { Metadata } from 'next';
import { TrienKhaiClient } from '@/components/shared/TrienKhaiClient';

export const metadata: Metadata = {
  title: 'Triển khai & Đặt lịch IT Support 1-1',
  description:
    'Đăng ký nhận 1B token Free, đặt lịch IT Support triển khai 1-1 hoặc yêu cầu dựng vị trí AI thiết kế riêng theo mô hình ngành.',
};

export default function TrienKhaiPage() {
  return (
    <div className="bg-white py-10 sm:py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Suspense
          fallback={
            <div className="border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-sm text-[#475569]">
              Đang tải biểu mẫu triển khai...
            </div>
          }
        >
          <TrienKhaiClient />
        </Suspense>
      </div>
    </div>
  );
}
