// Readable customer ID shown to customers and staff: PC-10001, PC-10002, ...
// Derived from the account's id, so it is unique, never changes and needs no extra column.
const OFFSET = 10000;
export const customerCode = (id) => `PC-${OFFSET + Number(id)}`;
/** "PC-10427" / "pc10427" / "10427" → 427; anything else → null. */
export function parseCustomerCode(input) {
  const m = /^\s*(?:PC-?)?(\d{5,9})\s*$/i.exec(String(input || ''));
  if (!m) return null;
  const id = Number(m[1]) - OFFSET;
  return id > 0 ? id : null;
}
