import type { Assessment } from "./role-case";

const operations = ["citation added", "citation removed", "assessment saved", "follow-up set",
  "follow-up completed", "follow-up reopened", "source revised"] as const;
export type ReviewEvent = {
  row: number; revision: number; operation: typeof operations[number]; status: Assessment; note: string;
};
export type ReviewJournal = { earlierUnknown: boolean; omitted: number; entries: ReviewEvent[] };
export const JOURNAL_LIMIT = 100;
export function emptyJournal(earlierUnknown: boolean): ReviewJournal {
  return { earlierUnknown, omitted: 0, entries: [] };
}

export function appendReview(journal: ReviewJournal, events: ReviewEvent[]): ReviewJournal {
  // Paired recovery files bind the exact serialized backups. Use the same
  // member order as readJournal for every producer, including source refreshes.
  const recorded = events.map(({row, revision, operation, note, status}) => ({row, revision, operation, note, status}));
  const entries = [...journal.entries, ...recorded];
  const excess = Math.max(0, entries.length - JOURNAL_LIMIT);
  return { ...journal, omitted: Math.min(Number.MAX_SAFE_INTEGER, journal.omitted + excess), entries: entries.slice(excess) };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function readJournal(value: unknown, rowCount: number, revision: number): ReviewJournal {
  if (value === undefined) return emptyJournal(true);
  if (!record(value) || typeof value.earlierUnknown !== "boolean" || !integer(value.omitted, 0, Number.MAX_SAFE_INTEGER) ||
    !Array.isArray(value.entries) || value.entries.length > JOURNAL_LIMIT || (value.omitted > 0 && value.entries.length !== JOURNAL_LIMIT)) {
    throw new Error("Invalid requirement history.");
  }
  let previous = 1;
  const entries = value.entries.map((entry: unknown): ReviewEvent => {
    if (!record(entry) || !integer(entry.row, 1, rowCount) || !integer(entry.revision, previous, revision) ||
      !operations.some(op => op === entry.operation) || !["unreviewed", "supported", "gap", "waived"].some(s => s === entry.status) ||
      typeof entry.note !== "string" || entry.note.length > 500 || /[\p{Cc}\p{Cf}]/u.test(entry.note)) {
      throw new Error("Invalid requirement history entry.");
    }
    previous = entry.revision;
    return { row: entry.row, revision: entry.revision, operation: entry.operation as ReviewEvent["operation"],
      note: entry.note, status: entry.status as Assessment };
  });
  return { earlierUnknown: value.earlierUnknown, omitted: value.omitted, entries };
}
