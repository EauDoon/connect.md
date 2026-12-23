import { type DocumentResponse } from "@/lib/api";
import { type DocumentKind, normaliseMarkdown, starterFor, switchDocumentKind } from "@/lib/markdown";

/** True for a starter that nobody edited, also after the document type was switched. */
export function isUntouchedStarter(markdown: string, kind: DocumentKind) {
  const source = normaliseMarkdown(markdown);
  if (source === normaliseMarkdown(starterFor(kind))) return true;
  const other: DocumentKind = kind === "profile" ? "resume" : "profile";
  return [starterFor(other), switchDocumentKind(starterFor(kind), other)].some((starter) => source === normaliseMarkdown(switchDocumentKind(starter, kind)));
}

export function shouldConfirmDraftReplacement(markdown: string, kind: DocumentKind, savedDocument: DocumentResponse | null) {
  if (savedDocument) return true;
  if (!markdown.trim()) return false;
  return !isUntouchedStarter(markdown, kind);
}

export function isImportResultCurrent(startKind: DocumentKind, startRevision: number, currentKind: DocumentKind, currentRevision: number, mounted: boolean, aborted: boolean) {
  return mounted && !aborted && startKind === currentKind && startRevision === currentRevision;
}
