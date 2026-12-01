export type RowChoice = "current" | "incoming";
export type Selection = { number: number; choice: RowChoice; conflict: boolean; reason: string };
export type ReconciliationReceipt = {
  version: 1; baseSha256: string; currentSha256: string; incomingSha256: string; revision: number;
  resultRowHashes: string[]; selections: Selection[];
};

const digest = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);
export function validConflictReason(value: unknown): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= 240 && !/[\p{Cc}\p{Cf}]/u.test(value);
}

export function readReconciliationReceipt(raw: unknown, rowCount: number, revision: number): ReconciliationReceipt {
  const invalid = () => new Error("Invalid private reconciliation receipt.");
  if (!raw || typeof raw !== "object") throw invalid();
  const data = raw as Record<string, unknown>;
  if (data.version !== 1 || !digest(data.baseSha256) || !digest(data.currentSha256) || !digest(data.incomingSha256) ||
      typeof data.revision !== "number" || !Number.isSafeInteger(data.revision) || data.revision < 1 || data.revision > revision ||
      !Array.isArray(data.resultRowHashes) || data.resultRowHashes.length !== rowCount || !data.resultRowHashes.every(digest) ||
      !Array.isArray(data.selections) || !data.selections.length || data.selections.length > rowCount) throw invalid();
  let last = 0;
  const selections = data.selections.map((item: unknown): Selection => {
    if (!item || typeof item !== "object") throw invalid();
    const choice = item as Record<string, unknown>;
    if (typeof choice.number !== "number" || !Number.isSafeInteger(choice.number) || choice.number <= last || choice.number > rowCount ||
        (choice.choice !== "incoming" && choice.choice !== "current") || typeof choice.conflict !== "boolean" ||
        typeof choice.reason !== "string" || (choice.conflict ? !validConflictReason(choice.reason) : choice.reason !== "")) throw invalid();
    last = choice.number;
    return {number: choice.number, choice: choice.choice, conflict: choice.conflict, reason: choice.reason};
  });
  return {version: 1, baseSha256: data.baseSha256, currentSha256: data.currentSha256, incomingSha256: data.incomingSha256, revision: data.revision,
    resultRowHashes: data.resultRowHashes, selections};
}
