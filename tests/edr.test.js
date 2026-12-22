const assert = require('assert');
const Edr = require('../js/dmi-edr.js');
const cfg = require('../js/config.js');

const feature = (step, props) => ({ type: 'Feature', properties: Object.assign({ step }, props) });
const wamGeo = { features: [feature('2026-12-17T06:00:00.000Z', { 'significant-wave-height': 0.167, 'mean-wave-dir': 43.2 }),
  feature('2026-12-17T07:00:00.000Z', { 'significant-wave-height': null, 'mean-wave-dir': null })] };
const dkGeo = { features: [feature('2026-12-17T06:00:00.000Z', { 'sea-mean-deviation': 0.3067, 'water-temperature': 3.78 })] };

(async () => {
  // parsePosition
  const p = Edr.parsePosition(wamGeo, ['significant-wave-height', 'mean-wave-dir']);
  assert.deepStrictEqual(p.t, [Date.parse('2026-12-17T06:00:00Z') / 1000, Date.parse('2026-12-17T07:00:00Z') / 1000]);
  assert.deepStrictEqual(p['significant-wave-height'], [0.167, null]);

  // getJson prøver igen efter 429 og giver op efter retries
  let calls = 0, waits = 0;
  const flaky = async () => (++calls < 3 ? { ok: false, status: 429 } : { ok: true, json: async () => ({ ok: 1 }) });
  const j = await Edr.getJson('x', { fetchFn: flaky, sleepFn: async () => waits++ });
  assert.strictEqual(j.ok, 1); assert.strictEqual(calls, 3); assert.strictEqual(waits, 2);
  await assert.rejects(Edr.getJson('x', { fetchFn: async () => ({ ok: false, status: 429 }), sleepFn: async () => {}, retries: 2 }), /429/);
  await assert.rejects(Edr.getJson('x', { fetchFn: async () => ({ ok: false, status: 404 }), sleepFn: async () => {} }), /404/);

  // Tidsgrænse: et kald, der aldrig svarer, eller som går i stå undervejs, afbrydes og prøves igen
  const quick = { timeoutMs: 20, sleepFn: async () => {} };
  const hang = (signal) => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('afbrudt'))));
  let tries = 0;
  await assert.rejects(Edr.getJson('x', { ...quick, retries: 2, fetchFn: (u, { signal }) => { tries++; return hang(signal); } }), /svarede ikke i tide/);
  assert.strictEqual(tries, 3);
  tries = 0;
  const stall = async (u, { signal }) => ({ ok: true, json: () => (++tries === 1 ? hang(signal) : Promise.resolve({ ok: 2 })) });
  assert.strictEqual((await Edr.getJson('x', { ...quick, fetchFn: stall })).ok, 2);
  assert.strictEqual(tries, 2);
  // Netværksfejl
  const down = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(Edr.getJson('x', { ...quick, retries: 0, fetchFn: down }), /svarede med netværksfejl/);

  // fetchEdr samler bølger for begge strækninger + vandstand (m -> cm)
  const urls = [];
  const fetchFn = async (u) => { urls.push(u); return { ok: true, json: async () => (u.includes('wam_dw') ? wamGeo : dkGeo) }; };
  const r = await Edr.fetchEdr(cfg, { fetchFn, sleepFn: async () => {} });
  assert.deepStrictEqual(Object.keys(r.wam), ['aarhus', 'studstrup']);
  assert.deepStrictEqual(r.wam.aarhus.hs, [0.17, null]);
  assert.deepStrictEqual(r.dkss.levelCm, [31]);
  assert.deepStrictEqual(r.dkss.tempC, [3.8]);
  assert.strictEqual(urls.length, 3);
  assert.ok(urls[0].includes('POINT(10.25 56.19)'), urls[0]);
  assert.ok(urls[2].includes('dkss_idw'));

  // punkt på land afvises
  const land = async () => ({ ok: true, json: async () => ({ features: [feature('2026-12-17T06:00:00.000Z', { 'significant-wave-height': null, 'mean-wave-dir': null })] }) });
  await assert.rejects(Edr.fetchEdr(cfg, { fetchFn: land, sleepFn: async () => {} }), /land/);
  console.log('edr.test.js: alle tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
