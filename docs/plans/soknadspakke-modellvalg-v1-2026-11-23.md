# Oppgavespesifikke modellprofiler for søknadspakken

Versjon 1.0 · 23. november 2026 · Gjennomføringsmandat fra Henrik samme dag

Henrik har gitt klarsignal til modellvalg ut fra funksjonalitet/pris og videre implementering gjennom testing. Dette er nye profiler for søknadspakken. Dagens generelle CV- og brevgenerator skiftes ikke globalt. Produksjonsmigrering/publisering og eventuell overtakelse av backendoppgaver fra Lovable omfattes ikke av et automatisk generelt mandat.

## Valg

| Oppgave | Modell | Maks svartokens inklusiv modellens tenking | Begrunnelse |
|---|---|---:|---|
| Strukturere annonse | Claude Haiku 5.5 | 4 000 | Avgrenset uttrekk med kildeutdrag og streng validering; lav pris og kort ventetid. |
| Matching og utvalg | Claude Sonnet 5.5 | 6 000 per avgrenset kall | Vurderer overførbar erfaring, krav og belegg; vurderingen trenger mer enn nøkkelord. |
| Målrettede spørsmål | Claude Sonnet 5.5 | 4 000 | Kort, relevant sparring uten oppdiktede tall eller gjentatte spørsmål. |
| Selskapsresearch | Claude Haiku 5.5 | 5 000 | Tilgjengelige kildeopplysninger, med dato og tydelig begrenset research uten tilkoblet søkeadapter. |
| CV-utkast | Claude Sonnet 5.5 | 14 000 | God tekst og streng struktur med plass til dokumentblokker, belegg og intern tenking. |
| Påstandskontroll | Claude Sonnet 5.5 | 4 000 per avgrenset kall | Deterministiske regler først; sterkere vurdering der teksten kan overdrive grunnlaget. |
| Kritisk helhetsvurdering | Claude Opus 5.5 | 6 000 | En avgrenset ekstra kvalitetskontroll av relevans, troverdighet og argumentasjon. |
| Søknadsbrev | Claude Sonnet 5.5 | 5 000 | Personlig motivasjon og ett hovedspor; skjemavalidering og kildekontroll etterpå. |
| Brukerstyrt omskriving | Claude Sonnet 5.5 | 8 000 | Bevarer bekreftede fakta og låser, med ny kontroll etter endring. |

Dette er Codex sin arbeidshypotese om beste balanse, ikke en målt kvalitetsrangering. Den skal prøves med representative syntetiske tilfeller og justeres hvis billigere modell består eller valgt modell ikke består. Ingen lydløs nedgradering ved modellfeil.

## Pris og grenser

Offisielle standardpriser kontrollert 23.11.2026, USD per million input-/outputtokens: Haiku 5.5 0,10/0,50 inntil 100 000 inputtokens og 0,50/2,50 over terskelen; Sonnet 5.5 2/10; Opus 5.5 4/20. Websøk budsjetteres separat. Kilder: [priser](https://platform.claude.com/docs/en/about-claude/pricing), [Sonnet](https://platform.claude.com/docs/en/models/sonnet-5-5/overview), [Haiku](https://platform.claude.com/docs/en/models/haiku-5-5/overview), [Opus](https://platform.claude.com/docs/en/models/opus-5-5/overview).

Første interne hardgrense settes til 2 USD og maksimalt 24 modellkall per pakke, samlet over revisjoner. Dette er et teknisk vern, ikke utsalgspris. Research bruker den rimelige modellen på tilgjengelige kildeopplysninger. Native nettsøk er av som standard: antall søk begrenser ikke alene kostnaden ved providerens interne modellrunder. En separat, avgrenset søkeadapter må avklares før dette aktiveres; uten den vises research ærlig som begrenset. En jobb reserverer kostnadsramme atomisk før betalt kall; faktisk forbruk avregnes fra leverandørens usage. Feil med ukjent forbruk frigir ikke reservasjonen som om forsøket var gratis. Eksplisitt nytt budsjett må ikke skjules i retry eller ny revisjon. Maksimalt to forsøk per steg; ingen automatiske ubegrensede forbedringssløyfer.

All klassifisering av datoer, formelle kvalifikasjoner, eierskap, revisjoner og endelig godkjenning håndheves i kode/database. Slike regler får ingen modellkostnad og kan ikke overstyres av høyere modellkvalitet.

## Klargjøring og teststatus

Ny oppgavespesifikk policy er skrevet; den er ikke aktivert i produksjon. Modellene er funnet i offisiell dokumentasjon, men deres tilgjengelighet med prosjektets faktiske API-konto er ennå ikke prøvd. API-nøkkel finnes ikke i agentens lokale runtime. Henrik er spurt tidlig om sikker tilkobling av en egen testnøkkel eller et eksisterende isolert testprosjekt; nøkkelen skal aldri limes inn i chat.

Uavhengig implementering og syntetiske tester fortsetter mens dette avklares. Ingen fake-modelltest skal rapporteres som bestått ekte AI-kall. Nye profiler bruker adaptive thinking/effort og sender ikke samplingparametre som modellene avviser. Maks svartokens inkluderer også tenkebudsjett; et avbrutt/ufullstendig svar kan ikke godkjennes.
