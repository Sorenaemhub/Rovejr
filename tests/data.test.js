const assert = require('assert');
const cfg = require('../js/config.js');

// data.js er skrevet til browseren: efterlign det, den bruger
const HOUR = 3600e3, KEY = 'egaa-rovejr-edr-v1', store = {};
let file = null, dmi = null;   // serverens fil og svaret fra DMI. null = fejler
globalThis.self = globalThis;
globalThis.ROVEJR_CONFIG = cfg;
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } } });
globalThis.fetch = async (url) => { assert.ok(String(url).startsWith('data/dmi-edr.json'), url); return file ? { ok: true, json: async () => file } : { ok: false, status: 404 }; };
globalThis.DmiEdr = { fetchEdr: async () => { if (!dmi) throw new Error('DMI svarer ikke'); return dmi; } };
require('../js/data.js');
const D = globalThis.RovejrData;

const old = (h) => ({ generated: new Date(Date.now() - h * HOUR).toISOString(), h });
async function edr(cache, snapshot, live) {
  delete store[KEY];
  if (cache != null) store[KEY] = typeof cache === 'string' ? cache : JSON.stringify(old(cache));
  file = snapshot == null ? null : old(snapshot); dmi = live ? old(0) : null;
  const r = await D.edr();
  return [r.source, r.data && r.data.h];
}

(async () => {
  assert.deepStrictEqual(await edr(2, 1, true), ['cache', 2]);
  assert.deepStrictEqual(await edr(4, 1, true), ['snapshot', 1]);
  assert.strictEqual(JSON.parse(store[KEY]).h, 1);                       // gemmes til næste gang
  assert.deepStrictEqual(await edr(4, 8, true), ['live', 0]);
  assert.deepStrictEqual(await edr(null, 6.9, true), ['snapshot', 6.9]);
  assert.deepStrictEqual(await edr(null, 7, true), ['live', 0]);         // fra 7 timer er filen forældet
  assert.deepStrictEqual(await edr(9, 8, false), ['stale', 8]);          // den nyeste af de gamle
  assert.deepStrictEqual(await edr(8, 9, false), ['stale', 8]);
  assert.deepStrictEqual(await edr(null, null, false), ['none', null]);
  assert.deepStrictEqual(await edr('{ødelagt', null, false), ['none', null]);

  // Alderen følger uret og tidspunktet i data
  assert.ok(Math.abs(D.age(old(2)) - 2 * HOUR) < 1000);
  assert.strictEqual(D.age(null), Infinity);
  console.log('data.test.js: alle tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
