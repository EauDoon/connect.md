import { expect, it } from "vitest";
import { readCaseRecovery, writeAmendmentRecovery } from "../lib/role-amendment";
import {
  assess, cite, closeCase, createCase, finishAction, handoff, planAction, refreshSource, reopenCase, uncite, type RoleCase,
} from "../lib/role-case";
import { readPrivateBackup, writePrivateBackup } from "../lib/role-case-backup";
import { applyReconciliation, compareAmendments, initialChoices } from "../lib/role-reconciliation";
import { auditReconciliation } from "../lib/role-reconciliation-audit";
import { recoverAuditedRows } from "../lib/role-row-recovery";

const reason = "Restore the previously selected evidence.";
const ordinary = async (value: RoleCase) => readPrivateBackup(await writePrivateBackup(value));
const paired = async (previous: RoleCase, working: RoleCase) => readCaseRecovery(await writeAmendmentRecovery(previous, working));

async function review() {
  let base = createCase("Private owner review", "Analysis\nTables\nSchedule", "## Work\nAnalyzed reports.\nPrepared tables.\nReviewed schedules.");
  for (let i = 0; i < base.rows.length; i++) {
    base = assess(cite(base, i, i + 2), i, "supported", "Initial evidence " + (i + 1));
  }
  base = closeCase(base, "Initial closeout");
  let a = assess(reopenCase(base, "Review A"), 0, "waived", "Local waiver");
  a = assess(a, 1, "waived", "Local tables waiver");
  let b = assess(reopenCase(base, "Review B"), 0, "supported", "Incoming recheck");
  b = finishAction(planAction(b, 2, "Follow up on schedules"), 2, true);
  const current = await paired(base, a);
  const incoming = await paired(base, b);
  const plan = await compareAmendments(base, current.reviewed, incoming);
  const merged = applyReconciliation(plan, {
    ...initialChoices(plan), 1: { choice: "incoming", reason: "Use the rechecked evidence." },
  });

  let later = assess(cite(uncite(merged, 1, 0), 1, 4), 1, "supported", "Later assessment using another line");
  later = finishAction(planAction(later, 1, "Follow-up from later review"), 1, true);
  later = assess(later, 2, "supported", "Keep this later schedule rationale");
  return { base, current, incoming, merged, later };
}

it("recovers just the selected complete row into a new ordinary private file and preserves all three inputs", async () => {
  const { current, incoming, merged, later } = await review();
  const source = await ordinary(later);
  const before = JSON.stringify([source, current, incoming]);
  const bytes = await recoverAuditedRows(source, current, incoming, [2], reason);
  const copy = await readPrivateBackup(bytes);
  expect(copy.checked).toBe(true);
  expect((await readCaseRecovery(bytes)).previous).toBeUndefined();
  expect(copy.reviewed.closed).toBe(false);
  expect(copy.reviewed.history).toEqual(later.history);
  expect(copy.reviewed.rows).toEqual([later.rows[0], merged.rows[1], later.rows[2]]);
  expect(copy.reviewed.reconciliation).toEqual(later.reconciliation);
  expect(copy.reviewed.journal.entries.slice(0, later.journal.entries.length)).toEqual(later.journal.entries);
  const newEvents = copy.reviewed.journal.entries.slice(later.journal.entries.length);
  expect(newEvents.map(e => e.row)).toEqual([2]);
  expect(newEvents[0].note).toContain(reason);
  expect(await writePrivateBackup(copy.reviewed)).toBe(bytes);
  expect(JSON.stringify([source, current, incoming])).toBe(before);
  const audit = await auditReconciliation(copy, current, incoming);
  expect(audit.rows.filter(row => !row.matches).map(row => row.number)).toEqual([3]);
  expect(JSON.stringify(await handoff(closeCase(copy.reviewed, "Accepted")))).not.toContain(reason);
  await expect(recoverAuditedRows(copy, current, incoming, [2], reason)).rejects.toThrow();
});

it("preserves an open amendment's exact existing rollback case and recovers rows chosen from both originals", async () => {
  const { base, current, incoming, merged, later } = await review();
  const source = await paired(base, later);
  const bytes = await recoverAuditedRows(source, current, incoming, [2, 3], reason);
  const copy = await readCaseRecovery(bytes);
  expect(copy.checked).toBe(true);
  expect(await writePrivateBackup(copy.previous!)).toBe(await writePrivateBackup(source.previous!));
  expect(copy.reviewed.rows).toEqual(merged.rows);
  expect(copy.reviewed.history).toEqual(later.history);
  expect(await writeAmendmentRecovery(copy.previous!, copy.reviewed)).toBe(bytes);
  const audit = await auditReconciliation(copy, current, incoming);
  expect(audit.rows.every(row => row.matches)).toBe(true);
});

it("reopens a closed result into an amendment that can return to the exact supplied closeout", async () => {
  const { current, incoming, merged, later } = await review();
  const closed = closeCase(later, "Later accepted closeout");
  const saved = await writePrivateBackup(closed);
  const source = await readPrivateBackup(saved);
  const bytes = await recoverAuditedRows(source, current, incoming, [2], reason);
  const copy = await readCaseRecovery(bytes);
  expect(await writePrivateBackup(copy.previous!)).toBe(saved);
  expect(copy.reviewed.closed).toBe(false);
  expect(copy.reviewed.history.slice(0, -1)).toEqual(closed.history);
  expect(copy.reviewed.history.at(-1)?.event).toBe("reopened");
  expect(copy.reviewed.rows).toEqual([closed.rows[0], merged.rows[1], closed.rows[2]]);
  expect(JSON.stringify(await handoff(copy.previous!))).toBe(JSON.stringify(await handoff(closed)));
  const audit = await auditReconciliation(copy, current, incoming);
  expect(audit.rows.filter(row => !row.matches).map(row => row.number)).toEqual([3]);
  expect(source.reviewed.closed).toBe(true);
});

it("rejects non-differing, repeated, out-of-range or non-integral rows and invalid reasons atomically", async () => {
  const { current, incoming, later } = await review();
  const source = await ordinary(later);
  const before = await writePrivateBackup(source.reviewed);
  for (const numbers of [[], [2, 2], [0], [4], [1.5], [Number.NaN], [1, 2]]) {
    await expect(recoverAuditedRows(source, current, incoming, numbers, reason)).rejects.toThrow();
  }
  for (const invalid of ["", "   ", "line\nbreak", "invisible\u200bcharacter", "x".repeat(241)]) {
    await expect(recoverAuditedRows(source, current, incoming, [2], invalid)).rejects.toThrow();
  }
  expect(await writePrivateBackup(source.reviewed)).toBe(before);
});

it("requires the original source revision even when the frozen text is restored exactly", async () => {
  const { current, incoming, later } = await review();
  const changed = refreshSource(later, later.markdown + "\nAn additional observation.");
  const restored = refreshSource(changed, later.markdown);
  for (const candidate of [changed, restored]) {
    const source = await ordinary(candidate);
    const audit = await auditReconciliation(source, current, incoming);
    expect(audit.source).toBe("later");
    expect(audit.sourceTextMatches).toBe(candidate === restored);
    await expect(recoverAuditedRows(source, current, incoming, [2], reason)).rejects.toThrow();
  }
});

it("revalidates the receipt and original branch roles before creating a corrected copy", async () => {
  const { current, incoming, later } = await review();
  const source = await ordinary(later);
  await expect(recoverAuditedRows(source, incoming, current, [2], reason)).rejects.toThrow();
  const receipt = later.reconciliation!;
  const falseSelection = receipt.selections.map((s, i) => i === 0 ? { ...s, choice: "current" as const } : s);
  const forged = await ordinary({ ...later, reconciliation: { ...receipt, selections: falseSelection } });
  expect(forged.checked).toBe(true);
  await expect(recoverAuditedRows(forged, current, incoming, [2], reason)).rejects.toThrow();
  const withoutReceipt = { ...later };
  delete withoutReceipt.reconciliation;
  await expect(recoverAuditedRows(await ordinary(withoutReceipt), current, incoming, [2], reason)).rejects.toThrow();
});
