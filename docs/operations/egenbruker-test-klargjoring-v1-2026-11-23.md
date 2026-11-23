# Egenbrukertest med faktisk stillingsannonse

Versjon 1.0 · 23. november 2026 · Privat lokal forhåndsvisning

Testen er klargjort med en lokal kopi av brukerens karriereprofil og den brukerinnlimte annonsen «Senior AI Advisor at Codento». Annonsen er 6 196 Unicode-tegn og passer innenfor grensen på 10 000. Ingen produksjonsdata er endret og ingen søknad er sendt til arbeidsgiver.

Profilkopien beholder original-ID-er, godkjenningsstatus, foreldre-/evidensreferanser og strukturerte opplysninger. Felles godkjent faktaleser gir 63 fakta. Ubekreftede opplysninger er ikke oppgradert eller godkjent av agenten. Eksisterende perioder i strukturert grunnlag er bevart selv om legacy-data ikke har event-dato på alle oppføringer. Originale dokumentfiler er ikke kopiert. Autentisering bruker en separat lokal testøkt; produksjonspassord er ikke lest eller brukt.

Persondata, annonsetekst, lokale legitimasjoner og manifest ligger i en privat katalog utenfor Git. De skal ikke legges til denne rapporten eller i repoet. `scripts/test/prepare-own-user-preview.mjs` krever eksplisitte private inputfiler og nekter andre API-adresser enn den avgrensede lokale testadressen. Det overskriver ikke en ferdig klargjort kopi ved gjentatt kjøring, slik at senere testredigeringer beholdes.

En feil i forhåndsutfyllingen er rettet: `job_ads` har ikke `user_id`. Eierskap følger `application_id` og eksisterende RLS mot søknadens bruker. Live SELECT-policy er kontrollert uten å endre den. Den lokale fixturen gjenskaper denne leseregelen; testen verifiserer at bruker A ser egen annonse, mens annonse B ikke er tilgjengelig. Det er ikke innført bredere tilgang i produksjonen.

Testvisningen er tydelig merket «Privat testkopi». Navn, e-post og annonsetekst er forhåndsfylt; brukeren velger språk, LinkedIn og behandlingsbekreftelse. Deretter starter «Lagre og analyser» den reelle modellflyten. Brukeren svarer selv på motivasjon og avklaringer, bekrefter konkrete nye fakta, vurderer utkast og godkjenner dokumentversjon. Ingen motivasjon eller erfaring er fylt ut på brukerens vegne. Agenten har ikke startet betalte genereringskall ved klargjøring.

Kontroller ved overlevering: egen profil lest gjennom samme godkjenningspolicy som genereringen; eierisolasjon for annonselesing; TypeScript og målrettet ESLint; synlig innlogging som riktig bruker; Codento-annonse med riktig tegnantall; korrekt testmerking og forståelige instruksjoner i første steg. Endelig CV-/brevresultat og faktisk modellkostnad er ennå ikke vurdert i denne egenbrukertesten.

Preview-server, worker og rendertjeneste kjører lokalt for testen. Produksjonsnettsiden er fortsatt uendret. Fortsett fra den allerede innloggede testfanen; dersom den er lukket, opprettes en ny lokal innlogging med de private runtimefilene, uten produksjonspassord.
