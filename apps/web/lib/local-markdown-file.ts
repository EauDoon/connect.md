import {
  frontmatterParseIssue,
  normaliseDraftSource,
  PROFILE_RESUME_MAX_UTF8_BYTES,
  splitFrontmatter,
  type DocumentKind,
} from "@/lib/markdown";

export type LocalMarkdownDraft = {
  kind: DocumentKind;
  markdown: string;
  /** True when text around a fenced file was left out. */
  unwrapped: boolean;
};

export const LOCAL_MARKDOWN_FILE_MAX_BYTES = PROFILE_RESUME_MAX_UTF8_BYTES * 2;

export function localMarkdownFilenameIssue(filename: string) {
  return /\.md$/iu.test(filename.trim()) ? null : "Choose a Markdown file with a .md extension.";
}

export function localMarkdownFileSizeIssue(byteLength: number) {
  return byteLength > LOCAL_MARKDOWN_FILE_MAX_BYTES
    ? `The file exceeds the ${LOCAL_MARKDOWN_FILE_MAX_BYTES.toLocaleString("en-US")} byte local-open limit.`
    : null;
}

export function decodeLocalMarkdownFile(buffer: ArrayBuffer) {
  const sizeIssue = localMarkdownFileSizeIssue(buffer.byteLength);
  if (sizeIssue) throw new Error(sizeIssue);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new Error("The file must be valid UTF-8 text.");
  }
}

const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})(.*)$/u;

/**
 * Agents usually return a file inside one Markdown code block, often with a
 * sentence before or after it. Find that file. When the end of the block is
 * ambiguous, refuse: a silently shortened draft is worse than an extra step.
 */
export function unwrapAgentReply(source: string): { source: string; unwrapped: boolean } {
  const text = source.replace(/^\uFEFF/u, "");
  const lines = text.split(/\r\n?|\n/u);
  const first = lines.findIndex((line) => line.trim());
  if (first < 0) return { source, unwrapped: false };
  if (lines[first].trimEnd() === "---") {
    return { source: first === 0 ? text : lines.slice(first).join("\n"), unwrapped: false };
  }

  const open = lines.findIndex((line, index) => FENCE_LINE.test(line) && lines[index + 1]?.trim() === "---");
  if (open < 0) return { source: text, unwrapped: false };
  const marker = FENCE_LINE.exec(lines[open])![1];
  const isMarker = (line: string) => {
    const match = FENCE_LINE.exec(line);
    return match && match[1][0] === marker[0] && match[1].length >= marker.length ? match[2].trim() : null;
  };

  let nested = false;
  let close = -1;
  for (let index = open + 1; index < lines.length; index += 1) {
    const info = isMarker(lines[index]);
    if (info === null) continue;
    if (nested) nested = info !== "";
    else if (info) nested = true;
    else {
      close = index;
      break;
    }
  }
  // A three-character fence can also open a code block inside the file. Text
  // directly under it then belongs to the file, so the reply was cut off.
  const continues = marker.length === 3 && Boolean(lines[close + 1]?.trim());
  const ambiguous = close >= 0 && (continues || lines.slice(close + 1).some((line) => isMarker(line) !== null));
  if (nested || close < 0 || ambiguous) {
    throw new Error("The end of the code block is not clear. Paste only the file, from the first --- line to its last line.");
  }
  return { source: `${lines.slice(open + 1, close).join("\n")}\n`, unwrapped: true };
}

export function parseLocalMarkdownDraft(input: string): LocalMarkdownDraft {
  // Check the size before any other work on the text.
  const sizeIssue = localMarkdownFileSizeIssue(new TextEncoder().encode(input).length);
  if (sizeIssue) throw new Error(sizeIssue);
  const { source, unwrapped } = unwrapAgentReply(input);
  if (source.includes("\0")) throw new Error("The draft contains a NUL character. Paste or open a plain-text Markdown document.");
  const parseIssue = frontmatterParseIssue(source);
  if (parseIssue) throw new Error(parseIssue);

  const { attributes } = splitFrontmatter(source);
  const kind = attributes.schema === "connect.md/profile"
    ? "profile"
    : attributes.schema === "connect.md/resume"
      ? "resume"
      : null;
  if (!kind) throw new Error("The file schema must be connect.md/profile or connect.md/resume.");

  return { kind, markdown: normaliseDraftSource(source), unwrapped };
}
