// MariaDB (Hostinger) stores JSON columns as LONGTEXT, so mysql2 can return them as
// strings. These getters always hand the app real arrays/objects.
const parseJson = (value) => {
  let v = value;
  for (let i = 0; i < 2 && typeof v === 'string'; i++) {
    try { v = JSON.parse(v); } catch { return null; }
  }
  return v ?? null;
};

const jsonGetter = (field, fallback = null) =>
  function get() {
    const v = parseJson(this.getDataValue(field));
    return v ?? (typeof fallback === 'function' ? fallback() : fallback);
  };

module.exports = { parseJson, jsonGetter };
