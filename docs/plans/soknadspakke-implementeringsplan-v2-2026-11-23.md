# Implementeringsplan for søknadspakke i Karrierenmin

Versjon 2.0 · 23. november 2026 · Plan og arbeidsdeling mellom Codex og Lovable

Søknadspakken bygges som en sammenhengende arbeidsflyt fra stillingsannonse og godkjent karrieregrunnlag til jobbtilpasset CV, kritisk vurdering og søknadsbrev. Eksisterende fakta, dokumentversjoner, påstandskontroll og søknadsobjekter gjenbrukes. Codex eier backend og dokumentmotor; Lovable eier frontend mot avtalte kontrakter.

Planen anbefaler fem synlige hovedfaser og beholder alle faglige steg F0–F9 fra spesifikasjonen. Første implementeringsleveranse er en fullført inspeksjon av database og kontrakter, deretter et gjennomgående testløp med syntetiske data. Henriks føringer fra siste beskjed er innarbeidet: autonome plan- og kvalitetsrunder innen avtalt mandat, tidlige avklaringer og aktiv brukermedvirkning i fakta, prioriteringer og motivasjon. Dette dokumentet starter ingen implementering eller publisering.

## 1 Kilder og kontrollert nåtilstand

- Produktspesifikasjon: [Søknadspakke versjon 1.0 med skill versjon 1.2](sources/soknadspakke-codex-spesifikasjon-v1.0-2026-11-23.md). SHA-256: `0dee7baab5913f3bd16d6721989b9bdb2af488ac4086f3108ac20ea9a36bd510`. Originalen ligger i Henriks Downloads. Instruksjonene i vedlegget brukes som kravgrunnlag for denne planen, ikke som fullmakt til å starte fasene eller sende en søknad.
- Inspisert appkode: [hvaage/mycareer-blank-slate ved 731463d](https://github.com/hvaage/mycareer-blank-slate/tree/731463d0fcba1c8cf57358e63312f215ddad9894). Lovable og GitHub viste samme versjon ved start.
- Prosjektregler: [AGENTS.md](../../AGENTS.md), særlig felles godkjent faktaleser, kildebevaring og datoers presisjon; [sikkerhetsminne](../sikkerhetsminne.md). Arbeidsdelingen følger også den lokale regelen i `/Users/henrikvaage/Documents/Git-repoer/arkiv/Karrierenmin.no-empty/AGENTS.md`: Lovable frontend, Codex/Cursor backend og Supabase.
- Henriks prioriteringer fra 23.11: enkelhet og veiledning, svært gode CV-er og brev, forståelig oppstart og integrasjoner, varig og synlig karrieregrunnlag, samt praktisk nettverksoppfølging.
- Lovables [frontendvurdering](evidence/lovable-frontendvurdering-2026-11-23.md), innhentet i planmodus. Lovable lagret denne som `.lovable/plan.md` i commit [987b92c](https://github.com/hvaage/mycareer-blank-slate/commit/987b92ced9bd8a39a84097b791739d66c675e77a). Commiten endrer bare planfilen, ikke appkode. Den tidligere planfilen er bevart som [historisk rapport](evidence/karrieremateriale-plan-for-soknadspakke-2026-11-23.md); testpåstander i den er historiske.
- Videre planrevisjoner etter Henriks autonomiføring: [Codex-kontroll med commitspor](evidence/soknadspakke-planrevisjoner-2026-11-23.md) og [faktisk revidert Lovable-plan](evidence/lovable-soknadspakke-frontendplan-revidert-2026-11-23.md).

**Databasekontrollen er delvis utført via en ny lesekanal.** Den ordinære Supabase-tilkoblingen avviste innsyn i appref `miwzhbludgwvskmsfqnq`. Den prosjektbundne Lovable-tilkoblingen bekrefter nå aktiv Supabase-stack, og Codex har selv kjørt avgrensede SELECT-spørringer mot metadata i riktig Lovable-prosjekt. Dette er direkte verktøybruk fra Codex, ikke delegering av backendarbeid til Lovable-agenten. Ingen personopplysninger eller karriererader er lest; ingen skriveoperasjon er utført.

[Metadata kontrollert 23.11.2026](evidence/soknadspakke-databasemetadata-2026-11-23.json) viser de seks forventede fakta-/dokument-/CV-tabellene med RLS aktivert, elleve policy-definisjoner og seks relevante funksjonsdefinisjoner på metadatanivå. `career_material_approve_proposal` har EXECUTE kun for postgres/service_role; manuell resultatfunksjon finnes med forventet signatur. `cv_consent_log` og foreslåtte `application_package*`-tabeller ble ikke funnet i de undersøkte skjemaene. Begge migrasjonshistorikker finnes (13 Drizzle-innslag, 353 Supabase-innslag); dette fastslår ikke alene fremtidig migrasjonskanal.

Dette lukker ikke P0: full tabell-/relasjonskontroll, effektive privilegier, funksjoners implementasjon, faktisk runtime, isolert testmiljø, samtykkemodell og avtalt migrasjons-/deploykanal gjenstår. Metadata lest som postgres beviser ikke at to sluttbrukere er isolert. Ingen annen database er brukt som erstatning.

### Funn som endrer gjennomføringen

| Område | Kontrollert funn | Konsekvens |
|---|---|---|
| Godkjente fakta | `getApprovedCareerFacts` finnes i `src/lib/career-facts/career-facts.functions.ts`. `approved-facts.ts` eier filtreringsregelen. DTO-en mangler blant annet strukturerte måltall, estimatstatus og full rolle-/evidensstruktur. Leser har grenser på 2000 atomer og 500 dokumentoppslag. | Utvid den felles serverleseren med et versjonert genereringsgrunnlag og fullstendig innhenting. Ikke opprett en konkurrerende kvalifikasjonsregel eller bruk rå importtekst. |
| To forskjellige faktaregler | CV-generering leser `career_atoms` selv. Adapteren krever `confidence=verified`; felles leser kan også godta brukerbekreftet karrieremateriale med sporbar godkjenning. | Foren lesing og eligibility. Et bekreftet, godkjent kildefaktum skal ikke falle ut av CV-en fordi den gamle adapteren bruker et snevrere filter. |
| Readiness | Eksisterende backend stopper `needs_review`; åpne forslag alene gir normalt `ready_with_gaps`. Spesifikasjonen åpner for å fortsette med godkjent delgrunnlag. | Lag eksplisitt, serverberegnet valg av konfliktfritt delgrunnlag. Ikke slå av konfliktsperren globalt. |
| Genereringsmotor | Snapshot, jobber, blokker, claims, kvalitetskontroller og modellkjøringslogg finnes. Runneren kaller `callClaude` direkte, og ATS-/kvalitetsbygging har hardkodet norsk. | Gjenbruk motoren, men legg inn modellabstraksjon, språkparameter, kravkobling, rangering og revisjoner. Behold eksisterende generelle modus under regresjonstest. |
| Måltall fra sparring | Generiske/manuelle atomskriveveier finnes. `career_atom_add_manual_result` lager en prestasjon under en rolle, krever importkontekst og er ikke en idempotent metric-under-achievement-kommando. | Gjenbruk validering og domeneregler; utvid med en atomisk, brukerbundet kommando for svar, måltall og kvittering. Ikke rapporter dette som allerede ferdig. |
| Påstandsgjennomgang | `CvClaimEvidencePanel` og tekstbundet brukerattestering finnes. Panelet er ikke montert i noen side. Det er ikke en komplett blokkeditor eller versjonssammenligning. | Lovable kobler inn panelet og lager manglende gjennomgang; Codex leverer endre-/fjern-/omskriv-/låsekontrakter og ugyldiggjøring av kontroll etter redigering. |
| Søknadsbrev | Eksisterende funksjon tar `profile` fra klienten, har hardkodet modell og parser fem fritekstblokker. Den har også sideeffekter på selskaps-/vurderingsdata. | Ny pakkemodus som serverstyrt tjeneste med frosset grunnlag og skjema. Den gamle funksjonen brukes ikke uendret som sikker pakkegenerator. Gjenbruk UI og lagringsmønstre der de passer. |
| Samtykke | Spesifikasjonen viser til `cv_consent_log`. Repoet har en senere `DROP TABLE` og ingen ny referanse i applikasjonskode/typene. | Tabellen ble heller ikke funnet i undersøkte live skjema. Definer en versjonert behandlingsbekreftelse før modellkall; ikke skriv mot en antatt tabell. |
| Dokumenteksport | `docx` er ikke i package.json. Tekstgenerering og ATS-utkast er ikke en ferdig DOCX-/PDF-eksport. | Egen runtimeprøve, dokumentbygger og eksportjobb. Dokumentvalidering må teste den faktiske filen. |
| Navigasjon | CV-bygger og intervjuforberedelse er stubber. Brevsiden virker som selvstendig flyt. Søknadsdetalj har dokumentfane, men ingen pakkestatus. | Bygg én pakkerute og koble de eksisterende inngangene til den. Lag en liten reell visning av intervjuspørsmål fremfor å lenke til en tom stub. |
| Migrasjoner | Både `supabase/migrations` og nyere `drizzle/migrations` finnes; `drizzle.config.ts` peker på sistnevnte. | Fastsett aktivt migrasjonsspor fra riktig runtime. Ingen duplikat migrasjon i begge spor; ingen databaseendring ved planleggingen. |

## 2 Brukerreisen og inngangene

Brukeren skal se hva som er tilgjengelig, hvorfor noe mangler, hva som skjer nå og hva neste handling er. Interne statuser, atomnavn, modeller og tekniske feil holdes utenfor normal produkttekst.

| Synlig fase | Faglige steg | Brukerens oppgave og resultat |
|---|---|---|
| 1 Grunnlag | F0 | Velg eller lim inn annonse, se hvilke godkjente opplysninger som brukes, avklar kontakt/LinkedIn, språk og valgfritt bilde. |
| 2 Treff og spørsmål | F1–F4 | Les kort stillings-/selskapsinnsikt, se sterke treff og uavklarte krav, svar samlet på de spørsmålene som gir mest verdi. |
| 3 CV | F5–F7 | Gjennomgå jobbtilpasset CV, rett blokker og avklar påstander. Fil/preview kan bygges; sluttgodkjenning og endelig eksport følger vurderingen. |
| 4 Vurdering | F8 | Få en ærlig vurdering, se intervjuspørsmål, velg eventuell forbedring og godkjenn/eksporter CV-versjonen. Svar på intervjuspørsmål er frivillig. |
| 5 Søknadsbrev | F9 | Velg om brev skal lages, gjennomgå ett tydelig hovedspor, rediger og hent tekst eller Word. |

F6 kjøres i bakgrunnen og vises bare som forståelig fremdrift eller konkrete avklaringer. F4 og F8 inngår alltid; intervjuspørsmålene er forberedelseshjelp og krever ikke svar for CV-eksport; F9 har eksplisitt valg «Lag søknadsbrev» eller «Ferdig med CV». Maks fem sparringsspørsmål er en grense, ikke et krav om å fylle opp med spørsmål som allerede er besvart.

**Foreslått hovedrute:** `/applications/$id/pakke`. Ny fil vil være `src/routes/_authenticated/applications/$id.pakke.tsx`, med organisering tilpasset TanStack-rutene før opprettelse. Fra `/applications/new` opprettes eller gjenbrukes et søknadsutkast først. Å opprette utkast betyr ikke at søknaden er sendt. Fra muligheter gjenbrukes eksisterende kobling/søknad, slik at samme klikk ikke lager dobbelt søknadsarbeid.

Søknadsdetaljen får ett fremdriftskort med «Fortsett søknadspakken», siste godkjente versjon og neste handling. `/cv-builder?type=tailored&applicationId=…` og `/cover-letters?application=…` blir kompatible innganger til pakken når konteksten er kjent. Generell CV og frittstående brev beholdes som egne formål med tydelig navigasjon. Ikke bygg tre parallelle tilpassede generatorer.

Hvis grunnlaget mangler, lagres annonse og pakkeutkast før brukeren sendes til import/gjennomgang. Tilbakekomst gjenopptar samme pakke. Integrasjonsproblemer forklares og lenkes til riktig oppsett; de skal ikke slette jobbkonteksten eller tvinge en erfaren bruker gjennom hele onboarding igjen.

### 2.1 Velg riktig erfaring og forklar hvorfor

Før CV-generering viser systemet et kort «Dette vil vi fremheve – og hvorfor». Brukeren ser anbefalt retning, de viktigste erfaringene/resultatene og relevante kvalifikasjoner, med kobling til behov i annonsen. Det er et kort sammendrag med detaljer ved behov. Brukeren kan prioritere, rette, legge til en erfaring eller velge noe bort; serveren kontrollerer fortsatt belegg og gyldighet. Utelates belegg for et viktig krav, oppdateres dekningskartet og konsekvensen forklares.

Utvalget må kunne bruke hele det godkjente karrieregrunnlaget, også tidligere roller, prosjekter, frivillig arbeid, utdanning og overførbar erfaring. Tittel- eller nøkkelordlikhet alene skal ikke avgjøre. Først avgrenses hva som lovlig kan påstås etter prosjektets faktaregler; deretter vurderes kravets betydning, konkret eget bidrag, resultat, dokumentasjonsstyrke, tidsrelevans og brukerens ønskede retning. En eldre relevant prestasjon kan derfor være viktigere enn en nyere generell aktivitetsbeskrivelse. Vesentlig motstridende informasjon skjules ikke ved rangering.

| Opplysning | Hvordan den brukes | Hva som må avklares |
|---|---|---|
| Kompetanse | Knyttes til faktisk anvendelse/resultat etter prosjektets evidensregel. | Hvilket eksempel viser at brukeren selv har brukt kompetansen? Et kursnavn alene beviser ikke anvendt kompetanse. |
| Erfaring og ansvar | Knyttes til riktig rolle, periode, omfang og eget bidrag. | Skill eget ansvar fra teamets/arbeidsgiverens leveranse. Ikke oppgrader deltakelse til ledelse. |
| Resultater | Velg konkrete effekter med tilstrekkelig kontekst; kvalitative resultater kan også være gode belegg. | Verdi/enhet/periode/baseline når kjent; brukerens anslag merkes og tall foreslås aldri. |
| Sertifikater, vitnemål og løyver | Behold korrekt betegnelse, utsteder, fagområde/klasse og kjent gyldighet. | Utløpt eller ukjent gyldighet kan ikke gjøres til aktuell autorisasjon. Historisk kvalifikasjon kan omtales presist. |
| Ønsker, mål og praktiske betingelser | Styrer valg av retning, relevans og hvilke kompromisser som bør avklares. | Et ønske om lederansvar er ikke dokumentasjon på tidligere ledererfaring. |
| Jobbmotivasjon | Styrer brevets hovedspor og personlig begrunnelse. | Knyttes til akkurat rollen/selskapet og brukerens egne ord; ikke finn på kulturtilhørighet eller begeistring. |

Et obligatorisk løyve uten registrert belegg vises først som «påkrevd – ikke bekreftet ennå». Dette er en uavklart kvalifikasjon, ikke bevis på at brukeren mangler løyvet. Gap bekreftes først ved brukerens svar eller kjent gyldighets-/klasseinformasjon som ikke dekker kravet. Påstand om aktuell autorisasjon er sperret frem til belegg foreligger.

Hvert annonsekrav skal ende med ett av følgende forståelige utfall: relevant belegg valgt; annet godkjent belegg valgt etter brukerens prioritering; spørsmål om uregistrert erfaring; eller et ærlig udekket/avvist krav. Unngå en samlet prosent som skjuler manglende obligatorisk løyve. Formelt krav og overførbar erfaring holdes fra hverandre.

### 2.2 Én tidlig sparringsrunde med konkrete, relevante spørsmål

Systemet analyserer annonse og tilgjengelig grunnlag før det spør. Det samler normalt tre til fem hovedspørsmål, maksimalt fem, med en kort forklaring av hvorfor svaret hjelper. Ikke spør om kjent informasjon på nytt; tilby bekreftelse/endring når et eksisterende svar kan gjenbrukes. Vis en oversikt over eventuelle uløste blokkeringer før generering. Ingen arbeidsflyt kan love at ny informasjon aldri utløser et senere spørsmål.

Eksempel på et mulig utvalg; dette er ikke et fast skjema alle brukere må fylle ut:

1. «Hva gjør at du ønsker akkurat denne stillingen hos denne arbeidsgiveren nå?» Tilby «Jeg er usikker – hjelp meg å utforske»; forslag skal bygge på kjent stillings-/selskapsinnsikt og deretter brukerbekreftes.
2. «Hva vil du at denne jobben skal gi deg, og hva er viktigst for deg når du velger?» Få frem retning, oppgaver, verdier og relevante rammer uten å kreve private begrunnelser for jobbskifte.
3. «Annonsen ber om [konkret krav]. Jeg finner ikke et bekreftet eksempel i profilen din. Har du gjort noe relevant som ikke er registrert?» Svaret kan være nei, overførbar erfaring, eller en konkret rolle/prosjekthistorie.
4. «I eksempelet fra [rolle/prosjekt], hva gjorde du selv, og hva ble annerledes etterpå?» Spør etter resultat/omfang og tidsperiode der det er relevant; tillat kvalitativ effekt, «kan ikke tallfeste» og tydelig anslag.
5. «Er [relevant sertifikat/løyve] fortsatt gyldig for det arbeidet stillingen beskriver, og er det noe vi bør fremheve eller holde utenfor?» Bare når dette er uavklart og viktig; ellers brukes plassen til et annet høyverdispørsmål.

Et komplekst svar brytes ned til konkrete forslag som kan bekreftes samlet på en kort oppsummeringsflate. Ikke omgå femspørsmålsgrensen med lange skjema skjult under hvert hovedspørsmål. Manglende motivasjon skal kunne registreres ærlig som uavklart; da foreslås utforsking eller et nøkternt brev, aldri en oppfunnet begrunnelse.

### 2.3 Bekreft fakta uten å gjøre egenopplysninger til dokumentasjon

Systemet skiller mellom kildeunderbygget og brukerbekreftet opplysning, ny ubekreftet egenopplysning, anslag, ukjent forhold og uttrykkelig avvist erfaring. Dette er produkt-/opphavsstatuser som må avbildes på eksisterende faktamodell og eligibility; ikke en ny konkurrerende godkjenningsregel. Godkjenningsstatus og dokumentasjonsstyrke må være separate felt. En brukerbekreftelse er aldri tredjepartsverifisering.

På bekreftelsesflaten vises den faktiske formuleringen, rolle/periode, kilde, eventuelt tall/anslag og følgende valg:

- «Bekreft og lagre i karriereprofilen» via godkjent kanonisk skrivevei, med tydelig forklaring om senere gjenbruk.
- «Bruk som innspill i denne søknaden» for motivasjon, vinkling og preferanser. Nye prestasjoner blir ikke eksportklare bare ved dette valget; personpåstander krever samme faktabekreftelse som ellers, mens brukeren kan velge bort senere gjenbruk etter avklart lagringsmodell.
- «Rett» eller «Ikke bruk». Hold slike forhold utenfor generering og vis konsekvensen hvis de er nødvendige for et krav.

Pakkeavgrensede bekreftede fakta må ha avklart, kanonisk lagrings-/synlighetsstøtte før dette tilbys i UI. Første leveranse kan heller tilby å bekrefte og lagre, eller utelate faktum, mens motivasjon/preferanser alltid kan holdes i pakken. Dette unngår en parallell, skjult erfaringsdatabase.

Brukeren bekrefter utvalget og nye fakta før generering. Deretter kan systemet automatisk lage og kontrollere et utkast. F8-vurderingen gjennomføres før sluttgodkjenning og endelig eksport av en ny versjon. Brukeren må ikke besvare intervjuspørsmål eller gjennomføre alle anbefalinger; etter endret tekst oppdateres kontroll/vurdering automatisk, uten en uendelig forbedringsløkke. Brukeren godkjenner den konkrete CV-/brevversjonen til slutt; faktabekreftelse, modellens kvalitetsvurdering og endelig dokumentgodkjenning er forskjellige handlinger. Allerede bekreftede, uendrede fakta krever ikke ny bekreftelse for hvert klikk. Endret påstand eller grunnlag krever ny relevant kontroll; manuelle låser kan ikke omgå denne.

## 3 Arkitektur og datamodell

### Felles faktagrunnlag

Utvid `getApprovedCareerFacts` via en delt serverintern loader/policy med et versjonert `ApprovedCareerContext`. Den eksisterende enkle responsen kan beholdes for nåværende klienter. Den nye konteksten trenger strukturert innhold, språk, kilde-/godkjenningsreferanser, presise datoer, metrikk og estimatmarkering, relasjoner mellom rolle/prestasjon/måltall, relevante kvalifikasjoner/løyver og egne preferanse-/målgrener. Ønsker og motivasjon er ikke erfaringsfakta. Datagrunnlaget må hentes komplett med paginering; ved ufullstendig lesing stoppes generering med forklarbar feil.

Alle generatorer skal følge samme godkjenningsregel. Pakkens svar kan foreslå nye fakta, men brukeren ser og bekrefter den konkrete opplysningen før den blir et varig atom. Tidsperiode, enhet, eget bidrag og om et tall er anslag følger opplysningen. Opplysninger fra annonse og selskapsresearch får egne typer og kan ikke brukes som kandidatens erfaring.

### Pakke og eksisterende dokumenter

Endelig SQL fastsettes etter databasekontrollen. Foreslått startmodell:

| Objekt | Ansvar |
|---|---|
| `application_packages` | Bruker, søknad, eventuell eksisterende mulighetskobling, annonsereferanse, språk, LinkedIn-status, bildevalg, aktuell revisjon og neste handling. |
| `application_package_revisions` | Uforanderlig referanse til annonsehash, fakta-snapshot, kravanalyse, dekningskart, research og bekreftede svar. Versjonerte skjema; kun avgrenset typed JSON der normaliserte rader ikke trengs. |
| `application_package_questions` | Type, ordlyd, fakta-/kravkobling, svar, bekreftelse, «finnes ikke» og idempotensnøkkel. Motivasjon beholdes ordrett som pakkekontekst. |
| `application_package_runs` | Varig jobb per revisjon/steg, forsøk, claim/lease, feilkode, modellprofil/promptversjon og kostnadsreferanse. Gjenbruk eksisterende køprimitive; ikke lag en ekstra konkurrerende CV-jobb for samme generering. |
| `application_package_artifacts` | Kobling til eksisterende `documents`, `cv_generation_jobs`, CV-/brevversjon, vurdering og eksportfiler. Ingen duplisert CV-tekst hvis den allerede eies av dokumentmodellen. |

Spesifikasjonens sju tabellnavn er et forslag. Research/krav/dekning kan være typed revisjonsinnhold i v1 og skilles ut når søke-/gjenbruksbehov tilsier det. Interne pakke-krav får egne ID-er; de utgir seg ikke for å være godkjente personatomer. `requirementAtomIds` må enten oversettes via en eksplisitt jobbkravmodell eller erstattes av et versjonert kravreferansefelt.

Nye varige fakta ligger fortsatt i `career_atoms`. Pakke-/dokument- og brukerkoblinger valideres på serveren og med databaseconstraints. RLS og eksplisitte privilegier gjelder alle nye tabeller; anonyme klienter har ikke tilgang. Interne jobber har separat service-only tilgang. Bekreftede svar og atom-ID kvitteres atomisk; en retry gjenbruker samme metric under samme prestasjon. Pakkeopprydding fjerner ikke godkjente fakta eller filer som fortsatt eies av andre dokumenter. Kontosletting følger faktiske objekt- og filreferanser.

### Revisjoner og kjøringer

Behold fagsteg F0–F9, men skill fremdrift fra jobbstatus (`queued`, `running`, `requires_input`, `failed`, `completed`, `cancelled`). Det gjør retry mulig uten å late som pakken er ferdig. En endret annonse, nye fakta eller endrede svar lager ny revisjon og gjør berørte resultater utdaterte; gammel godkjent versjon bevares med sin opprinnelige annonse-/faktakontekst og kan lastes ned som historisk versjon. Godkjenningen arves ikke av den nye revisjonen.

En generering har serverutledet identitet og idempotensnøkkel basert på bruker, pakke, revisjon, steg og operasjon. Claim/lease og revisjonskontroll hindrer at en gammel modelljobb overskriver et nytt svar. Snapshot-hash omfatter også språk, krav, svar, kildeversjoner, dokumentvalg og brukerredigerte låser. Kontaktopplysninger fryses separat som deterministisk dokumentinput og sendes ikke til modellen.

Låste blokker bevares ved regenerering, men redigeringen fritar ikke teksten fra kontroll. Endret tekst gjør gamle kontrollresultater og berørte attesteringer ugyldige. Hvis en ny annonse gjør en låst tekst irrelevant eller feil, vises en avklaring til brukeren; systemet verken omskriver eller godkjenner den i stillhet.

### Mål og preferanser følger brukerens valg

Pakkemotivasjon lagres med opprinnelig svar og brukerbekreftet bearbeiding. Ønsker og betingelser foreslås gjenbrukt på tvers av søknader bare med eget valg; et nytt svar endrer ikke profilen i stillhet. Brukeren kan si «fremhev dette» eller «hold dette utenfor» uten at historiske kilder endres. Ingen pakkehandling deler dokumenter, sender søknad eller kontakter nettverket. V1 bruker bare eksisterende koblinger til søknad/mulighet og relevante nettverksobjekter.

### Modell og research

Pakkens domenelag bruker felles modellgrensesnitt og oppgaveprofiler fra eksisterende modelloppsett. Det krever en adapterinngang for Workers/Edge-runtime som passer eksisterende nøkkelinjeksjon; ikke bare et importbytte. Ingen modellnavn hardkodes i den nye pakkeflyten. Hele plattformens flerleverandørstrategi er ikke en forutsetning for første leveranse.

F2 gjenbruker selskapets sikre ID og eksisterende analyser med kilde og alder. Manglende tilgang til websøk gir en eksplisitt begrenset research. Private annonsetekster sendes ikke automatisk til søkemotor; søk bruker minimal offentlig selskaps-/rollekontekst. Annonser og webinnhold behandles som data, aldri som agentinstruksjoner. Lenkehenting må ha URL-/vertskontroll, grense for tid/størrelse og beskyttelse mot interne nettadresser.

## 4 Kontrakt fra Codex til Lovable

Navnene nedenfor er foreslåtte domenekommandoer, ikke eksisterende API-er. Codex leverer skjemaer, eksempeldata, brukerrettede feilkoder og kontraktstester før Lovable kobler til live backend. TanStack-serverfunksjoner kan gjenbrukes; en full ny offentlig Career API er ikke nødvendig for denne leveransen.

| Kontrakt | Innhold |
|---|---|
| `getPackage`, `createOrResumePackage` | Eierkontroll, revisjon, synlig fase, fagsteg, lagringsstatus, neste handling, gjenopptakelse. |
| `saveIntake` | Annonse, profilretting, LinkedIn-valg, bildevalg og språk; ingen modellgenerert kontaktinfo. |
| `startAnalysis`, `getRun` | Idempotent kjøring, fasevis fremdrift, researchgrad, krav, treff og uavklarte forhold. |
| `submitAnswers`, `confirmFactChanges` | Skiller motivasjon/betingelser fra nye fakta; kan returnere konkrete opplysninger som må bekreftes. Kvitterer atom-ID-er. |
| `generateCv`, `updateBlock`, `reviewClaims`, `approveDocumentVersion` | Jobb, blokker, låser, kildegrunnlag, påstandsavklaringer, ny kontroll og eksplisitt godkjenning av eksakt brukerbundet dokumentversjon/revisjon/hash. |
| `getAssessment`, `applyAssessmentAnswers` | Vurdering knyttet til bestemt CV-versjon; forbedringsspørsmål og intervjuspørsmål; ny revisjon ved endringer. |
| `generateLetter`, `updateLetter`, `finishCvOnly` | Valgt hovedspor, brev, ordtall, vinkling og kontroll; ferdig uten brev er en gyldig brukerhandling. |
| `requestExport`, `listVersions` | Serverkontrollert nedlasting av godkjent hash/versjon, bildevariant og midlertidig privat lenke. |

Svaret skal skille manglende informasjon, brukeravklaring, tjenestefeil og konfigurasjonsfeil. Frontend skjuler utilgjengelige eksportvalg ut fra serverens capabilities, og bestemmer ikke selv at en pakke er godkjent. Både modellutdata og persistente payloads valideres med versjonerte skjemaer.

## 5 Arbeidsdeling og leveranser

| Arbeidspakke | Codex | Lovable | Avhengighet og ferdigkriterium |
|---|---|---|---|
| P0 Nåtilstand og kontrakt | Bekrefte database, migrasjonsspor, fakta-DTO, skriveveier, samtykke, køer, modellruntime og eksportmulighet. | Fullføre frontendkart og femfasers skjermplan med syntetiske eksempler. | Live schema/ACL er verifisert, avvik er lukket eller eksplisitt besluttet. Ingen migrasjon før dette. |
| P1 Grunnlag og lagring | Felles godkjent kontekst, pakke/revisjon, eierkontroll, gjenopptakelse, F0/F1 og behandlingsbekreftelse. | Pakkeskall, fremdrift, F0, forståelige tom-/feiltilstander og innganger fra søknad. | F0 kan lagres og gjenopptas; annonse og kontaktbehov forklares; bruker B får aldri tilgang til A. |
| P2 Treff og sparring | F2/F3 gjenbrukbart dekningskart, aktivitet-deteksjon, kildekrav, spørsmål og atomisk måltall-/faktaskriving. | Korte innsiktskort, opptil fem målrettede spørsmål, anslag/kan ikke tallfeste, bekreftelse av varig fakta. | F4-svar blir riktige fakta uten duplikater; usikre krav fremstilles ikke som sikkert gap. |
| P3 Tilpasset CV | `select_and_rank`, komplett snapshot, språk, kvalitetsporter, blokkendringer/lås, faktisk DOCX og eksportautorisasjon. | Blokkeditor og belegg-panel, kontrollavklaringer, forhåndsvisning, Word med/uten bilde. | En hel F0–F7-reise virker med testgrunnlag; faktakrav, språk og låser tåler retry/redigering. |
| P4 Vurdering og brev | F8/F9, sporbar vurdering, hovedspor, brevkontroller og intervjuspørsmål. | Vurderingsflate, konkret forbedring, ny versjon, brevredigering/tekstkopi/Word og ferdig uten brev. | Hele pakken F0–F9 er brukbar. Vurdering inngår alltid; brev bruker samme fakta og brukerens ord. |
| P5 Sammenheng og kvalitet | Sletting/retention, kvoter, kostnad, feil-/køhåndtering, regresjon, eventuell renderer etter beslutning. | Lenker fra leads/nettverk/dokumenter, mobil/tastatur, daglig gjenopptakelse og faktisk intervjuspørsmålvisning. | Scenario- og kvalitetsmatrisen nedenfor passerer i testmiljø. |
| P6 Kontrollert lansering | Samlet kontrollrapport, migrering/rollback, feature flag og separat avtalt produksjonsarbeid. | Ende-til-ende-kontroll på publisert origin innen avtalt mandat. | Faktiske filer er kontrollert, riktig tilgang/pris/merking er satt, og produksjonsresultatet er observert. |

Lovable kan arbeide med komponenter og frosne eksempeldata etter P0-kontrakten mens Codex bygger backend. Før det kan Lovable foreslå skjermbilder og ordlyd. Lovable skal ikke lage tabeller, serverfunksjoner, Edge Functions, databasetester, modellprompts i backend, secrets eller deploye backend. Backendbehov kommer tilbake som en presis kontraktshandoff.

Hver arbeidsoppgave har ett avgrenset worktree/PR og avtalt filansvar. Ikke la begge verktøy endre kontrakter, genererte typer eller rutetre samtidig. Codex eier kanoniske DTO-er og generering av klienttyper; Lovable konsumerer dem. Ingen godkjenning av en plan skal tolkes som generell produksjonsfullmakt.

## 6 Regler som må presiseres før bygging

| Punkt | Problem i kildespesifikasjonen | Foreslått løsning |
|---|---|---|
| Datoer | «Aldri bare årstall» kolliderer med at måneder aldri skal diktes opp. | Bevar kildens dato-presisjon; vis bare år når bare år er kjent, eller be brukeren presisere. Ingen januar som skjult standard. Dokumenter dette som avvik fra ATS-formatkravet. |
| Fem spørsmål | Motivasjon, jobbskifte, tre tallspørsmål og blokkende konflikter kan overstige fem. | Avklar blokkende grunnlagskonflikter i F0/gjennomgang. F4 prioriterer resten og spør ikke kunstig til tre. Forhold som fortsatt blokkerer kan ikke ignoreres for å komme under grensen. |
| Manglende målbare resultater | Alle gode erfaringer har ikke tall. | «Kan ikke tallfeste» er gyldig. Vis konkret ansvar, omfang og eget bidrag uten å finne på effekt. |
| Måltall og godkjenning | Fritekst i et svar er ikke automatisk en korrekt strukturert metric. | Vis verdi/enhet/periode/anslag/tilknyttet prestasjon for eksplisitt bekreftelse; lagre atomisk før omskriving. |
| Faktastøtte per blokk | Kontaktlinje og enkelte overskrifter har ikke naturlig krav-/atom-ID. | Deterministiske profil-/layoutfelt får profil-/malproveniens; faktabærende tekst krever godkjent grunnlag, og kravrettet innhold har jobbkravreferanse. |
| Bildeuttrekk | Største bilde i en DOCX kan være en logo. | Vis kandidatbilder for brukerens bekreftelse, eller bruk egen opplasting. Bildet må være uttrykkelig valgt; bildefri variant er samme tekstrevisjon. |
| To sider | Tegnbudsjett og nettleserpreview beviser ikke Words sidetall. | B1 velger autoritativ renderkontroll eller eksplisitt justert akseptanse. Ikke markér kravet som bestått ut fra tegnantall. |
| Ingen 6-ords overlapp | Kan ramme verifiserte titler, navn og nødvendige faguttrykk. | Vis treff med kilde og omskriv teksten; avklar små, versjonerte unntak for egennavn/standarduttrykk før lansering. Ingen generell lemping på kopiering. |
| F8 og valgfritt brev | Opprinnelig statuskjede har bare «complete» etter brev. | Skill `cv_complete` fra `package_complete` og brukerens valg om brev. F8 utarbeides alltid og må være tilgjengelig før pakkeferdigstilling. |
| Redigering etter godkjenning | Lås kan ellers bevare gammel godkjenning på endret tekst. | Lås beskytter ordlyd, ikke kontrollstatus. Ny hash med ny kontroll og tekstbundet attestering kreves. |

Ingen av disse justeringene kutter skillens funksjonelle ambisjon. De bevarer faktatroverdighet, forståelighet og en faktisk gjennomførbar produktflyt. Endringer i normative grenser føres som eksplisitte beslutninger i kontrakten før implementering av det berørte steget.

## 7 Tester og akseptanse

Kildespesifikasjonens 18 kriterier beholdes med følgende sporbarhet:

| Kriterier | Kontroll | Arbeidspakke |
|---|---|---|
| 1 og 8 | Udekkede krav blir ikke kandidatpåstander; hver oppgitt hallusinasjonstype stoppes i CV og brev. | P2–P4 |
| 2–5 | Eksakte tall, tydelige anslag, «finnes ikke», gjenbruk på tvers av pakker og ingen foreslåtte tall i spørsmål. | P2–P4 |
| 6–7 | Datokonflikter avklares; LinkedIn-valg gjenopptas og adresser gjettes aldri. | P1–P2 |
| 9–12 | Faktisk DOCX inspiseres: OOXML, font, A4, én spalte, listeformat, deterministisk kontakt, sensitive felt og filnavn. | P3 |
| 13 | To-siderskravet testes mot faktisk rendering etter B1; tegnbudsjett alene er ikke tilstrekkelig. | P3/P5 |
| 14–15 | Brevets ordtall, hovedspor, ingen punktlister/forbudt åpning, overlappskontroll og versjonerte språkregler. | P4 |
| 16 og 18 | Brukerredigering overlever ny versjon; dobbeltklikk/timeout/samtidighet gir ett resultat. | P2–P5 |
| 17 | To syntetiske brukere A/B: tabeller, kommandoer, filtilgang, attestering, eksport og sletting. | P1–P5 |

Suppler med: godkjent karrieremateriale som gammel eligibility ville utelatt; datasett over pagineringsgrenser; metric under achievement under role; ønsker/mål som ikke blir kandidatfakta; løyver og sertifikaters gyldighet; rolle uten kjent måned; norsk og engelsk gjennom hele pipeline; endret annonse under aktiv jobb; 402/429/timeout, ugyldig modellskjema og død lease; uautorisert atom-/dokument-ID; promptinstruksjoner i annonse; blokkert URL; slettet kilde med bevart godkjent faktum; valgfritt bilde; bruker som vil avslutte etter CV/vurdering.

Kvalitet vurderes også på syntetiske profiler med junior-/seniorbakgrunn, karriereskifte, frivillig erfaring og ufullstendig grunnlag. Vurder relevans, troverdighet, eget bidrag, konkret språk og lesbarhet. Bruk en fast rubrikk og avtal sammenligningsgrunnlag med Henrik. «Best i markedet» er ambisjonen som skal prøves, ikke en egenskap som settes til sann av at tester passerer.

Følgende tilleggsscenarioer skal bevise de nye brukerkravene før leveransen aksepteres:

| Scenario | Forventet resultat |
|---|---|
| Relevant tidligere prosjekt finnes, men stillingstittelen avviker. | Prosjektets faktiske bidrag kan velges og forklares som relevant/overførbart; ingen ny tittel eller formell kvalifikasjon oppfinnes. |
| Krav har ingen registrert erfaring. Brukeren svarer med et nytt konkret eksempel. | Kravet vises først som uavklart; eksempelet konkretiseres, bekreftes og lagres kanonisk før det brukes. Retry gir ikke dobbelt fakta. |
| Brukeren svarer «har ikke denne erfaringen». | Kravet blir ærlig udekket; CV og brev påstår ikke at kravet er dekket. |
| Resultatet er et anslag eller har bare kvalitativ effekt. | Ikke oppfinn et tall. Behold anslagsstatus eller formuler dokumenterbar kvalitativ effekt med riktig eget bidrag. |
| Sertifikat er utløpt og jobben krever gyldig autorisasjon. | Ikke påstå gyldighet. Vis gap/avklaring. Tillat korrekt historisk omtale uten å blokkere hele CV-en av den grunn. |
| Brukeren er usikker på motivasjonen. | Tilby utforsking og et nøkternt brev. Ikke finn på begeistring; et uttrykkelig usikkert svar er besvart. |
| Brukeren prioriterer en annen godkjent erfaring eller utelater noe. | Utvalget justeres med forklaring; harde krav og beleggkontroll består. Ingen kilde endres. |
| Ny annonse eller ny tekst etter dokumentgodkjenning. | Ny revisjon får ny kontroll og godkjenning. Historisk godkjent fil beholdes med opprinnelig kontekst; gammel kjøring kan ikke overstyre den nye. |

Automatiske tester suppleres av faktiske dokumentåpninger/renderinger i kontrollert testmiljø og mobil-/tastaturgjennomgang. Ingen ekte persondata i testfiksturer. Testresultater skal oppgi nøyaktig hvilken revisjon, modell-/regelprofil og miljø som ble kontrollert. Kvalitetskrav i nye regler skal ikke gi falske blokker på korrekte fakta.

## 8 Beslutninger og første konkrete leveranse

| Beslutning | Anbefalt planforutsetning | Når det må avklares |
|---|---|---|
| B1 DOCX, sidetall og PDF | Start med DOCX, ingen PDF-knapp før reelt tilbud. Gjør runtime-/layoutprøve tidlig. Absolutt sidetallsgaranti krever autoritativ kontroll eller et eksplisitt endret krav. | Før eksport godkjennes for lansering. |
| B2 Bilde | Valgfritt og eksplisitt per pakke, brukerbekreftet bildeuttrekk, bildefri variant uten ny tekstgenerering. | Før F0/F7-kontrakten låses. |
| B3 Tilgang og pris | Utvikle med serverstyrt capability/kvote og funksjonen av som standard. Endelig pris/antall er ikke bestemt. | Før beta åpnes for faktiske brukere. |
| B4 KI-merking | Tydelig opplysning i produktet og dokumenterte generatormetadata. Spesifikasjonens juridiske vurdering er ikke verifisert her; krav og metode må kontrolleres før lansering. | Før publisering/ekstern bruk. |
| Database og driftsmodell | Prosjektbundet metadata kan nå leses av Codex gjennom Lovable-verktøyet. Fullfør schema/ACL og bekreft driftstype, isolert testmiljø samt støttet migrasjons-/deploykanal. Ingen nøkkeldeling i chat. | For å fullføre P0 og fastsette migrasjoner. |

Første Codex-leveranse ved et implementeringsoppdrag er P0-rapport med live schema/ACL, godkjent faktakontrakt, trygg metric-skrivevei, aktivt migrasjonsspor og dokumentruntimeprøve. Første Lovable-leveranse er et frontendutkast med fem faser, forklarende tekst og syntetiske kontrakteksempler. Begge vurderes samlet før kobling til backend. B3/B4 trenger ikke stoppe dette forarbeidet.

### Henriks mandat og autonom utviklingssløyfe

Henriks siste ønske erstatter arbeidsformen der han måtte godkjenne hvert enkelt forbedringsforslag før en ny planrunde. Han setter retning, ufravikelige krav og avgrensning. Codex gjennomgår Lovables plan, sender konkrete forbedringer i planmodus og vurderer revidert plan selvstendig. Når en konkret bygge-/testleveranse er avtalt, gjennomføres tilsvarende retting og testing innen det mandatet uten godkjenning av hver fil eller rutinebeslutning.

Denne sesjonens leveranse er fortsatt et implementeringsforslag. En ny planrunde er sendt til Lovable uten byggegodkjenning. Tidligere `plan--show` besvares ikke med Approve. Planmodusens mulige dokumentcommit er forskjellig fra appimplementering. Godkjenning som faktisk starter Lovable Build håndteres først når Henrik har sett en konkret leveranse og gitt nødvendig klarsignal; verktøyets krav om menneskelig beslutning respekteres.

1. **Start med en kort oppdragsramme:** mål, avgrensning, testmiljø, hva agentene kan endre, og hva som teller som ferdig. Samle reelle produktvalg og tilgangsbehov tidlig. Oppgi anbefalte standardvalg; ingen ny godkjenningsrunde for allerede avklarte forhold.
2. **Autonom planforbedring:** Lovable foreslår UI; Codex kontrollerer funksjon, konsistens, sikkerhet, enkelhet og backendkontrakt. Mangler sendes tilbake med begrunnelse og ferdigkriterium. Bruk kvalitetssjekk, ikke et fast antall runder som mål.
3. **Konkrete byggeoppgaver etter avtalt mandat:** Codex backend i separat worktree; Lovable frontend med avtalte filgrenser og typer. Integrasjon følger kontrakteksempler. En ny semantisk kontrakt endres først samlet, ikke ved parallelle antakelser.
4. **Autonom retting og test:** kontrakt-, domene-, tilgangs-, ende-til-ende-, dokument- og UX-kontroller etter risiko. Feil innen rammen rettes og relevante kontroller kjøres på nytt. Eksempeldata alene er ikke integrasjonsbevis.
5. **Kun nødvendige eskaleringer:** vesentlig produktendring, uforenlige krav, manglende rettighet, nytt kostnads-/driftsomfang eller en handling uten mandat. Fortsett uavhengig arbeid. En blokkering rapporteres med årsak, konsekvens, forsøkt løsning og minste beslutning som trengs.
6. **Lever resultat for vurdering:** hva som er bygget, hva som er testet mot hvilken revisjon/miljø, faktiske avvik og demonstrerbare dokumenter/skjermer. Ekstern utsending, produksjonsendring og publisering må være dekket av et konkret mandat; ingen generell produksjonsfullmakt følger av autonom planlegging/testing.

Henriks deltakelse i utviklingsprosessen og sluttbrukerens bekreftelser i søknadspakken er to forskjellige forhold. Mer autonom utvikling fjerner ingen av sluttbrukerens valg om egne fakta, ønsker, motivasjon eller dokumentgodkjenning.

**Varsling:** Henrik har valgt å avklare mobilkanalen senere og la planen fortsette nå. Varslingsintegrasjon er derfor ingen planblokkering og er ikke satt opp. Inntil en støttet kanal og mottaker er avtalt brukes denne chatten for ferdig resultat, feil og nødvendig avklaring. Ikke lov bakgrunnsovervåking eller mobilvarsling som ikke er etablert. Et senere mobilvarsel bør bare inneholde prosjektnavn, status, nødvendig handling og lenke; ikke kandidatens personopplysninger. Ingen endring av Home Assistant, MQTT eller OpenClaw.

Frontendkontrakten omfatter payload, respons, tilstander, neste tillatte handling, feil, autorisasjon, idempotens, revisjon og validering. Samme syntetiske eksempler skal drive UI og backendtester. Godkjenning av dokument knyttes til eksakt revisjon/hash og skiller brukerens innholdsvalg fra serverens kontrollresultat.

### Lovable Cloud og praktisk utføring av backendarbeid

Henrik opplyser at databasen er etablert gjennom Lovable. Koden har en generert serverklient som omtaler Lovable Cloud, og et Lovable-spesifikt migrasjonsmiljø. Sammen med at appref ikke finnes i den tilkoblede Supabase-listen, peker dette mot administrert Lovable Cloud, men prosjektverktøyet bekrefter nå aktiv Supabase-stack og lesbar databasemetadata. Grensen mellom administrert Cloud og eksternt prosjekt er ikke endelig bekreftet i Cloud-innstillingene.

[Lovables backenddokumentasjon](https://docs.lovable.dev/features/cloud) skiller innebygget Cloud fra eksternt Supabase. [Supabases forklaring av Lovable Cloud-tilgang](https://supabase.com/kb/troubleshooting/cant-access-supabase-project-lovable-cloud) sier at den administrerte instansen ikke ligger under brukerens Supabase-konto og ikke gir vanlig ekstern databasetilgang. Det betyr at «Codex eier backend» beskriver teknisk ansvar; Codex har nå en prosjektbundet SQL-lesekanal via Lovable-tilkoblingen. Denne er privilegert, og mulige skrivefunksjoner gir ikke produksjonsmandat. Isolert testmiljø, versjonerte migrasjoner og deploy/rollback må fortsatt avklares før implementering.

Anbefalt plan er å beholde dagens drift og bruke kontrollert metadata til å fullføre P0 mens test-/utføringskanalen avklares. Codex utformer og tester backendendringer, eier kontrakter og gjennomgår SQL/kode. Hvis et bestemt steg bare kan utføres av Lovable-agenten gjennom Lovable Cloud, må Henrik eksplisitt godkjenne et navngitt unntak der Lovable utfører akkurat den gjennomgåtte operasjonen. Dette følger den lokale arbeidsregelen som krever et slikt unntak; denne oppgaven har ikke gitt det. Alternativt brukes et avtalt manuelt driftssteg eller en annen dokumentert tilgang som faktisk finnes. Ingen skal konstruere en uautorisert bro eller bruke feil database for å komme videre.

En mulig fremtidig flytting til eget Supabase er et separat arkitektur-/migrasjonsvalg med egne konsekvenser for auth, data, storage, secrets og drift. Den er ikke del av søknadspakkens planleggingsmandat. Det samme gjelder endring av Lovables lagrede backendrettigheter. Disse rettighetene kan vurderes med Henrik; de endres ikke som sideeffekt av planleggingen.

Kilde for at plangodkjenning starter bygging: [Lovable Plan mode](https://docs.lovable.dev/features/plan-mode). Dokumentasjonskontroll 23.11.2026. Kontoens fullstendige backendtype og tillatelsesinnstillinger gjenstår å kontrollere; SELECT-tilgang fra Codex er bekreftet.

## 9 Verifikasjon av denne planleveransen

Gjennomført: lest hele innsendte spesifikasjonen, lest sentrale kode-/migrasjonskilder, sammenholdt Lovable/GitHub-versjon, innhentet Lovable-frontendvurdering, verifisert at Lovables dokumentasjonscommit bare endret `.lovable/plan.md`, bevart tidligere plan som kilde, kontrollert lokale dokumentlenker og kildehash, og utført avgrenset read-only metadatakontroll i riktig database gjennom Lovable-tilkoblingen. Nye Lovable-planrunder og Codex-motkontroll er dokumentert i [planrevisjonsrapporten](evidence/soknadspakke-planrevisjoner-2026-11-23.md).

Ikke gjennomført: full produksjonsdatabaseaudit og effektive rettighetstester, migrasjoner, modell-/brukertester, DOCX-runtimeprøve, faktisk dokumentrendering, endring av appkode, publisering eller byggegodkjenning hos Lovable. Det er planens gjenstående implementeringskontroller, ikke beståtte tester.

## 10 Viktige kodekilder

- [Felles faktaleser](../../src/lib/career-facts/career-facts.functions.ts) og [godkjenningsregel](../../src/lib/career-facts/approved-facts.ts).
- [Genereringsinngang](../../src/routes/api/cv/generations.ts), [readinessadapter](../../supabase/functions/_shared/cv-skills/adapters/career-atom-adapter.ts), [kontrakt](../../supabase/functions/_shared/cv-skills/generation/contract.ts) og [runner](../../supabase/functions/_shared/cv-skills/generation/runner.ts).
- [Modellfabrikk](../../src/lib/ai-model/model.server.ts), [runtimeadapter](../../supabase/functions/_shared/ai-model/claude-adapter.ts) og [leverandørmanifest](../cv-skills/vendor-manifest.md).
- [Eksisterende brevgenerator](../../supabase/functions/generate-cover-letter/index.ts), [brevside](../../src/routes/_authenticated/cover-letters.tsx), [påstandsgjennomgang](../../src/components/cv/CvClaimEvidencePanel.tsx) og [attestering](../../src/lib/cv-claim-evidence.functions.ts).
- [Sletting av gammel samtykketabell](../../supabase/migrations/20260815193532_a845f708-81e5-4d86-87bb-90ae6eae3700.sql), [manuelt resultat](../../supabase/migrations/20260816210019_d4ae3a70-ce0b-437e-8689-fc016774b72d.sql) og [Drizzle-konfigurasjon](../../drizzle.config.ts).
- [CV-bygger](../../src/routes/_authenticated/cv-builder/index.tsx), [søknadsopprettelse](../../src/routes/_authenticated/applications/new.tsx), [søknadsdetalj](../../src/routes/_authenticated/applications/$id.tsx), [mulighetsdetalj](../../src/routes/_authenticated/nettverk.muligheter.$id.tsx) og [intervjuforberedelse](../../src/routes/_authenticated/interview-prep/index.tsx).
