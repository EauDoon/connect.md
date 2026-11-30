/** Read-only literal review. The role description and draft never leave the browser. */
export type Requirement = { term: string; aliases: string[]; required: boolean };
export type Evidence = { line: number; section: string; excerpt: string; alias: string };
export type Finding = Requirement & { lines: number; evidence: Evidence[] };
export type RoleReport = { findings: Finding[]; sections: string[]; coverage: { required: number; requiredFound: number; preferred: number; preferredFound: number } };
const normal = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
export function parseRequirements(brief: string): Requirement[] {
  if (brief.length > 6000) throw new Error("Limit the brief to 6,000 characters.");
  const reqs: Requirement[] = [], seen = new Set<string>();
  for (const raw of brief.split(/\r?\n/u)) {
    const row = raw.trim();
    if (!row) continue;
    const aliases = row.replace(/^[!?]\s*/u, "").split("|").map(x => x.trim());
    if (aliases.length > 5 || aliases.some(x => !x || x.length > 100 || /[\p{Cc}\p{Cf}]/u.test(x))) throw new Error("Each row needs 1–5 nonempty phrases, up to 100 characters each.");
    for (const alias of aliases) {
      const key = normal(alias);
      if (seen.has(key)) throw new Error("Use each phrase only once across requirements.");
      seen.add(key);
    }
    reqs.push({ term: aliases[0], aliases, required: !row.startsWith("?") });
  }
  if (!reqs.length || reqs.length > 40) throw new Error("Enter 1–40 requirements, one per line.");
  return reqs;
}

export type HeadingContext = { level: number; title: string; occurrences: number; parent: HeadingContext | null };

export function headingPath(context: HeadingContext | null): [number, string][] {
  const path: [number, string][] = [];
  for (let node = context; node; node = node.parent) path.unshift([node.level, node.title]);
  return path;
}

export function hasRepeatedHeading(context: HeadingContext | null): boolean {
  for (let node = context; node; node = node.parent) if (node.occurrences > 1) return true;
  return false;
}

export function sameHeading(a: HeadingContext | null, b: HeadingContext | null): boolean {
  while (a && b) {
    if (a.occurrences !== 1 || b.occurrences !== 1 || a.level !== b.level || a.title !== b.title) return false;
    a = a.parent;
    b = b.parent;
  }
  return a === b;
}

export function headingLabel(context: HeadingContext | null) {
  return headingPath(context).map(([, title]) => title).join(" › ") || "Opening";
}

export function evidenceLines(markdown: string) {
  if (markdown.length > 131072 || new TextEncoder().encode(markdown).length > 131072) throw new Error("Review is limited to 128 KiB of Markdown.");
  const source = markdown.replace(/^\uFEFF/u, "").split(/\r?\n/u);
  let start = 0;
  if (source[0] === "---") {
    const end = source.indexOf("---", 1);
    if (end === -1) throw new Error("Close the YAML frontmatter before reviewing the body.");
    start = end + 1;
  }
  const rows: { line: number; section: string; context: HeadingContext | null; text: string; normalized: string }[] = [];
  const sections = new Set<string>();
  let section = "Opening", fence = "";
  let context: HeadingContext | null = null;
  const children = new Map<HeadingContext | null, Map<string, HeadingContext>>();
  for (let i = start; i < source.length; i++) {
    const text = source[i];
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/u.exec(text)?.[1];
      if (close && close[0] === fence[0] && close.length >= fence.length) fence = "";
      continue;
    }
    const open = /^ {0,3}(`{3,}|~{3,})/u.exec(text);
    if (open) { fence = open[1]; continue; }
    if (/^( {4}|\t)/u.test(text)) continue;
    const heading = /^ {0,3}(#{1,6})[ \t]+(.+)$/u.exec(text);
    if (heading) {
      const level = heading[1].length;
      section = heading[2].trim().replace(/[ \t]+#+$/u, "").trim() || "Untitled heading";
      while (context && context.level >= level) context = context.parent;
      const siblings: Map<string, HeadingContext> = children.get(context) ?? new Map();
      children.set(context, siblings);
      const key = level + ":" + section;
      let node = siblings.get(key);
      if (!node) {
        node = {level, title: section, occurrences: 0, parent: context};
        siblings.set(key, node);
      }
      node.occurrences++;
      context = node;
      sections.add(section);
      continue;
    }
    if (!text.trim()) continue;
    sections.add(section);
    rows.push({ line: i + 1, section, context, text, normalized: normal(text) });
  }
  return { rows, sections: [...sections] };
}

const word = "[\\p{L}\\p{M}\\p{N}_]";
function phraseMatcher(phrase: string) {
  const escaped = normal(phrase).replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return new RegExp(`(?:^|[^${word.slice(1, -1)}])${escaped}(?!${word})`, "u");
}

export function reviewRole(markdown: string, brief: string, scope: string | null = null): RoleReport {
  const reqs = parseRequirements(brief);
  const { rows, sections } = evidenceLines(markdown);
  if (scope !== null && !sections.includes(scope)) throw new Error("That section no longer exists. Review all sections again.");
  const findings: Finding[] = reqs.map(req => {
    const matchers = req.aliases.map(phraseMatcher);
    let lines = 0;
    const evidence: Evidence[] = [];
    for (const row of rows) {
      if (scope !== null && scope !== row.section) continue;
      const index = matchers.findIndex(m => m.test(row.normalized));
      if (index === -1) continue;
      lines++;
      if (evidence.length < 8) {
        const text = row.text.trim();
        evidence.push({ line: row.line, section: row.section, excerpt: text.slice(0, 200), alias: req.aliases[index] });
      }
    }
    return { ...req, lines, evidence };
  });
  const required = findings.filter(f => f.required), preferred = findings.filter(f => !f.required);
  return { findings, sections, coverage: { required: required.length, requiredFound: required.filter(x => x.lines).length, preferred: preferred.length, preferredFound: preferred.filter(x => x.lines).length } };
}

export function roleReceipt(report: RoleReport, scope: string | null) {
  return JSON.stringify({ version: 1, scope, note: "Literal mentions only. Not a hiring score or proof of skill. Draft excerpts omitted.",
    coverage: report.coverage, requirements: report.findings.map(f => ({ phrase: f.term, priority: f.required ? "required" : "preferred", matchingLines: f.lines, citations: f.evidence.map(e => e.line) })) }, null, 2) + "\n";
}
