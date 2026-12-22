/* Egå Rovejr – ren logik (ingen DOM), kan testes med `node tests/rules.test.js`. */
(function (root) {
  const COMPASS = ['N', 'NØ', 'Ø', 'SØ', 'S', 'SV', 'V', 'NV'];
  const FULL = { N: 'nord', NØ: 'nordøst', Ø: 'øst', SØ: 'sydøst', S: 'syd', SV: 'sydvest', V: 'vest', NV: 'nordvest' };

  /* Tal som tekst med 0 og 1 decimal. Mangler tallet, vises – */
  const n0 = (v) => (v == null || isNaN(v) ? '–' : Math.round(v).toString());
  const n1 = (v) => (v == null || isNaN(v) ? '–' : v.toFixed(1).replace('.', ','));

  function compass(deg) {
    const d = ((deg % 360) + 360) % 360;
    return COMPASS[Math.round(d / 45) % 8];
  }

  /* Vurder vind mod rovejrsreglen. deg = retning vinden blæser FRA. */
  function assessWind(speed, gust, deg, cfg) {
    if (speed == null || deg == null || isNaN(speed) || isNaN(deg)) return null;
    const dir = compass(deg);
    const offshore = cfg.offshore.includes(dir);
    const limit = offshore ? cfg.offshoreMax : cfg.onshoreMax;
    let status = 'go';
    if (speed > limit + cfg.edgeMargin) status = 'nogo';
    else if (speed > limit) status = 'edge';
    return {
      status, limit, offshore, dir, dirFull: FULL[dir], speed,
      gust: gust == null ? null : gust,
      headroom: Math.round((limit - speed) * 10) / 10,
      gustWarn: gust != null && gust > limit + cfg.gustExtra
    };
  }

  const RANK = { go: 0, edge: 1, nogo: 2 };
  function worse(a, b) {
    if (!a) return b; if (!b) return a;
    return RANK[b.status] > RANK[a.status] || (RANK[b.status] === RANK[a.status] && b.speed > a.speed) ? b : a;
  }

  /* Værste vind i alle strækningens punkter i time i. Mangler vinden i ét punkt, er assess null, så strækningen aldrig bliver grøn.
     pts = hvert punkt for sig, deg = vindretningen i det værste punkt. */
  function assessStretch(points, i, cfg) {
    const pts = points.map(({ hourly: h }) => assessWind(h.wind_speed_10m[i], h.wind_gusts_10m[i], h.wind_direction_10m[i], cfg));
    const assess = pts.length && pts.every(Boolean) ? pts.reduce((a, b) => worse(a, b)) : null;
    return { assess, pts, deg: assess ? points[pts.indexOf(assess)].hourly.wind_direction_10m[i] : null };
  }

  /* Hvilken strækning er bedst? a/b = {status, headroom, wave}. */
  function compareStretches(a, b) {
    if (!a || !b) return { best: 'none', reason: 'Mangler data' };
    if (a.status === 'nogo' && b.status === 'nogo') return { best: 'none', reason: 'Ikke rovejr nogen af stederne' };
    if (RANK[a.status] !== RANK[b.status]) return { best: RANK[a.status] < RANK[b.status] ? 'a' : 'b', reason: 'Lavere vindrisiko' };
    if (a.wave != null && b.wave != null && Math.abs(a.wave - b.wave) >= 0.05)
      return { best: a.wave < b.wave ? 'a' : 'b', reason: 'Lavere bølger' };
    if (Math.abs(a.headroom - b.headroom) >= 0.3)
      return { best: a.headroom > b.headroom ? 'a' : 'b', reason: 'Mere luft til vindgrænsen' };
    return { best: 'equal', reason: 'Næsten ens forhold' };
  }

  /* Vejrtype ud fra Open-Meteo-felter. */
  function classifyWeather(w, cfg) {
    const { code, cloud, vis, temp, rh, precip, isDay } = w;
    const rain = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (precip != null && precip >= 0.2 && temp > 0.5);
    const snow = (code >= 71 && code <= 77) || code === 85 || code === 86 || (precip != null && precip >= 0.2 && temp <= 0.5);
    if (code >= 95) return { key: 'thunder', label: 'Torden', icon: '⛈️' };
    if (code === 45 || code === 48 || (vis != null && vis < cfg.lowVisibilityM))
      return { key: 'fog', label: temp <= 0 ? 'Tåge (rimtåge)' : 'Tåge', icon: '🌫️' };
    if (snow) return { key: 'snow', label: 'Sne', icon: '🌨️' };
    if (rain) return { key: 'rain', label: code >= 80 ? 'Byger' : 'Regn', icon: '🌧️' };
    if (temp != null && temp <= 0.5 && rh != null && rh >= 90) return { key: 'frost', label: 'Rimfrost', icon: '🥶' };
    if (cloud == null) return { key: 'unknown', label: 'Ukendt', icon: '❔' };
    if (cloud < 25) return isDay ? { key: 'sun', label: 'Sol', icon: '☀️' } : { key: 'clear', label: 'Klart', icon: '🌙' };
    if (cloud < 70) return { key: 'partly', label: 'Delvist skyet', icon: '⛅' };
    return { key: 'overcast', label: 'Overskyet', icon: '☁️' };
  }

  /* Vejrtype i timen fra i til i + 1. Open-Meteo skriver regn, sne og torden ved timens slutning ligesom nedbøren,
     altså på plads i + 1. Skyer, sigt, tåge, temperatur og dagslys læses på plads i. */
  function weatherAt({ hourly: h }, i, cfg) {
    const now = h.weather_code[i], next = h.weather_code[i + 1], last = next == null, wet = (c) => c >= 51;
    const code = last || (!wet(next) && !wet(now)) ? now : wet(next) ? next : null; // regn på plads i hører til timen før
    return classifyWeather({ code, cloud: h.cloud_cover[i], vis: h.visibility[i], temp: h.temperature_2m[i], rh: h.relative_humidity_2m[i],
      precip: h.precipitation[last ? i : i + 1], isDay: h.is_day[i] }, cfg);
  }

  /* Har timen fra i til i + 1 dagslys? is_day gælder timens begyndelse, så timen med solopgang er mørk ved i og lys ved i + 1.
     Ukendt regnes som lys, så timen ikke skjules. */
  function isLight(points, i) {
    return points.some(({ hourly: { is_day: d } }) => d[i] !== 0 || (i + 1 < d.length && d[i + 1] !== 0));
  }

  function levelClass(cm, cfg) {
    if (cm == null || isNaN(cm)) return null;
    if (cm <= cfg.lowCm) return { key: 'low', label: 'Lavt vand', hint: 'Hold længere fra kysten – lavt ved bådebro og strand.' };
    if (cm >= cfg.highCm) return { key: 'high', label: 'Højt vand', hint: 'Du kan komme tæt på kysten.' };
    return { key: 'normal', label: 'Normal vandstand', hint: 'Normal afstand til kysten.' };
  }

  /* Næste høj- og lavvande efter tidspunktet from. t = epoch-sekunder, cm = vandstand.
     Udsving under minSwing cm regnes som støj. Returnerer { high, low } = {t, cm} eller null. */
  function nextTides(t, cm, from, minSwing = 3) {
    const out = { high: null, low: null };
    let hi = null, lo = null, dir = 0;
    const add = (kind, p) => { if (p.i > 0 && p.t > from && !out[kind]) out[kind] = { t: p.t, cm: p.cm }; };
    for (let i = 0; i < t.length; i++) {
      if (cm[i] == null || isNaN(cm[i])) continue;
      const p = { i, t: t[i], cm: cm[i] };
      if (!hi || p.cm > hi.cm) hi = p;
      if (!lo || p.cm < lo.cm) lo = p;
      if (dir >= 0 && hi.cm - p.cm >= minSwing) { add('high', hi); dir = -1; lo = p; }
      else if (dir <= 0 && p.cm - lo.cm >= minSwing) { add('low', lo); dir = 1; hi = p; }
    }
    return out;
  }

  /* Vandstand i kort form til kortet, siden og Apple Watch: "Vand +43 ↓ 16.00" = 43 cm over middelvande, falder til kl. 16.
     dk = { t, levelCm }, cfg = grænserne i C.level, clock = Intl.DateTimeFormat til klokkeslæt */
  function waterShort(dk, t, cfg, clock) {
    const i = dk ? dk.t.indexOf(t) : -1, lv = i < 0 ? null : levelClass(dk.levelCm[i], cfg);
    if (!lv) return 'Vand: mangler';
    const cm = Math.round(dk.levelCm[i]), { high, low } = nextTides(dk.t, dk.levelCm, t);
    const up = high && (!low || high.t < low.t), next = up ? high : low;
    return `${lv.key === 'low' ? '⚠️ ' : ''}Vand ${cm > 0 ? '+' : ''}${cm}${next ? ` ${up ? '↑' : '↓'} ${clock.format(next.t * 1000)}` : ' cm'}`;
  }

  /* Nedbør: 'dry' kræver, at både sandsynlighed og mængde er kendt. null = ved ikke. */
  const num = (v) => typeof v === 'number' && !isNaN(v);
  function assessRain(prob, mm, cfg) {
    const p = num(prob) ? prob : null, m = num(mm) ? mm : null;
    const status = p > cfg.wetPct ? 'wet' : p > cfg.riskPct || m >= cfg.riskMm ? 'risk' : p != null && m != null ? 'dry' : null;
    return status && { status, prob: p, mm: m };
  }

  /* Værste nedbør. Mangler noget, er svaret kun kendt, hvis resten allerede er 'wet'. */
  const WET = { dry: 0, risk: 1, wet: 2 };
  function worstRain(list) {
    const w = list.reduce((a, b) => (!a || (b && (WET[b.status] - WET[a.status] || b.prob - a.prob || b.mm - a.mm) > 0) ? b : a), null);
    return w && (w.status === 'wet' || list.every(Boolean)) ? w : null;
  }

  /* Nedbør i timen fra i til i + 1. Open-Meteo skriver den ved timens slutning, altså på plads i + 1. */
  function rainAt(points, i, cfg) {
    return worstRain(points.map(({ hourly: h }) => assessRain((h.precipitation_probability || [])[i + 1], (h.precipitation || [])[i + 1], cfg)));
  }

  const RAIN_TEXT = { dry: 'Tørt', risk: 'Risiko', wet: 'Sandsynlig' };
  const STATUS_TEXT = { go: 'Rovejr', edge: 'Grænsetilfælde', nogo: 'Ikke rovejr' };

  const api = { COMPASS, FULL, n0, n1, compass, assessWind, worse, assessStretch, compareStretches, classifyWeather, weatherAt, isLight, levelClass, nextTides, waterShort, assessRain, worstRain, rainAt, RAIN_TEXT, STATUS_TEXT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rovejr = api;
})(typeof self !== 'undefined' ? self : this);
