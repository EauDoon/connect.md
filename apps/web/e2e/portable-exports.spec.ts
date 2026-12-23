import { readFile } from "node:fs/promises";

import { expect, test, type Page } from "@playwright/test";

import { SAMPLE_PROFILE } from "../lib/sample-documents";

async function savedText(page: Page, button: string) {
  const started = page.waitForEvent("download");
  await page.getByRole("button", { name: button, exact: true }).click();
  const download = await started;
  return { name: download.suggestedFilename(), text: await readFile((await download.path())!, "utf8") };
}

test("an agent reply becomes a draft and exports to a web page and JSON Resume without a request", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", (request) => { if (request.method() !== "GET") writes.push(request.url()); });
  await page.goto("/md");
  await page.getByText("Paste a complete Markdown draft", { exact: true }).click();
  const file = `${SAMPLE_PROFILE}\n## Volunteering\n\nTeaches first aid.\n`;
  await page.getByLabel("Markdown to import").fill(`Here is your file.\n\n\`\`\`\`markdown\n${file}\`\`\`\`\n\nPlease check the dates.`);
  await page.getByRole("button", { name: "Open pasted Markdown", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Text outside the code block was left out." })).toBeVisible();
  await expect(page.getByLabel("Sanitized Markdown preview")).toContainText("Teaches first aid.");

  const webPage = await savedText(page, "Download web page");
  expect(webPage.name).toBe("farah-iskandar.html");
  const json = await savedText(page, "Download JSON Resume");
  expect(json.name).toBe("farah-iskandar.resume.json");
  expect(JSON.parse(json.text)).toMatchObject({ basics: { name: "Farah Iskandar" }, work: [{ startDate: "2023" }, { endDate: "2023" }] });
  await expect(page.getByRole("status").filter({ hasText: "Volunteering" })).toBeVisible();
  expect(writes).toEqual([]);

  // The exported page renders on its own and asks the network for nothing.
  const requests: string[] = [];
  const reader = await page.context().newPage();
  reader.on("request", (request) => requests.push(request.url()));
  await reader.setContent(webPage.text);
  await expect(reader.getByRole("heading", { name: "Farah Iskandar", level: 1 })).toBeVisible();
  await expect(reader.getByRole("listitem").filter({ hasText: "Vendor management" })).toBeVisible();
  for (const width of [320, 1280]) {
    await reader.setViewportSize({ width, height: 800 });
    expect(await reader.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(requests).toEqual([]);
});

test("other formats stay blocked while the draft has errors", async ({ page }) => {
  await page.goto("/md");
  await page.getByRole("radio", { name: "Plain-text editor", exact: true }).check();
  await page.getByRole("textbox", { name: "Canonical Markdown source" }).fill(SAMPLE_PROFILE.replace("schema_version: 2", "schema_version: 9"));
  await expect(page.locator("#download-blocked")).toBeVisible();
  for (const name of ["Download web page", "Download JSON Resume"]) await expect(page.getByRole("button", { name, exact: true })).toBeDisabled();
});

test("the example asks before it replaces work and can be undone", async ({ page }) => {
  await page.goto("/human");
  await page.getByRole("button", { name: "Load example", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "The person is fictional." })).toBeVisible();
  await page.getByRole("button", { name: "Next: shape", exact: true }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Farah Iskandar");
  await page.getByLabel("Name", { exact: true }).fill("Mei Tan");
  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.getByRole("button", { name: "Load example", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "The current draft was kept." })).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Mei Tan");

  // Loading the example over an untouched starter keeps the earlier draft for undo.
  await page.goto("/md");
  await page.getByRole("radio", { name: "Plain-text editor", exact: true }).check();
  const source = page.getByRole("textbox", { name: "Canonical Markdown source" });
  await source.fill(SAMPLE_PROFILE.replaceAll("Farah Iskandar", "Mei Tan"));
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Reset starter", exact: true }).click();
  await expect(source).not.toHaveValue(/Mei Tan/u);
  await page.getByRole("button", { name: "Load example", exact: true }).click();
  await expect(source).toHaveValue(/Farah Iskandar/u);
  await page.getByText("Session recovery", { exact: true }).click();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Undo draft replacement", exact: true }).click();
  await expect(source).toHaveValue(/Mei Tan/u);
});

test("the Guided preview and the small-screen stage controls stay in view", async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto("/human");
  await page.getByRole("button", { name: "Load example", exact: true }).click();
  await page.getByRole("button", { name: "Next: shape", exact: true }).click();
  await page.getByRole("button", { name: "Add role", exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByRole("heading", { name: "Live preview", exact: true })).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Add role", exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByLabel("Compact stage controls").getByRole("button")).toBeInViewport();
});
