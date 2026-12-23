import { type DocumentResponse } from "@/lib/api";
import { type DocumentKind, normaliseMarkdown, starterFor, switchDocumentKind } from "@/lib/markdown";
import { sampleFor } from "@/lib/sample-documents";

/** True for a starter or the example when nobody edited it, also after the document type was switched. */
export function isUntouchedTemplate(markdown: string, kind: DocumentKind) {
  const source = normaliseMarkdown(markdown);
  const other: DocumentKind = kind === "profile" ? "resume" : "profile";
  return [starterFor, sampleFor].some((template) => source === normaliseMarkdown(template(kind))
    || [template(other), switchDocumentKind(template(kind), other)].some((converted) => source === normaliseMarkdown(switchDocumentKind(converted, kind))));
}

export function shouldConfirmDraftReplacement(markdown: string, kind: DocumentKind, savedDocument: DocumentResponse | null) {
  if (savedDocument) return true;
  if (!markdown.trim()) return false;
  return !isUntouchedTemplate(markdown, kind);
}

export function isImportResultCurrent(startKind: DocumentKind, startRevision: number, currentKind: DocumentKind, currentRevision: number, mounted: boolean, aborted: boolean) {
  return mounted && !aborted && startKind === currentKind && startRevision === currentRevision;
}
