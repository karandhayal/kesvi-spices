// Central configuration. Every value comes from the environment and is validated
// once at start-up, so a missing secret fails loudly instead of silently falling
// back to a hard-coded value.
import 'dotenv/config';
import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  APP_URL: z.string().url().default('http://localhost:3000'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),

  DB_DIALECT: z.enum(['mysql', 'sqlite']).default('mysql'),
  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().default(3306),
  DB_NAME: z.string().default('parosa'),
  DB_USER: z.string().default('parosa'),
  DB_PASSWORD: z.string().default(''),
  DB_STORAGE: z.string().default(':memory:'),
  DB_SSL: bool,

  // 32+ random bytes, used to HMAC OTP codes and session tokens before storage.
  APP_SECRET: z.string().min(32, 'APP_SECRET must be at least 32 characters'),

  RAZORPAY_KEY_ID: z.string().default(''),
  RAZORPAY_KEY_SECRET: z.string().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().default(''),

  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_SECURE: z.string().default('true'),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  MAIL_FROM: z.string().default('Parosa <orders@parosa.co.in>'),

  WHATSAPP_TOKEN: z.string().default(''),
  WHATSAPP_PHONE_NUMBER_ID: z.string().default(''),
  WHATSAPP_API_VERSION: z.string().default('v26.0'),
  WHATSAPP_OTP_TEMPLATE: z.string().default('parosa_login_otp'),
  WHATSAPP_TEMPLATE_LANG: z.string().default('en'),

  META_PIXEL_ID: z.string().regex(/^\d*$/).default(''),
  META_CAPI_TOKEN: z.string().default(''),
  META_TEST_EVENT_CODE: z.string().default(''),
  META_API_VERSION: z.string().default('v26.0'),
  FAST2SMS_API_KEY: z.string().default(''),
  FAST2SMS_WA_PHONE_NUMBER_ID: z.string().default(''),
  // Template name → Fast2SMS message ID, e.g. "parosa_login_otp=12,parosa_order_placed=13"
  FAST2SMS_WA_TEMPLATES: z.string().default(''),
  MSG91_AUTH_KEY: z.string().default(''),
  MSG91_OTP_TEMPLATE_ID: z.string().default(''),

  SHIPROCKET_EMAIL: z.string().default(''),
  SHIPROCKET_PASSWORD: z.string().default(''),
  SHIPROCKET_WEBHOOK_TOKEN: z.string().default(''),

  ADMIN_ALERT_EMAIL: z.string().default(''),
  ADMIN_OWNER_EMAIL: z.string().default(''),
  LOG_LEVEL: z.string().default('info'),
  JOBS_ENABLED: z.string().default('true'),
});

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = parsed.data;
  const isProd = env.NODE_ENV === 'production';

  if (isProd) {
    const missing = ['DB_PASSWORD'].filter((k) => !env[k]);
    if (missing.length) throw new Error(`Missing required production settings: ${missing.join(', ')}`);
    // Payments and email can be added after launch: the shop still renders and the
    // features that need them switch off (online payment hidden, email login refused).
    const later = [
      'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET',
      'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS',
    ].filter((k) => !env[k]);
    if (later.length) console.warn(`WARNING: not configured yet, related features are off: ${later.join(', ')}`);
    if (!env.APP_URL.startsWith('https://')) throw new Error('APP_URL must be https in production');
  }

  const appUrl = new URL(env.APP_URL);
  return {
    env: env.NODE_ENV,
    isProd,
    isTest: env.NODE_ENV === 'test',
    port: env.PORT,
    appUrl: appUrl.origin,
    trustProxy: env.TRUST_PROXY,
    secret: env.APP_SECRET,
    logLevel: env.LOG_LEVEL,
    jobsEnabled: env.JOBS_ENABLED === 'true' && env.NODE_ENV !== 'test',
    db: {
      dialect: env.DB_DIALECT,
      host: env.DB_HOST,
      port: env.DB_PORT,
      name: env.DB_NAME,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      storage: env.DB_STORAGE,
      ssl: env.DB_SSL,
    },
    razorpay: {
      keyId: env.RAZORPAY_KEY_ID,
      keySecret: env.RAZORPAY_KEY_SECRET,
      webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
      enabled: Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET),
    },
    mail: {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE !== 'false',
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
      from: env.MAIL_FROM,
      enabled: Boolean(env.SMTP_HOST && env.SMTP_USER),
    },
    whatsapp: {
      token: env.WHATSAPP_TOKEN,
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
      apiVersion: env.WHATSAPP_API_VERSION,
      otpTemplate: env.WHATSAPP_OTP_TEMPLATE,
      lang: env.WHATSAPP_TEMPLATE_LANG,
      enabled: Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID) || Boolean(env.FAST2SMS_API_KEY && env.FAST2SMS_WA_PHONE_NUMBER_ID),
      provider: env.FAST2SMS_API_KEY && env.FAST2SMS_WA_PHONE_NUMBER_ID ? 'fast2sms' : 'meta',
    },
    meta: {
      pixelId: env.META_PIXEL_ID,
      capiToken: env.META_CAPI_TOKEN,
      testEventCode: env.META_TEST_EVENT_CODE,
      apiVersion: env.META_API_VERSION,
      capiEnabled: Boolean(env.META_PIXEL_ID && env.META_CAPI_TOKEN),
    },
    fast2sms: {
      apiKey: env.FAST2SMS_API_KEY,
      phoneNumberId: env.FAST2SMS_WA_PHONE_NUMBER_ID,
      templates: Object.fromEntries(
        env.FAST2SMS_WA_TEMPLATES.split(/[,\n]/).map((pair) => pair.split('=').map((x) => x.trim())).filter(([k, v]) => k && v),
      ),
    },
    sms: { authKey: env.MSG91_AUTH_KEY, otpTemplateId: env.MSG91_OTP_TEMPLATE_ID },
    shiprocket: {
      email: env.SHIPROCKET_EMAIL,
      password: env.SHIPROCKET_PASSWORD,
      webhookToken: env.SHIPROCKET_WEBHOOK_TOKEN,
      enabled: Boolean(env.SHIPROCKET_EMAIL && env.SHIPROCKET_PASSWORD),
    },
    adminAlertEmail: env.ADMIN_ALERT_EMAIL,
    ownerEmail: env.ADMIN_OWNER_EMAIL.trim().toLowerCase(),
  };
}

export const config = load();
export default config;
