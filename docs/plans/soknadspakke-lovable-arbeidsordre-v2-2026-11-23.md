# Frontendoppgaver for søknadspakke i Karrierenmin

Versjon 2.0 · 23. november 2026 · Arbeidsgrunnlag til Lovable

Dette er en forberedt frontendbestilling som skal brukes når den aktuelle leveransen er avtalt. Den er ikke en godkjenning av implementering eller publisering. [Samlet plan](soknadspakke-implementeringsplan-v2-2026-11-23.md) eier avhengigheter og åpne beslutninger.

## Ansvar og grense

Lovable eier sider, komponenter, veiledning, tilgjengelighet, responsivitet og klienttilstand. Codex eier alle databasemigrasjoner, RLS/privilegier, serverfunksjoner, modellkall, prompts i backend, køer, godkjenningsregler, dokumentbygging, eksportautorisasjon og kanoniske kontrakter.

Ikke opprett eller kjør backend-/Supabasearbeid, installer backendverktøy, registrer secrets eller publiser som del av frontendbestillingen. Ved et manglende felt eller endepunkt: beskriv konkret behov til Codex og bruk avtalte syntetiske eksempler i mellomtiden. Ikke skriv personfakta direkte fra nettleseren.

Utgangspunktet er kode `731463d0fcba1c8cf57358e63312f215ddad9894` og din egen [frontendvurdering](evidence/lovable-frontendvurdering-2026-11-23.md). Commit `987b92c` endrer bare `.lovable/plan.md`. Bevar prosjektets tidligere rapporter og lag en egen navngitt planfil ved senere dokumentasjon, fremfor å erstatte en eksisterende aktiv plan uten at det er avtalt.

## Produktmål

Brukeren skal forstå hva som brukes, hva som mangler, hva systemet gjør og hva neste steg er. Bruk norsk i grensesnittet og valgt norsk/engelsk i dokumentene. Ingen atom-ID-er, A/B/C-bøtter, modellnavn, tabellnavn eller interne feilkoder i normal brukerflyt.

Fem synlige faser: Grunnlag → Treff og spørsmål → CV → Vurdering → Søknadsbrev. Hele spesifikasjonens F0–F9 beholdes i funksjonaliteten. Avbrudd og tilbakekomst skal gjenoppta riktig pakke og revisjon. F4-sparring og F8-vurdering inngår, men svar på intervjuspørsmål er ikke et eksportkrav. Brev er et eksplisitt valg.

## L1 Pakkeskall og innganger

- Foreslått hovedrute `/applications/$id/pakke`; organiser filen etter TanStack-rutene og avtal rutetre-eierskap med Codex.
- Lag femfasers fremdrift, lagret/lagrer/lagringsfeil, neste handling, avbryt og fortsett. Vis hvor langt brukeren er kommet etter ny innlasting.
- Ett kort på søknadsdetaljen åpner pakken. Gjenbruk søknadsutkastet og den eksisterende mulighetskoblingen; klienten skal ikke opprette dobbelt søknad.
- Tilpasset CV fra `/cv-builder` og pakkebrev fra `/cover-letters` peker til samme arbeidsflyt når søknaden er kjent. Ikke fjern formålet generell CV eller frittstående brev.
- Syntetiske eksempler skal være tydelig lokale i utviklingen; ingen falsk live-status.

Ferdig når navigasjon, tilbakekomst og tom-/feiltilstander er demonstrert med avtalte eksempeldata. Backendkontrakter er en separat avhengighet.

## L2 Grunnlag og veien videre

- Velg eksisterende annonse eller legg inn lenke/tekst. Vis fallback til innliming når henting ikke virker.
- Vis hva som er hentet fra godkjent karrieregrunnlag og kontaktprofil. Samle manglende opplysninger i én forståelig flate.
- LinkedIn: oppgi adresse, har ikke eller vil ikke oppgi. Aldri bygg en adresse fra personens navn.
- Bilde: frivillig valg per pakke. Bruker bekrefter kandidatbilde eller laster opp et eget. Lovable lager UI; Codex eier uttrekk, validering og lagring.
- Velg dokumentspråk med forslag fra annonsen. Valget følger hele pakken.
- Ved manglende fakta: forklar hvorfor, lenk til import/gjennomgang og behold annonse/pakke slik at brukeren kommer tilbake dit vedkommende slapp.

Ferdig når manglende informasjon, valgfrihet, uavklart konflikt og lagring er tydelig på mobil og stor skjerm. Ikke tilby «fortsett likevel» hvis serveren krever avklaring.

## L3 Treff og målrettede spørsmål

- Korte kort for stillingsbehov, selskap og kilder. Manglende websøk merkes som begrenset research.
- Vis dokumenterte treff og uavklarte krav i klartekst. Manglende registrering omtales ikke automatisk som manglende kompetanse.
- Sparringsskjema har maks fem relevante spørsmål, flervalg der det hjelper og alltid fritekst. Tallspørsmål tilbyr «kan ikke tallfeste» og «anslag». Ingen foreslåtte tall eller eksempelintervaller.
- Skill motivasjon/betingelser fra varige profilopplysninger. Vis den konkrete nye opplysningen brukeren bekrefter, inkludert verdi, enhet, periode og eventuell anslagsstatus.
- Samme bekreftede tall skal ikke etterspørres på nytt. Serveren eier deduplisering og spørsmålsutvalg.

Ferdig når brukeren kan forstå og bekrefte nye fakta uten å godkjenne en modellantakelse ved et uhell, og kan fullføre med «kan ikke tallfeste».

### Konkret brukerinnflytelse før generering

Vis et kort «Dette vil vi fremheve – og hvorfor» med kilder, relevant erfaring, resultater og kvalifikasjoner koblet til annonsen. Brukeren prioriterer, retter, supplerer eller utelater; det endrer ikke belegg-/gyldighetsreglene. Et kurs beviser ikke anvendt kompetanse, og utløpt sertifikat er ikke gyldig autorisasjon. Ukjent erfaring omtales som uavklart frem til brukeren er spurt. Et påkrevd løyve uten registrert belegg vises som ikke bekreftet; et reelt gap krever brukerens svar eller kjent gyldighets-/klasseinformasjon.

Sparringen dekker motivasjon for akkurat jobben, ønsket retning/viktige forhold og de konkrete faglige avklaringene som trengs. Maks fem relevante hovedspørsmål uten skjulte lange underskjema. Forklar hvorfor svaret hjelper. Tilby usikker motivasjon, ingen erfaring, kvalitativt resultat og manglende tall. Ikke krev private jobbskiftegrunner.

Vis bekreftelsesoppsummering før varig faktaskriving. «Bruk i denne søknaden» kan gjelde motivasjon/vinkling/preferanser, men lar aldri nye faktapåstander omgå kanonisk bekreftelse. Tilby ikke pakkeavgrensede fakta uten bekreftet serverstøtte for lagring/synlighet. Brukerbekreftet egenopplysning merkes aldri som dokumentverifisert.

## L4 CV og gjennomgang

- Lag den manglende blokkeditoren. Gjenbruk `CvClaimEvidencePanel` for påstander, men ikke presenter det som en allerede komplett editor.
- Vis kildegrunnlag ved behov og konkrete handlinger for bekreft, rett, dokumenter eller fjern. Codex leverer kommandoene og kontrollstatus. Sluttbrukerens dokumentgodkjenning knyttes til eksakt versjon/revisjon/hash via foreslått `approveDocumentVersion`.
- Brukerredigerte blokker merkes som bevart ved ny generering. Endret tekst kan fortsatt kreve ny kontroll. Vis hvilke deler som er endret mellom versjoner.
- Fremdrift under generering/kontroll skal ikke love en nøyaktig ferdigtid uten grunnlag. Gjenopptakelse viser den aktive kjøringen.
- Last ned korrekt servergodkjent CV-versjon i Word med/uten bilde. Ikke lag DOCX i klienten fra ukontrollert tekst.
- Forhåndsvisning merkes etter hva den faktisk viser. Nettleserpreview er ikke automatisk bevis på Words endelige sidetall. PDF-knapp vises først når serveren tilbyr en verifisert PDF-eksport.

Ferdig når brukerredigering overlever ny versjon, feil som blokkerer eksport har tydelige løsningshandlinger og nedlasting peker til riktig godkjent hash/versjon.

Sluttgodkjenning og endelig eksport av en ny versjon følger F8-vurderingen. Bygging av fil/preview kan skje i F7. Vurderingen oppdateres ved endring; brukeren trenger ikke svare på intervjuspørsmål eller følge alle anbefalinger for å bli ferdig.

## L5 Vurdering og søknadsbrev

- Vurderingen viser treffsikkerhet, spissingsmuligheter, gap, risiko og 2–3 intervjuspørsmål, med tydelig skille fakta/vurdering/anbefaling.
- Brukeren svarer på konkrete forbedringsspørsmål og lager en ny CV-versjon; den gamle bevares.
- Søknadsbrev tilbys etter CV og vurdering. Vis valgt vinkling i to linjer og ordteller. Serverens regler håndhever mål 300–420 ord og maksimalt 450; et brev på nøyaktig 450 ord skal ikke feile bare fordi UI bruker feil grense.
- Redigering, kopiering av ren tekst og Word-nedlasting er tilgjengelig etter kontroll. Ingen automatisk utsending.
- «Ferdig med CV» avslutter uten brev. Ikke la brukeren bli sittende fast i en ufullført pakke fordi brevet ble valgt bort.

Ferdig når hele F0–F9 kan gjennomgås, vurdering er en reell del av leveransen og brev/ny versjon bruker samme bekreftede grunnlag.

## L6 Versjoner og produktkoblinger

- Vis versjonsliste i pakken og lenke fra dokumentfanen, med språk, dato, variant og kontrollstatus.
- Koble innganger fra jobb-leads, nettverk/muligheter og søknadsdokumenter til riktig utkast/pakke uten duplikater.
- Legg intervjuspørsmål på en faktisk fungerende del av søknaden/pakken og koble den til intervjuforberedelse. Den eksisterende stubben er ikke en ferdig mottaker.
- Vis neste aktivitet og ventende oppfølging via eksisterende produktkoblinger der kontrakten finnes. Ikke utvid til automatisk kontakt med nettverket.

## Kontrakt og test før overlevering

Codex leverer versjonerte typer og eksempeldata for pakke, kjøring, research, krav/dekning, spørsmål/svar, faktabekreftelse, CV-/brevblokker, låser, attestering, vurdering, dokumentversjoner, eksport og brukerrettede feil. Frontend skal ikke finne opp egne parallelltyper som endrer semantikken.

Test mobil/stor skjerm, tastaturnavigasjon, fokus etter feil, tydelige etiketter, lang annonse, lang stillingstittel, norsk/engelsk, ingen bilde/LinkedIn, avbrutt arbeid, serveravslag, langsom generering, mislykket lagring, gamle resultater etter ny revisjon og låst tekst med ny kontroll. Oppgi hvilke kontroller som faktisk er kjørt og mot hvilket miljø.

Før live-integrasjon: Codex bekrefter at de konkrete backendkontraktene er klare. Før publisering: leveransen, målmiljøet og publiseringsmandatet er uttrykkelig avtalt. Godkjenning av denne planen er ikke en ordre om å starte backendarbeid eller publisere.

## Autonom planrevisjon og avgrenset bygging

Henrik har bedt om autonom Codex↔Lovable-planforbedring uten godkjenning av hvert tilbakemeldingspunkt. Codex vurderer plan og konkrete endringer selvstendig mot kravene. Reelle produktvalg og tilgangsbehov samles tidlig; rutinevalg løses innen rammen. Denne filen er fortsatt en forberedt bestilling, ikke en byggeordre. Det konkrete bygge-/testmandatet må foreligge før Build-godkjenning; produksjon og publisering må være dekket særskilt.

Under avtalt implementering utfører agentene retting og relevante tester innen rammen. Meld vesentlig avvik, tilgangsblokkering eller motstridende krav til Codex med konkret konsekvens og minste nødvendige avklaring. Fortsett uavhengig arbeid. Ingen automatisk godkjenning av sluttbrukerens fakta, motivasjon eller dokumentversjon.

Databasemetadata kan nå leses av Codex via den prosjektbundne Lovable-tilkoblingen. Lovable-agenten har fortsatt ikke backendmandat. Hvis et navngitt backendsteg bare kan utføres av Lovable-agenten, gjelder prosjektets krav om eksplisitt unntak for akkurat dette steget. Ingen database-, rettighets- eller driftsendring følger av frontendbestillingen.
