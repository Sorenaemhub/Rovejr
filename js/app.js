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
    const weather = R.classifyWeather({ code: H.weather_code[i], cloud: H.cloud_cover[i], vis: H.visibility[i],
      temp: H.temperature_2m[i], rh: H.relative_humidity_2m[i], precip: H.precipitation[i], isDay: H.is_day[i] }, C.rules);
    return { key, assess: worst, pts, weather, wave: waveAt(key, S.hours[i]), temp: H.temperature_2m[i], vis: H.visibility[i], isDay: !!H.is_day[i] };
  }

  /* ---------- opsummering ---------- */
  function renderSummary() {
    const i = S.sel, st = {};
    KEYS.forEach((k) => (st[k] = stretchAt(k, i)));
    const cmp = R.compareStretches(
      st.aarhus.assess && { status: st.aarhus.assess.status, headroom: st.aarhus.assess.headroom, wave: st.aarhus.wave && st.aarhus.wave.value },
      st.studstrup.assess && { status: st.studstrup.assess.status, headroom: st.studstrup.assess.headroom, wave: st.studstrup.wave && st.studstrup.wave.value });
    const best = cmp.best === 'a' ? 'aarhus' : cmp.best === 'b' ? 'studstrup' : null;
    const when = i === S.nowIdx ? 'lige nu' : clock(S.hours[i]);
    let reco;
    if (cmp.best === 'a' || cmp.best === 'b') reco = `Bedst ${when}: <b>${C.stretches[best].name.toLowerCase()}</b> – ${cmp.reason.toLowerCase()}.`;
    else if (cmp.best === 'equal') reco = `Begge strækninger ser ens ud ${when} – ${cmp.reason.toLowerCase()}.`;
    else reco = `${cmp.reason} (${when}).`;
    $('reco').innerHTML = reco;

    $('summary').innerHTML = KEYS.map((k) => {
      const s = st[k], a = s.assess, cfg = C.stretches[k];
      if (!a) return `<article class="card"><h3>${cfg.name}</h3><p>Ingen data</p></article>`;
      const icon = { go: '✓', edge: '!', nogo: '✕' }[a.status];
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
          <dt>Vejr</dt><dd>${s.weather.icon} ${s.weather.label}, ${n0(s.temp)} °C${s.vis != null ? ', sigt ' + (s.vis >= 10000 ? '>10' : n1(s.vis / 1000)) + ' km' : ''}</dd>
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
    $('timelabel').textContent = `${fDayLong.format(t)} kl. ${fHM.format(t)}${i === S.nowIdx ? ' (nu)' : ''}`;
    $('now').disabled = i === S.nowIdx;
  }

  /* ---------- kort ---------- */
  const M = { map: null, lines: {}, marks: [], level: null, wind: null, inited: false };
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
    const wind = L.control({ position: 'topright' });
    wind.onAdd = () => (M.wind = L.DomUtil.create('div', 'windbox'));
    wind.addTo(M.map);
    const ctl = L.control({ position: 'bottomright' });
    ctl.onAdd = () => (M.level = L.DomUtil.create('div', 'levelbox'));
    ctl.addTo(M.map);
    M.map.fitBounds(all, { paddingTopLeft: [30, 30], paddingBottomRight: [30, 85] }); // plads til vandstandsboksen
  }
  function renderMap() {
    initMap(); if (!M.map) return;
    M.marks.forEach((m) => m.remove()); M.marks = [];
    const dirs = new Set();
    KEYS.forEach((k) => {
      const s = stretchAt(k, S.sel);
      M.lines[k].bindTooltip(`${C.stretches[k].name}: ${s.assess ? R.STATUS_TEXT[s.assess.status] : 'ingen data'}`, { sticky: true });
      C.stretches[k].samples.forEach((p, n) => {
        const a = s.pts[n]; if (!a) return;
        const H = S.om[PT[k][n]].hourly, deg = H.wind_direction_10m[S.sel];
        dirs.add(a.dirFull);
        M.marks.push(...windMark(p, a, deg));
      });
      if (s.wave) M.marks.push(waveMark(k, s.wave));
    });
    M.wind.textContent = dirs.size ? 'Vind fra ' + [...dirs].join(' og ') : 'Ingen vinddata';
    renderMapLevel();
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
  /* Vandstand gælder hele området og vises derfor som én boks i kortets hjørne. */
  function renderMapLevel() {
    const epoch = S.hours[S.sel], obs = S.sea && S.sea.latest, dk = S.edr && S.edr.dkss;
    let cm = waterAt(epoch).levelCm, src = 'prognose';
    if (cm == null && S.sel === S.nowIdx && obs && Math.abs(Date.now() / 1000 - obs.t) < 3 * 3600) { cm = Math.round(obs.cm); src = `målt ${fHM.format(obs.t * 1000)}`; }
    const sign = (v) => `${v > 0 ? '+' : ''}${v} cm`;
    const lv = R.levelClass(cm, C.level);
    let html = lv ? `<div class="lv ${lv.key}"><b>${lv.label} ${sign(cm)}</b> <small>${src}</small></div>` : '<div class="lv">Vandstand ikke tilgængelig</div>';
    if (dk) {
      const next = R.nextTides(dk.t, dk.levelCm, epoch);
      html += [['high', '▲ Højvande'], ['low', '▼ Lavvande']].filter(([k]) => next[k]).sort((a, b) => next[a[0]].t - next[b[0]].t)
        .map(([k, label]) => `<div>${label} ${clock(next[k].t)} <small>(${sign(next[k].cm)})</small></div>`).join('');
    }
    M.level.innerHTML = html;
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
          const title = a ? `${C.stretches[k].short} ${fDay.format(t)} kl. ${fHM.format(t)}: ${R.STATUS_TEXT[st]}, ${n1(a.speed)} m/s fra ${a.dir}` + (s.wave ? `, bølger ${n2(s.wave.value)} m` : '') : 'Ingen data';
          return `<button type="button" class="cell ${st}${S.hours[i] * 1000 + 3600e3 <= Date.now() ? ' past' : ''}${s.isDay ? '' : ' dark'}" data-i="${i}" title="${title}" aria-label="${title}">${a ? Math.round(a.speed) : ''}</button>`;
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

  /* ---------- vand ---------- */
  function renderWater() {
    const epoch = S.hours[S.sel], w = waterAt(epoch), lv = R.levelClass(w.levelCm, C.level);
    const obs = S.sea && S.sea.latest;
    const lvObs = obs && R.levelClass(obs.cm, C.level);
    const rows = [];
    rows.push(`<dt>Prognose (valgt tid)</dt><dd>${w.levelCm != null ? `<b>${w.levelCm > 0 ? '+' : ''}${w.levelCm} cm</b> – ${lv.label}` : 'ikke tilgængelig'}</dd>`);
    if (obs) rows.push(`<dt>Målt nu, ${S.sea.station}</dt><dd><b>${obs.cm > 0 ? '+' : ''}${n0(obs.cm)} cm</b> – ${lvObs.label} <small>(${fHM.format(obs.t * 1000)})</small></dd>`);
    rows.push(`<dt>Vandtemperatur</dt><dd>${w.tempC != null ? `<b>${n1(w.tempC)} °C</b>${w.tempC < C.rules.coldWaterC ? ' – koldt vand' : ''}` : 'ikke tilgængelig'}</dd>`);
    const hint = lv ? lv.hint : (lvObs ? lvObs.hint : '');
    $('water').innerHTML = `<dl>${rows.join('')}</dl><p class="hint">${hint} Vandstand er i cm over middelvande. Tidevandet er lille her – høj/lav vandstand skyldes mest vind og lufttryk.</p>${levelChart()}`;
  }
  function levelChart() {
    const obs = S.sea ? S.sea.series : [], dk = S.edr && S.edr.dkss ? S.edr.dkss : null;
    if (!obs.length && !dk) return '';
    const dkPts = dk ? dk.t.map((t, i) => ({ t, cm: dk.levelCm[i] })).filter((p) => p.cm != null) : [];
    const all = obs.concat(dkPts);
    const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
    const ys = all.map((p) => p.cm), lo = Math.min(-30, Math.floor(Math.min(...ys) / 10) * 10), hi = Math.max(30, Math.ceil(Math.max(...ys) / 10) * 10);
    const W = 640, H = 170, pl = 34, pr = 8, pt = 8, pb = 22;
    const x = (t) => pl + (t - t0) / (t1 - t0 || 1) * (W - pl - pr), y = (v) => pt + (hi - v) / (hi - lo) * (H - pt - pb);
    const path = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ',' + y(p.cm).toFixed(1)).join('');
    const sel = S.hours[S.sel];
    let g = `<rect x="${pl}" y="${y(C.level.lowCm)}" width="${W - pl - pr}" height="${y(lo) - y(C.level.lowCm)}" fill="#dc2626" opacity=".08"/>` +
      `<rect x="${pl}" y="${y(hi)}" width="${W - pl - pr}" height="${y(C.level.highCm) - y(hi)}" fill="#1f6feb" opacity=".08"/>` +
      `<line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" stroke="currentColor" opacity=".3"/>`;
    [lo, 0, hi].forEach((v) => (g += `<text x="${pl - 4}" y="${y(v) + 4}" font-size="11" text-anchor="end" fill="currentColor" opacity=".7">${v}</text>`));
    const seen = new Set();
    for (let t = Math.ceil(t0 / 86400) * 86400; t <= t1; t += 86400) { /* UTC-midnat som skel; vis lokal dato */
      const lab = fDay.format(t * 1000).replace('.', ''); if (seen.has(lab)) continue; seen.add(lab);
      g += `<text x="${x(t)}" y="${H - 6}" font-size="10" text-anchor="middle" fill="currentColor" opacity=".7">${lab}</text>`;
    }
    if (obs.length) g += `<path d="${path(obs)}" fill="none" stroke="#64748b" stroke-width="2"/>`;
    if (dkPts.length) g += `<path d="${path(dkPts)}" fill="none" stroke="#1f6feb" stroke-width="2"/>`;
    const nowT = Date.now() / 1000;
    if (nowT >= t0 && nowT <= t1) g += `<line x1="${x(nowT)}" x2="${x(nowT)}" y1="${pt}" y2="${H - pb}" stroke="currentColor" stroke-dasharray="3 3" opacity=".5"/>`;
    if (sel >= t0 && sel <= t1) g += `<line x1="${x(sel)}" x2="${x(sel)}" y1="${pt}" y2="${H - pb}" stroke="#d97706" stroke-width="2"/>`;
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vandstand i cm: målt (grå) og prognose (blå)">${g}</svg>
      <p class="hint"><span style="color:#64748b">━</span> målt, ${S.sea ? S.sea.station : ''} · <span style="color:#1f6feb">━</span> DMI-prognose (DKSS) · stiplet = nu · orange = ${S.sel === S.nowIdx ? 'valgt tid' : `valgt tid (${clock(sel)})`}</p>`;
  }

  /* ---------- advarsler og målinger ---------- */
  function renderWarnings() {
    const i = S.sel, w = [];
    const st = {}; KEYS.forEach((k) => (st[k] = stretchAt(k, i)));
    const any = (f) => KEYS.some((k) => f(st[k]));
    if (any((s) => s.weather.key === 'fog')) w.push(['bad', '🌫️ Tåge eller dårlig sigtbarhed – hold øje med andre både']);
    if (any((s) => s.weather.key === 'frost')) w.push(['', '🥶 Rimfrost – glatte bådebroer og dæk']);
    if (any((s) => s.weather.key === 'thunder')) w.push(['bad', '⛈️ Torden – bliv i land']);
    if (any((s) => s.weather.key === 'snow')) w.push(['', '🌨️ Snefald – dårligt udsyn']);
    if (any((s) => !s.isDay)) w.push(['', '🌙 Mørkt – kræver lys og reflekser']);
    KEYS.forEach((k) => { const a = st[k].assess; if (a && a.gustWarn) w.push(['', `💨 ${C.stretches[k].short}: vindstød op til ${n1(a.gust)} m/s`]); });
    const wt = waterAt(S.hours[i]);
    if (wt.tempC != null && wt.tempC < C.rules.coldWaterC) w.push(['bad', `🧊 Vandtemperatur ${n1(wt.tempC)} °C – koldt vand, tag redningsveste på`]);
    const lv = R.levelClass(wt.levelCm, C.level);
    if (lv && lv.key === 'low') w.push(['', '⬇️ Lavt vand – hold længere fra kysten']);
    if (S.edrInfo && S.edrInfo.source === 'none') w.push(['', 'ℹ️ Bølger fra DMI mangler – viser grove tal fra Open-Meteo']);
    $('warnings').innerHTML = w.length ? `<ul class="chips">${w.map(([c, t]) => `<li class="chip ${c}">${t}</li>`).join('')}</ul>` : '<span class="chip ok">Ingen særlige advarsler</span>';
  }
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
    const r = C.rules, on = R.COMPASS.filter((d) => !r.offshore.includes(d)), off = r.offshore;
    $('rules').innerHTML = `<p class="rule">✓ <b>Vind fra havet</b> (${on.join(', ')}): rovejr op til <b>${r.onshoreMax} m/s</b>.<br>
      ✓ <b>Vind fra land</b> (${off.join(', ')}): rovejr op til <b>${r.offshoreMax} m/s</b>.<br>
      ! Op til ${r.edgeMargin} m/s over grænsen vises som <b>grænsetilfælde</b> (gul). Vindstød, tåge, mørke og koldt vand vises som advarsler.<br>
      Bølger og vandstand indgår som information og afgør strækningernes indbyrdes rangering, men ikke grøn/gul/rød. Vind = 10 m vind.</p>`;
  }

  /* ---------- datakilder ---------- */
  function setStatus(k, state, text) { S.status[k] = { state, text }; renderStatus(); }
  function renderStatus() {
    const order = [['om', 'Vind og vejr (Open-Meteo / DMI HARMONIE)'], ['marine', 'Havmodel (Open-Meteo)'], ['wind', 'Vindmåling (DMI)'], ['sea', 'Vandstandsmåling (DMI)'], ['edr', 'Bølger og vandstand (DMI WAM/DKSS)']];
    $('status').innerHTML = order.map(([k, label]) => {
      const s = S.status[k] || { state: 'busy', text: 'henter …' };
      return `<li class="${s.state}"><i></i><span><b>${label}:</b> ${s.text}</span></li>`;
    }).join('');
  }
  function edrStatus() {
    const e = S.edrInfo; if (!e) return;
    if (e.source === 'none') return setStatus('edr', 'err', 'ikke tilgængelig (' + e.error + ') – bruger grov havmodel');
    const how = { live: 'hentet live', cache: 'fra browserens cache', snapshot: 'fra serverens seneste hentning', stale: 'forældede data (DMI svarer ikke)' }[e.source];
    setStatus('edr', e.source === 'stale' ? 'warn' : 'ok', `${how}${e.ageMs > 60000 ? ', ' + ago(e.ageMs) + ' gamle' : ''}`);
  }

  /* ---------- samlet visning ---------- */
  function select(i) {
    S.sel = Math.max(0, Math.min(S.hours.length - 1, i)); S.selTouched = true;
    renderControls(); renderSummary(); renderMap(); renderWater(); renderWarnings(); markHeatSel(); renderWhen();
  }
  function renderAll() {
    if (!S.om) return;
    renderControls(); renderSummary(); renderMap(); renderHeat(); renderWater(); renderWarnings(); renderObs(); renderStatus(); renderWhen();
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
    if (om.status === 'fulfilled') { S.om = om.value; S.hours = S.om[0].hourly.time; buildMeta(); setStatus('om', 'ok', 'ok'); }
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
    renderRules(); renderStatus();
    $('slider').addEventListener('input', (e) => select(+e.target.value));
    $('prev').onclick = () => select(S.sel - 1);
    $('next').onclick = () => select(S.sel + 1);
    $('now').onclick = () => { S.selTouched = false; select(S.nowIdx); S.selTouched = false; };
    $('heat').addEventListener('click', (e) => { const b = e.target.closest('.cell'); if (b) select(+b.dataset.i); });
    load();
    setInterval(load, 10 * 60 * 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.__rovejr = { S, stretchAt, select }; // til fejlfinding
})();
