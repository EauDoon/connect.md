import { test, expect } from "@playwright/test";
test("role brief evidence stays local, points to original lines and invalidates after edits", async ({ page }) => {
  await page.goto("/md");
  await page.getByRole("radio", { name: "Plain-text editor", exact: true }).check();
  const source = page.getByRole("textbox", { name: "Canonical Markdown source" });
  await source.fill("---\nname: do_not_export\n---\n## Work\nUsed structured query language.\n## Teaching\nStudied SQL.");
  await page.getByText("Compare a role brief with this draft", { exact: true }).click();
  await page.getByLabel(/^Requirements, one per line/).fill("! SQL | structured query language\n? Figma");
  await page.getByRole("button", { name: "Review role evidence" }).click();
  await expect(page.getByText(/Required phrases mentioned: 1\/1/)).toBeVisible();
  await page.getByLabel("Section", { exact: true }).selectOption("Teaching");
  await page.getByText("Read evidence (1 shown)", { exact: true }).click();
  await page.getByRole("button", { name: "Line 7: Teaching" }).click();
  await expect.poll(() => source.evaluate((node: HTMLTextAreaElement) => node.value.slice(node.selectionStart,node.selectionEnd))).toBe("Studied SQL.");
  await page.getByLabel("Show", { exact: true }).selectOption("missing");
  await expect(page.getByText("No literal mention", { exact: false }).first()).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download evidence index" }).click();
  const stream = await (await download).createReadStream(), buffers: Buffer[] = [];
  for await(const chunk of stream!) buffers.push(Buffer.from(chunk));
  const text = Buffer.concat(buffers).toString("utf8");
  expect(text).not.toContain("do_not_export"); expect(text).not.toContain("Studied SQL.");
  expect(JSON.parse(text).requirements[0].citations).toEqual([7]);
  await source.fill("Updated source");
  await expect(page.getByText(/Inputs changed\. Run the review again/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Download evidence index" })).toHaveCount(0);
});

test("close, restore and revise a private role case in the editor", async ({ page }) => {
  await page.goto("/md");
  await page.getByRole("radio", { name: "Plain-text editor", exact: true }).check();
  const source = page.getByRole("textbox", { name: "Canonical Markdown source" });
  await source.fill("## Work\nBuilt five private reports.");
  await page.getByText("Compare a role brief with this draft", { exact: true }).click();
  await page.getByLabel(/^Requirements, one per line/).fill("business analysis\n? facilitation");
  await page.getByRole("button", {name: "Open role case workspace"}).click();
  await expect(page.getByLabel("Case name", {exact: true})).toBeVisible();
  await page.context().setOffline(true);
  await page.getByLabel("Case name", {exact: true}).fill("private role");
  await page.getByRole("button", {name: "Freeze draft and requirements"}).click();
  const close = page.getByRole("button", {name: "Close reviewed case"});
  await expect(close).toBeDisabled();
  await page.getByLabel("Body line to cite").fill("2");
  await page.getByRole("button", {name: "Attach citation"}).click();
  await page.getByRole("combobox", {name: "Assessment", exact: true}).selectOption("supported");
  await page.getByLabel("Assessment rationale").fill("private rationale");
  await page.getByRole("button", {name: "Save assessment"}).click();
  const requirement = page.getByRole("combobox", {name: "Case requirement"});
  await requirement.selectOption("1");
  await page.getByRole("combobox", {name: "Assessment", exact: true}).selectOption("gap");
  await page.getByLabel("Assessment rationale").fill("no example yet");
  await page.getByRole("button", {name: "Save assessment"}).click();
  await page.getByLabel("Follow-up action").fill("private action");
  await page.getByRole("button", {name: "Set follow-up"}).click();
  await expect(close).toBeDisabled();
  await page.getByRole("button", {name: "Complete follow-up"}).click();
  await page.getByLabel("Closeout reason").fill("private reason");
  await close.click();
  async function readDownload(label: string) {
    const download = page.waitForEvent("download");
    await page.getByRole("button", {name: label, exact: true}).click();
    const stream = await (await download).createReadStream();
    const chunks: Buffer[] = [];
    for await (const bytes of stream!) chunks.push(Buffer.from(bytes));
    return Buffer.concat(chunks);
  }
  const summary = await readDownload("Download decision summary");
  expect(summary.toString()).not.toMatch(/private|business analysis/);
  const backup = await readDownload("Download private case");
  expect(JSON.parse(backup.toString()).rows[0].citations[0].line).toBe(2);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", {name: "Discard case"}).click();
  const file = page.getByLabel("Preview private case backup");
  await file.setInputFiles({name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{}")});
  await expect(page.getByText("Select a private version 2 case backup.")).toBeVisible();
  await file.setInputFiles({name: "backup.json", mimeType: "application/json", buffer: backup});
  await page.getByRole("button", {name: "Restore reviewed case"}).click();
  await page.getByLabel("Reopening reason").fill("updated evidence");
  await page.getByRole("button", {name: "Reopen case", exact: true}).click();
  await source.fill("## Work\nNew line.\nBuilt five private reports.");
  await expect(page.getByText(/Citations preserved 0, moved 1, unresolved 0/)).toBeVisible();
  await expect(close).toBeDisabled();
  await page.getByRole("button", {name: "Compare source changes"}).click();
  await expect(page.getByRole("group", {name: "Role case source changes"})).toBeVisible();
  await page.getByRole("button", {name: "Adopt revised draft"}).click();
  await page.getByRole("button", {name: "View line 3"}).click();
  await expect.poll(() => source.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe("Built five private reports.");
  await expect(close).toBeDisabled();
});

test("resume a local role case across guest modes and recover it after leaving the editors", async ({ page }) => {
  await page.goto("/md");
  const warning = () => page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", {cancelable: true})));
  const button = (name: string) => page.getByRole("button", {name, exact: true});
  const caseHeading = page.getByRole("heading", {name: "Review continuity · revision 1 · Open"});
  async function openWorkspace() {
    await page.getByText("Compare a role brief with this draft", {exact: true}).click();
    await button("Open role case workspace").click();
  }
  await openWorkspace();
  await page.getByLabel(/^Requirements, one per line/).fill("Analysis\n? Teaching");
  await page.getByLabel("Case name", {exact: true}).fill("Review continuity");
  await button("Freeze draft and requirements").click();
  await expect(caseHeading).toBeVisible();
  await expect.poll(warning).toBe(true);
  const req = page.getByRole("combobox", {name: "Case requirement"});
  await req.selectOption("1");
  const assessment = page.getByRole("combobox", {name: "Assessment", exact: true});
  await assessment.selectOption("waived");
  await page.getByLabel("Assessment rationale").fill("Optional evidence on this review");
  await page.getByRole("link", {name: "Continue in Guided"}).click();
  await expect(page.getByText(/Role case · Review continuity · Open/)).toBeVisible();
  await page.getByRole("link", {name: "Resume role case"}).click();
  await expect(caseHeading).toBeVisible();
  await expect(req).toHaveValue("1");
  await expect(assessment).toHaveValue("waived");
  await expect(page.getByLabel("Assessment rationale")).toHaveValue("Optional evidence on this review");
  await button("Save assessment").click();
  await req.selectOption("0");
  await assessment.selectOption("waived");
  await page.getByLabel("Assessment rationale").fill("Recorded after return");
  await button("Save assessment").click();
  await page.getByLabel("Closeout reason").fill("Reviewed both requirements");
  await button("Close reviewed case").click();
  const closed = page.getByRole("heading", {name: "Review continuity · revision 1 · Closed"});
  await expect(closed).toBeVisible();
  const requested = page.waitForEvent("download");
  await button("Download private case").click();
  const stream = await (await requested).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const file = {name: "closed.json", mimeType: "application/json", buffer: Buffer.concat(chunks)};
  await expect.poll(warning).toBe(false);
  await page.getByRole("link", {name: "Continue in Guided"}).click();
  await expect(page.getByRole("link", {name: "Resume role case"})).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/md(?:#.*)?$/);
  await expect(closed).toBeVisible();
  await page.getByLabel("Reopening reason").fill("New rationale");
  await button("Reopen case").click();
  await page.getByLabel("Assessment rationale").fill("New rationale for the same decision");
  await button("Save assessment").click();
  await expect.poll(warning).toBe(true);
  await page.getByText("Compare a prior closeout", {exact: true}).click();
  await page.getByLabel("Closed case backup to compare").setInputFiles(file);
  await expect(page.getByText("1 of 2 requirements changed. Frozen source matches exactly.")).toBeVisible();
  await expect(page.getByText("Assessment rationale changed.", {exact: true})).toBeVisible();
  await button("Clear closeout comparison").click();
  // Client navigation ends the guest editing session.
  await page.locator('a[href="/"]').first().click();
  await page.waitForURL(url => url.pathname === "/");
  await page.goBack();
  await openWorkspace();
  await expect(page.getByLabel("Case name", {exact: true})).toHaveValue("");
  await expect(caseHeading).toHaveCount(0);
  await page.getByLabel("Preview private case backup").setInputFiles(file);
  await button("Restore reviewed case").click();
  await expect(closed).toBeVisible();
  await page.reload();
  await openWorkspace();
  await expect(closed).toHaveCount(0);
  await expect(page.getByLabel("Case name", {exact: true})).toHaveValue("");
});

test("review a legacy backup, invalidate stale restores and recover its source with undo", async ({page}) => {
  await page.goto("/md");
  await page.getByRole("radio", {name:"Plain-text editor",exact:true}).check();
  const source = page.getByRole("textbox", {name:"Canonical Markdown source"});
  await source.fill("## Draft\nKeep this private text.");
  await page.getByText("Compare a role brief with this draft", {exact:true}).click();
  await page.getByLabel(/^Requirements, one per line/).fill("Analysis");
  await page.getByRole("button",{name:"Open role case workspace"}).click();
  await page.getByLabel("Case name",{exact:true}).fill("Current review");
  await page.getByRole("button",{name:"Freeze draft and requirements"}).click();
  const file = page.getByLabel("Preview private case backup");
  await file.setInputFiles("tests/fixtures/role-case-v2-legacy.json");
  await expect(page.getByText(/Legacy backup without a checksum/)).toBeVisible();
  const restore = page.getByRole("button",{name:"Restore reviewed case"});
  const acknowledge = page.getByLabel("Replace my current case and its pending fields");
  await expect(restore).toBeDisabled();
  await acknowledge.check();
  await page.getByLabel("Assessment rationale").fill("Pending work after preview");
  await expect(restore).toBeDisabled();
  await page.getByRole("button",{name:"Review backup again"}).click();
  await expect(acknowledge).not.toBeChecked();
  await acknowledge.check();
  await source.fill("## Newer draft\nPreserve this on undo.");
  await expect(restore).toBeDisabled();
  await page.getByRole("button",{name:"Review backup again"}).click();
  await page.getByRole("button",{name:"Compare backup source"}).click();
  await expect(page.getByRole("group",{name:"Backup source comparison"})).toBeVisible();
  await page.getByLabel("Also restore the frozen source to the editor").check();
  await acknowledge.check();
  await restore.click();
  await expect(source).toHaveValue("## Work\nReviewed four proposals.");
  await expect(page.getByRole("heading",{name:"Legacy review · revision 1 · Closed"})).toBeVisible();
  await page.getByText("Requirement history",{exact:true}).click();
  await expect(page.getByText(/This case predates requirement history/)).toBeVisible();
  await page.getByLabel("Reopening reason").fill("Track another decision");
  await page.getByRole("button",{name:"Reopen case",exact:true}).click();
  await page.getByLabel("Assessment rationale").fill("Confirmed during re-review");
  await page.getByRole("button",{name:"Save assessment"}).click();
  const history = page.getByText("Requirement history",{exact:true});
  if (!await history.evaluate(el => (el.parentElement as HTMLDetailsElement).open)) await history.click();
  await expect(page.getByText(/assessment saved · supported · Confirmed during re-review/)).toBeVisible();
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:"Download private case"}).click();
  const bytes:Buffer[]=[];
  for await(const chunk of (await (await download).createReadStream())!) bytes.push(Buffer.from(chunk));
  const backup=Buffer.concat(bytes);
  await file.setInputFiles({name:"verified.json",mimeType:"application/json",buffer:backup});
  await expect(page.getByText(/Backup checksum matches/)).toBeVisible();
  await page.getByRole("button",{name:"Cancel restore"}).click();
  const damaged=JSON.parse(backup.toString("utf8")); damaged.name="Changed outside application";
  await file.setInputFiles({name:"damaged.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(damaged))});
  await expect(page.getByRole("alert").filter({hasText:"checksum mismatch"})).toBeVisible();
  await expect(restore).toHaveCount(0);
  await expect(source).toHaveValue("## Work\nReviewed four proposals.");
  await page.getByText("Session recovery",{exact:true}).click();
  page.once("dialog", dialog=>dialog.accept());
  await page.getByRole("button",{name:"Undo draft replacement"}).click();
  await expect(source).toHaveValue("## Newer draft\nPreserve this on undo.");
});

test("revised headings require an explicit private citation decision before closeout", async ({ page }) => {
  const { readFile } = await import("node:fs/promises");
  const { createHash } = await import("node:crypto");
  const original = await readFile("tests/fixtures/role-case-v2-before-attribution.json");
  const file = (buffer: Buffer) => ({name:"review.json", mimeType:"application/json", buffer});
  const baseline = JSON.parse(original.toString("utf8"));
  const revised = baseline.markdown.replace("Delivered at Harbor", "Sample interview prompt");
  const button = (name: string) => page.getByRole("button", {name, exact:true});
  const input = (name: string) => page.getByLabel(name, {exact:true});
  async function download(name: string) {
    const pending = page.waitForEvent("download");
    await button(name).click();
    const chunks: Buffer[] = [];
    for await (const chunk of (await (await pending).createReadStream())!) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
  }
  await page.goto("/md");
  await page.getByRole("radio",{name:"Plain-text editor",exact:true}).check();
  const source = input("Canonical Markdown source");
  await page.getByText("Compare a role brief with this draft",{exact:true}).click();
  await button("Open role case workspace").click();
  const upload = input("Preview private case backup");
  const restore = button("Restore reviewed case");
  await expect(upload).toBeVisible();
  await page.context().setOffline(true);
  await upload.setInputFiles(file(original));
  await expect(page.getByText(/Backup checksum matches/)).toBeVisible();
  await input("Also restore the frozen source to the editor").check();
  await restore.click();
  await input("Reopening reason").fill("Review the changed context");
  await button("Reopen case").click();
  await source.fill(revised);
  await expect(page.getByText(/Citations preserved 0, moved 0, unresolved 1/)).toBeVisible();
  await page.getByText("Review affected citations (1)",{exact:true}).click();
  await expect(page.getByText("Earlier line 3 · Delivered at Harbor › Notes")).toBeVisible();
  await expect(page.getByText("Revised line 3 · Sample interview prompt › Notes")).toBeVisible();
  await button("Adopt revised draft").click();
  await expect(button("Close reviewed case")).toBeDisabled();

  const pending = await download("Download private case");
  await upload.setInputFiles(file(pending));
  await input("Replace my current case and its pending fields").check();
  await restore.click();
  await button("Review unresolved citation 1").click();
  await expect(page.getByText(/Last attached in revision 1, line 3 · Delivered at Harbor/)).toBeVisible();
  await button("Select line 3 · Sample interview prompt › Notes").click();
  await expect(button("Reattach selected line")).toBeDisabled();
  await input("Citation decision reason").fill("Personally verified this change of context");
  await button("Reattach selected line").click();
  await expect(button("Close reviewed case")).toBeDisabled();
  await page.getByRole("combobox",{name:"Assessment",exact:true}).selectOption("supported");
  await input("Assessment rationale").fill(baseline.rows[0].rationale);
  await button("Save assessment").click();
  await input("Closeout reason").fill("Ready");
  await button("Close reviewed case").click();
  const exported = await download("Download decision summary");
  const result = JSON.parse(exported.toString("utf8"));
  expect(result.sourceSha256).toBe(createHash("sha256").update(revised,"utf8").digest("hex"));
  expect(result.requirements[0].lines).toEqual([3]);
  expect(exported.toString("utf8")).not.toMatch(/interview prompt|Delivered at Harbor|Personally verified/i);
  await page.getByText("Compare a prior closeout",{exact:true}).click();
  await input("Closed case backup to compare").setInputFiles(file(original));
  await expect(page.getByText("1 of 1 requirements changed. Frozen source differs.")).toBeVisible();
  await expect(page.getByText(/Cited evidence changed. Reference lines 3. Current lines 3/)).toBeVisible();

  await input("Reopening reason").fill("A duplicate role path arrived");
  await button("Reopen case").click();
  await source.fill(revised + "\n## Sample interview prompt\n### Notes\nOther text.");
  await expect(page.getByText(/Citations preserved 0, moved 0, unresolved 1/)).toBeVisible();
  await button("Adopt revised draft").click();
  await button("Review unresolved citation 1").click();
  await input("Citation decision reason").fill("The role cannot be distinguished");
  await button("Dismiss unresolved citation").click();
  await expect(button("Close reviewed case")).toBeDisabled();
  await page.getByText("Requirement history",{exact:true}).click();
  await expect(page.getByText(/Dismissed r2 line 3.*The role cannot be distinguished/)).toBeVisible();
});

test("verify a downloaded role decision against explicitly selected sources or a closed backup offline", async ({ page, context }) => {
  const { readFile } = await import("node:fs/promises");
  const { createHash } = await import("node:crypto");
  const legacy = await readFile("tests/fixtures/role-case-v2-legacy.json");
  const original = JSON.parse(legacy.toString("utf8"));
  const file = (name: string, buffer: Buffer) => ({ name, buffer, mimeType: name.endsWith(".json") ? "application/json" : "text/plain" });

  await page.goto("/md");
  await page.getByText("Compare a role brief with this draft", {exact: true}).click();
  await page.getByRole("button", {name: "Open role case workspace"}).click();
  await page.getByLabel("Preview private case backup").setInputFiles(file("legacy.json", legacy));
  await expect(page.getByText(/Legacy backup without a checksum/)).toBeVisible();
  await page.getByRole("button", {name: "Restore reviewed case"}).click();

  async function download(name: string) {
    const pending = page.waitForEvent("download");
    await page.getByRole("button", {name, exact: true}).click();
    const chunks: Buffer[] = [];
    for await (const chunk of (await (await pending).createReadStream())!) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
  }
  const decision = await download("Download decision summary");
  const closed = await download("Download private case");
  const brief = await download("Download frozen requirements");
  const source = await download("Download frozen source");
  const parsed = JSON.parse(decision.toString("utf8"));
  expect(brief.toString("utf8")).toBe(original.brief);
  expect(source.toString("utf8")).toBe(original.markdown);
  expect(parsed.briefSha256).toBe(createHash("sha256").update(brief).digest("hex"));
  expect(parsed.sourceSha256).toBe(createHash("sha256").update(source).digest("hex"));
  expect(parsed.requirements[0].assessment).toBe("supported");
  parsed.requirements[0].assessment = "waived";
  const altered = Buffer.from(JSON.stringify(parsed));
  await page.getByLabel("Reopening reason").fill("Review a synthetic change");
  await page.getByRole("button", {name: "Reopen case"}).click();
  const open = await download("Download private case");

  const recipient = await context.newPage();
  await recipient.goto("/md");
  await recipient.getByText("Compare a role brief with this draft", {exact: true}).click();
  await recipient.getByRole("button", {name: "Open role case workspace"}).click();
  const caseName = recipient.getByLabel("Case name", {exact: true});
  await expect(caseName).toHaveValue("");
  const title = recipient.getByText("Verify a decision summary", {exact: true});
  await title.click();
  const verifier = recipient.locator("details").filter({has: title}).last();
  const input = (name: string) => verifier.getByLabel(name, {exact: true});
  const heading = (name: string) => verifier.getByRole("heading", {name, exact: true});
  const check = verifier.getByRole("button", {name: "Check selected files", exact: true});
  const summary = input("Decision summary file");
  const requirements = input("Frozen requirements file");
  const markdown = input("Frozen Markdown file");
  const mode = input("Check against");
  const writes: string[] = [];
  recipient.on("request", request => {
    if (request.method() !== "GET" && request.method() !== "HEAD") writes.push(request.method());
  });
  await context.setOffline(true);
  await summary.setInputFiles(file("decision.json", decision));
  await requirements.setInputFiles(file("brief.txt", brief));
  await markdown.setInputFiles(file("source.md", source));
  await check.click();
  await expect(heading("Source references match")).toBeVisible();

  await markdown.setInputFiles(file("source.md", Buffer.concat([source, Buffer.from("\n")])));
  await expect(heading("Source references match")).toHaveCount(0);
  await check.click();
  await expect(heading("Selected sources differ")).toBeVisible();
  await markdown.setInputFiles(file("source.md", source));
  await summary.setInputFiles(file("decision.json", altered));
  await check.click();
  await expect(heading("Source references match")).toBeVisible();

  await mode.selectOption("backup");
  const backup = input("Closed private case file");
  await summary.setInputFiles(file("decision.json", altered));
  await backup.setInputFiles(file("private.json", closed));
  await check.click();
  await expect(heading("Decision differs from the closed case")).toBeVisible();
  await summary.setInputFiles(file("decision.json", decision));
  await check.click();
  await expect(heading("Decision matches the closed case")).toBeVisible();
  for (const privateText of [original.name, original.rows[0].rationale, original.markdown]) {
    await expect(verifier).not.toContainText(privateText);
  }

  await backup.setInputFiles(file("private.json", open));
  await check.click();
  await expect(verifier.getByRole("alert")).toBeVisible();
  await expect(heading("Decision matches the closed case")).toHaveCount(0);
  await backup.setInputFiles(file("legacy.json", legacy));
  await check.click();
  await expect(heading("Decision matches the closed case")).toBeVisible();
  await summary.setInputFiles(file("decision.json", Buffer.from("{")));
  await check.click();
  await expect(verifier.getByRole("alert")).toBeVisible();
  await expect(heading("Decision matches the closed case")).toHaveCount(0);

  await verifier.getByRole("button", {name: "Clear selected files"}).click();
  await expect(summary).toHaveValue("");
  await expect(verifier.getByRole("alert")).toHaveCount(0);
  await mode.selectOption("backup");
  await summary.setInputFiles(file("decision.json", decision));
  await backup.setInputFiles(file("private.json", closed));
  await check.click();
  await expect(heading("Decision matches the closed case")).toBeVisible();
  await expect(caseName).toHaveValue("");
  expect(writes).toEqual([]);
});

test("abandon or accept a proposed amendment and recover both cases offline", async ({ page: owner, context }) => {
  const { readFile } = await import("node:fs/promises");
  const legacy = await readFile("tests/fixtures/role-case-v2-legacy.json");
  const fixture = JSON.parse(legacy.toString("utf8"));
  const file = (buffer: Buffer) => ({ name: "case.json", mimeType: "application/json", buffer });
  async function workspace(page: typeof owner) {
    await page.goto("/md");
    await page.getByRole("radio", { name: "Plain-text editor", exact: true }).check();
    await page.getByText("Compare a role brief with this draft", { exact: true }).click();
    await page.getByRole("button", { name: "Open role case workspace", exact: true }).click();
    await expect(page.getByLabel("Preview private case backup")).toBeVisible();
  }
  async function download(page: typeof owner, name: string) {
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name, exact: true }).click();
    const chunks: Buffer[] = [];
    for await (const chunk of (await (await pending).createReadStream())!) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
  }

  const recipient = await context.newPage();
  await workspace(owner);
  await workspace(recipient);
  const writes: string[] = [];
  context.on("request", request => {
    if (!["GET", "HEAD"].includes(request.method())) writes.push(request.method());
  });
  await context.setOffline(true);

  await owner.getByLabel("Preview private case backup").setInputFiles(file(legacy));
  await owner.getByLabel("Also restore the frozen source to the editor").check();
  await owner.getByRole("button", { name: "Restore reviewed case" }).click();
  const originalCase = await download(owner, "Download private case");
  const originalDecision = await download(owner, "Download decision summary");
  await owner.getByLabel("Reopening reason").fill("Revisit this synthetic judgement");
  await owner.getByRole("button", { name: "Reopen case" }).click();
  await expect(owner.getByRole("heading", { name: "Proposed amendment" })).toBeVisible();
  await owner.getByLabel("Assessment rationale").fill("Synthetic private-only change");
  await owner.getByRole("button", { name: "Save assessment" }).click();
  await expect(owner.getByText("Recorded fields match the previous decision summary.", { exact: true })).toBeVisible();
  const rationale = "Synthetic amendment rationale";
  await owner.getByRole("combobox", { name: "Assessment", exact: true }).selectOption("waived");
  await owner.getByLabel("Assessment rationale").fill(rationale);
  await owner.getByRole("button", { name: "Save assessment" }).click();
  await expect(owner.getByText(/Recorded fields differ from the previous decision summary. Changed requirement positions: 1/)).toBeVisible();
  await owner.getByText("Review amendment changes", { exact: true }).click();
  await expect(owner.getByText(/Assessment changed from supported to waived/)).toBeVisible();
  expect(await download(owner, "Download previous closeout")).toEqual(originalCase);
  const recovery = await download(owner, "Download amendment recovery");

  const editor = recipient.getByLabel("Canonical Markdown source", { exact: true });
  const divergent = "## Unrelated guest draft\nKeep this exact text.";
  await editor.fill(divergent);
  const preview = recipient.getByLabel("Preview private case backup");
  const recoveryLabel = recipient.getByText("Amendment recovery includes the working case and its previous closeout.", { exact: true });
  const restore = recipient.getByRole("button", { name: "Restore reviewed case" });
  const raw = recovery.toString("utf8");
  expect(raw).toContain(rationale);
  await preview.setInputFiles(file(Buffer.from(raw.replace(rationale, "Altered saved assessment"))));
  await expect(recipient.getByText("Amendment recovery checksum mismatch.", { exact: true })).toBeVisible();
  await expect(restore).toHaveCount(0);
  await expect(recipient.getByLabel("Case name", { exact: true })).toHaveValue("");
  await expect(editor).toHaveValue(divergent);
  await preview.setInputFiles(file(recovery));
  await expect(recoveryLabel).toBeVisible();
  await restore.click();
  await expect(editor).toHaveValue(divergent);
  await expect(recipient.getByRole("heading", { name: "Proposed amendment" })).toBeVisible();
  const pendingReason = recipient.getByLabel("Closeout reason", { exact: true });
  await pendingReason.fill("Unsaved rationale to preserve on cancel");
  const revert = recipient.getByRole("button", { name: "Return to previous closeout", exact: true });
  recipient.once("dialog", dialog => dialog.dismiss());
  await revert.click();
  await expect(pendingReason).toHaveValue("Unsaved rationale to preserve on cancel");
  await expect(recipient.getByRole("heading", { name: "Analysis · Required · waived" })).toBeVisible();
  recipient.once("dialog", dialog => dialog.accept());
  await revert.click();
  await expect(recipient.getByRole("heading", { name: "Analysis · Required · supported" })).toBeVisible();
  await expect(recipient.getByRole("heading", { name: "Proposed amendment" })).toHaveCount(0);
  expect(await download(recipient, "Download private case")).toEqual(originalCase);
  expect(await download(recipient, "Download decision summary")).toEqual(originalDecision);
  await expect(editor).toHaveValue(divergent);

  await owner.getByLabel("Closeout reason", { exact: true }).fill("Accept the revised judgement");
  await owner.getByRole("button", { name: "Close reviewed case" }).click();
  await expect(owner.getByRole("heading", { name: "Proposed amendment" })).toHaveCount(0);
  const accepted = await download(owner, "Download decision summary");
  const before = JSON.parse(originalDecision.toString("utf8"));
  const after = JSON.parse(accepted.toString("utf8"));
  expect(after.requirements[0].assessment).toBe("waived");
  expect(after.sourceSha256).toBe(before.sourceSha256);
  expect(after.briefSha256).toBe(before.briefSha256);
  expect(after.revision).toBe(before.revision);
  for (const privateText of [fixture.name, fixture.markdown, fixture.rows[0].rationale, rationale]) {
    expect(accepted.toString("utf8")).not.toContain(privateText);
  }
  expect(writes).toEqual([]);
});

test("reconcile diverging local amendments and recover the common closeout", async ({ page, context }) => {
  const { createCase, cite, assess, closeCase, reopenCase, planAction, finishAction } = await import("../lib/role-case");
  const { writeAmendmentRecovery } = await import("../lib/role-amendment");
  const file = (text: string) => ({ name: "amendment.json", mimeType: "application/json", buffer: Buffer.from(text) });
  const brief = "Analysis\nTables\nSchedule";
  const markdown = "## Work\nReviewed four proposals.\nPrepared tables.\nReviewed schedule.";
  let base = createCase("Synthetic collaborative review", brief, markdown);
  for (let row = 0; row < base.rows.length; row++) {
    base = assess(cite(base, row, row + 2), row, "supported", "Original " + base.rows[row].term);
  }
  const previous = closeCase(base, "Initial review complete");
  const currentFirst = assess(reopenCase(previous, "Local assessment"), 0, "waived", "Local waiver rationale");
  const current = assess(currentFirst, 1, "waived", "Local tables waiver");
  const incomingFirst = assess(reopenCase(previous, "Second assessment"), 0, "supported", "Rechecked the synthetic evidence");
  const incoming = finishAction(planAction(incomingFirst, 2, "Complete synthetic schedule review"), 2, true);
  const unrelated = { ...previous, name: "Different case, same canonical sources" };
  const a = await writeAmendmentRecovery(previous, current);
  const b = await writeAmendmentRecovery(previous, incoming);
  const other = await writeAmendmentRecovery(unrelated, reopenCase(unrelated, "Another case review"));

  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const input = (name: string) => page.getByLabel(name, { exact: true });
  async function download(name: string) {
    const pending = page.waitForEvent("download");
    await button(name).click();
    const chunks: Buffer[] = [];
    for await (const chunk of (await (await pending).createReadStream())!) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString("utf8");
  }
  await page.goto("/md");
  await page.getByRole("radio", { name: "Plain-text editor", exact: true }).check();
  await page.getByText("Compare a role brief with this draft", { exact: true }).click();
  await button("Open role case workspace").click();
  await expect(input("Preview private case backup")).toBeVisible();
  await expect(input("Case name")).toHaveValue("");
  const writes: string[] = [];
  context.on("request", request => {
    if (!["GET", "HEAD"].includes(request.method())) writes.push(request.method());
  });
  await context.setOffline(true);
  const preview = input("Preview private case backup");
  await preview.setInputFiles(file(a));
  await input("Also restore the frozen source to the editor").check();
  await button("Restore reviewed case").click();
  const original = await download("Download previous closeout");
  const before = await download("Download private case");
  const title = page.getByText("Reconcile another amendment", { exact: true });
  await title.click();
  const panel = page.locator("details").filter({ has: title }).last();
  const upload = input("Incoming amendment recovery file");
  const apply = button("Apply reconciliation");
  await upload.setInputFiles(file(other));
  await expect(panel.getByText("The previous private closeouts differ.", { exact: true })).toBeVisible();
  expect(await download("Download private case")).toBe(before);
  await upload.setInputFiles(file(b));
  await expect(panel.getByText("Current-only rows 1. Incoming-only rows 1. Shared changes 0. Conflicts 1. Unchanged rows 0.", { exact: true })).toBeVisible();
  await panel.getByText("Compare private details for requirement 1", { exact: true }).click();
  for (const row of [previous.rows[0], current.rows[0], incoming.rows[0]]) {
    await expect(panel.getByText("Rationale · " + row.rationale, { exact: true })).toBeVisible();
  }
  await button("Cancel reconciliation").click();
  expect(await download("Download private case")).toBe(before);
  await upload.setInputFiles(file(b));
  const choice = input("Decision for requirement 1");
  const reason = input("Reason for requirement 1");
  await expect(choice).toHaveValue("");
  await expect(apply).toBeDisabled();
  await choice.selectOption("incoming");
  await expect(apply).toBeDisabled();
  await reason.fill("Prefer the rechecked evidence");
  await expect(apply).toBeEnabled();
  const pendingReason = input("Closeout reason");
  await pendingReason.fill("Unsaved closeout proposal");
  await expect(panel.getByText("Save or discard pending case fields before applying a reconciliation.", { exact: true })).toBeVisible();
  await expect(panel.getByText("The current case or editor changed after comparison. Review the comparison again.", { exact: true })).toBeVisible();
  await expect(button("Review comparison again")).toBeVisible();
  await pendingReason.fill("");
  await button("Review comparison again").click();
  await expect(choice).toHaveValue("");
  await choice.selectOption("incoming");
  await reason.fill("Prefer the rechecked evidence");
  await apply.click();
  await expect(page.getByText("Reconciliation applied. The working case is still open.", { exact: true })).toBeVisible();

  const combined = await download("Download private case");
  const saved = JSON.parse(combined);
  expect(saved.closed).toBe(false);
  expect(saved.rows.map((row: { status: string }) => row.status)).toEqual(["supported", "waived", "supported"]);
  expect(saved.rows[0].rationale).toBe(incoming.rows[0].rationale);
  expect(saved.rows[1].rationale).toBe(current.rows[1].rationale);
  expect(saved.rows[2].action).toEqual(incoming.rows[2].action);
  expect(saved.reconciliation.selections).toContainEqual({ number: 1, choice: "incoming", conflict: true, reason: "Prefer the rechecked evidence" });
  const recovered = await download("Download amendment recovery");

  // Reselecting the same file cannot append a second decision or journal entry.
  if (!await upload.isVisible()) await title.click();
  await upload.setInputFiles(file(b));
  await expect(page.getByText("This incoming amendment was already reconciled with the current rows.", { exact: true })).toBeVisible();
  expect(await download("Download private case")).toBe(combined);
  await pendingReason.fill("Owner accepts the reconciled review");
  await button("Close reviewed case").click();
  const decision = await download("Download decision summary");
  expect(JSON.parse(decision).requirements.map((row: { assessment: string; followUpCompleted: boolean | null }) =>
    [row.assessment, row.followUpCompleted])).toEqual([["supported", null], ["waived", null], ["supported", true]]);
  for (const text of [previous.name, brief, markdown, current.rows[1].rationale,
    incoming.rows[0].rationale, incoming.rows[2].action!.text, "Prefer the rechecked evidence", "reconciliation"]) {
    expect(decision).not.toContain(text);
  }
  await preview.setInputFiles(file(recovered));
  await input("Replace my current case and its pending fields").check();
  await button("Restore reviewed case").click();
  expect(await download("Download private case")).toBe(combined);
  expect(await download("Download amendment recovery")).toBe(recovered);
  page.once("dialog", dialog => dialog.accept());
  await button("Return to previous closeout").click();
  expect(await download("Download private case")).toBe(original);
  expect(writes).toEqual([]);
});

test("audit original private amendment decisions and find later private edits without restoring files", async ({page, context}) => {
  const { assess, cite, closeCase, createCase, reopenCase } = await import("../lib/role-case");
  const { readCaseRecovery, writeAmendmentRecovery } = await import("../lib/role-amendment");
  const { writePrivateBackup } = await import("../lib/role-case-backup");
  const { applyReconciliation, compareAmendments } = await import("../lib/role-reconciliation");
  const source = "## Work\nReviewed the proposal.";
  let draft = createCase("Private owner review", "Analysis\nReview", source);
  for (let i = 0; i < 2; i++) draft = assess(cite(draft, i, 2), i, "supported", "Baseline.");
  const base = closeCase(draft, "Closed.");
  const current = assess(reopenCase(base, "Local."), 0, "waived", "First judgment.");
  const incoming = assess(reopenCase(base, "Other."), 0, "supported", "Private evidence.");
  const a = await writeAmendmentRecovery(base, current), b = await writeAmendmentRecovery(base, incoming);
  const plan = await compareAmendments(base, current, await readCaseRecovery(b));
  const result = applyReconciliation(plan, {1:{choice:"incoming", reason:"Original private reason."}});
  const closed = await writePrivateBackup(closeCase(result, "Complete."));
  const edited = await writeAmendmentRecovery(base, assess(result, 1, "supported", "Another private rationale."));
  const receipt = result.reconciliation!;
  const forged = await writePrivateBackup({...result, reconciliation:{...receipt,
    selections:receipt.selections.map(s => ({...s, choice:"current"}))}});

  const writes: string[] = [];
  context.on("request", request => { if (request.method() !== "GET") writes.push(request.method()); });
  await page.goto("/md");
  await page.getByRole("radio", {name:"Plain-text editor", exact:true}).check();
  await page.getByText("Compare a role brief with this draft", {exact:true}).click();
  const button = (name: string) => page.getByRole("button", {name, exact:true});
  const field = (name: string) => page.getByLabel(name, {exact:true});
  const text = (value: string) => page.getByText(value, {exact:true});
  const file = (value: string) => ({name:"private.json", mimeType:"application/json", buffer:Buffer.from(value)});
  await button("Open role case workspace").click();
  await expect(field("Case name")).toBeVisible();
  await context.setOffline(true);
  const title = text("Audit a private reconciliation receipt");
  const resultFile = field("Reconciled result file");
  const currentFile = field("Original current amendment file");
  const incomingFile = field("Original incoming amendment file");
  const audit = button("Audit selected files");
  const success = text("Original files support the recorded row choices.");
  await title.click();
  await resultFile.setInputFiles(file(closed));
  await currentFile.setInputFiles(file(a));
  await expect(audit).toBeDisabled();
  await incomingFile.setInputFiles(file(b));
  await audit.click();
  await expect(success).toBeVisible();
  await expect(text("All selected result rows match the recorded choices.")).toBeVisible();
  await expect(field("Case name")).toHaveValue("");

  await resultFile.setInputFiles(file(forged));
  await expect(success).toHaveCount(0);
  await audit.click();
  await expect(text("The receipt’s selected row fingerprints disagree with the original branches.")).toBeVisible();
  await resultFile.setInputFiles(file(edited));
  await currentFile.setInputFiles(file(b)); await incomingFile.setInputFiles(file(a));
  await audit.click();
  await expect(text("The two original amendment files are reversed. Swap them and check again.")).toBeVisible();
  await title.click(); await title.click();
  await expect(audit).toBeDisabled();

  // Open an unrelated case and keep an unsubmitted edit. Auditing a recovery
  // must not replace the owner's case, pending assessment, or Markdown.
  await field("Preview private case backup").setInputFiles(file(a));
  await button("Restore reviewed case").click();
  await field("Canonical Markdown source").fill(source);
  await field("Closeout reason").fill("Unsubmitted owner decision");
  if (!await resultFile.isVisible()) await title.click();
  await resultFile.setInputFiles(file(edited));
  await currentFile.setInputFiles(file(a)); await incomingFile.setInputFiles(file(b));
  await audit.click();
  await expect(success).toBeVisible();
  await expect(text("Selected result differs at requirements 2.")).toBeVisible();
  await expect(text("Requirement 2 · unchanged · current row · differs")).toBeVisible();
  await expect(field("Closeout reason")).toHaveValue("Unsubmitted owner decision");
  await expect(field("Canonical Markdown source")).toHaveValue(source);
  const download = page.waitForEvent("download");
  await button("Download amendment recovery").click();
  const chunks: Buffer[] = [];
  for await (const part of (await (await download).createReadStream())!) chunks.push(Buffer.from(part));
  expect(Buffer.concat(chunks).toString("utf8")).toBe(a);
  const visibleReport = await success.locator("..").innerText();
  for (const note of [current.name, source, incoming.rows[0].rationale, receipt.selections[0].reason])
    expect(visibleReport).not.toContain(note);
  await button("Clear audit files").click();
  await expect(success).toHaveCount(0);
  await expect(audit).toBeDisabled();
  expect(writes).toEqual([]);
});
