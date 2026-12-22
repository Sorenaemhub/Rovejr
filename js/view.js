/* Egå Rovejr – tilstanden S, opslag i data og fælles tekster. Tegner ikke selv, bortset fra mærkerne med den valgte tid. */
(function () {
  const C = window.ROVEJR_CONFIG, R = window.Rovejr, TZ = C.timezone;
  const { n0, n1 } = R;

  const $ = (id) => document.getElementById(id);
  const KEYS = ['aarhus', 'studstrup'];
  /* Strækningernes pladser i S.om. Punkterne hentes i samme rækkefølge i js/data.js. */
  let next = 0;
  const PT = Object.fromEntries(KEYS.map((k) => [k, C.stretches[k].samples.map(() => next++)]));
  const COLORS = { go: '#16a34a', edge: '#d97706', nogo: '#dc2626', none: '#94a3b8' };

  const S = { om: null, hours: [], meta: [], marine: null, windObs: null, sea: null, edr: null, edrInfo: null,
    maps: { wam: {}, dkss: null, marine: null }, sel: 0, nowIdx: 0, selTouched: false, status: {}, loadedAt: null, triedAt: 0 };

  /* ---------- hjælpere ---------- */
  const n2 = (v) => (v == null || isNaN(v) ? '–' : v.toFixed(2).replace('.', ','));
  const fDay = new Intl.DateTimeFormat('da-DK', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
  const fDayLong = new Intl.DateTimeFormat('da-DK', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
  const fHM = new Intl.DateTimeFormat('da-DK', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const fKey = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ });
  const fHour = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });

  function arrowSvg(fromDeg, color) {
    const to = ((fromDeg || 0) + 180) % 360;
    return `<svg class="arrow" viewBox="-20 -20 40 40" aria-hidden="true"><g transform="rotate(${to})"><path d="M0,-16 L8,-2 L2,-2 L2,14 L-2,14 L-2,-2 L-8,-2 Z" fill="${color || 'currentColor'}"/></g></svg>`;
  }

  /* ---------- opslag i data ---------- */
  function edrWam(key) {
    if (!S.edr || !S.edr.wam || !S.edr.wam[key]) return null;
    if (!S.maps.wam[key]) {
      const w = S.edr.wam[key], m = new Map();
      w.t.forEach((t, i) => m.set(t, { hs: w.hs[i], dir: w.dir[i] }));
      S.maps.wam[key] = m;
    }
    return S.maps.wam[key];
  }
  function edrDkss(epoch) {
    if (!S.edr || !S.edr.dkss) return null;
    if (!S.maps.dkss) {
      const d = S.edr.dkss, m = new Map();
      d.t.forEach((t, i) => m.set(t, { cm: d.levelCm[i], temp: d.tempC[i] }));
      S.maps.dkss = m;
    }
    return S.maps.dkss.get(epoch) || null;
  }
  function marineAt(epoch) {
    if (!S.marine) return null;
    if (!S.maps.marine) { S.maps.marine = new Map(); S.marine.t.forEach((t, i) => S.maps.marine.set(t, i)); }
    const i = S.maps.marine.get(epoch);
    return i == null ? null : { hs: S.marine.hs[i], dir: S.marine.dir[i], sst: S.marine.sst[i] };
  }
  function waveAt(key, epoch) {
    const m = edrWam(key), w = m && m.get(epoch);
    if (w && w.hs != null) return { value: w.hs, dir: w.dir, src: 'DMI WAM', approx: false };
    const mm = marineAt(epoch);
    if (mm && mm.hs != null) return { value: mm.hs, dir: mm.dir, src: 'Open-Meteo, åbent hav', approx: true };
    return null;
  }
  function waterAt(epoch) {
    const d = edrDkss(epoch), mm = marineAt(epoch);
    let tempC = null;
    if (S.sea && S.sea.tempC != null && Math.abs(epoch - S.sea.latest.t) < 3 * 3600) tempC = S.sea.tempC;
    else if (d && d.temp != null) tempC = d.temp;
    else if (mm && mm.sst != null) tempC = mm.sst;
    return { levelCm: d && d.cm != null ? d.cm : null, tempC };
  }

  function stretchAt(key, i) {
    const points = PT[key].map((p) => S.om[p]), mid = points[1], H = mid.hourly;
    return { key, ...R.assessStretch(points, i, C.rules), weather: R.weatherAt(mid, i, C.rules), wave: waveAt(key, S.hours[i]), rain: R.rainAt(points, i, C.rain), temp: H.temperature_2m[i], vis: H.visibility[i] };
  }

  /* ---------- vandstand ---------- */
  const cmText = (v) => `${v > 0 ? '+' : ''}${n0(v)} cm`;
  const NONE = 'ikke tilgængelig';
  function waterTexts(epoch) {
    const w = waterAt(epoch);
    return {
      temp: w.tempC != null ? `${n1(w.tempC)} °C${w.tempC < C.rules.coldWaterC ? ' – koldt vand' : ''}` : NONE,
      level: R.waterShort(S.edr && S.edr.dkss, epoch, C.level, fHM).replace(/Vand:? /, '') // rækken hedder allerede Vandstand
    };
  }
  /* Vinden i strækningens punkter: "Start 2,6 · Midt 2,9 · Slut 2,5 m/s" */
  const POINTS = ['Start', 'Midt', 'Slut'];
  const routeText = (s) => `${s.pts.map((p, n) => `${POINTS[n]} ${n1(p && p.speed)}`).join(' · ')} m/s`;
  const weatherText = (s) => `${s.weather.icon} ${s.weather.label}, ${n0(s.temp)} °C${s.vis != null ? ', sigt ' + (s.vis >= 10000 ? '>10' : n1(s.vis / 1000)) + ' km' : ''}`;

  /* ---------- nedbør ---------- */
  const pct = (r) => (r && r.prob != null ? n0(r.prob) : '–');
  const mmText = (r) => (r.mm == null ? '–' : `${n1(r.mm)} mm`);
  const rainText = (r) => (r ? `${R.RAIN_TEXT[r.status]} · ${pct(r)}${r.prob == null ? '' : ' %'} · ${mmText(r)}` : 'mangler');
  /* Felt i to dele: vind øverst, nedbør nederst. unit = '%' på mobil, tom på computer. mm = vis også mængden på sin egen linje */
  const rainPart = (r, unit, mm) => `<i class="rain ${r ? r.status : 'none'}">${pct(r)}${r && r.prob != null ? unit : ''}${mm ? `<small>${n1(r && r.mm)}</small>` : ''}</i>`;
  const windPart = (cls, text) => `<i class="wind ${cls}">${text}</i>`;
  const RAIN_KEYS = () => Object.keys(R.RAIN_TEXT).map((k) => rainKey(k, R.RAIN_TEXT[k])).join(' ');
  const rainKey = (key, text) => `<span class="rain ${key}">${text}</span>`;
  /* Vandrækker i strækningsboksene. Data gælder hele området og er derfor ens for begge strækninger. */
  function waterRows(epoch) {
    const w = waterTexts(epoch), obs = S.sea && S.sea.latest;
    return `<dt>Vandtemperatur</dt><dd>${w.temp}</dd>
          <dt>Vandstand, prognose</dt><dd>${w.level}</dd>
          <dt>Vandstand, målt nu</dt><dd>${obs ? `${cmText(obs.cm)} <small>(${S.sea.station} ${clock(obs.t)})</small>` : NONE}</dd>`;
  }

  /* ---------- sammenligning ---------- */
  /* Begge strækninger i time i og hvilken der er bedst (null, hvis ingen) */
  function overview(i) {
    const st = {};
    KEYS.forEach((k) => (st[k] = stretchAt(k, i)));
    const cmp = R.compareStretches(
      st.aarhus.assess && { status: st.aarhus.assess.status, headroom: st.aarhus.assess.headroom, wave: st.aarhus.wave && st.aarhus.wave.value },
      st.studstrup.assess && { status: st.studstrup.assess.status, headroom: st.studstrup.assess.headroom, wave: st.studstrup.wave && st.studstrup.wave.value });
    const best = cmp.best === 'a' ? 'aarhus' : cmp.best === 'b' ? 'studstrup' : null;
    return { st, cmp, best };
  }
  const ICON = { go: '✓', edge: '!', nogo: '✕' };

  /* ---------- valgt tidspunkt ---------- */
  const sameDay = (a, b) => fKey.format(a) === fKey.format(b);
  /* "kl. 14.00", med dato foran når det ikke er i dag */
  const clock = (epoch) => `${sameDay(epoch * 1000, Date.now()) ? '' : fDay.format(epoch * 1000) + ' '}kl. ${fHM.format(epoch * 1000)}`;
  const whenText = () => (S.sel === S.nowIdx ? `Nu, ${clock(S.hours[S.sel])}` : `Valgt tid: ${fDay.format(S.hours[S.sel] * 1000)} kl. ${fHM.format(S.hours[S.sel] * 1000)}`);
  function renderWhen() {
    const other = S.sel !== S.nowIdx;
    document.querySelectorAll('.when:not(#obsnote)').forEach((e) => { e.textContent = whenText(); e.classList.toggle('other', other); });
    $('obsnote').hidden = !other;
  }

  /* ---------- dage og timer ---------- */
  function buildMeta() {
    S.meta = S.hours.map((t) => ({ key: fKey.format(t * 1000), hour: parseInt(fHour.format(t * 1000), 10) }));
  }
  /* Prognosens dage med deres timer med dagslys: [{ key, day, hours }] */
  function allDays() {
    const days = [];
    S.meta.forEach((m, i) => {
      if (!R.isLight(S.om, i)) return;
      let d = days[days.length - 1];
      if (!d || d.key !== m.key) days.push(d = { key: m.key, day: fDay.format(S.hours[i] * 1000), hours: [] });
      d.hours.push(m.hour);
    });
    return days;
  }
  /* Ugens fælles kolonner: fra den tidligste til den seneste time med dagslys */
  function weekHours(days) {
    const all = days.flatMap((d) => d.hours), first = Math.min(...all);
    return all.length ? Array.from({ length: Math.max(...all) - first + 1 }, (_, n) => first + n) : [];
  }
  const pad2 = (h) => String(h).padStart(2, '0');
  const hourAt = (key, hour) => S.meta.findIndex((m) => m.key === key && m.hour === hour); // -1 = findes ikke
  const isPast = (i) => S.hours[i] * 1000 + 3600e3 <= Date.now();

  /* ---------- mobil eller computer ---------- */
  const MQ = window.matchMedia('(max-width: 699px)'); // samme brudpunkt som i style.css
  const mobile = () => MQ.matches;

  window.RovejrView = { $, KEYS, PT, COLORS, S, n1, n2, n0, fDay, fDayLong, fHM, arrowSvg, waterAt, stretchAt, cmText, NONE, waterTexts, routeText, weatherText,
    pct, rainText, rainPart, windPart, RAIN_KEYS, rainKey, waterRows, overview, ICON, sameDay, clock, renderWhen, buildMeta, allDays, weekHours, pad2,
    hourAt, isPast, MQ, mobile };
})();
