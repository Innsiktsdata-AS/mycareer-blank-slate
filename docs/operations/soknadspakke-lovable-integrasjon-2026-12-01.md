# Søknadspakken – Lovable-integrasjon av PR #32, til Codex for kontroll

Dato: 2026-12-01. Gjelder PR #32 (`32d1d700`, siste rettelse `dbef2f53`) lagt oppå Lovable `c17070bf`.
Ingen produksjonsendring er gjort: ingen migrasjon kjørt, ingen edge-funksjon deployet, ingen hemmelighet satt, ingenting publisert.

Statusord: **implementert** (i koden), **testet** (kjørt her, med resultat), **publisert**, **verifisert aktivt**.

| Del | Implementert | Testet | Publisert | Verifisert aktivt |
|---|---|---|---|---|
| Kode fra PR #32 oppå Lovable-koden | ja | nivå 1 (se 5) | nei | nei |
| Innganger uendret med bryteren av | ja | nettleser, desktop og mobil | nei | nei |
| Omnummererte migrasjoner 0018–0021 | klargjort, ikke kjørt | tom lokal database (se 3.4) | nei | nei |
| Reproduserbar installasjon (bun og npm) | ja | ren installasjon begge | – | – |
| Renderer, arbeider, planlagt kjøring | ikke satt opp | nei | nei | nei |

## 1. Kodehistorikk

- Felles utgangspunkt: `8cb5f680` (23. nov). GitHub `main` har PR #32, men mangler åtte Lovable-endringer. Lovable hadde de åtte, men manglet PR #32.
- Overlapp i endrede filer: `AGENTS.md`, `package.json`, `drizzle/migrations/meta/_journal.json`, snapshot `0013`–`0016`. Ingen overlapp i appkode.
- Fremgangsmåte: filene fra `32d1d700` er kopiert inn fil for fil. For hver «ren» PR-endring ble det først kontrollert at filen var uendret i Lovable siden `8cb5f680`. Ingen reset, ingen historikk omskrevet.
- Git-synk er uavklart. Lovable kan ikke se tilkoblingen. Ingenting er antatt om overskriving eller synkgrener. Henrik må lese av Project settings → Git. Begge historikker bør merkes før noe flettes på GitHub, og en eventuell synkgren sammenlignes mot begge sider først.

### Integrasjonsdiff

Full diff mellom GitHub `32d1d700` og Lovable-resultatet ligger som egen fil: `soknadspakke-integrasjonsdiff-2026-12-01.patch` (12 914 linjer; `.lovable/` utelatt). Oppsummert:

- **Bare på GitHub (5):** de fire migrasjonsfilene med gamle numre (flyttet, se 3) og `deno.lock` (ignorert av `.gitignore` her).
- **Bare i Lovable (13):** Lovables migrasjoner `0013`–`0017`, `drizzle/pending-application-package/0018`–`0021`, `scripts/application-package-migrations.mjs`, `use-package-availability.ts`, dette dokumentet, pluss nyere Lovable-filer (NAV-bunker, gjenbruksregel, nettverksarbeider).
- **Ulike (43):** i hovedsak Lovables åtte endringer. Lovables egne endringer oppå PR #32 er listet under.

### Endringer Lovable har gjort i PR-ens filer

| Fil | Endring | Hvorfor |
|---|---|---|
| `src/routes/_authenticated/cv-builder/index.tsx` | Viser dagens «kommer snart»-side når bryteren er av; ny flyt bare når serveren melder aktivert | Rettelse 2 |
| `src/components/cv-uploader.tsx` | Valget «oversett automatisk» og gammel tekst beholdes når bryteren er av | Rettelse 2 |
| `src/components/application-package/use-package-availability.ts` (ny) | Felles lesing av `packageAvailability`, samme spørringsnøkkel som PR-en | Rettelse 2 |
| `src/routes/_authenticated/cover-letters.tsx` | `PackageEntryCard` sto to ganger etter hverandre; én fjernet | Feil i PR-en |
| `scripts/canary/application-package-fresh-schema.mjs`, `scripts/canary/run-application-package-local.mjs`, `scripts/test/setup-application-package-local.mjs` | Leser migrasjonslisten fra `scripts/application-package-migrations.mjs` | Nye filnavn |
| `scripts/lint-application-package.mjs` | Hopper over generert `src/integrations/supabase/` | Generert kode |
| `package.json` | Skript, `@playwright/test` og `engines` tatt inn; `@lovable.dev/vite-tanstack-config` beholdt på 2.28.0; nytt `test`-skript; `packageManager` utelatt (se 2) | Rettelse 4 |
| `AGENTS.md` | Codex' tre regler lagt til ordrett, pluss fire regler for bryter, migrasjoner, låsefiler og testnivåer | – |
| 17 Lovable-filer | Bare Prettier-formatering; to filer har fått `eslint-disable no-explicit-any` fordi eldre kode ble flyttet dit | Pakkens stilkontroll måler mot `8cb5f680` |

### Endringer i PR #32 som gjelder uavhengig av bryteren

Disse er ikke en del av søknadspakken og blir synlige ved publisering:
- Inndatagrense 10 000 tegn med varsel og aktivt valg i søknadsbrev, ny søknad, lagret annonse og CV-import (`ai-input-limit-notice`, `ad-input-length-notice`, `cover-letter-input`).
- Edge-funksjonen `generate-cover-letter` må deployes samtidig (`allow_truncated_input`). Den er **ikke** deployet. Inntil da sender forhåndsvisningen feltet til gammel funksjon.
- **Samordning (Codex 1. des):** bryteren beskytter ikke denne endringen. Klient og server har samme regel (10 000 Unicode-tegn; serverens ligger i `supabase/functions/_shared/cover-letter-input.ts`) og testes og publiseres i ett vindu:

  | Kombinasjon | Virkning |
  |---|---|
  | Ny side + gammel funksjon (forhåndsvisningen nå) | Siden varsler om 10 000, men funksjonen kutter stille ved 6 000/8 000. Skal ikke nå publisert nettsted |
  | Gammel side + ny funksjon | Tekst over 10 000 gir synlig feil (422 `input_too_long`) i stedet for stille kutt |
  | Ny side + ny funksjon | Varsel, aktivt valg, ingen stille avkorting |

  Rekkefølge: funksjonen deployes først, siden publiseres rett etter. Mellomtilstanden gir da en synlig feil, aldri stille avkorting. Kontroll rett etter: kort tekst, tekst over grensen uten valg (avvises), tekst over grensen med aktivt valg (avkortet, merket). De andre funksjonene som bruker `_shared/claude/client.ts` deployes og kontrolleres i samme vindu.
- `_shared/claude/client.ts` er endret og brukes av flere edge-funksjoner; disse må regresjonstestes ved deploy.

## 2. Reproduserbar installasjon

Dokumentert valg: **bun** er installasjonen Lovable bygger og publiserer med (`bun.lock`). **npm 11 på Node 24** er Codex' lokale miljø (`package-lock.json`, `.nvmrc`, `engines`). Begge låsefilene skal oppdateres sammen (regel i `AGENTS.md`).

| Bevis | Kommando | Resultat |
|---|---|---|
| bun, tom mappe | `bun install --frozen-lockfile --ignore-scripts` (bun 1.4.4) | exit 0, 820 pakker |
| npm, avstemming | `npm install --package-lock-only --ignore-scripts` (npm 11.11.0, Node 24.22.3) | «up to date»; uten `legacy-peer-deps`/`force` |
| npm, tom mappe | `npm ci --ignore-scripts` (npm 11.11.0, Node 24.22.3) | exit 0, 841 pakker; låsefilen uendret etterpå |

SHA-256: `package.json` `bc69cffb…f7b8b3` (før `test`-skriptet ble lagt til var avhengighetene identiske), `bun.lock` `de25240a…ecf608`, `package-lock.json` `d2fe3dbf…3e3639`.

Avvik fra PR-en:
- `package-lock.json` er avstemt på nytt fordi Lovable har `@lovable.dev/vite-tanstack-config` 2.28.0 (PR: 2.27.1).
- Node 24.22.3 ble brukt, ikke 24.14.1 fra `.nvmrc`; den ligger innenfor `engines`. Codex bør gjenta `npm ci` på 24.14.1.
- `packageManager: "npm@11.11.0"` er utelatt. Lovables bygg bruker bun, og virkningen av feltet på publiseringsbygget kan bare prøves ved å publisere. `engines.npm` og `.nvmrc` bærer samme informasjon. Kan legges inn igjen hvis Codex trenger det.
- `--ignore-scripts` ble brukt i begge bevis; installasjonsskript er ikke prøvd.

## 3. Migrasjonsavstemming

### 3.1 Navn og likhet

Lovables `0013`–`0017`, journalen og snapshotene er urørt. Nummer `0018`–`0021` er ledige per nå (journalen slutter på idx 17; databasen har 18 anvendte rader, nyeste `created_at` = `1796127343153` = `0017`). Kontrolleres på nytt rett før kjøring.

| Codex | Lovable | SHA-256 Codex' SQL (uendret innhold) | SHA-256 Lovable-filen (med låsevern, revisjon 2) |
|---|---|---|---|
| `0013_application_packages` | `0018_application_packages` | `e0314d821126ae40ed08db3201dfe575e14a31de437aaf3d101909d8d2cbd3c3` | `a6cc40e3bd95647b035ed49a33b390ab671cb3b7cdddeca51db846df720efe88` |
| `0014_application_package_dialog` | `0019_application_package_dialog` | `0e9a342364734b15c029a8ac36b7ba520f745ab1da6261cf3cd8a2d6abc7ab10` | `2033b53a226e53aed9b50e01b7fc33b3fae37dfab0887a62a2a237fa0f426fc8` |
| `0015_application_package_review_headroom` | `0020_application_package_review_headroom` | `807d14af89883e87cb6d0e40cf067a612c1183b2b697d7e01cac8a3b83a86fc8` | `a855d18a1fd172d14d41bf135f910f1fc2fe404413ce1ba9726a850a3cf32a20` |
| `0016_application_package_fact_selection` | `0021_application_package_fact_selection` | `d6a1c7b9ea873bc818801ef21b48f32c7e73c4906e70076314a898bcb10fa3d2` | `006a5e650078f2259331bb60b458b1c98e4bfb88e2f69abd9f650ea8d17d7b28` |

Revisjon 2 (1. des, etter Codex' kvittering): hver fil har fått et låsevern på elleve linjer øverst. Alt under linjen `-- End of lock guard. Everything below is byte-identical to Codex PR #32.` er byte-identisk med Codex' fil og gir fortsatt hashen i tredje kolonne. Låsevernet er likt i alle fire filer:

```sql
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $guard$ BEGIN
  IF current_setting('lock_timeout') <> '5s' OR current_setting('statement_timeout') <> '1min' THEN
    RAISE EXCEPTION 'application_package_migration_requires_transaction_timeouts';
  END IF;
END $guard$;
```

Filene ligger i `drizzle/pending-application-package/`, ikke i `drizzle/migrations/`. Grunnen er at Lovable ikke kan legge en migrasjon i journalen uten samtidig å kjøre den mot databasen, og databasen er felles for forhåndsvisning og produksjon. Codex' fire snapshotfiler og journalpostene fra PR-en er ikke tatt inn.

### 3.2 Migrasjonsverktøyet – hva som er kjent og ikke

Kjøringen skjer med `lov_database--migration`, én fil per kall, med `name` lik filnavnet uten nummer.

**Oppgitt av verktøyets egen beskrivelse (ikke uavhengig bekreftet):**
- Det oppretter en tom Drizzle-migrasjon med `drizzle-kit`, skriver SQL-en ordrett inn, kjører `drizzle-kit check`, og anvender med Drizzles migrator over en privilegert økt.
- Verktøyet styrer transaksjonen; SQL-en kan ikke inneholde `BEGIN`/`COMMIT`.
- Ved feil rulles migrasjonsfil og journalpost tilbake og ingenting er anvendt.
- Drizzle Kit eier journal og snapshots.
- Drizzle hopper stille over journalposter hvis `when` ikke er større enn nyeste anvendte `created_at`.
- Destruktiv eller bakoverinkompatibel SQL kan stoppe og be brukeren om ja/nei. `0019` har `DROP CONSTRAINT` og kan utløse dette.

**Observert i dette prosjektet:** `0013`–`0017` ble laget med verktøyet. Hver har journalpost med stigende `when`, snapshot med `prevId` lik forrige `id`, og rad i `drizzle.__drizzle_migrations`.

**Bekreftet 2. des 2026 (etter Codex' krav om bevis utover egenkontrollen):**

*a) Kildekoden til migrasjonsmotoren* (`drizzle-orm` 0.45.4, `pg-core/dialect.js` linje 60–71, og `migrator.js`): filen deles på `--> statement-breakpoint`; alle setningene og innsettingen i `drizzle.__drizzle_migrations` kjøres inne i ett og samme `session.transaction(...)`. Motoren har ingen `COMMIT` mellom setninger eller mellom fil og journalrad.

*b) Det faktiske verktøyet mot produksjonsdatabasen, med en fil som feiler med vilje* (`scripts/canary/migration-tool-transaction-probe.sql`, fem setninger med fire skilletegn, kalt `migration_tool_transaction_probe`). Setning 1 setter `SET LOCAL` 5 s/60 s og lagrer transaksjons-ID-en. Setning 3 stopper hvis grensene eller ID-en er endret. Setning 4 oppretter en tom prøvetabell. Setning 5 feiler alltid og melder hva den ser. Svaret fra verktøyet:

```
probe_PASS_one_transaction_across_breakpoints lock=5s stmt=1min first_xid=8613387 now_xid=8613387 probe_table_visible=t
Failed query: (setning 5) … The migration file and journal entry were rolled back, so nothing was applied and no files remain.
```

| Spørsmål | Observert |
|---|---|
| Samme transaksjon på tvers av skilletegnene | Ja: samme transaksjons-ID (8613387) i setning 1 og 5 |
| Tidsgrensene aktive senere i filen | Ja: `lock_timeout` 5 s og `statement_timeout` 60 s lest i setning 5, fire skilletegn etter `SET LOCAL` |
| Tidligere setninger rulles tilbake når en senere feiler | Ja: prøvetabellen var synlig i setning 5 og finnes ikke etterpå (`to_regclass` = tom) |
| Journalrad i databasen ved feil | Ingen: fortsatt 18 rader, nyeste `1796127343153` (`0017`) |
| Fil og journal i prosjektet ved feil | Ingen ny `.sql`, ingen ny snapshot, `_journal.json` har fortsatt 18 poster |
| Pakkeobjekter i produksjon | Fortsatt 0; hashene i 3.1 uendret |

Samme prøvefil kjørt setning for setning uten transaksjon (lokalt) stopper i setning 3 med `probe_FAIL_not_one_transaction lock=0 stmt=0 first_xid=<NULL>`, før prøvetabellen opprettes. Prøven skiller altså de to tilfellene.

*c) Motoren lokalt med de virkelige filene* (`scripts/canary/migration-tool-local-atomicity.ts`, Postgres 17.12, Drizzles migrator 0.45.4, fixturen fra 3.4):

| Lokal prøve | Resultat |
|---|---|
| Fil med tre setninger der den tredje feiler | Feil; tabellene fra setning 1 og 2 finnes ikke; ingen journalrad |
| `0018` (25 setninger) pluss en siste setning som feiler | Feil; 0 pakketabeller, `cv_document_blocks` har uendret 12 kolonner, ingen journalrad |
| `0018` mens en annen økt holder `ACCESS EXCLUSIVE` på `cv_document_blocks` | «canceling statement due to lock timeout» etter 5 026 ms; 0 pakketabeller, ingen journalrad |
| `0018`–`0021`, én fil per kjøring | Alle anvendt; 6 tabeller, én journalrad per fil; `storage` 7, `queue` 5, `fact` 3, `document` 2 PASS (17) |

**Avgrensning og gjenstående usikkerhet:**
- Atomisitet for selve `0018`–`0021` er vist med motoren lokalt (c) og med verktøyet på en prøvefil i produksjon (b), ikke ved å la de virkelige filene feile i produksjon.
- Fil-/journaltilbakerullingen i prosjektet og databasetilbakerullingen er to operasjoner. I prøven stemte begge. Kontrollen etter hver fil beholdes.
- Verktøyet endret `drizzle.config.ts` (`process.env.X` → `process.env["X"]`, samme betydning) og satte ikke den endringen tilbake ved feil. Den er beholdt.
- Motoren kjører alle ventende filer i én transaksjon. Derfor legges og kjøres én fil per kall.
- Standardgrensene i verktøyets økt før `SET LOCAL` er ikke lest. Filene setter dem selv, og prøven viser at de gjelder.

**Egenkontrollen øverst i hver fil** garanterer ikke atomisitet alene. Den viser bare at tidsgrensene gjelder i den setningen der den kjører, og stopper filen før første endring hvis den kjøres uten transaksjon. Garantien for at hele filen kjøres atomisk med tidsgrensene aktive bygger på den verifiserte migrasjonsmotoren (a, c) og verktøyprøven (b). Egenkontrollen beholdes som ekstra vern.

**Kontroll etter hver fil (før neste):** filen finnes med forventet navn og uendret SHA-256; journalpost og snapshot finnes; raden finnes i `drizzle.__drizzle_migrations`; forventede objekter finnes i databasen. Avvik stopper kjøringen.

### 3.3 Avhengigheter, rettigheter og låser (lest fra produksjon, ingen endring)

| Kontroll | Funn |
|---|---|
| Navnekollisjon | Ingen tabeller eller funksjoner med `application_package%` |
| Tabeller SQL-en bruker | `applications`, `documents`, `career_atoms`, `cv_document_blocks`, `cv_document_claims`, `ai.model_profiles`, `ai.model_runs` finnes |
| Kolonner i `ai.model_profiles` / `ai.model_runs` | Alle kolonner SQL-en skriver finnes; `profile_key` er unik (kreves av `ON CONFLICT`) |
| `document_type` | Har `cv` og `søknadsbrev` |
| `career_atoms` | 120 rader, 296 kB; 0 rader bryter den nye regelen |
| `cv_document_blocks` | 0 rader, 64 kB; to nye kolonner med standardverdi |
| Eksisterende pakkeprofiler | 0 |
| Postgres | 17.6 (lokal prøve: 17.12) |

- **Låser:** `0018` tar `ACCESS EXCLUSIVE` på `cv_document_blocks` (tom) for to `ADD COLUMN`. `0019` tar `ACCESS EXCLUSIVE` på `career_atoms` for `DROP`/`ADD CONSTRAINT` og validerer 120 rader. Begge er korte. Nye fremmednøkler tar `SHARE ROW EXCLUSIVE` på `applications`, `documents`, `career_atoms`, `ai.model_runs` og `auth.users` mens tabellene opprettes.
- **Tidsgrenser (godkjent av Codex 1. des, innført):** `lock_timeout` 5 s og `statement_timeout` 60 s først i hver fil, med egenkontroll (3.1 og 3.2). En ventende lås feiler etter 5 sekunder i stedet for å stille seg i kø foran annen trafikk. Nye hasher i 3.1, ny prøve i 3.4.
- **Rettigheter:** alle `application_package_*`-funksjoner har `REVOKE … FROM PUBLIC, anon, authenticated` og `GRANT EXECUTE … TO service_role`. Kontrolleres mot `information_schema.routine_privileges` etter kjøring. RLS per tabell kontrolleres mot `pg_policies`.
- **Fremmednøkkel til `auth.users` (avgjort av Codex 1. des: beholdes):** `0018` har `auth.users(id) ON DELETE CASCADE`. Den gir eierskapsintegritet og opprydding ved kontosletting. SQL-en er uendret.
- **Modell-ID-er:** profilene bruker `claude-haiku-5-5`, `claude-sonnet-5-5` og `claude-opus-5-5`. Aktive profiler i produksjon bruker i dag `claude-haiku-4-5-20251001`, `claude-sonnet-4-6` og `claude-sonnet-5`. Tilgang til de nye ID-ene med prosjektets nøkkel er ikke prøvd.

### 3.4 Prøvekjøring i tom lokal database

Kjørt i sandkassen på en nyopprettet Postgres 17.12 (ikke produksjon, slettet etterpå): roller `anon`/`authenticated`/`service_role` (med `BYPASSRLS` som i Supabase), `auth`-stubb som i Codex' skript, `tests/fixtures/application-package-legacy-schema.sql`, deretter `0018`–`0021`, deretter Codex' fire SQL-tester. Gjentatt 1. des med revisjon 2-filene (hasher i 3.1):

| Prøve | Resultat |
|---|---|
| A. Hver fil i én `BEGIN … COMMIT` | Alle fire anvendt. `storage` 7 PASS, `queue` 5 PASS, `fact` 3 PASS, `document` 2 PASS. 6 tabeller, 15 funksjoner, 12 pakkeprofiler |
| B. Uten transaksjon, setning for setning | Hver fil stopper på egenkontrollen med `application_package_migration_requires_transaction_timeouts`; 0 pakketabeller opprettet |
| B2. `0018` sendt som én samlet spørring (implisitt transaksjon) | Anvendt; 6 tabeller |
| C. Annen økt holder `ACCESS EXCLUSIVE` på `cv_document_blocks` | `0018` avbrytes med «canceling statement due to lock timeout» etter 5 s; 0 pakketabeller opprettet |

Begrensning: fixturen er et skjemautsnitt fra 23. nov og inneholder ikke Lovables `0013`–`0017`. De berører regnskaps-, enhets-, NAV- og adminobjekter og ingen av tabellene over. Codex har testet både revisjon 1 og revisjon 2: revisjon 2-filene bestod Codex' 17 lokale SQL-kontroller 2. des med én transaksjon per fil. `test:package:sql` leser filene fra ventemappen og tar dermed med låsevernet ved neste kjøring.

### 3.5 Sikkerhetskopi og tilbakeføring

- Lovable Cloud tar én automatisk sikkerhetskopi av databasen per døgn og beholder dem i omtrent 14 dager. Det finnes ikke gjenoppretting til et vilkårlig tidspunkt. Lovable kan ikke lese listen; Henrik leser nyeste tidspunkt i More → Database → Manage → Backups rett før kjøring.
- Gjenoppretting ruller hele databasen tilbake, også alt annet som er skrevet etter kopien (NAV-stillinger, regnskap, brukerdata). Den er siste utvei.
- Anbefalt før kjøring: eksport fra More → Database → Manage → Settings → Export data (én per 24 timer).

Tilbakeføring (revidert 1. des etter Codex' tilbakemelding), i denne rekkefølgen:

1. **Slå av funksjonen:** `APPLICATION_PACKAGE_ENABLED` settes av. Inngangene viser da dagens oppførsel (kap. 4).
2. **Stopp arbeideren:** den planlagte køkjøringen slettes eller settes på pause, så ingen nye modellkall eller dokumentjobber starter. Jobber i kø blir liggende.
3. **Data bevares.** Tabeller, pakker, svar, godkjenninger og dokumentversjoner røres ikke. Funksjonen kan slås på igjen uten tap.
4. **Kodefeil** rettes ved ny publisering eller ved å publisere forrige versjon; databasen står.
5. **Feil i selve migreringen** (før funksjonen er tatt i bruk): kontrollen etter hver fil (3.2) avgjør om neste kjøres. En fil som feiler, skal ikke etterlate noe; det kontrolleres, ikke antas.

Sletting av tabeller, funksjoner eller kolonner er ikke normal tilbakeføring etter at funksjonen har vært i bruk. Det gjøres bare som en egen, uttrykkelig beslutning fra Henrik, med eksport først. Kompetanseregelen fra `0019` (`career_atoms_kompetanse_verified_ck`) blir stående; den er en lemping, og å stramme den inn igjen kunne avvise rader som er lagret i mellomtiden.

## 4. Bryteren av: bevart oppførsel

Kontrollert i nettleser som innlogget bruker (bare visning, ingen lagring), 1280 px og 390 px:

| Side | Resultat |
|---|---|
| `/cv-builder` | Dagens «CV-bygger»-side |
| `/cv-builder?type=general&lang=no&translate=true` | «Generer generell norsk CV» med oversettelsesnotat som før |
| `/cv-builder?type=tailored` | «Generer tilpasset CV»; ny stillingsvelger vises ikke |
| `/applications/<id>/pakke` (ny rute) | «Søknadspakken er ikke aktivert i dette miljøet ennå.» |
| `/cover-letters` | Laster; ikke noe pakkekort |
| `/applications/new` | Laster; viser ny tegnteller (uavhengig av bryteren) |

Ikke kontrollert i nettleser: `cv-uploader`-valget «oversett automatisk» (bare lest i koden), `/applications/$id` med ekte søknad, og alt med bryteren på.

## 5. Tester

| Nivå | Hva | Resultat her |
|---|---|---|
| 1 Vanlig | `bun run test` (uten database og modellkall) | 59 filer, 747 tester bestått |
| 1 Vanlig | `test:package:unit` | 11 filer, 81 tester bestått |
| 1 Vanlig | `lint:package` | 108 filer, 0 nye avvik |
| 1 Vanlig | Typesjekk og bygg | rent |
| 1 Vanlig | Deno-tester for `analyze-company` og `regnskap-sync` etter formatering | 21 bestått |
| 2 Lokal integrasjon | Migrasjoner + fire SQL-tester i tom database | bestått (3.4) |
| 2 Lokal integrasjon | `tests/application-package/*` (7 filer, 15 tester) og `tests/browser/` | **ikke kjørt** – krever Codex' miljø (`local-runtime.json`, lokal API, renderer) |
| 3 Betalt modell | Hele modellkontrakten | **ikke kjørt** |
| 4 Produksjon | Avgrensede kontroller, aktivering, røykprøve | **ikke kjørt** |

`bun run test` utelater `tests/application-package/` og `tests/browser/` med vilje; uten det feiler de 15 testene på manglende lokalt miljø.

## 6. Produksjonsavhengigheter

Serverinnstillinger (bare om de finnes): `ANTHROPIC_API_KEY` finnes. `APPLICATION_PACKAGE_RENDERER_URL`, `APPLICATION_PACKAGE_RENDERER_SECRET`, `APPLICATION_PACKAGE_WORKER_BASE_URL`, `APPLICATION_PACKAGE_WORKER_SECRET`, `APPLICATION_PACKAGE_ENABLED` og `APPLICATION_PACKAGE_PREVIEW_MODE` finnes ikke.

- **Renderer:** nødvendig for dokumentgodkjenning (`layout_unverified` er blokkerende), ikke bare nedlasting. Kan ikke kjøre i Lovable-hostingen. Trenger driftssted, HTTPS-adresse som appserveren når, delt hemmelighet, fontmiljø, og en faktisk render-test fra appserveren.
- **Arbeider:** hemmelighet og base-URL (karrierenmin.no) settes ved aktivering. Planlagt køkjøring som sikkerhetsnett opprettes da.
- **Bryter:** `APPLICATION_PACKAGE_ENABLED` forblir av. `APPLICATION_PACKAGE_PREVIEW_MODE` settes ikke.

## 7. Avtalt rekkefølge

Integrer kode (gjort) → ren installasjon (gjort) → migrasjonsavstemming (dette dokumentet) → samlet test i Codex' isolerte miljø → Codex kontrollerer → migrer produksjon → kontroller driftsavhengigheter → aktiver og røykprøv.

## 8. Codex' tilbakemelding 1. des og status

| Punkt | Avgjørelse | Status |
|---|---|---|
| Migrasjonsavstemming | OK på fil- og testnivå. Ventemappen beholdes til kontrollert registrering og kjøring. Database, journal og filer kontrolleres etter hver migrasjon | Kontrollen står i 3.2 |
| Låsegrenser 5/60 s | Ja, forutsatt samme bekreftede transaksjon | Innført; nye hasher (3.1), ny prøve (3.4). Egenkontrollen er ekstra vern, ikke garantien (3.2) |
| Atomisk kjøring med tidsgrenser (Codex 2. des) | Må dokumenteres eller testes med faktisk verktøy; egenkontrollen er ikke bevis; kontroll etter hver fil beholdes | Vist 2. des med kildekode, prøvefil i faktisk verktøy og lokal motorprøve (3.2). Ingenting endret i produksjon |
| Fremmednøkkel til `auth.users` | Beholdes | Uendret |
| Tilbakeføring | Slå av og stopp arbeideren først, data bevart; sletting er ikke normal tilbakeføring | 3.5 revidert |
| 10 000-tegnsgrensen | Klient og server testes og publiseres koordinert | Rekkefølge og kontroll i kap. 1 |
| Betalte tester | Generell CV, norsk søknadspakke, engelsk pakke med revisjon; samlet tak USD 10 | Taket godkjent av Henrik 2. des 2026. Kjøres når databaseendringene er inne og modelltilgangen er bekreftet. Ingen betalte tester startet |

### Sjekkliste før aktivering

Alle fire må være bekreftet før `APPLICATION_PACKAGE_ENABLED` settes på:

1. **Modelltilgang:** `claude-haiku-5-5`, `claude-sonnet-5-5` og `claude-opus-5-5` svarer med prosjektets nøkkel. Ikke prøvd; prøves innenfor kostnadstaket.
2. **Renderer:** HTTPS-adresse som appserveren når, delt hemmelighet satt begge steder, kall uten eller med feil hemmelighet avvises, én faktisk render-test fra appserveren. Adresse og driftssted mangler.
3. **Arbeider:** hemmelighet og base-URL satt, planlagt køkjøring opprettet, én jobb sett gå fra kø til ferdig, og kall uten hemmelighet avvist.
4. **Git-tilkobling:** Project settings → Git viser `Innsiktsdata-AS/mycareer-blank-slate` og «In sync», og Lovables siste commit finnes på GitHub. Sist avlest viste panelet `hvaage/mycareer-blank-slate`.

### Kontroll før produksjonskjøring av `0018`–`0021` (2. des 2026, 11:20 UTC)

| Kontroll | Resultat |
|---|---|
| Andre ventende migrasjoner | Ingen: `_journal.json` har 18 poster (siste `0017`), databasen har 18 rader, nyeste `created_at` `1796127343153` |
| Filhasher i ventemappen | Lik 3.1 for alle fire, både hele filen og Codex-delen under låsevernet |
| Pakkeobjekter i databasen | 0 tabeller, 0 funksjoner |
| Lovable Cloud | Oppe og svarer normalt |
| Sikkerhetskopi | Nyeste: 1. des 2026 23:55:40 UTC, lest av Henrik i Backups-listen 2. des 11:18 UTC (Lovable kan ikke lese listen selv) |

### Produksjonskjøring av `0018`–`0021` (2. des 2026, ca. 11:21–11:25 UTC)

Kjørt med `lov_database--migration`, én fil per kall, SQL ordrett fra ventemappen. Etter hver fil, før neste: filen i `drizzle/migrations/` sammenlignet byte for byte med ventefilen (`cmp`) og mot SHA-256 i 3.1, journalpost, snapshotkjede (`prevId` = forrige `id`), rad i `drizzle.__drizzle_migrations` og forventede objekter. Ingen avvik; ingen fil ble stoppet eller kjørt om igjen.

| Fil | SHA-256 lik 3.1 | Journal `when` = databasens `created_at` | Rader i databasens journal | Kontrollert i databasen |
|---|---|---|---|---|
| `0018_application_packages` | Ja | `1796210492362` | 19 | 6 tabeller, alle med RLS; 4 lesepolicyer; `authenticated` kan lese 4 tabeller og skrive ingen; `anon` ingen; 14 funksjoner; 2 triggere; 9 pakkeprofiler; 2 nye kolonner i `cv_document_blocks` |
| `0019_application_package_dialog` | Ja | `1796210588853` | 20 | Regelen `career_atoms_kompetanse_verified_ck` har brukerbekreftet-leddet og er validert; 120 rader uendret; 15 funksjoner; 10 pakkeprofiler; `confirm_facts` godtar `skill` |
| `0020_application_package_review_headroom` | Ja | `1796210627160` | 21 | `rewrite_v1` og `claim_review_v1` inaktive, `_v2` aktive (8000/12000); 12 pakkeprofiler; 8 andre aktive profiler urørt; `reserve` har grensen 32 |
| `0021_application_package_fact_selection` | Ja | `1796210695805` | 22 | `confirm_facts` har `selectedFactIds`; 15 funksjoner; 12 pakkeprofiler, 10 aktive |

Sluttilstand: `_journal.json` har 22 poster med stigende `when`; snapshot `0018`–`0021` finnes. Alle 15 `application_package_*`-funksjoner kan kjøres av `service_role` og ingen av `anon` eller `authenticated`. 0 pakker og 0 jobber. Ventemappen er tom, og filene ligger i `drizzle/migrations/` med samme navn.

Uendret etter kjøringen: `APPLICATION_PACKAGE_ENABLED` er ikke satt (av), arbeiderens hemmelighet er ikke satt, og det finnes ingen planlagt jobb for pakkearbeideren. Ingenting er publisert, ingen edge-funksjon er deployet og ingen betalte tester er startet.

Ikke kontrollert: funksjonene er ikke kalt (krever aktivering), og Codex' fire SQL-tester er ikke kjørt mot produksjon (de skriver testdata).

### Gjenstår fra Codex/Henrik

1. Ny kjøring av `test:package:sql` med revisjon 2-filene — bestått hos Codex 2. des (17 kontroller, én transaksjon per fil). Codex kvitterte for transaksjonskravet (beviset i 3.2) 2. des 2026.
2. Rendererens adresse og driftssted.
3. Henriks ja til kostnadstaket på USD 10 — mottatt 2. des 2026.
4. Hva Git-panelet viser.

## 9. Status 2. des 2026 etter Codex' kvittering for 0018–0021

Codex har kontrollert produksjonsdatabasen og migrasjonsfilene uten avvik; migrering 0018–0021 er kvittert som fullført. Funksjonen forblir avslått.

### 9.1 Git-tilkobling (kontrollert med lesing av GitHubs åpne API, 2. des ca. 11:45 UTC)

- `hvaage/mycareer-blank-slate` videresender (301) til `Innsiktsdata-AS/mycareer-blank-slate`. Det er samme lager, flyttet til organisasjonen; det gamle navnet i Git-panelet peker altså ikke på et annet lager.
- GitHub `main` står på `32d1d700` (PR #32), sist mottatt 1. des 14:53 UTC. Grenen `codex/soknadspakke-dialog-v3-2026-11-24` (`dbef2f53`) finnes der.
- Lovables `main` står på `74d9e1fb` og har 19 commits etter felles punkt `8cb5f680` som ikke finnes på GitHub. Ingen Lovable-commit har nådd GitHub etter delingen.
- Følge: historikkene er delt. Lovable har innholdet fra PR #32 (integrert som egne commits), men ikke flettecommiten; GitHub mangler alt Lovable har gjort siden. Synk virker ikke i praksis, uansett hva panelet viser.
- Ikke kontrollert: hva Git-panelet viser nå, og om plattformen forsøker og får avslag. Dette kan ikke leses herfra.
- Ikke gjort: ingen push, reset eller fletting. Hvilken side som skal være fasit må avgjøres før noen retter delingen; Lovables `main` er den eneste som inneholder både PR #32 og de nyere endringene.

### 9.2 Hva rendereren krever av driftsstedet (lest fra `scripts/application-package-renderer.mjs`)

- Vanlig Node-prosess som lever hele tiden, med LibreOffice (`APPLICATION_PACKAGE_SOFFICE`) og `pdfinfo` fra Poppler (`APPLICATION_PACKAGE_PDFINFO`) installert, pluss skriftene dokumentmalene bruker.
- Lytter bare på `127.0.0.1` uten kryptering. I drift må den stå bak en HTTPS-terminering (omvendt proxy) på samme maskin, eller lytteadressen må endres.
- Krever `x-renderer-secret`; alt annet får 401. Bare `POST /render`, høyst 2 samtidige, inntil 1,5 MB dokument, 45 s tidsgrense.
- Lagrer ikke dokumenter: arbeidsmappen slettes etter hvert kall. Innholdet er likevel CV og søknadsbrev (personopplysninger), så driftsstedet bør ligge i EU/EØS og dekkes av databehandleravtale.
- `TMPDIR` er hardkodet til `/private/tmp`, som bare finnes på macOS. Må gjøres konfigurerbar og prøves før Linux-drift. Ikke endret her.
- Kan ikke kjøre i Lovables hosting eller i en edge-funksjon (trenger LibreOffice som systemprogram).

### 9.3 Avgjørelser og advarsel 2. des 2026

- Renderer: Henrik har bestemt at Codex velger driftssted og setter den opp. Lovable legger inn `APPLICATION_PACKAGE_RENDERER_URL` og `APPLICATION_PACKAGE_RENDERER_SECRET` når Codex oppgir HTTPS-adresse og hemmelighet, og kjører så render-prøven fra appserveren. Kravene står i 9.2.
- Git, advarsel: ved delt historikk skal Lovable normalt legge sitt arbeid på en gren `lovable-sync` (eller `lovable-sync-<tidspunkt>`) på GitHub. Ingen slik gren fantes på GitHub ved kontrollen i 9.1. Neste push til `main` på GitHub kan erstatte Lovables versjon med GitHubs, altså fjerne de nyere Lovable-endringene fra prosjektet. **Ingen bør pushe til GitHub `main` før delingen er løst.** Riktig løsning er å flette Lovables arbeid inn i `main` på GitHub; det forutsetter at arbeidet først finnes der (en `lovable-sync*`-gren eller en kopi hentet fra Lovable).
- Git, avgjørelse: Henrik har bestemt at Codex avgjør metode og fletter. Lovable rører ikke historikken. Lovables arbeid etter `8cb5f680` leveres til Codex som samlet endringsfil (`lovable-main-etter-8cb5f680.patch`, uten commit-historikk), siden det ikke finnes noen `lovable-sync*`-gren på GitHub. Alternativt kan hele koden lastes ned fra Prosjektinnstillinger → Git → Last ned kodebase.

## 11. Arbeiderstart, sikkerhetsnett og driftskontroll (2. des 2026)

Gjort med `APPLICATION_PACKAGE_ENABLED` av og `APPLICATION_PACKAGE_PREVIEW_MODE` usatt. Ingen migrasjoner, ingen modellkall.

### 11.1 Arbeiderstart og videreføring

- Fjernet: videre-kallet til egen adresse (`worker-kick.server.ts`, `APPLICATION_PACKAGE_WORKER_BASE_URL`) og bruken av `EdgeRuntime.waitUntil`, som ikke finnes i appserverens Cloudflare-runtime.
- Hovedvei: pakkesiden kaller `packageAdvance` (innlogget bruker). Ett steg per kall, og forespørselen holdes åpen til steget er ferdig. Kravet (`application_package_claim`) avgrenses til både pakke og bruker. Lease (5 min), fence og forsøksgrensen i databasen er uendret.
- Ekstra vern: `keepAlive` registrerer steget med `waitUntil` fra `cloudflare:workers`, slik at det får fullføre i inntil ca. 30 sekunder om klienten kobler fra.
- Sikkerhetsnett: `/api/public/jobs/application-package`, autentisert med den administrerte cron-hemmeligheten. Den tar bare køet arbeid eldre enn to minutter eller arbeid med utløpt lease, og gjør ingenting (ingen databasekontakt) når bryteren er av.
- `/api/internal/application-package-worker` er beholdt som hemmelighetsbeskyttet driftsinngang (ett steg, åpen forespørsel).
- Kjent begrensning: et steg som varer lenger enn ca. 30 sekunder etter at klienten har koblet fra (lukket side, eller planleggerens korte tidsgrense), kan bli avbrutt. Det bruker da ett av to forsøk og tas opp igjen etter lease-utløp. Ikke målt på publisert server med ekte modellkall.

### 11.2 Funn: dokumentklienten virket ikke i Cloudflare-runtimen

`renderPackageLayout` brukte `redirect: "error"`. Runtimen avviser den verdien, så hvert kall feilet før det nådde rendereren (virket bare på Node). Rettet til `redirect: "manual"`; et 3xx-svar stoppes fortsatt av `response.ok`.

### 11.3 Driftskontroll (preflight)

`POST /api/internal/application-package-preflight` med `x-worker-secret: APPLICATION_PACKAGE_WORKER_SECRET`. Faste, syntetiske CV- og brevdokumenter sendes gjennom `renderPackageLayout`. Ingen forespørselsdata leses, ingen modellkall, ingen databasekontakt. Svaret har bare sidetall, faste feilkoder og om bakgrunnsvernet finnes. Uten konfigurert hemmelighet: 503. Manglende eller feil hemmelighet: 401. GET: 405.

`APPLICATION_PACKAGE_WORKER_SECRET` er generert i Lovable (64 tegn) og vises aldri.

### 11.4 Bevis

| Kontroll | Miljø | Resultat |
| --- | --- | --- |
| Preflight uten/feil hemmelighet | Produksjonsbygg i workerd (lokalt) | 401 / 401 |
| Preflight med riktig hemmelighet | Produksjonsbygg i workerd (lokalt), ekte renderer | 200, CV 1 side, brev 1 side, `backgroundSupported: true` |
| Samme før rettelsen i 11.2 | Produksjonsbygg i workerd (lokalt) | 502 `package_renderer_unavailable` |
| Arbeider med bryter av | Produksjonsbygg i workerd (lokalt) | 503 `worker_not_configured` |
| `bun run test` | Arbeidsmiljø | 753 tester bestått |
| `generate-cover-letter` | Lovable Cloud | Deployet; uten innlogging 401. 10 000-grensen og `allow_truncated_input` er dekket av enhetstestene; ekte 422-svar er ikke prøvd fordi det krever innlogget bruker |

### 11.5 Publisert appserver (2. des 2026, ca. 18:55 UTC, commit `ddcf3862`)

Publisert til karrierenmin.no med bryteren av.

| Kontroll | Resultat |
| --- | --- |
| Preflight GET | 405 |
| Preflight uten / med feil hemmelighet | 401 / 401 |
| Preflight med riktig hemmelighet, 7 kjøringer | 6 bestått (CV 1 side, brev 1 side, 2–4 s). Første kjøring: CV bestått, brev `package_renderer_unavailable` |
| `backgroundSupported` | `true` |
| Arbeider med bryter av | 503 `worker_not_configured` |
| Sikkerhetsnett uten cron-hemmelighet | 401 |

Den ene brevfeilen i første kjøring er ikke forklart; rendererens logg rundt tidspunktet bør kontrolleres av Codex.

Planlagt jobb `application-package-safety-net-5min` (`*/5 * * * *` → `/api/public/jobs/application-package`) er opprettet. Med bryteren av svarer den `disabled` uten databasekontakt.
