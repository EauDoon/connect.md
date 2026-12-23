"use client";

import { usePathname } from "next/navigation";
import React, { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Assessment, Citation, RoleCase } from "@/lib/role-case";

type ReviewFields = { line?: string; status?: Assessment; rationale?: string; action?: string;
  resolution?: {citation: Citation; line: string; reason: string} };

function useCaseState() {
  const [active, setActive] = useState<RoleCase | null>(null);
  const [previousCloseout, setPreviousCloseout] = useState<RoleCase | null>(null);
  const [needsBackup, setNeedsBackup] = useState(false);
  const [visible, setVisible] = useState(false);
  const [brief, setBrief] = useState("");
  const [name, setName] = useState("");
  const [selected, setSelected] = useState(0);
  const [reason, setReason] = useState("");
  const [fields, setFields] = useState<Record<number, ReviewFields>>({});

  const latest = useRef(active);
  const reviewToken = useMemo(() => ({active, reason, fields, name, brief}), [active, reason, fields, name, brief]);
  function markBackupRequested(expected: RoleCase) {
    if (latest.current === expected) setNeedsBackup(false);
  }

  function commit(next: RoleCase) {
    if (next.closed) setPreviousCloseout(null);
    else if (latest.current?.closed) setPreviousCloseout(latest.current);
    latest.current = next;
    setActive(next);
    setNeedsBackup(true);
    if (next.revision !== active?.revision || next.closed !== active?.closed) {
      setReason("");
      setFields({});
    }
  }
  function install(next: RoleCase | null, previous?: RoleCase) {
    setPreviousCloseout(previous ?? null);
    latest.current = next;
    setActive(next);
    setNeedsBackup(false);
    setFields({});
    setReason("");
    setSelected(0);
    setName(next?.name ?? "");
    setBrief(next?.brief ?? "");
  }
  function editFields(changes: ReviewFields) {
    setFields(previous => ({ ...previous, [selected]: { ...previous[selected], ...changes } }));
  }
  function clearFields(keys: (keyof ReviewFields)[]) {
    setFields(previous => {
      const next = { ...previous[selected] };
      for (const key of keys) delete next[key];
      return { ...previous, [selected]: next };
    });
  }
  const hasRowEdits = Object.values(fields).some(row => Object.keys(row).length > 0);
  const pending = !!active && (reason !== "" || hasRowEdits);
  useEffect(() => {
    if (!needsBackup && !pending) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [needsBackup, pending]);
  function discardPending() { setFields({}); setReason(""); }
  return { discardPending, active, previousCloseout, needsBackup, pending, hasRowEdits, commit, install, markBackupRequested, reviewToken,
    visible, setVisible, name, setName, brief, setBrief, selected, setSelected, reason, setReason,
    fields: fields[selected] ?? {}, editFields, clearFields };
}

const Session = createContext<ReturnType<typeof useCaseState> | null>(null);

// Mounted below the existing identity-keyed draft boundary. Replacing that
// boundary drops the case and all transient forms before the next render.
export const RoleCaseSession = React.memo(function RoleCaseSession({ children }: { children: ReactNode }) {
  const path = usePathname();
  const guestEditor = path === "/md" || path === "/human";
  return <CaseStateProvider key={guestEditor ? "editor" : "outside"}>{children}</CaseStateProvider>;
});

function CaseStateProvider({ children }: { children: ReactNode }) {
  const state = useCaseState();
  return <Session.Provider value={state}>{children}</Session.Provider>;
}

export function useRoleCaseSession() {
  const state = useContext(Session);
  if (!state) throw new Error("Role case tools require a guest drafting session.");
  return state;
}
