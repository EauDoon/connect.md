"use client";

import React, { useState } from "react";
import { FileText } from "lucide-react";

import { useDraft } from "@/components/draft-provider";
import { Button } from "@/components/ui/button";
import { shouldConfirmDraftReplacement } from "@/lib/draft-replacement";
import { sampleFor } from "@/lib/sample-documents";

export function LoadExample({ onBeforeAction }: { onBeforeAction?: () => void }) {
  const { getDraftSnapshot, masked, replaceDraft } = useDraft();
  const [message, setMessage] = useState("");

  function load() {
    onBeforeAction?.();
    const current = getDraftSnapshot();
    if (!current) return;
    const example = sampleFor(current.kind);
    // Loading the example twice must not cost the user a confirmation.
    if (current.markdown !== example
      && shouldConfirmDraftReplacement(current.markdown, current.kind, current.savedDocument)
      && !window.confirm("Replace the current draft with the example? Session recovery keeps your draft for one undo.")) {
      setMessage("The current draft was kept.");
      return;
    }
    if (current.markdown !== example) replaceDraft(current.kind, example);
    setMessage(`Example ${current.kind} loaded. The person is fictional. Replace every fact with your own.`);
  }

  return <>
    <Button variant="secondary" className="shrink-0 px-4" disabled={masked} onClick={load}><FileText className="size-4" aria-hidden /> Load example</Button>
    {message && <p role="status" className="order-1 w-full text-xs leading-5 text-mist sm:text-right">{message}</p>}
  </>;
}
