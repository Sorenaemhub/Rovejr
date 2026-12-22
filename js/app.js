/* Egå Rovejr – brugerflade */
(function () {
  const C = window.ROVEJR_CONFIG, R = window.Rovejr, D = window.RovejrData, TZ = C.timezone;
  const $ = (id) => document.getElementById(id);
  const KEYS = ['aarhus', 'studstrup'];
  const PT = { aarhus: [0, 1, 2], studstrup: [3, 4, 5] };
  const COLORS = { go: '#16a34a', edge: '#d97706', nogo: '#dc2626', none: '#94a3b8' };

  const S = { om: null, hours: [], meta: [], marine: null, windObs: null, sea: null, edr: null, edrInfo: null,
    maps: { wam: {}, dkss: null, marine: null }, sel: 0, nowIdx: 0, selTouched: false, status: {}, edrMsg: '', loadedAt: null };

  /* ---------- hjælpere ---------- */
  const n1 = (v) => (v == null || isNaN(v) ? '–' : v.toFixed(1).replace('.', ','));
  const n2 = (v) => (v == null || isNaN(v) ? '–' : v.toFixed(2).replace('.', ','));
  const n0 = (v) => (v == null || isNaN(v) ? '–' : Math.round(v).toString());
  const fDay = new Intl.DateTimeFormat('da-DK', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
  const fDayLong = new Intl.DateTimeFormat('da-DK', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
  const fHM = new Intl.DateTimeFormat('da-DK', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const fKey = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ });
  const fHour = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });
  const ago = (ms) => { const m = Math.round(ms / 60000); return m < 90 ? `${m} min` : `${Math.round(m / 60)} t`; };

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
    let worst = null;
    const pts = PT[key].map((p) => {
      const H = S.om[p].hourly;
      const a = R.assessWind(H.wind_speed_10m[i], H.wind_gusts_10m[i], H.wind_direction_10m[i], C.rules);
      worst = R.worse(worst, a);
      return a;
    });
    const H = S.om[PT[key][1]].hourly;
    return { key, assess: worst, pts, weather: R.weatherAt(S.om[PT[key][1]], i, C.rules), wave: waveAt(key, S.hours[i]), rain: R.rainAt(PT[key].map((p) => S.om[p]), i, C.rain), temp: H.temperature_2m[i], vis: H.visibility[i], isDay: !!H.is_day[i] };
  }

  /* ---------- vandstand ---------- */
  const cmText = (v) => `${v > 0 ? '+' : ''}${n0(v)} cm`;
  /* Kommende høj- og lavvande efter epoch, det førstkommende først */
  function tidesAfter(epoch) {
    const dk = S.edr && S.edr.dkss; if (!dk) return [];
    const next = R.nextTides(dk.t, dk.levelCm, epoch);
    return [['high', 'højvande', '▲'], ['low', 'lavvande', '▼']].filter(([k]) => next[k])
      .map(([k, name, icon]) => ({ name, icon, t: next[k].t, cm: next[k].cm })).sort((a, b) => a.t - b.t);
  }
  const NONE = 'ikke tilgængelig';
  function waterTexts(epoch) {
    const w = waterAt(epoch), lv = R.levelClass(w.levelCm, C.level), tide = tidesAfter(epoch)[0];
    return {
      temp: w.tempC != null ? `${n1(w.tempC)} °C${w.tempC < C.rules.coldWaterC ? ' – koldt vand' : ''}` : NONE,
      level: lv ? `${cmText(w.levelCm)} – ${lv.label.toLowerCase()}` : NONE,
      tideName: `Næste ${tide ? tide.name : 'høj-/lavvande'}`,
      tide: tide ? `${tide.icon} ${clock(tide.t)}, ${cmText(tide.cm)}` : NONE
    };
  }
  const weatherText = (s) => `${s.weather.icon} ${s.weather.label}, ${n0(s.temp)} °C${s.vis != null ? ', sigt ' + (s.vis >= 10000 ? '>10' : n1(s.vis / 1000)) + ' km' : ''}`;
  /* ---------- nedbør ---------- */
  const pct = (r) => (r && r.prob != null ? n0(r.prob) : '–');
  const mmText = (r) => (r.mm == null ? '–' : `${n1(r.mm)} mm`);
  const rainText = (r) => (r ? `${R.RAIN_TEXT[r.status]} · ${pct(r)}${r.prob == null ? '' : ' %'} · ${mmText(r)}` : 'mangler');
  /* Felt i to dele: vind øverst, nedbør nederst. unit = '%' på mobil, tom på computer. mm = vis også mængden på sin egen linje */
  const rainPart = (r, unit, mm) => `<i class="rain ${r ? r.status : 'none'}">${pct(r)}${r && r.prob != null ? unit : ''}${mm ? `<small>${n1(r && r.mm)}</small>` : ''}</i>`;
  const windPart = (cls, dark, text) => `<i class="wind ${cls}${dark ? ' dark' : ''}">${text}</i>`;
  const RAIN_KEYS = () => Object.keys(R.RAIN_TEXT).map((k) => rainKey(k, R.RAIN_TEXT[k])).join(' ');
  const rainKey = (key, text) => `<span class="rain ${key}">${text}</span>`;
  /* Vandrækker i strækningsboksene. Data gælder hele området og er derfor ens for begge strækninger. */
  function waterRows(epoch) {
    const w = waterTexts(epoch), obs = S.sea && S.sea.latest;
    return `<dt>Vandtemperatur</dt><dd>${w.temp}</dd>
          <dt>Vandstand, prognose</dt><dd>${w.level}</dd>
          <dt>Vandstand, målt nu</dt><dd>${obs ? `${cmText(obs.cm)} <small>(${S.sea.station} ${clock(obs.t)})</small>` : NONE}</dd>
          <dt>${w.tideName}</dt><dd>${w.tide}</dd>`;
  }

  /* ---------- opsummering ---------- */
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
  function renderSummary() {
    const i = S.sel, { st, cmp, best } = overview(i);
    const when = i === S.nowIdx ? 'lige nu' : clock(S.hours[i]);
    let reco;
    if (cmp.best === 'a' || cmp.best === 'b') reco = `Bedst ${when}: <b>${C.stretches[best].name.toLowerCase()}</b> – ${cmp.reason.toLowerCase()}.`;
    else if (cmp.best === 'equal') reco = `Begge strækninger ser ens ud ${when} – ${cmp.reason.toLowerCase()}.`;
    else reco = `${cmp.reason} (${when}).`;
    $('reco').innerHTML = reco;

    $('summary').innerHTML = KEYS.map((k) => {
      const s = st[k], a = s.assess, cfg = C.stretches[k];
      if (!a) return `<article class="card"><h3>${cfg.name}</h3><p>Ingen data</p></article>`;
      const icon = ICON[a.status];
      const w = s.wave;
      const waveTxt = w ? `${n2(w.value)} m${w.dir != null ? ' fra ' + R.compass(w.dir) : ''} <small>(${w.src}${w.approx ? ' – grov' : ''})</small>` : 'ikke tilgængelig';
      const names = ['Start', 'Midt', 'Slut'];
      return `<article class="card ${a.status}${k === best ? ' best' : ''}">
        <h3><span>${cfg.name}${k === best ? ' ★' : ''}</span><span class="badge ${a.status}">${icon} ${R.STATUS_TEXT[a.status]}</span></h3>
        <div class="when"></div>
        <div class="big">${arrowSvg(degOf(k, i), COLORS[a.status])}${n1(a.speed)} <small>m/s fra ${a.dir} (${a.dirFull})</small></div>
        <p class="limit">Grænse ${a.limit} m/s ved vind ${a.offshore ? 'fra land' : 'fra havet'}${a.headroom >= 0 ? ` · ${n1(a.headroom)} m/s til grænsen` : ` · ${n1(-a.headroom)} m/s over grænsen`}</p>
        <dl>
          <dt>Vindstød</dt><dd>${n1(a.gust)} m/s${a.gustWarn ? ' ⚠️' : ''}</dd>
          <dt>Bølger</dt><dd>${waveTxt}</dd>
          <dt>Vejr</dt><dd>${weatherText(s)}</dd>
          <dt>Nedbør</dt><dd>${rainText(s.rain)}</dd>
          ${waterRows(S.hours[i])}
        </dl>
        <div class="pts">Vind langs ruten: ${s.pts.map((p, n) => `${names[n]} ${n1(p && p.speed)}`).join(' · ')} m/s</div>
      </article>`;
    }).join('');
  }
  function degOf(key, i) { // retning for det punkt der har den værste vind
    let best = null, bd = null;
    PT[key].forEach((p) => {
      const H = S.om[p].hourly, a = R.assessWind(H.wind_speed_10m[i], H.wind_gusts_10m[i], H.wind_direction_10m[i], C.rules);
      if (a && (!best || R.worse(best, a) === a)) { best = a; bd = H.wind_direction_10m[i]; }
    });
    return bd;
  }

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

  /* ---------- tidsvælger ---------- */
  function renderControls() {
    const i = S.sel, t = S.hours[i] * 1000;
    $('slider').max = S.hours.length - 1; $('slider').value = i;
    $('timelabel').textContent = mobile() ? `${fDay.format(t)} kl. ${fHM.format(t)}` : `${fDayLong.format(t)} kl. ${fHM.format(t)}${i === S.nowIdx ? ' (nu)' : ''}`;
    $('now').disabled = i === S.nowIdx;
  }

  /* ---------- kort ---------- */
  const M = { map: null, lines: {}, marks: [], info: null, inited: false, bounds: null, touched: false, fitting: false, narrow: false, w: 0 };
  function initMap() {
    if (M.inited) return; M.inited = true;
    if (!window.L) { $('map').innerHTML = '<p style="padding:12px">Kortet kunne ikke hentes (Leaflet).</p>'; return; }
    M.map = L.map('map', { scrollWheelZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenStreetMap' }).addTo(M.map);
    const all = [[C.marina.lat, C.marina.lon]];
    KEYS.forEach((k) => {
      const cfg = C.stretches[k];
      /* Neutral rute: farven grøn/gul/rød sidder på vindmærkerne, så de kan ses mod ruten. */
      L.polyline(cfg.path, { color: '#fff', weight: 8, opacity: .75, interactive: false }).addTo(M.map);
      M.lines[k] = L.polyline(cfg.path, { color: '#334155', weight: 4, dashArray: '7 6', lineCap: 'butt' }).addTo(M.map);
      const end = cfg.path[cfg.path.length - 1];
      L.marker(end, { icon: L.divIcon({ className: '', html: `<div class="endlabel${cfg.labelRight ? ' right' : ''}">${cfg.short}</div>`, iconSize: [0, 0] }), interactive: false }).addTo(M.map);
      all.push(...cfg.path);
    });
    L.circleMarker([C.marina.lat, C.marina.lon], { radius: 8, color: '#111', weight: 3, fillColor: '#fff', fillOpacity: 1 })
      .bindTooltip(C.marina.name, { permanent: true, direction: 'left', offset: [-8, 0] }).addTo(M.map);
    const info = L.control({ position: 'topright' });
    info.onAdd = () => (M.info = L.DomUtil.create('div', 'mapinfo'));
    info.addTo(M.map);
    M.bounds = all; fitMap();
    M.map.on('movestart zoomstart', () => { if (!M.fitting) M.touched = true; });
  }
  function fitMap() {
    M.fitting = true;
    /* 128 = plads til boksen øverst: afstand til kanten (10), fire linjer (84) og en vindspids (34) */
    const pad = mobile() ? { paddingTopLeft: [30, 128], paddingBottomRight: [30, 50] } : { paddingTopLeft: [30, 30], paddingBottomRight: [30, 85] };
    M.map.fitBounds(M.bounds, { ...pad, animate: false });
    M.fitting = false;
  }
  /* Kortfeltet har fået ny størrelse eller er blevet synligt. På mobil vises hele ruten, indtil brugeren selv flytter kortet. */
  function sizeMap() {
    if (!M.map || !$('map').offsetWidth) return;
    M.map.invalidateSize();
    if (!M.touched && (mobile() || M.narrow)) fitMap();
    M.narrow = mobile();
  }
  function watchMap() {
    new ResizeObserver(() => {
      const w = $('map').offsetWidth, shown = w && !M.w;
      M.w = w;
      if (shown && S.om) renderMap();
      sizeMap();
    }).observe($('map'));
  }
  function renderMap() {
    if (!$('map').offsetWidth) return; // Leaflet kan ikke måle et skjult felt
    initMap(); if (!M.map) return;
    M.marks.forEach((m) => m.remove()); M.marks = [];
    KEYS.forEach((k) => {
      const s = stretchAt(k, S.sel);
      M.lines[k].bindTooltip(`${C.stretches[k].name}: ${s.assess ? R.STATUS_TEXT[s.assess.status] : 'ingen data'}`, { sticky: true });
      C.stretches[k].samples.forEach((p, n) => {
        const a = s.pts[n]; if (!a) return;
        const H = S.om[PT[k][n]].hourly, deg = H.wind_direction_10m[S.sel];
        M.marks.push(...windMark(p, a, deg));
      });
      if (s.wave) M.marks.push(waveMark(k, s.wave));
    });
    renderMapInfo();
  }
  /* Spids og ring er to mærker, så en spids aldrig dækker tallet i nabomærket. */
  function windMark(p, a, deg) {
    const c = COLORS[a.status];
    const mk = (cls, body, z) => L.marker(p, { icon: L.divIcon({ className: cls, iconSize: [72, 72], iconAnchor: [36, 36],
      html: `<svg viewBox="-40 -40 80 80" aria-hidden="true">${body}</svg>` }), interactive: false, keyboard: false, zIndexOffset: z }).addTo(M.map);
    return [
      mk('windtip', `<path d="M0,-37L-17,-11L17,-11Z" transform="rotate(${(deg + 180) % 360})" fill="${c}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>`, 0),
      mk('windring', `<circle r="21" fill="#fff"/><circle r="17.8" fill="#fff" stroke="${c}" stroke-width="4.5"${a.status === 'nogo' ? ' stroke-dasharray="7 4.2"' : ''}/><text y="4.8" text-anchor="middle">${n1(a.speed)}</text>`, 2000)
    ];
  }
  /* Bølge med højdemål: højden regnes fra bølgedal til bølgetop. */
  const WAVE_ICON = '<svg class="waveicon" viewBox="0 0 34 22" aria-hidden="true"><path d="M2 18C7 18 8 4 13 4S19 18 24 18"/><path d="M30 4V18M27.5 6.5L30 4L32.5 6.5M27.5 15.5L30 18L32.5 15.5"/></svg>';
  function waveMark(k, w) {
    const txt = `${w.approx ? '~' : ''}${n2(w.value)} m`;
    const tip = `Bølger ${C.stretches[k].name.toLowerCase()}: ${txt}${w.dir != null ? ' fra ' + R.compass(w.dir) : ''} (${w.src})`;
    const html = `<div class="wavemark${w.approx ? ' approx' : ''}">${WAVE_ICON}${txt}</div>`;
    return L.marker(C.stretches[k].waveMark, { icon: L.divIcon({ className: '', html, iconSize: [0, 0] }), alt: tip, keyboard: false })
      .bindTooltip(tip, { offset: [45, -14], direction: 'top' }).addTo(M.map);
  }
  /* Boksen på kortet: vejr, værste nedbør på de to strækninger og vandstand. Er vejret forskelligt, vises begge. */
  function renderMapInfo() {
    const st = KEYS.map((k) => stretchAt(k, S.sel)), sky = st.map((s) => `${s.weather.icon} ${s.weather.label}, ${n0(s.temp)} °C`);
    const lines = sky[0] === sky[1] ? [sky[0]] : KEYS.map((k, n) => `${C.stretches[k].short} ${sky[n]}`);
    lines.push(`Nedbør ${mapRain(st.map((s) => s.rain))}`, mapWater());
    M.info.innerHTML = lines.map((l) => `<div>${l}</div>`).join('');
  }
  function mapRain(rain) {
    const worst = R.worstRain(rain); if (!worst) return `${rainKey('none', '–')} mangler`;
    const mm = rain.map((r) => (r ? r.mm : null)), known = mm.every((v) => v != null); // Math.max(null, null) er 0 og må ikke ligne tørvejr
    return `${rainKey(worst.status, pct(worst) + (worst.prob == null ? '' : ' %'))} ${known ? `${n1(mm[0]) === n1(mm[1]) ? '' : 'op til '}${n1(Math.max(...mm))} mm` : '– mm'}`;
  }
  /* Mangler prognosen for den aktuelle time, vises en måling under 3 timer gammel */
  function mapWater() {
    const t = S.hours[S.sel], obs = S.sea && S.sea.latest;
    if (waterAt(t).levelCm == null && S.sel === S.nowIdx && obs && Math.abs(Date.now() / 1000 - obs.t) < 3 * 3600)
      return `${R.waterShort({ t: [t], levelCm: [obs.cm] }, t, C.level, fHM)} målt ${fHM.format(obs.t * 1000)}`;
    return R.waterShort(S.edr && S.edr.dkss, t, C.level, fHM);
  }

  /* ---------- uge-overblik ---------- */
  function buildMeta() {
    S.meta = S.hours.map((t) => ({ key: fKey.format(t * 1000), hour: parseInt(fHour.format(t * 1000), 10) }));
  }
  function renderHeat() {
    const [h0, h1] = C.dayHours, n = h1 - h0 + 1, days = [];
    S.meta.forEach((m, i) => {
      let d = days[days.length - 1];
      if (!d || d.key !== m.key) { d = { key: m.key, idx: [] }; days.push(d); }
      if (m.hour >= h0 && m.hour <= h1) d.idx.push(i);
    });
    let html = `<div class="hrow head" style="--n:${n}"><span></span>${Array.from({ length: n }, (_, k) => `<span>${String(h0 + k).padStart(2, '0')}</span>`).join('')}</div>`;
    days.forEach((d) => {
      if (!d.idx.length) return;
      const rows = KEYS.map((k) => {
        let go = 0;
        const cells = d.idx.map((i) => {
          const s = stretchAt(k, i), a = s.assess;
          if (a && a.status === 'go') go++;
          const st = a ? a.status : 'none';
          const t = S.hours[i] * 1000;
          const title = `${C.stretches[k].short} ${fDay.format(t)} kl. ${fHM.format(t)}: ` + (a ? `${R.STATUS_TEXT[st]}, ${n1(a.speed)} m/s fra ${a.dir}` + (s.wave ? `, bølger ${n2(s.wave.value)} m` : '') : 'Vind mangler') + `, nedbør: ${rainText(s.rain)}`;
          return `<button type="button" class="cell${S.hours[i] * 1000 + 3600e3 <= Date.now() ? ' past' : ''}" data-i="${i}" title="${title}" aria-label="${title}">${windPart(st, !s.isDay, n0(a && a.speed))}${rainPart(s.rain, '')}</button>`;
        }).join('');
        return { k, go, cells };
      });
      const t0 = S.hours[d.idx[0]] * 1000;
      const head = `<div class="dayhead"><b>${fDay.format(t0)}</b><small>Rovejr-timer: ${C.stretches.aarhus.short} ${rows[0].go} · ${C.stretches.studstrup.short} ${rows[1].go}</small></div>`;
      html += `<div class="day">${head}` + rows.map((r) => `<div class="hrow" style="--n:${d.idx.length}"><span class="rl">${C.stretches[r.k].short}</span>${r.cells}</div>`).join('') + `</div>`;
    });
    $('heat').innerHTML = html;
    markHeatSel();
  }
  function markHeatSel() {
    document.querySelectorAll('#heat .cell').forEach((c) => c.classList.toggle('sel', +c.dataset.i === S.sel));
  }

  /* ---------- målinger ---------- */
  function renderObs() {
    const o = S.windObs;
    if (!o) { $('obs').textContent = 'Måling ikke tilgængelig lige nu.'; return; }
    const a = R.assessWind(o.speed, o.gust, o.dir, C.rules);
    const model = S.om ? stretchAt('aarhus', S.nowIdx).assess : null;
    $('obs').innerHTML = `<dl>
      <dt>${o.station} kl. ${fHM.format(o.t * 1000)}</dt><dd><b>${n1(o.speed)} m/s</b> fra ${o.dir != null ? R.compass(o.dir) + ' (' + n0(o.dir) + '°)' : '–'}</dd>
      <dt>Vindstød (10 min)</dt><dd>${n1(o.gust)} m/s</dd>
      <dt>Lufttemperatur</dt><dd>${n1(o.temp)} °C</dd>
      <dt>Efter reglerne</dt><dd>${a ? `<span class="badge ${a.status}">${R.STATUS_TEXT[a.status]}</span>` : '–'}</dd>
      ${model ? `<dt>Model ved Egå nu</dt><dd>${n1(model.speed)} m/s fra ${model.dir}</dd>` : ''}
    </dl><p class="hint">Stationen ligger på kysten ved Sletterhage, ca. 35 km fra Egå – brug den som pejlemærke, ikke som facit for Egå. Målingerne er rå og ikke kvalitetskontrollerede.</p>`;
  }

  function renderRules() {
    const r = C.rules, w = C.rain, mm = String(w.riskMm).replace('.', ','), on = R.COMPASS.filter((d) => !r.offshore.includes(d)), off = r.offshore;
    $('rules').innerHTML = `<p class="rule">✓ <b>Vind fra havet</b> (${on.join(', ')}): rovejr op til <b>${r.onshoreMax} m/s</b>.<br>
      ✓ <b>Vind fra land</b> (${off.join(', ')}): rovejr op til <b>${r.offshoreMax} m/s</b>.<br>
      ! Op til ${r.edgeMargin} m/s over grænsen vises som <b>grænsetilfælde</b> (gul). Kraftige vindstød (⚠️), tåge, mørke og koldt vand ændrer ikke farven – læs dem i boksene for strækningerne og uge-overblikket.<br>
      Bølger og vandstand indgår som information og afgør strækningernes indbyrdes rangering, men ikke grøn/gul/rød. Vind = 10 m vind.</p>
      <p class="rule"><b>Tidsfelterne er delt i to:</b> vind øverst (grøn, gul, rød) og sandsynlighed for nedbør nederst (blå).<br>
      ${rainKey('dry', R.RAIN_TEXT.dry)} højst ${w.riskPct} % og under ${mm} mm.<br>
      ${rainKey('risk', R.RAIN_TEXT.risk)} over ${w.riskPct} % eller mindst ${mm} mm.<br>
      ${rainKey('wet', R.RAIN_TEXT.wet)} over ${w.wetPct} %.<br>
      ${rainKey('none', '–')} data mangler.<br>
      Tallet gælder den værste del af strækningen i den time, der begynder ved klokkeslættet. Sandsynlighed og mængde kommer fra hver sin model og kan være uenige. Nedbør ændrer aldrig vindens farve.</p>`;
  }

  /* ---------- datakilder ---------- */
  function setStatus(k, state, text) { S.status[k] = { state, text }; renderStatus(); }
  function renderStatus() {
    const order = [['om', 'Vind og vejr (Open-Meteo / DMI HARMONIE)'], ['marine', 'Havmodel (Open-Meteo)'], ['wind', 'Vindmåling (DMI)'], ['sea', 'Vandstandsmåling (DMI)'], ['edr', 'Bølger og vandstand (DMI WAM/DKSS)']];
    $('status').replaceChildren(...order.map(([k, label]) => {
      const s = S.status[k] || { state: 'busy', text: 'henter …' };
      const li = document.createElement('li'), span = document.createElement('span'), b = document.createElement('b');
      li.className = s.state;
      b.textContent = label + ':';
      span.append(b, ' ' + s.text);
      li.append(document.createElement('i'), span);
      return li;
    }));
  }
  function edrStatus() {
    const e = S.edrInfo; if (!e) return;
    if (e.source === 'none') return setStatus('edr', 'err', 'ikke tilgængelig (' + e.error + ') – bruger grov havmodel');
    const how = { live: 'hentet live', cache: 'fra browserens cache', snapshot: 'fra serverens seneste hentning', stale: 'forældede data (DMI svarer ikke)' }[e.source];
    setStatus('edr', e.source === 'stale' ? 'warn' : 'ok', `${how}${e.ageMs > 60000 ? ', ' + ago(e.ageMs) + ' gamle' : ''}`);
  }

  /* ---------- mobil: faner ---------- */
  const MQ = window.matchMedia('(max-width: 699px)'); // samme brudpunkt som i style.css
  const mobile = () => MQ.matches;
  const TABS = ['nu', 'kort', 'uge', 'mere'];
  /* x = vandret placering af ugen og timestriben, weekSel og hoursSel = den tid, de sidst blev stillet efter */
  const V = { tab: 'nu', x: { week: 0, hours: 0 }, weekSel: null, hoursSel: null };
  function setTab() {
    const h = location.hash.slice(1), tab = TABS.includes(h) ? h : 'nu';
    if (tab === V.tab) return;
    keepX();
    V.tab = document.body.dataset.tab = tab;
    document.querySelectorAll('#m-tabs a').forEach((a) => {
      if (a.hash === '#' + tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (!mobile()) return;
    window.scrollTo(0, 0);
    if (tab === 'kort' && S.om) { renderMap(); sizeMap(); }
    if (tab === 'uge') openWeek();
    if (tab === 'nu') placeHours();
  }
  function layout() { // ved start og når bredden krydser brudpunktet
    history.scrollRestoration = mobile() ? 'manual' : 'auto';
    if (!S.om) return;
    Object.keys(BOX).forEach(placeX); renderControls(); renderMobile(); renderMap(); sizeMap();
  }
  /* Tegner en liste igen og bevarer fokus på det samme felt (data-f) */
  function draw(id, html) {
    const el = $(id), f = el.contains(document.activeElement) ? document.activeElement.dataset.f : null;
    el.innerHTML = html;
    const next = f && [...el.querySelectorAll('[data-f]')].find((e) => e.dataset.f === f);
    if (next) next.focus({ preventScroll: true });
  }

  /* ---------- mobil: indhold ---------- */
  const pad2 = (h) => String(h).padStart(2, '0');
  const hourAt = (key, hour) => S.meta.findIndex((m) => m.key === key && m.hour === hour); // -1 = findes ikke
  const isPast = (i) => S.hours[i] * 1000 + 3600e3 <= Date.now();
  /* Statusfarve og tegn, så farven aldrig står alene */
  const mClass = (a) => (a ? a.status : 'none');
  const mSign = (a) => (a && a.status !== 'go' ? ICON[a.status] : '');
  const mText = (a) => (a ? `${R.STATUS_TEXT[a.status]} ${n1(a.speed)} m/s` : 'Mangler data');
  function renderMobile() {
    document.body.classList.add('hasdata');
    if (!mobile()) return;
    renderMCards(); renderMHours(); renderMWeek(); renderMRoute();
  }
  function renderMCards() {
    const { st, best } = overview(S.sel), epoch = S.hours[S.sel];
    draw('m-cards', KEYS.map((k) => {
      const a = st[k].assess, name = C.stretches[k].short;
      if (!a) return `<article class="m-box"><h3>${name}</h3><p>Ingen data</p></article>`;
      return `<article class="m-box"><h3>${name}${k === best ? ' <span role="img" aria-label="bedst">★</span>' : ''}</h3>
        <div class="m-st ${a.status}">${ICON[a.status]} ${R.STATUS_TEXT[a.status]}</div>
        <div class="m-wind">${arrowSvg(degOf(k, S.sel))}<b>${n1(a.speed)}</b> <span>m/s fra ${a.dir}</span></div>
        <p class="m-mute">Grænse ${a.limit} · ${a.headroom >= 0 ? `${n1(a.headroom)} til grænsen` : `${n1(-a.headroom)} over grænsen`}</p>
        <p>Stød ${n1(a.gust)}${a.gustWarn ? ' ⚠️' : ''}</p></article>`;
    }).join(''));
    /* Ens tekst vises én gang. Er der forskel, vises begge, så en forskel aldrig skjules. */
    const both = (fn) => {
      const [a, b] = KEYS.map((k) => fn(st[k]));
      return a === b ? a : `<span>${C.stretches.aarhus.short} ${a} ·</span> <span>${C.stretches.studstrup.short} ${b}</span>`;
    };
    const wave = (s) => (s.wave ? `${s.wave.approx ? '~' : ''}${n2(s.wave.value)} m${s.wave.approx ? ' groft' : ''}` : NONE);
    const w = waterTexts(epoch), obs = S.sea && S.sea.latest;
    draw('m-common', `<dl><dt>Bølger</dt><dd>${both(wave)}</dd><dt>Vejr</dt><dd>${both(weatherText)}</dd><dt>Nedbør</dt><dd>${both((s) => rainText(s.rain))}</dd><dt>Vand</dt><dd>${w.temp}</dd>
      <dt>Vandstand</dt><dd>${w.level}${obs ? ` (målt ${cmText(obs.cm)} ${clock(obs.t)})` : ''}</dd><dt>${w.tideName.replace(' ', ' <span>')}</span></dt><dd>${w.tide}</dd></dl>`);
  }
  /* Én time som knap: klokkeslæt, Aarhus og Studstrup. day = dato i oplæsningen, mm = vis også nedbørsmængden */
  function hourCell(key, hour, day, mm) {
    const i = hourAt(key, hour), st = KEYS.map((k) => (i < 0 ? null : stretchAt(k, i)));
    const label = `${day ? day + ' ' : ''}kl. ${pad2(hour)}: ` + KEYS.map((k, x) => `${C.stretches[k].short} ${mText(st[x] && st[x].assess)}, nedbør: ${rainText(st[x] && st[x].rain)}`).join('. ');
    return `<button type="button" class="${i === S.sel ? 'sel' : ''}${i >= 0 && isPast(i) ? ' past' : ''}" data-i="${i}" data-f="${key}|${hour}" aria-pressed="${i === S.sel}" aria-label="${label}"${i < 0 ? ' disabled' : ''}>${pad2(hour)}` +
      st.map((s) => { const a = s && s.assess; return `<span>${windPart(mClass(a), s && !s.isDay, mSign(a) + n0(a && a.speed))}${rainPart(s && s.rain, '%', mm)}</span>`; }).join('') + '</button>';
  }
  /* Dagens viste timer og alle dage i prognosen: [{ key, day }] */
  const dayHours = () => { const [h0, h1] = C.dayHours; return Array.from({ length: h1 - h0 + 1 }, (_, n) => h0 + n); };
  const allDays = () => [...new Set(S.meta.map((m) => m.key))].map((key) => ({ key, day: fDay.format(S.hours[S.meta.findIndex((m) => m.key === key)] * 1000) }));
  /* Timestriben på Nu: alle dage efter hinanden. Datoen bliver stående, så længe dagen er i syne. */
  function renderMHours() {
    const hours = dayHours();
    const days = allDays().map(({ key, day }) => `<div class="m-sday"><h3>${day}</h3><div class="m-cells">${hours.map((h) => hourCell(key, h, day)).join('')}</div></div>`).join('');
    keepX();
    draw('m-hours', `<div class="m-row"><span class="m-mute">Aarhus over Studstrup · m/s og nedbør</span><button type="button" class="nowbtn m-now" data-f="nu">Nu</button></div><div class="m-strip">${days}</div>`);
    placeHours();
  }
  /* Striben flytter sig kun, når den valgte tid (eller prognosens første time) er ændret og timen ikke er helt synlig, eller ved force. */
  function placeHours(force) {
    const box = scrollBox('hours'); if (!box) return;
    const id = `${S.hours[0]}|${S.hours[S.sel]}`, first = !V.hoursSel;
    placeX('hours');
    if (id === V.hoursSel && !force) return;
    V.hoursSel = id;
    const [h0, h1] = C.dayHours, shown = S.meta.map((m, i) => i).filter((i) => S.meta[i].hour >= h0 && S.meta[i].hour <= h1);
    const next = shown.find((i) => i >= S.sel), cell = box.querySelector(`[data-i="${next == null ? shown[shown.length - 1] : next}"]`);
    const c = cell.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (force || first || c.left < b.left - 1 || c.right > b.right + 1) box.scrollLeft += c.left - b.left;
    V.x.hours = box.scrollLeft;
  }
  /* Ugen: én række pr. dag. Alle dage ligger i samme felt (.m-scroll), så de ruller sammen til siden. */
  function renderMWeek() {
    const hours = dayHours();
    const names = `<div class="m-names" aria-hidden="true">${KEYS.map((k) => `<span>${C.stretches[k].short}</span>`).join('')}</div>`;
    const days = allDays().map(({ key, day }) =>
      `<div class="m-day" data-day="${key}"><h3>${day}</h3><div class="m-hrow">${names}${hours.map((h) => hourCell(key, h, day, true)).join('')}</div></div>`).join('');
    keepX(); // lige før tegningen, for scroll-hændelsen kan være på vej
    draw('m-week', `<p class="m-mute">Hvert felt viser <b>vind</b> i m/s og <b>nedbør</b>: sandsynlighed i % og mængde i mm på en time. Rul til siden for at se flere timer, og tryk på en time for at vælge den.</p>
      <div class="m-box"><div class="m-scroll">${days}</div></div>
      <p class="m-mute"><b>Vind:</b> ! = grænsetilfælde, ✕ = ikke rovejr, skraveret = mørkt.<br><b>Nedbør:</b> ${RAIN_KEYS()} ${rainKey('none', '–')} mangler.</p>`);
    if (V.weekSel) placeX('week'); else openWeek();
  }
  /* Et nyt eller skjult felt har glemt sin placering. Sæt den gemte igen. */
  const BOX = { week: '.m-scroll', hours: '.m-strip' };
  function scrollBox(k) { const box = document.querySelector(BOX[k]); return box && box.offsetWidth ? box : null; }
  function placeX(k) { const box = scrollBox(k); if (box) box.scrollLeft = V.x[k]; }
  function keepX() { Object.keys(BOX).forEach((k) => { const box = scrollBox(k); if (box) V.x[k] = box.scrollLeft; }); }
  /* Tastatur: browseren lader et felt, der kun lige kan ses, stå halvt skjult. Rul det helt frem. */
  function showFocus(e) {
    const c = e.target, box = c.closest('.m-scroll, .m-strip'); if (!box || !c.matches(':focus-visible')) return;
    const r = c.getBoundingClientRect(), b = box.getBoundingClientRect(), names = c.parentNode.querySelector('.m-names');
    const left = names ? names.getBoundingClientRect().right : b.left;
    if (r.left < left) box.scrollLeft += r.left - left; else if (r.right > b.right) box.scrollLeft += r.right - b.right;
  }
  /* Uge åbnes: den valgte time stilles forrest, hvis den er ændret siden sidst, og den valgte dag rulles frem. */
  function openWeek() {
    const box = scrollBox('week'); if (!box) return;
    const m = S.meta[S.sel], id = `${m.key}|${m.hour}`, day = box.querySelector(`[data-day="${m.key}"]`);
    placeX('week');
    if (id !== V.weekSel) {
      const [h0, h1] = C.dayHours, cell = day.querySelector(`[data-f="${m.key}|${Math.max(h0, Math.min(m.hour, h1))}"]`);
      box.scrollLeft += cell.getBoundingClientRect().left - day.querySelector('.m-names').getBoundingClientRect().right;
      V.weekSel = id; V.x.week = box.scrollLeft;
    }
    const r = day.getBoundingClientRect(), over = r.bottom + 8 - $('m-tabs').getBoundingClientRect().top;
    if (over > 0) window.scrollBy(0, Math.min(over, r.top));
  }
  function renderMRoute() {
    const names = ['Start', 'Midt', 'Slut'];
    draw('m-routelist', KEYS.map((k) => `<div><b>${C.stretches[k].short}:</b> ${stretchAt(k, S.sel).pts.map((p, n) => `${names[n]} ${n1(p && p.speed)}`).join(' · ')} m/s</div>`).join(''));
  }
  function startMobile() {
    $('m-hours').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.i) return select(+b.dataset.i);
      goNow(); placeHours(true);
    });
    $('m-hours').addEventListener('scroll', keepX, true);
    $('m-week').addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      select(+b.dataset.i); location.hash = 'nu'; setTab();
      const sel = document.querySelector('#m-hours .sel'); if (sel) sel.focus({ preventScroll: true });
    });
    $('m-week').addEventListener('scroll', keepX, true); // true: scroll bobler ikke
    ['m-week', 'm-hours'].forEach((id) => $(id).addEventListener('focusin', showFocus));
    $('m-legend').onclick = () => {
      const open = document.querySelector('.mapwrap').classList.toggle('showlegend');
      $('m-legend').setAttribute('aria-expanded', open);
    };
    window.addEventListener('hashchange', setTab);
    MQ.addEventListener('change', layout);
    setTab(); layout(); watchMap();
  }

  /* ---------- samlet visning ---------- */
  function select(i) {
    if (!S.om) return;
    S.sel = Math.max(0, Math.min(S.hours.length - 1, i)); S.selTouched = true;
    renderControls(); renderSummary(); renderMap(); markHeatSel(); renderMobile(); renderWhen();
  }
  /* Tilbage til nu: siden følger igen med uret */
  function goNow() { select(S.nowIdx); S.selTouched = false; }
  function renderAll() {
    if (!S.om) return;
    renderControls(); renderSummary(); renderMap(); renderHeat(); renderMobile(); renderObs(); renderStatus(); renderWhen();
    $('updated').textContent = 'Opdateret ' + fHM.format(S.loadedAt);
  }
  function indexNow() {
    const now = Date.now() / 1000; let idx = 0;
    S.hours.forEach((t, i) => { if (t <= now) idx = i; });
    return idx;
  }

  async function load() {
    $('error').hidden = true;
    ['om', 'marine', 'wind', 'sea'].forEach((k) => setStatus(k, 'busy', 'henter …'));
    const [om, mar, wind, sea] = await Promise.allSettled([D.openMeteo(), D.marine(), D.windObs(), D.seaObs()]);
    const fail = (k, r) => setStatus(k, 'err', 'fejl: ' + (r.reason && r.reason.message || r.reason));
    if (om.status === 'fulfilled') {
      const chosen = S.hours[S.sel];
      S.om = om.value; S.hours = S.om[0].hourly.time; buildMeta();
      if (mobile() && S.selTouched) { const i = S.hours.indexOf(chosen); if (i < 0) S.selTouched = false; else S.sel = i; } // ny dag flytter timerne
      setStatus('om', 'ok', 'ok');
    }
    else { fail('om', om); $('error').hidden = false; $('error').innerHTML = 'Kunne ikke hente vejrprognosen fra Open-Meteo. <button id="retry" type="button">Prøv igen</button>'; $('retry').onclick = load; }
    if (mar.status === 'fulfilled') { S.marine = mar.value; S.maps.marine = null; setStatus('marine', 'ok', 'ok (grov, åbent hav)'); } else fail('marine', mar);
    if (wind.status === 'fulfilled') { S.windObs = wind.value; setStatus('wind', 'ok', 'ok'); } else { S.windObs = null; fail('wind', wind); }
    if (sea.status === 'fulfilled') { S.sea = sea.value; setStatus('sea', 'ok', 'ok'); } else { S.sea = null; fail('sea', sea); }
    if (!S.om) return;
    S.nowIdx = indexNow(); if (!S.selTouched) S.sel = S.nowIdx;
    S.loadedAt = Date.now(); renderAll();
    if (!S.edrInfo || S.edrInfo.source === 'none' || S.edrInfo.source === 'stale' || (S.edrInfo.ageMs || 0) > 3 * 3600e3) loadEdr();
  }
  async function loadEdr() {
    setStatus('edr', 'busy', 'henter …');
    const info = await D.edr((m) => { setStatus('edr', 'busy', m); });
    S.edrInfo = info; S.edr = info.data; S.maps.wam = {}; S.maps.dkss = null;
    edrStatus(); renderAll();
  }

  /* ---------- start ---------- */
  function start() {
    renderRules(); renderStatus(); startMobile();
    $('slider').addEventListener('input', (e) => select(+e.target.value));
    $('prev').onclick = () => select(S.sel - 1);
    $('next').onclick = () => select(S.sel + 1);
    $('now').onclick = goNow;
    $('heat').addEventListener('click', (e) => { const b = e.target.closest('.cell'); if (b) select(+b.dataset.i); });
    load();
    setInterval(load, 10 * 60 * 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.__rovejr = { S, stretchAt, select, renderAll }; // til fejlfinding og test
})();
