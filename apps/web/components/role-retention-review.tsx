"use client";

import { useRef, useState } from "react";
import type { CaseRecovery } from "@/lib/role-amendment";
import type { ReceiptAudit } from "@/lib/role-reconciliation-audit";
import { validConflictReason } from "@/lib/role-reconciliation-receipt";
import { openRetention, writeRetention, type RetentionChoice, type RetentionContext } from "@/lib/role-retention";
import { PrivateDisclosure, PrivateRow } from "./role-row-recovery";
import { Button } from "./ui/button";

type Props = {
  context: RetentionContext; audit: ReceiptAudit; result: CaseRecovery; current: CaseRecovery; incoming: CaseRecovery;
  download: (name: string, data: string, type: string) => void;
};
type Reviewed = {choices: RetentionChoice[]; bytes: string};

export function RoleRetentionReview({context, audit, result, current, incoming, download}: Props) {
  const [draft, setDraft] = useState<Record<number,string>>({});
  const [saved, setSaved] = useState<Reviewed | null>(null);
  const [preview, setPreview] = useState<Reviewed | null>(null);
  const [adopted, setAdopted] = useState<{ number: number; record: Reviewed } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const differences = audit.rows.filter(r => !r.matches);
  if (!differences.length) return null;
  const choices = differences.filter(r => Object.hasOwn(draft,r.number)).map(r => ({number:r.number,reason:draft[r.number]}));
  const numbers = (list: RetentionChoice[]) => list.map(c => c.number).join(", ") || "None";
  function resetPreview() { sequence.current++; setPreview(null); setAdopted(null); setError(""); setBusy(false); }
  function edit(number: number, value?: string) {
    resetPreview(); setSaved(null);
    setDraft(old => { const next = {...old}; if (value === undefined) delete next[number]; else next[number] = value; return next; });
  }
  async function record() {
    resetPreview();
    const id = sequence.current;
    setBusy(true);
    try {
      const bytes = await writeRetention(context,choices);
      if (id === sequence.current) setSaved({choices,bytes});
    } catch (e) { if (id === sequence.current) setError(e instanceof Error ? e.message : "Could not record choices."); }
    finally { if (id === sequence.current) setBusy(false); }
  }
  async function inspect(file: File) {
    resetPreview();
    const id = sequence.current;
    setBusy(true);
    try {
      const incomingChoices = await openRetention(file,context);
      const bytes = await writeRetention(context,incomingChoices);
      if (id === sequence.current) setPreview({choices:incomingChoices,bytes});
    } catch (e) { if (id === sequence.current) setError(e instanceof Error ? e.message : "Could not read the retention record."); }
    finally { if (id === sequence.current) setBusy(false); }
  }
  return <PrivateDisclosure label="Review differences to keep" onClose={() => {resetPreview(); setSaved(null); setDraft({});}}>
    <div className="space-y-3">
      <p>Choose which differences you intend to keep in this result. The original audit still reports every difference. Download your reasons in a separate private record.</p>
      <label className="block">Private retention record to review<input type="file" accept=".json,application/json"
        className="mt-1 block w-full text-sm" onChange={e => { const f=e.target.files?.[0]; e.target.value=""; if (f) void inspect(f); }} /></label>
      {preview && <div className="space-y-2 rounded border border-white/20 p-2">
        <p>Matching private record. Retained requirements · {numbers(preview.choices)}.</p>
        <p>Only in your current review · {numbers(choices.filter(c => !preview.choices.some(incoming => incoming.number === c.number)))}.</p>
        <ul className="space-y-2">{preview.choices.map(incoming => {
          const local = draft[incoming.number];
          return <li key={incoming.number} className="space-y-1 break-words">
            <p>Requirement {incoming.number} · Incoming reason: {incoming.reason}</p>
            {local === incoming.reason ? <p>This reason already matches your review.</p> : <>
              <p>{local === undefined ? "This requirement is unreviewed here." : "Your current reason: " + (local || "(not entered)")}</p>
              <Button variant="secondary" onClick={() => {
                edit(incoming.number, incoming.reason);
                setAdopted({ number: incoming.number, record: preview });
              }}>Use incoming reason for requirement {incoming.number}</Button>
            </>}
          </li>;
        })}</ul>
        <p>Using this record replaces the choices and reasons in this review.</p>
        <Button onClick={() => {setDraft(Object.fromEntries(preview.choices.map(c => [c.number,c.reason]))); setSaved(preview); resetPreview();}}>Use reviewed retention record</Button>
        <Button variant="ghost" onClick={resetPreview}>Cancel record import</Button>
      </div>}
      {adopted && <div className="space-y-2">
        <p role="status">Used the incoming reason for requirement {adopted.number}. All other choices were kept. Record your choices to save this review.</p>
        <Button variant="ghost" onClick={() => { setPreview(adopted.record); setAdopted(null); }}>Compare this record again</Button>
      </div>}
      {differences.map(row => <div key={row.number} className="space-y-2 rounded border border-white/15 p-2">
        <label><input type="checkbox" checked={Object.hasOwn(draft,row.number)} onChange={e => edit(row.number,e.target.checked ? "" : undefined)} /> Keep difference for requirement {row.number}</label>
        <PrivateDisclosure label={"Inspect difference for requirement " + row.number}>
          <p className="break-words">{result.reviewed.rows[row.number-1].term} · {result.reviewed.rows[row.number-1].required ? "Required" : "Preferred"}</p>
          <PrivateRow label="Value in selected result" row={result.reviewed.rows[row.number-1]} />
          <PrivateRow label={"Recorded " + row.choice + " row"} row={(row.choice === "current" ? current : incoming).reviewed.rows[row.number-1]} />
        </PrivateDisclosure>
        {Object.hasOwn(draft,row.number) && <label className="block">Reason to keep requirement {row.number}
          <input className="mt-1 block w-full rounded border border-white/20 bg-black p-2" value={draft[row.number]}
            maxLength={240} onChange={e => edit(row.number,e.target.value)} /></label>}
      </div>)}
      <Button variant="secondary" disabled={busy || !!preview || choices.some(c => !validConflictReason(c.reason))} onClick={() => void record()}>Record retention choices</Button>
      {error && <p role="alert">{error}</p>}
      {saved && <div className="space-y-2">
        <p role="status">Retained requirements · {numbers(saved.choices)}. Unreviewed differences · {differences.filter(r => !saved.choices.some(c => c.number === r.number)).map(r => r.number).join(", ") || "None"}.</p>
        <p>The private file contains fingerprints, positions and your reasons. Its checksum verifies file contents. It does not establish who made the choices.</p>
        <Button disabled={busy || !!preview} onClick={() => download("private-retention-record.json",saved.bytes,"application/json")}>Download private retention record</Button>
      </div>}
    </div>
  </PrivateDisclosure>;
}
