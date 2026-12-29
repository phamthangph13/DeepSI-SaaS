import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { getPricingConfig, updatePricingConfig } from '@/lib/cmsStore';
import type { MythosCycleConfig } from '@/data/pricing';

export async function GET() {
  const config = await getPricingConfig();
  return NextResponse.json({ ok: true, pricing: config });
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth(['admin']);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const mythosCycles = body.mythosCycles as MythosCycleConfig[];
    if (!Array.isArray(mythosCycles) || mythosCycles.length !== 4) {
      return NextResponse.json({ error: 'Cần đủ 4 chu kỳ Mythos (1m, 3m, 6m, 1y).' }, { status: 400 });
    }

    const updated = await updatePricingConfig(
      {
        freeMonthlyTokenLabel:
          typeof body.freeMonthlyTokenLabel === 'string'
            ? body.freeMonthlyTokenLabel.trim()
            : undefined,
        mythosCycles,
      },
      auth.user
    );
    return NextResponse.json({ ok: true, pricing: updated });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật bảng giá.' }, { status: 400 });
  }
}
