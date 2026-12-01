import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { readCaseRecovery, writeAmendmentRecovery } from "../lib/role-amendment";
import { assess, cite, closeCase, createCase, handoff, reopenCase, type RoleCase } from "../lib/role-case";
import { writePrivateBackup } from "../lib/role-case-backup";
import { applyReconciliation, compareAmendments, initialChoices } from "../lib/role-reconciliation";
import { readRetention, retentionContext, writeRetention } from "../lib/role-retention";

const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const ordinary = async (value: RoleCase) => readCaseRecovery(await writePrivateBackup(value));
const pair = async (base: RoleCase, value: RoleCase) => readCaseRecovery(await writeAmendmentRecovery(base, value));
// The v1 receipt hashes a compact four-element JSON tuple. Recompute independently from the writer.
const seal = (fields: unknown[]) => JSON.stringify([...fields, sha(JSON.stringify(fields))]);

async function review() {
  let base = createCase("Synthetic private review", "Analysis\nTables\nSchedule", "## Private work\nPrepared private evidence.");
  for (let i = 0; i < 3; i++) base = assess(cite(base, i, 2), i, "supported", "Original note " + (i + 1));
  base = closeCase(base, "Original closeout");
  const a = assess(reopenCase(base, "Current review"), 1, "waived", "Recorded tables rationale");
  const b = assess(reopenCase(base, "Incoming review"), 2, "waived", "Recorded schedule rationale");
  const current = await pair(base, a), incoming = await pair(base, b);
  const plan = await compareAmendments(base, current.reviewed, incoming);
  const merged = applyReconciliation(plan, initialChoices(plan));
  const later = assess(assess(merged, 1, "waived", "Later tables rationale"), 2, "waived", "Later schedule rationale");
  const result = await ordinary(later);
  return { base, current, incoming, merged, later, result, context: await retentionContext(result, current, incoming) };
}

it("writes the independently checkable v1 tuple with only the chosen private reasons and existing row hashes", async () => {
  const { result, current, incoming, merged, later, context } = await review();
  const unchanged = JSON.stringify([result, current, incoming, context]);
  const reason = "Keep this later schedule rationale.";
  expect(context.differences.map(row => row.number)).toEqual([2, 3]);
  const row = context.differences[1], receipt = merged.reconciliation!;
  expect(row.recordedSha256).toBe(receipt.resultRowHashes[2]);
  expect(row.resultSha256).not.toBe(row.recordedSha256);
  const selected = await writeRetention(context, [{ number: 3, reason: "  " + reason + "  " }]);
  const bindings = [context.resultSha256, null, receipt.baseSha256, receipt.currentSha256, receipt.incomingSha256];
  expect(selected).toBe(seal(["connect.md/private-retention", 1, bindings, [[3, row.recordedSha256, row.resultSha256, reason]]]));
  expect(await readRetention(selected, context)).toEqual([{ number: 3, reason }]);
  expect(JSON.stringify([result, current, incoming, context])).toBe(unchanged);
  for (const privateText of [later.name, later.brief, later.markdown, later.rows[0].citations[0].text,
    later.rows[1].rationale, later.rows[2].rationale, "Incoming review", "Original closeout"]) {
    expect(selected).not.toContain(privateText);
  }
});

it("sorts selective reasons by requirement and supports explicit withdrawal without changing the audited rows", async () => {
  const { context } = await review();
  const choices = [{ number: 3, reason: "Owner accepts schedule change" }, { number: 2, reason: "Owner accepts tables change" }];
  const prior = await writeRetention(context, choices);
  expect(await readRetention(prior, context)).toEqual([choices[1], choices[0]]);
  const withdrawn = await writeRetention(context, []);
  expect(await readRetention(withdrawn, context)).toEqual([]);
  expect(JSON.parse(withdrawn)[2]).toEqual(JSON.parse(prior)[2]);
  expect(withdrawn).not.toContain(choices[0].reason);
  expect(context.differences.map(row => row.number)).toEqual([2, 3]);
});

it("binds the complete private result, its previous closeout and the roles of the original selected files", async () => {
  const { context, base, current, incoming, later, result } = await review();
  const saved = await writeRetention(context, [{ number: 2, reason: "Owner confirmed the later value" }]);
  const pairedContext = await retentionContext(await pair(base, later), current, incoming);
  expect(pairedContext.resultSha256).toBe(context.resultSha256);
  expect(context.previousSha256).toBeNull();
  expect(pairedContext.previousSha256).toBe(JSON.parse(await writePrivateBackup(base)).backupIntegrity.sha256);
  await expect(readRetention(saved, pairedContext)).rejects.toThrow();
  await expect(readRetention(await writeRetention(pairedContext, []), context)).rejects.toThrow();
  await expect(retentionContext(result, incoming, current)).rejects.toThrow();

  for (const changed of [assess(later, 1, "waived", "Another accepted-row rationale"),
    assess(later, 2, "waived", "An unrelated later private edit"), closeCase(later, "Owner recorded another closeout")]) {
    if (!changed.closed) expect(await handoff(closeCase(changed, "Closed"))).toEqual(await handoff(closeCase(later, "Closed")));
    const different = await retentionContext(await ordinary(changed), current, incoming);
    await expect(readRetention(saved, different)).rejects.toThrow();
  }
});

it("rejects duplicate, unchanged, invalid or out-of-range positions and bounds private reasons", async () => {
  const { context } = await review();
  const chosen = { number: 2, reason: "Keep this value" };
  for (const number of [-1, 0, 1, 4, 2.5, NaN]) {
    await expect(writeRetention(context, [{ ...chosen, number }])).rejects.toThrow();
  }
  await expect(writeRetention(context, [chosen, chosen])).rejects.toThrow();
  for (const reason of ["", "   ", "a\nb", "a\u200bb", "x".repeat(241)]) {
    await expect(writeRetention(context, [{ number: 2, reason }])).rejects.toThrow();
  }
  const max = { number: 2, reason: "x".repeat(240) };
  expect(await readRetention(await writeRetention(context, [max]), context)).toEqual([max]);
});

it("rechecks row facts, canonical order and input bindings even with a freshly computed valid checksum", async () => {
  const { context } = await review();
  const selected = await writeRetention(context, [{ number: 2, reason: "Second row" }, { number: 3, reason: "Third row" }]);
  const [format, version, bindings, rows] = JSON.parse(selected);
  const [second, third] = rows;
  const validHash = "0".repeat(64);
  const badRows = [[third, second], [second, second], [[1, ...second.slice(1)]],
    [[2, validHash, second[2], second[3]]], [[2, second[1], validHash, second[3]]],
    [[...second, "unexpected"]], [[2, second[1], second[2], ""]]];
  for (const claimed of badRows) {
    await expect(readRetention(seal([format, version, bindings, claimed]), context)).rejects.toThrow();
  }
  for (let slot = 0; slot < bindings.length; slot++) {
    const changed = [...bindings]; changed[slot] = validHash;
    await expect(readRetention(seal([format, version, changed, rows]), context)).rejects.toThrow();
  }
  await expect(readRetention(seal([format, 2, bindings, rows]), context)).rejects.toThrow();
  await expect(readRetention(selected.replace("Third row", "Other row"), context)).rejects.toThrow();
});

it("rejects legacy non-records, malformed JSON and files outside the UTF-8 byte budget", async () => {
  const { context, result, current, incoming } = await review();
  const legacy = readFileSync(new URL("./fixtures/role-case-v2-legacy.json", import.meta.url), "utf8");
  await expect(retentionContext(await readCaseRecovery(legacy), current, incoming)).rejects.toThrow();
  const saved = await writeRetention(context, []);
  for (const invalid of [legacy, "{", "null", "[]", await writePrivateBackup(result.reviewed)]) {
    await expect(readRetention(invalid, context)).rejects.toThrow();
  }
  const withinLimit = saved.padEnd(64 * 1024, " ");
  expect(await readRetention(withinLimit, context)).toEqual([]);
  await expect(readRetention(withinLimit + " ", context)).rejects.toThrow();
});
