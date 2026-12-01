"use client";

import { useRef, useState } from "react";
import { useDraft } from "./draft-provider";
import { LineDiffView } from "./line-diff-view";
import { useRoleCaseSession } from "./role-case-session";
import { Button } from "./ui/button";
import { normaliseDraftSource, PROFILE_RESUME_MAX_UTF8_BYTES } from "@/lib/markdown";
import { type RoleCase } from "@/lib/role-case";
import { openCaseRecovery, type CaseRecovery } from "@/lib/role-amendment";

export function RoleCaseImport({install}: {install: (next: RoleCase, previous?: RoleCase) => void}) {
  const { markdown, revision, replaceMarkdown } = useDraft();
  const { active, previousCloseout, reviewToken, pending, needsBackup } = useRoleCaseSession();
  const [preview, setPreview] = useState<{backup: CaseRecovery; token: object; revision: number} | null>(null);
  const [error, setError] = useState("");
  const [replace, setReplace] = useState(false);
  const [acknowledge, setAcknowledge] = useState(false);
  const [diff, setDiff] = useState(false);
  const sequence = useRef(0);
  function reset() {
    sequence.current++;
    setPreview(null); setReplace(false); setAcknowledge(false); setDiff(false); setError("");
  }
  async function inspect(file: File) {
    reset();
    const id = sequence.current;
    try {
      const backup = await openCaseRecovery(file);
      if (sequence.current === id) setPreview({backup, token: reviewToken, revision});
    } catch (cause) {
      if (sequence.current === id) setError(cause instanceof Error ? cause.message : "Cannot read private case.");
    }
  }
  const next = preview?.backup.reviewed;
  const stale = preview && (preview.token !== reviewToken || preview.revision !== revision);
  const different = next && next.markdown !== markdown;
  // The existing editor undo buffer can hold one previous source of 128 KiB.
  const boundedEditor = !!different && markdown.length <= PROFILE_RESUME_MAX_UTF8_BYTES &&
    new TextEncoder().encode(markdown).length <= PROFILE_RESUME_MAX_UTF8_BYTES;
  const reversible = different && boundedEditor && normaliseDraftSource(next.markdown) === next.markdown;
  return <section className="space-y-2">
    <label className="block">Preview private case backup<input className="mt-1 block w-full rounded-md border border-white/20 bg-black p-2" type="file" accept=".json,application/json" onChange={event => {
      const file = event.target.files?.[0]; event.target.value = "";
      if (file) void inspect(file);
    }} /></label>
    {error && <p role="alert">{error}</p>}
    {preview && next && <>
      <p>{preview.backup.checked ? "Backup checksum matches." : "Legacy backup without a checksum."} Structure and citation checks passed. A checksum detects file changes and does not identify the author.</p>
      {preview.backup.previous && <p>Amendment recovery includes the working case and its previous closeout.</p>}
      <p>Incoming case · {next.name} · {next.rows.length} requirements · revision {next.revision} · {next.closed ? "Closed" : "Open"}.</p>
      {active && <p>Current case · {active.name} · revision {active.revision}{needsBackup ? " · Unbacked changes" : ""}{pending ? " · Pending fields" : ""}.</p>}
      {previousCloseout && <p>Restoring will replace the current amendment and its previous closeout.</p>}
      {stale ? <><p role="status">The case or editor changed after preview. Review the current state before restoring.</p>
        <Button variant="secondary" onClick={() => {setPreview({...preview, token: reviewToken, revision}); setReplace(false); setAcknowledge(false); setDiff(false);}}>Review backup again</Button></> :
        <>
          <p>{different ? "The frozen source differs from the editor draft. Restore keeps the editor draft by default." : "The frozen source matches the editor draft."}</p>
          {different && <>
            {boundedEditor && <Button variant="secondary" aria-expanded={diff} onClick={() => setDiff(!diff)}>{diff ? "Hide backup source changes" : "Compare backup source"}</Button>}
            {diff && <LineDiffView before={markdown} after={next.markdown} beforeTitle="Editor draft" afterTitle="Backup source" label="Backup source comparison" />}
            {reversible ? <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} />Also restore the frozen source to the editor</label> :
              <p>Keep this editor draft. The source sizes or line endings prevent a reversible replacement.</p>}
            {replace && <p>Session recovery will replace its previous undo slot with the current editor text.</p>}
          </>}
          {active && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={acknowledge} onChange={e => setAcknowledge(e.target.checked)} />Replace my current case and its pending fields</label>}
        </>}
      <Button disabled={!!stale || (!!active && !acknowledge)} onClick={() => {
        if (stale || (active && !acknowledge)) return;
        if (replace && reversible) replaceMarkdown(next.markdown);
        install(next, preview.backup.previous); reset();
      }}>Restore reviewed case</Button>
      <Button variant="secondary" onClick={reset}>Cancel restore</Button>
    </>}
  </section>;
}
