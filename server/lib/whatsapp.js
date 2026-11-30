// WhatsApp Cloud API (Meta). Only pre-approved templates can be sent to users who
// have not messaged the business in the last 24h, so every message here is a template.
import config from '../config.js';
import { capture } from './outbox.js';

// "WhatsApp" in the login screen means "a code to your mobile": WhatsApp, or SMS when set up.
export const whatsappAvailable = () => config.whatsapp.enabled || Boolean(config.sms?.authKey && config.sms?.otpTemplateId) || !config.isProd;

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
