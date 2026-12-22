#!/usr/bin/env node
/* Henter vinden fra Open-Meteo og gemmer korte tekster til Apple Watch-genvejen som data/ur.json.
   Køres af GitHub Actions lige efter fetch-dmi-edr.js. */
const fs = require('fs');
const path = require('path');
const cfg = require('../js/config.js');
globalThis.self = globalThis; // data.js er skrevet til browseren
globalThis.ROVEJR_CONFIG = cfg;
require('../js/data.js'); // samme hentning som hjemmesiden
const { build } = require('./ur-tekst.js');

(async () => {
  const data = path.join(__dirname, '..', 'data');
  let edr = null;
  try { edr = JSON.parse(fs.readFileSync(path.join(data, 'dmi-edr.json'), 'utf8')); } catch (e) { console.log('Ingen bølgedata:', e.message); }
  const out = build(await globalThis.RovejrData.openMeteo(), edr, cfg, Date.now());
  if (Object.keys(out).length < 2) throw new Error('Ingen timer i prognosen');
  fs.writeFileSync(path.join(data, 'ur.json'), JSON.stringify(out, null, 1));
  console.log('Skrev data/ur.json med', Object.keys(out).length - 1, 'timer');
})().catch((e) => { console.error(e); process.exit(1); });
