import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { assess, blockers, cite, closeCase, compareSource, createCase, finishAction, handoff, planAction, refreshSource, reopenCase, restoreCase, uncite } from "../lib/role-case";

const md = "---\nname: private metadata\n---\n## Work\nBuilt five reports.\n\n```\nSQL snippet\n```";
const brief = "! analysis\n? training";
const start = () => createCase("private search", brief, md);
const roundtrip = (c: ReturnType<typeof start>) => restoreCase(JSON.stringify(c));

it("freezes inputs and supports a contextual body citation without a literal keyword", () => {
  const c = start();
  expect(c.rows[0].required).toBe(true);
  expect(c.rows[1].required).toBe(false);
  for (const line of [0, 2, 4, 6, 8, 100, 1.5]) expect(() => cite(c, 0, line)).toThrow();
  const cited = cite(c, 0, 5);
  expect(() => cite(cited, 0, 5)).toThrow();
  expect(() => assess(c, 0, "supported", "guess")).toThrow();
  expect(() => assess(cited, 0, "supported", "")).toThrow();
  expect(assess(cited, 0, "supported", "Counts delivered work").rows[0].status).toBe("supported");
  expect(c.rows[0].citations).toEqual([]);
});

it("reviews gaps, blocks unfinished actions, closes, exports a minimal handoff and reopens", async () => {
  let c = assess(cite(start(), 0, 5), 0, "supported", "private rationale");
  c = assess(c, 1, "gap", "Gap stays visible");
  expect(blockers(c)).toEqual(["training needs a gap follow-up"]);
  c = planAction(c, 1, "private action");
  expect(() => closeCase(c, "ok")).toThrow();
  c = finishAction(c, 1, true);
  c = closeCase(c, "private decision");
  const fingerprint = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
  const receipt = await handoff(c);
  expect(await handoff(roundtrip(c))).toEqual(receipt);
  expect(receipt).toEqual({briefSha256: fingerprint(brief), sourceSha256: fingerprint(md), format: "connect.md/role-decision", version: 2, revision: 1, requirements: [
    {number: 1, required: true, assessment: "supported", lines: [5], followUpCompleted: null},
    {number: 2, required: false, assessment: "gap", lines: [], followUpCompleted: true},
  ]});
  expect(roundtrip(c)).toEqual(c);
  expect(() => planAction(c, 1, "new")).toThrow();
  expect(() => reopenCase(c, " ")).toThrow();
  c = reopenCase(c, "Review new evidence");
  await expect(handoff(c)).rejects.toThrow();
  expect(c.history.map(e => e.event)).toEqual(["opened", "closed", "reopened"]);
  expect(roundtrip(c)).toEqual(c);
});

it("previews and rebases unique anchors, resetting assessments on adoption", () => {
  let c = assess(cite(start(), 0, 5), 0, "supported", "Relevant");
  expect(compareSource(c, md + "\nOther")).toEqual({preserved: 1, moved: 0, unresolved: 0});
  const moved = md.replace("## Work", "## Work\nNew paragraph.");
  expect(compareSource(c, moved)).toEqual({preserved: 0, moved: 1, unresolved: 0});
  c = refreshSource(c, moved);
  expect(c.rows[0].citations[0].line).toBe(6);
  expect(c.rows[0].status).toBe("unreviewed");
  expect(c.revision).toBe(2);
  c = refreshSource(c, moved.replace("Built five reports.", "Built six reports."));
  expect(c.rows[0].citations[0].line).toBeNull();
  expect(uncite(c, 0, 0).rows[0].citations).toHaveLength(0);
  expect(roundtrip(c)).toEqual(c);
});

it("keeps both duplicate-to-unique and unique-to-duplicate transitions unresolved", () => {
  let c = createCase("review", "review", "evidence\nevidence");
  c = cite(cite(c, 0, 1), 0, 2);
  c = refreshSource(c, "evidence");
  expect(c.rows[0].citations.map(x => x.line)).toEqual([null, null]);
  expect(roundtrip(c)).toEqual(c);
  c = refreshSource(c, "evidence\nother");
  expect(c.rows[0].citations.every(x => x.line === null)).toBe(true);
  expect(compareSource(cite(start(), 0, 5), md + "\nBuilt five reports.").unresolved).toBe(1);
});

it("rejects damaged backups, unsupported formats, over-limit inputs and fabricated closeout", async () => {
  const c = cite(start(), 0, 5);
  for (const patch of [{version: 1}, {revision: 3}, {closed: true}, {history: []},
    {rows: []}, {markdown: "Other"}, {history: [...c.history, {event: "closed", reason: "closed", revision: 1}], closed: true},
    {rows: [{...c.rows[0], term: "fake"}, c.rows[1]]}]) {
    expect(() => restoreCase(JSON.stringify({...c, ...patch}))).toThrow();
  }
  expect(() => restoreCase(" ".repeat(2097153))).toThrow(/2 MiB/);
  expect(() => createCase("role", "A\nＡ", md)).toThrow();
  expect(() => createCase("role","A","---\nsecret")).toThrow();
  expect(() => restoreCase("{")).toThrow();
  expect(() => cite(createCase("role", "A", "a".repeat(501)),0,1)).toThrow();
  await expect(handoff(c)).rejects.toThrow();
  expect(() => refreshSource(c, md)).toThrow();
});

it("binds the decision to exact source and brief bytes", async () => {
  const decide = async (brief: string, source: string) =>
    handoff(closeCase(assess(createCase("case", brief, source), 0, "waived", "Accepted"), "Reviewed"));
  const a = await decide("SQL", "work");
  const b = await decide("SQL ", "work\n");
  expect(a.briefSha256).not.toBe(b.briefSha256);
  expect(a.sourceSha256).not.toBe(b.sourceSha256);
});
