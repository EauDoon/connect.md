import type { CaseRecovery } from "./role-amendment";
import { privateCaseFingerprint } from "./role-case-backup";
import type { ReviewJournal } from "./role-case-journal";
import {
  applyReconciliation, choiceRows, compareAmendments, reconciliationRowHash, type Choices, type ComparedRow,
} from "./role-reconciliation";
import type { RowChoice } from "./role-reconciliation-receipt";

export type ReceiptAudit = {
  rows: {number: number; kind: ComparedRow["kind"]; choice: RowChoice; matches: boolean}[];
  source: "same" | "later";
  sourceTextMatches: boolean;
  retainedChoices: number;
  totalChoices: number;
};

// Reconciliation appends one event per selection. A later case can retain
// only a suffix of the original journal. Compare all events still in both.
function retainedChoices(expected: ReviewJournal, observed: ReviewJournal, count: number) {
  const lost = observed.omitted - expected.omitted;
  if (expected.earlierUnknown !== observed.earlierUnknown || lost < 0)
    throw new Error("The selected result has a different private review history.");
  // Once the counter saturates, the two windows cannot be aligned reliably.
  if (observed.omitted === Number.MAX_SAFE_INTEGER) return 0;
  const retained = expected.entries.slice(lost);
  if (retained.some((e, i) => {
    const other = observed.entries[i];
    return !other || e.row !== other.row || e.revision !== other.revision || e.operation !== other.operation ||
      e.status !== other.status || e.note !== other.note;
  })) throw new Error("The selected result disagrees with the retained private review history.");
  return Math.min(count, retained.length);
}

export async function auditReconciliation(result: CaseRecovery, current: CaseRecovery, incoming: CaseRecovery): Promise<ReceiptAudit> {
  const output = result.reviewed;
  const receipt = output.reconciliation;
  if (!receipt) throw new Error("The selected result has no private reconciliation receipt.");
  if (!result.checked || !current.checked || !incoming.checked || !current.previous || !incoming.previous)
    throw new Error("Choose a checksummed result and both original amendment recovery files.");

  const plan = await compareAmendments(current.previous, current.reviewed, incoming);
  if (receipt.currentSha256 === plan.incomingHash && receipt.incomingSha256 === plan.currentHash && plan.currentHash !== plan.incomingHash)
    throw new Error("The two original amendment files are reversed. Swap them and check again.");
  if (receipt.baseSha256 !== plan.baseHash || receipt.currentSha256 !== plan.currentHash || receipt.incomingSha256 !== plan.incomingHash)
    throw new Error("The original amendment files do not match the receipt’s private fingerprints.");

  const working = current.reviewed;
  if (result.previous && result.previous.history.length <= working.history.length &&
      await privateCaseFingerprint(result.previous) !== plan.baseHash)
    throw new Error("The result recovery file contains a different previous private closeout.");
  if (receipt.revision !== working.revision || output.name !== working.name || output.brief !== working.brief ||
      !working.history.every((event, i) => {
        const next = output.history[i];
        return next && next.event === event.event && next.reason === event.reason && next.revision === event.revision;
      }) || (output.revision === working.revision && output.markdown !== working.markdown))
    throw new Error("The selected result has an incompatible case, lifecycle or frozen source.");

  const required = choiceRows(plan);
  if (required.length !== receipt.selections.length || required.some((row, i) => {
    const selected = receipt.selections[i];
    return selected.number !== row.number || selected.conflict !== (row.kind === "conflict");
  })) throw new Error("The receipt’s selected requirements disagree with the original branches.");
  const choices: Choices = Object.fromEntries(receipt.selections.map(s => [s.number, {choice:s.choice, reason:s.reason}]));
  // An owner may explicitly reconsider a previous choice. Reconstruct the
  // recorded result even if the original UI would first offer reconsideration.
  const reconstructed = applyReconciliation({...plan, alreadyApplied:false}, choices);
  const expected = reconstructed.reconciliation!;
  if (expected.selections.some((s, i) => s.reason !== receipt.selections[i].reason))
    throw new Error("The recorded conflict reason has an incompatible format.");
  if (expected.resultRowHashes.some((hash, i) => hash !== receipt.resultRowHashes[i]))
    throw new Error("The receipt’s selected row fingerprints disagree with the original branches.");
  const retained = retainedChoices(reconstructed.journal, output.journal, required.length);
  const rows = await Promise.all(plan.rows.map(async (row, i) => ({
    number: row.number, kind: row.kind, choice: choices[row.number]?.choice ?? "current",
    matches: await reconciliationRowHash(output.rows[i]) === expected.resultRowHashes[i],
  })));
  return {rows, source: output.revision === working.revision ? "same" : "later",
    sourceTextMatches: output.markdown === working.markdown, retainedChoices:retained, totalChoices:required.length};
}
