const assert = require('assert');
const cfg = require('../js/config.js');
const U = require('../scripts/ur-tekst.js');

const now = Date.UTC(2026, 11, 22, 10, 17), t0 = Date.UTC(2026, 11, 22, 0) / 1000;   // kl. 11.17 dansk tid
const time = Array.from({ length: 72 }, (_, i) => t0 + i * 3600), all = (v) => time.map(() => v);
const om = () => Array.from({ length: 6 }, () => ({ hourly: { time, wind_speed_10m: all(3), wind_direction_10m: all(90), wind_gusts_10m: all(5),
  weather_code: all(0), cloud_cover: all(0), visibility: all(24000), temperature_2m: all(6), relative_humidity_2m: all(70), precipitation: all(0), precipitation_probability: all(0), is_day: all(1) } }));
// Vandstand: højvande +30 kl. 14, lavvande -30 kl. 20 (dansk tid), derefter stigende
const tide = time.map((_, i) => Math.round(30 * Math.cos((i - 13) * Math.PI / 6)));
const edr = { generated: new Date(now).toISOString(), dkss: { t: time, levelCm: tide }, wam: { aarhus: { t: time, hs: all(0.2) }, studstrup: { t: time, hs: all(0.35) } } };
const I = 10, KEY = '2026-12-22-11';                                                 // timen kl. 11 dansk tid
const text = (change, e = edr) => { const o = om(); if (change) change(o); return U.build(o, e, cfg, now)[KEY]; };
const wind = (o, points, v, dir, gust) => points.forEach((p) => { const h = o[p].hourly; ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m'].forEach((k) => (h[k] = h[k].slice()));
  h.wind_speed_10m[I] = v; h.wind_direction_10m[I] = dir; h.wind_gusts_10m[I] = gust; });

// Nøgler: dansk tid, kun 8 timer frem, så en gammel fil ikke har svar på den aktuelle time
const keys = Object.keys(U.build(om(), edr, cfg, now)).slice(1);
assert.deepStrictEqual([keys[0], keys[7], keys.length], ['2026-12-22-11', '2026-12-22-18', 8]);
assert.strictEqual(U.hourKey(Date.UTC(2026, 6, 1, 22) / 1000, cfg.timezone), '2026-07-02-00');   // sommertid og midnat

assert.strictEqual(text(), '★ Aarhus\n🟢 Aarhus\n3,0 m/s Ø (5,0)\n🟢 Studstrup\n3,0 m/s Ø (5,0)\nVand 0 ↑ 14.00\n💧0 % · Hentet 11.17\nSol, 6 °C');
assert.ok(text(null, null).startsWith('Næsten ens forhold\n'));                       // uden bølgedata

assert.ok(text(null, null).includes('\nVand: mangler\n'));
const at = (h, e = edr) => U.build(om(), e, cfg, now)['2026-12-22-' + h];
assert.ok(at(14).includes('\nVand +30 ↓ 20.00\n'));                                    // vender ved højvande
assert.ok(at(18).includes('\n⚠️ Vand -15 ↓ 20.00\n'));                                 // lavt vand advarer
assert.ok(text(null, { ...edr, dkss: { t: time, levelCm: all(5) } }).includes('\nVand +5 cm\n'));     // ingen vending i sigte
assert.ok(text(null, { ...edr, dkss: { t: time, levelCm: all(null) } }).includes('\nVand: mangler\n'));
// Over 7 timer gammel DMI-prognose: hverken vandstand eller bølger bruges
const old = (h) => ({ ...edr, generated: new Date(now - h * 3600e3).toISOString() });
assert.ok(text(null, old(6.9)).startsWith('★ Aarhus') && text(null, old(6.9)).includes('Vand 0'));
assert.ok(text(null, old(7)).startsWith('Næsten ens') && text(null, old(7)).includes('Vand: mangler'));
assert.ok(at(13, old(6)).includes('Vand: mangler'));                                   // for gammel, når timen kommer

// Gul, rød og kraftige vindstød
let s = text((o) => { wind(o, [0, 1, 2], 5.5, 90, 7.5); wind(o, [3, 4, 5], 6.5, 90, 8.5); });
assert.ok(s.includes('🟡 Aarhus\n') && s.includes('🔴 Studstrup\n6,5 m/s Ø (8,5) ⚠️') && s.startsWith('★ Aarhus\n'));
// Den værste del af strækningen bestemmer
assert.ok(text((o) => wind(o, [2], 7, 90, 8)).includes('🔴 Aarhus\n7,0'));
// Mangler vinden i ét punkt, må strækningen aldrig være grøn eller bedst
s = text((o) => wind(o, [4], null, 90, null));
assert.ok(s.startsWith('Mangler data\n') && s.includes('⚪ Studstrup\nMangler data') && !s.includes('🟢 Studstrup'));
// Mørke og tåge på kun den ene strækning vises
s = text((o) => { o[4].hourly.visibility = all(300); o[1].hourly.is_day = all(0); });
assert.ok(/Aarhus: .*mørkt/.test(s) && /Studstrup: Tåge/.test(s));
// Nedbør: tallet for timen kl. 11-12 står ved kl. 12 (I + 1)
const rainy = (o, prob, mm) => o.forEach(({ hourly: h }) => { h.precipitation_probability = all(0); h.precipitation = all(0);
  h.precipitation_probability[I + 1] = prob; h.precipitation[I + 1] = mm; });
assert.ok(text((o) => rainy(o, 87, 0.9)).includes('\n💧87 % · Hentet 11.17\n'));
assert.ok(text((o) => rainy(o, 13, 0.3)).includes('\n💧0,3 mm · Hentet 11.17\n'));      // lav procent, men DMI venter regn
assert.ok(text((o) => rainy(o, null, 0)).includes('\n💧– · Hentet 11.17\n'));
assert.ok(text((o) => rainy(o, 87, 0.9)).includes('🟢 Aarhus'));                         // regn ændrer ikke vindens farve

console.log('ur.test.js: alle tests ok');
