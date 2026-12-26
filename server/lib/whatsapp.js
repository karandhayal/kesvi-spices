// WhatsApp templates, sent through Fast2SMS (when FAST2SMS_API_KEY and FAST2SMS_WA_PHONE_NUMBER_ID
// are set) or directly through Meta's WhatsApp Cloud API. Only pre-approved templates can be sent
// to users who have not messaged the business in the last 24h, so every message here is a template.
import config from '../config.js';
import { capture } from './outbox.js';
import logger from './logger.js';

const OTP_TEMPLATE = 'parosa_login_otp';

// Can the login code go out on WhatsApp? With Fast2SMS this needs the OTP template's ID.
export const whatsappOtpReady = () =>
  config.whatsapp.enabled && (config.whatsapp.provider !== 'fast2sms' || Boolean(config.fast2sms.templates[OTP_TEMPLATE]));

// "WhatsApp" in the login screen means "a code to your mobile": WhatsApp, or SMS when set up.
export const whatsappAvailable = () => whatsappOtpReady() || Boolean(config.sms?.authKey && config.sms?.otpTemplateId) || !config.isProd;

// Fast2SMS WhatsApp API: GET https://www.fast2sms.com/dev/whatsapp with the API key in the
// Authorization header; message_id = the approved template's ID in the Fast2SMS panel,
// numbers = 10-digit Indian mobile, variables_values = template variables joined by "|".
async function sendFast2sms(e164, template, params) {
  const messageId = config.fast2sms.templates[template];
  if (!messageId) {
    logger.warn({ template }, 'Fast2SMS: no message ID set for this template in FAST2SMS_WA_TEMPLATES, not sent');
    return { id: null, skipped: true };
  }
  const digits = e164.replace(/\D/g, '');
  if (!/^91\d{10}$/.test(digits)) throw new Error('Fast2SMS WhatsApp sends only to Indian (+91) mobile numbers');
  const q = new URLSearchParams({
    message_id: String(messageId),
    phone_number_id: config.fast2sms.phoneNumberId,
    numbers: digits.slice(2),
  });
  if (params.length) q.set('variables_values', params.map((p) => String(p).replace(/\|/g, '/').slice(0, 500)).join('|'));
  const res = await fetch(`https://www.fast2sms.com/dev/whatsapp?${q}`, {
    headers: { Authorization: config.fast2sms.apiKey },
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.status === false || data?.return === false) {
    const detail = typeof data?.message === 'string' ? data.message : Array.isArray(data?.message) ? data.message.join('; ') : 'unknown error';
    throw new Error(`Fast2SMS WhatsApp send failed (${res.status}): ${detail}`);
  }
  return { id: data?.request_id || null };
}

async function post(body) {
  const url = `https://graph.facebook.com/${config.whatsapp.apiVersion}/${config.whatsapp.phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.whatsapp.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`WhatsApp send failed (${res.status}): ${data?.error?.message || 'unknown error'}`);
    err.providerCode = data?.error?.code;
    throw err;
  }
  return { id: data?.messages?.[0]?.id };
}

const toWa = (e164) => e164.replace(/^\+/, '');

// Authentication template with a one-tap/copy-code button, as Meta requires for OTPs.
export async function sendWhatsappOtp(phone, code) {
  if (!config.whatsapp.enabled) {
    if (config.isProd) throw new Error('WhatsApp is not configured');
    capture({ channel: 'whatsapp', to: phone, text: `Parosa login code: ${code}` });
    return { id: `dev-${Date.now()}` };
  }
  if (config.whatsapp.provider === 'fast2sms') {
    const r = await sendFast2sms(phone, OTP_TEMPLATE, [code]);
    if (r.skipped) throw new Error('WhatsApp login code template is not set up');
    return r;
  }
  return post({
    messaging_product: 'whatsapp',
    to: toWa(phone),
    type: 'template',
    template: {
      name: config.whatsapp.otpTemplate,
      language: { code: config.whatsapp.lang },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
      ],
    },
  });
}

// Utility templates (order updates). `params` fill {{1}}, {{2}}… in the template body.
export async function sendWhatsappTemplate(phone, template, params = [], fallbackText = '') {
  if (!config.whatsapp.enabled) {
    if (config.isProd) throw new Error('WhatsApp is not configured');
    capture({ channel: 'whatsapp', to: phone, text: fallbackText || `${template}: ${params.join(' | ')}` });
    return { id: `dev-${Date.now()}` };
  }
  if (config.whatsapp.provider === 'fast2sms') return sendFast2sms(phone, template, params);
  return post({
    messaging_product: 'whatsapp',
    to: toWa(phone),
    type: 'template',
    template: {
      name: template,
      language: { code: config.whatsapp.lang },
      components: [{ type: 'body', parameters: params.map((p) => ({ type: 'text', text: String(p).slice(0, 1000) })) }],
    },
  });
}
