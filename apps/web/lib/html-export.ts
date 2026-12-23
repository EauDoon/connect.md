import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

import { headingText, rehypeHeadingAnchors } from "@/lib/heading-anchors";
import { humanFieldsFromMarkdown, markdownBody, scanMarkdownHeadings, splitFrontmatter, type DocumentKind } from "@/lib/markdown";

/**
 * Self-contained web page export. The file carries its own styles, runs no
 * script, requests nothing from the network, and forbids both in its own
 * Content-Security-Policy. The body goes through the same sanitizer as the
 * live preview, and remote images are replaced with their alternative text.
 */

type HastNode = { type: string; tagName?: string; value?: string; properties?: Record<string, unknown>; children?: HastNode[] };

function hastText(node: HastNode): string {
  return node.type === "text" ? node.value ?? "" : (node.children ?? []).map(hastText).join("");
}

function isElement(node: HastNode | undefined, tagName: string) {
  return node?.type === "element" && node.tagName === tagName;
}

/** Turn the sanitized tree into the page's document structure. It adds only fixed class names and heading ids. */
function rehypeDocumentLayout() {
  const visit = (node: HastNode) => {
    node.children?.forEach((child, index, siblings) => {
      const properties = child.properties ??= {};
      if (typeof properties.dataMdAnchor === "string") {
        // The footnotes heading already has the id that its references describe.
        properties.id ??= properties.dataMdAnchor;
        delete properties.dataMdAnchor;
      }
      if (isElement(child, "a")) properties.rel = "ugc nofollow noreferrer";
      if (isElement(child, "img")) {
        const alt = typeof properties.alt === "string" ? properties.alt : "";
        siblings[index] = { type: "element", tagName: "em", properties: {}, children: [{ type: "text", value: alt ? `[Image not included: ${alt}]` : "[Image not included]" }] };
        return;
      }
      visit(child);
    });
  };
  return (tree: HastNode) => {
    visit(tree);
    const elements = (tree.children ?? []).filter((node) => node.type === "element");
    elements.forEach((node, index) => {
      const previous = elements[index - 1];
      // Guided entries store dates and place on a "Context:" line below the role.
      const first = node.children?.[0];
      if (isElement(node, "p") && isElement(previous, "h3") && first?.type === "text" && first.value?.startsWith("Context: ")) {
        first.value = first.value.slice("Context: ".length);
        node.properties = { ...node.properties, className: ["context"] };
      }
      if (isElement(node, "ul") && isElement(previous, "h2") && hastText(previous).trim() === "Skills") {
        node.properties = { ...node.properties, className: ["tags"] };
      }
    });
  };
}

function renderer(titles: string[]) {
  return unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype)
    // Raw HTML is dropped before this point, so the only ids here are the
    // footnote ids that remark-rehype has already prefixed.
    .use(rehypeSanitize, { ...defaultSchema, clobberPrefix: "" })
    .use(rehypeHeadingAnchors, { seed: titles })
    .use(rehypeDocumentLayout)
    .use(rehypeStringify);
}

/** Sanitized HTML for a document body, without its level-one title. */
export function renderBodyHtml(markdown: string) {
  const body = markdownBody(markdown);
  const title = scanMarkdownHeadings(body).find((heading) => heading.level === 1);
  const content = title ? `${body.slice(0, title.start)}${body.slice(title.end)}` : body;
  return String(renderer(title ? [headingText(title.text)] : []).processSync(content));
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/gu, (character) => `&#${character.charCodeAt(0)};`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function contactLinks(attributes: Record<string, unknown>) {
  const contact = isRecord(attributes.contact) ? attributes.contact : {};
  if (contact.disclosure !== "public" || !Array.isArray(contact.channels)) return [];
  return contact.channels.filter(isRecord).flatMap((channel) => {
    const value = typeof channel.value === "string" ? channel.value.trim() : "";
    if (!value) return [];
    const label = typeof channel.label === "string" ? channel.label.trim() : "";
    const href = channel.type === "email" ? `mailto:${value}` : channel.type === "phone" ? `tel:${value.replace(/[^+\d]/gu, "")}` : value;
    // Only fixed schemes become links; a platform name stays plain text.
    const prefix = label ? `${escapeHtml(label)}: ` : "";
    if (!/^(?:https?:\/\/|mailto:|tel:)/iu.test(href)) return [`${prefix}${escapeHtml(value)}`];
    const shown = value.replace(/^https?:\/\/(?:www\.)?/iu, "").replace(/\/$/u, "");
    return [`${prefix}<a href="${escapeHtml(href)}" rel="noreferrer">${escapeHtml(shown)}</a>`];
  });
}

const PAGE_STYLES = `
:root{color-scheme:light dark;--paper:#fbfcfa;--ink:#14201b;--soft:#53615a;--rule:#d9dfda;--accent:#1d6b43}
@media (prefers-color-scheme:dark){:root{--paper:#101312;--ink:#e9eeea;--soft:#a3aea7;--rule:#2b322e;--accent:#a9dc8b}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:1.0625rem/1.65 ui-sans-serif,system-ui,"Segoe UI",Helvetica,Arial,sans-serif;overflow-wrap:anywhere}
main{max-width:44rem;margin:0 auto;padding:clamp(2rem,8vw,5rem) 1.25rem}
header{padding-bottom:1.75rem;border-bottom:1px solid var(--rule)}
h1{margin:0;font-size:clamp(2rem,7vw,3rem);line-height:1.08;letter-spacing:-.03em}
.headline{margin:.75rem 0 0;font-size:1.2rem;line-height:1.45}
.meta{display:flex;flex-wrap:wrap;gap:.25rem 1.25rem;margin:1rem 0 0;padding:0;list-style:none;color:var(--soft);font-size:.95rem}
h2{margin:2.5rem 0 .75rem;font-size:1.3rem;line-height:1.25;letter-spacing:-.015em}
h3{margin:1.6rem 0 .1rem;font-size:1.0625rem;line-height:1.4}
h2+h3{margin-top:0}
p,ul,ol{margin:.6rem 0}
.context{margin:0;color:var(--soft);font-size:.95rem}
ul,ol{padding-left:1.25rem}
li+li{margin-top:.25rem}
.tags{display:flex;flex-wrap:wrap;gap:.5rem;padding:0;list-style:none}
.tags li{margin:0;padding:.2rem .7rem;border:1px solid var(--rule);border-radius:.4rem;font-size:.95rem}
a{color:var(--accent);text-underline-offset:.2em}
blockquote{margin:1rem 0;padding-left:1rem;border-left:1px solid var(--rule);color:var(--soft)}
pre{overflow-x:auto;padding:1rem;border:1px solid var(--rule);border-radius:.4rem}
code{font:.9em/1.5 ui-monospace,Menlo,Consolas,monospace}
table{display:block;overflow-x:auto;border-collapse:collapse}
th,td{padding:.4rem .75rem;border:1px solid var(--rule);text-align:left}
.footnotes{margin-top:2.5rem;padding-top:1rem;border-top:1px solid var(--rule);font-size:.95rem}
.sr-only{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media print{:root{--paper:#fff;--ink:#000;--soft:#444;--rule:#bbb;--accent:#000}@page{margin:16mm}body{font-size:10.5pt;line-height:1.45}main{max-width:none;padding:0}h2{margin-top:1.4rem}h2,h3,.context{break-after:avoid}li,blockquote,pre{break-inside:avoid}}
`.trim();

/** Build the full page. Call it only for a draft with no blocking validation issues. */
export function toStandaloneHtml(markdown: string, kind: DocumentKind) {
  const { attributes } = splitFrontmatter(markdown);
  const fields = humanFieldsFromMarkdown(markdown, kind);
  const location = isRecord(attributes.location) && /^unspecified-/u.test(String(attributes.location.id)) ? "" : fields.location;
  const meta = [fields.title && fields.headline ? escapeHtml(fields.title) : "", location ? escapeHtml(location) : "", ...contactLinks(attributes)].filter(Boolean);
  const headline = fields.headline || fields.title;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
${fields.visibility === "public" ? "" : '<meta name="robots" content="noindex">\n'}<title>${escapeHtml(fields.name)}</title>
<meta name="description" content="${escapeHtml(headline)}">
<style>${PAGE_STYLES}</style>
</head>
<body>
<main>
<header>
<h1>${escapeHtml(fields.name)}</h1>
<p class="headline">${escapeHtml(headline)}</p>
${meta.length ? `<ul class="meta">${meta.map((item) => `<li>${item}</li>`).join("")}</ul>\n` : ""}</header>
${renderBodyHtml(markdown).trim()}
</main>
</body>
</html>
`;
}
