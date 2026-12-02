# Tegngrenser for søknadsbrev – måling og leveranse

Versjon 1.0 · 23. november 2026 · Baseline 8cb5f68

## Resultat fra tidligere materiale

Målt med SELECT i prosjektet `4cf3d398-92d8-4618-910c-9be52ac97cf5`. Ingen persontekster, brukere eller filer er eksportert. [SQL og aggregerte lengder](inputgrenser-10000-evidens-2026-11-23.json) gjør målingen etterprøvbar.

| Grunnlag | Antall | Lengder i tegn | Over gammel grense | Over 10 000 |
|---|---:|---|---:|---:|
| Lagrede annonsetekster | 4 | 3 693 / 3 839 / 4 261 / 6 804 | 1 over 6 000 | 0 |
| Faktisk profilgrunnlag til dagens brevgenerator | 8 | 1 654–3 195 | 0 over 8 000 | 0 |
| Strukturerte resultater fra CV-import | 2 | 9 229 / 9 992 | 2 over 8 000, kun som sammenligning | 0 |

Profilgrunnlaget og CV-importresultatene er målt med JSON-format tilsvarende `JSON.stringify(value, null, 2)`: mellomrom, feltnavn og struktur teller også. PostgreSQL pretty-innrykk er normalisert fra fire til to mellomrom. Tegn betyr Unicode-kodepunkter. Ingen ny modellgenerering var nødvendig for lengdetesten.

De to CV-importresultatene er **ikke original PDF-tekst** og er **ikke dagens brevprofil**. Importene har ingen koblet `source_document_id` med lesbar originaltekst. En lokal arkivkopi med navn som samsvarer med én import ble funnet, men filinnholdet kunne ikke leses: operativsystemet returnerte `TimeoutError: [Errno 60] Operation timed out`. Filen ble ikke endret, og testen av originalfilen er ikke bestått eller gjentatt. Det foreligger derfor ikke en verifisert lengdemåling av de to original-PDF-ene.

10 000 dekker hele det målte datasettet. Den lengste strukturerte CV-importen har bare åtte tegn margin. Det lille utvalget gir ingen garanti for nye CV-er/annonser; brukerrettet varsling er nødvendig.

## Implementert atferd

- Annonsetekst og serialisert profilgrunnlag har hver sin grense på 10 000 tegn i brevgeneratoren. Modell- og tokengrenser er uendret av dette tiltaket.
- Felles ren policy teller Unicode-kodepunkter på klient og server. Emoji splittes ikke ved avkorting.
- Ingen overskridelse går stille til modellen: serveren svarer 422 `input_too_long` med lengder før modellkall med mindre den konkrete forespørselen har `allow_truncated_input=true`.
- Frontend viser eget valg før modellkall: tilbake og forkort, eller fortsett uttrykkelig med avkortet grunnlag. Det opplyses hvor mange tegn som utelates. Valget gjelder bare den aktuelle forespørselen og arves ikke av neste generering.
- Lagret annonse/profil endres ikke ved avkorting. Telling/advarsel vises ved innliming/PDF-uttrekk både i ny søknad og i annonsemodalen på eksisterende søknad.
- CV-filvalg undersøker lesbar PDF-/DOCX-tekst lokalt før opplasting. Over 10 000 vises et valg om å gå tilbake eller importere hele filen. Ukjent/skannet/beskyttet tekst kalles ikke «under grensen». Opplasting starter først etter eventuell bekreftelse.
- 10 000 er **ingen ny hardgrense for CV-import**. Full fil følger eksisterende import, og brevets faktiske profilgrunnlag kontrolleres separat. Arkivkilder som allerede er lagret beholder dagens importløp.
- Dialogen har fokus på det trygge tilbakevalget, kan betjenes med tastatur, og avbryt/navigasjon løser ventende bekreftelse uten å starte modellkall. Telleren er knyttet til tekstfeltet; skjermleservarsel er avgrenset til overskridelsen.

## Kontroller

- 12 målrettede Vitest-kontroller: under/lik/over 10 000, separate profilgrenser, gyldig bekreftelse, ny forespørsel uten arvet bekreftelse, norske tegn/emoji, uendrede originaldata og serverkontroll før modellkall.
- TypeScript `tsc --noEmit`: null feil.
- Produksjonsbygg med Vite/Nitro: bestått. Eksisterende deprecation-advarsler ble ikke utvidet som del av oppgaven.
- Nettleserkontroll i lokal komponentforhåndsvisning: varsel ved 10 001; riktig fokus på «Tilbake og forkort»; avbryt returnerer uten modellkall; aktiv fortsettelse returnerer bekreftelse; 10 000 tegn med norsk/emoji gir ingen overskridelse.
- Faktisk syntetisk DOCX lastet i samme lokale nettleserkontroll: 11 000 tegn talt som 11 000. Ingen persondata ble brukt. Dette er kontroll av lokale komponenter, ikke innlogget ende-til-ende i produksjon.
- Lovable ga en avgrenset UX-gjennomgang uten kode-/databaseendring eller ny søknadspakkeplan. Råd om tellerplassering, Unicode, aktive valg, fokus og full CV-import er innarbeidet. Antakelsen i rådene om at dagens profil hentes bare på serveren var feil; inspisert kode henter profilen i klienten, og den samme payloaden kontrolleres igjen på serveren.

## Miljø og begrensninger

Arbeidet ligger i separat branch/worktree `codex/inputgrenser-10000-2026-11-23`. Ingen produksjonsdata eller migrasjoner er endret, og Edge Function/nettside er ikke deployet. Frontend og Edge Function må leveres koordinert: ny frontend mot gammel backend kan ellers fortsatt bli kuttet ved gammel grense. Utrulling inngår i den videre avtalte implementerings-/leveranseprosessen.

Repoets eksisterende package-lock samsvarer ikke med dagens package.json. `npm ci --ignore-scripts` feilet med ERESOLVE. Lokale kontrollavhengigheter ble installert med `npm install --package-lock=false --legacy-peer-deps --ignore-scripts --no-audit --no-fund`, uten endring av package.json eller inncheckede låsefiler. Versjonene som faktisk kjørte var Vitest 4.1.12 og Vite 7.3.8. Dette er ikke en bekreftelse av et rent installasjonsløp fra repoets eksisterende låsefil.
