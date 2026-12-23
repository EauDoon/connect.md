import { CASE_LIMIT, restoreCase, type RoleCase } from "./role-case";
import { sourceFingerprint } from "./source-fingerprint";

export type PrivateBackup = { reviewed: RoleCase; checked: boolean };

// JSON scalars, arrays in original order, and object keys in UTF-16 sort order.
// Limit recursion before traversing any user-provided object tree.
function canonical(value: unknown, depth = 0): string {
  if (depth > 16) throw new Error("Backup nesting exceeds the supported case format.");
  if (Array.isArray(value)) return "[" + value.map(item => canonical(item, depth + 1)).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return "{" + Object.keys(obj).sort().map(k => JSON.stringify(k) + ":" + canonical(obj[k], depth + 1)).join(",") + "}";
  }
  return JSON.stringify(value);
}

export function privateCaseFingerprint(c: RoleCase) {
  return sourceFingerprint(canonical(c));
}

function serializeBackup(c: RoleCase, sha256: string): string {
  const text = JSON.stringify({ ...c, backupIntegrity: { format: "connect.md/role-case-checksum-v1", sha256 } });
  if (new TextEncoder().encode(text).length > CASE_LIMIT) throw new Error("Maximum backup size is 2 MiB.");
  return text;
}

export function ensurePrivateBackupFits(c: RoleCase) {
  serializeBackup(c, "0".repeat(64));
}

export async function writePrivateBackup(c: RoleCase): Promise<string> {
  return serializeBackup(c, await privateCaseFingerprint(c));
}

export async function readPrivateBackup(text: string): Promise<PrivateBackup> {
  // restoreCase enforces the byte limit and validates the source and all rows.
  let reviewed: RoleCase;
  try { reviewed = restoreCase(text); }
  catch (err) {
    if (err instanceof SyntaxError) throw new Error("The selected backup contains invalid JSON.");
    throw err;
  }
  const data = JSON.parse(text) as Record<string, unknown>;
  if (!Object.hasOwn(data, "backupIntegrity")) {
    if (Object.hasOwn(data, "journal")) throw new Error("Incomplete private backup. The requirement history is present but the checksum is missing.");
    return { reviewed, checked: false };
  }
  if (!Object.hasOwn(data, "journal")) throw new Error("Incomplete private backup. The requirement history is missing.");
  const integrity = data.backupIntegrity;
  if (!integrity || typeof integrity !== "object" || !("format" in integrity) || integrity.format !== "connect.md/role-case-checksum-v1" ||
    !("sha256" in integrity) || typeof integrity.sha256 !== "string" || !/^[a-f0-9]{64}$/u.test(integrity.sha256)) {
    throw new Error("Invalid private backup checksum.");
  }
  delete data.backupIntegrity;
  if (await sourceFingerprint(canonical(data)) !== integrity.sha256) throw new Error("Private backup checksum mismatch. Select the original file.");
  return { reviewed, checked: true };
}

export async function openPrivateBackup(file: File): Promise<PrivateBackup> {
  if (file.size > CASE_LIMIT) throw new Error("Maximum backup size is 2 MiB.");
  const bytes = await file.arrayBuffer();
  let text: string;
  try { text = new TextDecoder("utf-8", {fatal: true}).decode(bytes); }
  catch { throw new Error("The backup must be valid UTF-8 JSON."); }
  return readPrivateBackup(text);
}
