// Entry for hosts that load the app with require() (Hostinger's LiteSpeed lsnode).
// server/index.js is an ES module with top-level await, which require() cannot load.
import('./index.js').catch((err) => {
  console.error(err);
  process.exit(1);
});
