# Anbefalinger som kilde i /forslag/ai

Erstatter forrige plan (søknadspakken, i git-historikken). Ingenting er endret ennå. Punktnumrene følger instruksen.

## Kontrollert status (lest 20. des 2026, kun lesing)

| Forhold | Funn |
|---|---|
| Forslag fra attest | 32 dokumenter, én bruker. Venter: 31 resultatforslag (i 17 dokumenter) og 115 kompetansehint (i 32). Ett av hver er allerede godkjent. 15 dokumenter har ingen ventende resultatforslag. |
| Godkjenn på hint | `career_material_approve_proposal` setter bare status for `suggest_evidence`; ingen oppføring og ingen kildekobling lages. |
| Avventer-listen | Henter høyst 80 forslag. Med 146 ventende fra anbefalinger er listen avkortet i dag. |
| Tallregelen | Håndheves bare i analysen. Godkjenningen kontrollerer ikke tall i redigert tekst. |
| `attestation` | Ingen databaseregel setter den på `career_atoms`. Alle 120 aktive oppføringer har tom verdi, også den ene fra karrieremateriale. |
| Kompetansekravet | `career_atoms_kompetanse_verified_ck` gjelder bare `confidence = 'verified'`. Godkjenningen lagrer `inferred`, så regelen holder både med og uten støttende resultat. |
| Tilgang | Begge funksjonene kan bare kjøres av tjenesterollen. Forslag, inntak, kildekoblinger og anbefalinger har eier-lesing. |
| `career_material_create` | Tillater bare kanal `paste`/`email` og tre kildekontekster. Inntaket har ingen kolonne for LinkedIn-rad eller forfatterens tittel. |
| LinkedIn-anbefalinger | Mottatt med tekst: 32 synlige, 2 skjulte. Alle har tittel på forfatteren. |
| De 32 manuelle | Teksten er ikke lik LinkedIn-teksten (ca. 65 tegn ekstra), men inneholder den. 31 av 32 synlige er dekket, én synlig er ikke lagt inn, og én skjult er lagt inn. |
| Navnetreff | 31 titler treffer nøyaktig én mottatt anbefaling, én treffer to. |
| Migrasjoner | 25 kjørt (0000–0024). `0025_km02a_email_security` står i journalen, men er ikke kjørt. |

## Avvik fra instruksen som følger av funnene

- Avkortingen på 80 må løses, ellers kan ikke gruppene vises komplett.
- Duplikatvern kan ikke bygge på lik tekst alene. Regelen blir: LinkedIn-teksten finnes i et eksisterende attest-inntak for samme bruker etter normalisering. Forfatternavnet brukes som tilleggskontroll, ikke som krav (ett navn avviker).
- Knappen i punkt 8 vil for testbrukeren gi ett nytt inntak (den ene synlige som mangler) og dermed ett modellkall. Ingen av de 32 eksisterende får nytt inntak.

## Leveranse

### 1. Gruppering per anbefaling
- Egen seksjon «Anbefalinger (antall)» i Avventer, med egen henting uten taket på 80. Andre forslag vises som før, uten anbefalingene.
- Hode per kildedokument: navn uten prefikset, tittel når den er lagret på inntaket eller navnet treffer nøyaktig én mottatt anbefaling, ellers bare navn. Originalteksten vises sammenfoldet til 4 linjer med «Vis hele», utdragene markert, «Åpne originalen» og «N forslag venter».

### 2. Resultatforslag
- Redigerbart felt med forslaget, ordrett utdrag, linjen «Lagres i profilen som resultat: «tekst». Kilde: anbefaling fra Navn.», knappene «Lagre i profilen» og «Ikke relevant».
- Tall som ikke står i utdraget gir melding ved feltet og stopper lagringen, både i skjermen og i databasen.

### 3. Kompetansehint
- «Godkjenn» fjernes. Redigerbart kompetansenavn, utdrag, «Legg til som kompetanse» og «Ikke relevant».
- Lagring gir en kompetanseoppføring med brukerens tekst og anbefalingen som kilde. Lagrede resultater fra samme anbefaling er forhåndsvalgt som støtte og kan velges bort.
- Analysen lager fortsatt aldri kompetanse fra attester.

### 4. Rolle
- Valgfritt felt «Gjelder rollen» med brukerens aktive roller. Serveren avviser rolle som ikke er brukerens egen eller ikke er aktiv.

### 5. Databasefunksjonen
- `career_material_approve_proposal` utvides med `p_convert_to_atom_type`, `p_evidence_atom_ids` og `p_parent_atom_id`, alle med standard `NULL`. Gammel signatur fjernes i samme migrasjon, og bare tjenesterollen får kjøre den nye.
- Nye avvisninger: omgjøring på annet enn kompetansehint, støtte som ikke er brukerens egne aktive resultater, rolle som ikke er brukerens egen aktive rolle, tall utenfor utdraget.
- Låst rad, idempotens, eierkontroll og kildekobling beholdes uendret.

### 5b. `attestation` (trenger eget ja)
Ingen regel setter verdien i dag. Forslag: funksjonen setter `bekreftet_tredjepart` på resultater lagret fra en anbefaling. Kompetanse får ingen egen verdi, siden den belegges gjennom resultatene. Følger:
- De to skjermene som viser merkelappen «Bekreftet av tredjepart» får teksten «Omtalt av en annen person», siden ordet «bekreftet» ikke skal brukes.
- Oversiktstallet for attesterte oppføringer på dashbordet begynner å telle disse.
- Uten ja merkes oppføringene bare med `basis: tredjepartsutsagn` og kildekoblingen, og resten av planen er uendret.

### 6. Massehandling
- «Ikke relevant for alle gjenstående» per gruppe, med bekreftelsesdialog. Ingen «Lagre alle», og ingen avkrysning for massegodkjenning på anbefalinger.

### 7. Tekster
- Bokmål, uten «verifisert», «bekreftet» og «kvalitetssikret». «KI-forslag» på modellens tekst. Én setning per kort om hva lagring gjør. «Trygghet: lavere» byttes for anbefalinger med teksten fra instruksen.

### 8. LinkedIn-importen
- Importkortet viser «Bruk anbefalingene som kilde (N)» etter fullført import når det finnes mottatte, synlige anbefalinger med tekst. Dialogen lister navn og tittel, skjulte i egen liste som velges én for én. Ingenting sendes før brukeren trykker.
- Hver valgt anbefaling blir et inntak av typen attest med tittelen «LinkedIn-anbefaling fra Navn», behandlet av den vanlige bakgrunnsarbeideren.
- Inntaket lagrer LinkedIn-raden og forfatterens navn og tittel.
- Duplikatvern som beskrevet over, også ved ny import av samme fil. Dagsgrensen på 40 inntak gjelder; overskytende meldes og kan sendes neste dag.
- Meldingen i kildegjennomgangen og `docs/linkedin-import-contract-v1.md` oppdateres med den nye regelen.

## Rekkefølge

1. Migrasjonsfil `0026` med låsevern, pluss tester mot en isolert lokal database.
2. Serverfunksjoner og skjermer.
3. Verifikasjon punkt 1–3 og 6 lokalt; punkt 4 i preview på din konto, bare visning.
4. Diff til Codex. Migrasjonen kjøres i produksjon etter 0025, av Prod, med mindre du ber meg kjøre den.
5. Etter migrasjonen: tilbakelesing av signatur og rettigheter, deretter punkt 5 (knappen) og publisering når du sier fra.

Preview bruker samme database som den publiserte siden. Fram til migrasjonen er kjørt vil lagring fra de nye kortene feile i preview. Den publiserte siden berøres ikke før publisering.

## Tekniske detaljer

- Migrasjon `0026_career_material_recommendation_sources.sql`:
  - `DROP FUNCTION` gammel signatur og `CREATE` ny i samme transaksjon; `REVOKE` fra `public`, `anon`, `authenticated`; `GRANT` til `service_role`.
  - Omgjøring: `atom_kind 'evidens'`, `atom_type 'skill'`, `confidence 'inferred'`, `user_confirmed true`, `source_type 'career_material'`, `structured_data.basis 'tredjepartsutsagn'`, `evidence_atom_ids` fra validert liste eller tom.
  - Talltokens som i `numberTokens` (`\d+(?:[.,]\d+)*` uten skilletegn) sammenlignes med `source_quote`.
  - Nye statuser: `convert_not_allowed`, `evidence_not_found`, `parent_not_found`, `unsupported_number`.
  - `career_material_intakes`: kanal `linkedin` i sjekken, nye kolonner `linkedin_staging_record_id uuid`, `author_name text`, `author_headline text` (uten fremmednøkkel, siden importrader kan ryddes). `documents.source_context` får `career_material_linkedin`.
  - `career_material_create` får tilsvarende valgfrie parametre med standard `NULL`.
  - Ingen eksisterende forslag endres.
- `src/lib/career-material/career-material.functions.ts`: `approveSchema` og kallet utvides; nye parametre sendes som eksplisitt `null`. Tallkontroll med `numbersSupported` før kallet.
- Rene hjelpefunksjoner (`normalizeForMatch`, `numberTokens`, `numbersSupported`) flyttes til en delt fil og reeksporteres fra `analysis.server.ts`, uten endret oppførsel, slik at skjermen kan markere utdrag.
- Nye filer: `src/components/review/recommendation-group.tsx`, `src/lib/queries/recommendation-proposals.ts`, `src/lib/linkedin/recommendation-sources.functions.ts` (+ `.server.ts`), `src/components/linkedin/recommendation-source-dialog.tsx`.
- Endres: `atom-review-page.tsx`, `atom-review-proposal-copy.ts`, `linkedin-import-card.tsx`, `engine.server.ts` (bare meldingsteksten), `store.server.ts`, de to merkelappfilene ved ja på 5b, `AGENTS.md` (regel om brukerlagret kompetanse fra attest).
- Tester: enhetstester for gruppering, tallregel, utvalg og duplikatvern; SQL-tester for de tre lagringstilfellene, dobbeltkall, de tre avvisningene og bruker B mot bruker A; nettlesertest for de to gruppene.
- Kontrolleres først i bygget: at `getApprovedCareerFacts` tar med en brukerlagret kompetanse uten støttende resultat.

## Sluttrapport

Punktvis mot nummereringen, med forventet og observert resultat, avvik og tolkninger, avsluttet med GO eller BLOCKED.
