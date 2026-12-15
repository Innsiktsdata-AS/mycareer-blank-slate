import { it, expect } from "vitest";
import {
  eligible,
  validateInput,
  type Intake,
} from "../../../supabase/functions/score-pending-opportunities/intake";

const manual = { imported_job_email_id: null };
const mail = { id: "email", user_id: "A", intake_mode: "forwarding" };
const rows = [
  ...["manual_url", "manual_paste", "nav", "careerjet", "unknown", "linkedin"].map(
    (source_system) => ({ ...manual, source_system }),
  ),
  ...["linkedin", "finn", "other", "manual_paste", "nav"].map((source_system) => ({
    source_system,
    imported_job_email_id: mail.id,
    mail,
  })),
  ...["mailbox", "career_material"].map((intake_mode) => ({
    source_system: "linkedin",
    imported_job_email_id: mail.id,
    mail: { ...mail, intake_mode },
  })),
];
for (const [filter, expected] of Object.entries({
  all: ["manual_url", "manual_paste", "linkedin", "finn", "other"],
  manual: ["manual_url", "manual_paste"],
  other: ["other"],
  finn: ["finn"],
  linkedin: ["linkedin"],
})) {
  it("limits mixed job candidates to " + filter, () => {
    expect(
      rows.filter((row) => eligible(row, "A", filter as Intake)).map((row) => row.source_system),
    ).toEqual(expected);
  });
}
it("rejects misbound imports", () => {
  expect(eligible(rows[6]!, "B", "all")).toBe(false);
  expect(
    eligible({ source_system: "finn", mail, imported_job_email_id: "different" }, "A", "finn"),
  ).toBe(false);
});

const id = "00000000-0000-4000-8000-000000000001";
it.each([
  { source: "nav" },
  { source: "careerjet" },
  { source: "mailbox" },
  { source: null },
  { source: "all", user_opportunity_ids: [id] },
  { source: "manual", listing_status_ids: [id] },
  { source: "all", mode: "rescore", job_lead_ids: [] },
])("never broadens unsupported or empty targets %j", (input) => {
  expect(validateInput(input).ok).toBe(false);
});
it("preserves a manual rescore target", () => {
  expect(validateInput({ source: "manual", mode: "rescore", job_lead_ids: [id] })).toMatchObject({
    ok: true,
    value: { source: "manual", job_lead_ids: [id] },
  });
});
