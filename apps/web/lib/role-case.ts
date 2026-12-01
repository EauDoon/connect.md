import { readReconciliationReceipt, type ReconciliationReceipt } from "./role-reconciliation-receipt";
import { appendReview, emptyJournal, readJournal, type ReviewEvent, type ReviewJournal } from "./role-case-journal";
import { sourceFingerprint } from "./source-fingerprint";
import { evidenceLines, headingLabel, parseRequirements, sameHeading, type HeadingContext } from "./role-brief";

export const CASE_LIMIT = 2 * 1024 * 1024;
const statuses = ["unreviewed", "supported", "gap", "waived"] as const;
export type Assessment = typeof statuses[number];
type PriorLocation = { revision: number; line: number; section: string };
export type Citation = { line: number | null; text: string; previous?: PriorLocation };
type Action = { text: string; done: boolean };
export type CaseRow = {
  term: string; required: boolean; status: Assessment; rationale: string;
  citations: Citation[]; action: Action | null;
};
type Entry = { event: "opened" | "refreshed" | "closed" | "reopened"; reason: string; revision: number };
export type RoleCase = {
  version: 2; name: string; brief: string; markdown: string; rows: CaseRow[];
  closed: boolean; history: Entry[]; revision: number; journal: ReviewJournal;
  reconciliation?: ReconciliationReceipt;
};

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function bounded(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= limit && !/[\p{Cc}\p{Cf}]/u.test(value);
}

export function createCase(name: string, brief: string, markdown: string): RoleCase {
  check(bounded(name, 100), "Give the case a name of 1–100 printable characters.");
  evidenceLines(markdown);
  const rows = parseRequirements(brief).map(({ term, required }): CaseRow => ({
    term, required, status: "unreviewed", citations: [], action: null, rationale: "",
  }));
  return { version: 2, name, brief, markdown, rows, closed: false, revision: 1, journal: emptyJournal(false),
    history: [{ event: "opened", reason: "", revision: 1 }] };
}

function editRow(c: RoleCase, index: number, operation: ReviewEvent["operation"], note: string, change: (row: CaseRow) => CaseRow): RoleCase {
  check(!c.closed, "Reopen the case to edit it.");
  check(Number.isInteger(index) && index >= 0 && index < c.rows.length, "Unknown requirement.");
  const updated = change(c.rows[index]);
  const journal = appendReview(c.journal, [{row: index + 1, revision: c.revision, operation, note, status: updated.status}]);
  return { ...c, journal, rows: c.rows.map((row, i) => i === index ? updated : row) };
}

export function cite(c: RoleCase, index: number, line: number) {
  const source = evidenceLines(c.markdown).rows.find(row => row.line === line);
  check(source && source.text.length <= 500, "Choose a body text line of at most 500 characters.");
  return editRow(c, index, "citation added", "Attached line " + line, row => {
    check(row.citations.length < 4 && !row.citations.some(item => item.line === line), "Use up to four distinct citations.");
    return { ...row, status: "unreviewed", rationale: "", citations: [...row.citations, { line, text: source.text }] };
  });
}

export function uncite(c: RoleCase, index: number, slot: number) {
  const line = c.rows[index]?.citations[slot]?.line;
  return editRow(c, index, "citation removed", line ? "Removed line " + line : "Removed unresolved citation", row => {
    check(Number.isInteger(slot) && slot >= 0 && slot < row.citations.length, "Unknown citation.");
    check(row.citations[slot].line !== null, "Record a decision for the unresolved citation.");
    return { ...row, status: "unreviewed", rationale: "", citations: row.citations.filter((_, i) => i !== slot) };
  });
}

export function assess(c: RoleCase, index: number, status: Assessment, rationale: string) {
  check(statuses.includes(status), "Unknown assessment.");
  check(status === "unreviewed" || bounded(rationale, 500), "Give a rationale of 1–500 printable characters.");
  return editRow(c, index, "assessment saved", status === "unreviewed" ? "" : rationale, row => {
    check(status !== "supported" || row.citations.some(item => item.line !== null), "Cite a current body line before marking this supported.");
    return { ...row, status, rationale: status === "unreviewed" ? "" : rationale };
  });
}

export function planAction(c: RoleCase, index: number, text: string) {
  check(bounded(text, 500), "Describe the follow-up in 1–500 printable characters.");
  return editRow(c, index, "follow-up set", text, row => ({ ...row, action: { text, done: false } }));
}

export function finishAction(c: RoleCase, index: number, done: boolean) {
  return editRow(c, index, done ? "follow-up completed" : "follow-up reopened", "", row => {
    check(row.action, "Set a follow-up first.");
    return { ...row, action: { ...row.action, done } };
  });
}

type BodyRow = ReturnType<typeof evidenceLines>["rows"][number];
type Candidate = { line: number; section: string };
type RevisionIssue = { requirement: number; slot: number; previous?: PriorLocation; text: string;
  problem: string; candidates: Candidate[]; total: number };

export function shortSection(context: HeadingContext | null) {
  const label = headingLabel(context).replace(/[\p{Cc}\p{Cf}]/gu, "�");
  return label.length > 96 ? label.slice(0, 95) + "…" : label;
}

function indexText(source: BodyRow[]) {
  const result = new Map<string, BodyRow[]>();
  for (const row of source) {
    const matches = result.get(row.text);
    if (matches) matches.push(row);
    else result.set(row.text, [row]);
  }
  return result;
}

export function reviewSource(c: RoleCase, markdown: string) {
  const old = evidenceLines(c.markdown).rows;
  const oldLines = new Map(old.map(row => [row.line, row]));
  const oldText = indexText(old);
  const revisedText = indexText(evidenceLines(markdown).rows);
  const counts = { preserved: 0, moved: 0, unresolved: 0 };
  const issues: RevisionIssue[] = [];
  const rows = c.rows.map((row, index) => {
    const citations = row.citations.map((item, slot): Citation => {
      const prior = item.line === null ? undefined : oldLines.get(item.line);
      const matches = revisedText.get(item.text) ?? [];
      if (prior && oldText.get(item.text)?.length === 1 && matches.length === 1 &&
          sameHeading(prior.context, matches[0].context)) {
        const line = matches[0].line;
        if (line === item.line) counts.preserved++;
        else counts.moved++;
        return { line, text: item.text };
      }
      counts.unresolved++;
      const previous = prior ? { line: prior.line, revision: c.revision, section: shortSection(prior.context) } : item.previous;
      let problem = "The heading path changed or repeats.";
      if (!prior) problem = "This citation already needs a decision.";
      else if (!matches.length) problem = "No current body line matches the excerpt.";
      else if (oldText.get(item.text)?.length !== 1 || matches.length !== 1) problem = "The excerpt repeats in a source.";
      issues.push({requirement: index + 1, slot: slot + 1, previous, text: item.text, problem, total: matches.length,
        candidates: matches.slice(0, 4).map(match => ({line: match.line, section: shortSection(match.context)}))});
      return previous ? { line: null, text: item.text, previous } : item;
    });
    return { ...row, citations, status: "unreviewed" as const, rationale: "" };
  });
  return { rows, counts, issues };
}

export function compareSource(c: RoleCase, markdown: string) {
  return reviewSource(c, markdown).counts;
}

export function resolveCitation(c: RoleCase, index: number, slot: number, line: number | null, reason: string) {
  const citation = c.rows[index]?.citations[slot];
  check(citation && citation.line === null, "Choose an unresolved citation.");
  check(bounded(reason, 180), "Record a decision reason of 1–180 printable characters.");
  const next = line === null ? undefined : evidenceLines(c.markdown).rows.find(row => row.line === line);
  if (line !== null) {
    check(next && next.text.length <= 500, "Choose a current body line of at most 500 characters.");
    check(!c.rows[index].citations.some(item => item.line === line), "This line is already cited for this requirement.");
  }
  const old = citation.previous;
  const from = old ? `r${old.revision} line ${old.line} (${old.section})` : "an unlocated earlier citation";
  const change = next ? `Reattached ${from} to line ${next.line} (${shortSection(next.context)})` : `Dismissed ${from}`;
  return editRow(c, index, next ? "citation added" : "citation removed", change + " · " + reason, row => {
    const citations = row.citations.slice();
    if (next) citations[slot] = { line: next.line, text: next.text };
    else citations.splice(slot, 1);
    return { ...row, citations, status: "unreviewed", rationale: "" };
  });
}

function record(c: RoleCase, event: Entry["event"], reason: string): RoleCase {
  check(c.history.length < 100, "This case reached 100 lifecycle events. Save it and start a new case.");
  return { ...c, history: [...c.history, { event, reason, revision: c.revision }] };
}

export function refreshSource(c: RoleCase, markdown: string) {
  check(!c.closed && markdown !== c.markdown, "Refresh requires an open case and a changed draft.");
  const { rows } = reviewSource(c, markdown);
  const revision = c.revision + 1;
  const journal = appendReview(c.journal, rows.map((row, index) => ({row: index + 1, revision,
    operation: "source revised", status: row.status, note: "Reassess against the adopted source."})));
  return record({ ...c, markdown, rows, journal, revision }, "refreshed", "");
}

export function blockers(c: RoleCase): string[] {
  return c.rows.flatMap(row => {
    const issues = [];
    if (row.status === "unreviewed") issues.push("needs assessment");
    if (row.citations.some(item => item.line === null)) issues.push("has an unresolved citation");
    if (row.status === "gap" && !row.action) issues.push("needs a gap follow-up");
    if (row.action && !row.action.done) issues.push("has an open follow-up");
    return issues.map(issue => row.term + " " + issue);
  });
}

export function closeCase(c: RoleCase, reason: string) {
  check(!c.closed && !blockers(c).length, "Resolve all review blockers before closing.");
  check(bounded(reason, 500), "Record a closeout reason of 1–500 printable characters.");
  return record({ ...c, closed: true }, "closed", reason);
}

export function reopenCase(c: RoleCase, reason: string) {
  check(c.closed && bounded(reason, 500), "Record a reopening reason of 1–500 printable characters.");
  return record({ ...c, closed: false }, "reopened", reason);
}

export function decisionRows(c: RoleCase) {
  return c.rows.map(({ required, status, citations, action }, index) => ({
    number: index + 1, required, assessment: status, lines: citations.map(item => item.line),
    followUpCompleted: action?.done ?? null,
  }));
}

export async function handoff(c: RoleCase) {
  check(c.closed && !blockers(c).length, "Close the case before exporting a decision.");
  const [briefSha256, sourceSha256] = await Promise.all([sourceFingerprint(c.brief), sourceFingerprint(c.markdown)]);
  return { briefSha256, sourceSha256, format: "connect.md/role-decision", version: 2, revision: c.revision,
    requirements: decisionRows(c) };
}

function object(value: unknown): asserts value is Record<string, unknown> {
  check(value !== null && typeof value === "object" && !Array.isArray(value), "Expected a case object.");
}

export function restoreCase(raw: string): RoleCase {
  check(raw.length <= CASE_LIMIT && new TextEncoder().encode(raw).length <= CASE_LIMIT, "Maximum backup size is 2 MiB.");
  const value: unknown = JSON.parse(raw);
  object(value);
  check(value.version === 2 && typeof value.brief === "string" && typeof value.markdown === "string" && typeof value.name === "string", "Select a private version 2 case backup.");
  const c = createCase(value.name, value.brief, value.markdown);
  const source = new Map(evidenceLines(c.markdown).rows.map(row => [row.line, row.text]));
  const rows = value.rows;
  check(Array.isArray(rows) && rows.length === c.rows.length, "Requirements differ from the frozen brief.");
  c.rows = c.rows.map((base, index) => {
    const row: unknown = rows[index];
    object(row);
    check(row.term === base.term && row.required === base.required && statuses.some(s => row.status === s), "Invalid assessment row.");
    const status = row.status as Assessment;
    check(status === "unreviewed" ? row.rationale === "" : bounded(row.rationale, 500), "Invalid assessment rationale.");
    check(Array.isArray(row.citations) && row.citations.length <= 4, "Invalid citations.");
    const used = new Set<number>();
    const citations = row.citations.map((item: unknown): Citation => {
      object(item);
      check(typeof item.text === "string" && item.text.trim() && item.text.length <= 500 && !/[\r\n]/u.test(item.text), "Invalid citation text.");
      if (item.previous !== undefined) {
        const prior = item.previous;
        object(prior);
        check(item.line === null && typeof prior.line === "number" && Number.isSafeInteger(prior.line) &&
          prior.line >= 1 && prior.line <= 131072 && typeof prior.revision === "number" &&
          Number.isSafeInteger(prior.revision) && prior.revision >= 1 && typeof value.revision === "number" &&
          prior.revision < value.revision && bounded(prior.section, 96), "Invalid prior citation location.");
        return {line: null, text: item.text, previous: {line: prior.line, revision: prior.revision, section: prior.section}};
      }
      if (item.line === null) return { line: null, text: item.text };
      check(typeof item.line === "number" && source.get(item.line) === item.text && !used.has(item.line), "Citation disagrees with the source.");
      used.add(item.line);
      return { line: item.line, text: item.text };
    });
    check(status !== "supported" || used.size, "Supported assessment lacks a current citation.");
    let action: Action | null = null;
    if (row.action !== null) {
      object(row.action);
      check(bounded(row.action.text, 500) && typeof row.action.done === "boolean", "Invalid follow-up.");
      action = { text: row.action.text, done: row.action.done };
    }
    return { ...base, citations, status, rationale: row.rationale as string, action };
  });
  check(Array.isArray(value.history) && value.history.length > 0 && value.history.length <= 100, "Invalid lifecycle history.");
  c.history = value.history.map((entry: unknown, i): Entry => {
    object(entry);
    const event = entry.event;
    if (i === 0) check(event === "opened", "Missing case opening.");
    else if (event === "refreshed" && !c.closed) c.revision++;
    else if (event === "closed" && !c.closed) c.closed = true;
    else if (event === "reopened" && c.closed) c.closed = false;
    else throw new Error("Invalid lifecycle transition.");
    check(entry.revision === c.revision && ((event === "closed" || event === "reopened") ? bounded(entry.reason, 500) : entry.reason === ""), "Invalid lifecycle entry.");
    return { event: event as Entry["event"], reason: entry.reason as string, revision: c.revision };
  });
  check(value.revision === c.revision && value.closed === c.closed && (!c.closed || !blockers(c).length), "Invalid closeout state.");
  c.journal = readJournal(value.journal, c.rows.length, c.revision);
  if (Object.hasOwn(value, "reconciliation"))
    c.reconciliation = readReconciliationReceipt(value.reconciliation, c.rows.length, c.revision);
  return c;
}
