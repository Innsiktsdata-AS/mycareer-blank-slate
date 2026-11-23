import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { fixture, PRIVATE } from "./local-fixture";
test("job ad belongs through its application and authenticated readers cannot see another owners ad", async () => {
  const a = await fixture();
  const first = JSON.parse(readFileSync(PRIVATE + "/last-synthetic-user.json", "utf8"));
  const b = await fixture();
  const { error } = await a.db.from("job_ads").insert([
    { application_id: a.appId, raw_text: "Own job ad with an application owner." },
    { application_id: b.appId, raw_text: "Other owners private job ad." },
  ]);
  expect(error).toBeNull();
  const client = createClient(a.runtime.API_URL, a.runtime.ANON_KEY, {
    auth: { persistSession: false },
  });
  const auth = await client.auth.signInWithPassword({
    email: first.email,
    password: first.password,
  });
  expect(auth.error).toBeNull();
  const own = await client
    .from("job_ads")
    .select("raw_text")
    .eq("application_id", a.appId)
    .single();
  expect(own.error).toBeNull();
  expect(own.data?.raw_text).toBe("Own job ad with an application owner.");
  const other = await client.from("job_ads").select("raw_text").eq("application_id", b.appId);
  expect(other.error).toBeNull();
  expect(other.data).toEqual([]);
});
