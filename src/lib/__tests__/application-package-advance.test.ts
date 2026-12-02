import { expect, test, vi } from "vitest";

vi.mock("@/lib/ai-model/model.server", () => ({
  isModelRuntimeConfigured: async () => false,
}));
vi.mock("@/integrations/supabase/client.server", () => {
  throw new Error("Database must not be loaded before model configuration is checked");
});

test("missing model configuration leaves queued work untouched", async () => {
  const { advanceOwnPackage } = await import("../application-package/advance.server");
  await expect(advanceOwnPackage("user", "package")).resolves.toEqual({ worked: false });
});
