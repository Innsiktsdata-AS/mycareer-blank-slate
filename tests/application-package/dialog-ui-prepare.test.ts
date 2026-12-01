import type { ModelCallInput } from "../../src/lib/ai-model/types";
import { test, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { fixture, syntheticModel, PRIVATE } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
  packageView,
} from "../../src/lib/application-package/service.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";

test.skipIf(process.env.PREPARE_DIALOG_UI !== "1")(
  "prepare separate synthetic UI test without touching the own-user package",
  async () => {
    const f = await fixture();
    const credentials = JSON.parse(readFileSync(PRIVATE + "/last-synthetic-user.json", "utf8"));
    let v = await executePackageCommand(f.db, f.userId, {
      command: "createOrResumePackage",
      applicationId: f.appId,
    });
    v = await executePackageCommand(f.db, f.userId, {
      command: "saveIntake",
      packageId: v.id,
      expectedVersion: v.version,
      intake: f.intake,
      startAnalysis: true,
    });
    const port = syntheticModel();
    const questions = [
      {
        key: "motivation",
        kind: "motivation",
        text: "Hvorfor ønsker du denne jobben?",
        why: "Vi bruker dine egne grunner.",
        required: true,
        factIds: [],
        requirementIds: [],
      },
      {
        key: "result",
        kind: "result",
        text: "Hvilket resultat vil du fremheve?",
        why: "Et kvalitativt resultat er også nyttig.",
        required: false,
        factIds: [],
        requirementIds: ["r1"],
      },
      {
        key: "qualification",
        kind: "qualification",
        text: "Har du en sertifisering vi bør ta med?",
        why: "Brukerbekreftelse holder, vedlegg er frivillig.",
        required: false,
        factIds: [],
        requirementIds: [],
      },
    ];
    const p = {
      ...port,
      call: async (input: ModelCallInput) => {
        const r = await port.call(input);
        return input.profile.taskKey.endsWith("_questions")
          ? { ...r, text: JSON.stringify({ questions }) }
          : r;
      },
    };
    for (let i = 0; i < 3; i++)
      expect(await runPackageStep(f.db, { packageId: v.id, userId: f.userId }, p)).toMatchObject({
        status: "completed",
      });
    v = await packageView(f.db, await ownPackage(f.db, v.id, f.userId));
    writeFileSync(
      PRIVATE + "/artifacts/dialog-ui-user.json",
      JSON.stringify({ ...credentials, applicationId: f.appId, packageId: v.id }),
      { mode: 0o600 },
    );
    console.log("Synthetic UI application:", f.appId);
  },
);
