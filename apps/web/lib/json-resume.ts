import type { Definition, List, Nodes, RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

import { humanFieldsFromMarkdown, isStarterReference, markdownBody, splitFrontmatter, type DocumentKind } from "@/lib/markdown";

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
    location?: { address?: string; city?: string; region?: string; countryCode?: string };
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

function excerpt(source: string) {
  const line = source.replace(/\s+/gu, " ").trim();
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}...` : line;
}

const parser = unified().use(remarkParse).use(remarkGfm).freeze();

type Reader = {
  /** Plain text on one line. A link keeps its address, because the format has no markup. */
  text: (node: Nodes) => string;
  /** The same text with its source line breaks. */
  lines: (node: Nodes) => string[];
  source: (node: RootContent) => string;
};

function readerFor(body: string, nodes: RootContent[]): Reader {
  const definitions = new Map(nodes.filter((node): node is Definition => node.type === "definition").map((node) => [node.identifier, node.url]));
  const plain = (node: Nodes): string => {
    if (node.type === "break") return "\n";
    if (node.type === "text" || node.type === "inlineCode") return node.value;
    const image = node.type === "image" || node.type === "imageReference";
    if (!image && !("children" in node)) return "";
    const label = image ? node.alt ?? "" : node.children.map(plain).join("");
    const address = node.type === "link" || node.type === "image" ? node.url : node.type === "linkReference" || node.type === "imageReference" ? definitions.get(node.identifier) ?? "" : "";
    const url = address.replace(/^mailto:/iu, "");
    if (!/^(?:https?:\/\/|mailto:)/iu.test(address) || label === url || url.endsWith(`://${label}`)) return label;
    return label ? `${label} (${url})` : url;
  };
  return {
    text: (node) => plain(node).replace(/\s+/gu, " ").trim(),
    lines: (node) => plain(node).split("\n").map((line) => line.trim()).filter(Boolean),
    source: (node) => body.slice(node.position?.start.offset ?? 0, node.position?.end.offset ?? 0)
  };
}

/** Item texts of a list. Anything nested deeper goes to `omit`. */
function listItems(list: List, reader: Reader, omit: (source: string) => void) {
  return list.children.flatMap((item) => {
    const paragraphs = item.children.filter((node) => node.type === "paragraph");
    item.children.filter((node) => node.type !== "paragraph").forEach((node) => omit(reader.source(node)));
    const value = paragraphs.map(reader.text).filter(Boolean).join(" ");
    return value ? [value] : [];
  });
}

type EntryKind = "experience" | "education";

function entryFrom(kind: EntryKind, heading: string, nodes: RootContent[], reader: Reader, omit: (source: string) => void): JsonResumeEntry {
  const [primary, ...rest] = heading.split(" · ").map((part) => part.trim());
  const secondary = rest.join(" · ");
  const work = kind === "experience";
  const context: string[] = [];
  const paragraphs: string[] = [];
  const highlights: string[] = [];
  let dates: { startDate: string; endDate?: string } | null = null;
  nodes.forEach((node, index) => {
    if (node.type === "paragraph") {
      const [first = "", ...others] = reader.lines(node);
      const labelled = first.startsWith("Context: ");
      const segments = first.replace(/^Context: /u, "").split(" · ").map((part) => part.trim()).filter(Boolean);
      if (index === 0 && (labelled || segments.some(parseDateRange))) {
        for (const segment of segments) {
          const parsed: ReturnType<typeof parseDateRange> = dates ? null : parseDateRange(segment);
          if (parsed) dates = parsed;
          else context.push(segment);
        }
        if (others.length > 0) paragraphs.push(others.join(" "));
      } else paragraphs.push(reader.text(node));
    } else if (node.type === "list") highlights.push(...listItems(node, reader, omit));
    else omit(reader.source(node));
  });
  const details = [context.join(" · "), ...paragraphs].filter(Boolean);
  // An education entry has dates but no free text field in this format.
  if (!work) [...details, ...highlights].forEach((detail) => omit(`${primary}: ${detail}`));
  const summary = work ? details.join("\n\n") : "";
  return {
    ...(work ? { ...(secondary && { name: secondary }), position: primary } : { institution: primary, ...(secondary && { studyType: secondary }) }),
    ...(dates ?? {}),
    ...(summary && { summary }),
    ...(work && highlights.length > 0 && { highlights })
  };
}

function sectionEntries(kind: EntryKind, nodes: RootContent[], reader: Reader, omit: (source: string) => void) {
  const entries: Array<{ heading: string; nodes: RootContent[] }> = [];
  for (const node of nodes) {
    if (node.type === "heading" && node.depth === 3) entries.push({ heading: reader.text(node), nodes: [] });
    else if (entries.length > 0) entries[entries.length - 1].nodes.push(node);
    else omit(reader.source(node));
  }
  return entries.map((entry) => entryFrom(kind, entry.heading, entry.nodes, reader, omit));
}

function contactBasics(attributes: Record<string, unknown>, notes: string[]) {
  const contact = isRecord(attributes.contact) ? attributes.contact : {};
  const channels = records(contact.channels).map((channel) => ({ type: text(channel.type), value: text(channel.value), label: text(channel.label) })).filter((channel) => channel.value);
  if (contact.disclosure !== "public") {
    if (channels.length > 0) notes.push("Contact: these channels are not marked public, so they were left out.");
    return {};
  }
  const [website, ...otherUrls] = channels.filter((channel) => channel.type === "url");
  const email = channels.find((channel) => channel.type === "email");
  const phone = channels.find((channel) => channel.type === "phone");
  for (const channel of channels) {
    if (channel.type !== "url" && channel !== email && channel !== phone) notes.push(`Contact: "${excerpt(channel.label ? `${channel.label}: ${channel.value}` : channel.value)}" has no matching field and was left out.`);
  }
  const profiles = otherUrls.map(({ value, label }) => ({ network: label || new URL(value).hostname, url: value }));
  return { ...(email && { email: email.value }), ...(phone && { phone: phone.value }), ...(website && { url: website.value }), ...(profiles.length > 0 && { profiles }) };
}

/** Structured details that a person filled in and that JSON Resume cannot hold. */
function unmappedDetails(attributes: Record<string, unknown>) {
  const named = (value: unknown) => records(value).some((entry) => !isStarterReference(entry));
  // The starter's seniority says "Not disclosed", so it holds no detail to report.
  const undisclosed = (value: unknown) => isStarterReference(value) || (isRecord(value) && text(value.id) === "not-disclosed" && text(value.label) === "Not disclosed");
  const status = (value: unknown) => isRecord(value) && text(value.status) !== "" && value.status !== "not_disclosed";
  return [
    named(attributes.occupations) && "occupations",
    named(attributes.industries) && "industries",
    isRecord(attributes.seniority) && !undisclosed(attributes.seniority) && "seniority",
    Array.isArray(attributes.work_modes) && attributes.work_modes.length > 0 && "work modes",
    status(attributes.availability) && "availability",
    named(attributes.open_to) && "open to",
    named(attributes.organizations) && "organizations",
    status(attributes.public_representation) && "representation"
  ].filter((name): name is string => Boolean(name));
}

/** Convert a draft that passed validation. Call it only when the draft has no blocking issues. */
export function toJsonResume(markdown: string, kind: DocumentKind): JsonResumeExport {
  const { attributes } = splitFrontmatter(markdown);
  const fields = humanFieldsFromMarkdown(markdown, kind);
  const notes: string[] = [];
  const body = markdownBody(markdown);
  const nodes = parser.parse(body).children;
  const reader = readerFor(body, nodes);
  const omitFrom = (label: string) => (source: string) => { notes.push(`${label}: "${excerpt(source)}" has no matching field and was left out.`); };

  const introduction: RootContent[] = [];
  const sections: Array<{ title: string; nodes: RootContent[] }> = [];
  for (const node of nodes) {
    if (node.type === "thematicBreak" || node.type === "definition" || (node.type === "heading" && node.depth === 1)) continue;
    if (node.type === "heading" && node.depth === 2) sections.push({ title: reader.text(node), nodes: [] });
    else (sections[sections.length - 1]?.nodes ?? introduction).push(node);
  }
  introduction.forEach((node) => omitFrom("Text above the first section")(reader.source(node)));

  const skills = Array.isArray(attributes.skills)
    ? attributes.skills.filter((skill) => !isStarterReference(skill)).map((skill) => typeof skill === "string" ? skill.trim() : isRecord(skill) ? text(skill.label) : "").filter(Boolean)
    : [];
  const knownSkills = new Set([...skills, ...fields.skills].map((skill) => skill.toLowerCase()));
  const narrativeTitle = kind === "profile" ? "About" : "Summary";
  const narrative: string[] = [];
  const work: JsonResumeEntry[] = [];
  const education: JsonResumeEntry[] = [];
  for (const section of sections) {
    const omit = omitFrom(section.title);
    if (section.title === "Experience") work.push(...sectionEntries("experience", section.nodes, reader, omit));
    else if (section.title === "Education") education.push(...sectionEntries("education", section.nodes, reader, omit));
    else if (section.title === narrativeTitle || section.title === "Skills") {
      for (const node of section.nodes) {
        const items = node.type === "paragraph" ? [reader.text(node)] : node.type === "list" ? listItems(node, reader, omit) : null;
        if (!items) omit(reader.source(node));
        else if (section.title === "Skills") {
          // The export takes skills from the frontmatter, so report any that only the text names.
          items.filter((item) => !knownSkills.has(item.toLowerCase()) && !item.split(",").every((part) => knownSkills.has(part.trim().toLowerCase()))).forEach(omit);
        } else narrative.push(node.type === "list" ? items.map((item) => `- ${item}`).join("\n") : items[0]);
      }
    } else notes.push(`${section.title}: this section has no matching field and was left out.`);
  }

  const location = isRecord(attributes.location) ? attributes.location : { label: fields.location };
  const city = text(location.city);
  const locationLabel = text(location.label);
  const placed = !isStarterReference(location) && Boolean(city || locationLabel);
  // A label is free text, so it is a city only when the document says so.
  if (placed && city && locationLabel && !locationLabel.includes(city)) omitFrom("Location")(locationLabel);
  if (placed && text(location.timezone)) omitFrom("Location")(text(location.timezone));
  const summary = narrative.filter(Boolean).join("\n\n");
  const basics: JsonResume["basics"] = {
    name: fields.name,
    label: fields.title || fields.headline,
    ...contactBasics(attributes, notes),
    ...(summary && { summary }),
    ...(placed && {
      location: {
        ...(city ? { city } : { address: locationLabel }),
        ...(text(location.region) && { region: text(location.region) }),
        ...(text(location.country_code) && { countryCode: text(location.country_code) })
      }
    })
  };
  const languages = records(attributes.languages).filter((entry) => !isStarterReference(entry)).map((entry) => {
    const fluency = FLUENCY[text(entry.proficiency)];
    return { language: text(entry.label), ...(fluency && { fluency }) };
  }).filter((entry) => entry.language);

  if (fields.title && fields.headline) notes.push("Headline: the label field carries the professional title, so the headline was left out.");
  const details = unmappedDetails(attributes);
  if (details.length > 0) notes.push(`Professional details: ${details.join(", ")} have no matching field and were left out.`);
  return { resume: { $schema: JSON_RESUME_SCHEMA_URL, basics, work, education, skills: skills.map((name) => ({ name })), languages }, notes };
}
