"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useRoleCaseSession } from "./role-case-session";
import { Button } from "@/components/ui/button";
import { reviewRole, roleReceipt, type RoleReport } from "@/lib/role-brief";

const RoleCasePanel = dynamic(() => import("./role-case-panel"));

type Saved = { markdown: string; brief: string; scope: string | null; report: RoleReport };
export function RoleBriefReview({ markdown, onLine }: { markdown: string; onLine: (line: number) => void }) {
  const { active, visible: caseVisible, setVisible: setCaseVisible, brief, setBrief } = useRoleCaseSession();
  const [expanded, setExpanded] = useState(Boolean(active));
  const [saved, setSaved] = useState<Saved | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const current = saved && saved.markdown === markdown && saved.brief === brief ? saved : null;
  function run(scope: string | null) {
    try { setSaved({ markdown, brief, scope, report: reviewRole(markdown, brief, scope) }); setError(""); }
    catch (err) { setSaved(null); setError(err instanceof Error ? err.message : "Could not review this draft."); }
  }
  function download() {
    if (!current) return;
    const url = URL.createObjectURL(new Blob([roleReceipt(current.report, current.scope)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url; link.download = "role-evidence.json"; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <details open={expanded} onToggle={event => setExpanded(event.currentTarget.open)} id="role-case-review" className="rounded-2xl border border-white/10 p-4 text-sm text-mist">
    <summary className="min-h-11 cursor-pointer font-semibold text-white">Compare a role brief with this draft</summary>
    <p className="my-3">Look for exact phrases in the body, without uploading either document. A mention is not proof of experience. A missing phrase is not a missing skill.</p>
    <label className="block">Requirements, one per line. Start preferred items with ? and separate alternate phrases with |.
      <textarea className="mt-2 block w-full rounded-md bg-black/40 p-2 text-white" rows={4} maxLength={6000} placeholder={"SQL | structured query language\n? stakeholder research"} value={brief} onChange={e => {setBrief(e.target.value); setError("");}} /></label>
    <div className="my-3 flex flex-wrap gap-2"><Button variant="secondary" onClick={() => run(null)}>Review role evidence</Button>
    {brief && <Button variant="secondary" onClick={() => { setSaved(null); setBrief(""); setError(""); setFilter("all"); }}>Clear role brief</Button>}</div>
    {error && <p role="alert">{error}</p>}
    {saved && !current && <p role="status">Inputs changed. Run the review again before using its line references.</p>}
    {current && <div>
      <p role="status">Required phrases mentioned: {current.report.coverage.requiredFound}/{current.report.coverage.required}. Preferred: {current.report.coverage.preferredFound}/{current.report.coverage.preferred}.</p>
      <div className="my-3 flex flex-wrap gap-3">
        <label><span id="role-section-label">Section</span> <select aria-labelledby="role-section-label" className="bg-black p-1" value={current.scope === null ? "" : current.scope} onChange={e => run(e.target.value || null)}>
          <option value="">All body sections</option>{current.report.sections.map(name => <option key={name}>{name}</option>)}</select></label>
        <label><span id="role-show-label">Show</span> <select aria-labelledby="role-show-label" className="bg-black p-1" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">All requirements</option><option value="missing">Missing mentions</option><option value="found">With evidence</option><option value="required">Required only</option></select></label>
      </div>
      <ul className="space-y-3">{current.report.findings.filter(f => filter === "all" || (filter === "missing" ? !f.lines : filter === "found" ? !!f.lines : f.required)).map(f =>
        <li key={f.term}><strong className="text-white">{f.term}</strong> · {f.required ? "Required" : "Preferred"} · {f.lines ? `${f.lines} matching line(s)` : "No literal mention"}
          {f.lines > 0 && <details><summary className="min-h-11 cursor-pointer">Read evidence ({f.evidence.length} shown)</summary><ul>{f.evidence.map(e =>
            <li key={e.line}><button type="button" className="min-h-11 text-acid underline" onClick={() => onLine(e.line)}>Line {e.line}: {e.section}</button> · {e.alias}<p className="break-words">{e.excerpt}</p></li>)}</ul></details>}</li>)}</ul>
      <Button className="mt-3" variant="secondary" onClick={download}>Download evidence index</Button>
      <p className="mt-2">JSON includes requirement labels, counts, and up to eight line references per row. It omits draft excerpts. Check the labels before sharing.</p>
    </div>}
    {caseVisible ? <RoleCasePanel brief={brief} markdown={markdown} onLine={onLine} /> :
      <Button className="mt-3" variant="secondary" onClick={() => setCaseVisible(true)}>Open role case workspace</Button>}
  </details>;
}
