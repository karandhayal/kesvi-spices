import nodemailer from 'nodemailer';
import config from '../config.js';
import { capture } from './outbox.js';

let transport = null;
function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: config.mail.host,
      port: config.mail.port,
      secure: config.mail.secure,
      auth: { user: config.mail.user, pass: config.mail.pass },
    });
  }
  return transport;
}

export async function sendMail({ to, subject, text, html, attachments }) {
  if (!config.mail.enabled) {
    if (config.isProd) throw new Error('Email is not configured');
    capture({ channel: 'email', to, subject, text });
    return { id: `dev-${Date.now()}` };
  }
  const info = await getTransport().sendMail({ from: config.mail.from, to, subject, text, html, attachments });
  return { id: info.messageId };
}
