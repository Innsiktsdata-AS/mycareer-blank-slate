# Søknadspakke: brukerdialog og brukerbekreftelse

Versjon 1.1 · 24. november 2026 · Lokal implementering og test, kontrakt 1.2

Henrik godkjente dialogplanen med presiseringen om at brukerbekreftelse er tilstrekkelig for kompetanse, resultater, sertifisering/løyve og erfaring. Det er nå tatt inn i prosjektinstruks, prompts, godkjenningsflyt og lokal database. Dokumentasjon og brukerbekreftelse holdes atskilt. Brukerbekreftede opplysninger kan brukes i CV og brev uten vedlegg; en senere dokumentkobling styrker samme opplysning og bevarer bekreftelsen.

## Levert lokalt

- Ny kort dialog erstatter den lange spørsmålsflaten. Oversikten har sammenfoldbare høydepunkter, alle treff og ett komplett profilutvalg. Hvert treff kan suppleres eller korrigeres fra sin egen kontekst.
- Ett hovedspørsmål om gangen, fremdrift, tilbake/neste og oversikt. Stikkord lagres på serveren. Ved feil beholdes teksten; ny innlasting gjenopptar et lagret kort. Ulagret tekst varsles ved sideoppdatering.
- Ett brukerutløst, kølagt forslag per innspill: formulering og klassifisering. Klassifisering, innhold og relevant rollekobling kan redigeres før bekreftelse. Direkte brukerbekreftet kompetanse trenger ikke eget resultat eller dokument.
- Godkjenning av faktatillegg og valg av formulering er separate handlinger. Motivasjon/ønsker blir ikke karrierefakta. Nye faktiske påstander brukes først etter eksplisitt brukerbekreftelse.
- Korreksjoner lager en brukerbekreftet erstatning og bevarer originalen som historikk. Tidligere bekreftet periode, gyldighet og relasjoner beholdes ved ren tekstkorreksjon; tidligere dokumentkoblinger arves ikke automatisk som dokumentasjon for ny tekst.
- Endret svar ugyldiggjør tidligere forslag. Forsinkede jobbsvar får ikke overskrive nye utkast. Uendrede forespørsler gjenbruker en jobb i samme kilde-/grunnlagsversjon. Opprinnelige notater og godkjente formuleringer bevares; dialoghistorikk arkiveres i immutable revisjonssnapshots og sendes ikke videre som nytt modellgrunnlag.
- Avsluttende gjennomgang validerer valgte fakta og godkjente formuleringer. Treff vurderes samlet på nytt med tidligere vurdering tilgjengelig. Brukerens valg beholdes. Valgfrie hopp og ærlige usikkerhetssvar sperrer ikke CV.

## Kontrakt og drift

Kontrakt 1.2 legger til `saveDialogItem`, `proposeDialogItem`, `acceptDialogItem`, `saveDialogSelection` og `finishDialog`. Eksisterende `confirmFactChanges` brukes per forslag. `generateCv` kan ikke omgå gjennomgangen når en ny dialog er påbegynt. Eldre pakker og svar kan fortsatt leses og gjenbrukes som utkast.

Migrasjon `0014_application_package_dialog.sql` er opprettet gjennom prosjektets aktive Drizzle-spor og bare anvendt i den isolerte lokale databasen. Den justerer kompetanseregelens unntak for uttrykkelig brukerbekreftet egenopplysning, utvider eksisterende service-only godkjenningsfunksjon og legger til beskyttet ferdigstilling av dialogjobber. Automatisk utledet kompetanse fra karrieremateriale følger fortsatt resultat-/evidensregelen. Ingen tabell åpnes for bredere tilgang og ingen funksjon gjøres til `SECURITY DEFINER`.

Modelloppgaven `application_package_answer_refinement` bruker Claude Haiku 5.5, maksimalt 8 000 output-tokens, lav innsats og deaktivert tenking. Pakkens samlede grenser på USD 2 og 24 modellkall beholdes. Autolagring, navigering og sidevisning starter ikke AI. CV, brev og kontroll bruker fortsatt eksisterende oppgavespesifikke profiler.

## Kontroller og bevis

- Samlet lokal suite: 75 beståtte tester; eksplisitt aktiverte persondata-/modelltester kjøres separat. Dekker eksisterende CV-/brev-/Word-flyt, faktapolicy, kontrakt, kø, eierisolasjon og den nye dialogen.
- Nytt direkte testtilfelle bekrefter kompetanse uten dokument eller resultatkobling, motivasjon separat, godkjenning før bruk, oppdatert matching og generering med det brukerbekreftede grunnlaget.
- Test av fire faktatyper uten dokument: kompetanse, resultat, sertifikat og rolle. Senere dokumentkobling beholder samme ID/innhold og brukerbekreftelse.
- Regresjonstester for oppdiktede tall/datoer, manglende kildeutdrag, feil eier-/foreldrereferanser, metadata i søknadstekst, feilaktige motivasjonsfakta og bruk av gamle arkiver som nytt AI-grunnlag.
- Test av samtidighet/versjon: gammel jobb etter redigering blir forkastet, historikk beholdes, samme utkast lager ikke dobbelt jobb, og gammel samlet innsending kan ikke omgå kortgodkjenningen.
- Ekte Haiku-kall på fire syntetiske innspill fullførte klassifisering og brukerbekreftelse uten vedlegg. Siste firekalls test kostet samlet USD 0,001167 etter registrert tokenbruk. Dette er et lite syntetisk eksempel, ikke en pris for en komplett søknadspakke eller Henriks større profil.
- TypeScript, målrettet ESLint, diff-kontroll og produksjonsbygg er gjennomført. Bygget gir eksisterende rammeverksvarsler om blant annet `inputValidator` og store pakker; ingen publisering ble utført.
- Nettlesertest på desktop og 390 px mobil: ett spørsmål om gangen, lagring, tilbake/neste, reelt AI-forslag, redigering av type/innhold og bekreftelse av kompetanse uten vedlegg. Ingen horisontal overflyt på mobil.

Private kjøringsbevis ligger utenfor Git i testmiljøets `artifacts/dialog-real-result.json` og egenbrukertestens `dialog-upgrade-result.json`. Ingen API-nøkler, passord, personprofiler eller rå brukerutkast er lagt i repoet.

## Henriks eksisterende test

Den eksisterende pakken for Senior AI Advisor hos Codento er beholdt. Synlige, ennå ulagrede valg ble lest fra testfanen før oppdateringen: 62 av 63 opplysninger valgt, ingen påbegynte spørsmålsutkast. Valgene er overført gjennom den nye kommandoen. Profilens innhold og registrerte modellkostnad/-antall er kontrollert uendret; oppgraderingen startet ingen AI-kall på Henriks grunnlag og bekreftet ingen nye fakta på hans vegne.

Den lokale testen bruker fortsatt samme adresse på port 55340. Produksjon er ikke endret. PDF, bilde og ekstern selskapsresearch er fortsatt utilgjengelige capabilities. Brukeren svarer selv på motivasjon og erfaring, bekrefter opplysninger og godkjenner endelige dokumentversjoner.

## Samarbeid og kilder

### Rettelser under Henriks gjennomgang

- Kategorimenyen viser hver brukerkategori én gang: Kompetanse, Resultat, Erfaring, Sertifikat/løyve, Kurs, Utdanning og Språk. Underliggende resultat-/erfaringstyper bevares når AI-forslaget godkjennes. Forslaget merkes tydelig og kategoriens betydning forklares. Eksisterende forslag krever ikke et nytt modellkall.
- Informasjon og manglende kvalifikasjoner har nøytral fremstilling. Rød bakgrunn er reservert for faktiske feil som krever korrigering. Dette er også tatt inn i prosjektinstruksen etter Henriks presisering.
- Autolagring ved videre skriving mens første lagring pågår brukte et gammelt kildeversjonsnummer. Neste lagring bruker nå versjonen som serveren har kvittert for, bare når den lagrede teksten er identisk med forrige sendte utkast. Urelaterte samtidige endringer gir fortsatt konflikt.
- Feilen på spørsmål 1 er gjenskapt med et eget diagnosekall: AI svarte med et kompetansetillegg i et motivasjonssvar. Prompten krevde både nye faktatillegg ved `intent=add` og tom faktaliste ved motivasjon. Prompt `2026-11-24.2` gjør disse instruksene gjensidig utelukkende. Faktakontrollen er beholdt og gir nå en mer spesifikk intern diagnose for feilaktige faktatillegg i slike svar.
- En mislykket jobb med eldre prompt kan få ett nytt forslag under oppdatert prompt uten endring av brukerens svar eller nullstilling av gamle forsøk. Gjentatte forespørsler med samme prompt gjenbruker jobben; aktive jobber samt pakkens kostnads- og kallgrenser beholdes.
- Retest i Henriks isolerte Codento-pakke fullførte med uendret svartekst og kildeversjon. Nytt forslag har ingen profiltillegg og venter på Henriks valg. Godkjent karrieregrunnlag ble kontrollert uendret. Privat bevis: `artifacts/own-q1-corrected.json`; diagnose med rått modellsvar ligger bare i privat testmiljø, utenfor Git.
- Etter rettelsene: 82 tester bestått, 8 opt-in-tester utelatt fra standardsuiten. TypeScript, målrettet ESLint og produksjonsbygg bestod. Nettleseren viste deretter alle fem svar lagret og to formuleringer valgt av Henrik; ett faktatillegg ventet fremdeles på hans avgjørelse.

Kilde: Henriks tilbakemeldinger under gjennomgangen 24. november, lokal nettleserkontroll, regresjonstester og avgrenset test mot den virkelige modellen.

Lovable leverte frontendkode i chat etter å ha fått den nye kontrakten, forespørsel `umsg_01m86hp3hgedg919gz055s2tfs`. Codex integrerte og gjennomgikk koden lokalt og rettet blant annet lagring av endringer med samme tekstlengde, dokumentasjonsmerking, håndtering av kvalitative svar og godkjenningstilstander. Backend, SQL, modelladapter og godkjenningsregler er utviklet av Codex. Lovables prosjektfiler og publisering ble ikke endret som del av denne leveransen.

Arbeidet bygger på [godkjent dialogplan](../plans/soknadspakke-brukerdialog-v3-2026-11-24.md), Henriks direkte presisering 24. november og gjeldende `AGENTS.md`. Den separate grenen er `codex/soknadspakke-dialog-v3-2026-11-24`.
