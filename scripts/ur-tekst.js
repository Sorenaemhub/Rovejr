/* Korte tekster til genvejen på Apple Watch: én tekst pr. time, efter samme regler som hjemmesiden.
   Ren logik uden netværk. Testes i tests/ur.test.js. */
const R = require('../js/rules.js');

const HOURS = 8;          // filen rækker kun 8 timer frem, så en gammel fil aldrig kan vise grønt
const ICON = { go: '🟢', edge: '🟡', nogo: '🔴' };
const n0 = (v) => (v == null || isNaN(v) ? '–' : Math.round(v).toString());
const n1 = (v) => (v == null || isNaN(v) ? '–' : v.toFixed(1).replace('.', ','));

/* Nøglen, som genvejen slår op med: "2026-12-22-11" i dansk tid */
function hourKey(epoch, tz) {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: tz }).format(epoch * 1000);
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(epoch * 1000);
  return `${day}-${hour}`;
}

/* Vurdering af en strækning i time i. Mangler vinden i ét af punkterne, er svaret null (aldrig grønt). */
function assess(points, i, rules) {
  const all = points.map(({ hourly: h }) => R.assessWind(h.wind_speed_10m[i], h.wind_gusts_10m[i], h.wind_direction_10m[i], rules));
  return all.length && all.every(Boolean) ? all.reduce((a, b) => R.worse(a, b)) : null;
}

/* om = svar fra Open-Meteo for alle punkter (Aarhus først), edr = data/dmi-edr.json eller null, now = epoch i ms */
function build(om, edr, cfg, now) {
  const tz = cfg.timezone, keys = ['aarhus', 'studstrup'], n = cfg.stretches.aarhus.samples.length;
  const pts = { aarhus: om.slice(0, n), studstrup: om.slice(n) };
  const clock = new Intl.DateTimeFormat('da-DK', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const wave = (k, t) => { const w = edr && edr.wam && edr.wam[k], i = w ? w.t.indexOf(t) : -1; return i < 0 ? null : w.hs[i]; };
  const out = { hentet: new Date(now).toISOString() };
  const time = om[0].hourly.time, first = Math.floor(now / 3600e3) * 3600;

  time.forEach((t, i) => {
    if (t < first || t >= first + HOURS * 3600) return;
    const a = {}, weather = {};
    keys.forEach((k) => {
      a[k] = assess(pts[k], i, cfg.rules);
      const h = pts[k][1].hourly;
      const w = R.classifyWeather({ code: h.weather_code[i], cloud: h.cloud_cover[i], vis: h.visibility[i], temp: h.temperature_2m[i],
        rh: h.relative_humidity_2m[i], precip: h.precipitation[i], isDay: h.is_day[i] }, cfg.rules);
      weather[k] = `${w.label}, ${n0(h.temperature_2m[i])} °C${h.is_day[i] === 0 ? ', mørkt' : ''}`;
    });
    const cmp = R.compareStretches(...keys.map((k) => a[k] && { status: a[k].status, headroom: a[k].headroom, wave: wave(k, t) }));
    const best = { a: 'aarhus', b: 'studstrup' }[cmp.best];
    const lines = [best ? `Bedst: ${cfg.stretches[best].short}` : cmp.reason];
    keys.forEach((k) => {
      const s = a[k], name = cfg.stretches[k].short;
      lines.push(s ? `${ICON[s.status]} ${name}: ${R.STATUS_TEXT[s.status]}` : `⚪ ${name}: Mangler data`);
      if (s) lines.push(`${n1(s.speed)} m/s fra ${s.dir}, stød ${n1(s.gust)}${s.gustWarn ? ' ⚠️' : ''}`);
    });
    if (weather.aarhus === weather.studstrup) lines.push(weather.aarhus);
    else keys.forEach((k) => lines.push(`${cfg.stretches[k].short}: ${weather[k]}`));
    lines.push(`Kl. ${clock.format(t * 1000)} · hentet ${clock.format(now)}`);
    out[hourKey(t, tz)] = lines.join('\n');
  });
  return out;
}

module.exports = { build, hourKey, assess, HOURS };
