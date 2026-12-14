const manual = ["manual_url", "manual_paste"];
const forwarded = ["linkedin", "finn", "other"];
export const sources = {
  manual,
  linkedin: ["linkedin"],
  finn: ["finn"],
  other: ["other"],
  all: [...manual, ...forwarded],
};
export type Intake = keyof typeof sources;

// The imported mail FK includes user_id. Check mode and ownership as well as
// source labels, including targeted rescores and records from older clients.
export function eligible(
  row: {
    source_system: string;
    imported_job_email_id: string | null;
    mail?: { id: string; user_id: string; intake_mode: string } | null;
  },
  userId: string,
  filter: Intake,
) {
  if (!sources[filter].includes(row.source_system)) return false;
  if (manual.includes(row.source_system)) {
    return row.imported_job_email_id === null;
  }
  return row.mail?.intake_mode === "forwarding" &&
    row.mail.user_id === userId &&
    row.mail.id === row.imported_job_email_id;
}

const ALLOWED_MODES = new Set(["pending", "stale", "rescore"]);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type Validated = {
  source: Intake;
  mode: "pending" | "stale" | "rescore";
  limit: number;
  dry_run: boolean;
  job_lead_ids: string[];
};

function validateIds(raw: unknown): string[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 20) return null;
  const result = raw.filter((value): value is string =>
    typeof value === "string"
  );
  if (
    result.length !== raw.length || result.some((value) => !UUID_RE.test(value))
  ) return null;
  return [...new Set(result)];
}

export function validateInput(
  raw: unknown,
): { ok: true; value: Validated } | { ok: false; field: string } {
  const obj = raw && typeof raw === "object"
    ? raw as Record<string, unknown>
    : {};
  const source = typeof obj.source === "string"
    ? obj.source.trim().toLowerCase()
    : "all";
  const mode = typeof obj.mode === "string"
    ? obj.mode.trim().toLowerCase()
    : "stale";
  if (
    !Object.hasOwn(sources, source) ||
    (obj.source !== undefined && typeof obj.source !== "string")
  ) return { ok: false, field: "source" };
  if (!ALLOWED_MODES.has(mode)) return { ok: false, field: "mode" };

  let limit = 20;
  if (obj.limit !== undefined && obj.limit !== null) {
    if (
      typeof obj.limit !== "number" || !Number.isInteger(obj.limit) ||
      obj.limit < 1 || obj.limit > 20
    ) {
      return { ok: false, field: "limit" };
    }
    limit = obj.limit;
  }
  if (obj.dry_run !== undefined && typeof obj.dry_run !== "boolean") {
    return { ok: false, field: "dry_run" };
  }
  const userOpportunityIds = validateIds(obj.user_opportunity_ids);
  const listingStatusIds = validateIds(obj.listing_status_ids);
  const jobLeadIds = validateIds(obj.job_lead_ids);
  if (userOpportunityIds === null || userOpportunityIds.length) {
    return { ok: false, field: "user_opportunity_ids" };
  }
  if (listingStatusIds === null || listingStatusIds.length) {
    return { ok: false, field: "listing_status_ids" };
  }
  if (jobLeadIds === null || (mode === "rescore" && jobLeadIds.length === 0)) {
    return { ok: false, field: "job_lead_ids" };
  }
  return {
    ok: true,
    value: {
      source: source as Validated["source"],
      mode: mode as Validated["mode"],
      limit,
      dry_run: obj.dry_run === true,
      job_lead_ids: jobLeadIds,
    },
  };
}
