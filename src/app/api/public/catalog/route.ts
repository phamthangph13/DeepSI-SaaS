import { NextResponse } from 'next/server';
import { getPricingConfig, listAgentRoles, listPolicies } from '@/lib/cmsStore';

export async function GET() {
  try {
    const [agents, pricing, policies] = await Promise.all([
      listAgentRoles(),
      getPricingConfig(),
      listPolicies(),
    ]);
    return NextResponse.json({ ok: true, agents, pricing, policies });
  } catch {
    return NextResponse.json(
      { ok: false, agents: [], pricing: null, policies: [] },
      { status: 500 }
    );
  }
}
