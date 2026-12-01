"use client";

import { useMemo, useState } from "react";
import { evidenceLines, headingLabel } from "@/lib/role-brief";
import { LineDiffView } from "@/components/line-diff-view";
import { CloseoutChanges, RoleCloseoutComparison } from "./role-closeout-comparison";
import { useRoleCaseSession } from "./role-case-session";
import { RoleDecisionVerification } from "./role-decision-verification";
import { RoleReconciliationAudit } from "./role-reconciliation-audit";
import { amendmentImpact, writeAmendmentRecovery } from "@/lib/role-amendment";
import { LastReconciliation, ReconcileAmendment } from "./reconcile-amendment";
import { RoleCaseImport } from "./role-case-import";
import { writePrivateBackup } from "@/lib/role-case-backup";
import { Button } from "@/components/ui/button";
import {
  assess, blockers, cite, closeCase, createCase, finishAction, handoff,
  planAction, refreshSource, reopenCase, resolveCitation, reviewSource, shortSection, uncite, type Assessment, type Citation, type RoleCase,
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

function CitationDecision({ c, index, citation, slot, body, edit }: {
  c: RoleCase; index: number; citation: Citation; slot: number;
  body: ReturnType<typeof evidenceLines>["rows"]; edit: Edit;
}) {
  const {fields, editFields, clearFields} = useRoleCaseSession();
  const draft = fields.resolution;
  const prior = citation.previous;
  const active = draft?.citation === citation;
  if (!active || !draft) return <div>
    <p>{prior ? `Last attached in revision ${prior.revision}, line ${prior.line} · ${prior.section}` : "The earlier backup did not record this citation’s location."}</p>
    <Button variant="secondary" disabled={!!draft} onClick={() => editFields({resolution: {citation, line: "", reason: ""}})}>Review unresolved citation {slot + 1}</Button>
  </div>;
  const matches = body.filter(row => row.text === citation.text);
  const target = body.find(row => row.line === Number(draft.line));
  const used = !!target && c.rows[index].citations.some(item => item.line === target.line);
  const decide = (line: number | null) => {
    if (edit(() => resolveCitation(c, index, slot, line, draft.reason))) clearFields(["resolution"]);
  };
  return <fieldset className="my-3 space-y-2 rounded-md border border-white/20 p-3">
    <legend>Citation {slot + 1} decision</legend>
    <p>{prior ? `Last attached in revision ${prior.revision}, line ${prior.line} · ${prior.section}` : "Earlier location unavailable."}</p>
    <p>{matches.length ? `This revision contains ${matches.length} exact excerpt matches.` : "No current body line matches the earlier excerpt."} Choose a current line or dismiss the citation.</p>
    {matches.length > 0 && <ul>{matches.slice(0, 4).map(row => <li key={row.line}>
      <Button variant="ghost" onClick={() => editFields({resolution: {...draft, line: String(row.line)}})}>Select line {row.line} · {shortSection(row.context)}</Button>
    </li>)}</ul>}
    {matches.length > 4 && <p>First four matches shown. Enter another body line below.</p>}
    <label className="block">Replacement body line<input className={field} type="number" min="1" step="1" value={draft.line} onChange={e => editFields({resolution: {...draft, line: e.target.value}})} /></label>
    {draft.line && (target ? <div><p>Selected line {target.line} · {headingLabel(target.context)}</p>
      <blockquote className="break-words border-l-2 pl-2">{target.text}</blockquote>
      {used && <p>This line is already cited for this requirement.</p>}
      {target.text.length > 500 && <p>Choose a line of at most 500 characters.</p>}</div> : <p>Choose a current body line.</p>)}
    <label className="block">Citation decision reason<input className={field} value={draft.reason} maxLength={180} onChange={e => editFields({resolution: {...draft, reason: e.target.value}})} /></label>
    <div className="flex flex-wrap gap-2">
      <Button disabled={!target || used || target.text.length > 500 || !draft.reason.trim()} onClick={() => decide(Number(draft.line))}>Reattach selected line</Button>
      <Button variant="secondary" disabled={!draft.reason.trim()} onClick={() => decide(null)}>Dismiss unresolved citation</Button>
      <Button variant="secondary" onClick={() => clearFields(["resolution"])}>Cancel citation decision</Button>
    </div>
  </fieldset>;
}

function RequirementReview({ c, index, edit, onLine, stale }: {
  c: RoleCase; index: number; edit: Edit; onLine: Props["onLine"]; stale: boolean;
}) {
  const row = c.rows[index];
  const body = useMemo(() => evidenceLines(c.markdown).rows, [c.markdown]);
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
      {!c.closed && !stale && (item.line === null
        ? <CitationDecision c={c} index={index} citation={item} slot={slot} body={body} edit={edit} />
        : <Button variant="secondary" onClick={() => edit(() => uncite(c, index, slot))}>Remove citation {slot + 1}</Button>)}
    </li>)}</ul>
    {row.action && <p>Follow-up · {row.action.text} · {row.action.done ? "Complete" : "Open"}</p>}
    <details><summary className="min-h-11 cursor-pointer">Requirement history</summary>
      {c.journal.earlierUnknown && <p>This case predates requirement history. Earlier edits are unavailable.</p>}
      {c.journal.omitted > 0 && <p>{c.journal.omitted} older events across the case have rolled off the 100-event history.</p>}
      {c.journal.entries.some(entry => entry.row === index + 1) ?
        <ol>{c.journal.entries.filter(entry => entry.row === index + 1).map((entry, n) => <li key={n} className="break-words">Revision {entry.revision} · {entry.operation} · {entry.status}{entry.note && " · " + entry.note}</li>)}</ol> :
        <p>No retained events for this requirement.</p>}
    </details>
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
  const { active: c, previousCloseout, commit, install: installSession, name, setName, reason, setReason,
    selected: index, setSelected: setIndex, needsBackup, pending, hasRowEdits, discardPending, markBackupRequested } = useRoleCaseSession();
  const [showAmendment, setShowAmendment] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [message, setMessage] = useState("");
  const [epoch, setEpoch] = useState(0);
  const stale = c !== null && markdown !== c.markdown;
  const revision = useMemo(() => {
    if (!c || !stale) return null;
    try { return reviewSource(c, markdown); }
    catch (err) { return { counts: null, issues: [], error: err instanceof Error ? err.message : "Cannot compare this draft." }; }
  }, [c, stale, markdown]);
  const issues = c ? blockers(c) : [];
  const impact = previousCloseout && c ? amendmentImpact(previousCloseout, c) : null;
  function edit(operation: () => RoleCase) {
    try { commit(operation()); setMessage("Case updated."); return true; }
    catch (err) { setMessage(err instanceof Error ? err.message : "Could not update the case."); return false; }
  }
  function install(next: RoleCase | null, previous?: RoleCase) {
    setShowAmendment(false); installSession(next, previous); setEpoch(epoch + 1); setMessage("");
  }
  async function exportDecision(reviewed: RoleCase) {
    try {
      const summary = await handoff(reviewed);
      download("role-decision.json", JSON.stringify(summary, null, 2), "application/json");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not export the decision.");
    }
  }
  async function exportBackup(reviewed: RoleCase, previous = false) {
    try {
      const text = await writePrivateBackup(reviewed);
      download(previous ? "previous-private-closeout.json" : "private-role-case.json", text, "application/json");
      if (!previousCloseout) markBackupRequested(reviewed);
    } catch (err) { setMessage(err instanceof Error ? err.message : "Could not create backup."); }
  }
  async function exportRecovery(reviewed: RoleCase, previous: RoleCase) {
    try {
      const file = await writeAmendmentRecovery(previous, reviewed);
      download("private-role-amendment.json", file, "application/json");
      markBackupRequested(reviewed);
    } catch (err) { setMessage(err instanceof Error ? err.message : "Could not create amendment recovery."); }
  }
  return <section className="mt-4 space-y-3 border-t border-white/15 pt-4">
    <h3 className="font-semibold text-white">Local role case</h3>
    <p>The case stays in this tab as you switch editing modes. Download a private backup to resume after a reload. It includes the complete frozen draft, requirements and saved review notes.</p>
    {!c && <><label className="block">Case name<input className={field} maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
      <Button onClick={() => edit(() => createCase(name, brief, markdown))}>Freeze draft and requirements</Button></>}
    <RoleCaseImport key={epoch} install={install} />
    <RoleDecisionVerification />
    <RoleReconciliationAudit key={"receipt-audit-" + epoch} download={download} />
    {c && <>
      <p role="status">{needsBackup ? (previousCloseout ? "Download amendment recovery to save both cases." : "Case changes need a private backup.") : "This case matches the last requested or restored private backup."}{pending && " Unsubmitted fields stay in this tab. Save or discard pending row edits before closeout. Only recorded case changes enter a backup."}</p>
      {pending && <Button variant="secondary" onClick={() => { if (window.confirm("Discard all unsubmitted role review fields? Recorded case decisions stay in the case.")) discardPending(); }}>Discard unsubmitted fields</Button>}
      <h4 className="text-white">{c.name} · revision {c.revision} · {c.closed ? "Closed" : "Open"}</h4>
      {previousCloseout && impact && <section className="space-y-2 rounded-md border border-white/15 p-3">
        <h4 className="font-semibold text-white">Proposed amendment</h4>
        <p>Closing the reviewed case accepts the working decision. Returning restores the previous closeout and discards this amendment. The editor draft stays in place.</p>
        <p>{impact.rows.length || impact.sourceChanged || impact.revisionChanged
          ? "Recorded fields differ from the previous decision summary."
          : "Recorded fields match the previous decision summary."}
          {impact.rows.length > 0 && " Changed requirement positions: " + impact.rows.join(", ") + "."}
          {impact.sourceChanged && " The frozen source fingerprint will change."}
          {impact.revisionChanged && " The source revision will change."}
        </p>
        <details open={showAmendment} onToggle={event => setShowAmendment(event.currentTarget.open)}>
          <summary className="min-h-11 cursor-pointer">Review amendment changes</summary>
          {showAmendment && <CloseoutChanges reference={previousCloseout} current={c} />}
        </details>
        <ReconcileAmendment previous={previousCloseout} current={c} />
        <p>A private case download saves the working case alone. Amendment recovery saves both cases and their recorded notes. Save pending fields first to include them.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void exportRecovery(c, previousCloseout)}>Download amendment recovery</Button>
          <Button variant="secondary" onClick={() => void exportBackup(previousCloseout, true)}>Download previous closeout</Button>
          <Button variant="danger" onClick={() => {
            if (window.confirm("Discard this amendment and its pending fields, and return to the previous closed case?")) {
              setShowAmendment(false); edit(() => previousCloseout);
            }
          }}>Return to previous closeout</Button>
        </div>
      </section>}
      <details><summary className="min-h-11 cursor-pointer">Frozen requirements</summary><pre className="whitespace-pre-wrap break-words">{c.brief}</pre></details>
      {revision && <section className="space-y-2"><strong>Editor differs from the frozen draft.</strong>
        {revision.counts ? <><p>Citations preserved {revision.counts.preserved}, moved {revision.counts.moved}, unresolved {revision.counts.unresolved}. Refreshing requires a new assessment for every row.</p>
          {revision.issues.length > 0 && <details>
            <summary className="min-h-11 cursor-pointer">Review affected citations ({revision.issues.length})</summary>
            <ul className="space-y-3">{revision.issues.map(issue => <li key={issue.requirement + "/" + issue.slot}>
              <p>Requirement {issue.requirement}, citation {issue.slot} · {issue.problem}</p>
              <blockquote className="break-words border-l-2 pl-2">{issue.text}</blockquote>
              {issue.previous && <p>Earlier line {issue.previous.line} · {issue.previous.section}</p>}
              {issue.candidates.map(match => <p key={match.line}>Revised line {match.line} · {match.section}</p>)}
              {issue.total > issue.candidates.length && <p>{issue.total - issue.candidates.length} more exact matches.</p>}
            </li>)}</ul>
          </details>}
          <Button variant="secondary" aria-expanded={showDiff} onClick={() => setShowDiff(!showDiff)}>{showDiff ? "Hide source changes" : "Compare source changes"}</Button>
          {showDiff && <LineDiffView before={c.markdown} after={markdown} label="Role case source changes" beforeTitle="Frozen draft" afterTitle="Editor draft" />}
          {!c.closed && <Button variant="secondary" disabled={pending} onClick={() => edit(() => refreshSource(c, markdown))}>Adopt revised draft</Button>}</> : <p>{revision.error}</p>}
      </section>}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => download("role-requirements.txt", c.brief, "text/plain")}>Download frozen requirements</Button>
        <Button variant="secondary" onClick={() => download("role-case-source.md", c.markdown, "text/markdown")}>Download frozen source</Button>
      </div>
      <label className="block">Case requirement<select className={field} value={index} onChange={e => setIndex(Number(e.target.value))}>
        {c.rows.map((row, i) => <option key={i} value={i}>{i + 1}. {row.term} · {row.status}</option>)}</select></label>
      <RequirementReview key={[epoch,index,c.revision,c.rows[index].status,c.closed].join("/")} c={c} index={index} edit={edit} onLine={onLine} stale={stale} />
      {issues.length > 0 && <details><summary className="min-h-11 cursor-pointer">{issues.length} closeout blockers</summary><ul>{issues.map(issue => <li key={issue}>{issue}</li>)}</ul></details>}
      <label className="block">{c.closed ? "Reopening reason" : "Closeout reason"}<input className={field} value={reason} maxLength={500} onChange={e => setReason(e.target.value)} /></label>
      <div className="flex flex-wrap gap-2">
        <Button disabled={hasRowEdits || (!c.closed && (issues.length > 0 || stale))} onClick={() => edit(() => c.closed ? reopenCase(c, reason) : closeCase(c, reason))}>{c.closed ? "Reopen case" : "Close reviewed case"}</Button>
        <Button variant="secondary" onClick={() => void exportBackup(c)}>Download private case</Button>
        {c.closed && <Button variant="secondary" onClick={() => void exportDecision(c)}>Download decision summary</Button>}
      </div>
      {c.closed && <p>The decision summary identifies requirements by position in the frozen brief and includes SHA-256 fingerprints of the source and brief, assessments, line numbers and follow-up completion.</p>}
      <details><summary className="min-h-11 cursor-pointer">Case history</summary><ol>{c.history.map((item, i) => <li key={i}>Revision {item.revision} · {item.event} {item.reason}</li>)}</ol></details>
      {c.reconciliation && <LastReconciliation receipt={c.reconciliation} />}
      <RoleCloseoutComparison current={c} key={epoch} />
      <Button variant="danger" onClick={() => { if (window.confirm("Discard this role case from memory? Save a private backup first.")) install(null); }}>Discard case</Button>
    </>}
    {message && <p role="status">{message}</p>}
  </section>;
}
