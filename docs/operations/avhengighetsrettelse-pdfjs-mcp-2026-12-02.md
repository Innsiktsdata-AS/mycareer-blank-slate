# Avgrenset sikkerhetsrettelse: pdfjs-dist og MCP SDK (2026-12-02)

Status: ikke publisert, søknadspakken ikke aktivert. Venter på Codex' gjennomgang av diffen.

## Endret

| Pakke | Før | Etter | Grunn |
| --- | --- | --- | --- |
| `pdfjs-dist` | `^5.7.284` | `6.2.108` (låst eksakt) | GHSA-hq66-cqwq-w95j, første rettede versjon |
| `@modelcontextprotocol/sdk` | `1.30.0` | `1.32.2` | Størrelsesgrense/øktbinding rettet i 1.32.0 |
| `@napi-rs/canvas` (valgfri, følger pdfjs) | 0.1.100 | 1.2.1 | Kreves av pdfjs 6 (`^1.0.0`); brukes ikke i nettleser |

- `pdfjs-dist` er låst eksakt slik at `bun.lock` og `package-lock.json` løser samme versjon (6.5.438 finnes, ikke valgt).
- `bun.lock` og `package-lock.json` er oppdatert sammen. Ingen andre pakker er endret i noen av låsefilene.
- bun la først inn en egen kopi av `zod@4.6.7` under MCP-pakken. Den er fjernet, slik at MCP-pakken bruker samme `zod@3.25.76` som resten av appen og som `package-lock.json` (ingen zod-hovedversjonsendring). `bun install --frozen-lockfile` godtar låsefilen.
- Kodeendring: `src/lib/cv-file-character-count.ts` bruker `pdf.loadingTask.destroy()`; `PDFDocumentProxy.destroy()` finnes ikke i pdfjs 6. Uten rettelsen ville tegntellingen for PDF stille gitt «ukjent». Funnet av typekontrollen.
- Kommentar/dokumentasjon oppdatert til 1.32.2 i `mcp-contract.ts` og `ai-integrations-mcp-oauth-spec.md`.

SHA-256: `package.json` `27db5129…d804fbe`, `bun.lock` `a2adb40e…652301a`, `package-lock.json` `13316177…6a5669`.

## Verifisert

| Kontroll | Resultat |
| --- | --- |
| `bun install --frozen-lockfile` | OK |
| `npm ci --ignore-scripts` i tom mappe (Node 24.22.3, npm 11.19.1) | exit 0, 839 pakker, låsefil uendret |
| `bun run test` | 755 bestått (61 filer) |
| MCP-kontrakttester (3 filer) | 56 bestått |
| Typekontroll | ren |
| ESLint på endrede filer | ren |
| `bun run build` | OK |
| PDF i nettleser, arbeidsmiljø: `pdfjs-dist/build/pdf.mjs` + `pdf.worker.mjs?url` (job-leads, applications/new, applications/$id) | 2 sider tekst lest, ekte worker startet, v6.2.108 |
| PDF i nettleser, arbeidsmiljø: `pdfjs-dist` + worker via `countCvFileCharacters` | 54 tegn (forventet 54) |
| PDF i nettleser, ferdig bygg (`dist/client`, pdf-chunk + worker-fil) | 2 sider tekst lest, ekte worker startet |

Ikke gjort: opplasting gjennom de innloggede skjermene (ville krevd innlogget bruker og produksjonsdata). Testen kjørte de samme importadressene som skjermene bruker, med syntetisk PDF.

Avvik utenfor denne endringen:
- `bun run lint` (hele repoet) gir mange Prettier-avvik i eldre filer; uendret av denne runden.
- `lint:package` melder 1 nytt avvik i `src/lib/career-facts/approved-context.server.ts:74` (Prettier, mellomrom). Filen er ikke rørt her; avviket finnes i `10351e29`.
- npm-versjonen her var 11.19.1, ikke 11.11.0.

## Gjenværende funn og nåbarhet

npm audit etter endringen: 0 kritiske, 7 høye (før: 9 høye). bun-basert skann viser fortsatt 2 kritiske via MCP-pakken.

| Funn | Hvor | Nåbarhet |
| --- | --- | --- |
| `cross-spawn`, `proxy-addr` (kritisk i bun-skann), `body-parser`, `express`, `@hono/node-server` | Under MCP-pakkens servertransport | Ikke nåbar: appen importerer bare `sdk/types.js` (og AJV-validatoren i tester). Søk i ferdig serverbygg ga ingen treff på `cross-spawn`, `proxy-addr`, `express-rate-limit` eller SDK-transporten. Egen MCP-adapter med grense 256 KiB. |
| `fast-uri` | Under AJV (MCP-pakken, react-email) | SDK-ens AJV brukes bare i tester. Annen bruk i kjørende app er ikke undersøkt. |
| `zod` 3.25.76 (høy) | Kjørende app | Reelt, men begrenset: minnebruk ved validering av svært store lister. MCP-inngangen er begrenset til 256 KiB; andre innganger er ikke gjennomgått. Rettes først i 4.6.6 – eget vurderingsløp. |
| `@cloudflare/vite-plugin`, `miniflare`, `wrangler`, `ws`, `undici`, `sharp`, `nitro`, `env-runner`, `browserslist`, `js-yaml`, `source-map-js` | Bygge- og utviklingsverktøy | Kjører ikke i publisert app. Følger plattformens verktøyversjoner. |
| `engine.io`, `socket.io-parser`, `brace-expansion` | `react-email` (forhåndsvisning av e-postmaler) | Kjører ikke i publisert app. |
