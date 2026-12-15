import { expect, it } from "vitest";
import {
  selectedRows,
  validateInput,
} from "../../../supabase/functions/score-pending-opportunities/intake";

const uuid = (i: number) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const row = (i: number, system = "manual_url") => ({
  id: uuid(i),
  user_id: "A",
  source_system: system,
  imported_job_email_id: null,
  status: "ny",
  current: false,
});
type Row = ReturnType<typeof row>;
function mock(data: Row[], errorOn = 0) {
  const cursors: string[] = [];
  let reads = 0;
  const admin = {
    from(table: string) {
      expect(table).toBe("job_leads");
      let page = [...data];
      let cap = 0;
      return {
        select() {
          return this;
        },
        eq(k: keyof Row, v: string) {
          page = page.filter((x) => x[k] === v);
          return this;
        },
        in(k: keyof Row, v: unknown[]) {
          page = page.filter((x) => v.includes(x[k]));
          return this;
        },
        order(k: string, o: { ascending: boolean }) {
          expect([k, o.ascending]).toEqual(["id", true]);
          page.sort((a, b) => a.id.localeCompare(b.id));
          return this;
        },
        or() {
          return this;
        },
        limit(n: number) {
          cap = n;
          return this;
        },
        gt(k: string, v: string) {
          expect(k).toBe("id");
          cursors.push(v);
          page = page.filter((x) => x.id > v);
          return this;
        },
        then(resolve: (x: unknown) => void) {
          reads++;
          resolve(
            reads === errorOn ? { error: { message: "offline" } } : { data: page.slice(0, cap) },
          );
        },
      };
    },
  };
  return {
    cursors,
    reads: () => reads,
    async load(opts: Record<string, unknown> = {}) {
      const input = validateInput({ limit: 1, ...opts });
      if (!input.ok) throw Error(input.field);
      return selectedRows(admin, "A", input.value, (x) => !x.current);
    },
  };
}
it.each([199, 200, 201, 400])("finds the next valid lead past %i ineligible rows", async (n) => {
  const target = row(n + 1);
  const q = mock([target, ...Array.from({ length: n }, (_, i) => row(i, "linkedin"))]);
  expect(await q.load()).toEqual([target]);
  expect(q.reads()).toBe(Math.floor(n / 200) + 1);
  if (n >= 200) expect(q.cursors[0]).toBe(uuid(199));
});
it("continues across current scores and stops exactly at the requested count", async () => {
  const data = Array.from({ length: 405 }, (_, i) => ({
    ...row(i),
    current: i !== 199 && i !== 400 && i !== 401,
  }));
  const q = mock([...data, { ...row(0), user_id: "B" }, row(2, "nav")]);
  expect((await q.load({ limit: 2 })).map((x) => x.id)).toEqual([uuid(199), uuid(400)]);
  expect(q.cursors).toEqual([uuid(199), uuid(399)]);
});
it("ends on exhausted input", async () => {
  const q = mock(Array.from({ length: 200 }, (_, i) => row(i, "other")));
  expect(await q.load()).toEqual([]);
  expect(q.reads()).toBe(2);
});
it("never broadens a targeted request", async () => {
  const q = mock([row(1), row(2, "other")]);
  expect(await q.load({ job_lead_ids: [uuid(2)], mode: "rescore" })).toEqual([]);
  expect(q.reads()).toBe(1);
});
it("does not silently return a partial batch on error", async () => {
  const q = mock([row(0), ...Array.from({ length: 201 }, (_, i) => row(i + 1, "other"))], 2);
  await expect(q.load({ limit: 2 })).rejects.toThrow("job_leads_select_failed");
});
