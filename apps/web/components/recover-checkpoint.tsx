"use client";

import { useState } from "react";
import type { DraftCheckpoint } from "@/lib/draft-checkpoints";
import { MAX_DRAFT_CHECKPOINTS } from "@/lib/draft-checkpoints";
import type { RecoveryBundle, RecoveryDraft } from "@/lib/session-recovery";
import { Button } from "./ui/button";

type Props = {
  bundle: RecoveryBundle;
  checkpoints: DraftCheckpoint[];
  masked: boolean;
  copy: (source: RecoveryDraft, name: string, replaceId: number | null) => void;
};

export function RecoverCheckpoint({bundle, checkpoints, masked, copy}: Props) {
  const [item, setItem] = useState("");
  const [name, setName] = useState("");
  const [destination, setDestination] = useState("");
  const [inspect, setInspect] = useState(false);
  const source = item === "draft" ? bundle.draft : item === "" ? null : bundle.checkpoints[Number(item)];
  const replacing = checkpoints.find(checkpoint => String(checkpoint.id) === destination);
  const full = checkpoints.length >= MAX_DRAFT_CHECKPOINTS;
  return <fieldset className="mt-4 space-y-3 rounded-lg border border-white/15 p-3">
    <legend className="px-1 font-semibold text-white">Copy one item as a checkpoint</legend>
    <label className="block">Source in recovery file
      <select aria-label="Source in recovery file" className="ml-2 rounded bg-black p-2" value={item}
        onChange={event => {
          const selected = event.target.value;
          setItem(selected); setInspect(false); setDestination("");
          setName(selected === "draft" ? "Recovered draft" : selected === "" ? "" : bundle.checkpoints[Number(selected)].label);
        }}>
        <option value="">Choose one source</option>
        <option value="draft">Saved draft ({bundle.draft.kind})</option>
        {bundle.checkpoints.map((entry, index) => <option key={entry.label} value={index}>{entry.label} ({entry.kind})</option>)}
      </select>
    </label>
    {source && <>
      <p>{source.kind} · {new TextEncoder().encode(source.markdown).length.toLocaleString()} UTF-8 bytes</p>
      <Button variant="ghost" aria-expanded={inspect} onClick={() => setInspect(!inspect)}>
        {inspect ? "Hide selected source" : "Inspect selected source"}
      </Button>
      {inspect && <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words">{source.markdown}</pre>}
      <label className="block">Recovered checkpoint name
        <input className="ml-2 max-w-full rounded bg-black p-2" value={name} onChange={event => setName(event.target.value)} maxLength={60} />
      </label>
      <label className="block">Checkpoint destination
        <select aria-label="Checkpoint destination" className="ml-2 max-w-full rounded bg-black p-2" value={destination}
          onChange={event => setDestination(event.target.value)}>
          <option value="">Add a new checkpoint</option>
          {checkpoints.map(entry => <option key={entry.id} value={entry.id}>Replace {entry.label}</option>)}
        </select>
      </label>
      {full && !destination && <p>All five slots are in use. Choose a checkpoint to replace or cancel recovery.</p>}
      <Button variant="secondary" disabled={masked || !name.trim() || (full && !destination)} onClick={() => {
        if (destination && !replacing) return;
        copy(source, name, replacing?.id ?? null);
      }}>Copy as checkpoint</Button>
    </>}
  </fieldset>;
}
