export type CompanyOrganisationLinkDecision =
  | "unchanged"
  | "conflict"
  | "admin_required"
  | "allowed";

/**
 * Delte selskapsprofiler har ingen bruker-eier. En ny organisasjonsnummerkobling
 * kan derfor bare gjøres av administrator; allerede riktig kobling er uendret.
 */
export function decideCompanyOrganisationLink(input: {
  existingOrganisationNumber: string | null;
  requestedOrganisationNumber: string;
  isAdmin: boolean;
}): CompanyOrganisationLinkDecision {
  if (input.existingOrganisationNumber) {
    return input.existingOrganisationNumber === input.requestedOrganisationNumber
      ? "unchanged"
      : "conflict";
  }
  return input.isAdmin ? "allowed" : "admin_required";
}
