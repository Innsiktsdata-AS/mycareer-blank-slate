import { test, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { localEnvironment } from "./local-fixture";
import { executePackageCommand } from "../../src/lib/application-package/service.server";
import { digest } from "../../src/lib/application-package/hash.server";

test.skipIf(process.env.RUN_OWN_DIALOG_UPGRADE !== "1")(
  "carry the users actual visible selection and drafts into dialog without AI calls or profile changes",
  async () => {
    const folder = process.env.KARRIERENMIN_OWN_TEST_DIR!;
    const userId = process.env.KARRIERENMIN_OWN_USER_ID!;
    const applicationId = process.env.KARRIERENMIN_OWN_APPLICATION_ID!;
    expect(folder).toBeTruthy();
    expect(userId).toBeTruthy();
    expect(applicationId).toBeTruthy();
    const carry = JSON.parse(readFileSync(folder + "/ui-carry-to-dialog.json", "utf8"));
    const { db } = localEnvironment();
    const profile = async () => {
      const r = await db.from("career_atoms").select("*").eq("user_id", userId).order("id");
      expect(r.error).toBeNull();
      return digest(r.data);
    };
    const before = await profile();
    let v = await executePackageCommand(db, userId, {
      command: "createOrResumePackage",
      applicationId,
    });
    expect(v.status).toBe("requires_input");
    const calls = (
      await db.from("application_packages").select("model_calls,spent_usd").eq("id", v.id).single()
    ).data;
    expect(carry.selection.length).toBe(v.facts.length);
    const selected = carry.selection.flatMap((choice: { content: string; selected: boolean }) => {
      const matches = v.facts.filter((f) => f.content === choice.content);
      expect(matches).toHaveLength(1);
      return choice.selected ? [matches[0].id] : [];
    });
    v = await executePackageCommand(db, userId, {
      command: "saveDialogSelection",
      packageId: v.id,
      expectedVersion: v.version,
      selectedFactIds: selected,
    });
    for (const a of carry.answers) {
      const q = v.questions.find((q) => q.key === a.key);
      expect(q).toBeTruthy();
      v = await executePackageCommand(db, userId, {
        command: "saveDialogItem",
        packageId: v.id,
        expectedVersion: v.version,
        expectedSourceVersion: 0,
        item: {
          key: "q_" + q.key,
          target: "question",
          targetId: q.key,
          intent: ["motivation", "direction"].includes(q.kind) ? "wording" : "add",
          replacesFactId: null,
          text: a.text,
          disposition: a.disposition,
        },
      });
    }
    expect(await profile()).toBe(before);
    expect(
      (
        await db
          .from("application_packages")
          .select("model_calls,spent_usd")
          .eq("id", v.id)
          .single()
      ).data,
    ).toEqual(calls);
    writeFileSync(
      folder + "/dialog-upgrade-result.json",
      JSON.stringify({
        checkedAt: new Date().toISOString(),
        selectedCount: selected.length,
        draftCount: carry.answers.length,
        profileUnchanged: true,
        additionalModelCalls: 0,
      }),
      { mode: 0o600 },
    );
  },
);
