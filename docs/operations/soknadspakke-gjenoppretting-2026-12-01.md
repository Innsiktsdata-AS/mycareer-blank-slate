# Søknadspakke – gjenoppretting og flettevurdering 1. desember 2026

## Gjenoppretting

Git-data ble kopiert fra iCloud-kopien av `Documents/Git-repoer/mycareer-blank-slate` til `/Users/henrikvaage/code/karrierenmin-recovered-20261201`. Originalen ble ikke endret. Gjenopprettet gren: `codex/soknadspakke-dialog-v3-2026-11-24`.

Siste opprinnelige commit var `35f681053d6dd38bb41173ec6b51d07294ddd187`. Den bevarte indeksen for den manglende arbeidsmappen inneholdt ytterligere 27 filer (1206 innsettinger, 188 slettinger). Disse ble gjenopprettet og sikret i commit `291d7b7`. Den opprinnelige staged-diffen er også lagret separat i `/Users/henrikvaage/code/karrierenmin-dialog-v3-recovered-index-20261201.patch`.

Alle 287 løse objekter bestod dekomprimering og SHA-1-kontroll. `git fsck --full --no-reflogs` rapporterte ingen korrupsjon eller manglende nødvendige objekter; to urefererte blobs er beholdt i den lokale Git-kopien. Gjenopprettingen dekker committene og den bevarte indeksen; eventuelle filer som aldri ble lagt til i Git kan ikke bekreftes gjenopprettet.

## Nye kontroller

- 81 enhetstester i 11 filer bestod med `vitest run --config vitest.application-package.config.ts src/lib/__tests__`.
- 7 Deno-tester av modelladapteren bestod.
- `tsc --noEmit` bestod.
- Produksjonsbygg bestod med Node 24.14.1 og `NODE_OPTIONS=--max-old-space-size=6144`. Første forsøk med Node 26 og standard minnegrense stoppet på minnemangel. Byggvarsler finnes fortsatt.
- Migrasjonene 0013, 0014 og 0015 ble anvendt på prosjektets syntetiske legacy-fixture i en ny lokal PostgreSQL 17-database. Alle 17 kontrollgrupper i storage-, queue-, fact- og document-SQL-testene bestod. Testdatabasen brukte bare loopback port 55439 og ble stoppet etterpå.
- Køtesten hadde fortsatt gammel grense på 24 kall. Den er rettet til den implementerte grensen på 32. Fresh-schema-testskriptet anvender nå alle tre migrasjonene, ikke bare 0013. Skriptets JavaScript-syntaks er kontrollert; SQL ble kjørt direkte med psql fordi Docker-miljøet mangler.
- Git diff-whitespace-kontroll bestod.

## Første flettevurdering: HOLD (erstattet av kontrollene nedenfor)

GitHub main ble kontrollert direkte til `8cb5f680d14401da3dcac7b89ad89856fef93c96`. Den er stamfar til den gjenopprettede grenen; ingen divergens ble observert. Ingen push, fletting, produksjonsmigrasjon, modellkall eller publisering ble utført.

Før fletting må følgende avklares:

1. Ren installasjon: `npm ci --ignore-scripts --no-audit --no-fund` feilet med ERESOLVE. Låsfilen oppgir blant annet Lovable-konfigurasjon 1.8.0 mens manifestet krever 2.27.1. Manifest og låsfil er identiske med main; problemet er ikke introdusert av grenen. Kontrollene over brukte den tidligere dokumenterte midlertidige installasjonen `npm install --ignore-scripts --package-lock=false --legacy-peer-deps --no-audit --no-fund`. Låsfilen er ikke omskrevet. Dette erstatter ikke en reproduserbar CI-installasjon.
2. Lint: standard ESLint på de 71 endrede TypeScript/TSX/MJS-filene (generert rutetre unntatt) rapporterte 632 feil og 2 advarsler. Mange gjelder formatering og eksplisitt any i testene. Ikke alle avvik er klassifisert som nye kontra eksisterende; tidligere rapportert målrettet lint er ikke det samme som denne kontrollen.
3. Integrasjon: den tidligere private runtimekatalogen finnes ikke og Docker kjører ikke. Auth/API-, dialog-, renderer- og nettlesertestene er derfor ikke gjentatt i denne kontrollen. SQL-fixturen er et begrenset skjema og erstatter ikke et komplett stagingmiljø. Historiske 94 beståtte tester må ikke omtales som en ny full testkjøring.

Funksjonen er beskyttet av `APPLICATION_PACKAGE_ENABLED`. Før aktivering må staging, migrasjoner, privat Word-renderer, worker og planlagt køkjøring være kontrollert som beskrevet i leveranserapporten. Ingen personlige fakta eller dokumenter ble godkjent på brukerens vegne.

## Lokale bevis

Kontrolloggene og en Git-bundle oppbevares under `/Users/henrikvaage/code/karrierenmin-recovery-checks-20261201`. De er ikke produksjonsdata. Original iCloud-kopi og gjenopprettet Git-metadata er beholdt.

## Ny installasjon og isolert integrasjonstest, 1. desember 2026

- Reproduserbar installasjon: Node 24.14.1 / npm 11.11.0. Ny konsistent package-lock.json; endelig `npm ci --no-audit --no-fund` installerte 842 pakker uten force eller legacy-peer-deps.
- Lint: formatering, eksplisitte any-typer i nye tester og Fast Refresh-avvik ryddet. `lint:package` kontrollerer 79 endrede kodefiler mot hovedgrenens utgangspunkt: null nye avvik, 103 arvede avvik. Full prosjektlint er ikke erklært grønn.
- Typekontroll og produksjonsbygg består. Bygget bruker `NODE_OPTIONS=--max-old-space-size=6144` og har eksisterende advarsler om foreldede API-er/pakker.
- Nytt lokalt Supabase-miljø med faktisk Auth/PostgREST og separat database, samt LibreOffice/Poppler-renderer. Ingen endring av ekstern database eller produksjon.
- 17 SQL-testgrupper og ren migrering fra testens legacy-skjema består.
- Integrasjonssuite: 94 tester består, 9 eksplisitt valgfrie tester er hoppet over. Tallet 94 inkluderer de 81 enhetstestene.
- Chrome/Playwright: to sekvensielle tester består. De dekker faktisk innlogging, sideoppdatering, automatisk lagring, formuleringvalg, valgfrie spørsmål, dokumentspråk, mobilbredde 390 px, ferdigstilling, CV-godkjenning og Word-nedlasting. Den nedlastede DOCX-filen er åpnet som ZIP og kontrollert for forventet dokumentinnhold. Desktop- og mobilskjermbilder er inspisert.
- Modellkall i denne testkjøringen er deterministiske syntetiske svar. Språkvalget og arbeidsflyten er kontrollert; kvaliteten på levende KI-generert engelsk tekst er ikke verifisert i denne runden.
- Testmiljø og preview/renderer ble stoppet etter kontrollen for å tillate Docker-oppgradering. Databasevolumer og private testartefakter er bevart.

Oppstart og reproduksjon er beskrevet i `soknadspakke-lokalt-testmiljo.md`. Ingen fletting eller produksjonsutrulling inngår i denne kontrollkvitteringen.

## Oppfølging av PR #32

Den automatiske gjennomgangen av `ff2e4a15` fant tre funksjonsfeil som ble rettet før fletting:

1. Når et foreslått foreldre-faktum allerede finnes, kobles nye barn til eksisterende atom-ID før duplikatet fjernes. Integrasjonstesten bekrefter nytt resultat under eksisterende erfaring og aksept av formuleringen.
2. Migrasjon 0016 velger nye fakta i samme transaksjon som bekreftelsen. Ferdigstilling og CV-generering bruker deretter det uttrykkelige utvalget, uten å legge tilbake senere fravalgte fakta. Regresjonstesten kontrollerer både standardvalg og fravalg, inkludert at profilfaktumet fortsatt finnes.
3. Første søknadsbrev arver ikke CV-låser; omskriving beholder låsene fra eget dokument. Regresjonstesten låser og regenererer en CV, godkjenner den og genererer/eksporterer søknadsbrev. Testen avdekket også at JSON-feltrekkefølge kunne avvise et uendret låst avsnitt; begge sider normaliseres nå med samme blokkskjema før sammenligning.

Migrasjonene 0013–0016 skal inngå i senere målmiljøkontroll. Eksisterende migrasjoner er ikke omskrevet. Kodefletting er fortsatt adskilt fra aktivering i produksjon.

Sluttkontroll etter rettelsene: 96 tester består, 9 opt-in-tester er hoppet over; 17 SQL-kontrollgrupper med migrasjon 0016, begge Chrome-tester, typekontroll, produksjonsbygg og lint uten nye avvik består. Modellresponsene er fortsatt syntetiske. De tre automatiske funnene er fulgt opp med regresjonstester.
