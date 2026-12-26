import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import config from '../server/config.js';
import { sendWhatsappTemplate, sendWhatsappOtp, whatsappOtpReady } from '../server/lib/whatsapp.js';

const saved = {};
beforeAll(() => {
  saved.isProd = config.isProd;
  saved.whatsapp = { ...config.whatsapp };
  saved.fast2sms = config.fast2sms;
});
afterEach(() => {
  vi.unstubAllGlobals();
  config.isProd = saved.isProd;
  Object.assign(config.whatsapp, saved.whatsapp);
  config.fast2sms = saved.fast2sms;
});

function useFast2sms(templates) {
  config.whatsapp.enabled = true;
  config.whatsapp.provider = 'fast2sms';
  config.fast2sms = { apiKey: 'test-key', phoneNumberId: '5795', templates };
}

describe('Fast2SMS WhatsApp', () => {
  it('sends a template with the ID, 10-digit number and pipe-joined variables', async () => {
    useFast2sms({ parosa_order_placed: '13' });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: true, message: 'Message sent successfully', request_id: 'abc' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await sendWhatsappTemplate('+919876543210', 'parosa_order_placed', ['Asha', 'PRS-1', '₹319.00 | x']);
    expect(r.id).toBe('abc');
    const [url, opts] = fetchMock.mock.calls[0];
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe('https://www.fast2sms.com/dev/whatsapp');
    expect(u.searchParams.get('message_id')).toBe('13');
    expect(u.searchParams.get('phone_number_id')).toBe('5795');
    expect(u.searchParams.get('numbers')).toBe('9876543210');
    expect(u.searchParams.get('variables_values')).toBe('Asha|PRS-1|₹319.00 / x');
    expect(opts.headers.Authorization).toBe('test-key');
  });

  it('skips templates without an ID and reports provider errors', async () => {
    useFast2sms({ parosa_login_otp: '12' });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: false, message: 'Invalid template' }), { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await sendWhatsappTemplate('+919876543210', 'parosa_cart_reminder', ['A'])).skipped).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(sendWhatsappOtp('+919876543210', '123456')).rejects.toThrow(/Invalid template/);
  });

  it('only offers WhatsApp login codes when the OTP template ID is set', () => {
    useFast2sms({});
    expect(whatsappOtpReady()).toBe(false);
    useFast2sms({ parosa_login_otp: '12' });
    expect(whatsappOtpReady()).toBe(true);
  });
});
