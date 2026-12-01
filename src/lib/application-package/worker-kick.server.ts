const inflight = new Set<Promise<unknown>>();
export function kickPackageWorker(baseUrl: string, secret: string, packageId?: string) {
  const work = fetch(new URL("/api/internal/application-package-worker", baseUrl), {
    method: "POST",
    headers: { "x-worker-secret": secret, "content-type": "application/json" },
    body: JSON.stringify(packageId ? { packageId } : {}),
    redirect: "error",
  })
    .then((r) => r.text())
    .catch(() => undefined);
  const tracked = work.finally(() => inflight.delete(tracked));
  inflight.add(tracked);
  const runtime = globalThis as { EdgeRuntime?: { waitUntil?: (work: Promise<unknown>) => void } };
  runtime.EdgeRuntime?.waitUntil?.(tracked);
}
