import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { workerSecretMatches } from "../application-package/worker-secret.server";
import { keepAlive, backgroundSupported } from "../application-package/background.server";
import { handlePackagePreflight } from "../application-package/preflight.server";

const call = (secret?: string, query = "") =>
  handlePackagePreflight(
    new Request("https://app.invalid/api/internal/application-package-preflight" + query, {
      method: "POST",
      headers: secret === undefined ? {} : { "x-worker-secret": secret },
    }),
  );
const SECRET = "s".repeat(64);
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("APPLICATION_PACKAGE_WORKER_SECRET", SECRET);
  vi.stubEnv("APPLICATION_PACKAGE_RENDERER_URL", "https://renderer.invalid/render");
  vi.stubEnv("APPLICATION_PACKAGE_RENDERER_SECRET", "renderer-secret-value");
  vi.stubEnv("APPLICATION_PACKAGE_ENABLED", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

test("secret comparison rejects missing, empty, wrong and prefix values", () => {
  expect(workerSecretMatches(SECRET, SECRET)).toBe(true);
  for (const bad of [null, "", "wrong", SECRET.slice(0, 63), SECRET + "s"])
    expect(workerSecretMatches(bad, SECRET)).toBe(false);
  expect(workerSecretMatches("", "")).toBe(false);
});

test("preflight is closed without a configured secret and never reaches the renderer", async () => {
  vi.stubEnv("APPLICATION_PACKAGE_WORKER_SECRET", "");
  const res = await call(SECRET);
  expect(res.status).toBe(503);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("preflight rejects a missing or wrong secret before any work", async () => {
  expect((await call()).status).toBe(401);
  expect((await call("wrong")).status).toBe(401);
  expect((await call("Bearer some-user-jwt")).status).toBe(401);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("preflight renders a synthetic CV and letter with the switch off and leaks nothing", async () => {
  fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { sha256: string };
    return Response.json({ sha256: body.sha256, pageCount: 1 });
  });
  const res = await call(SECRET);
  const text = await res.text();
  expect(res.status).toBe(200);
  expect(JSON.parse(text)).toMatchObject({
    ok: true,
    cv: { ok: true, pages: 1 },
    letter: { ok: true, pages: 1 },
    packageEnabled: false,
    previewMode: false,
  });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls.every(([url]) => url === "https://renderer.invalid/render")).toBe(
    true,
  );
  for (const leaked of [SECRET, "renderer-secret-value", "renderer.invalid"])
    expect(text).not.toContain(leaked);
});

test("preflight reports a fixed code when the renderer refuses", async () => {
  fetchMock.mockResolvedValue(new Response("{}", { status: 401 }));
  const res = await call(SECRET);
  expect(res.status).toBe(502);
  expect(await res.json()).toMatchObject({
    ok: false,
    cv: { ok: false, code: "package_renderer_unavailable" },
  });
});

test("keepAlive returns the work's own result where no platform hook exists", async () => {
  expect(await backgroundSupported()).toBe(false);
  expect(await keepAlive(Promise.resolve(7))).toBe(7);
  await expect(keepAlive(Promise.reject(new Error("x")))).rejects.toThrow("x");
});

test("hold mode needs the secret, waits the fixed 135 s and touches nothing else", async () => {
  expect((await call("wrong", "?mode=hold135")).status).toBe(401);
  expect((await call(SECRET, "?mode=hold10")).status).toBe(400);
  vi.useFakeTimers();
  try {
    let settled = false;
    const pending = call(SECRET, "?mode=hold135&seconds=1").then((res) => {
      settled = true;
      return res;
    });
    await vi.advanceTimersByTimeAsync(134_000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    const res = await pending;
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(JSON.parse(text)).toEqual({ ok: true, mode: "hold135", heldMs: 135_000 });
    expect(text).not.toContain(SECRET);
  } finally {
    vi.useRealTimers();
  }
  expect(fetchMock).not.toHaveBeenCalled();
});
