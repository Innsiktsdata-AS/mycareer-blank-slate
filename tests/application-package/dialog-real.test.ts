import { test, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { fixture, syntheticModel, PRIVATE } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
  packageView,
} from "../../src/lib/application-package/service.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";
import { loadApprovedCareerContext } from "../../src/lib/career-facts/approved-context.server";

test.skipIf(process.env.RUN_DIALOG_REAL_AI !== "1")(
  "real isolated refinement turns explicit notes into user-confirmable skills, results, experience and credentials without attachments",
  async () => {
    const f = await fixture();
    process.env.ANTHROPIC_API_KEY = readFileSync(PRIVATE + "/anthropic-test-key", "utf8").trim();
    let v: any = await executePackageCommand(f.db, f.userId, {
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
    for (let i = 0; i < 3; i++)
      await runPackageStep(f.db, { packageId: v.id, userId: f.userId }, syntheticModel());
    v = await packageView(f.db, await ownPackage(f.db, v.id, f.userId));
    const notes = [
      ["skill", "Jeg behersker Claude og MCP i det daglige arbeidet."],
      [
        "certification",
        "Jeg har AWS Certified Cloud Practitioner-sertifisering. Jeg har ikke lastet opp sertifikatet.",
      ],
      [
        "achievement",
        "Jeg forbedret overleveringen mellom teamene, slik at de fikk bedre oversikt.",
      ],
      ["role", "Jeg arbeidet som prosjektleder i FjordEksempel AS."],
    ];
    const report: any[] = [];
    for (const [kind, text] of notes) {
      const key = "real_" + kind;
      v = await executePackageCommand(f.db, f.userId, {
        command: "saveDialogItem",
        packageId: v.id,
        expectedVersion: v.version,
        expectedSourceVersion: 0,
        item: {
          key,
          target: "free",
          targetId: "",
          intent: "add",
          replacesFactId: null,
          text,
          disposition: "answered",
        },
      });
      v = await executePackageCommand(f.db, f.userId, {
        command: "proposeDialogItem",
        packageId: v.id,
        expectedVersion: v.version,
        key,
        sourceVersion: 1,
      });
      const result = await runPackageStep(f.db, { packageId: v.id, userId: f.userId });
      v = await executePackageCommand(f.db, f.userId, { command: "getPackage", packageId: v.id });
      report.push({ kind, result, error: v.error });
      writeFileSync(
        PRIVATE + "/artifacts/dialog-real-result.json",
        JSON.stringify({ packageId: v.id, results: report }, null, 2),
        { mode: 0o600 },
      );
      expect(result).toMatchObject({ status: "completed" });
      const proposal = v.dialog.items.find((i: any) => i.key === key).proposal;
      expect(proposal.facts.some((f: any) => f.atomType === kind)).toBe(true);
      v = await executePackageCommand(f.db, f.userId, {
        command: "confirmFactChanges",
        packageId: v.id,
        expectedVersion: v.version,
        changes: proposal.facts.map((f: any) => ({ key: f.key, confirm: true })),
      });
      v = await executePackageCommand(f.db, f.userId, {
        command: "acceptDialogItem",
        packageId: v.id,
        expectedVersion: v.version,
        key,
        proposalHash: proposal.hash,
      });
    }
    const receipts = await f.db
      .from("application_package_runs")
      .select("spent_usd,result")
      .eq("package_id", v.id)
      .eq("step", "fact_changes");
    expect(receipts.error).toBeNull();
    writeFileSync(
      PRIVATE + "/artifacts/dialog-real-result.json",
      JSON.stringify(
        {
          packageId: v.id,
          results: report,
          actualCalls: receipts.data?.length,
          spentUsd: receipts.data?.reduce((sum, r) => sum + Number(r.spent_usd), 0),
          usage: receipts.data?.map((r) => r.result?.modelReceipt?.usage),
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
    const context = await loadApprovedCareerContext(f.db, f.userId);
    expect(context.facts.filter((f) => f.structuredData.origin_dialog === true)).toHaveLength(4);
    expect(
      context.facts
        .filter((f) => f.structuredData.origin_dialog === true)
        .every((f) => f.attestation === "selvrapportert" && f.documentation === "none"),
    ).toBe(true);
  },
);
