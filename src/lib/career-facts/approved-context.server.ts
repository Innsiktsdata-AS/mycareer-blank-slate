/** Narrow read port avoids pretending the SDK's dynamic-select result is statically complete. */
type ReadQuery = {
  eq(column: string, value: unknown): ReadQuery;
  not(column: string, operator: string, value: unknown): ReadQuery;
  in(column: string, values: unknown[]): ReadQuery;
  order(column: string, options: { ascending: boolean }): ReadQuery;
  range(
    from: number,
    to: number,
  ): PromiseLike<{ data: unknown[] | null; error: unknown; count: number | null }>;
};
type ReadClient = {
  from(table: string): { select(columns: string, options: { count: "exact" }): ReadQuery };
};
/** Complete, user-scoped approved context; never raw import/document text. */
import {
  isUserConfirmedFact,
  selectApprovedFacts,
  type FactAtomRow,
  type ApprovedFact,
} from "./approved-facts";
import { sourceStatusByAtom } from "./source-status";

const PAGE_SIZE = 500;
type RichAtom = FactAtomRow & {
  content_en: string | null;
  structured_data: Record<string, unknown> | null;
  evidence_atom_ids: string[] | null;
  attestation: string | null;
  valid_from: string | null;
  valid_to: string | null;
  viktighet: number | null;
  updated_at: string;
};

export type ApprovedContextFact = ApprovedFact & {
  parentId: string | null;
  roleId: string | null;
  contentEn: string | null;
  structuredData: Record<string, unknown>;
  evidenceIds: string[];
  attestation: string | null;
  validFrom: string | null;
  validTo: string | null;
  sourceVersion: string;
};

export type ApprovedCareerContext = {
  schemaVersion: "1.0";
  facts: ApprovedContextFact[];
  preferences: Array<{
    id: string;
    kind: string;
    state: string | null;
    content: string;
    importance: number | null;
    validFrom: string | null;
    validTo: string | null;
  }>;
  excludedFactCount: number;
};

/** Supabase's row cap is not a completeness guarantee. Fail closed on every page. */
export async function readAllUserRows<T>(
  client: unknown,
  table: string,
  userId: string,
  select: string,
  apply: (query: ReadQuery) => ReadQuery = (q) => q,
): Promise<T[]> {
  const result: T[] = [];
  const seen = new Set<string>();
  let expected: number | null = null;
  for (let offset = 0; ; ) {
    const { data, error, count } = await apply(
      (client as ReadClient).from(table).select(select, { count: "exact" }).eq("user_id", userId),
    )
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (
      error ||
      !Array.isArray(data) ||
      typeof count !== "number" ||
      !Number.isSafeInteger(count) ||
      count < 0
    )
      throw new Error(`approved_context_read_failed:${table}`);
    if (expected !== null && expected !== count)
      throw new Error(`approved_context_unstable_read:${table}`);
    const totalCount: number = Number(count);
    expected = totalCount;
    for (const row of data) {
      if (
        !row ||
        typeof row !== "object" ||
        !("id" in row) ||
        typeof row.id !== "string" ||
        seen.has(row.id)
      )
        throw new Error(`approved_context_unstable_read:${table}`);
      seen.add(row.id);
      result.push(row as T);
    }
    offset += data.length;
    if (offset === totalCount) return result;
    if (data.length === 0 || offset > totalCount)
      throw new Error(`approved_context_incomplete_read:${table}`);
  }
}

function roleOf(atom: RichAtom, atoms: Map<string, RichAtom>): string | null {
  let node: RichAtom | undefined = atom;
  const seen = new Set<string>();
  while (node && !seen.has(node.id)) {
    seen.add(node.id);
    if (node.atom_type === "role") return node.id;
    node = node.parent_atom_id ? atoms.get(node.parent_atom_id) : undefined;
  }
  return null;
}

export async function readApprovedCareerRows(client: unknown, userId: string) {
  const [atoms, proposals, links] = await Promise.all([
    readAllUserRows<RichAtom>(
      client,
      "career_atoms",
      userId,
      "id,atom_kind,atom_type,content_no,content_en,parent_atom_id,structured_data,evidence_atom_ids,confidence,attestation,user_confirmed,is_active,source_type,state,mangel_state,event_start,event_end,event_precision,valid_from,valid_to,viktighet,created_at,updated_at",
      (q) => q.eq("is_active", true),
    ),
    readAllUserRows<{ id: string; applied_atom_id: string | null }>(
      client,
      "atom_enrichment_proposals",
      userId,
      "id,applied_atom_id",
      (q) =>
        q
          .eq("source_type", "career_material")
          .eq("status", "approved")
          .not("applied_atom_id", "is", null),
    ),
    readAllUserRows<{
      id: string;
      atom_id: string;
      document_id: string | null;
      approved_by: string | null;
    }>(client, "career_atom_sources", userId, "id,atom_id,document_id,approved_by"),
  ]);
  const approved = new Set(proposals.map((p) => p.applied_atom_id).filter((x): x is string => !!x));
  for (const link of links) if (link.approved_by === userId) approved.add(link.atom_id);
  const documentIds = [...new Set(links.map((l) => l.document_id).filter((x): x is string => !!x))];
  const documents = new Map<string, boolean>();
  for (let i = 0; i < documentIds.length; i += 200) {
    const data = await readAllUserRows<{ id: string; deleted_at: string | null }>(
      client,
      "documents",
      userId,
      "id,deleted_at",
      (q) => q.in("id", documentIds.slice(i, i + 200)),
    );
    for (const d of data) documents.set(d.id, Boolean(d.deleted_at));
  }
  const sources = sourceStatusByAtom(
    links.map((l) => ({
      atom_id: l.atom_id,
      document_id: l.document_id,
      document_exists: l.document_id ? documents.has(l.document_id) : false,
      document_deleted: l.document_id ? (documents.get(l.document_id) ?? false) : false,
    })),
  );
  return { atoms, approved, sources };
}

export async function loadApprovedCareerContext(
  client: unknown,
  userId: string,
): Promise<ApprovedCareerContext> {
  const { atoms, approved, sources } = await readApprovedCareerRows(client, userId);
  const selected = selectApprovedFacts(atoms, approved, sources);
  const byId = new Map(atoms.map((a) => [a.id, a]));
  const facts = [...selected.dated, ...selected.undated].map((fact) => {
    const atom = byId.get(fact.id)!;
    return {
      ...fact,
      parentId: atom.parent_atom_id,
      roleId: roleOf(atom, byId),
      contentEn: atom.content_en,
      structuredData: atom.structured_data ?? {},
      evidenceIds: (atom.evidence_atom_ids ?? []).filter((id) => {
        const evidence = byId.get(id);
        return evidence ? isUserConfirmedFact(evidence, approved) : false;
      }),
      attestation: atom.attestation,
      validFrom: atom.valid_from,
      validTo: atom.valid_to,
      sourceVersion: atom.updated_at,
    };
  });
  return {
    schemaVersion: "1.0",
    facts,
    preferences: atoms
      .filter(
        (a) =>
          ["onske", "maal", "verdi", "begrensning"].includes(a.atom_kind) &&
          a.user_confirmed === true &&
          a.state !== "forkastet",
      )
      .map((a) => ({
        id: a.id,
        kind: a.atom_kind,
        state: a.state,
        content: a.content_no ?? "",
        importance: a.viktighet,
        validFrom: a.valid_from,
        validTo: a.valid_to,
      })),
    excludedFactCount: atoms.filter((a) => a.atom_kind === "evidens").length - facts.length,
  };
}
