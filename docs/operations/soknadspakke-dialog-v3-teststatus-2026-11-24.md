# Søknadspakke: brukerdialog og brukerbekreftelse

Versjon 1.3 · 24. november 2026 · Lokal implementering og test, kontrakt 1.3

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

### Fullføring og konkret godkjenningsoversikt

Henrik fant at «Fullfør gjennomgangen» først var deaktivert uten en forklaring på hvilken opplysning som manglet godkjenning. Etter faktagodkjenning ble knappen aktiv, men serveren avviste fullføring fordi spørsmål 3 og 4 manglet valgt formulering og spørsmål 5 manglet et forslag. Frontend kontrollerte bare svar/pågående faktagodkjenning; backend krevde også gjennomgåtte formuleringer. Generisk feiltekst og to like feilbokser skjulte den konkrete årsaken.

- Frontend og backend deler nå `dialogReadiness`. Sluttoversikten viser alle gjenstående valg før fullføring. En obligatorisk oppgave kan ikke hoppes over ved å beholde gammel tekst sammen med «Hopp over».
- Ventende profilopplysninger vises med faktisk innhold, kategori og kilde i oppsummeringen. De kan redigeres, godkjennes eller avvises der. Formuleringer kan velges direkte når nødvendige fakta er bekreftet. Svar uten forslag har en direkte vei til riktig spørsmål.
- Valgte formuleringer er sammenfoldet. Profilgodkjenning og formulering forklares som separate valg. Informasjonslisten er nøytral; dobbelt feilbanner i dialogfasen og gjentatt tekst om bevaring er fjernet. Spesifikke fullføringsfeil gir forståelig beskjed hvis en samtidig endring likevel stopper handlingen.
- Under videre testing av spørsmål 5 foreslo modellen også ikke oppgitt sertifiseringsvilje og språkbruk. Faktakontrollen avviste dette korrekt. Prompt `2026-11-24.3` sender bare notatene og spørsmålstype ved nye opplysninger, uten full profil eller ubesvarte delspørsmål som modellen kan fylle inn. Retting/omformulering av eksisterende opplysninger beholder profilkonteksten. Eksisterende kilde-, tall-, eier- og godkjenningskrav er beholdt.
- Retest med Henriks uendrede «Kun noen få Claude 101 kurs» ga kun kursopplysningen og formuleringen «Jeg har tatt noen få kurs i Claude 101.» Ingen nye påstander om sertifisering, sertifiseringsvilje eller engelsk ble lagt til. Forslaget er ikke bekreftet eller valgt på Henriks vegne. Privat bevis: `artifacts/own-q5-corrected.json`.
- Regresjon dekker den observerte kombinasjonen av fem lagrede svar, godkjente fakta og tre uvalgte/manglende forslag, separate godkjenninger, gamle kildeversjoner, valgfrie hopp og gjennomføring til CV-klart når brukeren har valgt formuleringen.

### Dokumentspråk og dokumentkontroll

- Etter Henriks presisering er unødvendig merking som «KI-generert utkast»/«KI-forslag» fjernet fra dialog og dokumentvisning. Prompts instruerer at slik metamerking ikke skal legges inn i CV eller brev. Kategoriforslag vises som «Foreslått kategori».
- Kontrakt 1.3 legger til `setDocumentLanguage`, som før CV-generering endrer dokumentspråk uten å nullstille svar, bekreftede fakta, valgte formuleringer, revisjon eller matching. Ingen AI-kall startes av språkvalget. Endring under et pågående arbeid eller etter at dokumenter er laget blir avvist for å bevare versjonsintegriteten.
- Før generering følger standardforslaget annonsens språk, med en konservativ lokal vurdering av norsk/engelsk. Blandet eller uklar tekst beholder gjeldende språk. `languageSource=user` verner et uttrykkelig manuelt valg. Eksisterende genererte dokumenter endres ikke av språkforslaget. Veiledning og spørsmål er fortsatt på norsk.
- Språkvalget er synlig både i grunnlaget og i sluttoversikten. CV- og brevgeneratorene mottar samme valgte språk; Word-overskrifter, avslutning og stavekontroll følger dette. Språkbytte, begge annonsespråk, manuell overstyring, uklart språk og engelske Word-elementer er kontrollert i tester.
- Den første engelske CV-en i egenbrukertesten ble tre sider. Påstandskontrollen nådde svargrensen. Et dokument med verifisert for lang layout får nå ett forsøk på forkorting før den betalte AI-kontrollen. Dette trinnet godkjenner ingen påstander og teller ingen modellkall. Ny dokumentversjon må gjennom full kontroll og vurdering; gammel versjon beholdes. CV-prompten angir omtrentlig ordmål, og kontrollprompten ber om korte begrunnelser uten å utelate faktiske påstander.
- Status hentes også når testfanen ligger i bakgrunnen, så fremdriften ikke blir stående på en tidligere operasjon mens brukeren er i chatten.

### Fullført kontroll av engelsk egenbruker-CV

- Høy innsats og 8 000 tokens var utilstrekkelig også for første forkorting. Migrasjon `0015_application_package_review_headroom.sql` er generert gjennom prosjektets Drizzle-spor og bare anvendt i den isolerte lokale databasen. Den bevarer gamle modellprofiler og aktiverer Sonnet 5.5 v2: forkorting med lav innsats/8 000 tokens og kontroll med middels innsats/12 000 tokens. Ingen RLS-regler eller tilgangsroller er utvidet.
- Kallgrensen er 32 for å gi plass til flertrinnsdialog, rettelser og dokumentkontroller. Kostnadsgrensen er fortsatt USD 2 og forsøk per jobb er fortsatt avgrenset. Regresjon kontrollerer at verken kall- eller dollargrensen kan overskrides og at avvist reservasjon ikke gjør et leverandørkall.
- Den første forkortingen fullførte, men var fortsatt tre sider og hadde uriktig arbeidsgivertilknytning for noen brukerbekreftede resultater. Codex laget en konservativ utkastretting: resultatene ble flyttet til egne AI-prosjekter, delt Cisco-ansvar ble bevart, manglende kildereferanser ble lagt til fra kontrollsvaret, og mindre relevante eldre detaljer ble kortet ned. Dette endret ingen profilopplysninger eller brukerbekreftelser. Ny versjon er sporbar som `origin=codex_quality_repair`; tidligere versjoner beholdes. Rettet tekst ble målt til to sider før ny versjon ble lagret gjennom den eksisterende service-only dokumentfunksjonen.
- Versjon 3 av CV-en fullførte ny kontroll uten avvik og uavhengig vurdering. Den er engelsk, to sider og ikke godkjent på Henriks vegne. Privat bevis ligger i `own-control-recovery.json`, `own-cv-quality-repair-proposal.json` og dokumentenes lagrede metadata, utenfor Git. Brev ble ikke startet eller godkjent av Codex som del av denne rettingen.
- Dokumentkontrollens input beholder alle valgte, godkjente fakta og semantiske detaljer, men utelater import-ID-er og dokumentasjonsgradering. De beholdes i den lagrede revisjonen. Kontroll av CV får ikke irrelevant annonse-/matchingtekst; brevkontroll beholder annonsen for arbeidsgiveropplysninger. Uavhengig vurdering får ikke tidligere matchingsdom. Dette reduserer input og motvirker at allerede godkjente egenopplysninger graderes på nytt.
- Visningen forklarer at kontrollen gjelder utkastet. «Kontroller påstander» heter «Kontroller utkastet» og rutineknappene skjules under behandling og etter ferdig vurdering. Rød rutinemelding om at dokumentet må kontrolleres er fjernet. Profilgrunnlaget vises én gang per opplysning i en valgfri, sammenfoldet oversikt med lenke til eksisterende profilredigering. CV-teksten kan redigeres direkte når behandlingen er ferdig.

Leverandørgrunnlag for innsatsvalg: [Anthropic – Steering thinking](https://platform.claude.com/docs/en/build-with-claude/thinking-steering-and-cost). Dette er lokale endringer og tester; ingen publisering eller produksjonsmigrasjon er utført.

Avsluttende kontroll: 94 tester bestått, 8 opt-in-tester utelatt. TypeScript, målrettet ESLint og bygg bestod. Den siste visningsendringen (sammenfoldede, valgfrie vurderingsråd og direkte vei til CV-teksten) er kontrollert med TypeScript/ESLint og i nettleseren. CV versjon 3 vises med aktiv godkjenningsknapp og uten blokkerende avvik. Ingen godkjenning er utført av Codex. Den lokale forhåndsvisningen på port 55340 ble startet på nytt etter en fastlåst sideinnlasting; den ferdige versjonen er åpnet i en ny testfane.

Lovable leverte frontendkode i chat etter å ha fått den nye kontrakten, forespørsel `umsg_01m86hp3hgedg919gz055s2tfs`. Codex integrerte og gjennomgikk koden lokalt og rettet blant annet lagring av endringer med samme tekstlengde, dokumentasjonsmerking, håndtering av kvalitative svar og godkjenningstilstander. Backend, SQL, modelladapter og godkjenningsregler er utviklet av Codex. Lovables prosjektfiler og publisering ble ikke endret som del av denne leveransen.

Arbeidet bygger på [godkjent dialogplan](../plans/soknadspakke-brukerdialog-v3-2026-11-24.md), Henriks direkte presisering 24. november og gjeldende `AGENTS.md`. Den separate grenen er `codex/soknadspakke-dialog-v3-2026-11-24`.
