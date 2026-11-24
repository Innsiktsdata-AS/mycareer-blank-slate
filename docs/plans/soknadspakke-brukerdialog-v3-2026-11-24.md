# Søknadspakke: brukerstyrt gjennomgang av treff og svar

Versjon 3.1 · 24. november 2026 · Godkjent av Henrik; implementert lokalt med kontrakt 1.2

Dette tillegget konkretiserer Henriks gjennomgang av egenbrukertesten: brukeren skal kunne korrigere og supplere høydepunkter og treff, svare på ett spørsmål om gangen og godkjenne AI-forslag til formulering og klassifisering etter hvert svar. Det bygger på [implementeringsplan v2](soknadspakke-implementeringsplan-v2-2026-11-23.md) og erstatter beskrivelsen av den lange samlede spørsmålsflaten. Eksisterende fem hovedfaser og faktaregler beholdes.

## Utgangspunkt før gjennomføring

Gjennomgått lokal kode: `2cdd0c9`, gren `codex/egenbruker-test-2026-11-23`. `MatchingPhase` i `src/components/application-package/package-workspace.tsx` viser høydepunkter som avkrysningsvalg, treff som lesetekst og alle spørsmål samtidig. Faktagrunnlaget vises to ganger. Svar ligger i komponenttilstand frem til samlet `submitAnswers`. Etter samlet innsending foreslår `fact_changes` nye fakta; `confirmFactChanges` gir eksplisitt bekreftelse og tillater redigering. Dette oppfyller ikke kravene nedenfor.

Lovable er kontrollert på SHA `8cb5f680d14401da3dcac7b89ad89856fef93c96`; den lokale søknadspakken er fortsatt ikke integrert der. Lovable har fått kravene som en analyseoppgave og skal ikke bygge mot prosjektets gamle plassholdere. Ingen UI-kode, modellprofil, database eller pågående brukerutkast er endret under denne planleggingen.

## Brukerreisen

### 1. Hva vil du fremheve?

Vis en kort, sammenfoldbar oversikt over anbefalte høydepunkter med hvorfor de er relevante. Hvert høydepunkt får «Ta med», «Utelat» og «Legg til eller korriger». Brukeren kan også velge «Legg til noe som mangler» og hente annet godkjent belegg fra profilen.

Å endre prioritering endrer bare denne søknadens vinkling. «Legg til eller korriger» åpner ett kort med et enkelt stikkordfelt. Der skiller vi mellom å endre beskrivelsen for søknaden, rette en konkret feil i profilgrunnlaget og legge til en ny opplysning. Brukeren skal ikke måtte lære datamodellen. Ved profilretting vises før og etter, og den opprinnelige opplysningen oppdateres først etter særskilt bekreftelse gjennom godkjent serverflyt. En ny eller korrigert faktisk påstand blir ikke godkjent bare ved at den er skrevet inn.

### 2. Er AI-vurderingen riktig?

Vis «Foreløpig vurdering: Delvis» sammen med kort begrunnelse og tilgjengelig belegg. Alle krav får «Suppler eller korriger». Når kortet åpnes, kan brukeren velge «Stemmer», «Jeg har mer erfaring å vise» eller «Dette stemmer ikke», og skrive fritekst/stikkord. Koblingen til akkurat dette annonsekravet bevares.

Ingen må gjennomgå alle ti delvise treff. Oversikten er frivillig å åpne, og korrigering vises ett kort om gangen. Ny informasjon kan samtidig støtte flere krav; den skal ikke registreres flere ganger eller utløse gjentatte spørsmål. Brukeren kan velge annet eksisterende godkjent belegg uten å måtte skrive fakta på nytt.

AI-statusen overskrives ikke manuelt. Etter godkjente relevante faktatillegg får brukeren en oppdatert vurdering med forklaring av hva som endret seg. Den tidligere vurderingen beholdes som historikk. Ønsker om sterkere fremheving alene oppgraderer ikke belegg eller matchstatus.

### 3. Ett spørsmål – ett forslag – din godkjenning

Vis ett relevant hovedspørsmål om gangen med «Spørsmål 2 av 5», fremdrift og «Tilbake»/«Neste». Fem er en øvre grense, ikke et mål. Hvert spørsmål har ett forståelig hovedtema; unngå flere urelaterte spørsmål inne i samme kort. Gi en kort forklaring av hvorfor svaret hjelper. Tilby «Usikker», «Ingen erfaring», «Kan ikke tallfeste» og anslag der det er relevant.

1. Brukeren skriver med egne ord eller i stikkord. Utkast lagres på serveren; «Lagret» vises først ved serverkvittering.
2. «Lag forslag til formulering» starter AI. Skriving, autolagring og navigering starter ikke AI.
3. Vis originalsvaret og en kort, ryddig formulering. Originalen er lett tilgjengelig; på mobil kan den foldes inn for å holde kortet kort.
4. Vis hva som foreslås brukt som erfaring/ansvar, resultat, kompetanse, utdanning eller sertifikat/løyve. For hver opplysning vises tekst, rolle/kontekst og eventuell periode/gyldighet. Kildesitat kan åpnes ved behov.
5. Brukeren kan redigere, avvise eller godkjenne forslagene før hen går videre. «Bruk formuleringen i denne søknaden» og «Bekreft og lagre opplysningen i karrieregrunnlaget» er separate, tydelig forklarte beslutninger.

Samme kortflyt gjenbrukes for frivillige tillegg til høydepunkter og treff. Brukeren skal ikke måtte finne et annet spørsmål for å rette et bestemt treff.

### 4. Kort oversikt før CV

Vis valgte fremhevinger, godkjente formuleringer, nye/rettede fakta og det som fortsatt er uavklart. Ingen endringer skjules i et samlet ja. En avsluttende bekreftelse gjelder nøyaktig den gjennomgåtte versjonen. Valgfrie hopp eller ærlige «vet ikke»-svar sperrer ikke CV. Systemet utelater påstander det mangler bekreftet grunnlag for. Det skal ikke kreve at brukeren dokumenterer at alle jobbkrav er oppfylt for å kunne lage en søknad.

## Klassifisering og hva godkjenningen betyr

**Henriks bindende presisering ved godkjenning:** Brukerbekreftelse er tilstrekkelig til at kompetanse, resultater, sertifiseringer/løyver og erfaring kan brukes i CV og søknadsbrev. Det kreves ikke eksternt dokument, resultatrapport eller tredjepartsbekreftelse. Opplysningen merkes internt som «Brukerbekreftet». Dokumentasjon kan knyttes til senere, for eksempel sertifikat, resultatrapport eller referat fra leder, kunde eller partner. Det styrker kildegrunnlaget for samme opplysning og bevarer brukerbekreftelsen og historikken. Manglende vedlegg betyr ikke manglende kompetanse eller ugyldig kvalifikasjon. Kjente utløpsdatoer og det brukeren faktisk bekrefter skal fortsatt gjengis presist.

| Opplysning | Bruk og kontroll |
|---|---|
| Erfaring/ansvar | Behold riktig rolle, eget bidrag og kjent periode. Profilretting knyttes til opprinnelig oppføring og vises som før/etter. |
| Resultat | Knyttes til riktig erfaring. Kvalitativ effekt er gyldig; tall og datoer skal komme fra brukeren/kilden. Anslag merkes. |
| Kompetanse | Direkte brukerbekreftet kompetanse kan brukes uten vedlagt dokument eller separat resultat. Et konkret brukseksempel kan foreslås for bedre tekst. Kompetanse som AI bare utleder, krever brukerbekreftelse før bruk; automatiske kompetanseforslag fra karrieremateriale følger fortsatt evidensregelen. |
| Sertifikat/løyve | Behold korrekt betegnelse, eventuell klasse, utsteder og kjent gyldighet. Ukjent gyldighet forblir ukjent og gir ikke påstand om aktuell autorisasjon. |
| Motivasjon, ønsker og vinkling | Brukes som brukerens innspill til denne søknaden. Det skal ikke gjøres om til tidligere erfaring eller prestasjon. |

«Bruk formuleringen» kan aldri omgå faktagodkjenning. Faktiske karrierepåstander må oppfylle samme godkjenningsregler som ellers. Brukerbekreftet betyr ikke dokumentert eller kontrollert av en tredjepart. Omformulering er heller ikke en ny uavhengig kilde: de opprinnelige stikkordene beholdes med versjon og ordrett sitat. Vesentlige nye påstander som brukeren skriver ved redigering, registreres som ny egenopplysning før ny gjennomgang.

## Kontrakt og fordeling for Codex og Lovable

Operasjonene er nå implementert og testet i lokal kontrakt 1.2. Se [leveranse- og teststatus](../operations/soknadspakke-dialog-v3-teststatus-2026-11-24.md) for faktisk omfang, migrasjon, kontroller og grenser. De er ennå ikke publisert på produksjonsnettsiden.

| Operasjon | Krav til serveren og grensesnittet |
|---|---|
| Lagre kortutkast | Lagre referanse til spørsmål/krav/høydepunkt/fritt innspill, original tekst, svarvalg og revisjon. Valider eierskap og tilhørighet til riktig pakke/revisjon. Bruk forventet utkastversjon og bevar brukerens tekst ved konflikt. |
| Lagre fremhevingsvalg | Hold prioritering/utelating og begrunnelse atskilt fra kanoniske fakta. Behold valgene når AI-matching oppdateres. |
| Foreslå formulering og klassifisering | En avgrenset bakgrunnsjobb på en bestemt kildeversjon. Resultatet inneholder formulering og forslag med type, kildeutdrag, rolle-/resultatkobling og eventuell gyldighet. Ingen automatisk godkjenning. |
| Godkjenn formulering | Bind beslutningen til utkastversjon og forslagets hash. Endret svar gjør det tidligere forslaget utdatert. En sen AI-jobb får ikke overskrive nyere arbeid. |
| Bekreft eller avvis fakta | Utvid eksisterende eksplisitte godkjenningsflyt til kortkontekst. Bevar service-only skriving, sporbarhet, validering og idempotens. Direkte brukerbekreftet kompetanse trenger ikke separat resultat eller dokument. Eksisterende feil rettes gjennom før/etter-gjennomgang, ikke direkte fra nettleseren. |
| Oppdater treff | Kjør ny samlet vurdering når relevante godkjente fakta endres. Vis gammel/ny vurdering med begrunnelse; ikke kjør ved ren navigering eller utkastlagring. |
| Fullfør gjennomgangen | Valider nødvendige svar og godkjenninger på én konsistent versjon; gi serverbestemt neste steg. Gjenbruk eksisterende CV-/brevkontroller og versjonshistorikk. |

Avklarte tilstander: Ikke startet → Utkast lagret → Forslag klart → Avklart, med egne «Hoppet over», «Må avklares», «Lagringsfeil» og «Forslaget er utdatert». «Avklart» betyr ferdig behandlet av brukeren, ikke at jobbkravet er oppfylt. Fremdriften må ikke vise et ubekreftet AI-forslag som godkjent fakta.

Ved flere faner skal konflikt håndteres uten at tekst kastes. Serveren må ikke tilby en innlastingsknapp som sletter et uinnsendt utkast i grensesnittet. Nettfeil viser at siste endring ikke er lagret og gir mulighet til å prøve igjen. Serverlagret tekst, beslutninger og sist aktivt kort skal overleve ny innlasting.

## Fordeling og rekkefølge

1. **Codex:** ferdigstill versjonert kontrakt, faktaskrivevei for rettelser/kompetanse, kortutkast, kilde-/forslagsversjoner, bakgrunnsjobber og godkjenning. Dokumenter tomme/feil/ventende/suksesstilstander med syntetiske eksempler.
2. **Lovable:** bygg korte kort, oversikt ved behov, ett spørsmål om gangen, fremdrift, redigerings- og godkjenningsflater på den avtalte kontrakten. Norsk i hele grensesnittet og AI-begrunnelsene; dokumenttekst følger valgt dokumentspråk. Bruk ekte serverlagring og ingen knapper som bare viser en melding.
3. **Codex:** integrer mot riktig lokal implementasjonsgren, gjennomgå Lovables endringer og kjør kontrakt-/sikkerhets-/arbeidsflytkontroller. Behold eksisterende testpakke og registrerte brukersvar.
4. **Felles gjennomgang:** test mobil/desktop, navigering/ny innlasting og et ekte eksempel fra stikkord til forslag, brukerbekreftelse, oppdatert treff og CV. Henrik beholder beslutningene om fakta, motivasjon og endelig dokumentgodkjenning.

Ingen endring skal bygges mot gamle plassholdersider eller ukjente endepunkter. Lovable får en konkret frontendbestilling først etter gjennomgått kontrakt og byggeavklaring. Denne planen endrer ikke publisering eller produksjon.

## Kostnad og godkjenningskriterier

Eksisterende pakkegrenser på USD 2 og 24 modellkall beholdes. Uendret kildeversjon gjenbruker samme jobb/forslag. Frivillige korreksjoner kan samles til én eksplisitt behandling, mens hovedspørsmål gir formuleringsforslag etter hvert svar. Unngå gjentatt faktaregistrering og nye fullanalyser for samme innspill. Modellvalg og outputgrenser verifiseres med reelle eksempler før kvalitet/kostnad loves.

Leveransen er godkjenningsklar når:

- Hvert høydepunkt og hvert treff kan suppleres eller korrigeres fra sin egen kontekst.
- Brukeren slipper en obligatorisk runde gjennom alle høydepunkter og alle delvise krav.
- Bare ett hovedspørsmål er aktivt om gangen, med korrekt fremdrift, tilbake, oversikt og valgfri hopping.
- Stikkord blir et redigerbart forslag og synlige klassifiseringsforslag som brukeren kan godkjenne eller avvise.
- Nye påstander, tall, datoer, kompetanse og aktuell autorisasjon slipper ikke gjennom uten riktig grunnlag/bekreftelse.
- Tekst og godkjenningsstatus overlever oppdatering; samtidige endringer og gamle jobbsvar håndteres uten datatap.
- Nytt svar ugyldiggjør gammelt forslag, og endret godkjent grunnlag gir synlig oppdatert treffvurdering.
- UI viser reell lagrings-/jobbstatus, ivaretar tastatur/fokus/skjermleser og fungerer på mobil uten brede tabeller eller parallelle spørreskjema.
- Eksisterende pakker kan gjenopptas uten å slette tidligere svar eller dokumenter. Ingen ekstra betalte kall utløses ved sidevisning eller autolagring.

## Kilder

- Henriks direkte tilbakemelding i denne samtalen, 24. november 2026.
- Lokal kode `2cdd0c9`: `package-workspace.tsx`, `contract.ts`, `service.server.ts`, `worker.server.ts`, `storage-types.ts` og gjeldende `AGENTS.md`.
- Lovable-prosjekt `4cf3d398-92d8-4618-910c-9be52ac97cf5`, planinnspill sendt som `umsg_01m86gknrxfheb8vhw6h8j3ygh`, mottatt svar `main:agent#00000002395341#don:D4YFTSEW`.
- Codex sin kvalitetssikringsrunde sendt som `umsg_01m86gp3dhfk8bm4rtdpam0p5s`, revidert svar mottatt som `main:agent#00000002395359#don:TJKDQPA5`.

Codex har korrigert tre upresise formuleringer i Lovables reviderte svar: handling for supplering gjelder **alle** treffstatuser; alle faktapåstander har fortsatt godkjenningskrav, ikke bare aktuell autorisasjon; og de foreslåtte nye operasjonene finnes **ikke** i dagens kontrakt 1.1. En AI-formulering er en avledet versjon av brukerens kilde, ikke en uavhengig ny kilde. Denne planen eier disse presiseringene.
