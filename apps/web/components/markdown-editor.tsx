"use client";

import dynamic from "next/dynamic";
import { loader } from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import { Code2, Eye, FileWarning, RotateCcw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { AsyncBoundaryMessage } from "@/components/async-boundary-message";
import { useDraft } from "@/components/draft-provider";
import { MarkdownPreview } from "@/components/markdown-preview";
import { ModeSwitch } from "@/components/mode-switch";
import { PublishPanel } from "@/components/publish-panel";
import { ValidationPanel } from "@/components/validation-panel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RoleBriefReview } from "@/components/role-brief-review";
import { SourceSearch } from "@/components/source-search";
import { DocumentOutline } from "@/components/document-outline";
import { sourceLineRange } from "@/lib/source-line";
import { isEmptyDraft, starterFor } from "@/lib/markdown";
import { validateDraft } from "@/lib/validation";

loader.config({ paths: { vs: "/monaco/vs" } });

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => <AsyncBoundaryMessage className="grid h-[540px] place-items-center rounded-2xl border border-white/10 bg-black/25 text-sm text-mist" loading>Loading Markdown editor…</AsyncBoundaryMessage>
});

function revealSourceSelection(source: HTMLTextAreaElement) {
  if (source.scrollHeight <= source.clientHeight) return;
  // Measure the wrapped prefix at the editor's actual width and typography.
  // Setting the range alone can leave the selection outside the visible rows.
  const prefix = source.cloneNode(false) as HTMLTextAreaElement;
  Object.assign(prefix.style, {
    position: "absolute", visibility: "hidden", overflow: "hidden",
    boxSizing: "border-box", border: "0", width: `${source.clientWidth}px`, height: "0"
  });
  prefix.value = source.value.slice(0, source.selectionStart);
  source.after(prefix);
  const target = prefix.scrollHeight - source.clientHeight / 2;
  prefix.remove();
  source.scrollTop = Math.max(0, target);
}

export function MarkdownEditor() {
  const { kind, markdown, replaceMarkdown, setMarkdown, sourceLineRequest, requestSourceLine, getDraftSnapshot, editorLayout, setEditorLayout, editorInterface, setEditorInterface } = useDraft();
  const issues = useMemo(() => validateDraft(markdown, kind), [kind, markdown]);
  const emptyDraft = isEmptyDraft(markdown);
  const plainEditor = editorInterface === "plain";
  const setPlainEditor = useCallback((plain: boolean) => setEditorInterface(plain ? "plain" : "code"), [setEditorInterface]);
  const layoutOptions = useRef<HTMLFieldSetElement>(null);
  const plainOption = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    // Native radios can change before React attaches its event handlers.
    // Adopt those choices before rendering the interactive editor.
    const layout = layoutOptions.current?.querySelector<HTMLInputElement>("input:checked")?.value;
    if (layout === "split" || layout === "source" || layout === "preview") setEditorLayout(layout);
    if (plainOption.current) setPlainEditor(plainOption.current.checked);
  }, [setEditorLayout, setPlainEditor]);

  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const codeRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const applyingExternalSource = useRef(false);
  const syncCodeFromDraft = useCallback(() => {
    const code = codeRef.current;
    const model = code?.getModel();
    if (!code || !model) return;
    const snapshot = getDraftSnapshot();
    if (!snapshot || model.getValue() === snapshot.markdown) return;
    // Read the provider's current buffer. A render that started before a
    // newer keystroke must never replace that keystroke with its old props.
    applyingExternalSource.current = true;
    try {
      code.pushUndoStop();
      code.executeEdits("draft replacement", [{range: model.getFullModelRange(), text: snapshot.markdown, forceMoveMarkers: true}]);
      code.pushUndoStop();
    } finally {
      applyingExternalSource.current = false;
    }
  }, [getDraftSnapshot]);
  const attachCodeEditor = useCallback((code: editor.IStandaloneCodeEditor) => {
    codeRef.current = code;
    syncCodeFromDraft();
    const edits = code.onDidChangeModelContent(() => {
      if (!applyingExternalSource.current) setMarkdown(code.getValue());
    });
    code.onDidDispose(() => {
      edits.dispose();
      if (codeRef.current === code) codeRef.current = null;
    });
  }, [setMarkdown, syncCodeFromDraft]);
  useEffect(() => {
    // A model-originated edit is already applied. Only external changes
    // need the authoritative snapshot and an undoable model transaction.
    if (codeRef.current && codeRef.current.getValue() !== markdown) syncCodeFromDraft();
  }, [markdown, syncCodeFromDraft]);
  const [selectionOffset, setSelectionOffset] = useState<number | null>(null);
  const [selectionEnd, setSelectionEnd] = useState<number | null>(null);
  useEffect(() => {
    if (!plainEditor || selectionOffset === null || !sourceRef.current) return;
    const source = sourceRef.current;
    const lineEnd = markdown.indexOf("\n", selectionOffset);
    source.focus();
    source.setSelectionRange(selectionOffset, selectionEnd ?? (lineEnd < 0 ? markdown.length : lineEnd));
    revealSourceSelection(source);
    setSelectionOffset(null);
    setSelectionEnd(null);
  }, [plainEditor, selectionOffset, selectionEnd, markdown]);

  useEffect(() => {
    if (sourceLineRequest === null) return;
    const range = sourceLineRange(markdown, sourceLineRequest);
    if (range) { setEditorLayout("split"); setPlainEditor(true); setSelectionOffset(range.start); setSelectionEnd(range.end); }
    requestSourceLine(null);
  }, [sourceLineRequest, requestSourceLine, markdown, setPlainEditor, setEditorLayout]);

  function resetToStarter() {
    const confirmed = window.confirm("Replace the current local draft with the starter template? Session recovery keeps one previous draft up to 128 KiB for undo.");
    if (confirmed) replaceMarkdown(starterFor(kind));
  }

  return (
    <main className="relative mx-auto max-w-7xl overflow-hidden px-5 pb-12 pt-9 lg:px-8 lg:pt-14">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-64 bg-[radial-gradient(ellipse_at_72%_0%,rgba(215,255,95,.12),transparent_62%)]" />
      <p className="eyebrow">Markdown mode · direct composition</p>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold tracking-[-.045em] text-white sm:text-5xl">Edit the source. Keep the same document.</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-mist">This is the exact canonical buffer used in Guided Mode. Edit every byte here, review the sanitized preview, then download the file locally.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3"><Link href="/human" className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-mist transition hover:bg-white/[.06] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"><Sparkles className="size-4 text-acid" aria-hidden /> Continue in Guided</Link><Button variant="secondary" onClick={resetToStarter}><RotateCcw className="size-4" aria-hidden /> Reset starter</Button></div>
      </div>

      <Card className="mt-8 overflow-hidden">
        <ModeSwitch mode="md" />
        <fieldset ref={layoutOptions} className="flex flex-wrap gap-4 border-b border-white/10 px-5 py-3 text-sm text-mist">
          <legend className="px-2 font-semibold text-white">Workspace layout</legend>
          {([ ["split", "Split view"], ["source", "Source only"], ["preview", "Preview and checks"] ] as const).map(([value, label]) => <label key={value} className="inline-flex min-h-11 items-center gap-2"><input type="radio" name="workspace-layout" value={value} checked={editorLayout === value} onChange={() => setEditorLayout(value)} />{label}</label>)}
        </fieldset>
        <div className={`grid gap-6 p-5 lg:p-6 ${editorLayout === "split" ? "lg:grid-cols-[minmax(0,1.16fr)_minmax(320px,.84fr)]" : "grid-cols-1"}`}>

          <section hidden={editorLayout === "preview"} aria-labelledby="editor-title" className="min-w-0">
            <SourceSearch markdown={markdown} onChange={replaceMarkdown} onSelect={(start, end) => { setPlainEditor(true); setSelectionOffset(start); setSelectionEnd(end); }} />
            <DocumentOutline markdown={markdown} onSelect={(start, end) => { setPlainEditor(true); setSelectionOffset(start); setSelectionEnd(end); }} />
            <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-3">
              <h2 id="editor-title" className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-white"><Code2 className="size-4 shrink-0 text-acid" aria-hidden /> Canonical Markdown</h2>
              <span className="min-w-0 break-words text-xs text-mist">UTF-8 · LF normalized</span>
            </div>
            <fieldset className="mb-3 flex flex-wrap gap-4 text-xs text-mist">
              <legend className="mb-2 font-semibold text-white">Editor interface</legend>
              <label className="inline-flex min-h-11 items-center gap-2"><input type="radio" name="editor-interface" checked={!plainEditor} onChange={() => setPlainEditor(false)} />Code editor</label>
              <label className="inline-flex min-h-11 items-center gap-2"><input ref={plainOption} type="radio" name="editor-interface" checked={plainEditor} onChange={() => setPlainEditor(true)} />Plain-text editor</label>
            </fieldset>
            <p id="editor-interface-help" className="mb-3 text-xs leading-5 text-mist">Both interfaces edit the same draft. Spaces and blank lines are kept as you type; line endings use LF. Plain text works with standard browser controls and is available while the code editor loads.</p>
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c0e12]">
              {plainEditor ? <textarea ref={sourceRef} aria-label="Canonical Markdown source" aria-describedby="editor-interface-help" value={markdown} onChange={(event) => setMarkdown(event.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" className="block h-[540px] w-full resize-y bg-transparent p-4 font-mono text-sm leading-[22px] text-white outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-acid" /> : <MonacoEditor
                height="540px"
                language="markdown"
                theme="vs-dark"
                defaultValue={markdown}
                onMount={attachCodeEditor}
                options={{
                  minimap: { enabled: false },
                  fontSize: 14,
                  lineHeight: 22,
                  wordWrap: "on",
                  scrollBeyondLastLine: false,
                  padding: { top: 18, bottom: 18 },
                  // Use Monaco's textarea input for reliable keyboard ordering
                  // while the draft and its preview are being updated.
                  editContext: false,
                  accessibilitySupport: "on",
                  tabSize: 2
                }}
              />}
            </div>
            <div className="mt-4 flex gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-xs leading-5 text-mist"><FileWarning className="mt-0.5 size-4 shrink-0 text-acid" aria-hidden /> {emptyDraft ? "This buffer is empty, so download is blocked. Paste a complete Markdown file that starts with YAML frontmatter, or use Reset starter." : "The draft lives only in this browser session until you download it. A full reload or closed tab can discard it."}</div>
          </section>

          <aside hidden={editorLayout === "source"} className="space-y-5 min-w-0" aria-label="Markdown status and preview">
            <ValidationPanel issues={issues} />
            <RoleBriefReview markdown={markdown} onLine={requestSourceLine} />
            <PublishPanel issues={issues} />
            <section aria-labelledby="preview-title">
              <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-3"><h2 id="preview-title" className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-white"><Eye className="size-4 shrink-0 text-acid" aria-hidden /> Live preview</h2><span className="min-w-0 break-words text-xs text-mist">Sanitized</span></div>
              <div tabIndex={0} aria-label="Sanitized Markdown preview" className="max-h-[420px] overflow-auto rounded-2xl border border-white/10 bg-[#f6f7f3] p-6 text-slate-950"><MarkdownPreview markdown={markdown} className="light-preview" headingOffset={2} /></div>
            </section>
          </aside>
        </div>
      </Card>
    </main>
  );
}
