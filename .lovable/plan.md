# Søknadspakken: integrasjon av PR #32, migrasjonsavstemming og frontend

Erstatter frontendplan v3 (ligger i git-historikken). Ingenting er endret ennå. Dette er kontrollert i denne runden:

## Kontrollert status nå

| Forhold | Funn |
|---|---|
| Lovable-koden | Står på `c17070bf`. Ingen `src/components/application-package/`, `src/lib/application-package/` eller `/applications/$id/pakke`. |
| GitHub `Innsiktsdata-AS/mycareer-blank-slate` | PR #32 er flettet (`32d1d700`, siste rettelse `dbef2f53`). 123 filer, 105 nye. |
| Synk Lovable ↔ GitHub | Brutt siden 23. nov. GitHub `main` mangler de 8 nyeste Lovable-endringene (regnskap, arbeidsgiversøk, sjeldnere jobber, NAV i bunker, adminstatistikk). Lovable mangler PR #32. De to har altså gått hver sin vei fra `8cb5f680`. |
| Overlapp | Bare 7 filer er endret på begge sider: `AGENTS.md`, `package.json`, migrasjonsjournalen og fire snapshot-filer (0013–0016). Ingen overlapp i appkode. |
| Databasen | Ingen `application_package*`-tabeller eller -funksjoner. `cv_document_blocks` mangler `package_requirement_ids` og `user_locked`. `career_atoms_kompetanse_verified_ck` er den gamle regelen. Ingenting fra PR-en er kjørt. |
| Serverinnstillinger | `ANTHROPIC_API_KEY`: finnes. `APPLICATION_PACKAGE_RENDERER_URL`, `…_RENDERER_SECRET`, `…_WORKER_BASE_URL`, `…_WORKER_SECRET`: finnes ikke. `APPLICATION_PACKAGE_ENABLED` og `…_PREVIEW_MODE`: finnes ikke (tolkes som avslått). |
| Kodelageret er offentlig | GitHub melder `private: false`. Alle kan lese koden og driftsdokumentene. Bør avklares uavhengig av resten. |

Ikke kontrollert: Git-panelets status (jeg har ikke innsyn), og om `ai.model_profiles` finnes i databasen (migrasjon 0015 skriver dit; lesetilgangen min nådde ikke det skjemaet).

## Steg 1 – Samordne kodehistorikken

1. Hente PR #32 fra den flettede commiten og legge de 105 nye filene og 11 av de 18 endrede filene inn oppå gjeldende Lovable-kode, fil for fil. Ingen hard reset, ingen erstatning av prosjektet.
2. De 7 overlappende filene flettes for hånd:
   - `AGENTS.md`: Codex' tre nye regler legges til, alle Lovable-reglene beholdes. Filen er nær størrelsesgrensen, så Codex' regler kortes ned uten å endre meningen.
   - `package.json`: testskriptene og `@playwright/test` tas med. `packageManager: npm`, `engines` og `package-lock.json`-endringene tas ikke med, fordi prosjektet her bygges med bun.
   - Journal og snapshots: se steg 2.
3. Prosjektminnet oppdateres med Henriks vedtak: brukerbekreftelse er nok for kompetanse; resultatbelegg kreves bare for automatisk utledet kompetanse.
4. Hele testsamlingen (687 i dag) pluss Codex' pakketester kjøres, og bygget må være rent.

**Manuell handling hos Henrik (jeg kan ikke gjøre den):** Åpne Project settings → Git og meld tilbake hvilket kodelager og hvilken status som vises. Inntil det er avklart må Codex ikke pushe mer til `main`. Grunnen er at når synken våkner med ulik historikk på de to sidene, erstatter GitHub-versjonen Lovable-versjonen, og de 8 nyeste endringene her ville blitt skjøvet ut til en `lovable-sync`-gren. Riktig vei etter steg 1 er at Codex fletter den nyeste `lovable-sync*`-grenen inn i `main` på GitHub, slik at begge sider blir like.

## Steg 2 – Migrasjonsavstemming (stopper for Codex før kjøring)

Lovables 0013–0017 og journalen beholdes urørt. Søknadspakkens fire filer får nye numre:

| Codex (PR #32) | Nytt nummer | Innhold |
|---|---|---|
| `0013_application_packages` | `0018` | 6 tabeller, kø/lease/kvittering-funksjoner, 2 nye kolonner på `cv_document_blocks` |
| `0014_application_package_dialog` | `0019` | Lemper `career_atoms_kompetanse_verified_ck` for brukerbekreftet kompetanse; dialogfunksjoner |
| `0015_application_package_review_headroom` | `0020` | Nye modellprofiler (v2) i `ai.model_profiles`, romsligere kallgrense innenfor samme dollartak |
| `0016_application_package_fact_selection` | `0021` | Fravalg av fakta bevares; oppdaterte funksjoner |

- Journal og snapshot-kjede lages av migrasjonsverktøyet, ikke kopiert fra PR-en. Tidsstemplene blir stigende og senere enn `0017` (`1796127343153`); tre av Codex' fire tidsstempler er eldre enn det og ville blitt hoppet over stille.
- SQL-en kjøres ordrett. Avstemmingen til Codex inneholder: gammelt → nytt navn, SHA-256 av hver SQL-fil før og etter (skal være like), forventede tabeller/funksjoner/rettigheter, og en forhåndssjekk av at `ai.model_profiles` finnes og at ingen eksisterende `career_atoms`-rad bryter den nye regelen.
- 0019 fjerner og gjeninnfører en regel på en tabell med ekte data. Den kan be om din godkjenning når den kjøres.
- **Stopp:** Jeg kjører ingen av de fire før Codex har kvittert avstemmingen. Databasen er felles for forhåndsvisning og karrierenmin.no, så en kjøring er en produksjonskjøring.
- Etter kjøring: Codex' fire SQL-kontroller (`scripts/canary/application-package-*-tests.sql`) kjøres med syntetiske data og ryddes.

## Steg 3 – Frontend

PR-en har allerede skjermene og inngangene (`app-sidebar`, `cv-builder`, `cover-letters`, `applications/new`, `applications/$id`, `$id_.pakke`). Jeg bygger ikke nytt ved siden av, men kontrollerer og retter mot kravene:

- Fem faser i fast rekkefølge: Grunnlag → Treff og spørsmål → CV → Vurdering → Søknadsbrev.
- Ett spørsmål om gangen, serverkvittert lagring, gjenåpning på riktig sted, én konkret neste handling.
- Tre separate beslutninger: bekrefte profilfakta, velge formulering, godkjenne dokumentversjon. Senere fravalg respekteres.
- Dokumentasjon vises som frivillig støtte, aldri som sperre eller «uverifisert».
- Norsk grensesnitt; dokumentspråk norsk/engelsk etter valg.
- Uavklarte forhold og manglende kvalifikasjoner med nøytral bakgrunn; rødt bare for feil som må rettes.
- PDF og bilde vises bare når serveren melder at de finnes.
- Generell CV, stillingstilpasset CV og søknadsbrev med stillingskontekst peker til samme arbeidsflyt; frittstående brev beholder sitt formål.
- Mobil (390 px) og desktop kontrolleres i nettleser.

Bare eksisterende `contract.ts`, `package.functions.ts` og `dialog-readiness.ts` brukes. Ingen nye API-er eller typer.

## Steg 4 – Produksjonsavhengigheter

- `APPLICATION_PACKAGE_ENABLED` forblir avslått og `APPLICATION_PACKAGE_PREVIEW_MODE` settes ikke. Med bryteren av svarer både arbeidsflyten og bakgrunnsarbeideren «ikke konfigurert».
- **Word-renderer:** `scripts/application-package-renderer.mjs` trenger LibreOffice og pdfinfo. Det kan ikke kjøre i Lovable-hostingen, så tjenesten må driftes et annet sted (av Codex/Innsiktsdata). Når adressen og nøkkelen finnes, ber jeg om dem via sikker hemmelighetslagring. Uten renderer: ingen Word-nedlasting, og eksport skjules.
- **Arbeiderhemmelighet og base-URL:** hemmeligheten genereres her; base-URL settes til karrierenmin.no, aldri en lokal adresse.
- **Periodisk køkjøring:** planlagt jobb mot `/api/internal/application-package-worker` som sikkerhetsnett (forslag: hvert 5. minutt), med direkte start fra brukerens handling som hovedvei, i tråd med regelen for planlagte jobber. Opprettes først ved aktivering.
- **Modelltilgang:** profilene bruker `claude-haiku-5-5`, `claude-sonnet-5-5` og `claude-opus-5-5` med `ANTHROPIC_API_KEY`. Tilgang til hver modell verifiseres med ett lite kall før aktivering.

## Steg 5 – Verifisering og overlevering

Med syntetiske brukere, aldri Henriks fakta eller dokumenter: mobil, innlogging, lagring og gjenåpning, faktabekreftelse og fravalg, språkvalg, låste avsnitt, CV-godkjenning, valgfritt søknadsbrev. Faktisk Word-nedlasting kan først testes når rendereren finnes. Testdata ryddes.

Rapporten skiller fire nivåer per punkt: implementert, testet, publisert, verifisert aktivt. Den inneholder commit, endrede filer, migrasjonsavstemmingen, driftsavhengigheter og faktiske testresultater.

## Rekkefølge og stoppunkter

```text
Steg 1 kode inn  ->  Steg 2 avstemming  ==STOPP: Codex kvitterer==>  kjør 0018-0021
      ->  Steg 3 frontend  ->  Steg 5 test med bryter av der mulig
      ==STOPP: renderer + hemmeligheter + autentisert gjennomløp med Codex==>  aktivering
```

Publisering skjer bare når du ber om det. Koden kan publiseres med bryteren av uten at brukere ser søknadspakken.

## Åpne punkter

1. Hvem drifter Word-rendereren, og på hvilken adresse?
2. Hva viser Git-panelet (kodelager og status)?
3. Skal kodelageret på GitHub være offentlig?

## Tekniske detaljer

- Import: `codeload.github.com/…/tar.gz/32d1d700` pakkes ut i `/tmp`, og filene kopieres inn etter fillisten fra PR-en. `.git` berøres ikke. `routeTree.gen.ts` lages av bygget, ikke kopiert.
- Rene PR-endringer (ingen Lovable-endring siden `8cb5f680`): `app-sidebar.tsx`, `cv-upload-flow.tsx`, `cv-uploader.tsx`, `ai-model/types.ts`, `career-facts/approved-facts.ts`, `career-facts.functions.ts`, de fire rutefilene, `_shared/claude/client.ts`, `generate-cover-letter/index.ts`. Edge-funksjonen `generate-cover-letter` må deployes på nytt.
- Migrasjoner kjøres med `lov_database--migration`, én per fil, i rekkefølge; ingen håndredigering av journal eller snapshots.
- `/api/internal/application-package-worker` krever `x-worker-secret` (tidskonstant sammenligning) og svarer 503 når bryteren er av; samme mønster som de tre eksisterende interne arbeiderne.
- Tester kjøres med maks to arbeidere for å ikke presse sandkassens minne.
