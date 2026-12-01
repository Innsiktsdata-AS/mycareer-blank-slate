import { test } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { localEnvironment, syntheticModel, PRIVATE } from "./local-fixture";
import { runPackageStep } from "../../src/lib/application-package/worker.server";
import type { ModelCallInput } from "../../src/lib/ai-model/types";

// Opt-in synthetic worker for browser QA. Scoped to the newly seeded test package;
// no production endpoint, provider credential or real model call is used.
test.skipIf(process.env.RUN_PACKAGE_BROWSER_WORKER !== "1")(
  "serve the isolated synthetic browser package until the operator stops it",
  async () => {
    const { db } = localEnvironment();
    const user = JSON.parse(readFileSync(PRIVATE + "/artifacts/dialog-ui-user.json", "utf8"));
    if (!user.email.endsWith("@example.invalid")) throw new Error("synthetic_user_required");
    const base = syntheticModel();
    const port = {
      ...base,
      call: async (input: ModelCallInput) => {
        if (!input.profile.taskKey.endsWith("_answer_refinement")) return base.call(input);
        const data = JSON.parse(input.messages[0].content.slice(6));
        return {
          ok: true as const,
          stopReason: "end_turn" as const,
          text: JSON.stringify({ formulation: data.item.text, facts: [], existingFactIds: [] }),
          requestId: "synthetic-browser",
          usage: { inputTokens: 100, outputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 },
          modelId: input.profile.modelId,
          apiVersion: "2023-06-01",
          requestOptionsSnapshot: input.profile.requestOptions,
          durationMs: 1,
          retryCount: 0,
        };
      },
    };
    const deadline = Date.now() + 20 * 60 * 1000;
    const stop = PRIVATE + "/artifacts/browser-worker.stop";
    writeFileSync(PRIVATE + "/artifacts/browser-worker.ready", "ready");
    while (Date.now() < deadline && !existsSync(stop)) {
      const result = await runPackageStep(
        db,
        { packageId: user.packageId, userId: user.userId },
        port,
      );
      if (result.status === "failed") throw new Error(JSON.stringify(result));
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  },
  21 * 60 * 1000,
);
