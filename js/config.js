/* Egå Rovejr – konfiguration. Ret tallene her, hvis klubbens regler ændres. */
(function (root) {
  const config = {
    marina: { name: 'Egå Marina', lat: 56.2098, lon: 10.2883 },

    /* Rovejrsregler (m/s, 10 m vind).
       Vind FRA havet mod kysten: max onshoreMax. Vind FRA land mod havet: max offshoreMax.
       offshore = vindretninger der blæser fra land ud mod havet. */
    rules: {
      onshoreMax: 5,
      offshoreMax: 7,
      offshore: ['V', 'NV', 'N'],      // alle andre retninger regnes som "fra havet"
      edgeMargin: 1.0,                 // m/s over grænsen = "grænsetilfælde" (gul)
      gustExtra: 3.0,                  // vis advarsel, hvis vindstød > grænse + dette
      lowVisibilityM: 1000,            // under dette = tåge
      coldWaterC: 10                   // under dette vises koldtvandsadvarsel
    },

    /* Nedbør i den kommende time: over wetPct % = sandsynlig, over riskPct % eller mindst riskMm mm = risiko.
       Ændrer ikke vindens farve. */
    rain: { riskPct: 30, wetPct: 60, riskMm: 0.2 },

    /* Vandstand i cm over middelvande. Danske farvande har små tidevand, så høj/lav
       vandstand styres mest af vind og lufttryk. */
    level: { lowCm: -10, highCm: 10 },

    /* Alder på bølger og vandstand fra DMI: hentes igen efter refreshHours. Fra maxHours er de forældede. */
    edrAge: { refreshHours: 3, maxHours: 7 },

    /* De to strækninger. path = tegnet rute ca. 250 m fra kysten (fra OSM-kystlinjen).
       samples = punkter hvor vejret hentes. wam = koordinat i DMI's bølgemodel (skal være vand).
       waveMark = hvor bølgemærket tegnes på kortet (kun visning, lidt ude på vandet). */
    stretches: {
      aarhus: {
        name: 'Mod Aarhus', short: 'Aarhus', labelRight: true, color: '#1f6feb',
        path: [[56.209, 10.296], [56.20417, 10.29078], [56.19722, 10.28476], [56.19236, 10.26444],
               [56.185, 10.24819], [56.17579, 10.2359], [56.16821, 10.22891]],
        samples: [[56.2015, 10.2885], [56.1887, 10.2563], [56.1682, 10.2289]],
        wam: [10.25, 56.19],
        waveMark: [56.181, 10.292]
      },
      studstrup: {
        name: 'Mod Studstrup', short: 'Studstrup', color: '#c2410c',
        path: [[56.209, 10.296], [56.21383, 10.2986], [56.21582, 10.30242], [56.22304, 10.31001],
               [56.2256, 10.31769], [56.22766, 10.33146], [56.23306, 10.34303], [56.24102, 10.34781],
               [56.247, 10.356]],
        samples: [[56.2159, 10.3025], [56.2278, 10.3318], [56.247, 10.356]],
        wam: [10.3333, 56.23],
        waveMark: [56.213, 10.338]
      }
    },

    dkss: { coords: [10.36, 56.21] },             // vandstand/vandtemperatur (DMI DKSS)
    obs: {
      wind: { id: '06073', name: 'Sletterhage Fyr' },     // DMI vejrstation (kyst)
      sea: { id: '22331', name: 'Århus Havn' }            // DMI vandstandsmåler
    },
    urls: {
      openMeteo: 'https://api.open-meteo.com/v1/forecast',
      marine: 'https://marine-api.open-meteo.com/v1/marine',
      dmi: 'https://opendataapi.dmi.dk'
    },
    timezone: 'Europe/Copenhagen'
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = config;
  else root.ROVEJR_CONFIG = config;
})(typeof self !== 'undefined' ? self : this);
