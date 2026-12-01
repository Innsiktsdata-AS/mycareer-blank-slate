/* eslint-disable @typescript-eslint/no-explicit-any -- arvet kode flyttet uendret hit fra en eldre fil; typene strammes inn separat */
// Radlogikk for NAV-synk: fletting, klassifisering og lagring.
// Skilt ut fra index.ts slik at lagringen kan testes uten HTTP-laget.
//
// Lagring skjer i bunker (processRowsBulk): ett kall per steg for hele bunken
// i stedet for 6–8 kall per stilling. Resultatet skal være det samme som om
// radene ble lagret én og én i rekkefølge (processRow).

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type UpstreamRow = {
  external_id: string;
  title: string | null;
  company_name: string | null;
  location: string | null;
  url: string | null;
  published_at: string | null;
  expires_at: string | null;
  application_due: string | null; // DATE in upstream; treat as string
  status: string; // "ACTIVE" | "INACTIVE"
  date_modified: string | null;
  nav_event_modified_at: string | null;
  updated_at?: string | null; // cursor-RPC only (mirror updated_at)
  raw_payload: Record<string, unknown> | null;
  source_event_version: string | null;
  source_payload_hash: string | null;
  source_event_id: string | null;
  changed_at?: string | null; // cursor-RPC only (tuple cursor)
};

/** Build the public arbeidsplassen URL — never the feed-API URL (which 401s). */
function navDisplayUrl(externalId: string | null, navDetail: any, rawPayload: any): string | null {
  const candidates = [
    navDetail && typeof navDetail === "object" ? (navDetail as any).uuid : null,
    rawPayload && typeof rawPayload === "object" && (rawPayload as any).nav_detail
      ? (rawPayload as any).nav_detail.uuid
      : null,
    rawPayload && typeof rawPayload === "object" && (rawPayload as any)._feed_entry
      ? (rawPayload as any)._feed_entry.uuid
      : null,
    externalId && UUID_RE.test(externalId) ? externalId : null,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && UUID_RE.test(c)) {
      return `https://arbeidsplassen.nav.no/stillinger/stilling/${c}`;
    }
  }
  return null;
}

function normalizeWorkExtent(navDetail: any): string | null {
  if (!navDetail || typeof navDetail !== "object") return null;
  const ad = (navDetail as any).ad_content ?? null;
  const j = (navDetail as any).json ?? null;
  const raw = (ad && ad.extent) ?? (j && j.extent) ?? null;
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  if (v === "heltid") return "full_time";
  if (v === "deltid") return "part_time";
  return null;
}

function normalizeEngagementType(navDetail: any): string | null {
  if (!navDetail || typeof navDetail !== "object") return null;
  const ad = (navDetail as any).ad_content ?? null;
  const j = (navDetail as any).json ?? null;
  const raw = (ad && ad.engagementtype) ?? (j && j.engagementtype) ?? null;
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  if (v === "fast" || v === "faste stillinger") return "permanent";
  if (v === "vikariat" || v === "midlertidig" || v === "engasjement" || v === "sesong")
    return "temporary";
  if (v === "prosjekt" || v === "prosjektstilling" || v === "oppdrag") return "project";
  if (v === "interim") return "interim";
  return null;
}

/** Reliable upstream NAV event-time sources (used for grace eligibility). */
const RELIABLE_CHOSEN_FROM = new Set([
  "incoming.source_event_version",
  "incoming.nav_event_modified_at",
  "incoming.date_modified",
  "nav_detail._feed_entry.sistEndret",
  "nav_detail.sistEndret",
  "nav_detail.ad_content.updated",
  "nav_detail.json.updated",
]);

function pickInactiveSourceEventAt(
  existing: any,
  incoming: UpstreamRow,
): { iso: string; chosen_from: string; reliable: boolean } {
  // Upstream's source_event_version is the canonical event time — prefer it first.
  if (incoming.source_event_version) {
    return {
      iso: incoming.source_event_version,
      chosen_from: "incoming.source_event_version",
      reliable: true,
    };
  }
  if (incoming.nav_event_modified_at) {
    return {
      iso: incoming.nav_event_modified_at,
      chosen_from: "incoming.nav_event_modified_at",
      reliable: true,
    };
  }
  if (incoming.date_modified) {
    return { iso: incoming.date_modified, chosen_from: "incoming.date_modified", reliable: true };
  }
  const detail =
    (incoming.raw_payload &&
      typeof incoming.raw_payload === "object" &&
      (incoming.raw_payload as any).nav_detail) ||
    (existing && typeof existing === "object" && (existing as any).nav_detail) ||
    null;
  const feedSE =
    detail && typeof detail === "object"
      ? ((detail as any)?._feed_entry?.sistEndret ?? null)
      : null;
  if (typeof feedSE === "string" && feedSE) {
    return { iso: feedSE, chosen_from: "nav_detail._feed_entry.sistEndret", reliable: true };
  }
  const detailSE =
    detail && typeof detail === "object" ? ((detail as any)?.sistEndret ?? null) : null;
  if (typeof detailSE === "string" && detailSE) {
    return { iso: detailSE, chosen_from: "nav_detail.sistEndret", reliable: true };
  }
  const adU =
    detail && typeof detail === "object" ? ((detail as any)?.ad_content?.updated ?? null) : null;
  if (typeof adU === "string" && adU) {
    return { iso: adU, chosen_from: "nav_detail.ad_content.updated", reliable: true };
  }
  const jU = detail && typeof detail === "object" ? ((detail as any)?.json?.updated ?? null) : null;
  if (typeof jU === "string" && jU) {
    return { iso: jU, chosen_from: "nav_detail.json.updated", reliable: true };
  }
  const existingEvent =
    existing && typeof existing === "object" ? (existing as any).nav_inactive_event : null;
  const existingSourceEventAt =
    existingEvent && typeof existingEvent === "object"
      ? (existingEvent as any).source_event_at
      : null;
  const existingChosenFrom =
    existingEvent && typeof existingEvent === "object"
      ? (existingEvent as any).source_event_at_chosen_from
      : null;
  if (
    typeof existingSourceEventAt === "string" &&
    existingSourceEventAt &&
    typeof existingChosenFrom === "string" &&
    RELIABLE_CHOSEN_FROM.has(existingChosenFrom)
  ) {
    return {
      iso: existingSourceEventAt,
      chosen_from: `existing.nav_inactive_event(${existingChosenFrom})`,
      reliable: true,
    };
  }
  return { iso: new Date().toISOString(), chosen_from: "now_fallback", reliable: false };
}

function mergeNavPayload(
  existing: any,
  incoming: UpstreamRow,
): {
  payload: Record<string, unknown>;
  sourceEventAt: string | null;
  reliable: boolean;
  hadPriorActiveOrDetail: boolean;
} {
  const base: Record<string, unknown> = {
    ...(existing && typeof existing === "object" ? existing : {}),
  };
  const incomingRaw =
    incoming.raw_payload && typeof incoming.raw_payload === "object"
      ? (incoming.raw_payload as any)
      : {};
  const incomingDetail =
    incomingRaw.nav_detail && typeof incomingRaw.nav_detail === "object"
      ? incomingRaw.nav_detail
      : null;

  // Copy upstream raw_payload top-level scalar fields into base (without dropping rich nav_detail).
  // We treat upstream raw_payload as the source of truth for everything EXCEPT nav_detail
  // (which is preserved when incoming is sparse).
  for (const [k, v] of Object.entries(incomingRaw)) {
    if (k === "nav_detail") continue;
    if (v !== null && v !== undefined) (base as any)[k] = v;
  }

  const hadPriorActiveOrDetail =
    !!(base as any).nav_detail ||
    (typeof (base as any).last_nav_status === "string" &&
      (base as any).last_nav_status === "ACTIVE");

  const isActive = incoming.status === "ACTIVE";

  if (isActive) {
    if (incomingDetail) {
      if (
        (base as any).nav_detail &&
        JSON.stringify((base as any).nav_detail) !== JSON.stringify(incomingDetail)
      ) {
        (base as any).previous_nav_detail = (base as any).nav_detail;
      }
      (base as any).nav_detail = incomingDetail;
    }
    (base as any).last_nav_status = "ACTIVE";
    (base as any).last_nav_changed_at =
      incoming.source_event_version ??
      incoming.nav_event_modified_at ??
      incoming.date_modified ??
      incoming.changed_at ??
      new Date().toISOString();
    return { payload: base, sourceEventAt: null, reliable: true, hadPriorActiveOrDetail };
  }

  // INACTIVE: never overwrite existing rich nav_detail with sparse data.
  if (!(base as any).nav_detail && incomingDetail) (base as any).nav_detail = incomingDetail;
  const picked = pickInactiveSourceEventAt(existing, incoming);
  const graceEligible = picked.reliable || hadPriorActiveOrDetail;
  (base as any).nav_inactive_event = {
    at: incoming.changed_at ?? new Date().toISOString(),
    source_event_at: picked.iso,
    source_event_at_chosen_from: picked.chosen_from,
    source_event_at_reliable: picked.reliable,
    grace_eligible: graceEligible,
    external_id: incoming.external_id,
  };
  (base as any).last_nav_status = "INACTIVE";
  (base as any).last_nav_changed_at = picked.iso;
  return {
    payload: base,
    sourceEventAt: picked.iso,
    reliable: picked.reliable,
    hadPriorActiveOrDetail,
  };
}

/**
 * Apply conditional-merge predicate. Returns the action to take.
 * - "stale": incoming.source_event_version < stored.source_event_version → no write
 * - "noop":  same version AND same hash → no write
 * - "apply": newer event, or same version with different hash (richer payload), or first-time → write
 */
function classifyMerge(
  stored: { source_event_version: string | null; source_payload_hash: string | null },
  incoming: { source_event_version: string | null; source_payload_hash: string | null },
): "stale" | "noop" | "apply" {
  const sv = stored.source_event_version;
  const sh = stored.source_payload_hash;
  const iv = incoming.source_event_version;
  const ih = incoming.source_payload_hash;
  if (!sv || !iv) return "apply"; // first-time / missing → always apply
  const svT = Date.parse(sv);
  const ivT = Date.parse(iv);
  if (Number.isFinite(svT) && Number.isFinite(ivT)) {
    if (ivT < svT) return "stale";
    if (ivT === svT && sh && ih && sh === ih) return "noop";
  }
  return "apply";
}

type BuiltPosting = {
  spUpsert: any;
  merged: ReturnType<typeof mergeNavPayload>;
  isActive: boolean;
  wasInactive: boolean;
  safeUrl: string | null;
};

/** Bygger raden som skal lagres for én stilling. Ren funksjon: ingen databasekall. */
function buildSourcePostingUpsert(row: UpstreamRow, existingSp: any, fp: string): BuiltPosting {
  const title = row.title;
  const company = row.company_name;
  const merged = mergeNavPayload(existingSp?.raw_payload ?? null, row);
  const mergedPayload = merged.payload;
  const isActive = row.status === "ACTIVE";
  const wasInactive =
    existingSp?.posting_status === "expired" || existingSp?.posting_status === "removed";

  const safeUrl =
    navDisplayUrl(row.external_id, (mergedPayload as any).nav_detail, mergedPayload) ??
    (row.external_id && UUID_RE.test(row.external_id)
      ? `https://arbeidsplassen.nav.no/stillinger/stilling/${row.external_id}`
      : null);

  const newExtent = normalizeWorkExtent((mergedPayload as any).nav_detail);
  const newEngage = normalizeEngagementType((mergedPayload as any).nav_detail);
  // INACTIVE/sparse: never null out existing structured values.
  const finalExtent = isActive
    ? (newExtent ?? existingSp?.work_extent ?? null)
    : (existingSp?.work_extent ?? newExtent ?? null);
  const finalEngage = isActive
    ? (newEngage ?? existingSp?.engagement_type ?? null)
    : (existingSp?.engagement_type ?? newEngage ?? null);

  const nowIso = new Date().toISOString();
  const spUpsert: any = {
    source: "nav",
    source_external_id: row.external_id,
    raw_url: safeUrl,
    display_url: safeUrl,
    title,
    company,
    location: row.location ?? null,
    raw_payload: mergedPayload,
    identity_fingerprint: fp,
    published_at: row.published_at,
    last_seen_at: nowIso,
    posting_status: isActive ? "active" : "expired",
    work_extent: finalExtent,
    engagement_type: finalEngage,
    source_event_version: row.source_event_version ?? existingSp?.source_event_version ?? null,
    source_payload_hash: row.source_payload_hash ?? existingSp?.source_payload_hash ?? null,
    source_event_id: row.source_event_id ?? (existingSp as any)?.source_event_id ?? null,
    updated_at: nowIso,
  };

  if (isActive) {
    spUpsert.expired_at = null;
    if (wasInactive) spUpsert.reactivated_at = nowIso;
  } else {
    const existingExpired = (existingSp as any)?.expired_at as string | null | undefined;
    const observedTransition = merged.hadPriorActiveOrDetail;
    if (merged.reliable) {
      const candidateMs = Date.parse(merged.sourceEventAt ?? "");
      const nowMs = Date.parse(nowIso);
      const expiredIso = Number.isFinite(candidateMs)
        ? new Date(Math.min(candidateMs, nowMs)).toISOString()
        : nowIso;
      if (!existingExpired) {
        spUpsert.expired_at = expiredIso;
      } else {
        const existingMs = Date.parse(existingExpired);
        spUpsert.expired_at =
          Number.isFinite(existingMs) && existingMs < Date.parse(expiredIso)
            ? existingExpired
            : expiredIso;
      }
    } else if (observedTransition) {
      spUpsert.expired_at = existingExpired ?? nowIso;
    } else {
      // First-time INACTIVE without reliable upstream time AND no prior ACTIVE/detail:
      // do NOT fabricate expiry.
      spUpsert.expired_at = existingExpired ?? null;
    }
  }
  return { spUpsert, merged, isActive, wasInactive, safeUrl };
}

type RowOutcome = "insert" | "merge" | "noop" | "stale" | "data_issue" | "failed";

export type RowResult = {
  outcome: RowOutcome;
  spId?: string;
  canonicalId?: string;
  wasInactive?: boolean;
  isActive?: boolean;
  reliable?: boolean;
  hadPriorActiveOrDetail?: boolean;
  error?: string;
  reason?: string;
};

/**
 * Lagrer én stilling med ett kall per steg. Brukes som reserve når bunkelagringen
 * feiler, og for gjentatte external_id i samme bunke. `force` hopper over
 * stale/noop-vurderingen for rader bunkelagringen allerede hadde bestemt å skrive.
 */
export async function processRow(
  admin: any,
  row: UpstreamRow,
  opts: { force?: boolean } = {},
): Promise<RowResult> {
  try {
    const title = row.title;
    const company = row.company_name;
    if (!row.external_id || !title || !company) {
      // Feltnavnet må med: uten det sier loggen bare at noe manglet.
      const missing = [
        !row.external_id ? "external_id" : null,
        !title ? "title" : null,
        !company ? "company_name" : null,
      ]
        .filter(Boolean)
        .join(", ");
      return { outcome: "data_issue", reason: `missing required field: ${missing}` };
    }

    // Fetch existing
    const { data: existingSp } = await admin
      .from("source_postings")
      .select(
        "id, raw_payload, posting_status, work_extent, engagement_type, source_event_version, source_payload_hash, source_event_id, expired_at",
      )
      .eq("source", "nav")
      .eq("source_external_id", row.external_id)
      .maybeSingle();

    const decision = classifyMerge(
      {
        source_event_version: existingSp?.source_event_version ?? null,
        source_payload_hash: existingSp?.source_payload_hash ?? null,
      },
      {
        source_event_version: row.source_event_version,
        source_payload_hash: row.source_payload_hash,
      },
    );
    if (!opts.force) {
      if (decision === "stale") return { outcome: "stale" };
      if (decision === "noop") return { outcome: "noop" };
    }

    // Canonical fingerprint
    const { data: fpData, error: fpErr } = await admin.rpc("opportunity_fingerprint", {
      p_company: company,
      p_title: title,
      p_location: row.location ?? "",
    });
    if (fpErr) throw new Error(`fingerprint: ${fpErr.message}`);
    const fp = String(fpData);

    const { spUpsert, merged, isActive, wasInactive, safeUrl } = buildSourcePostingUpsert(
      row,
      existingSp,
      fp,
    );

    const { data: spUp, error: spErr } = await admin
      .from("source_postings")
      .upsert(spUpsert, { onConflict: "source,source_external_id" })
      .select("id")
      .single();
    if (spErr) throw new Error(`source_postings upsert: ${spErr.message}`);

    // Canonical
    const { data: existingCo } = await admin
      .from("canonical_opportunities")
      .select("id, live_until, primary_source")
      .eq("identity_fingerprint", fp)
      .maybeSingle();

    let canonicalId: string;
    if (existingCo) {
      canonicalId = existingCo.id;
      const upd: any = { updated_at: new Date().toISOString() };
      if (isActive) {
        upd.live_until = null;
        upd.display_title = title;
        upd.display_company = company;
        upd.display_location = row.location ?? null;
        upd.display_url = safeUrl;
      }
      await admin.from("canonical_opportunities").update(upd).eq("id", canonicalId);
    } else {
      const { data: coIns, error: coErr } = await admin
        .from("canonical_opportunities")
        .insert({
          identity_fingerprint: fp,
          display_title: title,
          display_company: company,
          display_location: row.location ?? null,
          display_url: safeUrl,
          primary_source: "nav",
        })
        .select("id")
        .single();
      if (coErr) throw new Error(`canonical insert: ${coErr.message}`);
      canonicalId = coIns.id;
    }

    await admin.from("opportunity_source_links").upsert(
      {
        canonical_opportunity_id: canonicalId,
        source_posting_id: spUp.id,
        link_role: existingCo ? "variant" : "primary",
        merge_reason: "nav_sync",
      },
      { onConflict: "canonical_opportunity_id,source_posting_id" },
    );

    // INACTIVE: compute live_until across linked source postings.
    if (!isActive) {
      const { data: linkedSp } = await admin
        .from("opportunity_source_links")
        .select("source_postings!inner(posting_status, expired_at)")
        .eq("canonical_opportunity_id", canonicalId);
      const all = (linkedSp ?? []) as any[];
      const allExpired =
        all.length > 0 &&
        all.every((l) => {
          const sp = (l as any).source_postings;
          return sp && (sp.posting_status === "expired" || sp.posting_status === "removed");
        });
      if (allExpired) {
        const graceEligible = merged.reliable || merged.hadPriorActiveOrDetail;
        let liveUntil: string;
        if (graceEligible) {
          const maxExpired = all
            .map((l) => (l as any).source_postings?.expired_at)
            .filter(Boolean)
            .sort()
            .pop();
          const baseDt = maxExpired ? new Date(maxExpired) : new Date();
          liveUntil = new Date(baseDt.getTime() + 7 * 24 * 3600 * 1000).toISOString();
        } else {
          liveUntil = new Date().toISOString();
        }
        await admin
          .from("canonical_opportunities")
          .update({ live_until: liveUntil, updated_at: new Date().toISOString() })
          .eq("id", canonicalId);
      }
    }

    return {
      outcome: existingSp ? "merge" : "insert",
      spId: spUp.id,
      canonicalId,
      wasInactive,
      isActive,
      reliable: merged.reliable,
      hadPriorActiveOrDetail: merged.hadPriorActiveOrDetail,
    };
  } catch (e: any) {
    return { outcome: "failed", error: String(e?.message ?? e) };
  }
}

// ---------------------------------------------------------------------------
// Bunkelagring
// ---------------------------------------------------------------------------

const BULK_CHUNK = 100;
const LINK_LOOKUP_CHUNK = 50;
const LINK_LOOKUP_MAX_ROWS = 1000;

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

type PendingRow = {
  i: number;
  row: UpstreamRow;
  existingSp: any;
  fp: string;
  built: BuiltPosting;
  spId: string;
  canonicalId: string;
  canonicalExisted: boolean;
};

type CanonicalItem = {
  id: string;
  active: boolean;
  title: string | null;
  company: string | null;
  location: string | null;
  url: string | null;
  set_live_until: boolean;
  live_until: string | null;
  hasInactive: boolean;
  graceEligible: boolean;
};

/**
 * Lagrer en hel bunke stillinger med ett databasekall per steg.
 *
 * Returnerer ett resultat per rad, i samme rekkefølge som `rows`. Feiler et
 * bunkesteg, lagres de aktuelle radene én og én (processRow), slik at en
 * enkelt dårlig rad ikke stopper resten og ingen rad blir halvveis lagret.
 */
export async function processRowsBulk(admin: any, rows: UpstreamRow[]): Promise<RowResult[]> {
  const results: (RowResult | undefined)[] = new Array(rows.length);
  const bulkIdx: number[] = [];
  const lateIdx: number[] = [];
  const seen = new Set<string>();

  rows.forEach((row, i) => {
    if (!row.external_id || !row.title || !row.company_name) {
      const missing = [
        !row.external_id ? "external_id" : null,
        !row.title ? "title" : null,
        !row.company_name ? "company_name" : null,
      ]
        .filter(Boolean)
        .join(", ");
      results[i] = { outcome: "data_issue", reason: `missing required field: ${missing}` };
    } else if (seen.has(row.external_id)) {
      // Samme external_id to ganger i én bunke kan ikke gå i samme upsert.
      lateIdx.push(i);
    } else {
      seen.add(row.external_id);
      bulkIdx.push(i);
    }
  });

  /** Rader bunken har bestemt skal skrives; satt når klassifiseringen er ferdig. */
  let pending: PendingRow[] | null = null;

  try {
    // 1) Eksisterende rader for hele bunken.
    const existing = new Map<string, any>();
    for (const part of chunks(
      bulkIdx.map((i) => rows[i].external_id),
      BULK_CHUNK,
    )) {
      const { data, error } = await admin
        .from("source_postings")
        .select(
          "id, source_external_id, raw_payload, posting_status, work_extent, engagement_type, source_event_version, source_payload_hash, source_event_id, expired_at",
        )
        .eq("source", "nav")
        .in("source_external_id", part);
      if (error) throw new Error(`source_postings lookup: ${error.message}`);
      for (const sp of data ?? []) existing.set(sp.source_external_id, sp);
    }

    // 2) Klassifisering.
    const toWrite: { i: number; row: UpstreamRow; existingSp: any }[] = [];
    for (const i of bulkIdx) {
      const row = rows[i];
      const existingSp = existing.get(row.external_id) ?? null;
      const decision = classifyMerge(
        {
          source_event_version: existingSp?.source_event_version ?? null,
          source_payload_hash: existingSp?.source_payload_hash ?? null,
        },
        {
          source_event_version: row.source_event_version,
          source_payload_hash: row.source_payload_hash,
        },
      );
      if (decision === "stale") results[i] = { outcome: "stale" };
      else if (decision === "noop") results[i] = { outcome: "noop" };
      else toWrite.push({ i, row, existingSp });
    }

    // 3) Gjenkjenningsnøkler i ett kall.
    const fpByK = new Map<number, string>();
    if (toWrite.length) {
      const { data, error } = await admin.rpc("nav_sync_fingerprints", {
        p_items: toWrite.map((p, k) => ({
          i: k,
          c: p.row.company_name,
          t: p.row.title,
          l: p.row.location ?? "",
        })),
      });
      if (error) throw new Error(`fingerprints: ${error.message}`);
      for (const r of data ?? []) fpByK.set(Number(r.idx), String(r.fp));
    }
    pending = toWrite.map((p, k) => {
      const fp = fpByK.get(k);
      if (!fp) throw new Error("fingerprints: missing result");
      return {
        ...p,
        fp,
        built: buildSourcePostingUpsert(p.row, p.existingSp, fp),
        spId: "",
        canonicalId: "",
        canonicalExisted: false,
      };
    });
    if (pending.length === 0) throw new BulkDone();

    // 4) Stillingsrader. Rader med og uten reactivated_at lagres hver for seg,
    //    ellers ville et manglende felt blitt nullstilt for resten av bunken.
    const spIdByExternal = new Map<string, string>();
    for (const group of [
      pending.filter((p) => "reactivated_at" in p.built.spUpsert),
      pending.filter((p) => !("reactivated_at" in p.built.spUpsert)),
    ]) {
      for (const part of chunks(group, BULK_CHUNK)) {
        const { data, error } = await admin
          .from("source_postings")
          .upsert(
            part.map((p) => p.built.spUpsert),
            { onConflict: "source,source_external_id" },
          )
          .select("id, source_external_id");
        if (error) throw new Error(`source_postings upsert: ${error.message}`);
        for (const r of data ?? []) spIdByExternal.set(r.source_external_id, r.id);
      }
    }
    for (const p of pending) {
      const spId = spIdByExternal.get(p.row.external_id);
      if (!spId) throw new Error("source_postings upsert: missing id");
      p.spId = spId;
    }

    // 5) Samlede oppføringer: finn eksisterende, opprett manglende.
    const canonByFp = new Map<string, string>();
    const uniqFps = Array.from(new Set(pending.map((p) => p.fp)));
    for (const part of chunks(uniqFps, BULK_CHUNK)) {
      const { data, error } = await admin
        .from("canonical_opportunities")
        .select("id, identity_fingerprint")
        .in("identity_fingerprint", part);
      if (error) throw new Error(`canonical lookup: ${error.message}`);
      for (const c of data ?? []) canonByFp.set(c.identity_fingerprint, c.id);
    }
    const existedBefore = new Set(canonByFp.keys());
    const creators = new Map<string, PendingRow>();
    for (const p of pending) {
      if (!existedBefore.has(p.fp) && !creators.has(p.fp)) creators.set(p.fp, p);
    }
    for (const part of chunks(Array.from(creators.values()), BULK_CHUNK)) {
      const { data, error } = await admin
        .from("canonical_opportunities")
        .insert(
          part.map((p) => ({
            identity_fingerprint: p.fp,
            display_title: p.row.title,
            display_company: p.row.company_name,
            display_location: p.row.location ?? null,
            display_url: p.built.safeUrl,
            primary_source: "nav",
          })),
        )
        .select("id, identity_fingerprint");
      if (error) throw new Error(`canonical insert: ${error.message}`);
      for (const c of data ?? []) canonByFp.set(c.identity_fingerprint, c.id);
    }
    for (const p of pending) {
      const id = canonByFp.get(p.fp);
      if (!id) throw new Error("canonical insert: missing id");
      p.canonicalId = id;
      // Raden som opprettet oppføringen er «primary»; alle andre er «variant».
      p.canonicalExisted = creators.get(p.fp) !== p;
    }

    // 6) Koblinger.
    for (const part of chunks(pending, 200)) {
      const { error } = await admin.from("opportunity_source_links").upsert(
        part.map((p) => ({
          canonical_opportunity_id: p.canonicalId,
          source_posting_id: p.spId,
          link_role: p.canonicalExisted ? "variant" : "primary",
          merge_reason: "nav_sync",
        })),
        { onConflict: "canonical_opportunity_id,source_posting_id" },
      );
      if (error) throw new Error(`links upsert: ${error.message}`);
    }

    // 7) Oppdatering av samlede oppføringer. Siste aktive rad bestemmer visningen;
    //    «synlig til» settes bare når ingen rad i bunken er aktiv og alle koblede
    //    stillinger er utløpt — samme sluttilstand som rad-for-rad.
    const items = new Map<string, CanonicalItem>();
    for (const p of pending) {
      let item = items.get(p.canonicalId);
      if (!item) {
        item = {
          id: p.canonicalId,
          active: false,
          title: null,
          company: null,
          location: null,
          url: null,
          set_live_until: false,
          live_until: null,
          hasInactive: false,
          graceEligible: false,
        };
        items.set(p.canonicalId, item);
      }
      if (p.built.isActive) {
        item.active = true;
        item.title = p.row.title;
        item.company = p.row.company_name;
        item.location = p.row.location ?? null;
        item.url = p.built.safeUrl;
      } else {
        item.hasInactive = true;
        item.graceEligible = p.built.merged.reliable || p.built.merged.hadPriorActiveOrDetail;
      }
    }

    const needLiveUntil = Array.from(items.values()).filter((it) => it.hasInactive && !it.active);
    for (const part of chunks(needLiveUntil, LINK_LOOKUP_CHUNK)) {
      const { data, error } = await admin
        .from("opportunity_source_links")
        .select("canonical_opportunity_id, source_postings!inner(posting_status, expired_at)")
        .in(
          "canonical_opportunity_id",
          part.map((it) => it.id),
        )
        .limit(LINK_LOOKUP_MAX_ROWS);
      if (error) throw new Error(`links lookup: ${error.message}`);
      if ((data ?? []).length >= LINK_LOOKUP_MAX_ROWS)
        throw new Error("links lookup: too many rows for one call");
      const byCanon = new Map<string, any[]>();
      for (const l of data ?? []) {
        const list = byCanon.get(l.canonical_opportunity_id) ?? [];
        list.push((l as any).source_postings);
        byCanon.set(l.canonical_opportunity_id, list);
      }
      for (const it of part) {
        const all = byCanon.get(it.id) ?? [];
        const allExpired =
          all.length > 0 &&
          all.every(
            (sp) => sp && (sp.posting_status === "expired" || sp.posting_status === "removed"),
          );
        if (!allExpired) continue;
        if (it.graceEligible) {
          const maxExpired = all
            .map((sp) => sp?.expired_at)
            .filter(Boolean)
            .sort()
            .pop();
          const baseDt = maxExpired ? new Date(maxExpired) : new Date();
          it.live_until = new Date(baseDt.getTime() + 7 * 24 * 3600 * 1000).toISOString();
        } else {
          it.live_until = new Date().toISOString();
        }
        it.set_live_until = true;
      }
    }

    for (const part of chunks(Array.from(items.values()), 200)) {
      const { error } = await admin.rpc("nav_sync_apply_canonical_updates", {
        p_items: part.map((it) => ({
          id: it.id,
          active: it.active,
          title: it.title,
          company: it.company,
          location: it.location,
          url: it.url,
          set_live_until: it.set_live_until,
          live_until: it.live_until,
        })),
      });
      if (error) throw new Error(`canonical update: ${error.message}`);
    }

    for (const p of pending) {
      results[p.i] = {
        outcome: p.existingSp ? "merge" : "insert",
        spId: p.spId,
        canonicalId: p.canonicalId,
        wasInactive: p.built.wasInactive,
        isActive: p.built.isActive,
        reliable: p.built.merged.reliable,
        hadPriorActiveOrDetail: p.built.merged.hadPriorActiveOrDetail,
      };
    }
  } catch (e: any) {
    if (!(e instanceof BulkDone)) {
      console.warn(
        "[sync-nav-opportunities] bulk write failed, falling back to row-by-row",
        JSON.stringify({ error: String(e?.message ?? e), rows: bulkIdx.length }),
      );
      // Rader bunken allerede hadde bestemt å skrive må skrives ferdig selv om
      // stillingsraden rakk å bli lagret (ellers ville de blitt regnet som noop).
      const forced = new Set((pending ?? []).map((p) => p.i));
      for (const i of bulkIdx) {
        if (results[i] && !forced.has(i)) continue;
        results[i] = await processRow(admin, rows[i], { force: forced.has(i) });
      }
    }
  }

  // Gjentatte external_id: i rekkefølge, etter at første forekomst er lagret.
  for (const i of lateIdx) results[i] = await processRow(admin, rows[i]);

  return results.map((r) => r ?? { outcome: "failed", error: "no result" });
}

/** Intern markør: ingenting å skrive i bunken. */
class BulkDone extends Error {}
