# Søknadspakke testleveranse

Versjon 1.0 · 23. november 2026 · Lokal testversjon · Ikke publisert

## Resultat

En første fungerende søknadspakke er implementert i separat worktree og testet med ekte Claude-kall på syntetiske data. De eksisterende menyinngangene brukes: Generell CV gir CV fra profil og mål uten annonse; Stillingstilpasset CV velger stilling og åpner pakken; søknadsdetaljen og brev med stillingskontekst lenker til samme pakke. Generell og tilpasset CV deler dokument-, kontroll- og godkjenningsflyt. De eldre separate API-ene er ikke globalt byttet eller slettet.

Lovable leverte frontendutkast i prosjektchatten. Codex avviste et forslag som fant opp typer/kommandonavn, fikk nye komponenter mot den konkrete kontrakten, monterte disse lokalt og rettet/testet integrasjonen. Lovable har ikke utført backend-/databasearbeid eller publisering som del av denne leveransen.

Worktree: `/Users/henrikvaage/.codex/worktrees/karrierenmin-soknadspakke-implementation-2026-11-23`. Branch: `codex/soknadspakke-implementation-2026-11-23`. Fundamentcommit: `a2c546d`. Tegnendringen `f3c07d1` inngår. Remote main ble kontrollert på nytt og var `8cb5f68`; prosjektet på nettsiden er uendret.

## Gjennomført funksjonalitet

1. Grunnlag: formålsforklaring, kontaktopplysninger fra profil som kan endres, språk, aktivt LinkedIn-valg og uttrykkelig behandlingsbekreftelse. Annonsen kan forhåndsfylles fra valgt stilling. Lagre og analyser lagrer nøyaktig synlig grunnlag og kølegger atomisk; lagring uten analyse gjør ingen AI-kall.
2. Fakta og sparring: felles komplett, paginert godkjenningspolicy; roller, resultater, metrics, utdanning og kvalifikasjoner med dato-presisjon og separate ønsker. Dekningskart, hele faktaseleksjonen og maksimalt fem spørsmål. Egen motivasjon blandes ikke med erfaringsfakta. Usikker, ingen erfaring, anslag og kan ikke tallfeste er forskjellige svar.
3. Nye opplysninger: konkrete forslag med eksakt utdrag fra eget svar. Brukeren korrigerer tekst og bekrefter eller utelater hvert forslag. Bekreftede fakta skrives atomisk til kanoniske karriereatomer med rolle/resultat/metric-hierarki og selvrapporteringsmerking. Ingen fiktiv CV-import opprettes for dette.
4. Dokumenter: eksisterende dokument-/blokk-/påstandslager brukes. Grunnlagsrevisjoner og dokumentversjoner holdes adskilt. Blokkendringer og låser gir ny hash og kontroll; en ny CV avløser aktiv brevkobling, mens historiske godkjente filer beholdes. Nye fakta og låser følger videre grunnlag.
5. Kvalitet og godkjenning: referanser og kildeutdrag valideres i kode, og en separat modell kontrollerer påstander. Maks én automatisk rettingsrunde per generert versjon. Ved gjenværende problemer redigerer brukeren. En uavhengig vurdering gir forbedringer og intervjuspørsmål. Godkjenning gjelder eksakt dokument-ID, revisjon og hash, etter kontroll/vurdering. Intervjusvar er frivillige. Brev er valgfritt.
6. Word: deterministisk, énspaltet A4 med kontakt utenfor modellens tekst. Faktisk DOCX rendres for sidetelling før godkjenning/eksport; for lang eller ukontrollert layout stopper godkjenning. CV har maksimalt to sider og brev én side. Nedlasting krever godkjent, uendret innhold; integritet kontrolleres på nytt. Filer ble visuelt kontrollert som PNG.
7. Drift: privat kø, leie/fencing, eierkontroll, idempotens, gamle jobber som avløses ved nytt grunnlag, kostnadsreservasjon før betalt kall og egne modellprofiler. 2 USD og 24 modellkall samlet per pakke over revisjoner, to forsøk per jobboperasjon. Ukjent betalt forbruk avregnes konservativt. Modellforsøk logges i eksisterende `ai.model_runs`. Worker krever egen hemmelighet og kan avgrenses til én pakke; intern adresse kommer fra operatørkonfigurasjon.

## Verifikasjon og hva den viser

- 52 kontroller i syv Vitest-filer: tegn/unicode, eksisterende faktaregler, komplett kontekst, modellpolicy, domenekontrakt og lokale integrasjonsløp for både generell og tilpasset CV. Integrasjonstestene bruker ekte lokal Auth/Postgres og faktisk Word-rendering, med en tydelig syntetisk modellport.
- 17 SQL-kontrollgrupper: eierisolasjon for to brukere, anonym-/direkteskriveavslag, idempotens, versjonskonflikt, uforanderlig grunnlag, kostnad/antall, foreldreløs forsøkshåndtering/fencing og kanonisk faktabekreftelse. Rulles tilbake. Migrasjonen er også kjørt transaksjonelt i en ny, separat testdatabase med legacy-fixture, som deretter ble fjernet.
- Eksisterende modelladapter: seks Vitest-grensekontroller og syv Deno-kontroller av parameter-/thinking-/prefill-regler er bestått.
- Ekte modelltest: norsk tilpasset CV og brev, godkjente fakta, selvrapportert anslag, utdanning og sertifisering. Kontrollen fanget en udokumentert generalisering i motivasjonsavsnittet. Automatisk retting var ikke tilstrekkelig i alle tilfeller; testen foretok en konkret brukerretting gjennom vanlig blokkkommando, før ny kontroll/vurdering/godkjenning og eksport. Ferdig pakke: 15 kall, beregnet 0,583958 USD. Dette viser brukerens reelle kontroll, ikke at alle førsteutkast er feilfrie.
- Ekte generell engelsk CV: startet gjennom nettleser uten annonse; nettleseren ble lukket før spørsmålssteget var ferdig. Den serverstyrte jobben fullførte, og flyten ble senere gjenopptatt og godkjent/eksportert. 7 kall, beregnet 0,227784 USD. Ingen oppdiktet stilling ble opprettet for generell CV.
- Første feilsøkingspakke kostet ytterligere 0,578105 USD. Beregningene bygger på leverandørens tokenforbruk og policypris, ikke en avstemt faktura. De små syntetiske profilene er ikke en garanti for kostnad eller kvalitet for alle brukere.
- Nettleserkontroll: ekte lokal innlogging og serverfunksjon, 10 001 Unicode-tegn med stopp/varsel, ingen forhåndsvalgt LinkedIn-status, behandlingsbekreftelse, lagring uten betalt kall, reload, mobil uten horisontal overflyt, og eksisterende CV-menyinnganger.
- Worker-HTTP: GET 405, manglende hemmelighet 401, ugyldig kropp 400, avgrenset tom kø 200 uten modellkall.
- TypeScript, målrettet ESLint, produksjonsbygg og diff-whitespace kontrolleres på siste kode før commit. Maskinlesbar evidens: [testevidens](soknadspakke-testevidens-v1-2026-11-23.json).

## Tydelige avgrensninger

Dette er ikke en produksjonsgodkjenning. Eksisterende `package-lock.json` var ikke samstemt med `package.json`; lokal installasjon brukte `npm install --ignore-scripts --package-lock=false --legacy-peer-deps`. Ingen avhengighetsversjoner eller låsfiler ble endret i denne oppgaven. Reproduserbar CI-installasjon må avklares i staging. Legacy-fixturen bygger på kolonner, genererte felt, constraints og utvalgte funksjoner fra katalogen; alle eksisterende produksjonstriggere og integrasjoner er ikke klonet. Ingen produksjonsmigrering, GitHub-push eller publisering er gjennomført. Repoets eksisterende npm-låsfil samsvarte ikke med package.json. Lokale avhengigheter ble installert med `--package-lock=false --legacy-peer-deps`, uten å endre manifest/låsfil. Reproduserbar CI-/staginginstallasjon må derfor kontrolleres før aktivering. Representative store profiler, faktisk brukertesting og full integrasjonstest i et produksjonslikt stagingmiljø gjenstår før lansering. Ingen sammenlignende markedstest dokumenterer «best i markedet».

PDF og bilde er utilgjengelige capabilities i denne versjonen. Ekstern selskapsresearch er merket begrenset og bruker tilgjengelig grunnlag; native nettsøk er ikke aktivert. Bildefunksjon, PDF-leveranse og avgrenset kildeadapter er egne gjenstående deler. Mobilvarslingskanal er fortsatt utsatt etter Henriks valg.

10 000-tegnsendringen og testen av fire historiske annonser og profilutdata er dokumentert separat i [tegnrapporten](inputgrenser-10000-test-og-leveranse-2026-11-23.md). Historiske originale CV-PDF-er kunne ikke leses; strukturerte importutdata må ikke omtales som en måling av originalfilene. Ingen profil/kilde slettes eller lagres forkortet som følge av tegnbegrensningen.

## Konkrete driftssteg før aktivering

1. Etabler staging med komplett eksisterende skjema, triggere, Auth og rettigheter. Verifiser at gjeldende Drizzle-historikk fortsatt samsvarer; aktuell konfigurasjon er `drizzle.config.ts` med `LOVABLE_DB_MIGRATION_URL`. Ta backup og gjennomgå `0013_application_packages.sql` før `drizzle-kit migrate` i riktig miljø.
2. Sett servermiljøets `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` og `ANTHROPIC_API_KEY` sikkert. Den lokale testnøkkelen er ikke lagt i prosjektkoden eller kopiert til produksjon.
3. Kjør `scripts/application-package-renderer.mjs` som privat sidecar med LibreOffice, pdfinfo og samme fontmiljø som testes. Sett `APPLICATION_PACKAGE_RENDERER_URL` og en separat `APPLICATION_PACKAGE_RENDERER_SECRET` i appserveren. Rendertjenesten lytter på loopback; ekstern tilgjengelighet krever en autentisert, sikret transport som del av miljøoppsettet. Ingen offentlig, åpen dokumentopplasting skal opprettes.
4. Konfigurer `APPLICATION_PACKAGE_WORKER_SECRET` og en operatørstyrt `APPLICATION_PACKAGE_WORKER_BASE_URL` til korrekt apporigin. POST `/api/internal/application-package-worker` med hemmeligheten kjører ett steg; en `{ "packageId": "UUID" }`-kropp avgrenser pakken. Et uavhengig, regelmessig worker-kall/cron må gjenoppta køen etter prosessavbrudd. Vekkesignalet alene er ikke en garanti i alle serverless-miljøer. Ikke bruk sluttbruker-JWT som workerhemmelighet.
5. Hold `APPLICATION_PACKAGE_ENABLED` av til stagingløpene og produksjonsrettighetene er kontrollert. Test inaktive funksjoner, retry, sletting/retention, budsjettstopp, to brukere, komplette profilutvalg, låser, lange dokumenter og nedlasting på den faktiske driftsplattformen. Ved autorisert aktivering settes flagget til `true`. Ingen pakker eller jobbsøknader skal slettes som rollback; slå av flagget først.

## Kilder

[Modellvalg og grenser](../plans/soknadspakke-modellvalg-v1-2026-11-23.md), [gjennomføringsplan v2](../plans/soknadspakke-implementeringsplan-v2-2026-11-23.md), kontrakt `src/lib/application-package/contract.ts` versjon 1.1, policy `2026-11-23.2`, promptversjon `2026-11-23.3`, DOCX-mal `package-ats-1.0`. Frontenddialogen er i [Lovable-prosjektet](https://lovable.dev/projects/4cf3d398-92d8-4618-910c-9be52ac97cf5). [Anthropic modelloversikt](https://platform.claude.com/docs/en/models/overview), [prisgrunnlag](https://platform.claude.com/docs/en/about-claude/pricing) og [Microsoft OOXML-struktur](https://learn.microsoft.com/en-us/office/open-xml/word/structure-of-a-wordprocessingml-document) ble kontrollert under arbeidet.

## Gjenta kontrollene lokalt

`vitest.application-package.config.ts` er egen, versjonert testkonfigurasjon. Med dette isolerte testmiljøet og rendertjenesten oppe kjøres:

```sh
./node_modules/.bin/vitest run --config vitest.application-package.config.ts
node scripts/canary/application-package-fresh-schema.mjs
deno test supabase/functions/_shared/claude/client_test.ts
./node_modules/.bin/tsc --noEmit
npm run build
```

De tre ekte AI-testene hoppes over som standard og gjør ingen betalte kall i vanlig testkjøring. `RUN_PACKAGE_REAL_AI=1` brukes bare sammen med filen `tests/application-package/real-model-flow.test.ts` for et nytt, syntetisk løp. Gjenopptakelsestesten krever en tidligere lokal testpakke; generell-testen krever den lokale markøren fra et løp startet i nettleseren. Disse observasjonstestene skal ikke kjøres som om de var uavhengige, selvopprettende CI-fixtures. `KARRIERENMIN_PACKAGE_TEST_DIR` kan angi en annen privat runtimekatalog; API-adressen må fortsatt være den avgrensede lokale testadressen. Nøkkelverdier og runtimefiler skal ikke inn i Git.
