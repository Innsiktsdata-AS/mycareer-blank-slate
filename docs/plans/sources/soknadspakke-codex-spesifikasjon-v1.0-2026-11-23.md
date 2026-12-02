# Søknadspakke i karrierenmin.no — spesifikasjon for Codex

Versjon 1.0, 23.11.2026. Eier: Henrik Vaage.
Kilde for domenereglene: skillen `soknadspakke-no` v1.2 (ordrett i vedlegg A).
Repo: `hvaage/mycareer-blank-slate`.

## 1. Formål

Bygg søknadspakken som en funksjon i karrierenmin.no. Brukeren limer inn en stillingsannonse og får en jobbtilpasset CV (Word), en kritisk vurdering og et søknadsbrev. Pakken skal få rekruttereren til å ville ha et intervju.

To prinsipper styrer alt, og kan ikke fravikes:

1. Evidens først. Alt i CV og brev skal kunne spores til godkjente karrierefakta, til brukerens svar i pakken eller til noe brukeren har bekreftet. Systemet finner aldri opp erfaring, tall, titler, datoer eller resultater.
2. Ett ærend. CV-en velger og vinkler. Brevet åpner en dør. Ingen av dem prøver å bevise alt.

Hele funksjonaliteten i skillen skal ivaretas. Kapittel 5 kobler hvert steg i skillen til produktkrav. Kapittel 7 gjør domenereglene normative. Ved tvil om ordlyd, lister eller grenser gjelder vedlegg A, med de unntakene som står i kapittel 3.

## 2. Arbeidsform for Codex

1. Start med en inspeksjon (fase 0) uten kodeendringer. Verifiser alle antakelser i kapittel 4 mot koden og databasen. Lever en kort rapport: hva som stemmer, hva som avviker, og forslag til justert datamodell.
2. Bygg i fasene i kapittel 12. Ikke start neste fase før forrige er verifisert og godkjent.
3. Følg `AGENTS.md`. Reglene der går foran denne spesifikasjonen ved konflikt. Si fra om konflikten i rapporten.
4. Gjenbruk eksisterende moduler fremfor å lage parallelle løsninger. Lag ikke et nytt evidensgrunnlag ved siden av `career_atoms`.
5. Ingen modellnavn hardkodes. Bruk felles modelloppsett i `supabase/functions/_shared/ai-model`.
6. Alle modellsvar valideres mot skjema (Zod) før de lagres eller vises. Ugyldig svar gir feilstatus, ikke delvis lagring.
7. Rapporter per fase: endrede filer, migrasjoner, tester som er kjørt, og hva som ikke er verifisert.

## 3. Avklarte avvik mellom skill og produkt

Skillen er skrevet for en samtale med Claude. I produktet gjelder disse presiseringene:

| Tema | Skillen | Produktet |
|---|---|---|
| Faktagrunnlag | `verified` og `imported` kan brukes som fakta | Kun fakta som `getApprovedCareerFacts` returnerer. Importerte, ubekreftede fakta blir bekreftelsesspørsmål i sparringen (F4). |
| Kontaktfelt | Hentes fra CV-en | Hentes fra profildata. Modellen genererer aldri kontaktfelt (jf. `generation/contract.ts`). |
| Datokonflikter | Spør brukeren | Bruk eksisterende konflikthåndtering (`unresolved_conflicts` i readiness). Uløste konflikter som berører valgte roller blir spørsmål i F4. |
| Visuell sjekk | LibreOffice til PDF og bilder | Ikke tilgjengelig i Cloudflare Workers. Erstattes av deterministiske layoutkontroller og forhåndsvisning (se F6 og beslutning B1). |
| Bildeuttrekk fra PDF | `pdfimages` | Ikke tilgjengelig. Uttrekk fra DOCX. For PDF eller ved feil ber appen om eget bilde. |
| Samtale | Fritt språk | Strukturerte skjermer med flervalg og fritekst. Samme innhold og samme rekkefølge. |

## 4. Eksisterende grunnlag i repoet

Lest i `main` 23.11.2026. Codex skal verifisere hvert punkt i fase 0.

| Område | Plassering | Bruk i pakken |
|---|---|---|
| Godkjente fakta | `src/lib/career-facts/approved-facts.ts`, `getApprovedCareerFacts` | Eneste kilde til fakta for alle generatorer |
| Evidensatomer | `career_atoms`, `cv_parse_candidates`, `career_atom_sources` | Evidensgraf. Måltall fra sparringen skrives hit. |
| CV-generering | `supabase/functions/_shared/cv-skills/generation/` (`contract.ts`, `runner.ts`, `start-service.ts`, `claim-accounting.ts`), tabellene `cv_generation_jobs`, `cv_document_blocks`, `cv_document_claims` | Utvides med tilpasset modus. Stegene `prepare_snapshot` til `finalize_for_review` finnes. |
| Kontrakt frontend og backend | `supabase/functions/_shared/cv-skills/contract.ts`, generert til `src/lib/cv-skills-contract.ts` | Readiness, claim-verifikasjon, evidensstatus |
| CV-skiller (leverandørkode) | `supabase/functions/_shared/cv-skills/vendor/` (cv-ats-rules-no, cv-hallucination-guard, cv-quality-no, cv-evidence-graph, cv-atom-language-no), manifest i `docs/cv-skills/vendor-manifest.md` | ATS-, GDPR-, språk- og faktakontroll. Endres ikke uten nytt manifest. |
| Claim-attestering | `cv_claim_attestations`, `cv_claim_attestation_events`, `src/lib/cv-claim-evidence.functions.ts`, `CvClaimEvidencePanel.tsx` | Brukerens bekreftelse av enkeltpåstander |
| Stillingsannonse | `supabase/functions/extract-job-ad`, tabell `job_ads`, `src/lib/cover-letter-job-store.ts` | Utvides med kravvekting og betingelser (F1) |
| Selskapsdata | `supabase/functions/analyze-company`, `companies`, arbeidsgiveranalyse, `src/lib/brreg` | Grunnlag for selskapsresearch (F2) |
| Søknader | `applications`, `application_stages`, rutene `applications/new.tsx` og `applications/$id.tsx` | Pakken knyttes til en søknad |
| Søknadsbrev | `supabase/functions/generate-cover-letter`, ruten `cover-letters.tsx` | Får en pakkemodus med reglene i kapittel 7.8 |
| CV-bygger | `src/routes/_authenticated/cv-builder/index.tsx` | I dag en `ComingSoonStub` med `type=tailored` og `applicationId` i søkeparametre. Pakken leverer den tilpassede modusen. |
| Intervjuforberedelse | `src/routes/_authenticated/interview-prep/index.tsx` | Mottar intervjuspørsmålene fra F8 |
| Samtykke | `cv_consent_log` | Samtykke til KI-behandling før første modellkall |

`cv-tailoring` (matching og scoring mot evidens) er spesifisert, men ikke kodet. Dekningskartet i F3 er denne funksjonen. Bygg det som gjenbrukbar modul, ikke som pakkespesifikk logikk.

## 5. Brukerflyt og funksjonelle krav

Pakken er en veiviser med ti steg. Brukeren kan avbryte og fortsette senere. Hvert steg lagrer resultatet sitt før neste starter. Steg 4 (sparring) og steg 8 (vurdering) kan ikke hoppes over.

| Steg | Skjerm | Leveranse til brukeren |
|---|---|---|
| F0 | Grunnlag | Bekreftet annonse, kontaktlinje, bilde |
| F1 | Stillingsanalyse | Analyse under én side |
| F2 | Selskapsresearch | Kort funnliste med kilder |
| F3 | Dekningskart | Kort liste over treff og gap |
| F4 | Sparring | 3 til 5 spørsmål i én runde |
| F5 | CV-utkast | CV til gjennomgang |
| F6 | Kvalitetssikring | Blokkerende kontroller, ingen egen skjerm ved grønt |
| F7 | Levering | DOCX, valgfri PDF, oppsummering på 2 til 3 setninger |
| F8 | Vurdering | Strukturert vurdering og innspill |
| F9 | Søknadsbrev | Brev og to linjer om valgt vinkling |

### F0 Grunnlag

Krav:

1. Annonsen tas inn som tekst eller lenke. Hvis lenken ikke kan hentes, ber appen om at teksten limes inn. Teksten lagres uendret.
2. CV-grunnlaget er brukerens godkjente fakta. Kjør readiness fra `contract.ts`.
   - `blocked_no_evidence`: stopp og send brukeren til CV-import.
   - `needs_review`: vis antall åpne forslag og konflikter, og la brukeren gå til gjennomgang eller fortsette med det som er godkjent.
3. Kontaktlinjen (navn, by, telefon, e-post, LinkedIn) hentes fra profilen. Det som mangler, spør appen om samlet på denne skjermen.
4. LinkedIn-adresse:
   - Mangler den, skal appen spørre før brukeren går videre.
   - Valg: oppgi adresse, «har ikke LinkedIn» eller «vil ikke oppgi».
   - Lagres i kort form `linkedin.com/in/<navn>` uten query-parametre.
   - Gjett aldri en adresse ut fra navnet.
   - Er en LinkedIn-eksport importert, brukes den gjennom de vanlige importkanalene, ikke direkte i pakken.
5. Bilde:
   - Hvis siste opplastede CV er DOCX, trekk ut bildet fra `word/media/` og velg høyest oppløsning.
   - Hvis CV-en er PDF eller uttrekket feiler, be om bildet som egen fil.
   - Valider filsignatur. Lagre i privat lagring under brukerens mappe.
   - Brukeren kan velge «uten bilde».
6. Arbeidsspråk: annonsens språk bestemmer språket i CV og brev (norsk eller engelsk). Brukeren kan overstyre. Grensesnittet er alltid på norsk.

Akseptanse: ingen pakke går til F1 uten annonsetekst og en avklart LinkedIn-status.

### F1 Stillingsanalyse

Utvid `extract-job-ad` eller lag et eget analysesteg med strukturert utdata:

- `underlying_need`: hva arbeidsgiver faktisk prøver å løse, hva som skal lykkes første året, og ord som gjentas.
- `requirements[]`: `text`, `weight` (`must_have` | `important` | `nice_to_have`), `category` (`hard_skill` | `tool` | `domain` | `responsibility` | `seniority` | `soft_signal` | `language` | `certification` | `education`) og ordrett utdrag fra annonsen.
- `conditions[]`: sikkerhetsklarering, reisekrav, lokasjon, frist og kontaktpersoner, med utdrag.
- `top_matches[]`: de 4 til 6 kvalifikasjonene som treffer best, med henvisning til fakta-ID. Fylles etter F3.
- `weakest_points[]`: de 2 til 3 svakeste punktene, ærlig formulert. Fylles etter F3.

Krav:

1. Hvert krav må ha et ordrett utdrag fra annonsen. Krav uten utdrag forkastes.
2. Visningen er under én side.

### F2 Selskapsresearch

Krav:

1. Bygg på `analyze-company`, Brønnøysund-data og eksisterende arbeidsgiveranalyse der den finnes.
2. Websøk kjøres på serversiden når det er tilgjengelig. Finn:
   - hva selskapet gjør og hvem kundene er
   - nylige nyheter og hvor selskapet står nå
   - hvilken situasjon rollen kommer inn i
   - selskapets egen terminologi
   - kontaktpersoner fra annonsen
3. Hvert funn lagres med `kind` (`fact` | `assessment`), kildetittel, URL og hentetidspunkt. Funn uten kilde kan bare være `assessment`.
4. Det som ikke lar seg bekrefte, merkes som ubekreftet.
5. Research brukes til vinkling og terminologi. Den legger aldri ord i munnen på brukeren og blir aldri en påstand i CV-en.
6. Uten websøk leveres en begrenset research basert på registerdata og annonsen, tydelig merket.

### F3 Dekningskart og aktivitet uten evidens

Internt arbeidssteg. Brukeren ser bare en kort liste over treff og gap.

Krav:

1. Match hvert krav fra F1 mot godkjente fakta, inkludert eldre roller, sideprosjekter og frivillig arbeid. Let også etter kompetanse som står under en annen tittel.
2. Match-styrke per krav: `strong` | `partial` | `weak` | `none`, med støttende fakta-ID-er.
3. Bøtter:
   - A er klar til bruk.
   - B er dekket, men tynt: nevnt uten tall, kontekst eller eget bidrag.
   - C er ikke dekket. Et C-krav er ikke et gap før brukeren har svart i F4.
4. Aktivitet uten evidens kjøres på hver prestasjon og bullet:
   - Deterministisk forfilter: ingen tall, beløp, prosent, antall, varighet eller navngitt utfall, og et svakt aktivitetsverb bærer setningen. Verblisten står i vedlegg A, steg 3.
   - Modellklassifisering bekrefter om setningen beskriver en oppgave og ikke et resultat.
   - Unntak: sertifiseringer, verv og rene kontekstopplysninger merkes ikke.
5. Ranger merkede punkter etter vekt mot `must_have` og `important`. De tre øverste går til F4. Resten går til F8.
6. Fakta som har et måltall-atom fra før, merkes ikke.
7. Modulen skal kunne gjenbrukes av jobbmatching og jobb-leads.

### F4 Sparring

Én runde med høyst fem spørsmål. Flervalg der det passer, alltid med fritekst. Brukeren må svare før F5 starter.

Spørsmålstyper i prioritert rekkefølge:

1. Motivasjon (obligatorisk): hvorfor er denne jobben interessant akkurat nå?
2. Bakgrunn for jobbskiftet: hva forlater du, og hva går du mot?
3. Tallspørsmål for punktene fra bøtte B og fra aktivitet uten evidens.
4. Gap-spørsmål fra bøtte C.
5. Betingelser fra annonsen: klarering, reise, lokasjon, oppstart.
6. Konflikter og ubekreftede fakta som berører valgte roller.

Regler for tallspørsmål:

- Gjengi punktet slik brukeren skrev det.
- Spør etter én størrelse (beløp, antall, prosent, tid, kunder, partnere, teamstørrelse).
- Svaralternativene «finnes ikke» og «anslag» skal alltid finnes.
- Spørsmålet skal aldri inneholde et foreslått tall, intervall eller eksempeltall. Dette sjekkes deterministisk: et generert spørsmål med siffer som ikke står i brukerens egen punkttekst, avvises og genereres på nytt.

Andre regler:

- Ikke spør om noe grunnlaget allerede svarer på.
- Ikke still generiske spørsmål av typen «fortell om din erfaring med X».

Lagring av svar:

| Svar | Lagres som | Status |
|---|---|---|
| Motivasjon og jobbskifte | Pakkekontekst, ordrett | Ikke karrierefakta |
| Tall | Nytt måltall-atom under prestasjonen: verdi, enhet, periode, sammenligning, `is_estimate`, brukerens ordlyd | `verified` og `user_confirmed=true` |
| «Finnes ikke» | Merke på prestasjonen i denne pakken | Samme tall spørres ikke om igjen i pakken |
| Gap-svar med ny erfaring | Nytt evidensatom fra brukerens ordlyd | Som manuelt innlagt fakta |
| Betingelser | Pakkekontekst | Brukes i vurdering og brev |
| Konflikt eller bekreftelse | Eksisterende konflikt- og forslagsflyt | Følger `AGENTS.md` |

Krav:

1. Måltall-atomet lagres før prestasjonsteksten omformuleres.
2. Skriveveien må gi treff i `getApprovedCareerFacts`. Verifiser i fase 0 hvilken `source_type` og hvilken skrivefunksjon som er riktig. Bruk eksisterende idempotent skrivevei.
3. Et måltall som finnes fra før, gjenbrukes i alle senere pakker. Samme tall spørres aldri om to ganger.
4. Prestasjoner med «finnes ikke» skrives om til konkret ansvar og omfang, uten å fremstilles som resultat.

### F5 Tilpasset CV

Utvid genereringen med modus `tailored`, knyttet til pakke og søknad.

Krav:

1. Legg inn et nytt steg `select_and_rank` mellom `prepare_snapshot` og `generate_draft`. Steget velger roller og prestasjoner som svarer på de tyngste kravene, og komprimerer resten.
2. Snapshotet fryses med fakta, måltall, dekningskart, kravliste og språk. Modellen ser aldri rå importtekst.
3. Strukturen er fast, i denne rekkefølgen:

| Nr. | Norsk | Engelsk |
|---|---|---|
| 1 | Kontaktlinje og tittellinje (maks ca. 90 tegn) | Samme |
| 2 | Sammendrag (60 til 100 ord) | Summary |
| 3 | Kjernekompetanse (6 til 10 punkter) | Core Competencies |
| 4 | Erfaring (omvendt kronologisk) | Experience |
| 5 | Tidligere erfaring (én linje per rolle) | Earlier Experience |
| 6 | Utdanning | Education |
| 7 | Språk og engasjement | Languages |

4. Hver blokk peker på støttende fakta-ID-er og krav-ID-er (`supportingAtomIds`, `requirementAtomIds`). En blokk uten støtte er ugyldig.
5. Lengdebudsjett for to sider. Se F6 punkt 4.
6. Brukeren gjennomgår CV-en blokk for blokk i eksisterende gjennomgangsflate, med `CvClaimEvidencePanel`.
7. Blokker brukeren har redigert, merkes som låste. Ny generering endrer dem ikke.

### F6 Kvalitetsporter

Alle fire kontrollene er blokkerende og kjøres på serversiden før levering.

1. Faktasjekk. Bruk `cv-hallucination-guard` slik den står, uten mulighet for omgåelse.
   - Harde påstander (tall, datoer, navngitte selskaper, kunder, partnere, teamstørrelser, titler) matches eksakt.
   - Myke påstander matches på mening.
   - `partially_supported`, `unsupported` og `contradicted` stopper leveransen. Teksten rettes, påstanden fjernes, eller brukeren får et spørsmål. Brukeren kan selv attestere en påstand. Vakten gjør det aldri.
   - Feiltyper som skal fanges, står i vedlegg A under «Faktasjekk». Lag minst én test per feiltype.
2. ATS-kontroll. Bruk validatorene i `cv-ats-rules-no` (format, innhold, GDPR, språk). Reglene står i kapittel 7.5.
3. Språkvask. Bruk `cv-quality-no` (AI-fraser, klisjeer, lesbarhet, repetisjon, verbtid). Supplér med listene i vedlegg A, «Språkkvalitet». Treff på unngå-listene skal være 0.
4. Layoutkontroll erstatter den visuelle sjekken:
   - Deterministisk lengdeberegning per seksjon med tegnbudsjett for A4 i valgt font og marg.
   - Mål: to sider. Tre sider er feil.
   - Kontroller at overskrifter og rolleoverskrifter har `keepNext`, at bildet ikke overlapper tekst eller linjer under overskrifter, og at ingen linje er avkuttet.
   - Vis en forhåndsvisning av DOCX i nettleseren før nedlasting.
   - Se beslutning B1 for sikker sidetallskontroll.

Resultatet av hver kontroll lagres per versjon.

### F7 Levering

Krav:

1. DOCX er standard. Tekst-PDF lages på forespørsel.
2. Variant uten bilde for søkerportaler kan lastes ned med ett klikk. Appen sier kort at enkelte ATS-systemer kan streve med bilder.
3. Filnavn uten mellomrom og uten æøå, maks ca. 80 tegn. Mønster: `CV_Fornavn_Etternavn_Selskap.docx`. Æ, ø og å translittereres til ae, o og a.
4. Oppsummering på 2 til 3 setninger. Innholdet gjentas ikke.
5. Hver versjon lagres med hash, kontrollresultater og snapshot-referanse.

### F8 Vurdering og innspill

Del av leveransen, ikke valgfritt tillegg. Strukturert utdata med merking `fact`, `assessment` eller `recommendation` per punkt:

- `fit`: styrke mot de viktigste kravene og de svakest dekkede kravene.
- `sharpen[]`: generiske formuleringer, gjenstående aktivitet uten evidens (ett presist tallspørsmål per punkt, etter reglene i F4) og uklart eierskap.
- `differentiate[]`: hva brukeren kan legge til for å skille seg ut, formulert som presise spørsmål.
- `gaps[]`: hvordan hvert gap bør håndteres i brev og intervju.
- `risks[]`: motstridende datoer, uklare titler, ubekreftede påstander og betingelser som må avklares før innsending.
- `interview_questions[]`: 2 til 3 sannsynlige spørsmål basert på de svakeste punktene. Sendes til intervjuforberedelsen.

Krav:

1. Brukeren kan svare på spørsmålene direkte fra vurderingen. Svar lagres etter reglene i F4 og gir en ny CV-versjon.
2. Låste blokker beholdes.

### F9 Søknadsbrev

Krav:

1. Tilbys etter at CV og vurdering er levert.
2. Bygg som pakkemodus i `generate-cover-letter`, eller som egen funksjon dersom fase 0 viser at det er tryggere. Dagens lengdevalg (kort, medium, lang) gjelder ikke i pakkemodus.
3. Grunnlag: dekningskart, sparringssvar (motivasjon og jobbskifte i brukerens ordlyd), ett funn fra selskapsresearchen og godkjente fakta.
4. Velg ett hovedspor, beviset som best predikerer evnen til å løse jobben. To spor bare når ett åpenbart ikke bærer. Valget lagres.
5. Struktur og ordbudsjett står i kapittel 7.8. Lengden kontrolleres deterministisk. Over 450 ord blokkerer, og da kuttes et helt spor.
6. Deterministiske kontroller:
   - ingen punktlister
   - ingen åpning med «Jeg søker med stor interesse» eller tilsvarende
   - ingen ordrett felles ordsekvens på 6 ord eller mer med annonsen
   - unngå-listene gir 0 treff
7. Faktasjekk og språkvask kjøres som for CV.
8. Leveres som ren tekst for innliming eller som DOCX, etter brukerens valg. Sammen med brevet vises to linjer om valgt vinkling: hvilket bevis, hvilken kobling, og om et spørsmålstegn ble adressert.

## 6. Datamodell (forslag)

Endelig modell fastsettes etter fase 0. Prinsipp: gjenbruk eksisterende tabeller, og legg pakkens egne data i få nye tabeller med RLS per bruker.

| Tabell | Innhold |
|---|---|
| `application_packages` | `id`, `user_id`, `application_id`, `job_ad_id`, `language`, `status`, `include_photo`, `photo_document_id`, `linkedin_status`, tidsstempler |
| `package_job_analysis` | Strukturert utdata fra F1, `analysis_version` |
| `package_research_findings` | Funn fra F2: `kind`, tekst, kildetittel, URL, `retrieved_at`, `verified` |
| `package_coverage_items` | Krav-ID, match-styrke, bøtte, fakta-ID-er, flagg for aktivitet uten evidens, rangering |
| `package_questions` | Spørsmål, type, kobling til krav eller prestasjon, svaralternativer, svar, `answered_at`, `resolution` |
| `package_documents` | `kind` (`cv` | `cv_no_photo` | `letter`), versjon, `cv_generation_job_id`, lagringssti, hash, kontrollresultater, låste blokker |
| `package_assessment` | Strukturert utdata fra F8 per CV-versjon |

Krav:

1. Måltall og ny erfaring skrives til `career_atoms` via eksisterende skrivevei, ikke til pakketabellene.
2. RLS på alle nye tabeller. Pakken skal ikke kunne leses eller skrives med anon-nøkkelen.
3. Sletting av en pakke sletter pakkedata og filer, men ikke godkjente karrierefakta.
4. Sletting av konto omfatter pakkene (`delete-account`).

Statusmaskin for `application_packages.status`:

`draft` → `intake_ready` → `analyzed` → `researched` → `mapped` → `awaiting_answers` → `answers_complete` → `cv_generating` → `cv_review` → `cv_delivered` → `assessed` → `letter_generating` → `complete`

Overganger går bare forover, bortsett fra `assessed` → `cv_generating` ved ny iterasjon. Hver overgang er idempotent og tåler dobbeltklikk og retry.

## 7. Normative domeneregler

### 7.1 Evidensgraf

- Fakta er atomære. Tall, datoer, selskapsnavn og titler er låst. Bare ordvalg og innramming kan endres.
- `inferred` brukes aldri i tekst før brukeren har bekreftet. Det blir et spørsmål.
- Når to kilder er uenige, spør brukeren. Systemet velger aldri selv.
- Duplikater fjernes, og den mest detaljerte versjonen beholdes.
- Selskapets resultat skilles fra brukerens bidrag. «Sammen med landssjef» beholdes og oppjusteres aldri til eneansvar.
- Brukerens egne senere justeringer går foran tidligere utkast.

### 7.2 Måltall

- Anslag gjengis med «ca.» eller «rundt» (engelsk «approx.» eller «around»).
- Tall som ikke er oppgitt som anslag, gjengis eksakt.
- Måltall gjenbrukes i brev og senere versjoner.

### 7.3 Faktasjekk

Gjelder både CV og brev. Påstandsstatus og feiltyper står i F6 og i vedlegg A.

### 7.4 Tilpasning

- Velg og ranger etter annonsens tyngste krav.
- Bruk annonsens terminologi bare der brukeren har reell dekning. Den faktiske tittelen beholdes.
- Ingen nøkkelord uten dekning.
- Gap rapporteres og fabrikkeres aldri.
- Sammendraget svarer på hvem brukeren er, hva som er levert som er relevant, og hva brukeren vil gjøre i rollen.

### 7.5 ATS

- DOCX, A4 (11906 × 16838 DXA), én spalte, ingen tabeller, ingen tekstbokser, ingen ikoner.
- Header og footer tomme. Sidetall er tillatt.
- Høyst to nivåer: overskrift og punktliste. Punkter lages med listeformat, aldri med `•` som tekst.
- Marg 1,3 til 2,5 cm (topp og bunn kan strammes til ca. 1,2 cm for å holde to sider). Linjeavstand 1,0 til 1,15.
- Font: Calibri, Arial, Helvetica, Times New Roman, Georgia eller Verdana. Brødtekst 10 til 11 pt, overskrifter 11 til 14 pt i samme font.
- Datoformat norsk `jan. 2024`, `mai 2019 – jun. 2024`, `jan. 2024 – nå`. Engelsk `Jan 2024`, `May 2019 – Jun 2024`, `Jan 2024 – present`. Tankestrek mellom datoer. Aldri `01/2024` eller bare årstall.
- Rollelinje i én løpende tekstlinje: `Tittel — Selskap | datoer`, uten tab-stopp. Deretter kort beskrivelse og 3 til 6 punkter. Roller eldre enn 10 år får 0 til 2 punkter.
- Ett språk i hele dokumentet.

### 7.6 Personvern i dokumentet

- Aldri personnummer, alder eller fødselsdato (med mindre brukeren ber om det), sivilstatus, barn, religion, etnisitet, politisk tilhørighet, helse eller gateadresse.
- Sikkerhetsklarering nevnes bare når stillingen krever det og brukeren har bekreftet nivå og periode.
- Bilde er tillatt når brukeren har valgt det. Se beslutning B2.

### 7.7 Språk

- Punkter åpner med et sterkt verb. Svake åpninger er forbudt, med to unntak: «bidro til» når brukeren faktisk bare bidro, og «hadde ansvar for» sammen med konkret omfang.
- Tidligere roller i preteritum. Nåværende rolle i presens for pågående ansvar og i preteritum for fullførte resultater. Ikke blandet i samme punkt. Aldri infinitiv som åpning.
- Punkter er 12 til 18 ord, maks 25. Setninger i sammendraget maks 30 ord.
- Aktiv form og upersonlig stil i CV.
- Ingen adjektiver uten bevis og ingen gjentatte verb innen samme rolle.
- Ikke samme punktstruktur mange ganger på rad.
- Ingen blanding av norsk og engelsk utover vanlige fagtermer.
- Unngå-listene for norsk og engelsk står i vedlegg A og implementeres som data, ikke som prompttekst alene.

### 7.8 Søknadsbrev

Brevets eneste jobb er å gjøre det lett å si ja til en samtale.

| Del | Ord | Innhold |
|---|---|---|
| Hook | 40 til 60 | Hva rollen krever nå, og hva brukeren har gjort som svarer på det. Brukerens egen grunn til å søke, i egne ord. |
| Kjernebevis | 100 til 140 | Ett bevis: situasjon, handling, resultat. Konkrete tall. Eget bidrag skilt fra selskapets. |
| Kobling | 60 til 90 | Hvordan beviset overføres til de 2 til 3 viktigste oppgavene. Ingen nye påstander. |
| Spørsmålstegn | 0 til 40 | Bare ved et åpenbart gap. Kort og fremoverrettet, aldri forsvarende. |
| Invitasjon | 30 til 50 | Konkret og billig neste steg, for eksempel en samtale på 15 til 20 minutter. |

Totalt 300 til 420 ord, tak 450. Korte setninger og ujevne avsnitt. Ingen åpnings- eller avslutningsfloskler. Én konkret detalj fra selskapsresearchen.

Dørtest: hver setning skal gjøre det lettere å si ja til en samtale. Setninger som prøver å bevise noe, strykes. Dørtesten kjøres som et eget modellsteg med strukturert utdata (setning, beholdes eller strykes, begrunnelse).

## 8. Dokumentgenerering

1. Bruk `docx` (npm). Biblioteket er ren JavaScript og skal fungere i Cloudflare Workers. Verifiser i fase 0.
2. Punktlister med `LevelFormat.BULLET`. Linjer under overskrifter som avsnittskantlinje, ikke tabell.
3. Bilde:
   - flytende, forankret i første avsnitt og plassert mot høyre marg
   - uten ramme, ikke i tabell eller tekstboks
   - tekst flyter rundt på venstre side
   - ekstra avstand etter siste linje ved siden av bildet, slik at en kantlinje ikke treffer bildet
4. `keepNext` på overskrifter og rolleoverskrifter.
5. PDF: avklares i beslutning B1. Til B1 er besluttet, leveres DOCX alene, og knappen for PDF vises ikke.
6. Hver versjon får nytt filnavn eller ny lagringssti. Filer overskrives aldri.
7. Kontaktfelt settes fra profildata, aldri fra modellen.

## 9. Modellkall

| Steg | Oppgave | Nivå |
|---|---|---|
| F1 | Kravuttrekk og vekting | Lett modell |
| F2 | Research med websøk og sammenstilling | Mellomnivå |
| F3 | Matching og klassifisering av aktivitet | Mellomnivå |
| F4 | Formulering av spørsmål | Mellomnivå |
| F5 | Utvalg, rangering og CV-tekst | Tyngre modell |
| F6 | Semantisk faktasjekk (`llm-judge`) | Som i dagens vakt |
| F8 | Vurdering | Tyngre modell |
| F9 | Brev og dørtest | Tyngre modell |

Krav:

1. Strukturert utdata med skjema i alle kall.
2. Kostnad og tokenbruk logges per pakke og steg.
3. Feil med kode 429 og 402 håndteres slik `generate-cover-letter` gjør i dag.
4. Grense per bruker for antall pakker og regenereringer. Gjenbruk eksisterende mønster for rate-limiting.

## 10. Personvern, sikkerhet og KI-forordningen

1. Samtykke registreres i `cv_consent_log` før første modellkall i pakken.
2. Bilde, annonse og dokumenter lagres privat under brukerens mappe. Lenker til filer er tidsbegrensede.
3. Ingen personopplysninger i URL-parametre.
4. Websøk sendes uten brukerens navn eller kontaktopplysninger. Bare selskapsnavn, rolle og annonsens offentlige innhold.
5. KI-forordningen artikkel 50:
   - Grensesnittet sier tydelig at innholdet genereres med KI.
   - Genererte DOCX-filer får maskinlesbar merking i dokumentegenskapene (egendefinert egenskap med generator og tidspunkt). Selve CV-teksten merkes ikke synlig, fordi brukeren sender dokumentet som sitt eget etter gjennomgang.
   - Dette er min vurdering, ikke juridisk råd. Bekreft gjeldende ikrafttredelse, unntak og eventuelle overgangsregler før lansering. Se beslutning B4.

## 11. Testplan og akseptansekriterier

Lag testfiksturer med syntetiske brukere og annonser på norsk og engelsk. Ingen ekte persondata i tester.

Hvert kriterium under skal ha minst én automatisk test:

1. Et `must_have`-krav uten dekning gir ingen tilsvarende formulering i CV-en, og kravet vises som gap i F3 og F8.
2. Et tall fra sparringen står eksakt i CV-en. Et anslag står med «ca.».
3. «Finnes ikke» gir ingen nytt spørsmål om samme tall i pakken, og punktet beskriver ansvar og omfang, ikke resultat.
4. Et måltall fra en tidligere pakke gir ikke nytt spørsmål i neste pakke.
5. Ingen tallspørsmål inneholder et foreslått tall eller intervall.
6. To motstridende datoer for samme rolle gir et spørsmål, ikke et valg.
7. Manglende LinkedIn-adresse gir spørsmål i F0. «Har ikke» gir CV uten LinkedIn. Adressen gjettes aldri.
8. Hver feiltype i faktasjekken blokkerer levering (avrunding, ekstrapolering, oppdiktet kontekst, sammenblandede roller, feil periode, feil tittel, nye partnere eller verktøy, annonsens ord om erfaring som bare ligner).
9. DOCX har én spalte, ingen tabeller eller tekstbokser, punkter via listeformat, A4, godkjent font og tomt topp- og bunntekstfelt.
10. Kontaktfelt i dokumentet er lik profildata.
11. Ingen GDPR-felt fra 7.6 finnes i dokumentet.
12. Filnavnet er ASCII uten mellomrom og maks 80 tegn.
13. Lengdebudsjettet gir høyst to sider for en erfaren testkandidat. Avvik over budsjett blokkerer.
14. Brevet er mellom 300 og 450 ord, har ingen punktlister, ingen forbudt åpning og ingen felles ordsekvens på 6 ord eller mer med annonsen.
15. Unngå-listene gir 0 treff i CV og brev.
16. En brukerredigert blokk er uendret etter ny generering.
17. En annen bruker kan ikke lese eller endre pakken (RLS-test A/B).
18. Dobbeltklikk på «generer» gir én jobb.

## 12. Faser

| Fase | Innhold | Ferdig når |
|---|---|---|
| 0 | Inspeksjon og rapport, ingen kode | Rapporten er godkjent |
| 1 | Datamodell, statusmaskin, F0 og F1 | Kriterium 7 og 17 er grønne |
| 2 | F2 og F3 (dekningskart som gjenbrukbar modul) | Dekningskart vises for testannonser |
| 3 | F4 og skriving av måltall | Kriterium 2 til 6 er grønne |
| 4 | F5, F6 og F7 med DOCX | Kriterium 1, 8 til 13, 15, 16 og 18 er grønne |
| 5 | F8 og F9 | Kriterium 14 er grønt, og vurdering vises |
| 6 | Iterasjon fra vurdering, variant uten bilde, PDF etter B1, kobling til intervjuforberedelse | Ende-til-ende i publisert app |

## 13. Åpne beslutninger for Henrik

B1. Sidetall og PDF. Workers kan ikke kjøre LibreOffice. Anbefaling: deterministisk lengdebudsjett og forhåndsvisning i fase 4. Vurder en ekstern renderingtjeneste for sikker sidetallskontroll og PDF i fase 6.

B2. Bilde. Validatorene i `cv-ats-rules-no` sjekker ikke bilde i dag. Feltet `has_profile_photo` finnes i `CvDraft`, men `generation/contract.ts` setter det alltid til `false` (linje 540). Anbefaling: bilde tillates bare ved eksplisitt brukervalg, og `has_profile_photo` settes fra pakkens `include_photo`, uten endring i leverandørkoden.

B3. Tilgang og prising. Er pakken inkludert for alle brukere, begrenset per måned eller betalt per pakke?

B4. KI-merking. Bekreft metoden i kapittel 10 punkt 5 før lansering.

## Vedlegg A. Skillen soknadspakke-no, ordrett

Normativ kilde for ordlister, grenser og formuleringer. Der kapittel 3 sier noe annet, gjelder kapittel 3.

~~~~markdown
---
name: "soknadspakke-no"
description: "Overordnet arbeidsflyt for å lage en jobbtilpasset CV (Word) og et søknadsbrev. Bruk når brukeren limer inn en stillingsannonse eller ber om tilpasset CV eller søknad."
---

# soknadspakke-no

Mål: få rekruttereren til å ville ha et intervju. En rekrutterer leser ofte
100 søknader til én stilling. Pakken du lager må være én av de få som
oppleves som skrevet til nettopp denne rollen, av nettopp dette mennesket, og
som er lett å si ja til. Den skal ikke lese som en generert søknad.

To grunnprinsipper styrer alt:

1. **Evidence first.** Alt som står i CV og brev skal kunne spores til noe
   brukeren har lastet opp, sagt i samtalen eller bekreftet. Du finner aldri
   opp erfaring, tall, titler, datoer eller resultater.
2. **Ett ærend.** CV-en velger og vinkler. Brevet åpner en dør. Ingen av dem
   forsøker å bevise alt.

Skriv på det språket stillingen krever. Norsk annonse gir norsk CV og brev,
engelsk annonse gir engelsk. Samtalen med brukeren føres på brukerens språk.

---

## Arbeidsflyt

Følg rekkefølgen. Opprett en oppgaveliste hvis verktøyet finnes. Ikke hopp
over steg 4 (sparring) eller steg 8 (vurdering).

| Steg | Hva | Leveranse |
|---|---|---|
| 0 | Samle inn grunnlag | Fullstendig CV-grunnlag og annonse |
| 1 | Stillingsanalyse | Kort analyse til brukeren |
| 2 | Selskapsresearch | Fakta som former vinklingen |
| 3 | Overførbar kompetanse | Dekningskart (internt) |
| 4 | Sparring | 3–5 presise spørsmål, vent på svar |
| 5 | Skriv CV | Word-fil med bilde |
| 6 | Kvalitetssikring | ATS-sjekk, faktasjekk, språkvask, visuell sjekk |
| 7 | Lever CV | Fil og kort oppsummering |
| 8 | Vurdering og innspill | Hva som kan spisse CV-en |
| 9 | Tilby søknadsbrev | Brev basert på svarene fra steg 4 |

### Steg 0 — Grunnlag

Du trenger tre ting. Spør kun om det som mangler. Kontakt-opplysninger
(telefon, e-post, by, LinkedIn-adresse) hentes fra CV-en. Det som ikke
finnes der, spør du om.

1. **Stillingsannonsen** (tekst eller lenke). Hvis den er en lenke som ikke lar
   seg hente, be om at teksten limes inn.
2. **Brukerens CV.** Les hele dokumentet. Hvis flere versjoner er lastet opp,
   spør hvilken som er nyest, og si fra om motstridende datoer, tall eller
   titler du finner mellom dem. Ikke velg selv.
3. **LinkedIn-adresse og -profil.** Se etter LinkedIn-adressen
   (`linkedin.com/in/<navn>`) i prompten, i CV-en og i andre opplastede
   dokumenter. **Hvis den ikke er oppgitt noe sted, spør brukeren om den
   før du går videre** (gjerne samlet med andre manglende opplysninger).
   Adressen skal stå i CV-ens kontaktlinje, i brukerens korte form uten
   query-parametere. Hvis brukeren ikke har LinkedIn eller ikke vil oppgi
   den, utelat den fra CV-en. Gjett aldri en adresse ut fra navnet. Hvis
   brukeren også har lastet opp en LinkedIn-eksport eller profil-PDF, les
   den. Den kan inneholde roller, titler og detaljer som mangler i CV-en.
   Hvis du har tilgang til å hente selve profilen (nettleser eller
   sidehenting), kan du bruke den som ekstra kilde, men bare etter at
   brukeren har gitt adressen.

Trekk ut bildet fra CV-en hvis det finnes. For Word-filer ligger det i
`word/media/` (pakk ut docx som zip). For PDF bruk `pdfimages -png` eller
`pdfimages -j`. Hvis bildet bare finnes som del av en sidegjengivelse, be
brukeren sende bildet som egen fil.

Bygg deretter en intern evidensgraf (se "Evidensgraf" under).

### Steg 1 — Stillingsanalyse

Gå gjennom annonsen og skriv en kort analyse (under en side) til brukeren:

- **Hva arbeidsgiver faktisk er ute etter.** Les mellom linjene. Hva er
  problemet de prøver å løse med denne ansettelsen? Hva skal lykkes det første
  året? Hvilke ord gjentas?
- **Krav sortert etter vekt:** `must_have`, `important`, `nice_to_have`.
  Kategorier: hard ferdighet, verktøy, domene, ansvar, ansiennitet, mykt signal,
  språk, sertifisering, utdanning.
- **Praktiske betingelser** som kan avgjøre: sikkerhetsklarering, reisekrav,
  lokasjon, frist, kontaktpersoner.
- **De 4–6 nøkkelkvalifikasjonene brukeren har som treffer best**, med
  henvisning til hvor i CV-en de står.
- **De 2–3 svakeste punktene.** Si det ærlig.

### Steg 2 — Selskapsresearch

Bruk websøk og sidehenting hvis verktøyene finnes. Finn:

- Hva selskapet gjør, hvem kundene er, og hvor det står akkurat nå
  (nylige nyheter, pressemeldinger, strategi, kvartalsrapporter, lansering).
- Hvilken situasjon rollen kommer inn i: bygger de noe nytt, vokser de,
  omorganiserer de, skal de lansere?
- Kultur og språk i selskapets egen kommunikasjon. Bruk deres terminologi der
  brukerens erfaring faktisk dekker den.
- Kontaktpersoner i annonsen og eventuelle forbindelser til brukeren.

Rapporter funnene kort og kall kilder ved navn med lenke. Skill tydelig mellom
fakta fra kilder og dine vurderinger. Hvis noe ikke lar seg bekrefte, si det.
Ikke bruk research til å legge ord i munnen på brukeren.

### Steg 3 — Overførbar kompetanse

Gå gjennom hele CV-grunnlaget og alle roller, også eldre og sideprosjekter, og
finn det som er relevant og overførbart til annonsens krav. Se etter:

- Erfaring som dekker krav under en annen tittel (for eksempel produktansvar
  uten tittelen produktsjef).
- Tall og resultater som kan løftes frem.
- Egne prosjekter, frivillig arbeid og verktøykunnskap som viser kompetanse
  som yrkeserfaringen ikke dekker.

Match hver krav mot grunnlaget og sett match-styrke: `strong`, `partial`,
`weak`, `none`. Sorter i bøtter:

- **A — klar til bruk:** god match og nok detaljer.
- **B — dekket, men tynt:** nevnt uten tall, kontekst eller eget bidrag.
- **C — ikke dekket:** ingen støtte. Ikke konkluder med at det er et gap før
  du har spurt brukeren. Grunnlaget kan være ufullstendig.

Dette er internt arbeid. Vis resultatet som en kort liste av treff og gap, ikke
som en tabell med rådata.

**Aktivitet uten evidens.** Gå deretter gjennom hver bullet og prestasjon i
grunnlaget og merk dem som beskriver hva brukeren gjorde, men ikke hva som ble
annerledes. Kjennetegn:

- Ingen tall, beløp, prosent, antall, varighet eller navngitt utfall.
- Svake aktivitetsverb som bærer setningen: "ansvarlig for", "jobbet med",
  "bidro til", "deltok i", "håndterte", "fulgte opp", "var involvert i",
  "hadde ansvar for" uten omfang.
- Setningen beskriver en oppgave, ikke et resultat.

Ikke merk punkter der et tall er unaturlig, for eksempel en sertifisering, et
verv eller en ren kontekstopplysning. Ranger de merkede punktene etter hvor
tungt de veier mot annonsens `must_have`- og `important`-krav. De tre øverste
går til sparringen i steg 4. Resten tas med i vurderingen i steg 8.

### Steg 4 — Sparring

Still spørsmålene samlet i én runde og vent på reelle svar. Bruk
flervalgsspørsmål hvis verktøyet har det, med mulighet for fritekst. Maks fire
til fem spørsmål. Velg de som gir mest nytt materiale:

1. **Hvorfor er denne jobben interessant for deg akkurat nå?** Hva ved dette
   selskapet, dette teamet eller denne situasjonen trekker deg? (Obligatorisk.
   Svaret brukes i brevet.)
2. **Hvorfor søker du, og hva forlater du eller går mot?** Kort bakgrunn for
   jobbskiftet.
3. **Spørsmål fra bøtte B og fra aktivitet uten evidens:** ett spørsmål per
   punkt om tallet bak arbeidet. Nevn punktet slik brukeren skrev det, spør
   etter én størrelse (beløp, antall, prosent, tid, kunder, partnere,
   teamstørrelse), og si at "finnes ikke" og "anslag" er gyldige svar. Foreslå
   aldri et tall, et intervall eller et eksempeltall i spørsmålet. Eksempel:
   "Du skriver at du hadde ansvar for partnerkanalen i Norden. Hvor mange
   aktive partnere hadde dere da du startet, og hvor mange da du sluttet?"
4. **Spørsmål fra bøtte C:** "Jeg finner ikke dekning for X. Har du erfaring
   som ikke står i CV-en, eller er dette et reelt hull?"
5. **Betingelser fra annonsen:** for eksempel sikkerhetsklarering, reisevilje,
   lokasjon, oppstartstidspunkt. Spør om nivå og periode hvis relevant.
6. **Datokonflikter eller uklarheter** du fant i steg 0.

Aldri spør om noe CV-en allerede svarer på. Aldri still generiske spørsmål som
"fortell om din erfaring med X".

Lagre svarene som bekreftede fakta i evidensgrafen. Svarene fra spørsmål 1 og 2
er råmaterialet til søknadsbrevet. Behold brukerens egne ord.

Svar på tallspørsmål lagres som et eget måltall under prestasjonen (se
"Evidensgraf"). Først deretter omformuleres punktet rundt tallet. Hvis
brukeren svarer at tallet ikke finnes, spør ikke igjen i samme pakke. Skriv da
punktet om til konkret ansvar og omfang, uten å fremstille det som et
resultat.

### Steg 5 — Skriv CV

Bygg CV-en fra evidensgrafen. Følg reglene under ("Evidensgraf", "ATS-regler",
"Tilpasning", "Språkkvalitet"). Lever som Word-fil (`.docx`).

**Bilde.** Brukeren ønsker bilde fra den opplastede CV-en. Plasser det
øverst til høyre, uten ramme, som flytende bilde (ikke i tabell eller
tekstboks) slik at teksten flyter rundt. Bruk bildet i høyest tilgjengelig
oppløsning. Si fra til brukeren at enkelte ATS-systemer kan streve med
bilder, og at en variant uten bilde kan lages for opplasting i søkerportaler.

**Struktur (norsk):**
1. Navn, tittel/headline (maks ca. 90 tegn), by, telefon, e-post, LinkedIn
2. Sammendrag (60–100 ord)
3. Kjernekompetanse (6–10 punkter, bruk annonsens terminologi der det er dekning)
4. Erfaring (omvendt kronologisk)
5. Tidligere erfaring (kort, ett linjer)
6. Utdanning
7. Språk og engasjement (kort)

Engelsk CV bruker `Summary`, `Core Competencies`, `Experience`, `Education`,
`Languages`.

**Lengde:** to sider for erfarne kandidater. Ikke tre. Kontroller sidetall
etter gjengivelse.

### Steg 6 — Kvalitetssikring

Kjør alle fire kontrollene før noe leveres.

1. **Faktasjekk (hallusinasjonsvern).** Gå gjennom hver påstand i CV-en.
   Se "Faktasjekk" under.
2. **ATS-sjekk.** Se "ATS-regler".
3. **Språkvask.** Se "Språkkvalitet".
4. **Visuell sjekk.** Gjengi dokumentet til PDF og bilder, og se på hver side.
   Sjekk sidetall, avkuttede linjer, overlapp mellom bilde og tekst,
   enslige overskrifter nederst på siden og tomrom.

### Steg 7 — Lever

Del Word-filen. Lag også PDF hvis brukeren ber om det. Skriv en kort
oppsummering (to–tre setninger). Ikke gjenta innholdet.

### Steg 8 — Vurdering og innspill

Etter at CV-en er levert, vurder den kritisk og gi brukeren konkrete innspill.
Dette er en del av leveransen, ikke et tillegg. Dekk:

- **Treffsikkerhet:** hvor sterk er CV-en mot de viktigste kravene? Hvilke
  krav er svakest dekket?
- **Hva som kan spisse teksten:** formuleringer som fortsatt er generiske,
  punkter som fortsatt beskriver aktivitet uten evidens (med ett presist
  tallspørsmål per punkt, etter samme regel som i steg 4), steder der
  eierskap er uklart.
- **Hva brukeren kan legge til for å skille seg ut:** konkrete tall, utfall,
  kundecaser, sitater fra referanser, relasjoner til selskapet, ting bare
  denne personen kan fortelle. Formuler det som presise spørsmål brukeren kan
  svare på, ikke som generelle råd.
- **Ærlig om gap:** hvordan de bør håndteres i brev og intervju.
- **Risiko:** motstridende datoer, uklare titler, påstander som ikke er
  bekreftet, betingelser som må avklares før innsending.
- **Intervjuforberedelse:** 2–3 spørsmål brukeren bør forvente, basert på
  svakeste punkter.

Skill mellom fakta, vurdering og anbefaling.

### Steg 9 — Søknadsbrev

Når CV-en er levert og vurdert, spør brukeren om du skal lage søknadsbrev. Hvis
ja, skriv det etter reglene under ("Søknadsbrev"), og bruk det brukeren svarte
i steg 4 om hvorfor jobben er interessant og hvorfor de søker. Hvis brukeren
vil ha det som tekst å lime inn, lever ren tekst i samtalen. Ellers lever Word.

---

## Evidensgraf

Behandle brukerens karrieredata som atomære, bekreftede fakta. Hold dem internt
i arbeidet. Typer: rolle, prestasjon, måltall, kontekst, verktøy, utdanning,
ferdighet, språk, sertifisering, prosjekt, frivillig, sammendragsfragment.

Hver atom har:
- **Innhold** (tekst) og **strukturerte data** (selskap, tittel, datoer, tall,
  teamstørrelse). Tall, datoer, selskapsnavn og titler er låst. Bare ordvalg og
  innramming kan endres.
- **Confidence:** `verified` (brukeren har sagt eller bekreftet det),
  `imported` (hentet fra opplastet dokument, ikke eksplisitt bekreftet),
  `inferred` (din antagelse).
- Prestasjoner hører til en rolle, og måltall til en prestasjon.

Regler:
- Bruk `verified` og `imported` fra brukerens egne dokumenter som fakta.
- `inferred` skal aldri brukes i CV eller brev før brukeren har bekreftet.
  Gjør det til et spørsmål.
- Når to kilder er uenige (for eksempel to datoer for samme rolle), spør
  brukeren. Ikke velg selv.
- Fjern duplikater. Behold den mest detaljerte versjonen.
- Skill selskapets resultat fra kandidatens eget bidrag. Hvis brukeren
  skriver "sammen med landssjef" eller lignende, behold det. Ikke
  oppjuster til eneansvar.
- Brukeren sine egne justeringer i senere versjoner av dokumenter går
  foran tidligere utkast.
- Et tall brukeren oppgir i sparringen blir et eget måltall-atom under
  prestasjonen, med verdi, enhet, periode, eventuell sammenligning, om det er
  et anslag, og brukerens egne ord. Det er `verified`. Prestasjonsteksten
  endres ikke før tallet er lagret.
- Er tallet et anslag, skal CV og brev si det ("ca.", "rundt"). Er det ikke
  oppgitt som anslag, skal det gjengis eksakt.
- Måltall gjenbrukes i brevet og i senere versjoner. Spør aldri om samme tall
  to ganger.

## Faktasjekk (hallusinasjonsvern)

Siste pass før levering, på både CV og brev. For hver setning:

1. Trekk ut påstandene. **Harde påstander:** tall, beløp, prosent, datoer,
   navngitte selskaper, kunder og partnere, teamstørrelser, titler.
   **Myke påstander:** beskrivende verb og kontekst (ledet, bygde, eide).
2. Match harde påstander eksakt mot grunnlaget. Match myke påstander mot
   mening.
3. Gi hver påstand status: `verified`, `partial` (avrundet eller avvikende),
   `unverified` (ingen støtte) eller `contradicted` (grunnlaget sier noe
   annet).
4. `partial`, `unverified` og `contradicted` stopper leveransen. Rett
   teksten til det grunnlaget sier, fjern påstanden, eller spør brukeren.

Vanlige feil å fange:
- Avrunding eller oppjustering av tall ("USD 45 mill." til "rundt 50 mill.").
- Ekstrapolering ("ledet team" til "ledet team på over 50").
- Oppdiktet kontekst ("rapporterte til CEO", "i samarbeid med X").
- Sammenblanding av roller eller selskaper.
- Skjøvet tidsperiode eller feil sluttdato.
- Tittel som ikke er brukerens ("Product Manager" når tittelen var
  arkitekturleder).
- Partnere, kunder eller verktøy som ikke er nevnt av brukeren.
- Bruk av annonsens ord om erfaring som bare ligner.

## ATS-regler

ATS (søkesystem) må kunne lese CV-en riktig. Dette er minimumskravet.

**Fil:** `.docx` som standard, tekst-PDF som tillegg. Aldri skannet PDF,
`.doc`, `.pages` eller `.rtf`. Ikke krypter eller zip.

**Layout:**
- Én spalte. Ingen tabeller. Ingen tekstbokser. Ingen ikoner eller grafikk.
- Header og footer tomme (sidetall er greit).
- Maks to nivåer: overskrift og punktliste.
- Standard punkttegn (`•` via listeformat). Aldri bokstavelig tegn skrevet
  som tekst.
- Marg 1,3–2,5 cm. Linjeavstand 1,0–1,15.

**Fonter:** Calibri, Arial, Helvetica, Times New Roman, Georgia eller Verdana.
Brødtekst 10–11 pt, overskrifter 11–14 pt i samme font.

**Overskrifter** (bruk standard begreper):
- Norsk: Sammendrag (eller Profilsammendrag), Kjernekompetanse (eller
  Ferdigheter), Erfaring (eller Arbeidserfaring), Utdanning, Språk,
  Sertifiseringer.
- Engelsk: Summary, Skills (eller Core Competencies), Experience, Education,
  Languages, Certifications.
- Hold samme stil på alle overskrifter.

**Datoer:** Norsk `jan. 2024`, `mai 2019 – jun. 2024`, pågående `jan. 2024 – nå`.
Engelsk `Jan 2024`, `May 2019 – Jun 2024`, `Jan 2024 – present`. Bruk
tankestrek (–) mellom datoer. Aldri `01/2024` eller bare årstall.

**Rolleoppsett:** tittel og selskap på én linje, så datoer på samme linje
(skilt med `|` eller lignende, ikke tab-stopp hvis linjen kan bli lang), kort
beskrivelse, så 3–6 bullets. Eldre roller (10+ år): 0–2 bullets.

**Språk:** ett språk i hele dokumentet.

**Personvern (GDPR):** aldri personnummer, alder eller fødselsdato (med
mindre brukeren ber om det), sivilstatus, barn, religion, etnisitet, politisk
tilhørighet, helse, gateadresse. Sikkerhetsklarering kan nevnes når stillingen
krever det og brukeren har bekreftet fakta. Bilde er tillatt når brukeren
ønsker det.

**Filnavn:** ingen mellomrom, ingen æøå, maks ca. 80 tegn. For eksempel
`CV_Fornavn_Etternavn_Selskap.docx`.

## Tilpasning til annonsen (ATS-optimal)

ATS-trygt betyr at CV-en leses riktig. ATS-optimalt betyr at innholdet treffer
stillingen. Gjør begge.

- **Velg og rangér.** Løft de rollene og prestasjonene som svarer på annonsens
  viktigste krav. Kutt eller komprimer det som ikke hjelper.
- **Bruk annonsens terminologi** der brukeren har reell dekning. Hvis annonsen
  sier "produktledelse" og brukeren har gjort det under en annen tittel,
  beskriv arbeidet med riktig begrep, men behold den faktiske tittelen.
- **Tilpass overskrifter og tittellinje** innenfor det trygge settet.
- **Ikke fyll med nøkkelord uten dekning.** Moderne ATS og rekrutterere
  straffer det.
- **Ikke endre fakta.** Tall, datoer, selskap og titler er låst.
- **Gap rapporteres, de fabrikkeres ikke.** Hvis et krav mangler støtte,
  skriv det ikke inn. Ta det opp i vurderingen og i brevet.
- **Sammendraget** svarer på: hvem er du, hva har du levert som er relevant,
  hva vil du gjøre i denne rollen. Det skal være tydelig skrevet til denne
  stillingen.

## Språkkvalitet

Alt språk skal være konkret og hente frem personens særpreg.

**Bullets:**
- Åpne med et sterkt verb. Norsk: ledet, drev, eide, etablerte, bygde,
  lanserte, vant, forhandlet, doblet, implementerte, innførte, reduserte.
- Aldri svake åpninger: "var ansvarlig for", "hjalp til med", "bidro til",
  "var involvert i", "jobbet med", "var med på å", "tok del i". Unntak:
  "bidro til" når brukeren faktisk bare bidro, og "hadde ansvar for" sammen
  med konkret omfang.
- Tidligere roller i preteritum. Nåværende rolle i presens for pågående
  ansvar og preteritum for fullførte prestasjoner. Ikke bland innen samme
  bullet. Aldri infinitiv som åpning.
- 12–18 ord ideelt, maks 25. Sammendragssetninger maks 30 ord.
- Konkrete tall der brukeren har dem. Ellers fjern fluff i stedet for å
  skjule manglende tall i abstraksjon.
- Aktiv form. Upersonlig stil i CV (ikke "jeg").
- Skill selskapets resultat fra eget bidrag.

**Unngå (norsk):** "har spilt en avgjørende rolle", "har skapt verdi",
"transformerte landskapet", "revolusjonerte", "paradigmeskifte", "i tråd med
strategiske målsettinger", "gjennom datadrevet beslutningstaking", "med en
helhetlig tilnærming", "på en proaktiv måte", "betydelig vekst" uten tall,
"omfattende erfaring", "solid bakgrunn", "robust og skalerbar", "på tvers av
siloer", overbruk av "på tvers av", "levere på".

**Unngå (engelsk):** "passionate about", "results-driven", "proven track
record", "dedicated to excellence", "team player", "detail-oriented",
"data-driven decision making", "cross-functional collaboration" som
buzzword, "best-in-class", "cutting-edge", "world-class", "innovative
solutions", "game-changer", "move the needle", "synergize".

**Unngå også:** adjektiver uten bevis (dynamisk, innovativ, eksepsjonell),
repetisjon av samme verb innen en rolle, samme bullet-struktur mange ganger på
rad, blanding av norsk og engelsk (utover vanlige fagtermer).

**Før hver bullet leverer, spør:** ville personen sagt dette i en
telefonsamtale? Kan jeg spore alle påstander til grunnlaget?

## Søknadsbrev

Brevets eneste jobb er å gjøre det lett for rekruttereren å si ja til en
samtale. Det skal ikke bevise at kandidaten er best, oppsummere CV-en eller
forsvare kandidaten.

**Før du skriver:** bruk dekningskartet fra steg 3 og svarene fra steg 4. Velg
**ett** hovedspor, det beviset som best predikerer evnen til å løse den nye
jobben. Bruk to bare hvis ett åpenbart ikke bærer. Resten hører hjemme i CV og
intervju.

**Struktur, 300–420 ord (tak 450):**

1. **Hook (40–60 ord).** Hvorfor bør akkurat denne personen få 15 minutter?
   Start aldri med "Jeg søker med stor interesse stillingen som". Åpne med det
   rollen krever akkurat nå og hva kandidaten har gjort som svarer direkte på
   det. Her hører brukerens egen grunn til å søke hjemme, i brukerens ord.
2. **Kjernebevis (100–140 ord).** Ett bevis fortalt fullt ut: situasjon,
   handling, resultat. Konkrete tall. Eget bidrag skilt fra selskapets.
3. **Kobling til rollen (60–90 ord).** Hvordan beviset overføres til de 2–3
   viktigste oppgavene i annonsen. Ikke en kompetanseliste. Ikke nye påstander.
4. **Spørsmålstegn (0–40 ord, kun ved behov).** Ett åpenbart gap en
   rekrutterer garantert legger merke til, for eksempel manglende tittel eller
   sektor. Svar kort og fremover, aldri forsvarende. Dropp delen hvis det ikke
   finnes et åpenbart gap.
5. **Invitasjon (30–50 ord).** Konkret og billig neste steg, som en samtale på
   15–20 minutter. Ikke "vurder meg for stillingen".

**Slik skiller brevet seg ut fra AI-brev:**
- Ett ærend, ikke tre.
- Brukerens egne svar fra sparringen er råmaterialet. Behold deres ordvalg og
  standpunkt. "Jeg vil ha mer direkte kundeansvar" er bedre enn "jeg søker nye
  utfordringer".
- Konkrete detaljer bare denne personen ville skrevet. Én spesifikk ting fra
  selskapsresearchen som viser at brevet er skrevet til dem, ikke en
  gjenbrukt mal.
- Aldri kopier formuleringer fra annonsen.
- Korte setninger. Ujevne avsnitt. Ingen pynt.
- Ingen punktlister i brevet.
- Ingen åpningsfloskler, ingen avslutningsfloskler.

**Dørtest:** les hver setning og spør om den gjør det lettere å si ja til en
samtale, eller om den prøver å bevise noe. Stryk det siste. Over 450 ord:
kutt et helt spor, ikke bare setninger.

**Faktasjekk og språkvask** kjøres på brevet på samme måte som på CV-en.

**Lever** sammen med en to-linjers beskrivelse av valgt vinkling: hvilket
bevis, hvilken kobling, om et spørsmålstegn ble adressert. Slik kan brukeren
justere uten å lese alt på nytt.

---

## Teknikk for Word-filen

Bruk `docx` (npm) hvis det finnes, ellers `python-docx`. Gjengi alltid til PDF
og bilder for å se resultatet (LibreOffice `soffice --headless --convert-to
pdf`, deretter `pdftoppm -jpeg -r 80`).

Vanlige feil:
- Lag punktlister med listeformat (`LevelFormat.BULLET` i docx-js). Skriv
  aldri `•` som tekst.
- Bruk avsnitts-kantlinje for linjer under overskrifter, ikke tabeller.
- Datoer på samme linje som tittel kan kollidere hvis tittelen er lang. Bruk
  `tittel — selskap | datoer` i én løpende tekstlinje i stedet for tab-stopp.
- Sidestørrelse er A4 (11906 × 16838 DXA) for norske søknader.
- Flytende bilde øverst til høyre: forankre i første avsnitt, plasser mot
  høyre marg, la teksten flyte rundt på venstre side, og legg ekstra
  avstand etter siste linje ved siden av bildet slik at en horisontal linje
  ikke treffer bildet.
- Holde to sider: stram inn marger (ca. 1,2–1,3 cm topp og bunn), avstand
  mellom avsnitt og selskapsbeskrivelser før du kutter innhold.
- Bruk `keepNext` på overskrifter og rolleoverskrifter så de ikke blir enslige
  nederst på siden.
- Hvis et miljø ikke lar deg overskrive filer, bruk et nytt filnavn for hver
  versjon.

---

## Kommunikasjon med brukeren

- Vær kort og direkte. Gi leveransen, ikke en forklaring på hvordan du jobbet.
- Skill tydelig mellom fakta, vurdering og anbefaling.
- Stol på brukerens egne rettelser. Når brukeren endrer en tekst selv, behold
  endringen i neste versjon og gjør ikke om på den.
- Si fra hvis du endrer noe brukeren ikke ba om (for eksempel en avkuttet
  setning du rettet), og hvorfor.
- Hvis du er usikker på et faktum, spør. Ikke gjett.
- Ikke bruk emojier, skillelinjer eller overdrevne adjektiver.

*Versjon 1.1: spør om LinkedIn-adresse hvis den mangler*
*Versjon 1.2: eksplisitt deteksjon av aktivitet uten evidens, regler for tallspørsmål og måltall-atom fra brukerens svar*~~~~
