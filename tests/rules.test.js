const assert = require('assert');
const R = require('../js/rules.js');
const cfg = require('../js/config.js');
const rules = cfg.rules;

// Retningsinddeling
const cases = [[0, 'N'], [22, 'N'], [23, 'NØ'], [45, 'NØ'], [90, 'Ø'], [135, 'SØ'], [180, 'S'], [225, 'SV'],
  [247, 'SV'], [248, 'V'], [270, 'V'], [292, 'V'], [293, 'NV'], [315, 'NV'], [337, 'NV'], [338, 'N'], [360, 'N'], [-10, 'N']];
cases.forEach(([d, c]) => assert.strictEqual(R.compass(d), c, `compass(${d})`));

// Regler: fra havet (NØ, Ø, SØ, S, SV) max 5. Fra land (V, NV, N) max 7.
const at = (speed, deg, gust) => R.assessWind(speed, gust, deg, rules);
['NØ', 'Ø', 'SØ', 'S', 'SV'].forEach((n) => {
  const deg = R.COMPASS.indexOf(n) * 45;
  assert.strictEqual(at(4.9, deg).status, 'go', n + ' 4.9');
  assert.strictEqual(at(5.0, deg).status, 'go', n + ' 5.0 (grænse)');
  assert.strictEqual(at(5.5, deg).status, 'edge', n + ' 5.5');
  assert.strictEqual(at(6.5, deg).status, 'nogo', n + ' 6.5');
  assert.strictEqual(at(5, deg).limit, 5);
  assert.strictEqual(at(5, deg).offshore, false);
});
['V', 'NV', 'N'].forEach((n) => {
  const deg = R.COMPASS.indexOf(n) * 45;
  assert.strictEqual(at(6.9, deg).status, 'go', n + ' 6.9');
  assert.strictEqual(at(7.0, deg).status, 'go', n + ' 7.0 (grænse)');
  assert.strictEqual(at(7.8, deg).status, 'edge', n + ' 7.8');
  assert.strictEqual(at(8.5, deg).status, 'nogo', n + ' 8.5');
  assert.strictEqual(at(7, deg).limit, 7);
  assert.strictEqual(at(7, deg).offshore, true);
});
// samme vind, forskellig retning: 6 m/s er ok fra vest men ikke fra øst
assert.strictEqual(at(6, 270).status, 'go');
assert.strictEqual(at(6, 90).status, 'edge');
assert.strictEqual(at(6.5, 90).status, 'nogo');
// vindstød
assert.strictEqual(at(4, 90, 9).gustWarn, true);
assert.strictEqual(at(4, 90, 7).gustWarn, false);
assert.strictEqual(R.assessWind(null, null, 90, rules), null);

// Værste af to punkter
const a = at(3, 90), b = at(6.5, 90);
assert.strictEqual(R.worse(a, b), b);
assert.strictEqual(R.worse(null, a), a);

// Sammenligning af strækninger
assert.strictEqual(R.compareStretches({ status: 'go', headroom: 1 }, { status: 'edge', headroom: -1 }).best, 'a');
assert.strictEqual(R.compareStretches({ status: 'nogo', headroom: -3 }, { status: 'go', headroom: 1 }).best, 'b');
assert.strictEqual(R.compareStretches({ status: 'nogo', headroom: -3 }, { status: 'nogo', headroom: -3 }).best, 'none');
assert.strictEqual(R.compareStretches({ status: 'go', headroom: 1, wave: 0.3 }, { status: 'go', headroom: 2, wave: 0.2 }).best, 'b');
assert.strictEqual(R.compareStretches({ status: 'go', headroom: 1 }, { status: 'go', headroom: 2 }).best, 'b');
assert.strictEqual(R.compareStretches({ status: 'go', headroom: 1 }, { status: 'go', headroom: 1.1 }).best, 'equal');

// Vejrtype
const W = (o) => R.classifyWeather(Object.assign({ code: 0, cloud: 0, vis: 24000, temp: 5, rh: 70, precip: 0, isDay: 1 }, o), rules);
assert.strictEqual(W({}).key, 'sun');
assert.strictEqual(W({ isDay: 0 }).key, 'clear');
assert.strictEqual(W({ cloud: 50 }).key, 'partly');
assert.strictEqual(W({ cloud: 100 }).key, 'overcast');
assert.strictEqual(W({ code: 61, cloud: 100, precip: 1.2 }).key, 'rain');
assert.strictEqual(W({ code: 45, cloud: 100 }).key, 'fog');
assert.strictEqual(W({ vis: 400, cloud: 100 }).key, 'fog');
assert.strictEqual(W({ temp: -2, rh: 95, cloud: 10 }).key, 'frost');
assert.strictEqual(W({ temp: -2, code: 73, precip: 1 }).key, 'snow');
assert.strictEqual(W({ code: 95 }).key, 'thunder');
assert.strictEqual(W({ cloud: null }).key, 'unknown');

// Vejr i timen fra i til i + 1: regn og torden står ved timens slutning, skyerne ved dens begyndelse
const five = (v) => Array(5).fill(v);
const wx = { hourly: { weather_code: [3, 61, 3, 95, 3], precipitation: [0, 1, 0, 2, 0], cloud_cover: five(90), visibility: five(24000), temperature_2m: five(5), relative_humidity_2m: five(70), is_day: five(1) } };
const before = JSON.stringify(wx);
assert.deepStrictEqual([0, 1, 2, 3, 4].map((i) => R.weatherAt(wx, i, rules).label), ['Regn', 'Overskyet', 'Torden', 'Overskyet', 'Overskyet']);
assert.strictEqual(JSON.stringify(wx), before);                                          // data må ikke ændres
assert.strictEqual(R.weatherAt({ hourly: { ...wx.hourly, weather_code: [3, 3, 3, 3, 61], precipitation: [0, 0, 0, 0, 1] } }, 4, rules).label, 'Regn'); // sidste time bruger plads i

// Dagslys: timen med solopgang (mørk ved i, lys ved i + 1) er med, og ukendt må ikke skjule timen
const light = (...days) => days[0].map((_, i) => R.isLight(days.map((is_day) => ({ hourly: { is_day } })), i));
assert.deepStrictEqual(light([0, 0, 1, 1, 0, 0]), [false, true, true, true, false, false]);
assert.deepStrictEqual(light([0, 0, null, 0, 0]), [false, true, true, false, false]);
assert.strictEqual(light([0, 0], [0, 1])[0], true);

// Vandstand
const L = (cm) => R.levelClass(cm, cfg.level);
assert.strictEqual(L(-25).key, 'low'); assert.strictEqual(L(-10).key, 'low');
assert.strictEqual(L(0).key, 'normal'); assert.strictEqual(L(10).key, 'high');
assert.strictEqual(L(null), null);

// Næste høj- og lavvande
const T = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const N = (cm, from) => R.nextTides(T, cm, from);
assert.deepStrictEqual(N([0, 5, 10, 5, 0, -8, 0, 6, 2], 0), { high: { t: 2, cm: 10 }, low: { t: 5, cm: -8 } });
assert.deepStrictEqual(N([0, 5, 10, 5, 0, -8, 0, 6, 2], 2), { high: { t: 7, cm: 6 }, low: { t: 5, cm: -8 } });
assert.deepStrictEqual(N([0, 1, 0, 1, 0, 1, 0, 1, 0], 0), { high: null, low: null });      // støj
assert.deepStrictEqual(N([0, 2, 4, 6, 8, 10, 12, 14, 16], 0), { high: null, low: null });  // kun stigende
assert.deepStrictEqual(N([0, null, 10, null, 0, -8, 0, 6, 2], 0).high, { t: 2, cm: 10 });  // huller i data

// Vandstand i kort form. Timerne 0, 3600, … er kl. 00.00, 01.00, … i UTC
const utc = new Intl.DateTimeFormat('da-DK', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const short = (levels, n) => R.waterShort({ t: levels.map((_, i) => i * 3600), levelCm: levels }, n * 3600, cfg.level, utc);
const tide = [43, 30, 10, -5, -10, -15, -10, -5, 0];
assert.strictEqual(short(tide, 0), 'Vand +43 ↓ 05.00');
assert.strictEqual(short(tide, 4), '⚠️ Vand -10 ↓ 05.00');
assert.strictEqual(short(tide, 5), '⚠️ Vand -15 cm');
assert.strictEqual(short([0, 0, 0], 1), 'Vand 0 cm');
assert.strictEqual(short([null, 5], 0), 'Vand: mangler');
assert.strictEqual(R.waterShort(null, 0, cfg.level, utc), 'Vand: mangler');

// Nedbør: tørt kræver, at både sandsynlighed og mængde er kendt
const rain = (p, mm) => { const r = R.assessRain(p, mm, cfg.rain); return r && r.status; };
assert.strictEqual(rain(0, 0), 'dry');
assert.strictEqual(rain(30, 0.1), 'dry');       // grænsen er "højst 30 %"
assert.strictEqual(rain(31, 0), 'risk');
assert.strictEqual(rain(60, 0), 'risk');
assert.strictEqual(rain(61, 0), 'wet');
assert.strictEqual(rain(10, 0.2), 'risk');      // DMI venter regn, selv om sandsynligheden er lav
assert.strictEqual(rain(10, 5), 'risk');        // mængden alene giver aldrig "sandsynlig"
assert.strictEqual(rain(null, 0), null);
assert.strictEqual(rain(10, null), null);
assert.strictEqual(rain(null, 0.2), 'risk');
assert.strictEqual(rain(80, null), 'wet');
assert.strictEqual(rain(undefined, undefined), null);

// Værste nedbør. Mangler en time eller et punkt, må resultatet ikke være tørt eller "risiko".
const rn = (p, mm = 0) => R.assessRain(p, mm, cfg.rain);
assert.strictEqual(R.worstRain([rn(10), rn(45), rn(20)]).prob, 45);
assert.strictEqual(R.worstRain([rn(25), rn(13, 0.3)]).status, 'risk');
assert.strictEqual(R.worstRain([rn(10), null, rn(20)]), null);
assert.strictEqual(R.worstRain([rn(45), null]), null);
assert.strictEqual(R.worstRain([null, rn(80)]).status, 'wet');
assert.strictEqual(R.worstRain([]), null);

// Tallene gælder timen FØR klokkeslættet: timen kl. 10-11 står ved kl. 11
const pt = (prob, mm) => ({ hourly: { precipitation_probability: prob, precipitation: mm } });
assert.strictEqual(R.rainAt([pt([90, 5, 70], [0, 0, 0])], 0, cfg.rain).prob, 5);
assert.strictEqual(R.rainAt([pt([90, 5, 70], [0, 0, 0])], 1, cfg.rain).status, 'wet');
assert.strictEqual(R.rainAt([pt([90, 5, 70], [0, 0, 0])], 2, cfg.rain), null);          // efter prognosens sidste time
assert.strictEqual(R.rainAt([pt([0, 5], [0, 0]), pt([0, 40], [0, 0])], 0, cfg.rain).prob, 40);   // værste punkt
assert.strictEqual(R.rainAt([pt([0, 5], [0, 0]), pt([0, null], [0, 0])], 0, cfg.rain), null);
assert.strictEqual(R.rainAt([{ hourly: {} }], 0, cfg.rain), null);

// En strækning: den værste vind i punkterne. Mangler vinden i ét punkt, vurderes den ikke.
const wp = (speed, deg = 90) => ({ hourly: { wind_speed_10m: [speed], wind_gusts_10m: [speed], wind_direction_10m: [deg] } });
const stretch = (...p) => R.assessStretch(p, 0, rules);
assert.strictEqual(stretch(wp(3), wp(3), wp(null)).assess, null);
assert.deepStrictEqual(stretch(wp(3), wp(3), wp(null)).pts.map(Boolean), [true, true, false]);   // kortet viser de kendte
assert.strictEqual(stretch(wp(9), wp(3), wp(null)).assess, null);
assert.strictEqual(stretch(wp(3), wp(3), wp(3, null)).assess, null);                              // retningen mangler
assert.strictEqual(stretch().assess, null);
assert.strictEqual(stretch(wp(3), wp(6, 100), wp(4)).assess.status, 'edge');
assert.strictEqual(stretch(wp(3), wp(6, 100), wp(4)).deg, 100);
assert.strictEqual(stretch(wp(3), wp(3), wp(null)).deg, null);

console.log('rules.test.js: alle tests ok');
