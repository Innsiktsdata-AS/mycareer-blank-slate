# Renderer HTTPS verification — 2026-12-02

Public endpoint: `https://renderer.karrierenmin.no/render`.

Verified over public HTTPS from Prod using a synthetic DOCX and the existing protected renderer secret. No personal data or model calls were used.

| Check | Observed |
| --- | --- |
| Missing secret | HTTP 401 |
| Wrong secret | HTTP 401 |
| Correct secret and valid DOCX | HTTP 200, one page, matching SHA-256 |
| Correct secret and invalid document hash | HTTP 422 |

The test used User-Agent `Karrierenmin-Renderer-Check/1.0`. Python's default User-Agent was rejected by Cloudflare with HTTP 403 / error 1010. Lovable separately reported HTTP 401 for unauthorized Node/Bun requests; authenticated production appserver rendering remains a release gate.

Renderer secret is stored outside Git on Prod and entered separately into Lovable Secrets. Never include its value in logs or documentation.

This verification does not activate the application package. Remaining gates include Git synchronization, authenticated appserver rendering, worker runtime and scheduling, available model identifiers and bounded live-model tests, and coordinated deployment of the letter input limit.
