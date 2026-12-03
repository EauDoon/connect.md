import { describe, expect, it } from "vitest";
import { createCheckpoint, insertRecoveredCheckpoint, renameCheckpoint } from "../lib/draft-checkpoints";

describe("session checkpoints", () => {
  const draft = { kind: "profile" as const, markdown: "# An exact draft\n" };
  it("copies an exact archived source independently of the current checkpoint collection", () => {
    const original = Array.from({length:5}, (_, i) => ({...draft,id:i+1,label:`Entry ${i}`}));
    const archived = {kind:"resume" as const,markdown:"\ufeff## Detail\r\nTrailing  \n"};
    expect(() => insertRecoveredCheckpoint(original, archived, "Extra", 10, null)).toThrow("Five checkpoints");
    expect(() => insertRecoveredCheckpoint(original, archived, "ENTRY 4", 10, 2)).toThrow("already has this name");
    expect(() => insertRecoveredCheckpoint(original, archived, "Extra", 10, 42)).toThrow("no longer available");
    const updated = insertRecoveredCheckpoint(original, archived, "  Entry 1  ", 10, 2);
    expect(updated).toEqual([original[0],{...archived,id:10,label:"Entry 1"},...original.slice(2)]);
    expect(original[1]).toEqual({...draft,id:2,label:"Entry 1"});
    expect(insertRecoveredCheckpoint([], archived, "New", 1, null)).toEqual([{...archived,id:1,label:"New"}]);
    expect(() => insertRecoveredCheckpoint(original,{...archived,markdown:"😀".repeat(32769)}, "Entry 1", 10, 2)).toThrow("128 KiB");
  });

  it("retains exact bytes and trims the display label", () => {
    expect(createCheckpoint([], draft, " First version ", 1)).toEqual({ ...draft, label: "First version", id: 1 });
  });
  it("bounds count and UTF-8 size without evicting existing versions", () => {
    const existing = Array.from({ length: 5 }, (_, id) => ({ ...draft, label: "saved", id }));
    expect(() => createCheckpoint(existing, draft, "sixth", 6)).toThrow("Five checkpoints");
    expect(existing).toHaveLength(5);
    expect(() => createCheckpoint([], { ...draft, markdown: "😀".repeat(32769) }, "large", 1)).toThrow("128 KiB");
  });
  it("rejects empty and overlong names", () => {
    for (const label of ["  ", "a".repeat(61)]) expect(() => createCheckpoint([], draft, label, 1)).toThrow("1 to 60");
  });
  it("requires distinguishable names for deliberate restoration", () => {
    const first = createCheckpoint([], draft, "First version", 1);
    expect(() => createCheckpoint([first], draft, " FIRST VERSION ", 2)).toThrow("distinct name");
  });
  it("renames without replacing content, ids, or neighboring checkpoints", () => {
    const first = createCheckpoint([], draft, "First", 1);
    const second = createCheckpoint([first], draft, "Second", 2);
    const renamed = renameCheckpoint([first, second], 1, " New name ");
    expect(renamed).toEqual([{ ...first, label: "New name" }, second]);
    expect(first.label).toBe("First");
    expect(() => renameCheckpoint([first, second], 1, "SECOND")).toThrow("distinct");
    expect(() => renameCheckpoint([first], 99, "Lost")).toThrow("available");
  });
});
