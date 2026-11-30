"use client";

import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CASE_LIMIT, type RoleCase } from "@/lib/role-case";
import { compareCloseout, readCloseout } from "@/lib/role-closeout-comparison";

function lineList(lines: (number | null)[]) {
  return lines.length ? lines.map(line => line ?? "unresolved").join(", ") : "none";
}

export function RoleCloseoutComparison({ current }: { current: RoleCase }) {
  const [reference, setReference] = useState<RoleCase | null>(null);
  const [error, setError] = useState("");
  const selection = useRef(0);
  const comparison = useMemo(() => reference && compareCloseout(reference, current), [reference, current]);

  function clear() {
    selection.current++;
    setReference(null);
    setError("");
  }

  async function load(file: File) {
    clear();
    const request = selection.current;
    try {
      if (file.size > CASE_LIMIT) throw new Error("Maximum backup size is 2 MiB.");
      const text = await file.text();
      if (request === selection.current) setReference(readCloseout(text, current));
    } catch (cause) {
      if (request === selection.current) setError(cause instanceof Error ? cause.message : "Could not read the closeout.");
    }
  }

  return <details>
    <summary className="min-h-11 cursor-pointer">Compare a prior closeout</summary>
    <div className="space-y-3">
      <p>Select a closed private backup with the same frozen brief. You choose the reference. Its revision number records source changes within that file and cannot establish which case came first.</p>
      <label className="block">Closed case backup to compare
        <input className="mt-1 block w-full text-sm" type="file" accept=".json,application/json" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void load(file);
        }} />
      </label>
      {error && <p role="alert">{error}</p>}
      {comparison && <>
        <p role="status">{comparison.changes.length} of {comparison.total} requirements changed. Frozen source {comparison.sameSource ? "matches exactly" : "differs"}.</p>
        <p>Reference revision {comparison.referenceRevision} was closed. Current revision {comparison.currentRevision} is {comparison.currentClosed ? "closed" : "open"}.</p>
        {comparison.closedReasonChanged && <p>Closeout reason changed.</p>}
        <ol className="space-y-2">{comparison.changes.map(change => <li key={change.number} className="rounded-md border border-white/15 p-3">
          <strong>Requirement {change.number} · {change.required ? "Required" : "Preferred"}</strong>
          {change.assessment && <p>Assessment changed from {change.before.status} to {change.after.status}.</p>}
          {change.rationale && <p>Assessment rationale changed.</p>}
          {change.evidence && <p>Cited evidence changed. Reference lines {lineList(change.before.lines)}. Current lines {lineList(change.after.lines)}.</p>}
          {change.followUp && <p>Follow-up changed. Reference {change.before.action}. Current {change.after.action}.{change.actionText && " Action text changed."}</p>}
        </li>)}</ol>
        <p>Line numbers refer to each case’s frozen source. The comparison stays in this view and leaves both cases intact.</p>
        <Button variant="secondary" onClick={clear}>Clear closeout comparison</Button>
      </>}
    </div>
  </details>;
}
