import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { assess, cite, closeCase, createCase, finishAction, handoff, planAction, refreshSource, reopenCase, uncite } from "../lib/role-case";
import { openPrivateBackup, readPrivateBackup, writePrivateBackup } from "../lib/role-case-backup";

const legacy = readFileSync(new URL("./fixtures/role-case-v2-legacy.json", import.meta.url), "utf8");
const start = () => createCase("Case", "Analysis", "## Work\nReviewed four proposals.");

it("reads a raw v2 shipped export and upgrades without inventing earlier row edits", async () => {
  const {reviewed, checked} = await readPrivateBackup(legacy);
  expect(checked).toBe(false);
  expect(reviewed.journal).toEqual({earlierUnknown: true, omitted: 0, entries: []});
  const next = assess(reopenCase(reviewed, "Revisit"), 0, "supported", "Validated again");
  const result = await readPrivateBackup(await writePrivateBackup(next));
  expect(result).toEqual({checked: true, reviewed: next});
  expect(result.reviewed.journal.earlierUnknown).toBe(true);
  expect(result.reviewed.journal.entries).toHaveLength(1);
});

it("checks saved content independently of JSON whitespace and key order", async () => {
  const c = assess(cite(start(), 0, 2), 0, "supported", "Decision");
  const text = await writePrivateBackup(c);
  const packed = JSON.parse(text);
  const reordered = Object.fromEntries(Object.entries(packed).reverse());
  expect((await readPrivateBackup(JSON.stringify(reordered, null, 2))).reviewed).toEqual(c);
  for (const patch of [{name:"Updated"}, {markdown:c.markdown+"\nExtra"}, {extra:"Unexpected"}, {backupIntegrity:null}]) {
    await expect(readPrivateBackup(JSON.stringify({...packed, ...patch}))).rejects.toThrow(/checksum/);
  }
  delete packed.backupIntegrity;
  await expect(readPrivateBackup(JSON.stringify(packed))).rejects.toThrow(/checksum is missing/);
  await expect(readPrivateBackup("{secret")).rejects.toThrow("The selected backup contains invalid JSON.");
  await expect(openPrivateBackup(new File([new Uint8Array([0xc3,0x28])], "bad.json"))).rejects.toThrow(/UTF-8/);
  await expect(openPrivateBackup(new File([" ".repeat(2097153)], "big.json"))).rejects.toThrow(/2 MiB/);
});

it("journals review transitions by requirement and revision, and excludes private history from handoff", async () => {
  let c = cite(start(), 0, 2);
  c = assess(c,0,"supported","Private assessment");
  c = planAction(c,0,"Private follow-up");
  c = finishAction(c,0,true);
  c = finishAction(c,0,false);
  c = refreshSource(c, "## Work\nAnother line.\nReviewed four proposals.");
  c = uncite(c,0,0);
  c = assess(c,0,"waived","Private waiver");
  c = finishAction(c,0,true);
  c = closeCase(c,"Reviewed");
  expect(c.journal.entries.map(e=>e.operation)).toEqual(["citation added","assessment saved","follow-up set","follow-up completed","follow-up reopened","source revised","citation removed","assessment saved","follow-up completed"]);
  expect(c.journal.entries[5]).toMatchObject({revision:2,row:1,status:"unreviewed"});
  expect((await readPrivateBackup(await writePrivateBackup(c))).reviewed).toEqual(c);
  const decision = JSON.stringify(await handoff(c));
  expect(decision).not.toMatch(/journal|Private|Attached line/);
});

it("bounds journal storage, discloses omitted events and rejects malformed imported history", async () => {
  let c = start();
  for (let i=0;i<105;i++) c = assess(c,0,"waived","private " + i);
  expect(c.journal.omitted).toBe(5);
  expect(c.journal.entries).toHaveLength(100);
  expect(c.journal.entries[0].note).toBe("private 5");
  expect((await readPrivateBackup(await writePrivateBackup(c))).reviewed).toEqual(c);
  const raw=JSON.parse(await writePrivateBackup(c));
  raw.journal.entries[0].row=3;
  await expect(readPrivateBackup(JSON.stringify(raw))).rejects.toThrow(/history entry/);
});
