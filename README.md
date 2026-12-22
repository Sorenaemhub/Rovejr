# Egå Rovejr

Webside der viser aktuelt rovejr og en uges prognose fra Egå Marina – mod Aarhus og mod Studstrup – på kort, i et uge-overblik og med vandstand, bølger og vejrtype. Ren statisk side (HTML + JavaScript), ingen server eller API-nøgler.

## Kør den
Åbn mappen med en vilkårlig statisk webserver, fx

    python3 -m http.server 8000      # og åbn http://localhost:8000

Siden kan lægges på GitHub Pages, Netlify, Cloudflare Pages eller en almindelig webhost – bare upload alle filer.

## Filerne
Almindelige `<script>`-filer uden byggetrin. De indlæses i denne rækkefølge, og en fil bruger kun dem, der står før den.

| Fil | Ansvar |
|---|---|
| `js/config.js` | Grænser, strækninger og adresser |
| `js/rules.js` | Ren logik uden DOM. Bruges også af `scripts/` og testene |
| `js/dmi-edr.js` | Bølger og vandstand fra DMI. Bruges også af `scripts/` |
| `js/data.js` | Hentning af alle data |
| `js/view.js` | Tilstanden `S`, opslag i data og fælles tekster |
| `js/map.js` | Kortet og boksen på det |
| `js/desktop.js` | Strækningsbokse og uge-overblik på computer |
| `js/mobile.js` | Fanerne på mobil |
| `js/app.js` | Tidsvælger, målinger, regler, datakilder, hentning og start |

`js/mobile.js` skal bruge tre funktioner fra `js/app.js` og får dem med ved start: `startMobile({ select, goNow, renderControls })`.

## Rovejrsreglerne (i `js/config.js`)
- Vind **fra havet** (NØ, Ø, SØ, S, SV): rovejr op til **5 m/s**.
- Vind **fra land** (V, NV, N): rovejr op til **7 m/s**.
- Op til 1 m/s over grænsen vises som gult "grænsetilfælde". Ret `edgeMargin` til 0, hvis grænsen skal være skarp.
- Vindstød, tåge, rimfrost og koldt vand (< 10 °C) ændrer ikke grøn/gul/rød. De kan læses i boksene for strækningerne.
- Uge-overblikket, ugen og timestriben viser kun timer med dagslys, også dem med solopgang og solnedgang (`isLight()` i `js/rules.js`). "Rovejr-timer" tæller kun de viste timer. En mørk time kan stadig vælges på Kort og med tidslinjen på computer.
- Hver strækning vurderes i 3 punkter; den værste del afgør farven. Mangler vinden i ét af punkterne, vurderes strækningen ikke (`assessStretch()` i `js/rules.js`, fælles for siden og Apple Watch).
- "Bedst i dag": først laveste vindrisiko, derefter laveste bølger, derefter mest luft til vindgrænsen.
- Vandtemperatur og vandstand (prognose og målt nu) står i boksene for strækningerne.
- Vandstanden skrives kort: `+43 ↓ 16.00` er 43 cm over middelvande og faldende til kl. 16. ⚠️ er lavt vand, ≤ −10 cm (hold længere fra kysten). Står der kun `+5 cm`, viser prognosen ingen vending. Tidevandet i Aarhus Bugt er lille, så vandstanden styres mest af vind og lufttryk.

## Nedbør
Hvert tidsfelt er delt i to: vind øverst (grøn, gul, rød) og sandsynlighed for nedbør nederst (blå). **Nedbør ændrer aldrig vindens farve**, "Bedst" eller Rovejr-timer. Grænserne står i `rain` i `js/config.js`:

| Status | Betingelse |
|---|---|
| Sandsynlig (mørkeblå) | over 60 % |
| Risiko (mellemblå) | over 30 %, eller mindst 0,2 mm |
| Tørt (lyseblå) | højst 30 % og under 0,2 mm, og begge tal er kendt |
| `–` (grå) | kan ikke afgøres. Manglende data vises aldrig som tørt |

- Open-Meteo skriver nedbøren ved **slutningen** af timen. Feltet kl. 10 (kl. 10-11) bruger derfor plads `i + 1`. Se `rainAt()` i `js/rules.js`. Vejrtypen gælder samme time: regn, sne og torden læses på plads `i + 1`, skyer, sigt og temperatur på plads `i` (`weatherAt()`).
- Det værste af strækningens tre punkter gælder.
- Sandsynlighed og mængde kommer fra hver sin model og kan være uenige, fx 13 % og 0,3 mm.

## Datakilder
| Hvad | Kilde |
|---|---|
| Vind, vindstød, vejrtype, temperatur, sigt (7 dage) | Open-Meteo, model `dmi_seamless` (DMI HARMONIE 2 km de første ca. 2,5 døgn, derefter ECMWF) |
| Nedbør, mængde (mm) | Open-Meteo, model `dmi_seamless` |
| Nedbør, sandsynlighed (%) | Open-Meteo, grovere ensemblemodel (ens i alle seks punkter, da det blev undersøgt) |
| Bølger | DMI WAM `wam_dw` (EDR-API) – rækker ca. 5-6 døgn. Derefter grov bølgehøjde fra Open-Meteo Marine (åbent hav, overvurderer typisk ved kysten) |
| Vandstand og vandtemperatur (prognose) | DMI DKSS `dkss_idw` (EDR-API) |
| Målt vandstand | DMI oceanObs, station 22331 Århus Havn |
| Målt vind | DMI metObs, station 06073 Sletterhage Fyr (ca. 35 km fra Egå – kun pejlemærke) |

DMI's åbne API'er kræver ikke nøgle. Forecast-EDR er dog hårdt rate-limited og svarer ofte 429. Siden prøver derfor igen, og den kan i stedet læse et færdigt snapshot, `data/dmi-edr.json`.

### Hvor gamle er data?
"Opdateret" øverst viser, hvornår vejrprognosen sidst blev hentet. Fejler en ny hentning, vises den gamle prognose med en besked. Data hentes hvert 10. minut og straks, når siden vises igen efter mere end 10 minutter. Bølger og vandstand hentes igen, når de er over 3 timer gamle, og regnes som forældede fra 7 timer. Begge grænser står i `edrAge` i `js/config.js`.

### Hold DMI-prognoserne friske (anbefalet)
`.github/workflows/update-dmi.yml` kører hver time og kalder `scripts/fetch-dmi-edr.js`, når `data/dmi-edr.json` er over 2,5 time gammel (siden bruger den kun, når den er under 7 timer gammel). GitHub springer de fleste planlagte kørsler over, så hver kørsel starter selv den næste efter en time. Det kræver et miljø i repoet: **Settings → Environments → New environment**, navn `vent-en-time`, **Wait timer** 60 minutter. Uden ventetiden stopper kæden af sig selv, og kun tidsplanen er tilbage. Er kæden stoppet, så start den igen med **Run workflow** under Actions. Læg projektet i et GitHub-repo og slå Pages til, så får besøgende bølger og vandstand med det samme. Uden snapshot henter hver besøgende selv, og det kan tage 30-60 sekunder (resultatet caches 3 timer i browseren).

### Sikkerhed i den automatiske opdatering
- Workflowet kan skrive i projektet. Derfor er dets actions låst til et commit-id (versionen står som kommentar), så ingen kan skifte koden ud bag et versionsnavn. Dependabot foreslår hver måned nye udgaver som pull requests.
- Hvert job har kun de rettigheder, det bruger, og en tidsgrænse. Kun én opdatering henter data ad gangen.
- `main` udgives direkte og bør beskyttes under **Settings → Rules → Rulesets** med **Restrict deletions** og **Block force pushes**. Slå ikke "Require a pull request" til, for workflowet pusher selv til `main`.

## Strækninger og kort
Rutelinjerne i `js/config.js` (`stretches.*.path`) er tegnet ca. 250 m fra OpenStreetMap-kystlinjen og er skematiske. `samples` er de tre punkter pr. strækning, hvor vejret hentes. `wam` skal være en koordinat på vand i DMI's bølgemodel (ca. 1,1 × 1,8 km felter).

Kortet viser også bølgehøjde pr. strækning (signifikant bølgehøjde, fra bølgedal til bølgetop; `waveMark` er mærkets placering på kortet) og én boks øverst til højre med vejrtype, nedbør og vandstand. Er vejret ens på de to strækninger, står det én gang, ellers vises begge. Nedbøren er den værste af de to. Vandstanden står i samme korte form som på Apple Watch (`waterShort()` i `js/rules.js`). Mangler prognosen for den aktuelle time, vises målingen fra Aarhus Havn. Tiderne for høj- og lavvande er toppe og bunde i DMI's vandstandsprognose (udsving under 3 cm ignoreres), ikke tidevandstabeller.

## Mobilvisning
Under 700 punkters bredde vises siden som fire faner i bunden: **Nu** (`#nu`), **Kort** (`#kort`), **Uge** (`#uge`) og **Mere** (`#mere`). Den valgte tid er fælles for alle faner. Fra 700 punkter vises hele siden på én gang, og adressens `#…` ignoreres. Brudpunktet står to steder og skal være ens: `@media (max-width:699px)` i `style.css` og `MQ` i `js/view.js`.

På **Nu** vælges tiden i timestriben: Den ruller til siden gennem hele ugen, et tryk vælger en time, og knappen "Nu" går tilbage til den aktuelle time. Mærket øverst viser den valgte tid og er gult, når det ikke er nu. På **Kort** vælges tiden med ◀ ▶ øverst.

På **Uge** er hver kolonne **én time** med Aarhus over Studstrup, og alle ugens dage står under hinanden. Hvert felt viser vind i m/s, sandsynlighed for nedbør i % og mængde i mm på en time. Dagene ruller sammen til siden, mens dato og strækningsnavne bliver stående. Når Uge åbnes, og den valgte tid er ændret, står den valgte time forrest. Ellers bliver ugen stående, hvor den var. Et tryk på en time vælger den og åbner Nu.

## Apple Watch
`scripts/fetch-ur.js` laver `data/ur.json` med én kort tekst pr. time efter samme regler som hjemmesiden. En genvej i appen Genveje slår den aktuelle time op (nøgle `yyyy-MM-dd-HH`, dansk tid) og viser teksten. Filen rækker kun 8 timer frem. Er den ældre, findes timen ikke, og genvejen viser "Forældet" i stedet for en gammel vurdering. Linjen "Vand +43 ↓ 16.00" betyder 43 cm over middelvande og faldende til kl. 16 (⚠️ = lavt vand). Bølger og vandstand fra en DMI-prognose over 7 timer gammel bruges ikke. Linjen "💧87 % · Hentet 11.17" viser den værste nedbør i alle seks punkter i den aktuelle time. Der står mm i stedet for %, når kun mængden giver risiko, og `💧–`, når data mangler. Mangler vinden i ét af en stræknings tre punkter, står der "Mangler data".

## Tests
    node tests/rules.test.js
    node tests/edr.test.js
    node tests/ur.test.js
    node tests/data.test.js

## Licens og kreditering
DMI's data: CC BY 4.0 (kreditér DMI). Open-Meteo er gratis til ikke-kommerciel brug. Kort: © OpenStreetMap-bidragsydere – ved stor trafik bør du bruge en egen kortudbyder i stedet for `tile.openstreetmap.org`.
Prognoser er modelberegninger og afløser ikke styrmandens vurdering på vandet.
