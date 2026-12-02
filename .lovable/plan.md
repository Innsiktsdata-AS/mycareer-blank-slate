# Søknadspakken: integrasjon av PR #32, migrasjonsavstemming og frontend (revisjon 2)

Erstatter frontendplan v3 (i git-historikken). Ingenting er endret ennå. Revisjon 2 tar inn Codex' fire rettelser og presiseringene; hver av dem er kontrollert mot koden i PR-en.

## Kontrollert status

| Forhold | Funn |
|---|---|
| Lovable-koden | `c17070bf`. Ingen søknadspakke-filer, ingen `/applications/$id/pakke`. |
| GitHub `Innsiktsdata-AS/mycareer-blank-slate` | PR #32 flettet (`32d1d700`, siste rettelse `dbef2f53`), 123 filer, 105 nye. |
| Historikk | Delt fra `8cb5f680` (23. nov). GitHub mangler 8 Lovable-endringer; Lovable mangler PR #32. |
| Overlapp | 7 filer: `AGENTS.md`, `package.json`, journalen og snapshot 0013–0016. Ingen i appkode. |
| Databasen | Ingen `application_package*`-objekter, ingen nye kolonner, gammel kompetanseregel. Ingenting fra PR-en er kjørt. |
| Serverinnstillinger | `ANTHROPIC_API_KEY` finnes. `…_RENDERER_URL`, `…_RENDERER_SECRET`, `…_WORKER_BASE_URL`, `…_WORKER_SECRET`, `…_ENABLED`, `…_PREVIEW_MODE` finnes ikke. |
| Kodelageret | GitHub melder at det er offentlig. Bør avklares uavhengig av resten. |

Bekreftet fra Codex' gjennomgang:
- `/cv-builder` åpner `PackagePage`, som viser «ikke aktivert» når bryteren er av. I dag viser siden en «kommer snart»-side.
- Uten renderer gir `checkPackageLayout` den blokkerende feilen `layout_unverified`, så dokumentgodkjenning stopper, ikke bare nedlasting.
- Køtesten velger pakke med `LIMIT 1` uten eier, og testene bruker faste bruker-ID-er.
- Tre skript peker på migrasjonsfilene med gamle navn.

Uavklart: Git-panelets faktiske tilkobling og status, og hva synken gjør når den våkner.

## Steg 1 – Samordne kodehistorikken

1. PR #32 legges inn oppå gjeldende Lovable-kode, fil for fil fra den flettede commiten. Ingen hard reset, ingen erstatning av prosjektet. NAV, regnskap, adminstatistikk, varsler og nettverksforslag røres ikke.
2. `AGENTS.md`: Codex' tre regler legges til, Lovable-reglene beholdes. `package.json` og låsefiler: se steg 1b.
3. Prosjektminnet oppdateres: brukerbekreftelse er nok for kompetanse; resultatbelegg kreves bare for automatisk utledet kompetanse.
4. Til Codex leveres konkret integrasjonsdiff: filliste med status (ny / ren PR-endring / håndflettet), og full diff for de håndflettede.

**Git-synk – behandles som uavklart.** Jeg forutsetter ikke at noe overskrives, og heller ikke at en `lovable-sync*`-gren oppstår. Før noe flettes på GitHub:
- Henrik åpner Project settings → Git og melder hvilket kodelager og hvilken status som vises. Det er den eneste manuelle handlingen jeg trenger nå.
- Begge historikker sikres: Lovable-siden har fire sikkerhetskopigrener av hovedgrenen; Codex merker `32d1d700` på GitHub.
- Dukker en synkgren opp, sammenlignes innholdet mot begge sider før fletting. Den nyeste velges ikke automatisk.
- Codex pusher ikke til `main` før dette er avklart.

### Steg 1b – Reproduserbar installasjon

- `engines`, `.nvmrc` (Node 24.14.1), testskriptene og `@playwright/test` beholdes fra PR-en.
- Begge låsefiler holdes konsistente med flettet `package.json`: `bun.lock` (det Lovable bygger med) og `package-lock.json` (npm 11.11.0, uten `legacy-peer-deps`/`force`).
- Bevis: ren installasjon fra tom `node_modules` med låste avhengigheter for begge (`bun install --frozen-lockfile` og `npm ci`), etterfulgt av typesjekk og bygg. Resultatet leveres til Codex.
- `packageManager: npm` beholdes hvis Lovables bygg tåler feltet. Hvis ikke, fjernes bare det feltet, og valget dokumenteres i `docs/operations/` med begrunnelse.

## Steg 2 – Migrasjonsavstemming (stopper for Codex før kjøring)

Lovables 0013–0017 og journalen beholdes urørt. Foreslått nummerering, kontrollert på nytt som ledig rett før kjøring:

| Codex (PR #32) | Nytt | Innhold |
|---|---|---|
| `0013_application_packages` | `0018` | 6 tabeller, kø/lease/kvittering, 2 kolonner på `cv_document_blocks` |
| `0014_application_package_dialog` | `0019` | Lemper `career_atoms_kompetanse_verified_ck`; dialogfunksjoner |
| `0015_application_package_review_headroom` | `0020` | Modellprofiler v2 i `ai.model_profiles`; romsligere kallgrense, samme dollartak |
| `0016_application_package_fact_selection` | `0021` | Fravalg av fakta bevares |

Avstemmingsdokumentet til Codex inneholder:
- **Verktøyets håndtering, konkret:** hver fil sendes ordrett som én migrasjon. Verktøyet oppretter en tom Drizzle-migrasjon med neste ledige nummer, skriver SQL-en uendret, lager journalpost med nytt tidsstempel og snapshot med `prevId` lik forrige snapshot, kjører Drizzles sjekk og bruker migrasjonen i én transaksjon. Feiler den, rulles fil og journalpost tilbake. Tre av Codex' tidsstempler er eldre enn `0017` og ville ellers blitt hoppet over stille.
- **Likhet:** SHA-256 per SQL-fil før og etter, og `--> statement-breakpoint`-inndelingen.
- **Skjemaavhengigheter:** alle tabeller, kolonner, typer, funksjoner og skjemaer SQL-en leser eller endrer, kontrollert mot databasen (ikke bare `ai.model_profiles`); navnekollisjoner; at ingen eksisterende `career_atoms`-rad bryter ny regel.
- **Historikk:** `lov_database--migration_history` (inspeksjon) for å bekrefte at journal og brukt historikk stemmer før kjøring.
- **Rettigheter:** forventet `REVOKE`/`GRANT` per funksjon og RLS per tabell, og kontroll etterpå.
- **Låser:** hvilke setninger som tar eksklusiv lås på tabeller med ekte data (`career_atoms`, `cv_document_blocks`), radantall og forventet varighet, og forslag til kjøretidspunkt.
- Testskriptene som peker på gamle filnavn (`setup-application-package-local.mjs`, `run-application-package-local.mjs`, `application-package-fresh-schema.mjs`) oppdateres til nye navn.

**Stopp:** ingen kjøring før Codex har kvittert. Databasen er felles for forhåndsvisning og karrierenmin.no. 0019 kan i tillegg be om din godkjenning i en dialog.

## Steg 3 – Frontend, og fungerende innganger med bryteren av

- **Bryteren av = dagens oppførsel.** `/cv-builder`, `/cover-letters`, `applications/new`, `applications/$id` og sidemenyen viser nøyaktig det de viser i dag når `APPLICATION_PACKAGE_ENABLED` ikke er på; den nye flyten vises bare når serveren melder at den er aktivert. Hver inngang kontrolleres i nettleser i begge tilstander før publisering. Kan en inngang ikke bevares slik, publiseres ikke den ruteendringen.
- Eksisterende komponenter, `contract.ts`, `package.functions.ts` og `dialog-readiness.ts` gjenbrukes. Ingen nye API-er eller typer.
- Kontroll og rettelser mot kravene: fem faser i fast rekkefølge; ett spørsmål om gangen; serverkvittert lagring og gjenåpning; én konkret neste handling; tre separate beslutninger (bekrefte fakta, velge formulering, godkjenne dokumentversjon) med respekt for senere fravalg; dokumentasjon som frivillig støtte; norsk grensesnitt og valgt dokumentspråk; nøytral bakgrunn for uavklarte forhold; PDF og bilde bare når serveren tilbyr dem.

## Steg 4 – Produksjonsavhengigheter

- **Renderer er nødvendig for hele forløpet**, også dokumentgodkjenning. Krav: driftet utenfor Lovable-hostingen (LibreOffice og pdfinfo kan ikke kjøre der), HTTPS-adresse som appserveren når, delt hemmelighet, og samme fontmiljø som malen forutsetter. Aksept: en faktisk render-test fra appserveren med et syntetisk dokument som gir riktig hash og sidetall. Uten bestått test aktiveres ikke funksjonen.
- **Arbeider:** hemmelighet genereres her; base-URL er karrierenmin.no, aldri lokal adresse. Planlagt køkjøring som sikkerhetsnett (forslag hvert 5. minutt), direkte start fra brukerens handling som hovedvei. Opprettes ved aktivering.
- `APPLICATION_PACKAGE_PREVIEW_MODE` settes ikke i produksjon.

## Steg 5 – Test og aktivering

Fire adskilte nivåer, rapportert hver for seg:
1. **Vanlig testkjøring:** hele samlingen (687 i dag) pluss pakkens enhetstester, typesjekk og bygg. Ingen database, ingen modellkall.
2. **Lokale integrasjonstester:** Codex' SQL-tester og nettlesertester kjøres bare i isolert testdatabase. De kjøres ikke mot produksjon, heller ikke med `ROLLBACK`.
3. **Betalte modelltester:** egne, eksplisitte kjøringer av hele modellkontrakten per trinn. Jeg oppgir forventet kostnad og ber om klarsignal før hver kjøring. Ett lite kall regnes ikke som bevis.
4. **Produksjon:** egne avgrensede kontroller skrevet for formålet, med nyopprettede syntetiske brukere, entydige ID-er, eieravgrensning i hver spørring og opprydding. Deretter kontrollert aktivering og røykprøve: innlogging, lagring og gjenåpning, faktabekreftelse og fravalg, språkvalg, låste avsnitt, CV-godkjenning, valgfritt brev, faktisk Word-nedlasting, mobil. Aldri Henriks fakta eller dokumenter.

Full funksjonstest krever aktivert funksjon i et avgrenset testmiljø før produksjon. Prosjektet har én database for forhåndsvisning og produksjon, så det miljøet må enten være Codex' isolerte oppsett eller et eget testprosjekt; se åpent punkt 2.

**Mandat:** produksjonsaktivering er allerede autorisert når de tekniske kontrollene er bestått; jeg ber ikke om nytt generelt samtykke. Jeg avklarer bare konkrete nye kostnader og manuelle handlinger.

## Rekkefølge

```text
1 kode inn + 1b installasjonsbevis  ->  integrasjonsdiff til Codex
2 avstemming  ==STOPP: Codex kvitterer==>  kjør 0018-0021  ->  avgrensede produksjonskontroller
3 frontend med bryter av = dagens oppførsel  ->  nivå 1 og 2
==STOPP: renderer bestått, hemmeligheter, nivå 3, gjennomløp i testmiljø==>  aktivering + røykprøve
```

## Åpne punkter

1. Hvem drifter rendereren, og på hvilken HTTPS-adresse?
2. Hvilket avgrenset testmiljø brukes til full funksjonstest?
3. Hva viser Git-panelet?
4. Skal kodelageret være offentlig?

## Tekniske detaljer

- Import fra `codeload.github.com/…/tar.gz/32d1d700` til `/tmp`, kopiert etter PR-ens filliste; `.git` berøres ikke; `routeTree.gen.ts` lages av bygget.
- Rene PR-endringer: `app-sidebar.tsx`, `cv-upload-flow.tsx`, `cv-uploader.tsx`, `ai-model/types.ts`, `career-facts/approved-facts.ts`, `career-facts.functions.ts`, fire rutefiler, `_shared/claude/client.ts`, `generate-cover-letter/index.ts` (edge-funksjonen deployes på nytt, og eksisterende brevflyt regresjonstestes).
- Bryterlogikken leses fra eksisterende `package.functions.ts` (`enabled`); ingen ny bryter.
- `/api/internal/application-package-worker` krever `x-worker-secret` og svarer 503 med bryteren av.
- Tunge kommandoer kjøres én om gangen med maks to arbeidere.
