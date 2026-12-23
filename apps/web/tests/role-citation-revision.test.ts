import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { assess, blockers, cite, closeCase, compareSource, createCase, handoff, refreshSource,
  reopenCase, resolveCitation, restoreCase, reviewSource } from "../lib/role-case";
import { readPrivateBackup, writePrivateBackup } from "../lib/role-case-backup";
import { compareCloseout } from "../lib/role-closeout-comparison";

const quote = "Owned the ledger cutover.";
const work = "## Operations\n### Notes\n" + quote;
const answer = "## Interview question\n### Notes\n" + quote;
function initial(source = work, line = 3) {
  const c = cite(createCase("Ledger", "Ownership", source), 0, line);
  return assess(c, 0, "supported", "Accountable for this work");
}

it.each([
  ["same-path move", work, work.replace("### Notes", "### Notes\nExtra context"), 3, 4],
  ["changed parent", work, answer, 3, null],
  ["different heading level", work, work.replace("### Notes", "#### Notes"), 3, null],
  ["copy to other section", work, "## Operations\nChanged.\n## Example\n" + quote, 3, null],
  ["changed wording", work, work.replace("Owned", "Observed"), 3, null],
  ["multiple new copies", work, work + "\n" + quote, 3, null],
  ["multiple old copies", work + "\n" + quote, work, 3, null],
  ["fenced-only match", work, "## Operations\n### Notes\n~~~\n" + quote + "\n~~~", 3, null],
  ["repeated full path", work, work + "\n## Operations\n### Notes\nOther", 3, null],
  ["repeated parent only", work, work + "\n## Operations\nDifferent", 3, null],
  ["opening text vs heading named Opening", quote, "## Opening\n" + quote, 1, null],
] as const)("%s follows the declared attribution rule", (_title, old, revised, line, result) => {
  const original = initial(old, line);
  const next = refreshSource(original, revised);
  expect(next.rows[0].citations[0].line).toBe(result);
  expect(next.rows[0].status).toBe("unreviewed");
  expect(compareSource(original, revised).unresolved).toBe(Number(result === null));
  if (result === null) expect(() => closeCase(next, "Ready")).toThrow(/blockers/);
});

it("keeps the old location through backup and later refresh, then records the owner's chosen line", async () => {
  const ref = closeCase(initial(), "Checked");
  const changed = refreshSource(reopenCase(ref, "Recheck"), answer);
  const issue = reviewSource(ref, answer).issues[0];
  expect(issue.previous).toEqual({revision:1, line:3, section:"Operations › Notes"});
  expect(issue.candidates).toEqual([{line:3, section:"Interview question › Notes"}]);
  const reloaded = (await readPrivateBackup(await writePrivateBackup(changed))).reviewed;
  const later = refreshSource(reloaded, answer + "\n## Live delivery\nTransferred twenty cases.");
  expect(later.rows[0].citations[0].previous).toEqual(issue.previous);
  expect(() => resolveCitation(later, 0, 0, 3, "")).toThrow(/reason/);
  expect(() => resolveCitation(later, 0, 0, 4, "Heading")).toThrow(/body line/);
  const replaced = resolveCitation(later, 0, 0, 5, "Reviewed the live assignment");
  expect(replaced.rows[0].citations).toEqual([{line:5, text:"Transferred twenty cases."}]);
  expect(replaced.journal.entries.at(-1)?.note).toContain("Reviewed the live assignment");
  expect(() => resolveCitation(replaced, 0, 0, 3, "Again")).toThrow(/unresolved/);
  const closed = closeCase(assess(replaced, 0, "supported", "Reviewed"), "Ready");
  expect((await readPrivateBackup(await writePrivateBackup(closed))).reviewed).toEqual(closed);
  expect(JSON.stringify(await handoff(closed))).not.toMatch(/Operations|Live delivery|assignment|Transferred/);
});

it("requires independent decisions for duplicate citations and checks historical locations on import", () => {
  const source = quote + "\n" + quote;
  const prior = cite(initial(source, 1), 0, 2);
  let c = refreshSource(prior, quote);
  expect(c.rows[0].citations.map(citation => citation.line)).toEqual([null, null]);
  const broken = JSON.parse(JSON.stringify(c));
  broken.rows[0].citations[0].previous.revision = c.revision;
  expect(() => restoreCase(JSON.stringify(broken))).toThrow(/prior citation/);
  c = resolveCitation(c, 0, 0, 1, "First attribution confirmed");
  expect(() => resolveCitation(c, 0, 1, 1, "Reuse")).toThrow(/already cited/);
  c = resolveCitation(c, 0, 1, null, "Second attribution withdrawn");
  expect(c.rows[0].citations).toHaveLength(1);
  expect(c.journal.entries.at(-1)?.note).toContain("Second attribution withdrawn");
  expect(blockers(c)).toEqual(["Ownership needs assessment"]);
});

it("distinguishes altered attribution from identical coordinates and discloses repeated-path uncertainty", () => {
  const ref = closeCase(initial(), "Ready");
  const changed = refreshSource(reopenCase(ref, "New evidence"), answer);
  let chosen = resolveCitation(changed, 0, 0, 3, "Manually checked this employer change");
  chosen = closeCase(assess(chosen, 0, "supported", "Accountable for this work"), "Ready");
  expect(compareCloseout(ref, chosen).changes[0]).toMatchObject({changed: true, evidence: true, uncertain: false});
  const repeated = closeCase(initial(work + "\n## Operations\n### Notes\nOther"), "Ready");
  const moved = closeCase(initial(work + "\n## Operations\n### Notes\nUpdated"), "Ready");
  expect(compareCloseout(repeated, repeated).changes).toEqual([]);
  expect(compareCloseout(repeated, moved).changes[0]).toMatchObject({changed:false, uncertain:true});
});

it("restores the downloadable round-three archive and requests fresh attribution after revision", async () => {
  const raw = readFileSync(new URL("./fixtures/role-case-v2-before-attribution.json", import.meta.url), "utf8");
  const prior = await readPrivateBackup(raw);
  expect(prior.checked).toBe(true);
  const next = refreshSource(reopenCase(prior.reviewed, "Verify"), prior.reviewed.markdown.replace("Delivered at Harbor", "Sample interview prompt"));
  expect(next.rows[0].citations[0]).toMatchObject({line:null, previous:{line:3, section:"Delivered at Harbor › Notes"}});
});
