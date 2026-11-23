import { test, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { loadApprovedCareerContext } from "../../src/lib/career-facts/approved-context.server";
test.skipIf(process.env.PREPARE_OWN_PROFILE_TEST !== "1")(
  "private own-profile snapshot obeys unchanged approval policy before any AI call",
  async () => {
    const folder = process.env.KARRIERENMIN_OWN_TEST_DIR!;
    expect(folder).toBeTruthy();
    const source = JSON.parse(readFileSync(folder + "/own-profile-snapshot.json", "utf8"));
    const runtime = JSON.parse(readFileSync(process.env.KARRIERENMIN_LOCAL_RUNTIME!, "utf8"));
    expect(runtime.API_URL).toBe("http://127.0.0.1:55321");
    const db = createClient(runtime.API_URL, runtime.SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });
    const context = await loadApprovedCareerContext(db, source.sourceUserId);
    const sourceById = new Map<
      string,
      { user_confirmed: boolean; confidence: string; content_no: string }
    >(source.atoms.map((a: { id: string }) => [a.id, a]));
    expect(context.facts.length).toBeGreaterThan(0);
    for (const fact of context.facts) {
      const original = sourceById.get(fact.id);
      expect(original).toBeDefined();
      expect(original?.user_confirmed).toBe(true);
      expect(original?.confidence).toBe("verified");
      expect(fact.content).toBe(original?.content_no);
    }
    const types: Record<string, number> = {};
    for (const fact of context.facts)
      types[fact.type ?? "unknown"] = (types[fact.type ?? "unknown"] ?? 0) + 1;
    writeFileSync(
      folder + "/profile-readiness.json",
      JSON.stringify(
        {
          checkedAt: new Date().toISOString(),
          sourceActiveRows: source.atoms.length,
          approvedFacts: context.facts.length,
          preferences: context.preferences.length,
          excludedFactCount: context.excludedFactCount,
          factTypes: types,
          undatedFacts: context.facts.filter((f) => !f.event).length,
          paidCalls: 0,
          productionWrites: 0,
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
  },
);
