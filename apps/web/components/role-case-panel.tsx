"use client";

import { useMemo, useRef, useState } from "react";
import { LineDiffView } from "@/components/line-diff-view";
import { RoleCloseoutComparison } from "./role-closeout-comparison";
import { useRoleCaseSession } from "./role-case-session";
import { Button } from "@/components/ui/button";
import {
  assess, blockers, CASE_LIMIT, cite, closeCase, compareSource, createCase, finishAction, handoff,
  planAction, refreshSource, reopenCase, restoreCase, uncite, type Assessment, type RoleCase,
} from "@/lib/role-case";

const field = "mt-1 block w-full rounded-md border border-white/20 bg-black p-2 text-white";
function download(name: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Props = { markdown: string; brief: string; onLine: (line: number) => void };
type Edit = (operation: () => RoleCase) => boolean;

function RequirementReview({ c, index, edit, onLine, stale }: {
  c: RoleCase; index: number; edit: Edit; onLine: Props["onLine"]; stale: boolean;
}) {
  const row = c.rows[index];
  const { fields, editFields, clearFields } = useRoleCaseSession();
  const line = fields.line ?? "";
  const rationale = fields.rationale ?? row.rationale;
  const assessment = fields.status ?? row.status;
  const action = fields.action ?? row.action?.text ?? "";
  return <section className="space-y-3 rounded-md border border-white/15 p-3">
    <h4 className="font-semibold">{row.term} · {row.required ? "Required" : "Preferred"} · {row.status}</h4>
    {row.rationale && <p>Recorded rationale · {row.rationale}</p>}
    <ul>{row.citations.map((item, slot) => <li key={slot} className="my-2 break-words">
      {item.line === null ? "Unresolved citation" : stale ? "Baseline line " + item.line :
        <Button variant="ghost" onClick={() => onLine(item.line!)}>View line {item.line}</Button>}
      <blockquote className="border-l-2 pl-2">{item.text}</blockquote>
      {!c.closed && !stale && <Button variant="secondary" onClick={() => edit(() => uncite(c, index, slot))}>Remove citation {slot + 1}</Button>}
    </li>)}</ul>
    {row.action && <p>Follow-up · {row.action.text} · {row.action.done ? "Complete" : "Open"}</p>}
    {!c.closed && !stale && <>
      <label className="block">Body line to cite<input className={field} type="number" min="1" step="1" value={line} onChange={e => editFields({line: e.target.value})} /></label>
      <Button variant="secondary" onClick={() => { if (edit(() => cite(c, index, Number(line)))) clearFields(["line"]); }}>Attach citation</Button>
      <label className="block">Assessment<select className={field} value={assessment} onChange={e => editFields({status: e.target.value as Assessment})}>
        <option value="unreviewed">Unreviewed</option><option value="supported">Supported by evidence</option>
        <option value="gap">Evidence gap</option><option value="waived">Waived with reason</option>
      </select></label>
      <label className="block">Assessment rationale<input className={field} value={rationale} maxLength={500} onChange={e => editFields({rationale: e.target.value})} /></label>
      <Button variant="secondary" onClick={() => { if (edit(() => assess(c, index, assessment, rationale))) clearFields(["status", "rationale"]); }}>Save assessment</Button>
      <label className="block">Follow-up action<input className={field} value={action} maxLength={500} onChange={e => editFields({action: e.target.value})} /></label>
      <Button variant="secondary" onClick={() => { if (edit(() => planAction(c, index, action))) clearFields(["action"]); }}>Set follow-up</Button>
      {row.action && <Button variant="secondary" onClick={() => edit(() => finishAction(c, index, !row.action!.done))}>{row.action.done ? "Reopen follow-up" : "Complete follow-up"}</Button>}
    </>}
  </section>;
}

export default function RoleCasePanel({ brief, markdown, onLine }: Props) {
  const { active: c, commit, install: installSession, name, setName, reason, setReason,
    selected: index, setSelected: setIndex, needsBackup, pending, hasRowEdits, discardPending, markBackupRequested } = useRoleCaseSession();
  const [showDiff, setShowDiff] = useState(false);
  const [candidate, setCandidate] = useState<RoleCase | null>(null);
  const [message, setMessage] = useState("");
  const [epoch, setEpoch] = useState(0);
  const selection = useRef(0);
  const stale = c !== null && markdown !== c.markdown;
  const revision = useMemo(() => {
    if (!c || !stale) return null;
    try { return { counts: compareSource(c, markdown) }; }
    catch (err) { return { error: err instanceof Error ? err.message : "Cannot compare this draft." }; }
  }, [c, stale, markdown]);
  const issues = c ? blockers(c) : [];
  function edit(operation: () => RoleCase) {
    try { commit(operation()); setMessage("Case updated."); return true; }
    catch (err) { setMessage(err instanceof Error ? err.message : "Could not update the case."); return false; }
  }
  function install(next: RoleCase | null) {
    selection.current++;
    installSession(next); setCandidate(null); setEpoch(epoch + 1); setMessage("");
  }
  async function exportDecision(reviewed: RoleCase) {
    try {
      const summary = await handoff(reviewed);
      download("role-decision.json", JSON.stringify(summary, null, 2), "application/json");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not export the decision.");
    }
  }
  async function preview(file?: File) {
    const request = ++selection.current;
    setCandidate(null); setMessage("");
    if (!file) return;
    try {
      if (file.size > CASE_LIMIT) throw new Error("Maximum backup size is 2 MiB.");
      const next = restoreCase(await file.text());
      if (selection.current === request) setCandidate(next);
    } catch (err) {
      if (selection.current === request) setMessage(err instanceof SyntaxError ? "The selected backup contains invalid JSON." : err instanceof Error ? err.message : "Invalid case file.");
    }
  }
  return <section className="mt-4 space-y-3 border-t border-white/15 pt-4">
    <h3 className="font-semibold text-white">Local role case</h3>
    <p>The case stays in this tab as you switch editing modes. Download a private backup to resume after a reload. It includes the complete frozen draft, requirements and saved review notes.</p>
    {!c && <><label className="block">Case name<input className={field} maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
      <Button onClick={() => edit(() => createCase(name, brief, markdown))}>Freeze draft and requirements</Button></>}
    <label className="block">Preview private case backup<input className={field} type="file" accept=".json,application/json" onChange={e => { void preview(e.target.files?.[0]); e.target.value = ""; }} /></label>
    {candidate && <div className="space-y-2"><p>Restore {candidate.name} · {candidate.rows.length} requirements · revision {candidate.revision} · {candidate.closed ? "closed" : "open"}. This replaces the case in memory and keeps the editor draft.</p>
      <Button onClick={() => install(candidate)}>Restore reviewed case</Button>
      <Button variant="secondary" onClick={() => setCandidate(null)}>Cancel restore</Button></div>}
    {c && <>
      <p role="status">{needsBackup ? "Case changes need a private backup." : "This case matches the last requested or restored private backup."}{pending && " Unsubmitted fields stay in this tab. Save or discard pending row edits before closeout. Only recorded case changes enter a backup."}</p>
      {pending && <Button variant="secondary" onClick={() => { if (window.confirm("Discard all unsubmitted role review fields? Recorded case decisions stay in the case.")) discardPending(); }}>Discard unsubmitted fields</Button>}
      <h4 className="text-white">{c.name} · revision {c.revision} · {c.closed ? "Closed" : "Open"}</h4>
      <details><summary className="min-h-11 cursor-pointer">Frozen requirements</summary><pre className="whitespace-pre-wrap break-words">{c.brief}</pre></details>
      {revision && <section className="space-y-2"><strong>Editor differs from the frozen draft.</strong>
        {revision.counts ? <><p>Citations preserved {revision.counts.preserved}, moved {revision.counts.moved}, unresolved {revision.counts.unresolved}. Refreshing requires a new assessment for every row.</p>
          <Button variant="secondary" aria-expanded={showDiff} onClick={() => setShowDiff(!showDiff)}>{showDiff ? "Hide source changes" : "Compare source changes"}</Button>
          {showDiff && <LineDiffView before={c.markdown} after={markdown} label="Role case source changes" beforeTitle="Frozen draft" afterTitle="Editor draft" />}
          {!c.closed && <Button variant="secondary" disabled={pending} onClick={() => edit(() => refreshSource(c, markdown))}>Adopt revised draft</Button>}</> : <p>{revision.error}</p>}
        <Button variant="secondary" onClick={() => download("role-case-source.md", c.markdown, "text/markdown")}>Download frozen source</Button>
      </section>}
      <label className="block">Case requirement<select className={field} value={index} onChange={e => setIndex(Number(e.target.value))}>
        {c.rows.map((row, i) => <option key={i} value={i}>{i + 1}. {row.term} · {row.status}</option>)}</select></label>
      <RequirementReview key={[epoch,index,c.revision,c.rows[index].status,c.closed].join("/")} c={c} index={index} edit={edit} onLine={onLine} stale={stale} />
      {issues.length > 0 && <details><summary className="min-h-11 cursor-pointer">{issues.length} closeout blockers</summary><ul>{issues.map(issue => <li key={issue}>{issue}</li>)}</ul></details>}
      <label className="block">{c.closed ? "Reopening reason" : "Closeout reason"}<input className={field} value={reason} maxLength={500} onChange={e => setReason(e.target.value)} /></label>
      <div className="flex flex-wrap gap-2">
        <Button disabled={hasRowEdits || (!c.closed && (issues.length > 0 || stale))} onClick={() => edit(() => c.closed ? reopenCase(c, reason) : closeCase(c, reason))}>{c.closed ? "Reopen case" : "Close reviewed case"}</Button>
        <Button variant="secondary" onClick={() => { download("private-role-case.json", JSON.stringify(c), "application/json"); markBackupRequested(); }}>Download private case</Button>
        {c.closed && <Button variant="secondary" onClick={() => void exportDecision(c)}>Download decision summary</Button>}
      </div>
      {c.closed && <p>The decision summary identifies requirements by position in the frozen brief and includes SHA-256 fingerprints of the source and brief, assessments, line numbers and follow-up completion.</p>}
      <details><summary className="min-h-11 cursor-pointer">Case history</summary><ol>{c.history.map((item, i) => <li key={i}>Revision {item.revision} · {item.event} {item.reason}</li>)}</ol></details>
      <RoleCloseoutComparison current={c} key={epoch} />
      <Button variant="danger" onClick={() => { if (window.confirm("Discard this role case from memory? Save a private backup first.")) install(null); }}>Discard case</Button>
    </>}
    {message && <p role="status">{message}</p>}
  </section>;
}
