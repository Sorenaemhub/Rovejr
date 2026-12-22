/* Egå Rovejr – datahentning (Open-Meteo + DMI). Alle kald sker direkte fra browseren. */
(function (root) {
  const C = root.ROVEJR_CONFIG;
  const HOUR = 3600 * 1000;

  async function fetchJson(url, timeoutMs) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs || 15000);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(timer); }
  }

  const allSamples = () => C.stretches.aarhus.samples.concat(C.stretches.studstrup.samples);

  /* Vind, vejrtype m.m. i 6 punkter langs strækningerne (DMI HARMONIE + ECMWF via Open-Meteo) */
  async function openMeteo() {
    const pts = allSamples();
    const hourly = ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'weather_code', 'cloud_cover', 'visibility',
      'temperature_2m', 'relative_humidity_2m', 'precipitation', 'precipitation_probability', 'is_day'].join(',');
    const url = `${C.urls.openMeteo}?latitude=${pts.map((p) => p[0]).join(',')}&longitude=${pts.map((p) => p[1]).join(',')}` +
      `&hourly=${hourly}&models=dmi_seamless&wind_speed_unit=ms&timeformat=unixtime&timezone=${encodeURIComponent(C.timezone)}&forecast_days=7`;
    const j = await fetchJson(url);
    const arr = Array.isArray(j) ? j : [j];
    if (arr.length !== pts.length || !arr[0].hourly) throw new Error('Uventet svar fra Open-Meteo');
    return arr;
  }

  /* Grov bølgeprognose (åbent hav) – bruges kun hvor DMI's bølgemodel ikke rækker */
  async function marine() {
    const url = `${C.urls.marine}?latitude=56.22&longitude=10.36&hourly=wave_height,wave_direction,wave_period,sea_surface_temperature` +
      `&cell_selection=sea&timeformat=unixtime&timezone=${encodeURIComponent(C.timezone)}&forecast_days=7`;
    const j = await fetchJson(url);
    const h = j.hourly;
    return { t: h.time, hs: h.wave_height, dir: h.wave_direction, sst: h.sea_surface_temperature, lat: j.latitude, lon: j.longitude };
  }

  function latestByParam(features) {
    const out = {};
    (features || []).forEach((f) => {
      const p = f.properties, t = Date.parse(p.observed) / 1000;
      if (!out[p.parameterId] || t > out[p.parameterId].t) out[p.parameterId] = { v: p.value, t };
    });
    return out;
  }

  /* DMI-måling: vind m.m. ved kyststation */
  async function windObs() {
    const url = `${C.urls.dmi}/v2/metObs/collections/observation/items?stationId=${C.obs.wind.id}&period=latest-hour&limit=300`;
    const j = await fetchJson(url);
    const l = latestByParam(j.features);
    if (!l.wind_speed) throw new Error('Ingen vindmåling lige nu');
    return { station: C.obs.wind.name, t: l.wind_speed.t, speed: l.wind_speed.v, dir: l.wind_dir ? l.wind_dir.v : null,
      gust: l.wind_max ? l.wind_max.v : null, temp: l.temp_dry ? l.temp_dry.v : null, humidity: l.humidity ? l.humidity.v : null };
  }

  /* DMI-måling: vandstand (cm) de seneste 24 timer + evt. vandtemperatur */
  async function seaObs() {
    const url = `${C.urls.dmi}/v2/oceanObs/collections/observation/items?stationId=${C.obs.sea.id}&period=latest-day&limit=500`;
    const j = await fetchJson(url);
    const series = (j.features || []).filter((f) => f.properties.parameterId === 'sealev_dvr')
      .map((f) => ({ t: Date.parse(f.properties.observed) / 1000, cm: f.properties.value })).sort((a, b) => a.t - b.t);
    const l = latestByParam(j.features);
    if (!series.length) throw new Error('Ingen vandstandsmåling');
    return { station: C.obs.sea.name, series, latest: series[series.length - 1], tempC: l.tw ? l.tw.v : null };
  }

  /* DMI EDR: først cache i browseren, så færdigt snapshot (data/dmi-edr.json), og til sidst live-kald. */
  const CACHE_KEY = 'egaa-rovejr-edr-v1';
  const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch (e) { return null; } };
  const writeCache = (d) => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)); } catch (e) { /* ingen lagring */ } };
  /* Alder i ms ud fra tidspunktet i data. Beregnes, når den skal bruges, så den følger med, mens siden står åben. */
  const age = (d) => (d && d.generated ? Date.now() - Date.parse(d.generated) : Infinity);

  async function edr(onStatus) {
    const say = onStatus || (() => {});
    const cached = readCache();
    if (age(cached) < C.edrAge.refreshHours * HOUR) return { data: cached, source: 'cache' };
    let snapshot = null;
    try { snapshot = await fetchJson('data/dmi-edr.json?v=' + Math.floor(Date.now() / 600000), 8000); } catch (e) { /* ingen snapshot */ }
    if (snapshot && age(snapshot) < C.edrAge.maxHours * HOUR) { writeCache(snapshot); return { data: snapshot, source: 'snapshot' }; }
    try {
      say('Henter bølger og vandstand fra DMI …');
      const live = await root.DmiEdr.fetchEdr(C, { waitMs: 10000, retries: 4, gapMs: 2500,
        onWait: (n, s) => say(`DMI er optaget (${s}), prøver igen (${n}) …`) });
      writeCache(live);
      return { data: live, source: 'live' };
    } catch (e) {
      const fallback = [cached, snapshot].filter(Boolean).sort((a, b) => age(a) - age(b))[0];
      if (fallback) return { data: fallback, source: 'stale', error: e.message };
      return { data: null, source: 'none', error: e.message };
    }
  }

  root.RovejrData = { fetchJson, openMeteo, marine, windObs, seaObs, edr, age };
})(typeof self !== 'undefined' ? self : this);
