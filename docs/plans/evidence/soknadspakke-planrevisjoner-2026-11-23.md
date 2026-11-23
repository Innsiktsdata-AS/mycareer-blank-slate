# Søknadspakke – Codex sin kontroll av Lovable-planen

Versjon 1.0 · 23. november 2026 · Kun planlegging

Autoritativt forslag: [samlet implementeringsplan 2.0](../soknadspakke-implementeringsplan-v2-2026-11-23.md). [Forberedt frontendarbeidsordre 2.0](../soknadspakke-lovable-arbeidsordre-v2-2026-11-23.md) konkretiserer UI-ansvaret. [Lovables siste plan](lovable-soknadspakke-frontendplan-revidert-2026-11-23.md) er kopiert ordrett fra `.lovable/plan.md` i commit `8cb5f680d14401da3dcac7b89ad89856fef93c96`.

## Faktisk gjennomført frem-og-tilbake

| Planrunde | Lovable-commit | Codex sin vurdering og oppfølging |
|---|---|---|
| Opprinnelig frontendkart | `987b92c` | Bekreftet gjenbruk, stubber, ubrukt belegg-panel og manglende pakkerute. Laget samlet backend-/frontendplan. |
| Revidert frontendplan v2 | `42d4aa3` | Avklarte ruting, aktiv faktabekreftelse, brukerens prioritering, motivasjon og dokumentgodkjenning. Fant feil i package-only faktavalg, sertifikatblokkering, generisk svarvalg og motivasjonssperre. Sendte seks konkrete rettelser. |
| Frontendplan v3 | `5087d45` | Kontrollerte de seks rettelsene. Presiserte at manglende registrert løyve ikke er bevist manglende kvalifikasjon, at F8 kommer før sluttgodkjenning/eksport og at senere lanseringsvalg fortsatt er åpne. |
| Presisert frontendplan v3 | `8cb5f68` | Leste den faktiske committede planen. De sentrale rettelsene er innarbeidet. Foreslåtte kontrakter må konkretiseres i P0 før integrasjon. Ingen nye UI-beslutninger kreves fra Henrik for å ferdigstille forslaget. |

Alle tre oppfølgingsmeldinger ble sendt med `plan_mode=true` og uttrykkelig uten mandat til appkode, databaseendring eller publisering. De reviderte en ventende plan; `respond_to_approval` ble ikke brukt. Siste kjøring står ved `plan--show` for `.lovable/plan.md`, med commit `8cb5f68`. Dette er et ventende godkjenningspunkt; byggegodkjenning er ikke gitt.

## Hva kontrollen faktisk beviste

- `git fetch origin` hentet de konkrete commitene, deretter ble filinnhold og endringsomfang lest fra git.
- Samlet diff fra appbaseline `731463d` til `8cb5f68` endrer bare `.lovable/plan.md`: 130 tillegg og 83 slettede linjer. Ingen appkode er endret i disse planrundene.
- Lovable forsøkte å skrive en separat v2-planfil, men den finnes ikke i den committede diffen. Derfor er den faktiske aktive planfilen og git-historikken kilden; et verktøykall i agentens tekst er ikke bevis på lagret fil.
- Den prosjektbundne databasekanalen fungerte for metadata-SELECT. [Resultater](soknadspakke-databasemetadata-2026-11-23.json) er bevart uten karriere-/persondata. Det er ingen migrasjon eller runtime-/brukerisolasjonstest.

## Faglige regler som nå henger sammen

1. Dokumentert treff, uregistrert erfaring og bekreftet udekket krav holdes fra hverandre. Formelle krav uten kjent belegg vises som ikke bekreftet, og utløst avklaring kan oppdage fornyelse eller et annet gyldig dokument.
2. Ny erfaring/resultat bekreftes aktivt og lagres kanonisk før bruk. «Bruk i denne søknaden» omgår ikke faktareglene. Motivasjon/vinkling/preferanser kan beholdes i pakken; varig gjenbruk krever eget valg.
3. Egenopplysning er ikke dokumentverifisering. Kilde, godkjenningsstatus, dokumentasjonsstyrke, estimatstatus og gyldighet beholder hver sin betydning.
4. Brukerens prioritering påvirker utvalget og forklares. Rangering kan ikke oppgradere rolleansvar, erstatte obligatorisk løyve med overførbar erfaring eller fjerne kontroll av låst tekst.
5. Historisk sertifikat kan omtales korrekt. Påstand om gyldig autorisasjon krever aktuelt belegg; hele CV-en blokkeres ikke bare fordi et historisk kurs er utløpt.
6. Usikker motivasjon er et legitimt svar. Utforsking og et nøkternt brev er mulig uten oppdiktet interesse for selskap/kultur. Svarvalg følger spørsmålstype.
7. F8-vurdering inngår før sluttgodkjenning og endelig eksport av en ny versjon. Intervjuspørsmål er frivillige å besvare. Historiske godkjente filer beholdes med opprinnelig kontekst.

## Presiseringer til kontraktarbeidet i P0

- Lovables tekst om «Begrenset – uten websøk» skal vises bare når research faktisk mangler websøk, slik samlet plan og arbeidsordre allerede angir.
- `updateBlock` må bevare lås og samtidig ugyldiggjøre berørt kontroll/godkjenning. Historisk godkjenning beholdes på den gamle uforanderlige versjonen, ikke fjernes fra historikken.
- `approveDocumentVersion` må håndheve eier, eksakt revisjon/hash, fersk kontroll og nødvendig vurdering. UI-knapp er ikke autorisasjon.
- Avklar typed kommando for fremhevingsprioritet og utforsking av motivasjon; unngå at `saveIntake` får skjulte sideeffekter. Navn i Lovable-planen er forslag.
- Fullfør effektive privilegier, testmiljø, aktivt migrasjonsspor og faktisk dokumentruntime før bygging/integrasjon krever dem. Pris, kvote og KI-merking avklares før relevant brukeråpning.

## Status

Implementeringsforslaget er ferdigstilt og faglig gjennomgått i flere runder. Ingen appimplementering, modelltest, ende-til-ende-test eller dokumentrendering er utført. Slike tester er planlagte akseptansekrav. Dokumentleveransen kontrolleres for lokale lenker, kildehash, JSON-format og git-whitespace før lokal commit. Mobilkanal er utsatt etter Henriks uttrykkelige svar; varsling i denne chatten brukes inntil videre.
