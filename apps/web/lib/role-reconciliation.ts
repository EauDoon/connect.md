import type { CaseRecovery } from "./role-amendment";
import { type CaseRow, type RoleCase } from "./role-case";
import { ensurePrivateBackupFits, privateCaseFingerprint } from "./role-case-backup";
import { appendReview } from "./role-case-journal";
import { validConflictReason, type RowChoice, type Selection } from "./role-reconciliation-receipt";
import { sourceFingerprint } from "./source-fingerprint";

type Kind = "unchanged" | "current only" | "incoming only" | "shared" | "conflict";
export type ComparedRow = {
  number: number; kind: Kind; base: CaseRow; current: CaseRow; incoming: CaseRow;
  currentHash: string; incomingHash: string;
};
export type Reconciliation = {
  working: RoleCase; baseHash: string; currentHash: string; incomingHash: string; rows: ComparedRow[]; alreadyApplied: boolean;
};
export type Choices = Record<number, { choice?: RowChoice; reason?: string }>;

function rowKey(row: CaseRow) {
  return JSON.stringify([row.term, row.required, row.status, row.rationale,
    row.citations.map(c => [c.line, c.text, c.previous?.revision ?? null, c.previous?.line ?? null, c.previous?.section ?? null]),
    row.action ? [row.action.text, row.action.done] : null]);
}

export function reconciliationRowHash(row: CaseRow) {
  return sourceFingerprint(rowKey(row));
}

export async function compareAmendments(previous: RoleCase, working: RoleCase, other: CaseRecovery): Promise<Reconciliation> {
  if (!previous.closed || working.closed || !other.checked || !other.previous || other.reviewed.closed)
    throw new Error("Choose a private amendment recovery containing a previous closeout and an open working case.");
  const incoming = other.reviewed;
  const [baseHash, otherBase, currentHash, incomingHash] = await Promise.all([
    privateCaseFingerprint(previous), privateCaseFingerprint(other.previous), privateCaseFingerprint(working), privateCaseFingerprint(incoming),
  ]);
  if (baseHash !== otherBase) throw new Error("The previous private closeouts differ.");
  if (working.markdown !== incoming.markdown || working.revision !== incoming.revision)
    throw new Error("The working amendments have different frozen source text or revisions. Review them separately.");
  if (working.rows.some(r => r.citations.some(c => c.line === null)) || incoming.rows.some(r => r.citations.some(c => c.line === null)))
    throw new Error("Resolve outstanding citations in each amendment before reconciliation.");

  const rows = await Promise.all(working.rows.map(async (current, i): Promise<ComparedRow> => {
    const base = previous.rows[i], candidate = incoming.rows[i];
    const original = rowKey(base), left = rowKey(current), right = rowKey(candidate);
    let kind: Kind;
    if (left === right) kind = left === original ? "unchanged" : "shared";
    else if (left === original) kind = "incoming only";
    else if (right === original) kind = "current only";
    else kind = "conflict";
    const [currentHash, incomingRowHash] = await Promise.all([sourceFingerprint(left), sourceFingerprint(right)]);
    return {number:i + 1, kind, base, current, incoming:candidate, currentHash, incomingHash:incomingRowHash};
  }));
  const last = working.reconciliation;
  const alreadyApplied = !!last && last.baseSha256 === baseHash && last.incomingSha256 === incomingHash &&
    last.revision === working.revision && rows.every((row, i) => last.resultRowHashes[i] === row.currentHash);
  return {working, baseHash, currentHash, incomingHash, rows, alreadyApplied};
}

export function choiceRows(plan: Reconciliation) {
  return plan.rows.filter(row => row.kind === "incoming only" || row.kind === "conflict");
}

export function initialChoices(plan: Reconciliation): Choices {
  return Object.fromEntries(choiceRows(plan).filter(row => row.kind === "incoming only")
    .map(row => [row.number, {choice: "incoming"}]));
}

export function choicesComplete(plan: Reconciliation, choices: Choices) {
  const rows = choiceRows(plan);
  return !plan.alreadyApplied && rows.length > 0 && rows.every(row => {
    const answer = choices[row.number];
    return (answer?.choice === "current" || answer?.choice === "incoming") &&
      (row.kind !== "conflict" || validConflictReason(answer.reason));
  });
}

export function applyReconciliation(plan: Reconciliation, choices: Choices): RoleCase {
  if (!choicesComplete(plan, choices)) throw new Error("Choose a complete row and record a reason for every conflict.");
  const selections: Selection[] = choiceRows(plan).map(row => {
    const answer = choices[row.number];
    return {number: row.number, choice: answer.choice!, conflict: row.kind === "conflict",
      reason: row.kind === "conflict" ? answer.reason!.trim() : ""};
  });
  const incomingRows = new Set(selections.filter(s => s.choice === "incoming").map(s => s.number));
  const rows = plan.rows.map(row => incomingRows.has(row.number) ? row.incoming : row.current);
  const resultRowHashes = plan.rows.map(row => incomingRows.has(row.number) ? row.incomingHash : row.currentHash);
  const {working} = plan;
  const journal = appendReview(working.journal, selections.map(s => ({
    row:s.number, revision:working.revision, operation:"assessment saved", status:rows[s.number - 1].status,
    note: "Reconciliation: selected " + s.choice + " requirement row." + (s.reason ? " " + s.reason : ""),
  })));
  const next: RoleCase = {...working, rows, journal, reconciliation: {
    version:1, baseSha256:plan.baseHash, currentSha256:plan.currentHash, incomingSha256:plan.incomingHash, revision:working.revision, resultRowHashes, selections,
  }};
  ensurePrivateBackupFits(next);
  return next;
}
