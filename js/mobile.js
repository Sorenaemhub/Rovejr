/* Egå Rovejr – fanerne Nu, Kort, Uge og Mere på mobil. */
(function () {
  const C = window.ROVEJR_CONFIG, R = window.Rovejr;
  const { $, KEYS, S, n1, n2, n0, arrowSvg, stretchAt, cmText, NONE, waterTexts, weatherText, rainText, rainPart, windPart, RAIN_KEYS, rainKey,
    overview, ICON, clock, allDays, weekHours, pad2, hourAt, isPast, MQ, mobile } = window.RovejrView;
  const { sizeMap, watchMap, renderMap } = window.RovejrMap;

  /* ---------- mobil: faner ---------- */
  let app = null; // sættes i startMobile()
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
    Object.keys(BOX).forEach(placeX); app.renderControls(); renderMobile(); renderMap(); sizeMap();
  }
  /* Tegner en liste igen og bevarer fokus på det samme felt (data-f) */
  function draw(id, html) {
    const el = $(id), f = el.contains(document.activeElement) ? document.activeElement.dataset.f : null;
    el.innerHTML = html;
    const next = f && [...el.querySelectorAll('[data-f]')].find((e) => e.dataset.f === f);
    if (next) next.focus({ preventScroll: true });
  }

  /* ---------- mobil: indhold ---------- */
  const mClass = (a) => (a ? a.status : 'none');
  /* Oplæsning: her står status som tekst, så farven aldrig står alene */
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
      if (!a) return `<article class="m-box"><h3>${name}</h3><p>Mangler vinddata</p></article>`;
      return `<article class="m-box"><h3>${name}${k === best ? ' <span role="img" aria-label="bedst">★</span>' : ''}</h3>
        <div class="m-st ${a.status}">${ICON[a.status]} ${R.STATUS_TEXT[a.status]}</div>
        <div class="m-wind">${arrowSvg(st[k].deg)}<b>${n1(a.speed)}</b> <span>m/s fra ${a.dir}</span></div>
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
      <dt>Vandstand</dt><dd>${w.level}${obs ? ` (målt ${cmText(obs.cm)} ${clock(obs.t)})` : ''}</dd></dl>`);
  }
  /* Én time som knap: klokkeslæt, Aarhus og Studstrup. day = dato i oplæsningen, mm = vis også nedbørsmængden */
  function hourCell(key, hour, day, mm) {
    const i = hourAt(key, hour), st = KEYS.map((k) => (i < 0 ? null : stretchAt(k, i)));
    const label = `${day ? day + ' ' : ''}kl. ${pad2(hour)}: ` + KEYS.map((k, x) => `${C.stretches[k].short} ${mText(st[x] && st[x].assess)}, nedbør: ${rainText(st[x] && st[x].rain)}`).join('. ');
    return `<button type="button" class="${i === S.sel ? 'sel' : ''}${i >= 0 && isPast(i) ? ' past' : ''}" data-i="${i}" data-f="${key}|${hour}" aria-pressed="${i === S.sel}" aria-label="${label}"${i < 0 ? ' disabled' : ''}>${pad2(hour)}` +
      st.map((s) => { const a = s && s.assess; return `<span>${windPart(mClass(a), n0(a && a.speed))}${rainPart(s && s.rain, '%', mm)}</span>`; }).join('') + '</button>';
  }
  /* Timestriben på Nu: alle dage efter hinanden. Datoen bliver stående, så længe dagen er i syne. */
  function renderMHours() {
    const days = allDays().map(({ key, day, hours }) => `<div class="m-sday"><h3>${day}</h3><div class="m-cells">${hours.map((h) => hourCell(key, h, day)).join('')}</div></div>`).join('');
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
    const shown = S.hours.map((t, i) => i).filter((i) => R.isLight(S.om, i));
    const next = shown.find((i) => i >= S.sel), cell = box.querySelector(`[data-i="${next == null ? shown[shown.length - 1] : next}"]`);
    if (!cell) return;
    const c = cell.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (force || first || c.left < b.left - 1 || c.right > b.right + 1) box.scrollLeft += c.left - b.left;
    V.x.hours = box.scrollLeft;
  }
  /* Ugen: én række pr. dag. Alle dage ligger i samme felt (.m-scroll), så de ruller sammen til siden. */
  function renderMWeek() {
    const list = allDays(), week = weekHours(list);
    const names = `<div class="m-names" aria-hidden="true">${KEYS.map((k) => `<span>${C.stretches[k].short}</span>`).join('')}</div>`;
    const days = list.map(({ key, day, hours }) =>
      `<div class="m-day" data-day="${key}"><h3>${day}</h3><div class="m-hrow">${names}${week.map((h) => (hours.includes(h) ? hourCell(key, h, day, true) : '<span class="m-gap"></span>')).join('')}</div></div>`).join('');
    keepX(); // lige før tegningen, for scroll-hændelsen kan være på vej
    draw('m-week', `<p class="m-mute">Hvert felt viser <b>vind</b> i m/s og <b>nedbør</b>: sandsynlighed i % og mængde i mm på en time. Rul til siden for at se flere timer, og tryk på en time for at vælge den.</p>
      <div class="m-box"><div class="m-scroll">${days}</div></div>
      <p class="m-mute"><b>Vind:</b> ${Object.keys(R.STATUS_TEXT).map((k) => `<span class="wind ${k}">${R.STATUS_TEXT[k]}</span>`).join(' ')}<br><b>Nedbør:</b> ${RAIN_KEYS()} ${rainKey('none', '–')} mangler.<br>Kun timer med dagslys vises, også dem med solopgang og solnedgang.</p>`);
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
    if (!day) return; // dagen har ingen timer med dagslys
    if (id !== V.weekSel) {
      const far = (b) => Math.abs(S.meta[b.dataset.i].hour - m.hour), cell = [...day.querySelectorAll('[data-i]')].reduce((a, b) => (far(b) < far(a) ? b : a));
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
  /* fns = funktioner fra js/app.js, der indlæses senere: { select, goNow, renderControls } */
  function startMobile(fns) {
    app = fns;
    $('m-hours').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.i) return app.select(+b.dataset.i);
      app.goNow(); placeHours(true);
    });
    $('m-hours').addEventListener('scroll', keepX, true);
    $('m-week').addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      app.select(+b.dataset.i); location.hash = 'nu'; setTab();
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

  window.RovejrMobile = { renderMobile, startMobile };
})();
