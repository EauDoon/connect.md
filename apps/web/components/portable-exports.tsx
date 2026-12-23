"use client";

import React, { useState } from "react";
import { Braces, Globe } from "lucide-react";

import { useDraft } from "@/components/draft-provider";
import { Button } from "@/components/ui/button";
import type { DocumentKind } from "@/lib/markdown";

type ExportFormat = "html" | "json";
type ExportResult = { markdown: string; filename: string; notes: string[] };

const formats = {
  html: { label: "web page", extension: ".html", icon: Globe },
  json: { label: "JSON Resume", extension: ".resume.json", icon: Braces },
} as const;

async function buildExport(format: ExportFormat, markdown: string, kind: DocumentKind) {
  // The converters load only when someone asks for a file.
  if (format === "html") {
    const { toStandaloneHtml } = await import("@/lib/html-export");
    return { contents: toStandaloneHtml(markdown, kind), type: "text/html;charset=utf-8", notes: [] };
  }
  const { toJsonResume } = await import("@/lib/json-resume");
  const { resume, notes } = toJsonResume(markdown, kind);
  return { contents: `${JSON.stringify(resume, null, 2)}\n`, type: "application/json", notes };
}

export function PortableExports({ blocked, filename, onDownload }: { blocked: boolean; filename: string; onDownload: (contents: string, filename: string, type: string) => void }) {
  const { getDraftSnapshot, markdown } = useDraft();
  const [pending, setPending] = useState<ExportFormat | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState("");

  async function save(format: ExportFormat) {
    const draft = getDraftSnapshot();
    if (blocked || !draft) return;
    setPending(format);
    setError("");
    setResult(null);
    try {
      const { contents, type, notes } = await buildExport(format, draft.markdown, draft.kind);
      const name = `${filename.replace(/\.md$/u, "")}${formats[format].extension}`;
      onDownload(contents, name, type);
      setResult({ markdown: draft.markdown, filename: name, notes });
    } catch {
      setError("That file could not be created. Your draft is still here, and the .md download still works.");
    } finally {
      setPending(null);
    }
  }

  return <div className="mt-4 border-t border-white/10 pt-4">
    <h3 className="text-sm font-semibold text-white">Other formats</h3>
    <p className="mt-1 text-xs leading-5 text-mist">Made in this browser from the same draft. Keep the .md file as the one you edit.</p>
    <div className="mt-3 flex flex-wrap gap-2">
      {(Object.keys(formats) as ExportFormat[]).map((format) => {
        const { label, icon: Icon } = formats[format];
        return <Button key={format} variant="secondary" className="px-4" disabled={blocked || pending !== null} aria-describedby={blocked ? "download-blocked" : undefined} onClick={() => void save(format)}>
          <Icon className="size-4" aria-hidden /> {pending === format ? `Creating ${label}` : `Download ${label}`}
        </Button>;
      })}
    </div>
    {error && <p role="alert" className="mt-3 text-xs leading-5 text-amber-100">{error}</p>}
    {result && <div role="status" className="mt-3 text-xs leading-5 text-mist">
      <p className="break-anywhere">{result.filename} downloaded.{result.markdown === markdown ? "" : " The draft has changed since then."}</p>
      {result.notes.length > 0 && <>
        <p className="mt-2 text-amber-100">JSON Resume has no place for these parts, so they are only in your .md file:</p>
        <ul className="mt-1 list-disc space-y-1 pl-4">{result.notes.map((note, index) => <li key={index} className="break-anywhere">{note}</li>)}</ul>
      </>}
    </div>}
  </div>;
}
