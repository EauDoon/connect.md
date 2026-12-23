import { describe, expect, it } from "vitest";
import { parseLocalMarkdownDraft, LOCAL_MARKDOWN_FILE_MAX_BYTES } from "../lib/local-markdown-file";
import { profileStarter, resumeStarter } from "../lib/markdown";

describe("pasted draft import", () => {
  it("detects both kinds and normalizes line endings without converting content", () => {
    expect(parseLocalMarkdownDraft(profileStarter.replaceAll("\n", "\r\n"))).toEqual({ kind: "profile", markdown: profileStarter, unwrapped: false });
    expect(parseLocalMarkdownDraft(resumeStarter)).toEqual({ kind: "resume", markdown: resumeStarter, unwrapped: false });
  });
  it("rejects unsupported schemas, duplicate keys, NUL and excessive UTF-8 data", () => {
    expect(() => parseLocalMarkdownDraft("---\nschema: other\n---\n# Draft")).toThrow("schema");
    expect(() => parseLocalMarkdownDraft(profileStarter.replace("name: Your Name", "name: One\nname: Two"))).toThrow();
    expect(() => parseLocalMarkdownDraft(profileStarter + "\0")).toThrow("NUL");
    expect(() => parseLocalMarkdownDraft("😀".repeat(LOCAL_MARKDOWN_FILE_MAX_BYTES / 4 + 1))).toThrow("local-open limit");
  });
});

describe("pasted agent replies", () => {
  const fenced = (body: string, fence = "```", info = "markdown") => `${fence}${info}\n${body.trimEnd()}\n${fence}`;

  it("opens a file that an agent returned in a code block with text around it", () => {
    const reply = `Here is your profile:\n\n${fenced(profileStarter)}\n\nTell me if the role is right.`;
    expect(parseLocalMarkdownDraft(reply)).toEqual({ kind: "profile", markdown: profileStarter, unwrapped: true });
    expect(parseLocalMarkdownDraft(fenced(resumeStarter, "~~~~", "md")).markdown).toBe(resumeStarter);
    expect(parseLocalMarkdownDraft(reply.replaceAll("\n", "\r\n")).markdown).toBe(profileStarter);
  });

  it("accepts a byte order mark and blank lines before the frontmatter", () => {
    expect(parseLocalMarkdownDraft(`\uFEFF${profileStarter}`)).toEqual({ kind: "profile", markdown: profileStarter, unwrapped: false });
    expect(parseLocalMarkdownDraft(`\n  \n${profileStarter}`).markdown).toBe(profileStarter);
  });

  it("keeps a code block that belongs to the document", () => {
    const withCode = profileStarter.replace("## Skills", "```ts\nconst answer = 42;\n```\n\n## Skills");
    expect(parseLocalMarkdownDraft(fenced(withCode)).markdown).toBe(withCode);
    expect(parseLocalMarkdownDraft(fenced(withCode, "````")).markdown).toBe(withCode);
    // An unfenced draft is never rewritten, whatever it contains.
    expect(parseLocalMarkdownDraft(withCode)).toEqual({ kind: "profile", markdown: withCode, unwrapped: false });
  });

  it("refuses an ambiguous or cut-off block instead of shortening the draft", () => {
    const bareInnerFence = profileStarter.replace("## Skills", "```\nplain\n```\n\n## Skills");
    expect(() => parseLocalMarkdownDraft(fenced(bareInnerFence))).toThrow("Paste only the file");
    expect(() => parseLocalMarkdownDraft(`\`\`\`markdown\n${profileStarter}`)).toThrow("Paste only the file");
    // The reply stopped inside a plain code block, so its opening fence is not the end of the file.
    expect(() => parseLocalMarkdownDraft(`\`\`\`markdown\n${profileStarter}\n## Notes\n\n\`\`\`\nmake deploy`)).toThrow("Paste only the file");
  });

  it("still reports ordinary text as a document without frontmatter", () => {
    expect(() => parseLocalMarkdownDraft("Just a note")).toThrow(/[Ff]rontmatter/u);
  });
});
