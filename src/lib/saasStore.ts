import crypto from 'node:crypto';
import type { BusinessModelId } from '@/data/agents';
import type { BillingCycleId } from '@/data/pricing';
import { getDb } from '@/lib/mongodb';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  LOGIN_LOCK_MS,
  MAX_LOGIN_ATTEMPTS,
  MAX_OTP_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  SESSION_TTL_MS,
  verifyOtpHash,
  verifyPassword,
} from '@/lib/security';

export type PlanTier = 'free' | 'mythos';
export type UserRole = 'user' | 'it_support' | 'admin';
export type UserStatus = 'active' | 'suspended';

export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface TicketMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderEmail: string;
  senderRole: UserRole;
  body: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  businessName: string;
  plan: PlanTier;
  type: 'setup-1-1' | 'custom-role' | 'channel-integration' | 'other';
  priority?: TicketPriority;
  relatedChannel?: string;
  agentSlug?: string;
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved';
  assignedToEmail?: string;
  itNote?: string;
  messages?: TicketMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  target: string;
  detail: string;
  createdAt: string;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  kind?: 'knowledge' | 'agent-custom';
  category: 'bang-gia' | 'san-pham' | 'sop-noi-quy' | 'lich-ca' | 'khac';
  content: string;
  active?: boolean;
  targetAgentIds?: string[];
  fileName?: string;
  fileType?: 'pdf' | 'md' | 'txt' | 'csv' | 'json' | 'image' | 'manual';
  fileSizeBytes?: number;
  updatedAt: string;
}

export interface AgentRunLog {
  id: string;
  agentId: string;
  agentTitle: string;
  prompt: string;
  response: string;
  tokensUsed: number;
  createdAt: string;
}

export interface SaaSUser {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  businessName: string;
  businessModel: BusinessModelId;
  plan: PlanTier;
  billingCycle: BillingCycleId;
  tokensUsedThisMonth: number;
  monthlyTokenLimit: number | null;
  activeAgentIds: string[];
  knowledgeDocs: KnowledgeDoc[];
  runLogs: AgentRunLog[];
  emailVerified: boolean;
  role: UserRole;
  status: UserStatus;
  oauthProviders?: {
    google?: string;
    facebook?: string;
  };
  failedLoginAttempts: number;
  lockUntil: Date | null;
  createdAt: string;
}

export interface PendingRegistration {
  email: string;
  fullName: string;
  passwordHash: string;
  businessName: string;
  businessModel: BusinessModelId;
  plan: PlanTier;
  billingCycle: BillingCycleId;
  initialAgentId?: string;
  otpHash: string;
  otpAttempts: number;
  lastSentAt: Date;
  expiresAt: Date; // MongoDB TTL index deletes doc automatically after 15 mins
  createdAt: Date;
}

export interface OtpChallenge {
  email: string;
  purpose: 'reset-password';
  otpHash: string;
  attempts: number;
  lastSentAt: Date;
  expiresAt: Date; // MongoDB TTL index deletes doc automatically after 15 mins
}

export const FREE_MONTHLY_TOKEN_LIMIT = 1_000_000_000;

export async function findUserByEmail(email: string): Promise<SaaSUser | null> {
  const db = await getDb();
  return db.collection<SaaSUser>('users').findOne({ email });
}

export async function findUserById(id: string): Promise<SaaSUser | null> {
  const db = await getDb();
  return db.collection<SaaSUser>('users').findOne({ id });
}

export async function findPendingByEmail(email: string): Promise<PendingRegistration | null> {
  const db = await getDb();
  return db.collection<PendingRegistration>('pending_registrations').findOne({ email });
}

export async function upsertPendingRegistration(input: {
  email: string;
  fullName: string;
  password: string;
  businessName: string;
  businessModel: BusinessModelId;
  plan: PlanTier;
  billingCycle: BillingCycleId;
  initialAgentId?: string;
  otpHash: string;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const db = await getDb();

  const existingVerified = await db.collection<SaaSUser>('users').findOne({ email: input.email });
  if (existingVerified) {
    return { ok: false, error: 'Email này đã được đăng ký. Vui lòng đăng nhập.', status: 409 };
  }

  const existingPending = await db
    .collection<PendingRegistration>('pending_registrations')
    .findOne({ email: input.email });

  const now = new Date();
  if (existingPending && now.getTime() - existingPending.lastSentAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil(
      (OTP_RESEND_COOLDOWN_MS - (now.getTime() - existingPending.lastSentAt.getTime())) / 1000
    );
    return {
      ok: false,
      error: `Vui lòng đợi ${waitSec} giây trước khi gửi lại mã OTP.`,
      status: 429,
    };
  }

  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

  await db.collection<PendingRegistration>('pending_registrations').updateOne(
    { email: input.email },
    {
      $set: {
        email: input.email,
        fullName: input.fullName,
        passwordHash: hashPassword(input.password),
        businessName: input.businessName,
        businessModel: input.businessModel,
        plan: input.plan,
        billingCycle: input.billingCycle,
        initialAgentId: input.initialAgentId,
        otpHash: input.otpHash,
        otpAttempts: 0,
        lastSentAt: now,
        expiresAt,
        createdAt: existingPending?.createdAt ?? now,
      },
    },
    { upsert: true }
  );

  return { ok: true };
}

export async function refreshPendingOtp(
  email: string,
  newOtpHash: string
): Promise<{ ok: true; fullName: string } | { ok: false; error: string; status: number }> {
  const db = await getDb();
  const pending = await db.collection<PendingRegistration>('pending_registrations').findOne({ email });
  if (!pending) {
    return {
      ok: false,
      error: 'Phiên đăng ký đã hết hạn (quá 15 phút) hoặc không tồn tại. Vui lòng đăng ký lại.',
      status: 404,
    };
  }

  const now = new Date();
  if (now.getTime() - pending.lastSentAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil(
      (OTP_RESEND_COOLDOWN_MS - (now.getTime() - pending.lastSentAt.getTime())) / 1000
    );
    return {
      ok: false,
      error: `Vui lòng đợi ${waitSec} giây trước khi gửi lại mã OTP.`,
      status: 429,
    };
  }

  await db.collection<PendingRegistration>('pending_registrations').updateOne(
    { email },
    {
      $set: {
        otpHash: newOtpHash,
        otpAttempts: 0,
        lastSentAt: now,
        expiresAt: new Date(now.getTime() + OTP_TTL_MS),
      },
    }
  );

  return { ok: true, fullName: pending.fullName };
}

export async function verifyPendingAndActivate(
  email: string,
  otp: string
): Promise<{ ok: true; user: SaaSUser } | { ok: false; error: string; status: number }> {
  const db = await getDb();
  const pending = await db.collection<PendingRegistration>('pending_registrations').findOne({ email });

  if (!pending || pending.expiresAt.getTime() <= Date.now()) {
    if (pending) {
      await db.collection('pending_registrations').deleteOne({ email });
    }
    return {
      ok: false,
      error: 'Mã OTP đã hết hạn hoặc tài khoản chưa xác minh đã bị xóa sau 15 phút. Vui lòng đăng ký lại.',
      status: 400,
    };
  }

  if (pending.otpAttempts >= MAX_OTP_ATTEMPTS) {
    return {
      ok: false,
      error: 'Bạn đã nhập sai OTP quá 5 lần. Vui lòng bấm gửi lại mã OTP mới.',
      status: 429,
    };
  }

  const isMatch = verifyOtpHash(email, 'register', otp, pending.otpHash);
  if (!isMatch) {
    const nextAttempts = pending.otpAttempts + 1;
    await db
      .collection<PendingRegistration>('pending_registrations')
      .updateOne({ email }, { $set: { otpAttempts: nextAttempts } });
    const remaining = MAX_OTP_ATTEMPTS - nextAttempts;
    return {
      ok: false,
      error:
        remaining > 0
          ? `Mã OTP chưa đúng. Bạn còn ${remaining} lần thử.`
          : 'Bạn đã nhập sai OTP quá 5 lần. Vui lòng bấm gửi lại mã OTP mới.',
      status: 400,
    };
  }

  const starterAgents = pending.initialAgentId ? [pending.initialAgentId] : [];

  const newUser: SaaSUser = {
    id: `usr_${crypto.randomUUID().slice(0, 8)}`,
    fullName: pending.fullName,
    email: pending.email,
    passwordHash: pending.passwordHash,
    businessName: pending.businessName || pending.fullName,
    businessModel: pending.businessModel,
    plan: pending.plan,
    billingCycle: pending.billingCycle,
    tokensUsedThisMonth: 0,
    monthlyTokenLimit: pending.plan === 'free' ? FREE_MONTHLY_TOKEN_LIMIT : null,
    activeAgentIds: starterAgents,
    knowledgeDocs: [],
    runLogs: [],
    emailVerified: true,
    role: 'user',
    status: 'active',
    failedLoginAttempts: 0,
    lockUntil: null,
    createdAt: new Date().toISOString(),
  };

  await db.collection<SaaSUser>('users').insertOne(newUser);
  await db.collection('pending_registrations').deleteOne({ email });

  return { ok: true, user: newUser };
}

export async function authenticateUser(
  email: string,
  password: string
): Promise<
  | { ok: true; user: SaaSUser }
  | { ok: false; error: string; status: number; requiresOtp?: boolean }
> {
  const db = await getDb();
  const user = await db.collection<SaaSUser>('users').findOne({ email });

  if (!user) {
    // Check if awaiting OTP verification
    const pending = await db
      .collection<PendingRegistration>('pending_registrations')
      .findOne({ email });

    // Constant-time dummy check
    verifyPassword(password, null);

    if (pending && pending.expiresAt.getTime() > Date.now()) {
      return {
        ok: false,
        error: 'Tài khoản chưa xác minh OTP. Vui lòng nhập mã OTP 6 số đã gửi về email.',
        status: 403,
        requiresOtp: true,
      };
    }

    return { ok: false, error: 'Email hoặc mật khẩu chưa chính xác.', status: 401 };
  }

  if (user.status === 'suspended') {
    return {
      ok: false,
      error: 'Tài khoản của bạn đang bị tạm khóa bởi quản trị viên. Vui lòng liên hệ hỗ trợ.',
      status: 403,
    };
  }

  // Check account lockout
  if (user.lockUntil && new Date(user.lockUntil).getTime() > Date.now()) {
    const minsLeft = Math.ceil((new Date(user.lockUntil).getTime() - Date.now()) / 60000);
    return {
      ok: false,
      error: `Tài khoản tạm khóa do nhập sai nhiều lần. Vui lòng thử lại sau ${minsLeft} phút.`,
      status: 423,
    };
  }

  const valid = verifyPassword(password, user.passwordHash);
  if (!valid) {
    const nextFails = (user.failedLoginAttempts ?? 0) + 1;
    const lockUntil = nextFails >= MAX_LOGIN_ATTEMPTS ? new Date(Date.now() + LOGIN_LOCK_MS) : null;
    await db
      .collection<SaaSUser>('users')
      .updateOne({ id: user.id }, { $set: { failedLoginAttempts: nextFails, lockUntil } });

    return {
      ok: false,
      error:
        lockUntil !== null
          ? 'Bạn đã nhập sai mật khẩu quá 5 lần. Tài khoản tạm khóa 15 phút.'
          : 'Email hoặc mật khẩu chưa chính xác.',
      status: lockUntil !== null ? 423 : 401,
    };
  }

  // Reset failed login counter on success
  if (user.failedLoginAttempts > 0 || user.lockUntil) {
    await db
      .collection<SaaSUser>('users')
      .updateOne({ id: user.id }, { $set: { failedLoginAttempts: 0, lockUntil: null } });
  }

  return { ok: true, user };
}

export async function createResetPasswordOtp(
  email: string,
  otpHash: string
): Promise<{ sent: boolean; cooldownSec?: number; fullName?: string }> {
  const db = await getDb();
  const user = await db.collection<SaaSUser>('users').findOne({ email });
  if (!user) {
    // Do not reveal account existence
    return { sent: false };
  }

  const existing = await db
    .collection<OtpChallenge>('otp_challenges')
    .findOne({ email, purpose: 'reset-password' });

  const now = new Date();
  if (existing && now.getTime() - existing.lastSentAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil(
      (OTP_RESEND_COOLDOWN_MS - (now.getTime() - existing.lastSentAt.getTime())) / 1000
    );
    return { sent: false, cooldownSec: waitSec };
  }

  await db.collection<OtpChallenge>('otp_challenges').updateOne(
    { email, purpose: 'reset-password' },
    {
      $set: {
        email,
        purpose: 'reset-password',
        otpHash,
        attempts: 0,
        lastSentAt: now,
        expiresAt: new Date(now.getTime() + OTP_TTL_MS),
      },
    },
    { upsert: true }
  );

  return { sent: true, fullName: user.fullName };
}

export async function verifyAndResetPassword(
  email: string,
  otp: string,
  newPassword: string
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const db = await getDb();
  const challenge = await db
    .collection<OtpChallenge>('otp_challenges')
    .findOne({ email, purpose: 'reset-password' });

  if (!challenge || challenge.expiresAt.getTime() <= Date.now()) {
    return { ok: false, error: 'Mã OTP không hợp lệ hoặc đã hết hạn.', status: 400 };
  }

  if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
    return {
      ok: false,
      error: 'Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu gửi lại mã mới.',
      status: 429,
    };
  }

  const isMatch = verifyOtpHash(email, 'reset-password', otp, challenge.otpHash);
  if (!isMatch) {
    await db
      .collection<OtpChallenge>('otp_challenges')
      .updateOne({ email, purpose: 'reset-password' }, { $set: { attempts: challenge.attempts + 1 } });
    return { ok: false, error: 'Mã OTP chưa chính xác.', status: 400 };
  }

  const user = await db.collection<SaaSUser>('users').findOne({ email });
  if (!user) {
    return { ok: false, error: 'Tài khoản không tồn tại.', status: 404 };
  }

  await db.collection<SaaSUser>('users').updateOne(
    { id: user.id },
    {
      $set: {
        passwordHash: hashPassword(newPassword),
        failedLoginAttempts: 0,
        lockUntil: null,
      },
    }
  );

  await db.collection('otp_challenges').deleteOne({ email, purpose: 'reset-password' });
  // Revoke all existing sessions on password reset
  await db.collection('sessions').deleteMany({ userId: user.id });

  return { ok: true };
}

export async function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  keepSessionTokenHash?: string
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const db = await getDb();
  const user = await db.collection<SaaSUser>('users').findOne({ id: userId });
  if (!user) {
    return { ok: false, error: 'Không tìm thấy tài khoản.', status: 404 };
  }

  if (!verifyPassword(currentPassword, user.passwordHash)) {
    return { ok: false, error: 'Mật khẩu hiện tại chưa chính xác.', status: 400 };
  }

  if (currentPassword === newPassword) {
    return { ok: false, error: 'Mật khẩu mới không được trùng mật khẩu hiện tại.', status: 400 };
  }

  await db
    .collection<SaaSUser>('users')
    .updateOne({ id: user.id }, { $set: { passwordHash: hashPassword(newPassword) } });

  // Revoke all other sessions except the active one
  if (keepSessionTokenHash) {
    await db
      .collection('sessions')
      .deleteMany({ userId: user.id, tokenHash: { $ne: keepSessionTokenHash } });
  } else {
    await db.collection('sessions').deleteMany({ userId: user.id });
  }

  return { ok: true };
}

export async function findOrCreateOAuthUser(input: {
  email: string;
  fullName: string;
  provider: 'google' | 'facebook';
  providerId: string;
  plan?: PlanTier;
  billingCycle?: BillingCycleId;
  initialAgentId?: string;
}): Promise<SaaSUser> {
  const db = await getDb();
  const existing = await db.collection<SaaSUser>('users').findOne({ email: input.email });

  if (existing) {
    // Link OAuth provider ID if not yet linked
    if (existing.oauthProviders?.[input.provider] !== input.providerId) {
      await db.collection<SaaSUser>('users').updateOne(
        { id: existing.id },
        { $set: { [`oauthProviders.${input.provider}`]: input.providerId } }
      );
    }
    return existing;
  }

  // Clean up any pending OTP registration for this email
  await db.collection('pending_registrations').deleteOne({ email: input.email });

  const plan: PlanTier = input.plan === 'mythos' ? 'mythos' : 'free';
  const billingCycle: BillingCycleId = input.billingCycle ?? '6m';
  const starterAgents = input.initialAgentId ? [input.initialAgentId] : [];

  const newUser: SaaSUser = {
    id: `usr_${crypto.randomUUID().slice(0, 8)}`,
    fullName: input.fullName.trim() || input.email.split('@')[0],
    email: input.email,
    passwordHash: '', // OAuth-only account until user sets a password
    businessName: input.fullName.trim() || input.email.split('@')[0],
    businessModel: 'ho-kinh-doanh',
    plan,
    billingCycle,
    tokensUsedThisMonth: 0,
    monthlyTokenLimit: plan === 'free' ? FREE_MONTHLY_TOKEN_LIMIT : null,
    activeAgentIds: starterAgents,
    knowledgeDocs: [],
    runLogs: [],
    emailVerified: true,
    role: 'user',
    status: 'active',
    oauthProviders: { [input.provider]: input.providerId },
    failedLoginAttempts: 0,
    lockUntil: null,
    createdAt: new Date().toISOString(),
  };

  await db.collection<SaaSUser>('users').insertOne(newUser);
  return newUser;
}

export async function updateUser(
  userId: string,
  updater: (user: SaaSUser) => SaaSUser
): Promise<SaaSUser | null> {
  const db = await getDb();
  const current = await db.collection<SaaSUser>('users').findOne({ id: userId });
  if (!current) return null;

  const next = updater(current);
  await db.collection<SaaSUser>('users').replaceOne({ id: userId }, next);
  return next;
}

export async function createSession(userId: string): Promise<string> {
  const db = await getDb();
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  await db.collection('sessions').insertOne({
    tokenHash,
    userId,
    createdAt: now,
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
  });
  return rawToken;
}

export async function getUserBySessionToken(rawToken: string | undefined): Promise<SaaSUser | null> {
  if (!rawToken) return null;
  const db = await getDb();
  const tokenHash = hashSessionToken(rawToken);
  const session = await db
    .collection<{ tokenHash: string; userId: string; expiresAt: Date }>('sessions')
    .findOne({ tokenHash });

  if (!session || new Date(session.expiresAt).getTime() <= Date.now()) {
    return null;
  }

  const user = await db.collection<SaaSUser>('users').findOne({ id: session.userId });
  if (!user || user.status === 'suspended') return null;
  return {
    ...user,
    role: user.role ?? 'user',
    status: user.status ?? 'active',
  };
}

export async function deleteSession(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const db = await getDb();
  await db.collection('sessions').deleteOne({ tokenHash: hashSessionToken(rawToken) });
}

function normalizeTicket(raw: SupportTicket & { _id?: unknown }): SupportTicket {
  const { _id: _omit, ...rest } = raw;
  void _omit;
  const messages: TicketMessage[] =
    Array.isArray(rest.messages) && rest.messages.length > 0
      ? rest.messages
      : [
          {
            id: `msg-init-${rest.id}`,
            senderId: rest.userId,
            senderName: rest.userName || rest.businessName || 'Khách hàng',
            senderEmail: rest.userEmail,
            senderRole: 'user',
            body: rest.description,
            createdAt: rest.createdAt,
          },
          ...(rest.itNote
            ? [
                {
                  id: `msg-note-${rest.id}`,
                  senderId: 'staff',
                  senderName: 'IT Support DeepSI',
                  senderEmail: rest.assignedToEmail || 'support@deepsi.vn',
                  senderRole: 'it_support' as UserRole,
                  body: rest.itNote,
                  createdAt: rest.updatedAt,
                },
              ]
            : []),
        ];
  return {
    ...rest,
    priority: rest.priority ?? 'normal',
    messages,
  };
}

export async function createSupportTicket(input: {
  user: SaaSUser;
  type: SupportTicket['type'];
  priority?: TicketPriority;
  relatedChannel?: string;
  agentSlug?: string;
  subject: string;
  description: string;
}): Promise<SupportTicket> {
  const db = await getDb();
  const now = new Date().toISOString();
  const id = `TK-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const ticket: SupportTicket = {
    id,
    userId: input.user.id,
    userEmail: input.user.email,
    userName: input.user.fullName,
    businessName: input.user.businessName,
    plan: input.user.plan,
    type: input.type,
    priority: input.priority ?? 'normal',
    relatedChannel: input.relatedChannel?.trim() || undefined,
    agentSlug: input.agentSlug || undefined,
    subject: input.subject.trim(),
    description: input.description.trim(),
    status: 'open',
    messages: [
      {
        id: `MSG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        senderId: input.user.id,
        senderName: input.user.fullName,
        senderEmail: input.user.email,
        senderRole: input.user.role,
        body: input.description.trim(),
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
  await db.collection<SupportTicket>('support_tickets').insertOne(ticket);
  return ticket;
}

export async function listUserTickets(userId: string): Promise<SupportTicket[]> {
  const db = await getDb();
  const docs = await db
    .collection<SupportTicket>('support_tickets')
    .find({ userId })
    .sort({ updatedAt: -1, createdAt: -1 })
    .limit(50)
    .toArray();
  return docs.map(normalizeTicket);
}

export async function listAllTickets(statusFilter?: string): Promise<SupportTicket[]> {
  const db = await getDb();
  const query =
    statusFilter && ['open', 'in_progress', 'resolved'].includes(statusFilter)
      ? { status: statusFilter as SupportTicket['status'] }
      : {};
  const docs = await db
    .collection<SupportTicket>('support_tickets')
    .find(query)
    .sort({ updatedAt: -1, createdAt: -1 })
    .limit(100)
    .toArray();
  return docs.map(normalizeTicket);
}

export async function getTicketByIdForActor(
  ticketId: string,
  actor: SaaSUser
): Promise<SupportTicket | null> {
  const db = await getDb();
  const doc = await db.collection<SupportTicket>('support_tickets').findOne({ id: ticketId });
  if (!doc) return null;
  const isStaff = actor.role === 'it_support' || actor.role === 'admin';
  if (!isStaff && doc.userId !== actor.id) return null;
  return normalizeTicket(doc);
}

export async function appendTicketMessage(input: {
  ticketId: string;
  actor: SaaSUser;
  body: string;
}): Promise<SupportTicket | null> {
  const existing = await getTicketByIdForActor(input.ticketId, input.actor);
  if (!existing) return null;

  const db = await getDb();
  const now = new Date().toISOString();
  const msg: TicketMessage = {
    id: `MSG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    senderId: input.actor.id,
    senderName: input.actor.fullName,
    senderEmail: input.actor.email,
    senderRole: input.actor.role,
    body: input.body.trim(),
    createdAt: now,
  };

  const isStaff = input.actor.role === 'it_support' || input.actor.role === 'admin';
  const nextMessages = [...(existing.messages ?? []), msg];
  const nextStatus: SupportTicket['status'] =
    isStaff && existing.status === 'open' ? 'in_progress' : existing.status;

  await db.collection<SupportTicket>('support_tickets').updateOne(
    { id: input.ticketId },
    {
      $set: {
        messages: nextMessages,
        status: nextStatus,
        updatedAt: now,
        ...(isStaff ? { assignedToEmail: input.actor.email, itNote: msg.body } : {}),
      },
    }
  );

  const updated = await db
    .collection<SupportTicket>('support_tickets')
    .findOne({ id: input.ticketId });
  return updated ? normalizeTicket(updated) : null;
}

export async function updateSupportTicket(input: {
  ticketId: string;
  status?: SupportTicket['status'];
  itNote?: string;
  actor: SaaSUser;
}): Promise<SupportTicket | null> {
  const db = await getDb();
  const existingRaw = await db
    .collection<SupportTicket>('support_tickets')
    .findOne({ id: input.ticketId });
  if (!existingRaw) return null;

  const existing = normalizeTicket(existingRaw);
  const now = new Date().toISOString();
  const updateFields: Partial<SupportTicket> = {
    updatedAt: now,
    assignedToEmail: input.actor.email,
  };
  if (input.status) updateFields.status = input.status;
  if (typeof input.itNote === 'string' && input.itNote.trim()) {
    const trimmed = input.itNote.trim();
    updateFields.itNote = trimmed;
    const lastMsg = existing.messages?.[existing.messages.length - 1];
    if (!lastMsg || lastMsg.body !== trimmed) {
      updateFields.messages = [
        ...(existing.messages ?? []),
        {
          id: `MSG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          senderId: input.actor.id,
          senderName: input.actor.fullName,
          senderEmail: input.actor.email,
          senderRole: input.actor.role,
          body: trimmed,
          createdAt: now,
        },
      ];
    }
  }

  await db
    .collection<SupportTicket>('support_tickets')
    .updateOne({ id: input.ticketId }, { $set: updateFields });

  await recordAuditLog({
    actor: input.actor,
    action: 'update_ticket',
    target: input.ticketId,
    detail: `status=${input.status ?? 'unchanged'}`,
  });

  const updated = await db
    .collection<SupportTicket>('support_tickets')
    .findOne({ id: input.ticketId });
  return updated ? normalizeTicket(updated) : null;
}

export async function recordAuditLog(input: {
  actor: SaaSUser;
  action: string;
  target: string;
  detail: string;
}): Promise<void> {
  const db = await getDb();
  const log: AuditLog = {
    id: `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    actorId: input.actor.id,
    actorEmail: input.actor.email,
    actorRole: input.actor.role ?? 'user',
    action: input.action,
    target: input.target,
    detail: input.detail,
    createdAt: new Date().toISOString(),
  };
  await db.collection<AuditLog>('audit_logs').insertOne(log);
}

export async function getAdminOverview() {
  const db = await getDb();
  const [users, tickets, logs] = await Promise.all([
    db.collection<SaaSUser>('users').find({}).sort({ createdAt: -1 }).limit(200).toArray(),
    db.collection<SupportTicket>('support_tickets').find({}).toArray(),
    db.collection<AuditLog>('audit_logs').find({}).sort({ createdAt: -1 }).limit(40).toArray(),
  ]);

  const totalTokensUsed = users.reduce((sum, u) => sum + (u.tokensUsedThisMonth || 0), 0);
  const mythosCount = users.filter((u) => u.plan === 'mythos').length;
  const openTickets = tickets.filter((t) => t.status !== 'resolved').length;

  return {
    stats: {
      totalUsers: users.length,
      freeUsers: users.length - mythosCount,
      mythosUsers: mythosCount,
      totalTokensUsed,
      openTickets,
      totalTickets: tickets.length,
    },
    users: users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      businessName: u.businessName,
      plan: u.plan,
      billingCycle: u.billingCycle,
      role: u.role ?? 'user',
      status: u.status ?? 'active',
      tokensUsedThisMonth: u.tokensUsedThisMonth ?? 0,
      activeAgentsCount: u.activeAgentIds?.length ?? 0,
      createdAt: u.createdAt,
    })),
    auditLogs: logs.map(({ _id: _omit, ...rest }) => {
      void _omit;
      return rest;
    }),
  };
}

export async function adminUpdateUser(input: {
  targetUserId: string;
  role?: UserRole;
  status?: UserStatus;
  plan?: PlanTier;
  actor: SaaSUser;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const db = await getDb();
  const target = await db.collection<SaaSUser>('users').findOne({ id: input.targetUserId });
  if (!target) {
    return { ok: false, error: 'Không tìm thấy người dùng.', status: 404 };
  }

  // Prevent demoting or suspending the last remaining admin
  if (
    target.role === 'admin' &&
    ((input.role && input.role !== 'admin') || input.status === 'suspended')
  ) {
    const adminCount = await db
      .collection<SaaSUser>('users')
      .countDocuments({ role: 'admin', status: { $ne: 'suspended' } });
    if (adminCount <= 1) {
      return {
        ok: false,
        error: 'Không thể hạ quyền hoặc khóa Administrator duy nhất của hệ thống.',
        status: 400,
      };
    }
  }

  const updates: Partial<SaaSUser> = {};
  const details: string[] = [];

  if (input.role && ['user', 'it_support', 'admin'].includes(input.role)) {
    updates.role = input.role;
    details.push(`role=${input.role}`);
  }
  if (input.status && ['active', 'suspended'].includes(input.status)) {
    updates.status = input.status;
    details.push(`status=${input.status}`);
  }
  if (input.plan && ['free', 'mythos'].includes(input.plan)) {
    updates.plan = input.plan;
    updates.monthlyTokenLimit = input.plan === 'free' ? FREE_MONTHLY_TOKEN_LIMIT : null;
    details.push(`plan=${input.plan}`);
  }

  await db.collection<SaaSUser>('users').updateOne({ id: target.id }, { $set: updates });

  if (input.status === 'suspended') {
    await db.collection('sessions').deleteMany({ userId: target.id });
  }

  await recordAuditLog({
    actor: input.actor,
    action: 'admin_update_user',
    target: target.email,
    detail: details.join(', '),
  });

  return { ok: true };
}

export function sanitizeUser(user: SaaSUser) {
  return {
    id: user.id,
    fullName: user.fullName,
    contact: user.email,
    email: user.email,
    businessName: user.businessName,
    businessModel: user.businessModel,
    plan: user.plan,
    billingCycle: user.billingCycle,
    role: user.role ?? 'user',
    status: user.status ?? 'active',
    tokensUsedThisMonth: user.tokensUsedThisMonth,
    monthlyTokenLimit: user.monthlyTokenLimit,
    activeAgentIds: user.activeAgentIds,
    knowledgeDocs: user.knowledgeDocs,
    runLogs: user.runLogs,
    createdAt: user.createdAt,
  };
}
