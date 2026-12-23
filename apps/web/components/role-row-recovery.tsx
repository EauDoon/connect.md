"use client";

import { useRef, useState, type ReactNode } from "react";
import type { CaseRecovery } from "@/lib/role-amendment";
import type { CaseRow } from "@/lib/role-case";
import type { ReceiptAudit } from "@/lib/role-reconciliation-audit";
import { validConflictReason } from "@/lib/role-reconciliation-receipt";
import { recoverAuditedRows } from "@/lib/role-row-recovery";
import { Button } from "./ui/button";

type Props = {
  audit: ReceiptAudit; result: CaseRecovery; current: CaseRecovery; incoming: CaseRecovery;
  download: (name: string, data: string, type: string) => void;
};

export function PrivateDisclosure({label, children, onClose}: {label: string; children: ReactNode; onClose?: () => void}) {
  const [open, setOpen] = useState(false);
  return <details onToggle={e => {
    if (e.target !== e.currentTarget) return;
    setOpen(e.currentTarget.open);
    if (!e.currentTarget.open) onClose?.();
  }}>
    <summary className="min-h-11 cursor-pointer">{label}</summary>
    {open && children}
  </details>;
}

export function PrivateRow({label, row}: {label: string; row: CaseRow}) {
  return <div className="rounded border border-white/15 p-2">
    <strong>{label}</strong><p>Assessment · {row.status}</p>
    <p className="break-words">Rationale · {row.rationale || "None"}</p>
    <p>Ordered citations · {row.citations.length}</p>
    <ol>{row.citations.map((c,i) => <li className="break-words" key={i}>
      {c.line === null ? "Unresolved" : "Line " + c.line} · {c.text}
      {c.previous && " · Previously at revision " + c.previous.revision + ", line " + c.previous.line + ", " + c.previous.section}
    </li>)}</ol>
    <p className="break-words">Follow-up · {row.action ? (row.action.done ? "Complete" : "Open") + " · " + row.action.text : "None"}</p>
  </div>;
}

export function RoleRowRecovery({audit, result, current, incoming, download}: Props) {
  const differences = audit.rows.filter(row => !row.matches);
  const [selected, setSelected] = useState<number[]>([]);
  const [reason, setReason] = useState("");
  const [prepared, setPrepared] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  function invalidate() {
    sequence.current++; setPrepared(""); setError(""); setBusy(false);
  }
  function clear() { invalidate(); setReason(""); setSelected([]); }
  async function prepare() {
    invalidate();
    const id = sequence.current;
    setBusy(true);
    try {
      const bytes = await recoverAuditedRows(result, current, incoming, selected, reason);
      if (id === sequence.current) setPrepared(bytes);
    } catch (cause) {
      if (id === sequence.current) setError(cause instanceof Error ? cause.message : "Could not prepare this copy.");
    } finally { if (id === sequence.current) setBusy(false); }
  }
  if (!differences.length) return null;
  if (audit.source !== "same") return <p>Review these rows in the revised source. Row recovery requires the original frozen source revision.</p>;
  const paired = result.reviewed.closed || Boolean(result.previous);
  return <PrivateDisclosure label="Recover selected requirement rows" onClose={clear}>
    <div className="space-y-3">
      <p>Select the complete recorded rows to put in a new private copy. Unselected rows keep their values from the result file.</p>
      <p>{result.reviewed.closed ? "This copy reopens the audited closed result as an amendment. Returning to the previous closeout restores that audited result." :
        paired ? "This copy keeps the open case and its existing previous closeout." : "This copy keeps the open case. The selected file has no previous closeout."}</p>
      {differences.map(row => <div key={row.number} className="rounded border border-white/15 p-2">
        <label><input type="checkbox" checked={selected.includes(row.number)} onChange={e => {
          const checked = e.target.checked; invalidate(); setSelected(prev => checked ? [...prev, row.number].sort((a,b) => a-b) : prev.filter(n => n !== row.number));
        }} /> Recover requirement {row.number}</label>
        <PrivateDisclosure label={"Compare private values for requirement " + row.number}>
          <p className="break-words">{result.reviewed.rows[row.number-1].term} · {result.reviewed.rows[row.number-1].required ? "Required" : "Preferred"}</p>
          <PrivateRow label="Selected result" row={result.reviewed.rows[row.number-1]} />
          <PrivateRow label={"Recorded " + row.choice + " row"} row={(row.choice === "current" ? current : incoming).reviewed.rows[row.number-1]} />
        </PrivateDisclosure>
      </div>)}
      <label className="block">Private recovery reason<input className="mt-1 block w-full rounded border border-white/20 bg-black p-2"
        maxLength={240} value={reason} onChange={e => { invalidate(); setReason(e.target.value); }} /></label>
      <Button variant="secondary" disabled={!selected.length || !validConflictReason(reason) || busy} onClick={() => void prepare()}>Prepare private recovery copy</Button>
      {error && <p role="alert">{error}</p>}
      {prepared && <div className="space-y-2">
        <p role="status">Prepared requirements {selected.join(", ")}. The new private file contains the full frozen source and review notes.</p>
        <Button onClick={() => download(paired ? "recovered-role-amendment.json" : "recovered-role-case.json", prepared, "application/json")}>Download recovered private copy</Button>
      </div>}
    </div>
  </PrivateDisclosure>;
}
