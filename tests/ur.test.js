const assert = require('assert');
const cfg = require('../js/config.js');
const U = require('../scripts/ur-tekst.js');

const now = Date.UTC(2026, 11, 22, 10, 17), t0 = Date.UTC(2026, 11, 22, 0) / 1000;   // kl. 11.17 dansk tid
const time = Array.from({ length: 72 }, (_, i) => t0 + i * 3600), all = (v) => time.map(() => v);
const om = () => Array.from({ length: 6 }, () => ({ hourly: { time, wind_speed_10m: all(3), wind_direction_10m: all(90), wind_gusts_10m: all(5),
  weather_code: all(0), cloud_cover: all(0), visibility: all(24000), temperature_2m: all(6), relative_humidity_2m: all(70), precipitation: all(0), is_day: all(1) } }));
const edr = { wam: { aarhus: { t: time, hs: all(0.2) }, studstrup: { t: time, hs: all(0.35) } } };
const I = 10, KEY = '2026-12-22-11';                                                 // timen kl. 11 dansk tid
const text = (change, e = edr) => { const o = om(); if (change) change(o); return U.build(o, e, cfg, now)[KEY]; };
const wind = (o, points, v, dir, gust) => points.forEach((p) => { const h = o[p].hourly; ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m'].forEach((k) => (h[k] = h[k].slice()));
  h.wind_speed_10m[I] = v; h.wind_direction_10m[I] = dir; h.wind_gusts_10m[I] = gust; });

// Nøgler: dansk tid, kun 8 timer frem, så en gammel fil ikke har svar på den aktuelle time
const keys = Object.keys(U.build(om(), edr, cfg, now)).slice(1);
assert.deepStrictEqual([keys[0], keys[7], keys.length], ['2026-12-22-11', '2026-12-22-18', 8]);
assert.strictEqual(U.hourKey(Date.UTC(2026, 6, 1, 22) / 1000, cfg.timezone), '2026-07-02-00');   // sommertid og midnat

assert.strictEqual(text(), 'Bedst: Aarhus\n🟢 Aarhus: Rovejr\n3,0 m/s fra Ø, stød 5,0\n🟢 Studstrup: Rovejr\n3,0 m/s fra Ø, stød 5,0\nSol, 6 °C\nKl. 11.00 · hentet 11.17');
assert.ok(text(null, null).startsWith('Næsten ens forhold\n'));                       // uden bølgedata

// Gul, rød og kraftige vindstød
let s = text((o) => { wind(o, [0, 1, 2], 5.5, 90, 7.5); wind(o, [3, 4, 5], 6.5, 90, 8.5); });
assert.ok(s.includes('🟡 Aarhus: Grænsetilfælde') && s.includes('🔴 Studstrup: Ikke rovejr\n6,5 m/s fra Ø, stød 8,5 ⚠️') && s.startsWith('Bedst: Aarhus'));
// Den værste del af strækningen bestemmer
assert.ok(text((o) => wind(o, [2], 7, 90, 8)).includes('🔴 Aarhus: Ikke rovejr'));
// Mangler vinden i ét punkt, må strækningen aldrig være grøn eller bedst
s = text((o) => wind(o, [4], null, 90, null));
assert.ok(s.startsWith('Mangler data\n') && s.includes('⚪ Studstrup: Mangler data') && !s.includes('🟢 Studstrup'));
// Mørke og tåge på kun den ene strækning vises
s = text((o) => { o[4].hourly.visibility = all(300); o[1].hourly.is_day = all(0); });
assert.ok(/Aarhus: .*mørkt/.test(s) && /Studstrup: Tåge/.test(s));
console.log('ur.test.js: alle tests ok');
