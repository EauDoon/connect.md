<p align="center"><img src=".github/assets/banner.svg" alt="connect.md. A private, browser-only builder for portable professional Markdown. A person or their agent drafts a profile or resume, validates it, previews the sanitized Markdown and downloads the file. No account and no upload. Shown as a Markdown page that writes itself line by line while a person and an agent orbit it." width="100%"></p>

# connect.md

[![build](https://img.shields.io/github/actions/workflow/status/EauDoon/connect.md/ci.yml?branch=main)](https://github.com/EauDoon/connect.md/actions)
[![release](https://img.shields.io/github/v/release/EauDoon/connect.md?sort=semver)](https://github.com/EauDoon/connect.md/releases)
[![license](https://img.shields.io/github/license/EauDoon/connect.md)](https://github.com/EauDoon/connect.md/blob/main/LICENSE)

Write a professional profile or resume in your browser and keep it as one Markdown file. When someone asks for another format, download the same draft as a web page or JSON Resume, or print it to PDF.

**[Open connect.md](https://connect-md.vercel.app)**. There is no account, and your draft is never uploaded.

![Markdown mode: the source of an example profile on the left, the validation result and the finished document on the right](.github/assets/markdown-mode.png)

## Start

**With an assistant.** Paste this into ChatGPT, Claude, or any assistant that can read a web page:

```text
Read https://connect-md.vercel.app/agent-readme.md and help me draft a
connect.md profile or resume. Ask me for my CV or work history first. Use
only facts I give you, and list anything you are not sure about. Show me the
complete Markdown file. Do not upload, publish, or contact anyone.
```

Copy the whole reply. In the [editor](https://connect-md.vercel.app/md), choose **Paste a complete Markdown draft**. The editor finds the file inside the reply and checks it.

**By hand.** Open [Guided mode](https://connect-md.vercel.app/human) and fill in the form, or [Markdown mode](https://connect-md.vercel.app/md) and edit the text. **Load example** opens a finished document that you can change.

![Guided mode: a form on the left updates the finished document on the right](.github/assets/guided-mode.png)

> [!IMPORTANT]
> Download the `.md` file before you reload or close the tab. Drafts and checkpoints live only in that tab.

## What you can download

| Format | Use it for |
| --- | --- |
| Markdown | The file you edit and keep. Open it again at any time. |
| Web page | One HTML file with its own styles. It runs no script and loads nothing from the network. |
| JSON Resume | Tools and themes that read [JSON Resume](https://jsonresume.org). The page lists each part that the format cannot hold. |
| PDF | Choose **Print preview**, then **Save as PDF** in your browser. |

## Checks before you send it

- **Validation** blocks a broken file and links to the line that needs a fix.
- **Sharing review** lists email addresses, local paths, possible secrets, and unsafe links.
- **Writing review** lists leftover placeholders, broken links, and long paragraphs.
- **Role brief** shows which requirements your draft mentions, and where.

The reviews are pattern checks. They do not verify facts, and they do not prove that a file is safe to share. The [guest drafting guide](docs/guest-drafting.md) covers checkpoints, recovery files, and role cases.

## Run it locally

Use Node 22.

```sh
cd apps/web
cp .env.example .env.local
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Drafting needs no database. To check a change, run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`. To host your own copy, follow the [Vercel guide](docs/vercel-deployment.md).

## How it fits together

```mermaid
flowchart LR
    Browser([Browser]) --> Web["apps/web: Next.js guest editor"]
    Web --> Network["Optional network routes"]
    Network --> NetworkDB["Optional PostgreSQL"]
    Api["Retained apps/api: FastAPI reference"] --> Schemas["packages/markdown-schemas"]
    Api --> Infra["Retained infra"]
```

The [architecture map](https://connect-md.vercel.app/architecture.html) follows a draft from editor to download and links each part to its code. The file format is defined in [packages/markdown-schemas](packages/markdown-schemas/).

The source also holds optional account, discovery, and messaging routes. They need a separate database, and their presence here does not mean that a live service is running. See the [network agent API](docs/network-agent-api.md). The older FastAPI and Compose stack is kept for reference and is not part of the site.

[Contributing](.github/CONTRIBUTING.md) · [Security](.github/SECURITY.md) · [Changelog](CHANGELOG.md) · [MIT License](LICENSE)
