import { NextResponse } from 'next/server';

interface LeadPayload {
  fullName: string;
  phoneOrZalo: string;
  email?: string;
  businessModel: 'ca-nhan' | 'ho-kinh-doanh' | 'doanh-nghiep';
  interestType: 'free' | 'mythos' | 'custom-role' | 'it-support';
  billingCycle?: '1m' | '3m' | '6m' | '1y';
  selectedAgentSlug?: string;
  note?: string;
}

const VALID_MODELS = new Set(['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep']);
const VALID_INTERESTS = new Set(['free', 'mythos', 'custom-role', 'it-support']);
const VALID_CYCLES = new Set(['1m', '3m', '6m', '1y']);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<LeadPayload>;

    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const phoneOrZalo = typeof body.phoneOrZalo === 'string' ? body.phoneOrZalo.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : undefined;
    const businessModel =
      typeof body.businessModel === 'string' && VALID_MODELS.has(body.businessModel)
        ? body.businessModel
        : 'ho-kinh-doanh';
    const interestType =
      typeof body.interestType === 'string' && VALID_INTERESTS.has(body.interestType)
        ? body.interestType
        : 'free';
    const billingCycle =
      typeof body.billingCycle === 'string' && VALID_CYCLES.has(body.billingCycle)
        ? body.billingCycle
        : undefined;
    const selectedAgentSlug =
      typeof body.selectedAgentSlug === 'string' ? body.selectedAgentSlug.trim() : undefined;
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : undefined;

    if (!fullName || fullName.length < 2) {
      return NextResponse.json(
        { error: 'Vui lòng nhập họ và tên hợp lệ.' },
        { status: 400 }
      );
    }

    if (!phoneOrZalo || phoneOrZalo.length < 8) {
      return NextResponse.json(
        { error: 'Vui lòng nhập số điện thoại hoặc Zalo hợp lệ.' },
        { status: 400 }
      );
    }

    const sanitizedLead = {
      fullName,
      phoneOrZalo,
      email: email || null,
      businessModel,
      interestType,
      billingCycle: interestType === 'mythos' ? billingCycle ?? '6m' : null,
      selectedAgentSlug: selectedAgentSlug || null,
      note: note || null,
      submittedAt: new Date().toISOString(),
    };

    const webhookUrl = process.env.LEAD_WEBHOOK_URL;
    if (webhookUrl) {
      const webhookRes = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sanitizedLead),
      });

      if (!webhookRes.ok) {
        console.error('[DeepSI /api/lead] Webhook error:', webhookRes.status);
      }
    } else {
      // Safe demo/dev logging without exposing sensitive environment details
      console.info('[DeepSI /api/lead] Demo lead received:', {
        interestType: sanitizedLead.interestType,
        businessModel: sanitizedLead.businessModel,
        billingCycle: sanitizedLead.billingCycle,
        selectedAgentSlug: sanitizedLead.selectedAgentSlug,
        submittedAt: sanitizedLead.submittedAt,
      });
    }

    return NextResponse.json({
      ok: true,
      message:
        'Đã ghi nhận yêu cầu! Đội ngũ IT Support của DeepSI sẽ liên hệ bạn qua Zalo/SĐT trong thời gian sớm nhất.',
    });
  } catch {
    return NextResponse.json(
      { error: 'Dữ liệu gửi lên không hợp lệ. Vui lòng thử lại.' },
      { status: 400 }
    );
  }
}
