/* Korte tekster til genvejen på Apple Watch: én tekst pr. time, efter samme regler som hjemmesiden.
   Ren logik uden netværk. Testes i tests/ur.test.js. */
const R = require('../js/rules.js');

const HOURS = 8;          // filen rækker kun 8 timer frem, så en gammel fil aldrig kan vise grønt
const EDR_HOURS = 7;      // ældre bølger og vandstand bruges ikke (samme grænse som i js/data.js)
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

/* Vandstand på én linje: "Vand +43 ↓ 16.00" = 43 cm over middel, falder indtil kl. 16 */
function water(dk, t, cfg, clock) {
  const i = dk ? dk.t.indexOf(t) : -1, lv = i < 0 ? null : R.levelClass(dk.levelCm[i], cfg.level);
  if (!lv) return 'Vand: mangler';
  const cm = Math.round(dk.levelCm[i]), { high, low } = R.nextTides(dk.t, dk.levelCm, t);
  const up = high && (!low || high.t < low.t), next = up ? high : low;
  return `${lv.key === 'low' ? '⚠️ ' : ''}Vand ${cm > 0 ? '+' : ''}${cm}${next ? ` ${up ? '↑' : '↓'} ${clock.format(next.t * 1000)}` : ' cm'}`;
}

/* Værste nedbør i alle punkter. mm vises, når kun mængden udløser "risiko". */
function rainText(r, cfg) {
  if (!r) return '💧–';
  return r.status === 'risk' && !(r.prob > cfg.riskPct) ? `💧${n1(r.mm)} mm` : `💧${Math.round(r.prob)} %`;
}

/* om = svar fra Open-Meteo for alle punkter (Aarhus først), edr = data/dmi-edr.json eller null, now = epoch i ms */
function build(om, edr, cfg, now) {
  const tz = cfg.timezone, keys = ['aarhus', 'studstrup'], n = cfg.stretches.aarhus.samples.length;
  const pts = { aarhus: om.slice(0, n), studstrup: om.slice(n) };
  const clock = new Intl.DateTimeFormat('da-DK', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const fresh = (t) => (edr && Math.max(t * 1000, now) - Date.parse(edr.generated) < EDR_HOURS * 3600e3 ? edr : null);
  const wave = (k, t) => { const e = fresh(t), w = e && e.wam && e.wam[k], i = w ? w.t.indexOf(t) : -1; return i < 0 ? null : w.hs[i]; };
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
    const lines = [best ? `★ ${cfg.stretches[best].short}` : cmp.reason];
    keys.forEach((k) => {
      const s = a[k], name = cfg.stretches[k].short;
      lines.push(`${s ? ICON[s.status] : '⚪'} ${name}`);
      lines.push(s ? `${n1(s.speed)} m/s ${s.dir} (${n1(s.gust)})${s.gustWarn ? ' ⚠️' : ''}` : 'Mangler data');   // vindstød i parentes
    });
    lines.push(water((fresh(t) || {}).dkss, t, cfg, clock));
    lines.push(`${rainText(R.rainAt(om, i, cfg.rain), cfg.rain)} · Hentet ${clock.format(now)}`);   // før vejret, så den kan ses uden at rulle
    if (weather.aarhus === weather.studstrup) lines.push(weather.aarhus);
    else keys.forEach((k) => lines.push(`${cfg.stretches[k].short}: ${weather[k]}`));
    out[hourKey(t, tz)] = lines.join('\n');
  });
  return out;
}

module.exports = { build, hourKey, assess, HOURS };
