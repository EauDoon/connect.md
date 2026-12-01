"use client";

import { useRef, useState } from "react";
import { useDraft } from "./draft-provider";
import { useRoleCaseSession } from "./role-case-session";
import { Button } from "./ui/button";
import { openCaseRecovery, type CaseRecovery } from "@/lib/role-amendment";
import type { CaseRow, RoleCase } from "@/lib/role-case";
import { applyReconciliation, choiceRows, choicesComplete, compareAmendments, initialChoices, type Choices, type Reconciliation } from "@/lib/role-reconciliation";
import type { RowChoice } from "@/lib/role-reconciliation-receipt";

const field = "mt-1 block w-full rounded-md border border-white/20 bg-black p-2";

function RowFacts({name, row}: {name: string; row: CaseRow}) {
  return <div className="rounded-md border border-white/15 p-2">
    <strong>{name}</strong>
    <p>Assessment · {row.status}</p>
    <p className="break-words">Rationale · {row.rationale || "None recorded"}</p>
    <p>Cited lines · {row.citations.map(c => c.line).join(", ") || "None"}</p>
    <p className="break-words">Follow-up · {row.action ? (row.action.done ? "Complete" : "Open") + " · " + row.action.text : "None"}</p>
  </div>;
}

type Snapshot = { plan: Reconciliation; token: object; editorRevision: number; candidate: CaseRecovery };

export function ReconcileAmendment({previous, current}: {previous: RoleCase; current: RoleCase}) {
  const {reviewToken, pending, commit} = useRoleCaseSession();
  const {revision} = useDraft();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [answers, setAnswers] = useState<Choices>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const sequence = useRef(0);

  function clear() {
    sequence.current++;
    setSnapshot(null); setAnswers({}); setError(""); setMessage(""); setLoading(false);
  }
  async function preview(input: File | CaseRecovery) {
    clear();
    const id = sequence.current;
    setLoading(true);
    try {
      const candidate = input instanceof File ? await openCaseRecovery(input) : input;
      const plan = await compareAmendments(previous, current, candidate);
      if (sequence.current !== id) return;
      setSnapshot({plan, token:reviewToken, editorRevision:revision, candidate});
      setAnswers(initialChoices(plan));
    } catch (cause) {
      if (sequence.current === id) setError(cause instanceof Error ? cause.message : "Could not compare the amendments.");
    } finally {
      if (sequence.current === id) setLoading(false);
    }
  }
  const plan = snapshot?.plan;
  const stale = !!snapshot && (snapshot.token !== reviewToken || snapshot.editorRevision !== revision);
  function apply() {
    if (!plan || pending || stale) return;
    try {
      const next = applyReconciliation(plan, answers);
      commit(next); clear(); setMessage("Reconciliation applied. The working case is still open.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not apply the reconciliation."); }
  }
  const count = (kind: string) => plan?.rows.filter(r => r.kind === kind).length;
  return <details>
    <summary className="min-h-11 cursor-pointer">Reconcile another amendment</summary>
    <div className="space-y-3">
      <p>Choose an amendment recovery file from the same private closeout. Compare complete requirement rows before applying any changes.</p>
      <label className="block">Incoming amendment recovery file
        <input className="mt-1 block w-full text-sm" type="file" accept=".json,application/json" onChange={e => {
          const f = e.target.files?.[0]; e.target.value = ""; if (f) void preview(f);
        }} />
      </label>
      {loading && <p role="status">Comparing private amendments…</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {snapshot && plan && <>
        {stale ? <>
          <p role="status">The current case or editor changed after comparison. Review the comparison again.</p>
          <Button variant="secondary" onClick={() => void preview(snapshot.candidate)}>Review comparison again</Button>
        </> : plan.alreadyApplied ? <>
          <p role="status">This incoming amendment was already reconciled with the current rows.</p>
          {choiceRows(plan).length > 0 && <Button variant="secondary" onClick={() => {
            const reconsider = {...plan, alreadyApplied: false};
            setSnapshot({...snapshot, plan: reconsider}); setAnswers(initialChoices(reconsider));
          }}>Reconsider row choices</Button>}
        </> : <>
          <p role="status">Current-only rows {count("current only")}. Incoming-only rows {count("incoming only")}. Shared changes {count("shared")}. Conflicts {count("conflict")}. Unchanged rows {count("unchanged")}.</p>
          <p>Current-only and shared changes stay in place. Choose a complete row for each conflict. Applying keeps your frozen source, lifecycle and editor draft.</p>
          <ol className="space-y-3">{plan.rows.filter(row => row.kind !== "unchanged").map(row => {
            const n = row.number, answer = answers[n];
            return <li key={n} className="space-y-2 rounded-md border border-white/15 p-3">
              <strong>Requirement {n} · {row.current.term} · {row.kind}</strong>
              <details><summary className="min-h-11 cursor-pointer">Compare private details for requirement {n}</summary>
                <div className="space-y-2"><RowFacts name="Previous closeout" row={row.base} />
                  <RowFacts name="Current amendment" row={row.current} /><RowFacts name="Incoming amendment" row={row.incoming} /></div>
              </details>
              {(row.kind === "incoming only" || row.kind === "conflict") && <label className="block">Decision for requirement {n}
                <select className={field} aria-label={"Decision for requirement " + n} value={answer?.choice ?? ""} onChange={e => {
                  const choice = e.target.value as RowChoice | "";
                  setAnswers(old => ({...old, [n]: {...old[n], choice: choice || undefined}}));
                }}>
                  {row.kind === "conflict" && <option value="">Choose a row</option>}
                  <option value="current">Keep current row</option><option value="incoming">Use incoming row</option>
                </select></label>}
              {row.kind === "conflict" && <label className="block">Reason for requirement {n}
                <input className={field} maxLength={240} value={answer?.reason ?? ""} onChange={e => {
                  const reason = e.target.value; setAnswers(old => ({...old, [n]: {...old[n], reason}}));
                }} /></label>}
            </li>;
          })}</ol>
          {!choiceRows(plan).length && <p>No incoming or conflicting rows require a decision.</p>}
        </>}
        {pending && <p>Save or discard pending case fields before applying a reconciliation.</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={stale || pending || !choicesComplete(plan, answers)} onClick={apply}>Apply reconciliation</Button>
          <Button variant="ghost" onClick={clear}>Cancel reconciliation</Button>
        </div>
      </>}
    </div>
  </details>;
}

export function LastReconciliation({receipt}: {receipt: NonNullable<RoleCase["reconciliation"]>}) {
  return <details>
    <summary className="min-h-11 cursor-pointer">Last private reconciliation</summary>
    <p>Recorded at source revision {receipt.revision}. Later case edits can change these rows.</p>
    <p className="break-all">Previous closeout SHA-256 · {receipt.baseSha256}</p>
    <p className="break-all">Current working case at comparison SHA-256 · {receipt.currentSha256}</p>
    <p className="break-all">Incoming working case SHA-256 · {receipt.incomingSha256}</p>
    <ul>{receipt.selections.map(s => <li key={s.number} className="break-words">
      Requirement {s.number} · {s.choice} row{s.conflict ? " · conflict" : " · incoming-only change"}{s.reason && " · " + s.reason}
    </li>)}</ul>
  </details>;
}
