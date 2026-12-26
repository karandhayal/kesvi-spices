// Login with a one-time code sent by email or WhatsApp. No passwords are stored.
// The first successful login creates the customer profile automatically.
import crypto from 'node:crypto';
import { Op } from 'sequelize';
import * as OTPAuth from 'otpauth';
import config from '../config.js';
import { OtpChallenge, Session, User, sequelize } from '../models/index.js';
import { hmac, otpCode, randomToken, safeEqual } from '../lib/crypto.js';
import { badRequest, forbidden, tooMany, unauthorized } from '../lib/errors.js';
import { sendMail } from '../lib/mailer.js';
import { sendWhatsappOtp, whatsappOtpReady } from '../lib/whatsapp.js';
import { sendSmsOtp, smsAvailable } from '../lib/sms.js';
import logger from '../lib/logger.js';

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_PER_DESTINATION_PER_HOUR = 8;
const MAX_PER_IP_PER_HOUR = 20;

export const CUSTOMER_SESSION = { absoluteMs: 30 * 24 * 3600e3, idleMs: 30 * 24 * 3600e3 };
export const ADMIN_SESSION = { absoluteMs: 12 * 3600e3, idleMs: 30 * 60e3 };

const destHash = (channel, destination) => hmac(`${channel}:${destination}`);
const codeHash = (challengeKey, code) => hmac(`otp:${challengeKey}:${code}`);

/** Send a login (or verification) code. Responds the same whether or not an account exists. */
export async function requestOtp({ channel, destination, purpose = 'login', ip }) {
  const dHash = destHash(channel, destination);
  const ipHash = ip ? hmac(ip) : null;
  const hourAgo = new Date(Date.now() - 3600e3);

  const recent = await OtpChallenge.findAll({
    where: { destination_hash: dHash, created_at: { [Op.gte]: hourAgo } },
    order: [['created_at', 'DESC']],
    attributes: ['created_at', 'purpose'],
  });
  const lastSamePurpose = recent.find((r) => r.purpose === purpose);
  if (lastSamePurpose && Date.now() - new Date(lastSamePurpose.created_at).getTime() < RESEND_COOLDOWN_MS) {
    throw tooMany('Please wait 30 seconds before requesting another code.');
  }
  if (recent.length >= MAX_PER_DESTINATION_PER_HOUR) throw tooMany('Too many codes requested. Try again in an hour.');
  if (ipHash) {
    const ipCount = await OtpChallenge.count({ where: { ip_hash: ipHash, created_at: { [Op.gte]: hourAgo } } });
    if (ipCount >= MAX_PER_IP_PER_HOUR) throw tooMany();
  }

  // Blocked accounts get the same response but no code.
  const existing = await findUserByDestination(channel, destination);
  if (existing && (existing.status !== 'active' || existing.deleted_at)) return { sent: true };

  const code = otpCode();
  const salt = randomToken(9);
  await OtpChallenge.update(
    { consumed_at: new Date() },
    { where: { destination_hash: dHash, purpose, consumed_at: null } },
  );
  await OtpChallenge.create({
    channel,
    destination_hash: dHash,
    purpose,
    code_hash: `${salt}.${codeHash(salt, code)}`,
    expires_at: new Date(Date.now() + OTP_TTL_MS),
    ip_hash: ipHash,
  });

  try {
    if (channel === 'email') {
      await sendMail({
        to: destination,
        subject: `${code} is your Parosa login code`,
        text: `Your Parosa login code is ${code}.\n\nIt expires in 10 minutes. If you did not try to log in, you can ignore this email; nobody can use your account without this code.\n\nNever share this code. Parosa staff will never ask for it.`,
        html: otpEmailHtml(code),
      });
    } else {
      // Mobile code: WhatsApp when set up, SMS when set up; at least one must reach the phone.
      const tries = [];
      if (whatsappOtpReady() || (!config.isProd && !smsAvailable())) tries.push(sendWhatsappOtp(destination, code));
      if (smsAvailable()) tries.push(sendSmsOtp(destination, code));
      const results = await Promise.allSettled(tries);
      if (!results.some((r) => r.status === 'fulfilled')) throw results.find((r) => r.status === 'rejected')?.reason || new Error('No mobile channel configured');
    }
  } catch (err) {
    logger.error({ err: err.message, channel }, 'OTP delivery failed');
    throw badRequest(
      channel === 'whatsapp'
        ? 'We could not send a code to this number. Check the number or use email instead.'
        : 'We could not send the email. Check the address and try again.',
    );
  }
  return { sent: true };
}

/** Check a code. Returns true once, then the code is spent. */
export async function checkOtp({ channel, destination, purpose = 'login', code }) {
  const dHash = destHash(channel, destination);
  const challenge = await OtpChallenge.findOne({
    where: { destination_hash: dHash, purpose, consumed_at: null, expires_at: { [Op.gt]: new Date() } },
    order: [['created_at', 'DESC']],
  });
  const invalid = badRequest('That code is incorrect or has expired. Request a new one.', { code: 'OTP_INVALID' });
  if (!challenge) throw invalid;

  // Atomic attempt counter so parallel guesses cannot exceed the limit.
  await OtpChallenge.increment('attempts', { where: { id: challenge.id } });
  await challenge.reload();
  if (challenge.attempts > OTP_MAX_ATTEMPTS) {
    await challenge.update({ consumed_at: new Date() });
    throw badRequest('Too many incorrect attempts. Request a new code.', { code: 'OTP_LOCKED' });
  }
  const [salt, expected] = String(challenge.code_hash).split('.');
  if (typeof code !== 'string' || !/^\d{6}$/.test(code) || !safeEqual(codeHash(salt, code), expected)) throw invalid;

  const [consumed] = await OtpChallenge.update(
    { consumed_at: new Date() },
    { where: { id: challenge.id, consumed_at: null } },
  );
  if (consumed !== 1) throw invalid;
  return true;
}

export function findUserByDestination(channel, destination) {
  return User.findOne({ where: channel === 'email' ? { email: destination } : { phone: destination } });
}

/** Verify a login code, creating the account on first login. */
export async function loginWithOtp({ channel, destination, code }) {
  await checkOtp({ channel, destination, purpose: 'login', code });
  const now = new Date();
  return sequelize.transaction(async (transaction) => {
    let user = await User.findOne({
      where: channel === 'email' ? { email: destination } : { phone: destination },
      transaction,
      lock: transaction.LOCK?.UPDATE,
    });
    let isNew = false;
    if (!user) {
      isNew = true;
      user = await User.create(
        channel === 'email'
          ? { email: destination, email_verified_at: now, last_login_at: now }
          : { phone: destination, phone_verified_at: now, last_login_at: now },
        { transaction },
      );
    } else {
      if (user.status !== 'active' || user.deleted_at) throw forbidden('This account is not active. Contact support.');
      const patch = { last_login_at: now };
      if (channel === 'email' && !user.email_verified_at) patch.email_verified_at = now;
      if (channel === 'whatsapp' && !user.phone_verified_at) patch.phone_verified_at = now;
      await user.update(patch, { transaction });
    }
    return { user, isNew };
  });
}

/** Add or change the second contact on a profile after proving ownership with a code. */
export async function verifyContact(user, { channel, destination, code }) {
  await checkOtp({ channel, destination, purpose: 'verify_contact', code });
  const taken = await findUserByDestination(channel, destination);
  if (taken && taken.id !== user.id) {
    throw badRequest(
      channel === 'email'
        ? 'This email is already used by another Parosa account.'
        : 'This number is already used by another Parosa account.',
    );
  }
  const now = new Date();
  await user.update(
    channel === 'email' ? { email: destination, email_verified_at: now } : { phone: destination, phone_verified_at: now },
  );
  return user;
}

// ---- Sessions -------------------------------------------------------------

export async function createSession(user, { ip, userAgent }) {
  const token = randomToken(32);
  const policy = user.role === 'customer' ? CUSTOMER_SESSION : ADMIN_SESSION;
  const now = Date.now();
  const session = await Session.create({
    user_id: user.id,
    token_hash: hmac(`session:${token}`),
    expires_at: new Date(now + policy.absoluteMs),
    idle_expires_at: new Date(now + policy.idleMs),
    last_seen_at: new Date(now),
    ip_hash: ip ? hmac(ip) : null,
    user_agent: userAgent ? String(userAgent).slice(0, 255) : null,
  });
  return { token, session, maxAgeMs: policy.absoluteMs };
}

export async function resolveSession(token) {
  if (!token || typeof token !== 'string' || token.length > 100) return null;
  const session = await Session.findOne({
    where: { token_hash: hmac(`session:${token}`), revoked_at: null },
    include: [{ model: User, as: 'user' }],
  });
  if (!session || !session.user) return null;
  const now = Date.now();
  if (new Date(session.expires_at).getTime() < now || new Date(session.idle_expires_at).getTime() < now) return null;
  if (session.user.status !== 'active' || session.user.deleted_at) return null;

  const policy = session.user.role === 'customer' ? CUSTOMER_SESSION : ADMIN_SESSION;
  const lastSeen = new Date(session.last_seen_at || 0).getTime();
  // Slide the idle window, but write at most once a minute.
  if (now - lastSeen > 60_000) {
    session.last_seen_at = new Date(now);
    session.idle_expires_at = new Date(Math.min(now + policy.idleMs, new Date(session.expires_at).getTime()));
    await session.save({ silent: true });
  }
  return session;
}

export async function revokeSession(sessionId) {
  await Session.update({ revoked_at: new Date() }, { where: { id: sessionId, revoked_at: null } });
}

export async function revokeAllSessions(userId, exceptId) {
  const where = { user_id: userId, revoked_at: null };
  if (exceptId) where.id = { [Op.ne]: exceptId };
  await Session.update({ revoked_at: new Date() }, { where });
}

// ---- Admin second factor (TOTP) ---------------------------------------------

const totpKey = () => crypto.createHash('sha256').update(`${config.secret}:totp`).digest();

export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', totpKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), enc].map((b) => b.toString('base64url')).join('.');
}

export function decryptSecret(blob) {
  const [iv, tag, enc] = String(blob).split('.').map((s) => Buffer.from(s, 'base64url'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', totpKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}

export function newTotp(label) {
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({ issuer: 'Parosa Admin', label, secret, digits: 6, period: 30 });
  return { base32: secret.base32, uri: totp.toString() };
}

const usedTotp = new Map(); // userId -> last accepted time-step, blocks replay within the window

export async function verifyAdminTotp(session, code) {
  const user = session.user;
  if (!['admin', 'staff'].includes(user.role)) throw forbidden();
  if (!user.totp_secret_enc) throw forbidden('Two-factor authentication is not set up for this account yet.');
  if (!/^\d{6}$/.test(String(code || ''))) throw badRequest('Enter the 6-digit code from your authenticator app.');
  const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(decryptSecret(user.totp_secret_enc)), digits: 6, period: 30 });
  const delta = totp.validate({ token: String(code), window: 1 });
  if (delta === null) throw unauthorized('That authenticator code is not valid.');
  const step = Math.floor(Date.now() / 30_000) + delta;
  if (usedTotp.get(user.id) === step) throw unauthorized('That code was already used. Wait for the next one.');
  usedTotp.set(user.id, step);
  if (!user.totp_enabled_at) await user.update({ totp_enabled_at: new Date() }); // first code confirms the setup
  await session.update({ mfa_verified_at: new Date() });
  return true;
}

// First-time authenticator setup in the browser, for an admin whose authenticator has not been
// confirmed yet (the owner promoted through ADMIN_OWNER_EMAIL). Once a code has been accepted,
// setup is closed; replacing it needs the create-admin script with --reset-totp.
export async function startAdminTotpSetup(session) {
  const user = session.user;
  if (!['admin', 'staff'].includes(user.role)) throw forbidden();
  if (user.totp_enabled_at) throw forbidden('Your authenticator is already set up.');
  const { base32, uri } = newTotp(user.email || user.phone || `user-${user.id}`);
  await user.update({ totp_secret_enc: encryptSecret(base32) });
  return { setupKey: base32, uri };
}

function otpEmailHtml(code) {
  return `<!doctype html><html><body style="margin:0;background:#EEF1F6;font-family:Arial,Helvetica,sans-serif;color:#1D2B4F">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:4px" cellpadding="0" cellspacing="0">
<tr><td style="padding:28px 28px 8px;font-size:22px;font-weight:700">Parosa</td></tr>
<tr><td style="padding:8px 28px;font-size:16px;line-height:24px">Your login code is</td></tr>
<tr><td style="padding:4px 28px 16px;font-size:36px;font-weight:700;letter-spacing:8px">${code}</td></tr>
<tr><td style="padding:0 28px 28px;font-size:14px;line-height:21px;color:#5B6478">It expires in 10 minutes. If you did not try to log in, ignore this email. Parosa staff will never ask for this code.</td></tr>
</table></td></tr></table></body></html>`;
}
