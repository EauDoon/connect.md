import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { readCaseRecovery, writeAmendmentRecovery } from "../lib/role-amendment";
import { assess, cite, closeCase, createCase, finishAction, handoff, planAction, refreshSource, reopenCase, type RoleCase } from "../lib/role-case";
import { writePrivateBackup } from "../lib/role-case-backup";
import { JOURNAL_LIMIT } from "../lib/role-case-journal";
import { applyReconciliation, compareAmendments, initialChoices } from "../lib/role-reconciliation";
import { auditReconciliation } from "../lib/role-reconciliation-audit";

const ordinary = async (c: RoleCase) => readCaseRecovery(await writePrivateBackup(c));
const paired = async (base: RoleCase, c: RoleCase) => readCaseRecovery(await writeAmendmentRecovery(base, c));

async function originals() {
  let original = createCase("Local review", "Analysis\nTables\nSchedule\nDesign\nWriting", "## Work\nPrepared private evidence.");
  for (let i = 0; i < original.rows.length; i++) {
    original = assess(cite(original, i, 2), i, "supported", "Original private rationale " + i);
  }
  const base = closeCase(original, "Original closeout");
  let a = assess(reopenCase(base, "Review A"), 0, "waived", "Current waiver");
  a = assess(a, 1, "waived", "Only the current branch changed this row");
  let b = assess(reopenCase(base, "Review B"), 0, "supported", "Incoming rationale");
  b = finishAction(planAction(b, 2, "Only the incoming branch added this action"), 2, true);
  a = assess(a, 3, "waived", "Shared change");
  b = assess(b, 3, "waived", "Shared change");
  const [current, incoming] = await Promise.all([paired(base, a), paired(base, b)]);
  const plan = await compareAmendments(base, current.reviewed, incoming);
  const result = applyReconciliation(plan, { ...initialChoices(plan), 1: { choice: "incoming", reason: "Retain the rechecked evidence" } });
  return { base, a, b, current, incoming, result };
}

it("reconstructs the original whole-row choices from both files for an open, paired or closed result", async () => {
  const { base, current, incoming, result } = await originals();
  const files = [await ordinary(result), await paired(base, result), await ordinary(closeCase(result, "Accepted"))];
  for (const input of files) {
    const before = JSON.stringify([input, current, incoming]);
    const audit = await auditReconciliation(input, current, incoming);
    expect(audit.source).toBe("same");
    expect(audit.sourceTextMatches).toBe(true);
    expect(audit.retainedChoices).toBe(2);
    expect(audit.rows.map(({ number, kind, choice, matches }) => [number, kind, choice, matches])).toEqual([
      [1, "conflict", "incoming", true], [2, "current only", "current", true],
      [3, "incoming only", "incoming", true], [4, "shared", "current", true], [5, "unchanged", "current", true],
    ]);
    expect(JSON.stringify([input, current, incoming])).toBe(before);
  }
});

it("finds exactly a private-only rationale change even when the minimized closed decision is identical", async () => {
  const { current, incoming, result } = await originals();
  const later = assess(result, 1, "waived", "An independent later rationale");
  expect(await handoff(closeCase(later, "Accepted"))).toEqual(await handoff(closeCase(result, "Accepted")));
  const audit = await auditReconciliation(await ordinary(later), current, incoming);
  expect(audit.rows.filter(row => !row.matches).map(row => row.number)).toEqual([2]);
  expect(audit.source).toBe("same");
  expect(audit.sourceTextMatches).toBe(true);
});

it("reports later source revisions separately from a change in the exact frozen text", async () => {
  const { current, incoming, result } = await originals();
  const revised = refreshSource(result, result.markdown + "\nNew private evidence.");
  const a = await auditReconciliation(await ordinary(revised), current, incoming);
  expect(a.source).toBe("later");
  expect(a.sourceTextMatches).toBe(false);
  const restored = refreshSource(revised, result.markdown);
  const b = await auditReconciliation(await ordinary(restored), current, incoming);
  expect(b.source).toBe("later");
  expect(b.sourceTextMatches).toBe(true);
});

it("binds inputs by private case and original branch role even when the public decisions agree", async () => {
  const { base, a, current, incoming, result } = await originals();
  const target = await ordinary(result);
  const samePublic = assess(a, 1, "waived", "Another private rationale with the same public outcome");
  expect(await handoff(closeCase(samePublic, "Closed"))).toEqual(await handoff(closeCase(a, "Closed")));
  await expect(auditReconciliation(target, await paired(base, samePublic), incoming)).rejects.toThrow();
  await expect(auditReconciliation(target, incoming, current)).rejects.toThrow();
  await expect(auditReconciliation(target, await ordinary(a), incoming)).rejects.toThrow();
  await expect(auditReconciliation(await ordinary({ ...result, name: "Renamed unrelated result" }), current, incoming)).rejects.toThrow();
});

it("rejects structurally valid, rechecksummed claims inconsistent with the selected originals", async () => {
  const { current, incoming, result } = await originals();
  const originalReceipt = result.reconciliation!;
  const [first, ...rest] = originalReceipt.selections;
  const receipts = [
    { ...originalReceipt, selections: [{ ...first, choice: "current" as const }, ...rest] },
    { ...originalReceipt, selections: [{ ...first, conflict: false, reason: "" }, ...rest] },
    { ...originalReceipt, resultRowHashes: ["0".repeat(64), ...originalReceipt.resultRowHashes.slice(1)] },
    { ...originalReceipt, selections: rest },
  ];
  for (const reconciliation of receipts) {
    const rechecksummed = await ordinary({ ...result, reconciliation });
    expect(rechecksummed.checked).toBe(true);
    await expect(auditReconciliation(rechecksummed, current, incoming)).rejects.toThrow();
  }
});

it("checks retained reconciliation journal entries and reports exactly which choices have rolled off", async () => {
  const { current, incoming, result } = await originals();
  const changedEntries = result.journal.entries.map((entry, index, entries) =>
    index === entries.length - 1 ? { ...entry, note: "Contradictory saved journal detail" } : entry);
  const modified = await ordinary({ ...result, journal: { ...result.journal, entries: changedEntries } });
  expect(modified.checked).toBe(true);
  await expect(auditReconciliation(modified, current, incoming)).rejects.toThrow();

  let later = result;
  for (let i = 0; i < JOURNAL_LIMIT - 1; i++) later = assess(later, 1, "waived", "Later review " + i);
  const partial = await auditReconciliation(await ordinary(later), current, incoming);
  expect(partial.retainedChoices).toBe(1);
  later = assess(later, 1, "waived", "One further review");
  const expired = await auditReconciliation(await ordinary(later), current, incoming);
  expect(expired.retainedChoices).toBe(0);
  expect(expired.rows.filter(row => !row.matches).map(row => row.number)).toEqual([2]);
});

it("does not infer a missing receipt from an older case, matching result rows or equal public sources", async () => {
  const { current, incoming, result } = await originals();
  const absent = { ...result };
  delete absent.reconciliation;
  const legacy = readFileSync(new URL("./fixtures/role-case-v2-legacy.json", import.meta.url), "utf8");
  await expect(auditReconciliation(await readCaseRecovery(legacy), current, incoming)).rejects.toThrow();
  await expect(auditReconciliation(await ordinary(absent), current, incoming)).rejects.toThrow();
});
