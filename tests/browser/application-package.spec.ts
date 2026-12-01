import { unzipSync, strFromU8 } from "fflate";
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
test.describe.configure({ mode: "serial" });
const folder =
  process.env.KARRIERENMIN_PACKAGE_TEST_DIR ??
  join(homedir(), ".codex/test-envs/karrierenmin-soknadspakke-2026-12-01");
const user = JSON.parse(readFileSync(join(folder, "artifacts/dialog-ui-user.json"), "utf8"));
if (!user.email.endsWith("@example.invalid")) throw new Error("synthetic_user_required");
test("synthetic dialog browser flow", async ({ page }) => {
  test.setTimeout(180000);
  await page.goto("http://127.0.0.1:55341/login");
  await page.waitForFunction(() => {
    const form = document.querySelector("form");
    return form && Object.keys(form).some((key) => key.startsWith("__reactProps$"));
  });
  await page.getByLabel("E-post", { exact: true }).fill(user.email);
  await page.getByLabel("Passord", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Logg inn", exact: true }).click();
  await expect(page).toHaveURL(/\/(dashboard|onboarding|applications)(\?|$)/, { timeout: 60000 });
  await page.goto(`http://127.0.0.1:55341/applications/${user.applicationId}`);
  await expect(page.getByRole("textbox", { name: "Bedriftsnavn" })).toHaveValue(
    "FjordTek testbedrift",
  );
  await page.getByRole("link", { name: "Åpne søknadspakken" }).click();
  await page.getByRole("button", { name: "Spørsmål (3)", exact: true }).click();
  await expect(page.getByText("Hvorfor ønsker du denne jobben?", { exact: true })).toBeVisible({
    timeout: 30000,
  });
  const answer = "Jeg ønsker å lede tverrfaglige prosjekter og samarbeide tett med kunder.";
  await page.getByLabel("Skriv i stikkord", { exact: true }).fill(answer);
  await expect(
    page.getByRole("button", { name: "Lag forslag til formulering", exact: true }),
  ).toBeEnabled({ timeout: 15000 });
  await page.reload();
  await page.getByRole("button", { name: "Spørsmål (3)", exact: true }).click();
  await expect(page.getByLabel("Skriv i stikkord", { exact: true })).toHaveValue(answer);
  await page.getByRole("button", { name: "Lag forslag til formulering", exact: true }).click();
  await expect(page.getByRole("button", { name: "Bruk formuleringen", exact: true })).toBeEnabled({
    timeout: 30000,
  });
  await page.getByRole("button", { name: "Bruk formuleringen", exact: true }).click();
  await page.getByRole("button", { name: "Neste", exact: true }).click();
  await page.getByRole("button", { name: "Hopp over", exact: true }).click();
  await expect(page.getByText("Svaret er lagret.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Neste", exact: true }).click();
  await page.getByRole("button", { name: "Hopp over", exact: true }).click();
  await expect(page.getByText("Svaret er lagret.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Til oppsummering", exact: true }).click();
  await page.getByRole("combobox", { name: "Språk på CV og søknadsbrev" }).click();
  await page.getByRole("option", { name: "Engelsk", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Språk på CV og søknadsbrev" })).toHaveText(
    "Engelsk",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: join(folder, "artifacts/browser-mobile.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: join(folder, "artifacts/browser-desktop.png"), fullPage: true });
});

test("finish, review and download synthetic CV", async ({ page }) => {
  test.setTimeout(180000);
  await page.goto("http://127.0.0.1:55341/login");
  await page.waitForFunction(() => {
    const form = document.querySelector("form");
    return form && Object.keys(form).some((key) => key.startsWith("__reactProps$"));
  });
  await page.getByLabel("E-post", { exact: true }).fill(user.email);
  await page.getByLabel("Passord", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Logg inn", exact: true }).click();
  await expect(page).toHaveURL(/\/(dashboard|onboarding)(\?|$)/, { timeout: 60000 });
  await page.goto(`http://127.0.0.1:55341/applications/${user.applicationId}/pakke`);
  await page.getByRole("button", { name: "Fullfør", exact: true }).click();
  await page.getByRole("button", { name: "Fullfør gjennomgangen", exact: true }).click();
  await page.getByRole("button", { name: "Lag CV på engelsk", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Godkjenn denne versjonen", exact: true }),
  ).toBeEnabled({ timeout: 120000 });
  await page.getByRole("button", { name: "Godkjenn denne versjonen", exact: true }).click();
  await expect(page.getByRole("button", { name: "Be om Word-fil", exact: true })).toBeEnabled({
    timeout: 20000,
  });
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Be om Word-fil", exact: true }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.docx$/);
  const artifact = join(folder, "artifacts/browser-export.docx");
  await download.saveAs(artifact);
  const files = unzipSync(readFileSync(artifact));
  expect(strFromU8(files["word/document.xml"])).toContain("Kari Eksempel");

  await page.screenshot({
    path: join(folder, "artifacts/browser-cv-approved.png"),
    fullPage: true,
  });
});
