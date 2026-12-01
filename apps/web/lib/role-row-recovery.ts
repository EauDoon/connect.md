import { writeAmendmentRecovery, type CaseRecovery } from "./role-amendment";
import { reopenCase } from "./role-case";
import { writePrivateBackup } from "./role-case-backup";
import { appendReview } from "./role-case-journal";
import { auditReconciliation } from "./role-reconciliation-audit";
import { validConflictReason } from "./role-reconciliation-receipt";

export async function recoverAuditedRows(result: CaseRecovery, current: CaseRecovery, incoming: CaseRecovery,
  numbers: number[], reason: string): Promise<string> {
  const audit = await auditReconciliation(result, current, incoming);
  if (audit.source !== "same") throw new Error("Row recovery requires the original frozen source revision.");
  const selected = new Set(numbers);
  if (!numbers.length || selected.size !== numbers.length || numbers.some(n => !audit.rows.some(row => row.number === n && !row.matches)))
    throw new Error("Choose one or more differing requirements from this audit.");
  if (!validConflictReason(reason)) throw new Error("Give a printable recovery reason of 1–240 characters.");

  const original = result.reviewed;
  const working = original.closed ? reopenCase(original, reason.trim()) : original;
  const rows = audit.rows.map(({number, choice}) =>
    selected.has(number) ? (choice === "current" ? current : incoming).reviewed.rows[number - 1] : working.rows[number - 1]);
  const journal = appendReview(working.journal, audit.rows.filter(r => selected.has(r.number)).map(r => ({
    row:r.number, revision:working.revision, operation:"assessment saved", status:rows[r.number - 1].status,
    note:"Recovered complete " + r.choice + " row from audited reconciliation. " + reason.trim(),
  })));
  const recovered = {...working, rows, journal};
  const previous = original.closed ? original : result.previous;
  return previous ? writeAmendmentRecovery(previous, recovered) : writePrivateBackup(recovered);
}
