"use client";

import { useRef, useState } from "react";
import { openCaseRecovery, type CaseRecovery } from "@/lib/role-amendment";
import type { ReceiptAudit } from "@/lib/role-reconciliation-audit";
import { auditWithRetention, type RetentionContext } from "@/lib/role-retention";
import { RoleRetentionReview } from "./role-retention-review";
import { Button } from "./ui/button";
import { RoleRowRecovery } from "./role-row-recovery";

const inputs = {
  result: "Reconciled result file",
  current: "Original current amendment file",
  incoming: "Original incoming amendment file",
} as const;
type Slot = keyof typeof inputs;

async function readFile(file: File, slot: Slot) {
  try { return await openCaseRecovery(file); }
  catch (cause) { throw new Error(inputs[slot] + " · " + (cause instanceof Error ? cause.message : "Unable to read this file.")); }
}

export function RoleReconciliationAudit({download}: {download: (name: string, data: string, type: string) => void}) {
  const [files, setFiles] = useState<Partial<Record<Slot, File>>>({});
  const [epoch, setEpoch] = useState(0);
  const [report, setReport] = useState<(ReceiptAudit & {context: RetentionContext; result: CaseRecovery; current: CaseRecovery; incoming: CaseRecovery}) | null>(null);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const request = useRef(0);
  function invalidate() {
    request.current++;
    setReport(null); setError(""); setChecking(false);
  }
  function clear() {
    invalidate(); setFiles({}); setEpoch(value => value + 1);
  }
  async function check() {
    const {result, current, incoming} = files;
    if (!result || !current || !incoming) return;
    invalidate();
    const sequence = request.current;
    setChecking(true);
    try {
      const [out, a, b] = await Promise.all([readFile(result, "result"), readFile(current, "current"), readFile(incoming, "incoming")]);
      const {audit, context} = await auditWithRetention(out, a, b);
      if (sequence === request.current) setReport({...audit, context, result:out, current:a, incoming:b});
    } catch (cause) {
      if (sequence === request.current) setError(cause instanceof Error ? cause.message : "Could not audit the selected files.");
    } finally {
      if (sequence === request.current) setChecking(false);
    }
  }
  const changed = report?.rows.filter(row => !row.matches).map(row => row.number) ?? [];
  return <details onToggle={event => { if (!event.currentTarget.open) clear(); }}>
    <summary className="min-h-11 cursor-pointer">Audit a private reconciliation receipt</summary>
    <div className="space-y-3" key={epoch}>
      <p>Choose the result case or its recovery file and the two amendment recovery files used for the original decision. These files are read locally. The audit leaves the active case and editor as they are.</p>
      {(Object.keys(inputs) as Slot[]).map(slot => <label className="block" key={slot}>{inputs[slot]}
        <input className="mt-1 block w-full text-sm" type="file" accept=".json,application/json" onChange={event => {
          const file = event.target.files?.[0]; invalidate(); setFiles(prev => ({...prev, [slot]:file}));
        }} />
      </label>)}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={checking || !files.result || !files.current || !files.incoming}
          onClick={() => void check()}>Audit selected files</Button>
        <Button variant="ghost" onClick={clear}>Clear audit files</Button>
      </div>
      {checking && <p role="status">Checking the private receipt…</p>}
      {error && <p role="alert">{error}</p>}
      {report && <section role="status" className="space-y-2">
        <h4 className="font-semibold text-white">Original files support the recorded row choices.</h4>
        <p>{changed.length ? "Selected result differs at requirements " + changed.join(", ") + "." : "All selected result rows match the recorded choices."}</p>
        <p>{report.source === "same" ? "The frozen source and revision match the original amendments." :
          "The selected result records a later source revision. Its frozen text " + (report.sourceTextMatches ? "matches" : "differs from") + " the original source."}</p>
        <p>Matching retained choice events · {report.retainedChoices} of {report.totalChoices}.
          {report.retainedChoices < report.totalChoices && " The available history cannot corroborate every original choice event."}</p>
        <ol>{report.rows.map(row => <li key={row.number}>Requirement {row.number} · {row.kind} · {row.choice} row · {row.matches ? "matches" : "differs"}</li>)}</ol>
        <p>These checks compare file contents. Authorship, timing and the merits of the decision require separate evidence.</p>
      </section>}
      {report && <RoleRowRecovery audit={report} result={report.result} current={report.current} incoming={report.incoming} download={download} />}
      {report && <RoleRetentionReview audit={report} context={report.context} result={report.result} current={report.current} incoming={report.incoming} download={download} />}
    </div>
  </details>;
}
