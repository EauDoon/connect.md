import { describe, expect, it } from "vitest";
import { assess, cite, closeCase, createCase, finishAction, planAction, refreshSource, reopenCase } from "../lib/role-case";
import { compareCloseout, readCloseout } from "../lib/role-closeout-comparison";

const brief = "! private-analysis | analytics\n? coaching";
const source = "## Work\nPrivate report 1\nPrivate report 2";

function closed() {
  let c = createCase("Private search", brief, source);
  c = cite(cite(c, 0, 2), 0, 3);
  c = assess(c, 0, "supported", "Private rationale");
  c = assess(c, 1, "gap", "Private gap");
  c = finishAction(planAction(c, 1, "Private action"), 1, true);
  return closeCase(c, "Private closeout");
}

describe("local closeout comparison", () => {
  it("compares a closed backup to the active case without changing either", () => {
    const reference = closed();
    let c = reopenCase(reference, "Further review");
    c = refreshSource(c, "## Work\nBackground\nPrivate report 1\nPrivate report 2");
    c = assess(c, 0, "supported", "Private revised rationale");
    c = assess(c, 1, "waived", "Private revised rationale");
    c = planAction(c, 1, "Private revised action");
    const original = JSON.stringify([reference, c]);
    const comparison = compareCloseout(readCloseout(JSON.stringify(reference), c), c);
    expect(JSON.stringify([reference, c])).toBe(original);
    expect(comparison).toMatchObject({referenceRevision: 1, currentRevision: 2, currentClosed: false, sameSource: false, total: 2});
    expect(comparison.changes[0]).toMatchObject({number: 1, required: true, evidence: true, rationale: true, assessment: false, followUp: false, before: {lines: [2, 3]}, after: {lines: [3, 4]}});
    expect(comparison.changes[1]).toMatchObject({number: 2, required: false, evidence: false, rationale: true, assessment: true, followUp: true, actionText: true, before: {status: "gap", action: "complete"}, after: {status: "waived", action: "open"}});
    expect(JSON.stringify(comparison)).not.toMatch(/private|analytics|coaching/i);
  });

  it("rejects open cases, damaged backups, incompatible frozen briefs and decision summaries", () => {
    const reference = closed();
    const raw = JSON.stringify(reference);
    const current = createCase("Other case", brief + "\n", source);
    expect(() => readCloseout(raw, current)).toThrow(/frozen briefs differ/);
    expect(() => compareCloseout(reference, current)).toThrow();
    expect(() => readCloseout(JSON.stringify(reopenCase(reference, "Review again")), reference)).toThrow(/after closing/);
    expect(() => readCloseout(raw.replace("Private report 1", "Changed body"), reference)).toThrow(/Citation disagrees/);
    expect(() => readCloseout('{"version":2,"format":"connect.md/role-decision"}', reference)).toThrow(/backup/);
    expect(() => readCloseout("Private content", reference)).toThrow("The selected backup contains invalid JSON.");
    expect(() => readCloseout("x".repeat(2 * 1024 * 1024 + 1), reference)).toThrow(/2 MiB/);
  });

  it("handles identical decisions, reordered citations, changed closure reasons, and source-only changes", () => {
    const reference = closed();
    const current = closeCase(reopenCase(reference, "Review again"), "Another private reason");
    expect(compareCloseout(reference, current)).toMatchObject({closedReasonChanged: true, sameSource: true, changes: []});
    const reordered = {...reference, rows: reference.rows.map(row => ({...row, citations: [...row.citations].reverse()}))};
    expect(compareCloseout(readCloseout(JSON.stringify(reordered), reference), reference).changes).toEqual([]);
    const sourceOnly = {...reference, markdown: reference.markdown + "\nUncited content"};
    expect(compareCloseout(readCloseout(JSON.stringify(sourceOnly), reference), reference)).toMatchObject({sameSource: false, changes: []});
  });

  it("detects an excerpt change at the same line numbers and private action edits at fixed completion state", () => {
    const reference = closed();
    const alternate = JSON.stringify(reference).replaceAll("Private report 1", "Different report").replaceAll("Private action", "New private action");
    const changes = compareCloseout(readCloseout(alternate, reference), reference).changes;
    expect(changes[0]).toMatchObject({number: 1, evidence: true, before: {lines: [2, 3]}, after: {lines: [2, 3]}});
    expect(changes[1]).toMatchObject({number: 2, followUp: true, actionText: true, before: {action: "complete"}, after: {action: "complete"}});
  });
});
