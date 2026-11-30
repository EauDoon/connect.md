import { evidenceLines, hasRepeatedHeading, headingPath, type HeadingContext } from "./role-brief";
import { restoreCase, type CaseRow, type RoleCase } from "./role-case";

export function readCloseout(raw: string, current: RoleCase) {
  let reference: RoleCase;
  try {
    reference = restoreCase(raw);
  } catch (error) {
    // JSON parser messages can quote fragments from the private file.
    if (error instanceof SyntaxError) throw new Error("The selected backup contains invalid JSON.");
    throw error;
  }
  return requireCloseout(reference, current);
}

export function requireCloseout(reference: RoleCase, current: RoleCase) {
  if (!reference.closed) throw new Error("Select a backup saved after closing the case.");
  if (reference.brief !== current.brief) throw new Error("The frozen briefs differ. Select a closeout with the exact same requirements and formatting.");
  return reference;
}

function contexts(c: RoleCase) {
  return new Map(evidenceLines(c.markdown).rows.map(row => [row.line, row.context]));
}

function citationKeys(row: CaseRow, source: Map<number, HeadingContext | null>) {
  // Distinguish two excerpts at the same coordinate and preserve multiplicity.
  // Selection order is incidental to the evidence attached to a requirement.
  return row.citations.map(citation => JSON.stringify([citation.line, citation.text,
    citation.line === null ? citation.previous : headingPath(source.get(citation.line) ?? null)])).sort();
}

function decision(row: CaseRow) {
  return {
    status: row.status,
    lines: row.citations.map(c => c.line),
    action: row.action === null ? "none" : row.action.done ? "complete" : "open",
  };
}

export function compareCloseout(reference: RoleCase, current: RoleCase) {
  if (!reference.closed || reference.brief !== current.brief) throw new Error("An exact-brief closed reference is required.");
  const oldSource = contexts(reference);
  const newSource = contexts(current);
  const sameSource = reference.markdown === current.markdown;
  const changes = current.rows.flatMap((row, i) => {
    const prior = reference.rows[i];
    const oldKeys = citationKeys(prior, oldSource);
    const newKeys = citationKeys(row, newSource);
    const assessment = prior.status !== row.status;
    const rationale = prior.rationale !== row.rationale;
    const evidence = oldKeys.length !== newKeys.length || oldKeys.some((key, n) => key !== newKeys[n]);
    const actionText = prior.action?.text !== row.action?.text;
    const followUp = actionText || prior.action?.done !== row.action?.done;
    const changed = assessment || rationale || evidence || followUp;
    const uncertain = !sameSource && (prior.citations.some(c => c.line !== null && hasRepeatedHeading(oldSource.get(c.line) ?? null)) ||
      row.citations.some(c => c.line !== null && hasRepeatedHeading(newSource.get(c.line) ?? null)));
    if (!changed && !uncertain) return [];
    return [{ number: i + 1, required: row.required, assessment, rationale, evidence, followUp, actionText, changed, uncertain,
      before: decision(prior), after: decision(row) }];
  });
  const closedReasonChanged = current.closed && reference.history.at(-1)?.reason !== current.history.at(-1)?.reason;
  return {
    referenceRevision: reference.revision, currentRevision: current.revision, currentClosed: current.closed,
    sameSource, closedReasonChanged, changes, total: current.rows.length,
  };
}
