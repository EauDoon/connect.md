import { expect, it } from "vitest";
import { parseRequirements, reviewRole, roleReceipt } from "../lib/role-brief";

const md = "---\r\nname: secret token\r\n---\r\n# SQL\r\nNoSQL\r\n## Projects\r\nUsed Structured Query Language.\r\n~~~js\r\nsecret token\r\n~~~\r\n    secret token\r\n## Teaching\r\nI taught ＳＱＬ.";
it("resolves alternate phrases, word boundaries, Unicode normalization and original line numbers", () => {
  const r = reviewRole(md, "! SQL | structured query language\n? secret token");
  expect(r.coverage).toEqual({ required: 1, requiredFound: 1, preferred: 1, preferredFound: 0 });
  expect(r.findings[0].evidence.map(e => [e.line, e.section, e.alias])).toEqual([[7, "Projects", "structured query language"], [13, "Teaching", "SQL"]]);
  expect(reviewRole(md, "SQL", "Teaching").findings[0].lines).toBe(1);
  expect(() => reviewRole(md, "SQL", "missing")).toThrow(/section/);
  expect(roleReceipt(r, null)).not.toContain("I taught");
  expect(JSON.parse(roleReceipt(r, null)).requirements[0].citations).toEqual([7, 13]);
});
it("caps excerpts but counts every matching line, respects literal symbols and does not count headings or code", () => {
  const r = reviewRole(["# C++", ...Array(15).fill("C++"), "```ts", "C++", "```"].join("\n"), "C++");
  expect(r.findings[0].lines).toBe(15);
  expect(r.findings[0].evidence).toHaveLength(8);
});
it("rejects inputs that would make scope or priority ambiguous", () => {
  for (const bad of ["", "A|", "a\n? Ａ", "x".repeat(101), "a|b|c|d|e|f", "a\tbad", Array.from({length:41}, (_, i) => String(i)).join("\n")]) expect(() => parseRequirements(bad)).toThrow();
  expect(() => reviewRole("---\nunclosed", "test")).toThrow(/frontmatter/);
  expect(() => reviewRole("😀".repeat(40000), "test")).toThrow(/128 KiB/);
});
