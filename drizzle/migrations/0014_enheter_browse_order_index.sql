CREATE INDEX IF NOT EXISTS idx_enheter_browse_ansatte_navn
  ON reg.enheter (antall_ansatte DESC NULLS LAST, navn)
  INCLUDE (organisasjonsnummer, forretningsadresse_fylkesnummer, forretningsadresse_kommunenummer, naeringskode1_kode)
  WHERE (COALESCE(slettet, false) = false);

ANALYZE reg.enheter;