import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { assess, cite, closeCase, createCase, finishAction, handoff, planAction } from "../lib/role-case";
import { readPrivateBackup, writePrivateBackup } from "../lib/role-case-backup";
import { parseSummary, readVerificationFile, verifyClosedBackup, verifySources } from "../lib/role-decision-verification";

const brief = "! Analysis\r\n? Teaching";
const markdown = "\uFEFF---\r\ntitle: private metadata\r\n---\r\n## Private title\r\nCompleted the pilot.\r\nFollowed up.\r\n";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

async function sample() {
  let c = createCase("Private case name", brief, markdown);
  c = cite(cite(c, 0, 5), 0, 6);
  c = assess(c, 0, "supported", "Private assessment");
  c = finishAction(planAction(assess(c, 1, "gap", "Private gap"), 1, "Private follow-up"), 1, true);
  c = closeCase(c, "Private closeout");
  const payload = await handoff(c);
  const backup = await readPrivateBackup(await writePrivateBackup(c));
  return {payload, backup};
}

it("verifies exact exported source bytes including BOM/CRLF and eligible locations", async () => {
  const {payload} = await sample();
  const s = parseSummary(JSON.stringify(payload));
  const file = new File([markdown], "source.md");
  const read = await readVerificationFile(file, file.size);
  expect(s.briefSha256).toBe(hash(brief));
  expect(s.sourceSha256).toBe(hash(markdown));
  expect(read).toBe(markdown);
  expect((await verifySources(s, brief, read)).differences).toEqual([]);
  const changed = await verifySources(s, brief + " ", markdown.slice(1).replaceAll("\r\n", "\n"));
  expect(changed.differences).toEqual(["Frozen requirements fingerprint differs.", "Frozen Markdown fingerprint differs."]);
  for (const line of [2, 4, 7]) {
    payload.requirements[0].lines = [line];
    expect((await verifySources(parseSummary(JSON.stringify(payload)), brief, markdown)).differences).toEqual(["Requirement 1 cites an ineligible body line."]);
  }
  payload.requirements[0].required = false;
  expect((await verifySources(parseSummary(JSON.stringify(payload)), brief, markdown)).differences).toContain("Requirement 1 has a different priority.");
});

it("distinguishes reference agreement from every recorded closeout field and reveals only positions", async () => {
  const {payload, backup} = await sample();
  const original = await verifyClosedBackup(parseSummary(JSON.stringify(payload)), backup);
  expect(original.heading).toBe("Decision matches the closed case");
  payload.revision++;
  payload.requirements[0].assessment = "waived";
  payload.requirements[0].lines.reverse();
  payload.requirements[0].followUpCompleted = true;
  const s = parseSummary(JSON.stringify(payload));
  expect((await verifySources(s, brief, markdown)).heading).toBe("Source references match");
  const comparison = await verifyClosedBackup(s, backup);
  expect(comparison.differences).toEqual(["Source revision differs.", "Requirement 1 differs in assessment, citation lines, follow-up completion."]);
  expect(JSON.stringify(comparison)).not.toMatch(/Private case name|Private assessment|Teaching|Completed the pilot/);
});

it("accepts a genuine older closed backup and rejects open or modified archives", async () => {
  const raw = readFileSync(new URL("./fixtures/role-case-v2-legacy.json", import.meta.url), "utf8");
  const archive = await readPrivateBackup(raw);
  const decision = parseSummary(JSON.stringify(await handoff(archive.reviewed)));
  expect((await verifyClosedBackup(decision, archive)).detail).toContain("Legacy private backup has no checksum.");
  const open = await readPrivateBackup(await writePrivateBackup(createCase("Open", brief, markdown)));
  await expect(verifyClosedBackup(decision, open)).rejects.toThrow(/closed private case/);
  const altered = JSON.parse(await writePrivateBackup(archive.reviewed));
  altered.name = "Different";
  await expect(readPrivateBackup(JSON.stringify(altered))).rejects.toThrow(/checksum mismatch/);
});

it("refuses oversized files, invalid UTF-8, extra fields, and impossible closed decisions", async () => {
  const {payload} = await sample();
  const s = (fields: object) => parseSummary(JSON.stringify({...payload, ...fields}));
  for (const fields of [{name:"private"}, {format:"other"}, {version:3}, {revision:0}, {sourceSha256:"00"}, {requirements:[]}]) {
    expect(() => s(fields)).toThrow(/decision summary/);
  }
  for (const fields of [{number:2}, {required:1}, {assessment:"unreviewed"}, {lines:[5,5]}, {lines:[0]},
    {lines:[null]}, {lines:[]}, {assessment:"gap",followUpCompleted:null}, {followUpCompleted:false}, {note:"private"}]) {
    expect(() => s({requirements:[{...payload.requirements[0],...fields}]})).toThrow(/requirement 1/);
  }
  const duplicate = JSON.stringify(payload).replace('"revision":', '"revision":99,"revision":');
  expect(() => parseSummary(duplicate)).toThrow(/repeated/);
  expect(() => parseSummary(" ".repeat(24 * 1024 + 1))).toThrow(/24 KiB/);
  await expect(readVerificationFile(new File(["é"],"t"), 1)).rejects.toThrow(/size limit/);
  await expect(readVerificationFile(new File([new Uint8Array([0xff])],"t"), 1)).rejects.toThrow(/valid UTF-8/);
});
