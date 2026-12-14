import { describe, expect, it, vi } from "vitest";
import {
  assertPublicHttpUrl,
  fetchPublicUrl,
  isPrivateAddress,
  UnsafeUrlError,
} from "../../../supabase/functions/_shared/public-url";

describe("assertPublicHttpUrl", () => {
  it("godtar vanlige offentlige adresser", () => {
    expect(assertPublicHttpUrl("https://www.finn.no/job/1").hostname).toBe("www.finn.no");
    expect(assertPublicHttpUrl("http://example.org/a").hostname).toBe("example.org");
  });

  it.each([
    "http://localhost/x",
    "http://127.0.0.1/",
    "http://2130706433/",
    "http://0x7f.1/",
    "http://169.254.169.254/latest/meta-data",
    "http://[::1]/",
    "http://10.0.0.5/",
    "https://intern.local/",
    "https://db.internal/",
    "https://user:pw@example.org/",
    "https://example.org:8443/",
    "ftp://example.org/",
    "file:///etc/passwd",
    "ikke en adresse",
  ])("avviser %s", (raw) => {
    expect(() => assertPublicHttpUrl(raw)).toThrow(UnsafeUrlError);
  });
});

describe("isPrivateAddress", () => {
  it("skiller interne fra offentlige adresser", () => {
    for (const ip of [
      "10.1.2.3",
      "172.16.0.1",
      "192.168.1.1",
      "127.0.0.1",
      "169.254.169.254",
      "100.64.0.1",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:10.0.0.1",
    ]) {
      expect(isPrivateAddress(ip)).toBe(true);
    }
    for (const ip of ["8.8.8.8", "172.32.0.1", "2606:4700::1111"]) {
      expect(isPrivateAddress(ip)).toBe(false);
    }
  });
});

describe("fetchPublicUrl", () => {
  it("does not fetch when DNS verification returns no addresses", async () => {
    const fetchImpl = vi.fn();
    await expect(
      fetchPublicUrl("https://example.org", {}, { resolve: async () => [], fetchImpl }),
    ).rejects.toBeInstanceOf(UnsafeUrlError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("does not fetch when DNS verification fails", async () => {
    const fetchImpl = vi.fn();
    await expect(
      fetchPublicUrl(
        "https://example.org",
        {},
        {
          resolve: async () => {
            throw new Error("DNS unavailable");
          },
          fetchImpl,
        },
      ),
    ).rejects.toThrow();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("avviser videresending til intern adresse uten å hente den", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } }),
    );
    await expect(
      fetchPublicUrl(
        "https://example.org/a",
        {},
        { fetchImpl: fetchImpl as unknown as typeof fetch },
      ),
    ).rejects.toBeInstanceOf(UnsafeUrlError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("avviser navn som peker til intern adresse", async () => {
    const fetchImpl = vi.fn();
    await expect(
      fetchPublicUrl(
        "https://example.org/a",
        {},
        {
          fetchImpl: fetchImpl as unknown as typeof fetch,
          resolve: async () => ["10.0.0.7"],
        },
      ),
    ).rejects.toBeInstanceOf(UnsafeUrlError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("følger videresending til offentlig adresse", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: "/b" } }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    const res = await fetchPublicUrl(
      "https://example.org/a",
      {},
      {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        resolve: async () => ["93.184.216.34"],
      },
    );
    expect(res.status).toBe(200);
    expect(fetchImpl.mock.calls[1]?.[0]).toBe("https://example.org/b");
  });
});

describe("kildekrav for annonsehenting", () => {
  it.each(["finn.no", "www.FINN.no.", "linkedin.com", "no.linkedin.com", "lnkd.in"])(
    "stopper %s før oppslag og etter videresending",
    async (host) => {
      const url = `https://${host}/jobb`;
      const resolve = vi.fn(async () => ["93.184.216.34"]);
      const fetchImpl = vi.fn(async () => Response.redirect(url));
      const options = { resolve, fetchImpl: fetchImpl as unknown as typeof fetch };
      await expect(fetchPublicUrl(url, {}, options)).rejects.toThrow(/PDF/);
      expect(resolve).not.toHaveBeenCalled();
      expect(fetchImpl).not.toHaveBeenCalled();
      await expect(fetchPublicUrl("https://example.org", {}, options)).rejects.toThrow(/PDF/);
      expect(resolve).toHaveBeenCalledTimes(1);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    },
  );
});
