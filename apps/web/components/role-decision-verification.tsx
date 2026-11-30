"use client";

import { useRef, useState } from "react";
import { openPrivateBackup } from "@/lib/role-case-backup";
import {
  BRIEF_BYTES, parseSummary, readVerificationFile, SOURCE_BYTES, SUMMARY_BYTES,
  type Verification, verifyClosedBackup, verifySources,
} from "@/lib/role-decision-verification";
import { Button } from "./ui/button";

type Files = { summary?: File; brief?: File; source?: File; backup?: File };
type Mode = "sources" | "backup";

export function RoleDecisionVerification() {
  const [mode, setMode] = useState<Mode>("sources");
  const [files, setFiles] = useState<Files>({});
  const [resetKey, setResetKey] = useState(0);
  const [result, setResult] = useState<Verification | null>(null);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const sequence = useRef(0);

  function invalidate() {
    sequence.current++;
    setResult(null); setError(""); setChecking(false);
  }
  function select(key: keyof Files, file?: File) {
    invalidate();
    setFiles(previous => ({...previous, [key]: file}));
  }
  function changeMode(next: Mode) {
    invalidate();
    setFiles(previous => ({summary: previous.summary}));
    setMode(next);
  }
  function clear() {
    invalidate();
    setFiles({});
    setResetKey(value => value + 1);
  }
  const ready = files.summary && (mode === "sources" ? files.brief && files.source : files.backup);
  async function verify() {
    if (!files.summary) return;
    invalidate();
    const request = sequence.current;
    setChecking(true);
    try {
      const decision = parseSummary(await readVerificationFile(files.summary, SUMMARY_BYTES));
      let next: Verification;
      if (mode === "sources" && files.brief && files.source) {
        const [brief, source] = await Promise.all([readVerificationFile(files.brief, BRIEF_BYTES),
          readVerificationFile(files.source, SOURCE_BYTES)]);
        next = await verifySources(decision, brief, source);
      } else if (mode === "backup" && files.backup) {
        next = await verifyClosedBackup(decision, await openPrivateBackup(files.backup));
      } else return;
      if (sequence.current === request) setResult(next);
    } catch (cause) {
      if (sequence.current === request) setError(cause instanceof Error ? cause.message : "Could not check the selected files.");
    } finally {
      if (sequence.current === request) setChecking(false);
    }
  }

  function fileInput(key: keyof Files, label: string, accept: string) {
    return <label key={key} className="block">{label}
      <input className="mt-1 block w-full text-sm" type="file" accept={accept}
        onChange={event => select(key, event.target.files?.[0])} />
    </label>;
  }
  return <details>
    <summary className="min-h-11 cursor-pointer">Verify a decision summary</summary>
    <div key={resetKey} className="space-y-3">
      <p>Choose a minimized decision and the files you want to check it against. Files are read in this view. Your editor and active case stay separate.</p>
      {fileInput("summary", "Decision summary file", ".json,application/json")}
      <label className="block">Check against
        <select aria-label="Check against" className="mt-1 block w-full rounded-md border border-white/20 bg-black p-2"
          value={mode} onChange={event => changeMode(event.target.value as Mode)}>
          <option value="sources">Frozen requirements and Markdown</option>
          <option value="backup">Closed private case backup</option>
        </select>
      </label>
      {mode === "sources" ? <>
        {fileInput("brief", "Frozen requirements file", ".txt,text/plain")}
        {fileInput("source", "Frozen Markdown file", ".md,text/plain,text/markdown")}
      </> : <>
        <p>A private backup includes the complete draft and review notes. Use a copy you already hold. Nothing is restored.</p>
        {fileInput("backup", "Closed private case file", ".json,application/json")}
      </>}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={!ready || checking} onClick={() => void verify()}>Check selected files</Button>
        <Button variant="ghost" onClick={clear}>Clear selected files</Button>
      </div>
      {checking && <p role="status">Checking selected files…</p>}
      {error && <p role="alert">{error}</p>}
      {result && <div role="status"><h4 className="font-semibold text-white">{result.heading}</h4>
        {result.differences.length > 0 && <ul>{result.differences.map(detail => <li key={detail}>{detail}</li>)}</ul>}
        <p>{result.detail}</p>
      </div>}
    </div>
  </details>;
}
