import crypto from 'node:crypto';
import { evaluatePasswordRules } from '@/lib/passwordPolicy';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const OTP_REGEX = /^\d{6}$/;

export const OTP_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const MAX_OTP_ATTEMPTS = 5;
export const MAX_LOGIN_ATTEMPTS = 5;
export const LOGIN_LOCK_MS = 15 * 60 * 1000; // 15 minutes
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// Pre-computed dummy scrypt hash to equalize timing when user does not exist
const DUMMY_SALT = '00112233445566778899aabbccddeeff';
const DUMMY_HASH = crypto.scryptSync('dummy-password-for-timing', DUMMY_SALT, 64).toString('hex');

export function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function validatePasswordStrength(password: unknown): { ok: boolean; error?: string } {
  if (typeof password !== 'string') {
    return { ok: false, error: 'Mật khẩu không hợp lệ.' };
  }
  const result = evaluatePasswordRules(password);
  if (!result.isValid) {
    return { ok: false, error: result.firstError };
  }
  return { ok: true };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash) {
    // Run scrypt anyway to mitigate user-enumeration timing side-channels
    crypto.scryptSync(password, DUMMY_SALT, 64);
    Buffer.from(DUMMY_HASH, 'hex');
    return false;
  }

  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

function getOtpSecret(): string {
  return process.env.OTP_SECRET || 'deepsi-dev-otp-secret-change-in-prod';
}

export function hashOtp(email: string, purpose: string, otp: string): string {
  return crypto
    .createHmac('sha256', getOtpSecret())
    .update(`${purpose}:${email}:${otp}`)
    .digest('hex');
}

export function verifyOtpHash(
  email: string,
  purpose: string,
  otp: string,
  expectedHash: string
): boolean {
  const actual = Buffer.from(hashOtp(email, purpose, otp), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

// Sliding-window in-memory rate limiter for auth endpoints
const globalForRate = globalThis as unknown as {
  _deepsiRateMap?: Map<string, number[]>;
};

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  if (!globalForRate._deepsiRateMap) {
    globalForRate._deepsiRateMap = new Map();
  }
  const map = globalForRate._deepsiRateMap;
  const now = Date.now();
  const timestamps = (map.get(key) ?? []).filter((t) => now - t < windowMs);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    map.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  map.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') || 'unknown';
}
