import Link from 'next/link';
import { ArrowRight, Headphones } from 'lucide-react';
import { IT_SUPPORT_CONTENT } from '@/data/content';

export function ITFlow() {
  return (
    <section className="bg-[#EFF6FF] border-b border-[#BAE6FD]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-4 space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#BAE6FD] bg-white px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#0284C7]">
              <Headphones className="h-3.5 w-3.5" />
              IT SUPPORT ĐỒNG HÀNH
            </div>
            <h2 className="font-serif text-2xl sm:text-4xl font-semibold text-[#0F172A] tracking-[-0.02em] leading-[1.18]">
              {IT_SUPPORT_CONTENT.title}
            </h2>
            <p className="text-sm sm:text-base text-[#475569] leading-relaxed">
              {IT_SUPPORT_CONTENT.description}
            </p>
            <Link
              href="/trien-khai?type=it-support"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0284C7] hover:underline pt-1"
            >
              Đặt lịch IT Support 1-1
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {IT_SUPPORT_CONTENT.steps.map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-[#BAE6FD] bg-white p-5 flex flex-col justify-between"
              >
                <div>
                  <span className="inline-block rounded-md font-mono text-xs font-bold text-[#0369A1] bg-[#E0F2FE] px-2.5 py-0.5 mb-3">
                    BƯỚC {item.step}
                  </span>
                  <h3 className="font-serif text-lg font-semibold text-[#0F172A] mb-1.5">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#475569] leading-relaxed">{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
