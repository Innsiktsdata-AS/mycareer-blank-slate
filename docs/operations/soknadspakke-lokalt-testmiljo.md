# Isolert testmiljø for søknadspakken

Bruk Node 24.14.1 (`nvm use`) og npm 11.11.0. Låsefilen er generert uten legacy-peer-deps eller force. Installer med `npm ci`.

Forutsetninger: Docker Desktop kjører, Supabase CLI 2.119.0, LibreOffice og Poppler (`pdfinfo`). Første nedlasting av Docker-bilder trenger omtrent 10 GiB ledig disk. Testmiljøet bruker bare lokale porter og syntetiske brukere.

```sh
export KARRIERENMIN_PACKAGE_TEST_DIR="$HOME/.codex/test-envs/karrierenmin-soknadspakke-2026-12-01"
npm run test:package:setup
npm run test:package:renderer # egen terminal
npm run test:package:sql
npm run test:package
npm run test:package:preview # egen terminal, http://127.0.0.1:55341
```

API: 55321. Database: 55322. Word/PDF-renderer: 55331. Miljøfiler med lokale nøkler ligger utenfor kodelageret med filmodus 0600. Oppsettet verifiserer arbeidsmappen og lokal API-adresse. Det kobler ikke til et eksternt Supabase-prosjekt.

Nettlesertest kan klargjøres med `PREPARE_DIALOG_UI=1 npm run test:package -- tests/application-package/dialog-ui-prepare.test.ts`. Syntetisk innlogging og søknads-ID lagres i miljøets `artifacts/dialog-ui-user.json`. Kjør deretter `RUN_PACKAGE_BROWSER_WORKER=1 npm run test:package -- tests/application-package/browser-worker.test.ts` for en avgrenset testarbeider. Arbeideren behandler bare den syntetiske pakken; stopp den med Ctrl-C. Modellresponsene er deterministiske testdata. Dette bekrefter ikke kvaliteten på levende modellkall.

## Kontroller før fletting

```sh
npm run lint:package
npm run typecheck
npm run test:package:unit
NODE_OPTIONS=--max-old-space-size=6144 npm run build
```

`lint:package` sammenligner alle endrede kodefiler med hovedgrenens utgangspunkt `8cb5f680`. Nye avvik feiler kontrollen. Arvede avvik telles eksplisitt; vanlig `npm run lint` er fortsatt full prosjektkontroll og har ingen nye unntak. Dette er ikke en erklæring om at hele det eksisterende kodelageret er lint-fritt.

## Reproduserbar nettlesertest

Med renderer og forhåndsvisning kjørende i hver sin terminal:

```sh
npm run test:package:browser
```

Testkommandoen oppretter en ny syntetisk bruker, starter en arbeider avgrenset til denne brukerens pakke, kjører Chrome via Playwright og stopper arbeideren etterpå. Chrome må være installert. Testen kontrollerer innlogging, automatisk lagring og gjenåpning, eksplisitt valg av formulering, valgfrie spørsmål, engelsk dokumentspråk, mobilbredde 390 px, ferdigstilling, dokumentgodkjenning og faktisk Word-nedlasting. Skjermbilder og Word-fil lagres privat under miljøets `artifacts`.

Stopp miljøet før Docker oppgraderes, og behold volumene:

```sh
supabase stop --workdir "$KARRIERENMIN_PACKAGE_TEST_DIR"
```

Ikke bruk `--no-backup` når testdataene skal beholdes.
