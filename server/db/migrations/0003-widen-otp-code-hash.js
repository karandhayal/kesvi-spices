// otp_challenges.code_hash holds "<salt>.<64-hex hmac>", which is longer than the 64 characters
// the baseline gave it. SQLite ignores the length; MySQL refused the insert, so no code could be sent.
import { DataTypes as T } from 'sequelize';

export async function up({ context: qi }) {
  await qi.changeColumn('otp_challenges', 'code_hash', { type: T.STRING(160), allowNull: false });
}

export async function down({ context: qi }) {
  await qi.changeColumn('otp_challenges', 'code_hash', { type: T.STRING(64), allowNull: false });
}
