// SMS login codes through MSG91 (SendOTP v5). India needs a DLT-registered sender and an approved
// OTP template on MSG91; set MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID. We generate and check the code
// ourselves (hashed, with expiry and attempt limits); MSG91 only delivers the text we pass as `otp`.
import config from '../config.js';

export const smsAvailable = () => Boolean(config.sms.authKey && config.sms.otpTemplateId);

export async function sendSmsOtp(phone, code) {
  const mobile = String(phone).replace(/^\+/, ''); // country code included, e.g. 919876543210
  const q = new URLSearchParams({ template_id: config.sms.otpTemplateId, mobile, otp: code, otp_expiry: '10', otp_length: String(code.length), realTimeResponse: '1' });
  const res = await fetch(`https://control.msg91.com/api/v5/otp?${q}`, {
    method: 'POST',
    headers: { authkey: config.sms.authKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.type === 'error') throw new Error(`SMS send failed (${res.status}): ${data.message || 'unknown error'}`);
  return { id: data.request_id || data.message || null };
}
