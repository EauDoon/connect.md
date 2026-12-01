import type { CaseRecovery } from "./role-amendment";
import { privateCaseFingerprint } from "./role-case-backup";
import { reconciliationRowHash } from "./role-reconciliation";
import { auditReconciliation } from "./role-reconciliation-audit";
import { validConflictReason } from "./role-reconciliation-receipt";
import { sourceFingerprint } from "./source-fingerprint";

const format = "connect.md/private-retention";
export const RETENTION_LIMIT = 64 * 1024;
export type RetentionChoice = { number: number; reason: string };
export type RetentionContext = {
  resultSha256: string; previousSha256: string | null;
  baseSha256: string; currentSha256: string; incomingSha256: string;
  differences: {number: number; recordedSha256: string; resultSha256: string}[];
};

export async function auditWithRetention(result: CaseRecovery, current: CaseRecovery, incoming: CaseRecovery) {
  const audit = await auditReconciliation(result, current, incoming);
  const receipt = result.reviewed.reconciliation!;
  const [resultSha256, previousSha256, differences] = await Promise.all([
    privateCaseFingerprint(result.reviewed), result.previous ? privateCaseFingerprint(result.previous) : null,
    Promise.all(audit.rows.filter(row => !row.matches).map(async ({number}) => ({
      number, recordedSha256:receipt.resultRowHashes[number - 1], resultSha256:await reconciliationRowHash(result.reviewed.rows[number - 1]),
    }))),
  ]);
  const context: RetentionContext = {resultSha256, previousSha256, baseSha256:receipt.baseSha256,
    currentSha256:receipt.currentSha256, incomingSha256:receipt.incomingSha256, differences};
  return {audit, context};
}

export async function retentionContext(result: CaseRecovery, current: CaseRecovery, incoming: CaseRecovery) {
  return (await auditWithRetention(result, current, incoming)).context;
}

function bindings(c: RetentionContext) {
  return [c.resultSha256, c.previousSha256, c.baseSha256, c.currentSha256, c.incomingSha256];
}

export async function writeRetention(context: RetentionContext, choices: RetentionChoice[]) {
  const seen = new Set<number>();
  const rows = [...choices].sort((a,b) => a.number - b.number).map(({number, reason}) => {
    const diff = context.differences.find(r => r.number === number);
    if (!diff || seen.has(number)) throw new Error("Each retained requirement must be a distinct audited difference.");
    if (!validConflictReason(reason)) throw new Error("Enter a printable private reason of 1–240 characters for each retained requirement.");
    seen.add(number);
    return [number, diff.recordedSha256, diff.resultSha256, reason.trim()];
  });
  const payload = [format, 1, bindings(context), rows];
  return JSON.stringify([...payload, await sourceFingerprint(JSON.stringify(payload))]);
}

export async function readRetention(text: string, context: RetentionContext): Promise<RetentionChoice[]> {
  if (text.length > RETENTION_LIMIT || new TextEncoder().encode(text).length > RETENTION_LIMIT)
    throw new Error("Maximum private retention record size is 64 KiB.");
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("The private retention record contains invalid JSON."); }
  const invalid = () => new Error("Invalid private retention record.");
  if (!Array.isArray(data) || data.length !== 5 || data[0] !== format || data[1] !== 1) throw invalid();
  const [, , ids, rows, checksum] = data;
  const digest = (x: unknown) => typeof x === "string" && /^[a-f0-9]{64}$/u.test(x);
  if (!Array.isArray(ids) || ids.length !== 5 || !ids.every((v,i) => digest(v) || (i === 1 && v === null)) ||
      !Array.isArray(rows) || rows.length > 40 || !digest(checksum)) throw invalid();
  let previous = 0;
  const choices = rows.map((row: unknown): RetentionChoice => {
    if (!Array.isArray(row) || row.length !== 4) throw invalid();
    const [number, before, after, reason] = row;
    if (!Number.isSafeInteger(number) || number <= previous || number > 40 || !digest(before) || !digest(after) ||
        !validConflictReason(reason) || reason !== reason.trim()) throw invalid();
    previous = number;
    return {number, reason};
  });
  if (await sourceFingerprint(JSON.stringify(data.slice(0,4))) !== checksum)
    throw new Error("Private retention record checksum mismatch.");
  if (!ids.every((id,i) => id === bindings(context)[i]))
    throw new Error("This retention record belongs to different audited files.");
  for (const [number, before, after] of rows) {
    const row = context.differences.find(d => d.number === number);
    if (!row || row.recordedSha256 !== before || row.resultSha256 !== after)
      throw new Error("The retained row does not agree with the audited difference.");
  }
  return choices;
}

export async function openRetention(file: File, context: RetentionContext) {
  if (file.size > RETENTION_LIMIT) throw new Error("Maximum private retention record size is 64 KiB.");
  const bytes = await file.arrayBuffer();
  let text;
  try { text = new TextDecoder("utf-8",{fatal:true}).decode(bytes); } catch { throw new Error("The retention record must be valid UTF-8."); }
  return readRetention(text,context);
}
