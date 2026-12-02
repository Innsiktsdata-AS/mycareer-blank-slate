import { describe, expect, it } from "vitest";
import { decideCompanyOrganisationLink } from "../../../supabase/functions/analyze-company/company-link-policy";

const requestedOrganisationNumber = "999888777";

describe("kobling av delt selskapsprofil til organisasjonsnummer", () => {
  it("avviser at en vanlig innlogget bruker kobler en vilkårlig profil", () => {
    expect(
      decideCompanyOrganisationLink({
        existingOrganisationNumber: null,
        requestedOrganisationNumber,
        isAdmin: false,
      }),
    ).toBe("admin_required");
  });

  it("tillater administrator å opprette koblingen", () => {
    expect(
      decideCompanyOrganisationLink({
        existingOrganisationNumber: null,
        requestedOrganisationNumber,
        isAdmin: true,
      }),
    ).toBe("allowed");
  });

  it("krever ingen administrator når samme organisasjonsnummer allerede er koblet", () => {
    expect(
      decideCompanyOrganisationLink({
        existingOrganisationNumber: requestedOrganisationNumber,
        requestedOrganisationNumber,
        isAdmin: false,
      }),
    ).toBe("unchanged");
  });

  it("avviser erstatting av et annet organisasjonsnummer også for administrator", () => {
    expect(
      decideCompanyOrganisationLink({
        existingOrganisationNumber: "111222333",
        requestedOrganisationNumber,
        isAdmin: true,
      }),
    ).toBe("conflict");
  });
});
