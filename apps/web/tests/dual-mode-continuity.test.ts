import { act, createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const authFixture = vi.hoisted(() => ({
  current: { configured: true, isLoaded: true, isSignedIn: true, subject: "alpha", getToken: async () => null } as {
    configured: boolean;
    isLoaded: boolean;
    isSignedIn: boolean;
    subject: string | null;
    getToken: () => Promise<string | null>;
  }
}));

vi.mock("@/components/auth-provider", () => ({ useConnectmdAuth: () => authFixture.current }));

import { useRoleCaseSession } from "../components/role-case-session";
import { createCase } from "../lib/role-case";
import { DraftProvider, draftAuthBoundaryKey, useDraft } from "../components/draft-provider";

type FakeNode = {
  nodeType: number;
  nodeName: string;
  tagName?: string;
  namespaceURI?: string;
  ownerDocument?: FakeNode;
  documentElement?: FakeNode;
  defaultView?: object;
  addEventListener: () => void;
  removeEventListener: () => void;
  appendChild: () => void;
  insertBefore: () => void;
  removeChild: () => void;
  firstChild: null;
  lastChild: null;
  textContent: string;
};

function fakeReactContainer() {
  const noop = () => undefined;
  const documentNode: FakeNode = {
    nodeType: 9,
    nodeName: "#document",
    addEventListener: noop,
    removeEventListener: noop,
    appendChild: noop,
    insertBefore: noop,
    removeChild: noop,
    firstChild: null,
    lastChild: null,
    textContent: ""
  };
  const container: FakeNode = {
    nodeType: 1,
    nodeName: "DIV",
    tagName: "DIV",
    namespaceURI: "http://www.w3.org/1999/xhtml",
    ownerDocument: documentNode,
    addEventListener: noop,
    removeEventListener: noop,
    appendChild: noop,
    insertBefore: noop,
    removeChild: noop,
    firstChild: null,
    lastChild: null,
    textContent: ""
  };
  documentNode.documentElement = container;
  const windowNode = { document: documentNode, HTMLIFrameElement: class HTMLIFrameElement {}, addEventListener: noop, removeEventListener: noop };
  documentNode.defaultView = windowNode;
  return { container, documentNode, windowNode };
}

describe("dual-mode canonical draft continuity", () => {
  it("keeps ordinary current-page links, responsive touch targets, and a reduced-motion-aware active rail", async () => {
    const { ModeSwitch } = await import("../components/mode-switch");
    const markup = renderToStaticMarkup(createElement(DraftProvider, null, createElement(ModeSwitch, { mode: "human" })));

    expect(markup).toContain('aria-current="page"');
    expect(markup).toContain('href="/human"');
    expect(markup).toContain('href="/md"');
    expect(markup).toContain("min-h-11");
    expect(markup).toContain("inline-flex w-full");
    expect(markup).toContain("flex-1");
    expect(markup).toContain("sm:min-w-32");
    expect(markup).toContain("whitespace-nowrap");
    expect(markup).not.toContain("truncate");
    expect(markup).toContain("Canonical buffer connected");
    expect(markup).not.toContain('role="tab"');

    const source = readFileSync(new URL("../components/mode-switch.tsx", import.meta.url), "utf8");
    expect(source).toContain("useReducedMotion()");
    expect(source).toContain('layoutId="editing-mode-active-rail"');
    expect(source).toContain("duration: reducedMotion ? 0 : 0.22");
  });

  it("flushes every mounted guided buffer before navigation and protects pending edits from unload", () => {
    const modeSwitch = readFileSync(new URL("../components/mode-switch.tsx", import.meta.url), "utf8");
    const humanBuilder = readFileSync(new URL("../components/human-builder.tsx", import.meta.url), "utf8");

    expect(modeSwitch).toContain("onClick={onBeforeNavigate}");
    expect(humanBuilder).toContain('<ModeSwitch mode="human" onBeforeNavigate={flushBufferedFields} />');
    expect(humanBuilder).toContain("flushed = flush() || flushed;");
    expect(humanBuilder).toContain('window.addEventListener("beforeunload", warnForPendingGuidedEdit);');
    expect(humanBuilder).toContain('window.removeEventListener("beforeunload", warnForPendingGuidedEdit);');
    expect(humanBuilder).toContain("if (!flushBufferedFields()) return;");
    expect(humanBuilder.indexOf("flushBufferedFields();")).toBeLessThan(humanBuilder.indexOf("setHumanStage(stage);"));
  });

  it("keeps only the non-sensitive Human chapter in memory and resets it with an authenticated-subject draft reset", () => {
    const provider = readFileSync(new URL("../components/draft-provider.tsx", import.meta.url), "utf8");
    const humanBuilder = readFileSync(new URL("../components/human-builder.tsx", import.meta.url), "utf8");

    expect(provider).toContain('useState<HumanJourneyStage>("foundation")');
    expect(provider).toContain('updateHumanStage("foundation");');
    expect(provider).toContain('humanStage: maskDraft ? "foundation" as const : humanStage');
    expect(provider).toContain("if (!maskDraftRef.current) updateHumanStage(stage);");
    expect(humanBuilder).toContain("humanStage: activeStage");
    expect(humanBuilder).not.toContain('useState<HumanJourneyStage>("foundation")');
    expect(provider).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/u);
  });

  it("remounts draft descendants at every auth boundary without breaking same-subject mode continuity", async () => {
    expect([
      draftAuthBoundaryKey(false, true, null),
      draftAuthBoundaryKey(true, false, "alpha"),
      draftAuthBoundaryKey(true, true, null),
      draftAuthBoundaryKey(true, true, "alpha")
    ]).toEqual(["unconfigured", "loading", "signed-out", "user:alpha"]);

    const previousDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    const previousActEnvironment = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    const { container, documentNode, windowNode } = fakeReactContainer();
    Object.defineProperty(globalThis, "document", { configurable: true, value: documentNode });
    Object.defineProperty(globalThis, "window", { configurable: true, value: windowNode });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

    const { createRoot } = await import("react-dom/client");
    const root = createRoot(container as unknown as Element);
    let mountSequence = 0;
    let observed = { surface: "", instance: 0, adjacent: "", markdown: "", masked: false, stage: "foundation", downloadFilename: "" };
    let setMarkdown: (markdown: string) => void = () => undefined;
    let setHumanStage: (stage: "foundation" | "shape" | "review" | "release") => void = () => undefined;
    let setAdjacent: (value: string) => void = () => undefined;
    let recordLocalDownload: (filename: string) => void = () => undefined;
    let saveCheckpoint: (label: string) => void = () => undefined;
    let checkpointLabels: string[] = [];
    let caseSession: ReturnType<typeof useRoleCaseSession>;
    let currentDraft: ReturnType<typeof useDraft>;

    function HumanSurface() {
      const draft = useDraft();
      currentDraft = draft;
      caseSession = useRoleCaseSession();
      const [instance] = useState(() => ++mountSequence);
      const [adjacent, updateAdjacent] = useState("clean");
      observed = { surface: "human", instance, adjacent, markdown: draft.markdown, masked: draft.masked, stage: draft.humanStage, downloadFilename: draft.localDownloadReceipt?.filename ?? "" };
      setMarkdown = draft.setMarkdown;
      setHumanStage = draft.setHumanStage;
      setAdjacent = updateAdjacent;
      recordLocalDownload = draft.recordLocalDownload;
      saveCheckpoint = draft.saveCheckpoint;
      checkpointLabels = draft.checkpoints.map((entry) => entry.label);
      return null;
    }

    function MarkdownSurface() {
      const draft = useDraft();
      currentDraft = draft;
      caseSession = useRoleCaseSession();
      checkpointLabels = draft.checkpoints.map((entry) => entry.label);
      observed = { surface: "markdown", instance: 0, adjacent: "clean", markdown: draft.markdown, masked: draft.masked, stage: draft.humanStage, downloadFilename: draft.localDownloadReceipt?.filename ?? "" };
      return null;
    }

    const renderSurface = (surface: "human" | "markdown") => createElement(DraftProvider, null, surface === "human" ? createElement(HumanSurface) : createElement(MarkdownSurface));

    try {
      await act(async () => { root.render(renderSurface("human")); });
      await act(async () => { currentDraft.setMarkdown("# Before replacement"); });
      await act(async () => { currentDraft.replaceDraft("resume", "# Imported"); });
      expect(currentDraft!.previousDraft?.markdown).toBe("# Before replacement");
      await act(async () => { currentDraft.undoReplacement(); });
      expect(currentDraft!.markdown).toBe("# Before replacement");
      expect(currentDraft!.kind).toBe("profile");
      expect(currentDraft!.previousDraft).toBeNull();
      await act(async () => { currentDraft.replaceMarkdown("# Reset"); });
      await act(async () => {
        setMarkdown("# Alpha private Markdown");
        setHumanStage("review");
        setAdjacent("alpha-owned-filename.pdf");
        recordLocalDownload("alpha.md");
        saveCheckpoint("Alpha revision");
        caseSession.commit(createCase("Private role", "Private brief", "Private evidence"));
        caseSession.editFields({rationale: "Private note"});
      });
      expect(observed).toMatchObject({ surface: "human", adjacent: "alpha-owned-filename.pdf", markdown: "# Alpha private Markdown", stage: "review", downloadFilename: "alpha.md" });
      await act(async () => { currentDraft.setEditorLayout("preview"); currentDraft.setEditorInterface("plain"); });

      await act(async () => { root.render(renderSurface("markdown")); });
      expect(checkpointLabels).toEqual(["Alpha revision"]);
      expect(caseSession!.active?.name).toBe("Private role");
      expect(caseSession!.fields.rationale).toBe("Private note");
      expect(currentDraft!.editorLayout).toBe("preview");
      expect(currentDraft!.editorInterface).toBe("plain");
      expect(observed).toMatchObject({ surface: "markdown", markdown: "# Alpha private Markdown", stage: "review", downloadFilename: "alpha.md" });
      await act(async () => { root.render(renderSurface("human")); });
      await act(async () => { setAdjacent("alpha-owned-provenance"); });
      const sameSubjectInstance = observed.instance;

      authFixture.current = { ...authFixture.current, isLoaded: false };
      await act(async () => { root.render(renderSurface("human")); });
      expect(observed.instance).toBeGreaterThan(sameSubjectInstance);
      expect(observed).toMatchObject({ adjacent: "clean", masked: true, stage: "foundation", downloadFilename: "" });
      expect(observed.markdown).not.toContain("Alpha private");
      expect(caseSession!.active).toBeNull();
      expect(caseSession!.fields).toEqual({});
      expect(checkpointLabels).toEqual([]);
      expect(currentDraft!.previousDraft).toBeNull();
      expect(observed.adjacent).not.toContain("alpha-owned");

      const loadingInstance = observed.instance;
      authFixture.current = { ...authFixture.current, isLoaded: true, subject: "beta" };
      await act(async () => { root.render(renderSurface("human")); });
      expect(observed.instance).toBeGreaterThan(loadingInstance);
      expect(checkpointLabels).toEqual([]);
      expect(observed).toMatchObject({ adjacent: "clean", markdown: expect.not.stringContaining("Alpha private"), stage: "foundation", downloadFilename: "" });

      await act(async () => {
        setMarkdown("# Beta private Markdown");
        setAdjacent("beta-owned-inventory");
      });
      const betaInstance = observed.instance;
      authFixture.current = { ...authFixture.current, isSignedIn: false, subject: null };
      await act(async () => { root.render(renderSurface("human")); });
      expect(observed.instance).toBeGreaterThan(betaInstance);
      expect(observed.markdown).not.toContain("Beta private");
      expect(observed.adjacent).toBe("clean");

      const signedOutInstance = observed.instance;
      authFixture.current = { ...authFixture.current, configured: false };
      await act(async () => { root.render(renderSurface("human")); });
      expect(observed.instance).toBeGreaterThan(signedOutInstance);
      expect(observed).toMatchObject({ adjacent: "clean", masked: true, stage: "foundation" });
    } finally {
      await act(async () => { root.unmount(); });
      if (previousDocument) Object.defineProperty(globalThis, "document", previousDocument);
      else Reflect.deleteProperty(globalThis, "document");
      if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
      else Reflect.deleteProperty(globalThis, "window");
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
      authFixture.current = { configured: true, isLoaded: true, isSignedIn: true, subject: "alpha", getToken: async () => null };
    }
  });
});
