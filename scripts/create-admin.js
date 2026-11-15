// Creates (or promotes) an admin and sets up their authenticator app (TOTP).
// Usage:
//   npm run create-admin -- --email owner@parosa.co.in [--name "Owner"] [--role admin|staff]
//   npm run create-admin -- --email owner@parosa.co.in --reset-totp
// Admins log in at /login with an email code, then enter the 6-digit authenticator code.
import { createMigrator } from '../server/db/migrator.js';
import { User, Session, sequelize } from '../server/models/index.js';
import { email as emailSchema } from '../server/lib/validators.js';
import { encryptSecret, newTotp } from '../server/services/auth.js';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const email = emailSchema.parse(arg('email') || '');
const role = arg('role') || 'admin';
if (!['admin', 'staff'].includes(role)) throw new Error('--role must be admin or staff');
const reset = process.argv.includes('--reset-totp');

await createMigrator().up();
let user = await User.findOne({ where: { email } });
if (!user) user = await User.create({ email, email_verified_at: new Date(), name: arg('name') || null, role });
else await user.update({ role, status: 'active', ...(arg('name') ? { name: arg('name') } : {}) });

if (!user.totp_secret_enc || reset) {
  const { base32, uri } = newTotp(email);
  await user.update({ totp_secret_enc: encryptSecret(base32), totp_enabled_at: new Date() });
  await Session.update({ revoked_at: new Date() }, { where: { user_id: user.id, revoked_at: null } });
  console.log(`\n${role} account ready: ${email}\n`);
  console.log('Add this account to Google Authenticator / Microsoft Authenticator / Authy:');
  console.log(`  Setup key: ${base32}`);
  console.log(`  Or open this link on the phone: ${uri}\n`);
  console.log('Keep the setup key private. Anyone with it and access to the email inbox can sign in as admin.\n');
} else {
  console.log(`${email} is now ${role}. Existing authenticator kept (use --reset-totp to replace it).`);
}
await sequelize.close();
