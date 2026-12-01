import { describe, expect, it } from "vitest";
import {
  loadApprovedCareerContext,
  readAllUserRows,
} from "../career-facts/approved-context.server";
import { selectApprovedFacts } from "../career-facts/approved-facts";

const owner = "user-a";
const atom = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  user_id: owner,
  atom_kind: "evidens",
  atom_type: "achievement",
  content_no: id,
  content_en: null,
  parent_atom_id: null,
  structured_data: {},
  evidence_atom_ids: [],
  confidence: "verified",
  attestation: "selvrapportert",
  user_confirmed: true,
  is_active: true,
  source_type: "user_input",
  state: null,
  mangel_state: null,
  event_start: null,
  event_end: null,
  event_precision: null,
  valid_from: null,
  valid_to: null,
  viktighet: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-11-23T00:00:00Z",
  ...extra,
});

function client(
  tables: Record<string, Array<{ id: string; [key: string]: unknown }>>,
  options: { rowCap?: number; failTable?: string; inconsistent?: boolean } = {},
) {
  let page = 0;
  return {
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const q = {
        select: () => q,
        eq: (key: string, value: unknown) => {
          rows = rows.filter((r) => r[key] === value);
          return q;
        },
        not: (key: string) => {
          rows = rows.filter((r) => r[key] !== null);
          return q;
        },
        in: (key: string, values: unknown[]) => {
          rows = rows.filter((r) => values.includes(r[key]));
          return q;
        },
        order: () => {
          rows.sort((a, b) => a.id.localeCompare(b.id));
          return q;
        },
        range: async (from: number, to: number) => {
          page++;
          return {
            data: rows.slice(from, Math.min(to + 1, from + (options.rowCap ?? 500))),
            error: options.failTable === table ? { message: "denied" } : null,
            count: rows.length + (options.inconsistent && page > 1 ? 1 : 0),
          };
        },
      };
      return q;
    },
  };
}

describe("felles komplett genereringsgrunnlag", () => {
  it("brukerbekreftet kompetanse, resultat, sertifikat og erfaring er brukbare uten dokument eller resultatkobling", async () => {
    const atoms = ["skill", "achievement", "certification", "role"].map((type) =>
      atom(type, { atom_type: type }),
    );
    const before = await loadApprovedCareerContext(client({ career_atoms: atoms }), owner);
    expect(before.facts.map((f) => f.id).sort()).toEqual(atoms.map((a) => a.id).sort());
    expect(
      before.facts.every((f) => f.documentation === "none" && f.attestation === "selvrapportert"),
    ).toBe(true);
    const after = await loadApprovedCareerContext(
      client({
        career_atoms: atoms,
        career_atom_sources: [
          {
            id: "link",
            user_id: owner,
            atom_id: "certification",
            document_id: "certificate",
            approved_by: owner,
          },
        ],
        documents: [{ id: "certificate", user_id: owner, deleted_at: null }],
      }),
      owner,
    );
    expect(after.facts.map((f) => f.id).sort()).toEqual(before.facts.map((f) => f.id).sort());
    expect(after.facts.find((f) => f.id === "certification")).toMatchObject({
      documentation: "documented",
      attestation: "selvrapportert",
      content: "certification",
    });
    expect(after.facts.find((f) => f.id === "skill")?.documentation).toBe("none");
  });
  it("rollefilteret tar med metrics under prestasjoner og stopper sykliske referanser", () => {
    const rows = [
      atom("role", { atom_type: "role" }),
      atom("achievement", { parent_atom_id: "role" }),
      atom("metric", { parent_atom_id: "achievement", atom_type: "metric" }),
      atom("cycle1", { parent_atom_id: "cycle2" }),
      atom("cycle2", { parent_atom_id: "cycle1" }),
    ];
    const result = selectApprovedFacts(rows, new Set(), new Map(), { roleId: "role" });
    expect(result.undated.map((f) => f.id).sort()).toEqual(["achievement", "metric", "role"]);
  });
  it("henter over 2000 fakta selv om serveren returnerer færre rader enn ønsket side", async () => {
    const atoms = Array.from({ length: 2101 }, (_, i) => atom(String(i).padStart(5, "0")));
    const result = await loadApprovedCareerContext(
      client({ career_atoms: atoms }, { rowCap: 127 }),
      owner,
    );
    expect(result.facts).toHaveLength(2101);
    expect(new Set(result.facts.map((f) => f.id)).size).toBe(2101);
  });

  it("beholder dokumentstatus for flere enn 500 dokumenter", async () => {
    const atoms = Array.from({ length: 601 }, (_, i) => atom(`a${i}`));
    const docs = atoms.map((a) => ({ id: `d${a.id}`, user_id: owner, deleted_at: null }));
    const links = atoms.map((a, i) => ({
      id: `l${i}`,
      user_id: owner,
      atom_id: a.id,
      document_id: `d${a.id}`,
      approved_by: owner,
    }));
    const result = await loadApprovedCareerContext(
      client({ career_atoms: atoms, career_atom_sources: links, documents: docs }, { rowCap: 73 }),
      owner,
    );
    expect(result.facts.filter((f) => f.documentation === "documented")).toHaveLength(601);
  });

  it("bruker felles godkjenningsregel og utelater andre brukeres og ubekreftede fakta", async () => {
    const atoms = [
      atom("manual"),
      atom("other", { user_id: "user-b" }),
      atom("unchecked", { user_confirmed: false }),
      atom("material", { source_type: "career_material", confidence: "inferred" }),
      atom("unapproved-material", { source_type: "career_material", confidence: "inferred" }),
    ];
    const proposals = [
      {
        id: "p1",
        user_id: owner,
        applied_atom_id: "material",
        source_type: "career_material",
        status: "approved",
      },
    ];
    const result = await loadApprovedCareerContext(
      client({ career_atoms: atoms, atom_enrichment_proposals: proposals }),
      owner,
    );
    expect(result.facts.map((f) => f.id).sort()).toEqual(["manual", "material"]);
  });

  it("bevarer metric → prestasjon → rolle, anslag og egne ønsker uten å gjøre ønsker til erfaring", async () => {
    const atoms = [
      atom("role", { atom_type: "role" }),
      atom("achievement", { parent_atom_id: "role" }),
      atom("metric", {
        atom_type: "metric",
        parent_atom_id: "achievement",
        structured_data: { value: 20, unit: "%", is_estimate: true },
      }),
      atom("wish", { atom_kind: "onske", atom_type: null, content_no: "Ønsker lederansvar" }),
    ];
    const result = await loadApprovedCareerContext(client({ career_atoms: atoms }), owner);
    const metric = result.facts.find((f) => f.id === "metric")!;
    expect(metric.roleId).toBe("role");
    expect(metric.parentId).toBe("achievement");
    expect(metric.structuredData.is_estimate).toBe(true);
    expect(result.facts.some((f) => f.id === "wish")).toBe(false);
    expect(result.preferences[0].content).toBe("Ønsker lederansvar");
  });

  it("stopper ved feil i godkjenningslesing og ved et datasett som endrer størrelse", async () => {
    await expect(
      loadApprovedCareerContext(client({}, { failTable: "atom_enrichment_proposals" }), owner),
    ).rejects.toThrow("approved_context_read_failed");
    await expect(
      readAllUserRows(
        client({ career_atoms: [atom("a"), atom("b")] }, { rowCap: 1, inconsistent: true }),
        "career_atoms",
        owner,
        "*",
      ),
    ).rejects.toThrow("approved_context_unstable_read");
  });
});
