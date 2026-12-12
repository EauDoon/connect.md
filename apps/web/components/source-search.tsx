"use client";

import React, { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { LineDiffView } from "@/components/line-diff-view";
import { findSourceMatches, replaceSourceMatches } from "@/lib/source-search";

export function SourceSearch({ markdown, onChange, onSelect }: { markdown: string; onChange: (value: string) => void; onSelect: (start: number, end: number) => void }) {
  const [bodyOnly, setBodyOnly] = useState(false);
  const [frontmatterOnly, setFrontmatterOnly] = useState(false);
  const [matchCase, setMatchCase] = useState(true);
  const [wholeWord, setWholeWord] = useState(false);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [index, setIndex] = useState(-1);
  const [preview, setPreview] = useState<{ before: string; after: string; settings: string; target: number | "all" } | null>(null);
  const settings = JSON.stringify([query, replacement, matchCase, wholeWord, bodyOnly, frontmatterOnly]);
  const [message, setMessage] = useState("");
  const search = useMemo(() => {
    try { return { ...findSourceMatches(markdown, query, { matchCase, wholeWord, bodyOnly, frontmatterOnly }), error: "" }; }
    catch (error) { return { matches: [], limited: false, error: error instanceof Error ? error.message : "Search unavailable." }; }
  }, [markdown, query, matchCase, wholeWord, bodyOnly, frontmatterOnly]);
  const selected = Math.min(index, search.matches.length - 1);
  const matchChanged = preview !== null && preview.target !== "all" && preview.target !== selected;
  const stale = preview !== null && (preview.before !== markdown || preview.settings !== settings || matchChanged);
  function navigate(direction: number) {
    if (!search.matches.length) return;
    const next = selected < 0 ? (direction > 0 ? 0 : search.matches.length - 1) : (selected + direction + search.matches.length) % search.matches.length;
    setIndex(next); onSelect(search.matches[next], search.matches[next] + query.length);
  }
  function replace(target: number | "all") {
    try {
      const after = replaceSourceMatches(markdown, query, replacement, target, { matchCase, wholeWord, bodyOnly, frontmatterOnly });
      setPreview({ before: markdown, after, settings, target }); setMessage("");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Replacement failed; the draft was kept."); }
  }
  return <details className="mb-4 border-b border-white/10 pb-3">
    <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-white">Find and replace source text</summary>
    <p className="text-xs leading-5 text-mist">Literal text with optional case and word matching. Whole-source searches include frontmatter. Selecting a match opens the plain-text editor; no regular expressions are used.</p>
    <fieldset className="mt-2 flex flex-wrap gap-3 text-xs text-mist">
      <legend>Match options</legend>
      <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" checked={matchCase} onChange={(event) => { setMatchCase(event.target.checked); setIndex(-1); }} />Match case</label>
      <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" checked={wholeWord} onChange={(event) => { setWholeWord(event.target.checked); setIndex(-1); }} />Whole words</label>
      <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" checked={bodyOnly} onChange={(event) => { setBodyOnly(event.target.checked); setFrontmatterOnly(false); setIndex(-1); }} />Body only</label>
      <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" checked={frontmatterOnly} onChange={(event) => { setFrontmatterOnly(event.target.checked); setBodyOnly(false); setIndex(-1); }} />Frontmatter only</label>
    </fieldset>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label className="text-xs text-mist">Find text<input value={query} maxLength={256} onChange={(event) => { setQuery(event.target.value); setIndex(-1); setMessage(""); }} className="mt-1 block w-full rounded-lg border border-white/20 bg-black/20 p-2 text-sm text-white" /></label>
      <label className="text-xs text-mist">Replace with<input value={replacement} maxLength={1024} onChange={(event) => setReplacement(event.target.value)} className="mt-1 block w-full rounded-lg border border-white/20 bg-black/20 p-2 text-sm text-white" /></label>
    </div>
    <p role="status" className="mt-2 text-xs text-mist">{search.error || `${selected < 0 ? 0 : selected + 1} of ${search.matches.length}${search.limited ? "+" : ""} matches`}</p>
    <div className="mt-2 flex flex-wrap gap-2">
      <Button variant="ghost" disabled={!search.matches.length} onClick={() => navigate(-1)}>Previous match</Button>
      <Button variant="ghost" disabled={!search.matches.length} onClick={() => navigate(1)}>Next match</Button>
      <Button variant="secondary" disabled={selected < 0} onClick={() => replace(selected)}>Review match replacement</Button>
      <Button variant="secondary" disabled={!search.matches.length || search.limited} onClick={() => replace("all")}>Review all replacements</Button>
    </div>
    {preview && <section aria-label="Replacement review" className="mt-3 min-w-0 text-xs text-mist">
      <p>{preview.before === preview.after ? "This replacement would not change the source." : "Review every change before applying."}</p>
      {preview.before !== preview.after && <LineDiffView before={preview.before} after={preview.after} label="Replacement changes" beforeTitle="Before replacement" afterTitle="After replacement" />}
      {stale && <p role="alert">{matchChanged ? "The selected match changed." : "Source or search settings changed."} Review the replacement again.</p>}
      <div className="mt-2 flex flex-wrap gap-2"><Button variant="secondary" disabled={preview.before === preview.after || stale} onClick={() => {
        if (stale) return;
        onChange(preview.after); setPreview(null); setIndex(-1); setMessage("Reviewed replacement applied. Session recovery can undo this replacement.");
      }}>Apply reviewed replacement</Button><Button variant="ghost" onClick={() => setPreview(null)}>Cancel replacement</Button></div>
    </section>}
    {message && <p role="status" className="mt-2 text-xs text-mist">{message}</p>}
  </details>;
}
