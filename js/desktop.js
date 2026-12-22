/* Egå Rovejr – strækningsbokse og uge-overblik på computer. */
(function () {
  const C = window.ROVEJR_CONFIG, R = window.Rovejr;
  const { $, KEYS, COLORS, S, n1, n2, n0, fDay, fHM, arrowSvg, stretchAt, weatherText, rainText, rainPart, windPart, waterRows, overview, ICON, clock,
    allDays, weekHours, pad2, hourAt } = window.RovejrView;

  /* ---------- opsummering ---------- */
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
      if (!a) return `<article class="card"><h3>${cfg.name}</h3><p>Mangler vinddata</p></article>`;
      const icon = ICON[a.status];
      const w = s.wave;
      const waveTxt = w ? `${n2(w.value)} m${w.dir != null ? ' fra ' + R.compass(w.dir) : ''} <small>(${w.src}${w.approx ? ' – grov' : ''})</small>` : 'ikke tilgængelig';
      const names = ['Start', 'Midt', 'Slut'];
      return `<article class="card ${a.status}${k === best ? ' best' : ''}">
        <h3><span>${cfg.name}${k === best ? ' ★' : ''}</span><span class="badge ${a.status}">${icon} ${R.STATUS_TEXT[a.status]}</span></h3>
        <div class="when"></div>
        <div class="big">${arrowSvg(s.deg, COLORS[a.status])}${n1(a.speed)} <small>m/s fra ${a.dir} (${a.dirFull})</small></div>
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

  /* ---------- uge-overblik ---------- */
  function renderHeat() {
    const days = allDays(), week = weekHours(days);
    $('heat').style.setProperty('--n', week.length); // ens antal kolonner i alle rækker
    let html = `<div class="hrow head"><span></span>${week.map((h) => `<span>${pad2(h)}</span>`).join('')}</div>`;
    days.forEach((d) => {
      const rows = KEYS.map((k) => {
        let go = 0;
        const cells = week.map((h) => {
          if (!d.hours.includes(h)) return '<span></span>';
          const i = hourAt(d.key, h);
          const s = stretchAt(k, i), a = s.assess;
          if (a && a.status === 'go') go++;
          const st = a ? a.status : 'none';
          const t = S.hours[i] * 1000;
          const title = `${C.stretches[k].short} ${fDay.format(t)} kl. ${fHM.format(t)}: ` + (a ? `${R.STATUS_TEXT[st]}, ${n1(a.speed)} m/s fra ${a.dir}` + (s.wave ? `, bølger ${n2(s.wave.value)} m` : '') : 'Vind mangler') + `, nedbør: ${rainText(s.rain)}`;
          return `<button type="button" class="cell${S.hours[i] * 1000 + 3600e3 <= Date.now() ? ' past' : ''}" data-i="${i}" title="${title}" aria-label="${title}">${windPart(st, n0(a && a.speed))}${rainPart(s.rain, '')}</button>`;
        }).join('');
        return { k, go, cells };
      });
      const head = `<div class="dayhead"><b>${d.day}</b><small>Rovejr-timer: ${C.stretches.aarhus.short} ${rows[0].go} · ${C.stretches.studstrup.short} ${rows[1].go}</small></div>`;
      html += `<div class="day">${head}` + rows.map((r) => `<div class="hrow"><span class="rl">${C.stretches[r.k].short}</span>${r.cells}</div>`).join('') + `</div>`;
    });
    $('heat').innerHTML = html;
    markHeatSel();
  }
  function markHeatSel() {
    document.querySelectorAll('#heat .cell').forEach((c) => c.classList.toggle('sel', +c.dataset.i === S.sel));
  }

  window.RovejrDesktop = { renderSummary, renderHeat, markHeatSel };
})();
