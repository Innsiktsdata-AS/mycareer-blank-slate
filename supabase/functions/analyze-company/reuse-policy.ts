// Gjenbruksregel for arbeidsgiveranalyser.
//
// En ferdig analyse (versjon 2) gjenbrukes i COMPANY_REUSE_DAYS dager.
//
// Regelen har to nivåer:
//  - PÅ HOLD (standard): som før. «Kjør på nytt» (force) og nye registerdata
//    gir ny analyse også innenfor vinduet. Brukes mens løsningen testes.
//  - HÅNDHEVET (EMPLOYER_ANALYSIS_REUSE_ENFORCED=true): innenfor vinduet lages
//    det aldri ny analyse for vanlige brukere, uansett force og registerdata.
//    Bare administrator kan tvinge frem en ny.

export const COMPANY_REUSE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export function isReuseEnforced(flag: string | undefined | null): boolean {
  return (flag ?? "").trim().toLowerCase() === "true";
}

export type ReuseDecision = {
  /** Sann når lagret analyse skal brukes og ingen ny lages. */
  companyFresh: boolean;
  /** Sann når brukeren ba om ny analyse, men fikk den lagrede i stedet. */
  forceDenied: boolean;
  /** Når den lagrede analysen tidligst erstattes (ISO), ellers null. */
  reuseUntil: string | null;
};

export function decideCompanyReuse(input: {
  analysisVersion: number | null | undefined;
  ratedAt: string | null | undefined;
  nowMs: number;
  registerHasAdvanced: boolean;
  force: boolean;
  isAdmin: boolean;
  enforced: boolean;
}): ReuseDecision {
  const ratedMs = input.ratedAt ? new Date(input.ratedAt).getTime() : NaN;
  const windowMs = COMPANY_REUSE_DAYS * DAY_MS;
  const withinWindow =
    input.analysisVersion === 2 &&
    Number.isFinite(ratedMs) &&
    input.nowMs - ratedMs < windowMs;

  if (!withinWindow) return { companyFresh: false, forceDenied: false, reuseUntil: null };
  const reuseUntil = new Date(ratedMs + windowMs).toISOString();

  if (!input.enforced) {
    const fresh = !input.registerHasAdvanced && !input.force;
    return { companyFresh: fresh, forceDenied: false, reuseUntil: fresh ? reuseUntil : null };
  }

  if (input.force && input.isAdmin) return { companyFresh: false, forceDenied: false, reuseUntil: null };
  return { companyFresh: true, forceDenied: input.force, reuseUntil };
}
