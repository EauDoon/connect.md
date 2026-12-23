import { headingText } from "@/lib/heading-anchors";
import { parseGuidedSection, type GuidedEntryKind, type GuidedEntryValue } from "@/lib/guided-sections";
import { humanFieldsFromMarkdown, markdownBody, scanMarkdownHeadings, splitFrontmatter, type DocumentKind } from "@/lib/markdown";

/**
 * JSON Resume (https://jsonresume.org/schema) export.
 *
 * The mapping never guesses. Dates move into startDate and endDate only when
 * the text is an unambiguous range, contact channels are included only when
 * the document discloses them publicly, and anything that has no place in the
 * target format is listed in `notes` so the person can see what was left out.
 */

export const JSON_RESUME_SCHEMA_URL = "https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json";

export type JsonResumeEntry = {
  name?: string;
  position?: string;
  institution?: string;
  studyType?: string;
  startDate?: string;
  endDate?: string;
  summary?: string;
  highlights?: string[];
};

export type JsonResume = {
  $schema: string;
  basics: {
    name: string;
    label?: string;
    email?: string;
    phone?: string;
    url?: string;
    summary?: string;
    location?: { city?: string; region?: string; countryCode?: string };
    profiles?: Array<{ network: string; url: string }>;
  };
  work: JsonResumeEntry[];
  education: JsonResumeEntry[];
  skills: Array<{ name: string }>;
  languages: Array<{ language: string; fluency?: string }>;
};

export type JsonResumeExport = { resume: JsonResume; notes: string[] };

const FLUENCY: Record<string, string> = {
  basic: "Basic",
  conversational: "Conversational",
  professional: "Professional",
  native_or_bilingual: "Native or bilingual"
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_WORD = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const DATE_TOKEN = `(?:${MONTH_WORD} [12]\\d{3}|[12]\\d{3}-(?:0[1-9]|1[0-2])|[12]\\d{3})`;
const DATE_RANGE = new RegExp(`^(${DATE_TOKEN})\\s*(?:to|until|[-\\u2013\\u2014])\\s*(${DATE_TOKEN}|present|now|current|today|ongoing)$`, "iu");
const SINCE = new RegExp(`^since (${DATE_TOKEN})$`, "iu");

function isoDate(token: string) {
  const words = token.toLowerCase().split(" ");
  if (words.length === 1) return token;
  return `${words[1]}-${String(MONTHS.indexOf(words[0].slice(0, 3)) + 1).padStart(2, "0")}`;
}

/** Read an explicit date range. A lone date stays text: it could be a start or an end. */
export function parseDateRange(text: string): { startDate: string; endDate?: string } | null {
  const value = text.trim().replace(/\s+/gu, " ");
  const since = SINCE.exec(value);
  if (since) return { startDate: isoDate(since[1]) };
  const match = DATE_RANGE.exec(value);
  if (!match) return null;
  const startDate = isoDate(match[1]);
  if (!/^[12]/u.test(match[2]) && !new RegExp(`^${MONTH_WORD} `, "iu").test(match[2])) return { startDate };
  const endDate = isoDate(match[2]);
  const precision = Math.min(startDate.length, endDate.length);
  // A reversed range is a typo in the source, so keep the text rather than export it as fact.
  return startDate.slice(0, precision) > endDate.slice(0, precision) ? null : { startDate, endDate };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function records(value: unknown) {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function isStarterReference(value: unknown) {
  return isRecord(value) && /^unspecified-/u.test(text(value.id));
}

function excerpt(source: string) {
  const line = source.replace(/\s+/gu, " ").trim();
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}...` : line;
}

type TrailingSource = { summary: string[]; highlights: string[]; omitted: string[] };

/** Sort the free-form Markdown after an entry into what the format can carry and what it cannot. */
function readTrailingSource(source: string): TrailingSource {
  const result: TrailingSource = { summary: [], highlights: [], omitted: [] };
  let fenced = false;
  for (const block of source.split(/\n{2,}/u).map((part) => part.replace(/^\n+|\s+$/gu, "")).filter(Boolean)) {
    const fences = (block.match(/^ {0,3}(?:`{3,}|~{3,})/gmu) ?? []).length;
    if (fenced || fences > 0) {
      if (fences % 2 === 1) fenced = !fenced;
      result.omitted.push(block);
      continue;
    }
    // A plain line continues the item before it, so a wrapped bullet stays whole.
    let target: string[] | null = null;
    for (const line of block.split("\n")) {
      if (/^(?:[-*_][ \t]*){3,}$/u.test(line)) target = null;
      else if (/^[-*+] +\S/u.test(line)) (target = result.highlights).push(line.slice(2).trim());
      else if (/^(?:#{1,6}(?:\s|$)|>|\||<|\s*(?:[-*+]|\d+[.)])\s)/u.test(line)) (target = result.omitted).push(line.trim());
      else if (target) target[target.length - 1] += ` ${line.trim()}`;
      else (target = /^\s/u.test(line) ? result.omitted : result.summary).push(line.trim());
    }
  }
  return result;
}

function entryFrom(value: GuidedEntryValue, trailing: TrailingSource): JsonResumeEntry {
  const context: string[] = [];
  let dates: { startDate: string; endDate?: string } | null = null;
  for (const segment of value.context.split(" · ").map((part) => part.trim()).filter(Boolean)) {
    const parsed: ReturnType<typeof parseDateRange> = dates ? null : parseDateRange(segment);
    if (parsed) dates = parsed;
    else context.push(segment);
  }
  const highlights = [...value.highlights, ...trailing.highlights];
  const work = value.kind === "experience";
  const summary = [context.join(" · "), ...trailing.summary, ...(work ? [] : highlights)].filter(Boolean).join("\n\n");
  const primary = headingText(value.primary);
  const secondary = headingText(value.secondary);
  return {
    ...(work ? { ...(secondary && { name: secondary }), position: primary } : { institution: primary, ...(secondary && { studyType: secondary }) }),
    ...dates,
    ...(summary && { summary }),
    ...(work && highlights.length > 0 && { highlights })
  };
}

function sectionEntries(source: string, kind: GuidedEntryKind, notes: string[]) {
  const label = kind === "experience" ? "Experience" : "Education";
  const entries: JsonResumeEntry[] = [];
  const blocks = parseGuidedSection(source, kind);
  const omit = (block: string) => notes.push(`${label}: "${excerpt(block)}" has no matching field and was left out.`);
  blocks.forEach((block, index) => {
    if (block.type === "raw") {
      // Text after a readable entry is handled with that entry.
      if (blocks[index - 1]?.type !== "guided" && block.source.trim()) omit(block.source);
      return;
    }
    const next = blocks[index + 1];
    // A raw block that opens with its own entry heading does not belong to this entry.
    const ownHeading = next?.type === "raw" && /^\s*### /u.test(next.source);
    if (ownHeading) omit(next.source);
    const value = { ...block.value, highlights: [...block.value.highlights] };
    let rest = next?.type === "raw" && !ownHeading ? next.source : "";
    if (/^\n[^\S\n]*\S/u.test(rest)) {
      // The text continues on the next line: read the wrapped bullet or paragraph as one.
      const last = value.highlights.pop();
      if (last !== undefined) rest = `- ${last}${rest}`;
      else if (value.context) {
        rest = `${value.context}${rest}`;
        value.context = "";
      }
    }
    const trailing = readTrailingSource(rest);
    trailing.omitted.forEach(omit);
    entries.push(entryFrom(value, trailing));
  });
  return entries;
}

function contactBasics(attributes: Record<string, unknown>) {
  const contact = isRecord(attributes.contact) ? attributes.contact : {};
  if (contact.disclosure !== "public") return {};
  const channels = records(contact.channels).map((channel) => ({ type: text(channel.type), value: text(channel.value), label: text(channel.label) })).filter((channel) => channel.value);
  const [website, ...otherUrls] = channels.filter((channel) => channel.type === "url");
  const email = channels.find((channel) => channel.type === "email")?.value;
  const phone = channels.find((channel) => channel.type === "phone")?.value;
  const profiles = otherUrls.map(({ value, label }) => ({ network: label || new URL(value).hostname, url: value }));
  return { ...(email && { email }), ...(phone && { phone }), ...(website && { url: website.value }), ...(profiles.length > 0 && { profiles }) };
}

/** Convert a draft that passed validation. Call it only when the draft has no blocking issues. */
export function toJsonResume(markdown: string, kind: DocumentKind): JsonResumeExport {
  const { attributes } = splitFrontmatter(markdown);
  const fields = humanFieldsFromMarkdown(markdown, kind);
  const notes: string[] = [];
  const location = isRecord(attributes.location) ? attributes.location : { label: fields.location };
  const city = text(location.city) || text(location.label);
  const basics: JsonResume["basics"] = {
    name: fields.name,
    label: fields.title || fields.headline,
    ...contactBasics(attributes),
    ...(fields.narrative && { summary: fields.narrative }),
    ...(!isStarterReference(location) && city && {
      location: {
        city,
        ...(text(location.region) && { region: text(location.region) }),
        ...(text(location.country_code) && { countryCode: text(location.country_code) })
      }
    })
  };
  const work = sectionEntries(fields.experience, "experience", notes);
  const education = sectionEntries(fields.education, "education", notes);
  const skills = Array.isArray(attributes.skills)
    ? attributes.skills.filter((skill) => !isStarterReference(skill)).map((skill) => typeof skill === "string" ? skill.trim() : isRecord(skill) ? text(skill.label) : "").filter(Boolean).map((name) => ({ name }))
    : [];
  const languages = records(attributes.languages).map((entry) => {
    const fluency = FLUENCY[text(entry.proficiency)];
    return { language: text(entry.label), ...(fluency && { fluency }) };
  }).filter((entry) => entry.language);

  if (fields.title && fields.headline) notes.push("Headline: the label field carries the professional title, so the headline was left out.");
  const mapped = new Set(["About", "Summary", "Experience", "Education", "Skills"]);
  for (const heading of scanMarkdownHeadings(markdownBody(markdown))) {
    if (heading.level === 2 && !mapped.has(heading.text.trim())) notes.push(`${headingText(heading.text)}: this section has no matching field and was left out.`);
  }
  return { resume: { $schema: JSON_RESUME_SCHEMA_URL, basics, work, education, skills, languages }, notes };
}
