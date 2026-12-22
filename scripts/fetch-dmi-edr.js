#!/usr/bin/env node
/* Henter DMI's bølge- og vandstandsprognoser og gemmer dem som data/dmi-edr.json.
   Køres af GitHub Actions ca. hver 3. time, så besøgende ikke alle rammer DMI's rate limit. */
const fs = require('fs');
const path = require('path');
const cfg = require('../js/config.js');
const Edr = require('../js/dmi-edr.js');

(async () => {
  const out = await Edr.fetchEdr(cfg, { waitMs: 15000, retries: 8, gapMs: 12000, onWait: (n, s) => console.log(`DMI svarede ${s}, prøver igen (${n})`) });
  const file = path.join(__dirname, '..', 'data', 'dmi-edr.json');
  fs.writeFileSync(file, JSON.stringify(out));
  console.log('Skrev', file, 'wam-tidsskridt:', out.wam.aarhus.t.length, 'dkss:', out.dkss.t.length);
})().catch((e) => { console.error(e); process.exit(1); });
