/* Egå Rovejr – tidsvælger, målinger, regler, datakilder, hentning og start. Indlæses til sidst. */
(function () {
  const C = window.ROVEJR_CONFIG, R = window.Rovejr, D = window.RovejrData;
  const { $, S, n1, n0, fDay, fDayLong, fHM, stretchAt, rainKey, sameDay, renderWhen, buildMeta, mobile } = window.RovejrView;
  const { renderMap } = window.RovejrMap;
  const { renderSummary, renderHeat, markHeatSel } = window.RovejrDesktop;
  const { renderMobile, startMobile } = window.RovejrMobile;

  const ago = (ms) => { const m = Math.round(ms / 60000); return m < 90 ? `${m} min` : `${Math.round(m / 60)} t`; };

  /* ---------- tidsvælger ---------- */
  function renderControls() {
    const i = S.sel, t = S.hours[i] * 1000;
    $('slider').max = S.hours.length - 1; $('slider').value = i;
    $('timelabel').textContent = mobile() ? `${fDay.format(t)} kl. ${fHM.format(t)}` : `${fDayLong.format(t)} kl. ${fHM.format(t)}${i === S.nowIdx ? ' (nu)' : ''}`;
    $('now').disabled = i === S.nowIdx;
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
      ! Op til ${r.edgeMargin} m/s over grænsen vises som <b>grænsetilfælde</b> (gul). Kraftige vindstød (⚠️), tåge og koldt vand ændrer ikke farven – læs dem i boksene for strækningerne. Uge-overblikket viser kun timer med dagslys.<br>
      Bølger og vandstand indgår som information og afgør strækningernes indbyrdes rangering, men ikke grøn/gul/rød. Vind = 10 m vind.</p>
      <p class="rule"><b>Vandstand i kort form:</b> +43 ↓ 16.00 betyder 43 cm over middelvande og faldende til kl. 16. ↑ betyder stigende. Vises ingen pil, ses ingen vending i prognosen.<br>
      ⚠️ er lavt vand (${String(C.level.lowCm).replace('-', '−')} cm eller lavere): Hold længere fra kysten.</p>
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
    const ms = D.age(S.edr);
    setStatus('edr', e.source === 'stale' ? 'warn' : 'ok', `${how}${ms > 60000 ? ', ' + ago(ms) + ' gamle' : ''}`);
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
    $('updated').textContent = 'Opdateret ' + loadedText();
  }
  function indexNow() {
    const now = Date.now() / 1000; let idx = 0;
    S.hours.forEach((t, i) => { if (t <= now) idx = i; });
    return idx;
  }

  /* Hvornår vejrprognosen sidst blev hentet: "15.37", med dato foran når det ikke var i dag */
  const loadedText = () => `${sameDay(S.loadedAt, Date.now()) ? '' : fDay.format(S.loadedAt) + ' '}${fHM.format(S.loadedAt)}`;

  async function load() {
    S.triedAt = Date.now();
    $('error').hidden = true;
    if (!S.om) $('updated').textContent = 'Henter data …';
    ['om', 'marine', 'wind', 'sea'].forEach((k) => setStatus(k, 'busy', 'henter …'));
    const [om, mar, wind, sea] = await Promise.allSettled([D.openMeteo(), D.marine(), D.windObs(), D.seaObs()]);
    const fail = (k, r) => setStatus(k, 'err', 'fejl: ' + (r.reason && r.reason.message || r.reason));
    if (om.status === 'fulfilled') {
      const chosen = S.hours[S.sel];
      S.om = om.value; S.hours = S.om[0].hourly.time; S.loadedAt = Date.now(); buildMeta();
      if (mobile() && S.selTouched) { const i = S.hours.indexOf(chosen); if (i < 0) S.selTouched = false; else S.sel = i; } // ny dag flytter timerne
      setStatus('om', 'ok', 'ok');
    }
    else {
      fail('om', om);
      if (!S.om) $('updated').textContent = 'Ingen vejrdata';
      $('error').innerHTML = `Kunne ikke hente vejrprognosen fra Open-Meteo.${S.om ? ` Viser prognosen fra ${loadedText()}.` : ''} <button id="retry" type="button">Prøv igen</button>`;
      $('error').hidden = false; $('retry').onclick = load;
    }
    if (mar.status === 'fulfilled') { S.marine = mar.value; S.maps.marine = null; setStatus('marine', 'ok', 'ok (grov, åbent hav)'); } else fail('marine', mar);
    if (wind.status === 'fulfilled') { S.windObs = wind.value; setStatus('wind', 'ok', 'ok'); } else { S.windObs = null; fail('wind', wind); }
    if (sea.status === 'fulfilled') { S.sea = sea.value; setStatus('sea', 'ok', 'ok'); } else { S.sea = null; fail('sea', sea); }
    if (!S.om) return;
    S.nowIdx = indexNow(); if (!S.selTouched) S.sel = S.nowIdx;
    renderAll();
    if (!S.edr || S.edrInfo.source === 'stale' || D.age(S.edr) > C.edrAge.refreshHours * 3600e3) loadEdr(); else edrStatus();
  }
  async function loadEdr() {
    setStatus('edr', 'busy', 'henter …');
    const info = await D.edr((m) => { setStatus('edr', 'busy', m); });
    S.edrInfo = info; S.edr = info.data; S.maps.wam = {}; S.maps.dkss = null;
    edrStatus(); renderAll();
  }

  /* ---------- start ---------- */
  const EVERY = 10 * 60 * 1000; // så ofte hentes data
  function start() {
    renderRules(); renderStatus(); startMobile({ select, goNow, renderControls });
    $('slider').addEventListener('input', (e) => select(+e.target.value));
    $('prev').onclick = () => select(S.sel - 1);
    $('next').onclick = () => select(S.sel + 1);
    $('now').onclick = goNow;
    $('heat').addEventListener('click', (e) => { const b = e.target.closest('.cell'); if (b) select(+b.dataset.i); });
    load();
    setInterval(load, EVERY);
    /* Telefoner stopper uret, mens siden er skjult. Hent straks, når den vises igen, hvis det er for længe siden. */
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - S.triedAt > EVERY) load(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.__rovejr = { S, stretchAt, select, renderAll }; // til fejlfinding og test
})();
