/* Egå Rovejr – kortet og boksen på det. */
(function () {
  const C = window.ROVEJR_CONFIG, R = window.Rovejr;
  const { $, KEYS, PT, COLORS, S, n1, n2, n0, fHM, waterAt, stretchAt, pct, rainKey, mobile } = window.RovejrView;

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

  window.RovejrMap = { sizeMap, watchMap, renderMap };
})();
