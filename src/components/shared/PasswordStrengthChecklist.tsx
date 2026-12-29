'use client';

import { Check, Circle } from 'lucide-react';
import { evaluatePasswordRules } from '@/lib/passwordPolicy';

export function PasswordStrengthChecklist({ password }: { password: string }) {
  const { rules, score } = evaluatePasswordRules(password);

  const strengthLabel =
    score <= 2 ? 'Yếu' : score <= 4 ? 'Trung bình' : 'Mạnh (Đạt chuẩn bảo mật)';
  const barColor =
    score <= 2 ? 'bg-[#EF4444]' : score <= 4 ? 'bg-[#F59E0B]' : 'bg-[#059669]';
  const labelColor =
    score <= 2 ? 'text-[#DC2626]' : score <= 4 ? 'text-[#B45309]' : 'text-[#059669]';

  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-semibold text-[#475569]">Độ mạnh mật khẩu:</span>
        <span className={`font-semibold ${password ? labelColor : 'text-[#64748B]'}`}>
          {password ? strengthLabel : 'Chưa nhập'}
        </span>
      </div>

      {/* 5-segment flat strength bar (0 gradients) */}
      <div className="grid grid-cols-5 gap-1">
        {[1, 2, 3, 4, 5].map((step) => (
          <div
            key={step}
            className={`h-1.5 rounded-sm ${
              password && score >= step ? barColor : 'bg-[#E2E8F0]'
            }`}
          />
        ))}
      </div>

      <ul className="space-y-1 pt-0.5">
        {rules.map((rule) => (
          <li
            key={rule.id}
            className={`flex items-center gap-1.5 text-[11px] ${
              rule.passed ? 'text-[#059669] font-medium' : 'text-[#64748B]'
            }`}
          >
            {rule.passed ? (
              <Check className="h-3 w-3 shrink-0" />
            ) : (
              <Circle className="h-3 w-3 shrink-0 text-[#CBD5E1]" />
            )}
            <span>{rule.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
