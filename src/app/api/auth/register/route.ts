import { NextResponse } from 'next/server';
import { upsertPendingRegistration, type PlanTier } from '@/lib/saasStore';
import { listAgentRoles } from '@/lib/cmsStore';
import type { BusinessModelId } from '@/data/agents';
import type { BillingCycleId } from '@/data/pricing';
import {
  checkRateLimit,
  EMAIL_REGEX,
  generateOtpCode,
  getClientIp,
  hashOtp,
  normalizeEmail,
  validatePasswordStrength,
} from '@/lib/security';
import { sendOtpEmail } from '@/lib/mailer';

const VALID_MODELS = new Set<BusinessModelId>(['ca-nhan', 'ho-kinh-doanh', 'doanh-nghiep']);
const VALID_CYCLES = new Set<BillingCycleId>(['1m', '3m', '6m', '1y']);

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`register:${ip}`, 10, 15 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const email = normalizeEmail(body.email ?? body.contact);
    const password = typeof body.password === 'string' ? body.password : '';
    const businessName = typeof body.businessName === 'string' ? body.businessName.trim() : '';
    const businessModel: BusinessModelId = VALID_MODELS.has(body.businessModel)
      ? body.businessModel
      : 'ho-kinh-doanh';
    const plan: PlanTier = body.plan === 'mythos' ? 'mythos' : 'free';
    const billingCycle: BillingCycleId = VALID_CYCLES.has(body.billingCycle)
      ? body.billingCycle
      : '6m';
    const initialAgentSlug =
      typeof body.agentSlug === 'string' ? body.agentSlug.trim() : undefined;
    const allAgents = initialAgentSlug ? await listAgentRoles() : [];
    const initialAgentId = initialAgentSlug
      ? allAgents.find((a) => a.slug === initialAgentSlug)?.id
      : undefined;

    if (fullName.length < 2 || fullName.length > 80) {
      return NextResponse.json({ error: 'Vui lòng nhập họ và tên hợp lệ.' }, { status: 400 });
    }
    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json({ error: 'Vui lòng nhập địa chỉ Email hợp lệ.' }, { status: 400 });
    }
    const passCheck = validatePasswordStrength(password);
    if (!passCheck.ok) {
      return NextResponse.json({ error: passCheck.error }, { status: 400 });
    }

    const otp = generateOtpCode();
    const otpHash = hashOtp(email, 'register', otp);

    const pendingRes = await upsertPendingRegistration({
      email,
      fullName,
      password,
      businessName: businessName || fullName,
      businessModel,
      plan,
      billingCycle,
      initialAgentId,
      otpHash,
    });

    if (!pendingRes.ok) {
      return NextResponse.json({ error: pendingRes.error }, { status: pendingRes.status });
    }

    await sendOtpEmail({ to: email, otp, purpose: 'register', fullName });

    return NextResponse.json({
      ok: true,
      requiresOtp: true,
      email,
      message: 'Mã OTP 6 số đã được gửi về email của bạn (hiệu lực 15 phút).',
    });
  } catch (err) {
    console.error('[DeepSI /api/auth/register]', err);
    const devDetail =
      process.env.NODE_ENV !== 'production' && err instanceof Error ? ` (${err.message})` : '';
    return NextResponse.json(
      { error: `Không thể khởi tạo đăng ký lúc này. Vui lòng kiểm tra cấu hình DB/SMTP.${devDetail}` },
      { status: 500 }
    );
  }
}
