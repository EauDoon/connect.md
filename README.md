<p align="center"><img src=".github/assets/banner.svg" alt="connect.md. A private, browser-only builder for portable professional Markdown. A person or their agent drafts a profile or resume, validates it, previews the sanitized Markdown and downloads the file. No account and no upload. Shown as a Markdown page that writes itself line by line while a person and an agent orbit it." width="100%"></p>

# connect.md

[![build](https://img.shields.io/github/actions/workflow/status/EauDoon/connect.md/ci.yml?branch=main)](https://github.com/EauDoon/connect.md/actions)
[![release](https://img.shields.io/github/v/release/EauDoon/connect.md?sort=semver)](https://github.com/EauDoon/connect.md/releases)
[![license](https://img.shields.io/github/license/EauDoon/connect.md)](https://github.com/EauDoon/connect.md/blob/main/LICENSE)
[![last commit](https://img.shields.io/github/last-commit/EauDoon/connect.md)](https://github.com/EauDoon/connect.md)

**A private, browser-only builder for portable professional Markdown.**

Production: [connect-md.vercel.app](https://connect-md.vercel.app)

The guest product is a self-contained Next.js workflow on Vercel. It helps a person or
their agent prepare a profile or resume, validate it, preview the sanitized
Markdown, and download the .md file. There is no account, database, upload,
publishing, messaging, analytics, or server-side document storage in the guest
drafting workflow at `/human` and `/md`.

The source also contains optional network account, discovery, and messaging
routes. Those require a separately configured network database. Route source
and a successful build do not establish that a production network service is
configured or operational. The guest workflow does not depend on those services.

## Quick start

The active production path is the Next.js app at `apps/web`. It runs locally
without the optional network services.

```text
cd apps/web
cp .env.example .env.local
npm ci
npm run dev
```

Open http://localhost:3000. No service account or backend is required.

To verify the build:

```text
cd apps/web
npm run lint
npm run typecheck
npm test
npm run build
```

## Architecture

Open the [architecture map](https://connect-md.vercel.app/architecture.html) to follow a draft through its editor, preview and download. The optional network and retained reference stack have separate paths. Each component links to the code behind it. The map also ships in `apps/web/public/architecture.html`.

The repository is a monorepo. The diagram below shows how the top-level
directories and compose files relate at runtime.

```mermaid
flowchart LR
    Browser([Browser]) --> Web["apps/web: Next.js guest UI"]
    Web --> Network["Optional Next.js network handlers"]
    Network --> NetworkDB["Optional network PostgreSQL"]
    Api["Retained apps/api: FastAPI reference"] --> Schemas["packages/markdown-schemas"]
    Api --> Infra["Retained infra: Postgres, Meilisearch, nginx"]
    Api --> Storage["storage"]
```

The guest workflow at `/human` and `/md` runs entirely in the browser. The
optional account, profile, contact, and messaging product uses Next.js route
handlers under `/api/network/v1` and one PostgreSQL database. It does not call
FastAPI, Clerk, Meilisearch, or the retained worker services. Agents act for an
account only through owner-issued scoped grants; the
[network agent API reference](docs/network-agent-api.md) is their contract.

`apps/api`, `infra`, `compose.yaml`, and `compose.prod.yaml` retain the older
reference platform and its tests. Their deployment and acceptance documents
apply to that stack only. See [ADR 0002](docs/decisions/0002-consent-first-network-mvp.md)
and the [Vercel deployment guide](docs/vercel-deployment.md) for the active
network boundary and its separate launch checks.

## What works

For the next guest-editor release, review replacements separately in the body or YAML frontmatter before applying them. An empty metadata header does not hide the body; an unclosed header disables scoped replacement. The release check is a round trip through both scopes without changing the other region or its delimiters.

- In Markdown Mode, freeze a role brief and draft, review contextual evidence, track gaps, reconcile revisions, and close or restore a local role case. Switch guest editors to keep the case in the same tab, or compare it with a selected closed backup. Inspect a backup checksum and source differences before recovery, and review the recorded history for each requirement.
- Guided profile and resume composition in Human Mode.
- Local reopening of an existing UTF-8 `.md` file.
- Direct Markdown editing with the existing schema validation, whose issues link to the source line that caused them.
- Sanitized local preview.
- Local .md download after validation.
- A bounded agent drafting runbook at /agent-readme.md.
- A concise machine-readable site map at /llms.txt.
- Five named, in-memory checkpoints with comparison and deliberate restoration.
- Multi-hunk line comparisons for checkpoints, the last download, and replacement reviews.
- Local import of complete pasted profile or resume Markdown.
- A plain-text editor alternative and a clickable source outline.
- Draft length, advisory writing suggestions, and sensitive-sharing pattern checks.
- Markdown copy to the system clipboard, with explicit failure feedback and a
  reminder that the operating system may normalize line endings.
- Sanitized print preview, excluding frontmatter and editor controls.
- Local review reports with a SHA-256 fingerprint of the exact draft bytes.
- Downloadable recovery sessions for unfinished source and checkpoints, with reviewed restoration.
- Replacement undo, checkpoint rename/source download, and literal source find/replace.
- Review-to-source navigation, focused editor layouts, custom export names, and comparison with the last Markdown download.
- Case/word/body search filters with reviewed, undoable replacements.
- In the Markdown editor, filter the outline by label and heading level, page through long outlines, or jump directly to a source line. Review a section excerpt with its descendants or stop at its first child heading before downloading. Long excerpts can be read one page at a time.
- Heading and link portability review, including reference-style links and broken in-document anchors, plus unfinished Markdown source backups.
- In-document heading links that work in the preview without changing the address bar.

See [Guest drafting tools](docs/guest-drafting.md) for recovery limits and the complete local workflow.

Draft state lives only in React memory. Switching between /human and /md
preserves it during the current page session. After an edit, the browser warns
before a full reload or tab close; download before leaving because accepting
that warning erases the draft. Checkpoints also disappear on reload, even after
the current draft is downloaded. A clipboard copy or review report does not save
the source file. Clipboard history and synchronization follow your device settings.

## Try a revision safely

1. Open or paste your `.md` file in either drafting mode.
2. Expand Session checkpoints, name the current version, and keep it.
3. Edit in Guided Mode, the code editor, or the plain-text editor.
4. Compare the checkpoint against the current draft before deciding to restore it.
5. Inspect validation, Sharing review, and Writing review. The latter two are
   bounded heuristics, not fact checking or a security clearance.
6. Download the Markdown source. Optionally print its sanitized body or save a
   review report. The report excludes document text and must be regenerated after edits.

## Deploy

The Vercel project uses apps/web as its Root Directory, npm ci to install, and
npm run build to build. For the guest-only deployment, its application environment variable is:

    NEXT_PUBLIC_SITE_URL=https://connect-md.vercel.app

See [docs/vercel-deployment.md](docs/vercel-deployment.md) for the deployment
and acceptance sequence.

## Repository map

| Path | Status |
| --- | --- |
| apps/web | Active standalone Vercel site |
| packages/markdown-schemas | Active Markdown formats and fixtures |
| apps/api, infra, backend-oriented docs | Retained source; not part of the Vercel production deployment |

Seventeen retired backend-era route families are blocked by Next.js middleware
with a bounded, non-indexable 404. The optional network routes (`/account`,
`/network`, `/discover`, `/inbox`, `/conversations`, `/p`, and `/api/network/v1`)
are outside that retired-route list. Database-dependent operations require
configuration; this repository alone is not evidence of their live availability.

## License

Licensed under the [MIT License](LICENSE).
