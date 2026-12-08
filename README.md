<p align="center"><img src=".github/assets/banner.svg" alt="connect.md. A private, browser-only builder for portable professional Markdown. A person or their agent drafts a profile or resume, validates it, previews the sanitized Markdown and downloads the file. No account and no upload. Shown as a Markdown page that writes itself line by line while a person and an agent orbit it." width="100%"></p>

# connect.md

[![build](https://img.shields.io/github/actions/workflow/status/EauDoon/connect.md/ci.yml?branch=main)](https://github.com/EauDoon/connect.md/actions)
[![release](https://img.shields.io/github/v/release/EauDoon/connect.md?sort=semver)](https://github.com/EauDoon/connect.md/releases)
[![license](https://img.shields.io/github/license/EauDoon/connect.md)](https://github.com/EauDoon/connect.md/blob/main/LICENSE)
[![last commit](https://img.shields.io/github/last-commit/EauDoon/connect.md)](https://github.com/EauDoon/connect.md)

Draft a profile or résumé as a Markdown file you can take anywhere. The [guest editor](https://connect-md.vercel.app) validates the file, shows a sanitized preview, and lets you download it without an account or upload.

## Quick start

**With an assistant:** copy this if you want help drafting. No skill installation is required.

```text
Help me draft a connect.md profile or résumé. Read the guest guide at
https://connect-md.vercel.app/agent-readme.md and adapt the steps to the
tools available here before saving anything. Use only facts I provide or
approve; flag gaps. Use this workflow when I ask to create or update this
document, not for unrelated writing or job applications. If automatic
selection isn't available, I'll say “use connect.md.” Show me the Markdown
for review. Don't upload, publish, contact anyone, or overwrite an existing file.
```

**By hand:** open [Guided Mode](https://connect-md.vercel.app/human) or [Markdown Mode](https://connect-md.vercel.app/md). Start fresh or reopen a local `.md` file. Check the preview and validation messages, then download your draft. Before a big edit, save a checkpoint so you can compare and undo.

**Download before you reload or close the tab.** Drafts and checkpoints live in memory. A clipboard copy or review report is not a saved source file. See [guest drafting and recovery](docs/guest-drafting.md).

## Run locally

Use Node 22. From the repository root:

```sh
cd apps/web
cp .env.example .env.local
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). No database is needed for guest drafting. From the same directory, run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` to check a change.

## Architecture

```mermaid
flowchart LR
    Browser([Browser]) --> Web["apps/web: Next.js guest UI"]
    Web --> Network["Optional Next.js network handlers"]
    Network --> NetworkDB["Optional network PostgreSQL"]
    Api["Retained apps/api: FastAPI reference"] --> Schemas["packages/markdown-schemas"]
    Api --> Infra["Retained infra: Postgres, Meilisearch, nginx"]
    Api --> Storage["storage"]
```

The [architecture map](https://connect-md.vercel.app/architecture.html) follows a draft from editor to download. [Markdown formats](packages/markdown-schemas/) define the file contract. The [network API](docs/network-agent-api.md) for accounts, discovery, and messaging needs a separately configured database; source code alone does not establish live availability. The older FastAPI and Compose stack is retained for reference, not deployed as part of the guest site.

[Deploy the web app](docs/vercel-deployment.md) · [MIT License](LICENSE)
