import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { AMENDMENT_LIMIT, amendmentImpact, openCaseRecovery, readCaseRecovery, writeAmendmentRecovery } from "../lib/role-amendment";
import { assess, cite, closeCase, createCase, handoff, refreshSource, reopenCase, type RoleCase } from "../lib/role-case";
import { readPrivateBackup, writePrivateBackup } from "../lib/role-case-backup";

const legacy = readFileSync(new URL("./fixtures/role-case-v2-legacy.json", import.meta.url), "utf8");
const legacyClosed = async () => (await readPrivateBackup(legacy)).reviewed;
const pairHash = (previous: string, working: string) =>
  createHash("sha256").update(JSON.stringify([previous, working]), "utf8").digest("hex");

it("recovers exact ordinary cases, independent checksums, and the previous handoff", async () => {
  const previous = await legacyClosed();
  let working = reopenCase(previous, "Consider another judgment");
  working = assess(working, 0, "waived", "Private staged rationale");
  const raw = await writeAmendmentRecovery(previous, working);
  const container = JSON.parse(raw);
  expect(container.pairSha256).toBe(pairHash(container.previousBackup, container.workingBackup));
  const restored = await openCaseRecovery(new File([raw], "recovery.json"));
  expect(restored).toEqual({reviewed: working, previous, checked: true});
  expect(await writePrivateBackup(restored.previous!)).toBe(container.previousBackup);
  expect(await handoff(restored.previous!)).toEqual(await handoff(previous));
  expect(amendmentImpact(previous, working)).toEqual({rows: [1], sourceChanged: false, revisionChanged: false});
  expect(await readCaseRecovery(legacy)).toEqual({reviewed: previous, checked: false});
  expect((await readCaseRecovery(container.workingBackup)).previous).toBeUndefined();
  await expect(readPrivateBackup(raw)).rejects.toThrow();
});

it("distinguishes private-only edits, ordered citation changes and a round trip to the original source", () => {
  let previous = createCase("Private", "Analysis", "First evidence.\nSecond evidence.");
  previous = closeCase(assess(cite(cite(previous, 0, 1), 0, 2), 0, "supported", "Original note"), "Ready");
  let working = assess(reopenCase(previous, "Reconsider"), 0, "supported", "Different private note");
  expect(amendmentImpact(previous, working)).toEqual({rows: [], sourceChanged: false, revisionChanged: false});
  const reversed = {...working, rows: working.rows.map(r => ({...r, citations: [...r.citations].reverse()}))};
  expect(amendmentImpact(previous, reversed).rows).toEqual([1]);
  working = refreshSource(working, working.markdown + "\nMore evidence.");
  expect(amendmentImpact(previous, working).sourceChanged).toBe(true);
  working = assess(refreshSource(working, previous.markdown), 0, "supported", "Recorded again");
  expect(amendmentImpact(previous, working)).toEqual({rows: [], sourceChanged: false, revisionChanged: true});
});

it("rejects corrupted, ambiguous and incompatible pairs even when their component files are valid", async () => {
  const previous = await legacyClosed(), working = reopenCase(previous, "Check again");
  const raw = await writeAmendmentRecovery(previous, working);
  const container = JSON.parse(raw);
  await expect(readCaseRecovery(raw.replace('"version":1', '"version":3,"version":1'))).rejects.toThrow(/Invalid/);
  await expect(readCaseRecovery(JSON.stringify({...container, format:"unknown"}))).rejects.toThrow(/format/);
  await expect(readCaseRecovery(JSON.stringify({...container, workingBackup:container.previousBackup}))).rejects.toThrow(/checksum mismatch/);
  async function replaceWorking(replacement: RoleCase) {
    const file = await writePrivateBackup(replacement);
    return readCaseRecovery(JSON.stringify({...container, workingBackup:file, pairSha256:pairHash(container.previousBackup, file)}));
  }
  await expect(replaceWorking(previous)).rejects.toThrow(/does not continue/);
  await expect(replaceWorking({...working, name:"Other case"})).rejects.toThrow(/does not continue/);
  await expect(replaceWorking({...working, history: working.history.map(e => e.event === "closed" ? {...e, reason:"Other decision"} : e)}))
    .rejects.toThrow(/does not continue/);
  const alternateSource = working.markdown + "\nExtra.";
  await expect(replaceWorking({...working, markdown: alternateSource})).rejects.toThrow(/does not continue/);
  await expect(readCaseRecovery(JSON.stringify({...container, previousBackup: legacy, pairSha256:pairHash(legacy, container.workingBackup)})))
    .rejects.toThrow(/need checksums/);
  await expect(openCaseRecovery(new File([new Uint8Array([0xff])], "invalid"))).rejects.toThrow(/UTF-8/);
  await expect(openCaseRecovery(new File([new Uint8Array(AMENDMENT_LIMIT + 1)], "huge"))).rejects.toThrow(/9 MiB/);
});

it("accepts a truncated journal's surviving overlap and checks that overlap on restoration", async () => {
  let original = createCase("Synthetic", "Analysis", "Evidence.");
  for (let i=0; i<100; i++) original = assess(original, 0, "waived", "Prior " + i);
  const previous = closeCase(original, "Ready");
  const working = assess(reopenCase(previous, "Update"), 0, "waived", "New judgment");
  expect(working.journal.omitted).toBe(1);
  expect((await readCaseRecovery(await writeAmendmentRecovery(previous, working))).previous).toEqual(previous);
  const changed = {...working, journal: {...working.journal, entries: working.journal.entries.map((e, i) => i === 0 ? {...e, note: "Unrelated"} : e)}};
  await expect(writeAmendmentRecovery(previous, changed)).rejects.toThrow(/histories disagree/);
});
