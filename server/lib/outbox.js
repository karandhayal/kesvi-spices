// In development and tests, messages that would go to email/WhatsApp are kept here
// (and printed to the console in development) instead of being sent.
export const outbox = [];
export function capture(message) {
  outbox.push({ ...message, at: new Date() });
  if (outbox.length > 200) outbox.shift();
  if (process.env.NODE_ENV === 'development') {
    console.log(`\n[dev outbox] ${message.channel} → ${message.to}\n${message.subject ? `${message.subject}\n` : ''}${message.text}\n`);
  }
}
