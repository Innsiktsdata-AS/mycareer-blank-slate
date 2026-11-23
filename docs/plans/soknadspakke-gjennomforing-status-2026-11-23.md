# Søknadspakke – gjennomføring og kontroller

Versjon 1.0 · 23. november 2026 · Arbeidet pågår

## Mandat og ramme

Henrik har uttrykkelig bedt om oppgavespesifikke modellvalg etter funksjonalitet/pris og videre gjennomføring av den nye søknadspakken gjennom testing. Planforbedring, kode, lokale testdata og relevante rettinger gjennomføres autonomt. Produksjonspublisering/-migrering er ikke utført. Lovable har fortsatt frontendansvar; et verktøy for SQL-lesing fra Codex er ikke en delegering av backend til Lovable-agenten.

Aktivt worktree: `/Users/henrikvaage/.codex/worktrees/karrierenmin-soknadspakke-implementation-2026-11-23`, branch `codex/soknadspakke-implementation-2026-11-23`. Det bygger på tegnendringen `f3c07d1` og inneholder de tidligere planene som lokale dokumentcommiter. Hovedrepoets main og nettsiden er ikke oppdatert med disse endringene.

## Ferdig delarbeid

- Tegngrenser og varsling: [leveranserapport](../operations/inputgrenser-10000-test-og-leveranse-2026-11-23.md). 12 målrettede tester, TypeScript, bygg og lokal komponentkontroll er bestått. Historiske original-PDF-er kunne ikke måles; CV-importens strukturerte utdata er særskilt merket som dette.
- [Modellpolicy](soknadspakke-modellvalg-v1-2026-11-23.md) for ni oppgaver, med separate maksverdier, nye task keys, tenkeinnstillinger og prisreferanser. Kandidatmodellene er ikke testet med ekte API-kall eller aktivert i produksjon.
- Felles godkjent faktaleser er utvidet til full paginering av fakta, godkjenninger og kildekoblinger, og dokumentoppslag utover tidligere grenser. Eksakt antall og stabile sider kontrolleres; lesefeil gir stopp. Den gamle serverfunksjonen bruker samme leser. Nye kontekstfelt bevarer roller, prestasjoner, metrics, anslag, dato-presisjon, kvalifikasjoner og separate ønsker/mål.
- Opprettet kanoniske, strenge skjemaer for innlesing, analyse, matching, spørsmål/svar, konkrete faktatillegg, dokumentblokker, påstandskontroll, vurdering, research og brukerkommandoer.
- [Read-only skjema](evidence/soknadspakke-p0-skjema-2026-11-23.json) er bevart uten brukerrader. [Migrasjonsspor](evidence/soknadspakke-migrasjonsspor-2026-11-23.json) viser at alle 13 eksisterende Drizzle-SQL-filer har SHA-256 som matcher den aktive Drizzle-historikken. Ny migrasjon er opprettet med `drizzle-kit generate --custom --name application_packages` som `0013_application_packages`.
- Eget lokalt Supabase-miljø med tomt/syntetisk datagrunnlag er startet i `/Users/henrikvaage/.codex/test-envs/karrierenmin-soknadspakke-2026-11-23`, API-port 55321. Ingen produksjonsbrukere, dokumenter eller hemmeligheter er kopiert. Test-runtimeverdier er lagret privat utenfor git og vises ikke i chat eller rapport.
- Relevante eksisterende tabeller, enum-typer, genererte kolonner, check constraints og noen funksjoner er gjenskapt fra katalogmetadata i en testfixture. Dette er et avgrenset skjema for integrasjonstest, ikke en full produksjonsklone. Øvrige fremmednøkler/sideeffekter fra det gamle systemet er ikke simulert som om de var kjørt.
- Ny lagringsmodell, uforanderlige grunnlagsrevisjoner, kommandomottak med idempotens/versjonskontroll, private kjøringer og eierkontroll for dokumentkobling er prøvd i lokal Postgres. Ni nye modellprofiler er seedet bare i denne lokale databasen.

## Kontroller ved dette kontrollpunktet

- 36 Vitest-kontroller bestått: eksisterende fakta-/datoregler, komplett godkjent kontekst, modellpolicy og tegnendringen.
- TypeScript `tsc --noEmit` og produksjonsbygg: bestått.
- 15 SQL-kontrollgrupper med syntetiske brukere: idempotent pakkeopprettelse, feil søknadseier, retry/endrede payloads, stale versjon, uforanderlig grunnlag, ny revisjon som avløser gammel jobb, feil dokumenteier, RLS for to brukere og avslag på anonym-/direkteskrivetilgang. Køtestene dekker dessuten eksklusiv leasing, kostnadsreservasjon, foreldede arbeidere, faktisk oppgjør og kostnadsgrenser. Faktatestene dekker atomisk bekreftelse av rolle/resultat/metric, idempotens og eierkontroll. Kontrollene rulles tilbake.
- Dette er fundament- og kontrakttester. Ingen påstand om ferdig F0–F9, faktisk modellkvalitet, Word-layout eller publisert produkt.

## Pågående og gjenstående

1. Atomiske jobber, kostnadsreservasjon og bekreftet faktaskriving er implementert og lokalt kontrollert. Dokumentpersistens mot eksisterende blokker/påstander gjenstår.
2. Implementere domeneflyten F0–F9, trygge kilde-/kravkoblinger, seleksjon, spørsmål, redigering/låser, kontroll og konkrete godkjenninger.
3. Koble serverfunksjoner og Lovable-frontenden til samme kontrakt, med fem forståelige faser og tydelig gjenopptakelse.
4. Implementere/verifisere DOCX-runtime og faktisk layoutkontroll; PDF tilbys bare dersom renderer er tilgjengelig og kontrollert. Bilde er valgfritt og brukerbekreftet.
5. Teste hele flyten lokalt med autentiserte syntetiske brukere, faktiske eksportfiler, feil/retry og representative profiler. Gjennomføre ekte modelltester når testnøkkel/testprosjekt er konfigurert.
6. Levere konkret test-/lanseringsrapport og nødvendige driftssteg. Ingen produksjonsovergang følger av at lokale kontroller består.

## Tidlig avklaring som er sendt Henrik

Agentens lokale runtime har ingen Anthropic-nøkkel. Henrik er spurt om sikker egen testnøkkel eller et eksisterende isolert testprosjekt; nøkkelen skal aldri limes inn i chatten. Ingen nødvendig kode-/lagringskontroll stopper mens dette spørsmålet er åpent. Mobilvarslingskanal er fortsatt utsatt etter Henriks tidligere valg.
