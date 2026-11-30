import { handoff } from "./role-case";
import { type PrivateBackup } from "./role-case-backup";
import { evidenceLines, parseRequirements } from "./role-brief";
import { sourceFingerprint } from "./source-fingerprint";

const HASH = /^[0-9a-f]{64}$/u;
export const SUMMARY_BYTES = 24 * 1024;
export const BRIEF_BYTES = 6000 * 4;
export const SOURCE_BYTES = 128 * 1024;

type DecisionRow = {
  number: number; required: boolean; assessment: "supported" | "gap" | "waived";
  lines: number[]; followUpCompleted: true | null;
};
type Summary = {
  briefSha256: string; sourceSha256: string; revision: number; requirements: DecisionRow[];
};
export type Verification = { heading: string; differences: string[]; detail: string };

function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function integer(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= max;
}

export async function readVerificationFile(file: File, limit: number): Promise<string> {
  if (file.size > limit) throw new Error("The selected file exceeds its size limit.");
  // BOM is source content. Preserve it along with line endings and trailing whitespace.
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(bytes); }
  catch { throw new Error("Select a valid UTF-8 file."); }
}

export function parseSummary(text: string): Summary {
  if (text.length > SUMMARY_BYTES || new TextEncoder().encode(text).length > SUMMARY_BYTES)
    throw new Error("The decision summary exceeds 24 KiB.");
  let data: unknown;
  try { data = JSON.parse(text); }
  catch { throw new Error("Select a decision summary containing valid JSON."); }
  if (!exact(data, ["format", "version", "revision", "briefSha256", "sourceSha256", "requirements"]) ||
      data.format !== "connect.md/role-decision" || data.version !== 2 || !integer(data.revision, 100) ||
      typeof data.briefSha256 !== "string" || !HASH.test(data.briefSha256) ||
      typeof data.sourceSha256 !== "string" || !HASH.test(data.sourceSha256) ||
      !Array.isArray(data.requirements) || !data.requirements.length || data.requirements.length > 40)
    throw new Error("Select a minimized version 2 decision summary.");
  const requirements = data.requirements.map((row: unknown, index): DecisionRow => {
    if (!exact(row, ["number", "required", "assessment", "lines", "followUpCompleted"]) ||
        row.number !== index + 1 || typeof row.required !== "boolean" ||
        (row.assessment !== "supported" && row.assessment !== "gap" && row.assessment !== "waived") ||
        (row.followUpCompleted !== null && row.followUpCompleted !== true) ||
        !Array.isArray(row.lines) || row.lines.length > 4 || !row.lines.every(line => integer(line, SOURCE_BYTES)) ||
        new Set(row.lines).size !== row.lines.length || (row.assessment === "supported" && !row.lines.length) ||
        (row.assessment === "gap" && row.followUpCompleted !== true))
      throw new Error("Invalid closed decision at requirement " + (index + 1) + ".");
    return {number: index + 1, required: row.required, assessment: row.assessment,
      lines: row.lines, followUpCompleted: row.followUpCompleted};
  });
  // JSON.parse keeps the last occurrence of duplicate members. A real summary
  // has exactly six envelope members and five per row; count only JSON syntax.
  const syntax = text.replace(/"(?:[^"\\]|\\.)*"/gu, "");
  if ((syntax.match(/:/gu) ?? []).length !== 6 + 5 * data.requirements.length)
    throw new Error("Unexpected or repeated decision summary fields.");
  return {briefSha256: data.briefSha256, sourceSha256: data.sourceSha256, revision: data.revision, requirements};
}

function compareHashes(summary: Summary, briefSha256: string, sourceSha256: string) {
  const differences = [];
  if (summary.briefSha256 !== briefSha256) differences.push("Frozen requirements fingerprint differs.");
  if (summary.sourceSha256 !== sourceSha256) differences.push("Frozen Markdown fingerprint differs.");
  return differences;
}

export async function verifySources(summary: Summary, brief: string, markdown: string): Promise<Verification> {
  const requirements = parseRequirements(brief);
  const eligible = new Set(evidenceLines(markdown).rows.filter(row => row.text.length <= 500).map(row => row.line));
  const [briefHash, sourceHash] = await Promise.all([sourceFingerprint(brief), sourceFingerprint(markdown)]);
  const differences = compareHashes(summary, briefHash, sourceHash);
  if (requirements.length !== summary.requirements.length) differences.push("Requirement count differs.");
  for (const row of summary.requirements) {
    const expected = requirements[row.number - 1];
    if (expected && expected.required !== row.required) differences.push("Requirement " + row.number + " has a different priority.");
    if (row.lines.some(line => !eligible.has(line))) differences.push("Requirement " + row.number + " cites an ineligible body line.");
  }
  return { heading: differences.length ? "Selected sources differ" : "Source references match", differences,
    detail: "This checks file fingerprints, requirement positions and priorities, and eligible citation lines. The revision, assessments and follow-up decisions require a closed case for comparison." };
}

export async function verifyClosedBackup(summary: Summary, backup: PrivateBackup): Promise<Verification> {
  if (!backup.reviewed.closed) throw new Error("Choose a closed private case backup.");
  const expected = await handoff(backup.reviewed);
  const differences = compareHashes(summary, expected.briefSha256, expected.sourceSha256);
  if (summary.revision !== expected.revision) differences.push("Source revision differs.");
  if (summary.requirements.length !== expected.requirements.length) differences.push("Requirement count differs.");
  for (const row of summary.requirements) {
    const actual = expected.requirements[row.number - 1];
    if (!actual) continue;
    const fields = [];
    if (row.required !== actual.required) fields.push("priority");
    if (row.assessment !== actual.assessment) fields.push("assessment");
    if (row.lines.length !== actual.lines.length || row.lines.some((line, i) => line !== actual.lines[i])) fields.push("citation lines");
    if (row.followUpCompleted !== actual.followUpCompleted) fields.push("follow-up completion");
    if (fields.length) differences.push("Requirement " + row.number + " differs in " + fields.join(", ") + ".");
  }
  return { heading: differences.length ? "Decision differs from the closed case" : "Decision matches the closed case", differences,
    detail: (backup.checked ? "Private backup checksum matched." : "Legacy private backup has no checksum.") +
      " This compares the recorded decision in the selected backup. Authorship and the merits of the assessment require independent review." };
}
