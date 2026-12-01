import { CASE_LIMIT, decisionRows, type RoleCase } from "./role-case";
import { readPrivateBackup, writePrivateBackup, type PrivateBackup } from "./role-case-backup";
import { sourceFingerprint } from "./source-fingerprint";

const FORMAT = "connect.md/role-amendment";
export const AMENDMENT_LIMIT = 9 * 1024 * 1024;
export type CaseRecovery = PrivateBackup & { previous?: RoleCase };

export function amendmentImpact(previous: RoleCase, working: RoleCase) {
  // Use the same ordered projection as the actual export. Private reasons and
  // review journal entries never contribute to the minimized decision.
  const prior = decisionRows(previous);
  const rows = decisionRows(working).filter((row, i) => JSON.stringify(row) !== JSON.stringify(prior[i]));
  return { rows: rows.map(row => row.number), sourceChanged: previous.markdown !== working.markdown,
    revisionChanged: previous.revision !== working.revision };
}

function checkPair(previous: RoleCase, working: RoleCase) {
  const prefix = previous.history.length;
  const after = working.history.slice(prefix);
  if (!previous.closed || working.closed || previous.name !== working.name || previous.brief !== working.brief ||
      !previous.history.every((e, i) => {
        const w = working.history[i];
        return w && w.event === e.event && w.revision === e.revision && w.reason === e.reason;
      }) || after[0]?.event !== "reopened" || after.slice(1).some(e => e.event !== "refreshed") ||
      (previous.revision === working.revision && previous.markdown !== working.markdown))
    throw new Error("The working case does not continue the selected closeout.");

  const before = previous.journal;
  const current = working.journal;
  const lost = current.omitted - before.omitted;
  if (before.earlierUnknown !== current.earlierUnknown || lost < 0 ||
      (current.omitted < Number.MAX_SAFE_INTEGER && before.entries.slice(lost).some((entry, i) => {
        const other = current.entries[i];
        return !other || other.row !== entry.row || other.revision !== entry.revision ||
          other.operation !== entry.operation || other.note !== entry.note || other.status !== entry.status;
      })))
    throw new Error("The retained requirement histories disagree.");
}

export async function writeAmendmentRecovery(previous: RoleCase, working: RoleCase) {
  checkPair(previous, working);
  const [previousBackup, workingBackup] = await Promise.all([writePrivateBackup(previous), writePrivateBackup(working)]);
  const pairSha256 = await sourceFingerprint(JSON.stringify([previousBackup, workingBackup]));
  return JSON.stringify({format: FORMAT, version: 1, previousBackup, workingBackup, pairSha256});
}

// The envelope contains five scalar members. Reject duplicates even when a
// JSON parser would discard their earlier values. Embedded backups are strings.
function envelopeMemberCount(json: string) {
  let count = 0, quoted = false;
  for (let i = 0; i < json.length; i++) {
    const char = json[i];
    if (quoted && char === "\\") i++;
    else if (char === '"') quoted = !quoted;
    else if (!quoted && char === ":") count++;
  }
  return count;
}

export async function readCaseRecovery(text: string): Promise<CaseRecovery> {
  if (text.length > AMENDMENT_LIMIT || new TextEncoder().encode(text).length > AMENDMENT_LIMIT)
    throw new Error("Maximum amendment recovery size is 9 MiB.");
  let data: unknown;
  try { data = JSON.parse(text); }
  catch { throw new Error("The selected backup contains invalid JSON."); }
  if (!data || typeof data !== "object" || !("format" in data) || data.format !== FORMAT) {
    if (data && typeof data === "object" && ("previousBackup" in data || "workingBackup" in data || "pairSha256" in data))
      throw new Error("Invalid amendment recovery format.");
    return readPrivateBackup(text);
  }
  const record = data as Record<string, unknown>;
  if (record.version !== 1 || Object.keys(record).length !== 5 || envelopeMemberCount(text) !== 5 ||
      typeof record.previousBackup !== "string" || typeof record.workingBackup !== "string" ||
      typeof record.pairSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(record.pairSha256))
    throw new Error("Invalid amendment recovery file.");
  const {previousBackup, workingBackup} = record;
  if (previousBackup.length > CASE_LIMIT || workingBackup.length > CASE_LIMIT)
    throw new Error("Each case in an amendment recovery file must fit within 2 MiB.");
  const expected = await sourceFingerprint(JSON.stringify([previousBackup, workingBackup]));
  if (expected !== record.pairSha256) throw new Error("Amendment recovery checksum mismatch.");
  const [previous, working] = await Promise.all([readPrivateBackup(previousBackup), readPrivateBackup(workingBackup)]);
  if (!previous.checked || !working.checked) throw new Error("Both cases in an amendment recovery file need checksums.");
  checkPair(previous.reviewed, working.reviewed);
  return {...working, previous: previous.reviewed};
}

export async function openCaseRecovery(file: File): Promise<CaseRecovery> {
  if (file.size > AMENDMENT_LIMIT) throw new Error("Maximum amendment recovery size is 9 MiB.");
  const bytes = await file.arrayBuffer();
  let text: string;
  try { text = new TextDecoder("utf-8", {fatal: true}).decode(bytes); }
  catch { throw new Error("The backup must be valid UTF-8 JSON."); }
  return readCaseRecovery(text);
}
