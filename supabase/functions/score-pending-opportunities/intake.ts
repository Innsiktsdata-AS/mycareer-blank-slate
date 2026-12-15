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

// UUID keyset pagination. Filtering a full page down to zero is not EOF.
// An explicit ID set is bounded by validateInput and never expands to a batch.
export async function selectedRows(
  admin: any,
  userId: string,
  input: Validated,
  matches: (row: any, mode: Validated["mode"]) => boolean,
): Promise<any[]> {
  const selected: any[] = [];
  let cursor: string | undefined;
  while (selected.length < input.limit) {
    let jobLeadQuery = admin
      .from("job_leads")
      .select(
        "id, source_system, imported_job_email_id, mail:imported_job_emails!job_leads_imported_job_email_fk(id,user_id,intake_mode), title, company, location, work_type, posted_text, raw_snippet, raw_payload, status, qualification_status, ai_score, ai_scored_at, ai_reasoning, ai_match_highlights, ai_concerns, screening_status, screening_reasons, requirement_summary, match_score_version, match_scored_model",
      )
      .eq("user_id", userId)
      .order("id", { ascending: true })
      .in("source_system", sources[input.source]);
    if (input.job_lead_ids.length > 0) {
      // Målrettet re-evaluering: eksplisitte id-er velges uten status-/
      // qualification-filtre, slik at både nye rader og feilklassifiserte
      // duplikater (f.eks. status 'avvist') kan scores på nytt.
      jobLeadQuery = jobLeadQuery.in("id", input.job_lead_ids).limit(20);
    } else {
      jobLeadQuery = jobLeadQuery
        .in("status", ["ny"])
        .or("qualification_status.is.null,qualification_status.neq.rejected")
        .limit(200);
      if (cursor) jobLeadQuery = jobLeadQuery.gt("id", cursor);
    }
    const { data: jobLeadRows, error: jobLeadError } = await jobLeadQuery;
    if (jobLeadError) {
      throw new Error(`job_leads_select_failed:${jobLeadError.message}`);
    }

    if (!jobLeadRows?.length) break;
    for (const row of jobLeadRows) {
      if (eligible(row, userId, input.source) && matches(row, input.mode)) {
        selected.push(row);
        if (selected.length === input.limit) return selected;
      }
    }
    if (input.job_lead_ids.length) break;
    const last = jobLeadRows[jobLeadRows.length - 1].id;
    if (!last || (cursor && last <= cursor)) {
      throw new Error("job_leads_cursor_stalled");
    }
    cursor = last;
  }
  return selected;
}
