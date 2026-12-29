import nodemailer from 'nodemailer';

export type OtpEmailPurpose = 'register' | 'reset-password';

function getTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || '587');
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === 'true' || port === 465,
    auth: { user, pass },
  });
}

export async function sendOtpEmail(params: {
  to: string;
  otp: string;
  purpose: OtpEmailPurpose;
  fullName?: string;
}): Promise<{ delivered: boolean; mode: 'smtp' | 'dev-log' }> {
  const { to, otp, purpose, fullName } = params;
  const isRegister = purpose === 'register';

  const subject = isRegister
    ? `[deepsi] Mã OTP xác minh tài khoản: ${otp}`
    : `[deepsi] Mã OTP đặt lại mật khẩu: ${otp}`;

  const actionTitle = isRegister
    ? 'Xác minh đăng ký tài khoản deepsi'
    : 'Yêu cầu đặt lại mật khẩu deepsi';

  const actionDesc = isRegister
    ? 'Vui lòng nhập mã OTP 6 chữ số bên dưới để hoàn tất kích hoạt tài khoản. Nếu bạn không xác minh trong vòng 15 phút, thông tin đăng ký sẽ tự động bị xóa khỏi hệ thống.'
    : 'Vui lòng nhập mã OTP 6 chữ số bên dưới để đặt lại mật khẩu mới. Mã có hiệu lực trong 15 phút. Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email.';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #CBD5E1; background: #FFFFFF;">
      <div style="background: #EFF6FF; border-bottom: 1px solid #BAE6FD; padding: 20px 24px;">
        <span style="font-size: 20px; font-weight: 700; color: #0F172A;">deep</span><span style="font-size: 20px; font-weight: 700; color: #0EA5E9;">si</span>
      </div>
      <div style="padding: 24px; color: #0F172A;">
        <h2 style="margin: 0 0 12px 0; font-size: 18px;">${actionTitle}</h2>
        <p style="margin: 0 0 16px 0; font-size: 14px; color: #475569; line-height: 1.6;">
          Xin chào ${fullName ? fullName : 'bạn'},<br/>
          ${actionDesc}
        </p>
        <div style="background: #EFF6FF; border: 1px solid #0369A1; padding: 16px; text-align: center; margin: 20px 0;">
          <span style="font-family: monospace; font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #0369A1;">${otp}</span>
        </div>
        <p style="margin: 0; font-size: 12px; color: #64748B;">
          Không chia sẻ mã OTP này cho bất kỳ ai. Hiệu lực: 15 phút.
        </p>
      </div>
    </div>
  `;

  const text = `${actionTitle}\n\nMã OTP của bạn: ${otp}\nHiệu lực: 15 phút.\n\n${actionDesc}`;

  const transporter = getTransporter();
  if (!transporter) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SMTP service is not configured.');
    }
    console.info(`[DeepSI Dev SMTP] To: ${to} | Purpose: ${purpose} | OTP: ${otp}`);
    return { delivered: true, mode: 'dev-log' };
  }

  const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@deepsi.vn';
  await transporter.sendMail({ from, to, subject, text, html });
  return { delivered: true, mode: 'smtp' };
}
