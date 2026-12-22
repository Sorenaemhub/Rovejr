/* Egå Rovejr – ren logik (ingen DOM), kan testes med `node tests/rules.test.js`. */
(function (root) {
  const COMPASS = ['N', 'NØ', 'Ø', 'SØ', 'S', 'SV', 'V', 'NV'];
  const FULL = { N: 'nord', NØ: 'nordøst', Ø: 'øst', SØ: 'sydøst', S: 'syd', SV: 'sydvest', V: 'vest', NV: 'nordvest' };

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

  /* Dagens timer delt i blokke: [[første, sidste], …]. Sidste blok kan være kortere. */
  function dayBlocks(h0, h1, size) {
    const out = [];
    for (let h = h0; h <= h1; h += size) out.push([h, Math.min(h + size - 1, h1)]);
    return out;
  }

  /* Værste vurdering i en blok. Mangler en time, kendes blokken kun, hvis en anden time er rød. */
  function worstOfHours(list) {
    const w = list.reduce((a, b) => worse(a, b), null);
    return w && (w.status === 'nogo' || list.every(Boolean)) ? w : null;
  }

  /* Vinduet med timer på mobil. prev beholdes, så længe den valgte time {key, hour} er i det. */
  function hourWindow(prev, sel, h0, h1, size) {
    if (prev && prev.key === sel.key && sel.hour >= prev.start && sel.hour < prev.start + size) return { key: prev.key, start: prev.start };
    return { key: sel.key, start: Math.max(h0, Math.min(sel.hour, h1 - size + 1)) };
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

  const api = { COMPASS, FULL, compass, assessWind, worse, compareStretches, classifyWeather, levelClass, nextTides, dayBlocks, worstOfHours, hourWindow, assessRain, worstRain, rainAt, RAIN_TEXT, STATUS_TEXT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rovejr = api;
})(typeof self !== 'undefined' ? self : this);
