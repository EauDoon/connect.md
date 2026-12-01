import { expect, it } from "vitest";
import { assess, cite, closeCase, createCase, finishAction, handoff, planAction, refreshSource, reopenCase, type RoleCase } from "../lib/role-case";
import { readPrivateBackup, writePrivateBackup } from "../lib/role-case-backup";
import { readCaseRecovery, writeAmendmentRecovery } from "../lib/role-amendment";
import { applyReconciliation, choicesComplete, compareAmendments, initialChoices, type Choices } from "../lib/role-reconciliation";

function branches() {
  let caseFile = createCase("Private case", "A\nB\nC\nD\nE", "## Work\nEvidence one.\nEvidence two.");
  for (let i=0; i<5; i++) caseFile = assess(cite(caseFile, i, 2), i, "supported", "Baseline " + i);
  const base = closeCase(caseFile, "Closed baseline");
  let current = reopenCase(base, "This review");
  let incoming = reopenCase(base, "Other review");
  current = assess(assess(current,0,"waived","Local rationale"),1,"waived","Local-only judgment");
  incoming = assess(incoming,0,"supported","Different private rationale");
  incoming = finishAction(planAction(incoming,2,"Private follow-up"),2,true);
  current = assess(current,3,"waived","Shared decision");
  incoming = assess(incoming,3,"waived","Shared decision");
  return {base,current,incoming};
}

it("classifies every row relative to the private baseline and applies exact whole-row choices atomically", async () => {
  const {base,current,incoming}=branches();
  const input=await readCaseRecovery(await writeAmendmentRecovery(base,incoming));
  const plan=await compareAmendments(base,current,input);
  expect(plan.rows.map(r=>r.kind)).toEqual(["conflict","current only","incoming only","shared","unchanged"]);
  const defaults=initialChoices(plan);
  expect(defaults).toEqual({3:{choice:"incoming"}});
  expect(() => applyReconciliation(plan, defaults)).toThrow(/every conflict/);
  expect(choicesComplete(plan,{...defaults,1:{choice:"incoming",reason:"  "}})).toBe(false);
  expect(choicesComplete(plan,{...defaults,1:{choice:"incoming",reason:"x".repeat(241)}})).toBe(false);
  const choices: Choices={...defaults,1:{choice:"incoming",reason:"Considered the original evidence."}};
  const next=applyReconciliation(plan,choices);
  expect(next.rows).toEqual([incoming.rows[0],current.rows[1],incoming.rows[2],current.rows[3],current.rows[4]]);
  expect(current.rows[0].status).toBe("waived");
  expect(next.closed).toBe(false); expect(next.history).toBe(current.history);
  expect(next.journal.entries.slice(-2).map(x=>x.row)).toEqual([1,3]);
  expect(next.journal.entries.at(-2)?.note).toContain(choices[1].reason);
  const digest = async (c: RoleCase) => JSON.parse(await writePrivateBackup(c)).backupIntegrity.sha256;
  expect(next.reconciliation).toMatchObject({baseSha256:await digest(base),currentSha256:await digest(current),incomingSha256:await digest(incoming)});
  const saved=await writeAmendmentRecovery(base,next);
  const recovery=await readCaseRecovery(saved);
  expect(await writeAmendmentRecovery(recovery.previous!, recovery.reviewed)).toBe(saved);
  expect(recovery.reviewed).toEqual(next); expect(recovery.previous).toEqual(base);
  const replay=await compareAmendments(base,recovery.reviewed,input);
  expect(replay.alreadyApplied).toBe(true);
  expect(() => applyReconciliation(replay,choices)).toThrow();
  expect((await compareAmendments(base,assess(next,0,"waived","New decision"),input)).alreadyApplied).toBe(false);
  const shared=JSON.stringify(await handoff(closeCase(next,"Accept")));
  for (const secret of ["reconciliation","Considered","Private follow-up","Local-only",next.reconciliation!.baseSha256]) expect(shared).not.toContain(secret);
});

it("lets the owner retain a conflict and decline an incoming-only follow-up", async () => {
  const {base,current,incoming}=branches();
  const plan=await compareAmendments(base,current,await readCaseRecovery(await writeAmendmentRecovery(base,incoming)));
  const next=applyReconciliation(plan,{1:{choice:"current",reason:"Keep local judgment."},3:{choice:"current"}});
  expect(next.rows).toEqual(current.rows);
  expect(next.reconciliation?.selections.map(s=>s.choice)).toEqual(["current","current"]);
  expect(next.journal.entries.length).toBe(current.journal.entries.length+2);
});

it("rejects equal handoffs from different private closeouts, standalone files, and incompatible working sources", async () => {
  const {base,current,incoming}=branches();
  const alternate={...base,rows:base.rows.map((row,i)=>i===0?{...row,rationale:"A different original note"}:row)};
  expect(await handoff(alternate)).toEqual(await handoff(base));
  const wrong=await readCaseRecovery(await writeAmendmentRecovery(alternate,reopenCase(alternate,"Same request")));
  await expect(compareAmendments(base,current,wrong)).rejects.toThrow(/private closeouts differ/);
  await expect(compareAmendments(base,current,await readPrivateBackup(await writePrivateBackup(incoming)))).rejects.toThrow(/amendment recovery/);
  const revised=refreshSource(incoming,incoming.markdown+"\nAnother line.");
  const savedRevised=await writeAmendmentRecovery(base,revised);
  const other=await readCaseRecovery(savedRevised);
  expect(await writeAmendmentRecovery(other.previous!,other.reviewed)).toBe(savedRevised);
  await expect(compareAmendments(base,current,other)).rejects.toThrow(/different frozen source/);
  const restoredText=refreshSource(revised,incoming.markdown);
  await expect(compareAmendments(base,current,await readCaseRecovery(await writeAmendmentRecovery(base,restoredText)))).rejects.toThrow(/revisions/);
  const moved=refreshSource(current,"## Other\nEvidence one.\nEvidence two.");
  const savedUnresolved=await writeAmendmentRecovery(base,moved);
  const unresolved=await readCaseRecovery(savedUnresolved);
  expect(await writeAmendmentRecovery(unresolved.previous!,unresolved.reviewed)).toBe(savedUnresolved);
  await expect(compareAmendments(base,moved,unresolved)).rejects.toThrow(/outstanding citations/);
});

it("treats ordered line changes as decisions and validates persisted receipt bounds", async () => {
  const {base,current,incoming}=branches();
  const left=cite(current,4,3), right=cite(incoming,4,3);
  const reordered={...right,rows:right.rows.map((r,i)=>i===4?{...r,citations:[...r.citations].reverse()}:r)};
  const cmp=await compareAmendments(base,left,await readCaseRecovery(await writeAmendmentRecovery(base,reordered)));
  expect(cmp.rows[4].kind).toBe("conflict");
  const next=applyReconciliation(cmp,{...initialChoices(cmp),1:{choice:"current",reason:"Reviewed."},5:{choice:"incoming",reason:"Chosen order."}});
  const malformed={...next,reconciliation:{...next.reconciliation!,resultRowHashes:["invalid"]}};
  await expect(readPrivateBackup(await writePrivateBackup(malformed))).rejects.toThrow(/Invalid private reconciliation/);
});
