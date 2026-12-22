/* DMI Forecast EDR (bølger WAM + vandstand DKSS). API'et er rate-limited og svarer ofte 429,
   så vi prøver igen med pause. Bruges både i browseren og i scripts/fetch-dmi-edr.js. */
(function (root) {
  const BASE = 'https://opendataapi.dmi.dk/v1/forecastedr/collections';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function positionUrl(collection, lon, lat, params) {
    return `${BASE}/${collection}/position?coords=POINT(${lon} ${lat})&crs=crs84` +
      `&parameter-name=${params.join(',')}&f=GeoJSON`;
  }

  /* status er enten HTTP-koden eller en tekst, når svaret aldrig kom hele vejen */
  async function getJson(url, o) {
    const { fetchFn = fetch, retries = 5, waitMs = 12000, timeoutMs = 20000, sleepFn = sleep, onWait } = o || {};
    let status;
    for (let i = 0; i <= retries; i++) {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        const r = await fetchFn(url, { signal: ctl.signal });
        if (r.ok) return await r.json(); // await, så tidsgrænsen også gælder indholdet
        status = r.status;
      } catch (e) { status = ctl.signal.aborted ? 'ikke i tide' : 'med netværksfejl'; }
      finally { clearTimeout(timer); }
      const again = typeof status === 'string' || status === 429 || status >= 500;
      if (!again || i === retries) break;
      if (onWait) onWait(i + 1, status);
      await sleepFn(waitMs);
    }
    throw new Error('DMI EDR svarede ' + status);
  }

  /* GeoJSON (en feature pr. tidsskridt) -> { t:[epoch-sekunder], <param>:[tal|null] } */
  function parsePosition(geojson, params) {
    const out = { t: [] };
    params.forEach((p) => (out[p] = []));
    (geojson.features || []).forEach((f) => {
      out.t.push(Math.round(Date.parse(f.properties.step) / 1000));
      params.forEach((p) => {
        const v = f.properties[p];
        out[p].push(typeof v === 'number' ? v : null);
      });
    });
    return out;
  }

  const round = (v, d) => (v == null ? null : Math.round(v * Math.pow(10, d)) / Math.pow(10, d));
  const hasData = (a) => a.some((v) => v != null);

  /* Henter alt vi bruger fra DMI EDR, én forespørgsel ad gangen. */
  async function fetchEdr(cfg, o) {
    const opts = Object.assign({}, o);
    const gap = opts.gapMs == null ? 3000 : opts.gapMs;
    const sleepFn = opts.sleepFn || sleep;
    const wamParams = ['significant-wave-height', 'mean-wave-dir'];
    const result = { generated: new Date().toISOString(), wam: {}, dkss: null };
    for (const key of Object.keys(cfg.stretches)) {
      const [lon, lat] = cfg.stretches[key].wam;
      const g = await getJson(positionUrl('wam_dw', lon, lat, wamParams), opts);
      const p = parsePosition(g, wamParams);
      if (!hasData(p['significant-wave-height'])) throw new Error('WAM-punkt for ' + key + ' er på land (ingen data)');
      result.wam[key] = { t: p.t, hs: p['significant-wave-height'].map((v) => round(v, 2)), dir: p['mean-wave-dir'].map((v) => round(v, 0)) };
      await sleepFn(gap);
    }
    const dk = ['sea-mean-deviation', 'water-temperature'];
    const [lon, lat] = cfg.dkss.coords;
    const g = await getJson(positionUrl('dkss_idw', lon, lat, dk), opts);
    const p = parsePosition(g, dk);
    if (!hasData(p['sea-mean-deviation'])) throw new Error('DKSS-punkt er på land (ingen data)');
    result.dkss = { t: p.t, levelCm: p['sea-mean-deviation'].map((v) => (v == null ? null : Math.round(v * 100))), tempC: p['water-temperature'].map((v) => round(v, 1)) };
    return result;
  }

  const api = { positionUrl, getJson, parsePosition, fetchEdr };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DmiEdr = api;
})(typeof self !== 'undefined' ? self : this);
