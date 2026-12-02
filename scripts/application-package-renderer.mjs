// Private renderer sidecar, never an unauthenticated public upload endpoint.
import { createServer } from "node:http";
import { timingSafeEqual, createHash } from "node:crypto";
import { mkdtemp, writeFile, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
const exec = promisify(execFile);
const secret = process.env.APPLICATION_PACKAGE_RENDERER_SECRET_FILE
  ? (await readFile(process.env.APPLICATION_PACKAGE_RENDERER_SECRET_FILE, "utf8")).trim()
  : process.env.APPLICATION_PACKAGE_RENDERER_SECRET;
const tempRoot =
  process.env.APPLICATION_PACKAGE_RENDERER_TMPDIR ??
  (process.platform === "darwin" ? "/private/tmp" : tmpdir());
const soffice = process.env.APPLICATION_PACKAGE_SOFFICE;
const pdfinfo = process.env.APPLICATION_PACKAGE_PDFINFO;
if (!secret || !soffice || !pdfinfo) throw new Error("renderer_configuration_required");
let active = 0;
createServer(async (req, res) => {
  const reply = (status, data) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(data));
  };
  const given = Buffer.from(String(req.headers["x-renderer-secret"] ?? ""));
  const expected = Buffer.from(secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return reply(401, { error: "unauthorized" });
  if (req.method !== "POST" || req.url !== "/render") return reply(404, { error: "not_found" });
  if (active >= 2) return reply(503, { error: "renderer_busy" });
  active++;
  let dir;
  try {
    let body = "";
    for await (const part of req) {
      body += part;
      if (Buffer.byteLength(body) > 2_000_000) throw new Error("too_large");
    }
    const input = JSON.parse(body);
    const bytes = Buffer.from(input.docx, "base64");
    const hash = createHash("sha256").update(bytes).digest("hex");
    if (input.sha256 !== hash || bytes.length > 1_500_000 || bytes.readUInt32LE(0) !== 0x04034b50)
      throw new Error("invalid_document");
    dir = await mkdtemp(join(tempRoot, "karrierenmin-render-"));
    await writeFile(join(dir, "document.docx"), bytes, { mode: 0o600 });
    await exec(
      soffice,
      [
        "-env:UserInstallation=" + pathToFileURL(join(dir, "profile")).href,
        "--headless",
        "--convert-to",
        "pdf",
        "--outdir",
        dir,
        join(dir, "document.docx"),
      ],
      { timeout: 45000, maxBuffer: 1048576, env: { ...process.env, TMPDIR: tempRoot } },
    );
    const { stdout } = await exec(pdfinfo, [join(dir, "document.pdf")], {
      timeout: 10000,
      maxBuffer: 65536,
    });
    const count = Number(stdout.match(/^Pages:\s+(\d+)$/m)?.[1]);
    if (!Number.isSafeInteger(count) || count < 1) throw new Error("layout_unknown");
    reply(200, { sha256: hash, pageCount: count, renderer: "libreoffice-pdfinfo-v1" });
  } catch {
    reply(422, { error: "render_failed" });
  } finally {
    active--;
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}).listen(
  Number(process.env.APPLICATION_PACKAGE_RENDERER_PORT ?? 55331),
  process.env.APPLICATION_PACKAGE_RENDERER_HOST ?? "127.0.0.1",
  () => console.log("Private package renderer started."),
);
