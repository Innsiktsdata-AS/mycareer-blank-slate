// Gjenbruksregelen for arbeidsgiveranalyser: 90 dager, på hold under testing.
import { describe, expect, it } from "vitest";
import {
  COMPANY_REUSE_DAYS,
  decideCompanyReuse,
  isReuseEnforced,
} from "../../../supabase/functions/analyze-company/reuse-policy";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 1);
const daysAgo = (d: number) => new Date(now - d * DAY).toISOString();
const base = {
  analysisVersion: 2,
  nowMs: now,
  registerHasAdvanced: false,
  force: false,
  isAdmin: false,
};

describe("gjenbruk av arbeidsgiveranalyse", () => {
  it("vinduet er 90 dager", () => {
    expect(COMPANY_REUSE_DAYS).toBe(90);
  });

  it("er på hold med mindre bryteren er satt til true", () => {
    expect(isReuseEnforced(undefined)).toBe(false);
    expect(isReuseEnforced("")).toBe(false);
    expect(isReuseEnforced("false")).toBe(false);
    expect(isReuseEnforced("true")).toBe(true);
  });

  it("håndhevet: analyse yngre enn 90 dager gjenbrukes selv når brukeren ber om ny", () => {
    const d = decideCompanyReuse({ ...base, ratedAt: daysAgo(89), force: true, enforced: true });
    expect(d.companyFresh).toBe(true);
    expect(d.forceDenied).toBe(true);
    expect(d.reuseUntil).toBe(new Date(now + 1 * DAY).toISOString());
  });

  it("håndhevet: nye registerdata gir ikke ny analyse innenfor 90 dager", () => {
    const d = decideCompanyReuse({
      ...base,
      ratedAt: daysAgo(10),
      registerHasAdvanced: true,
      enforced: true,
    });
    expect(d.companyFresh).toBe(true);
  });

  it("håndhevet: etter 90 dager lages ny analyse", () => {
    const d = decideCompanyReuse({ ...base, ratedAt: daysAgo(90), enforced: true });
    expect(d.companyFresh).toBe(false);
    expect(d.forceDenied).toBe(false);
  });

  it("håndhevet: administrator kan tvinge frem ny analyse", () => {
    const d = decideCompanyReuse({
      ...base,
      ratedAt: daysAgo(5),
      force: true,
      isAdmin: true,
      enforced: true,
    });
    expect(d.companyFresh).toBe(false);
    expect(d.forceDenied).toBe(false);
  });

  it("håndhevet: eldre analyseversjon gjenbrukes ikke", () => {
    const d = decideCompanyReuse({
      ...base,
      analysisVersion: 1,
      ratedAt: daysAgo(5),
      enforced: true,
    });
    expect(d.companyFresh).toBe(false);
  });

  it("på hold: «kjør på nytt» og nye registerdata gir fortsatt ny analyse", () => {
    expect(
      decideCompanyReuse({ ...base, ratedAt: daysAgo(5), force: true, enforced: false })
        .companyFresh,
    ).toBe(false);
    expect(
      decideCompanyReuse({
        ...base,
        ratedAt: daysAgo(5),
        registerHasAdvanced: true,
        enforced: false,
      }).companyFresh,
    ).toBe(false);
    expect(decideCompanyReuse({ ...base, ratedAt: daysAgo(5), enforced: false }).companyFresh).toBe(
      true,
    );
  });
});
