import pino from 'pino';
import config from '../config.js';

// Personal data and secrets are redacted from every log line.
export const logger = pino({
  level: config.isTest ? 'silent' : config.logLevel,
  redact: {
    paths: [
      'phone', '*.phone', 'email', '*.email', 'otp', '*.otp', 'code', '*.code',
      'address', '*.address', 'token', '*.token', 'password', '*.password',
      'req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]',
    ],
    censor: '[redacted]',
  },
});
export default logger;
