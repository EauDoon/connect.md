import Link from "next/link";
import { ArrowRight, Braces, FileText, Globe, Printer } from "lucide-react";

import { AgentHandoff } from "@/components/agent-handoff";
import { renderBodyHtml } from "@/lib/html-export";
import { toJsonResume } from "@/lib/json-resume";
import { humanFieldsFromMarkdown } from "@/lib/markdown";
import { absoluteSiteUrl } from "@/lib/public-document";
import { SAMPLE_PROFILE, SAMPLE_RESUME } from "@/lib/sample-documents";

const primaryAction = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-acid px-6 text-sm font-bold text-ink transition hover:bg-[#e5ff92] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acid active:scale-[.98] motion-reduce:transition-none";
const secondaryAction = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/20 px-6 text-sm font-semibold text-white transition hover:border-white/40 hover:bg-white/[.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acid active:scale-[.98] motion-reduce:transition-none";
const textLink = "inline-flex min-h-11 items-center rounded-md text-mist underline decoration-white/25 underline-offset-4 transition hover:text-white hover:decoration-acid focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid";

// The page shows real output: the example goes through the same code that builds a visitor's files.
const sample = humanFieldsFromMarkdown(SAMPLE_PROFILE, "profile");
const sampleBody = renderBodyHtml(SAMPLE_PROFILE).replace(/ id="[^"]*"/gu, "");
const sampleSource = SAMPLE_PROFILE.slice(SAMPLE_PROFILE.indexOf("# Farah"));
const { basics, work } = toJsonResume(SAMPLE_RESUME, "resume").resume;
const sampleJson = JSON.stringify({ basics: { name: basics.name, label: basics.label, location: basics.location }, work: [work[0]] }, null, 2);

const formats = [
  { icon: FileText, title: "Markdown", description: "The file you edit and keep. Any text editor opens it, Git can track it, and an agent can read it." },
  { icon: Globe, title: "Web page", description: "One HTML file with its own styles, light and dark. It runs no script and loads nothing from the network." },
  { icon: Braces, title: "JSON Resume", description: "The open format that resume themes and job tools read. You see a list of anything that did not fit." },
  { icon: Printer, title: "PDF", description: "Open the print preview and choose Save as PDF." },
] as const;

const checks = [
  { title: "Is the file valid?", description: "Each error says what to fix, and most name the line. A file with an error cannot be downloaded by mistake." },
  { title: "Does it share too much?", description: "Email addresses, local file paths, possible secrets and unsafe links are listed before you send it." },
  { title: "Does it read well?", description: "Leftover placeholders, broken links, long paragraphs and repeated headings are pointed out. You decide what to change." },
  { title: "Does it fit the role?", description: "Paste a role brief to see which requirements your draft mentions, line by line." },
] as const;

function SampleDocument() {
  return <figure className="min-w-0">
    <div role="img" aria-label="Example document shown twice: the Markdown source, and the finished web page made from it" className="relative">
      <pre aria-hidden className="h-[17rem] overflow-hidden whitespace-pre-wrap rounded-2xl border border-white/10 bg-panel p-5 pr-[60%] font-mono text-[.72rem] leading-[1.7] text-mist sm:h-[32rem] sm:p-6 sm:pr-[61%] lg:h-[35rem]">{sampleSource}</pre>
      <div aria-hidden className="absolute -bottom-6 right-3 top-8 w-[54%] overflow-hidden rounded-2xl bg-[#f6f7f3] p-4 text-[#10222b] shadow-[0_24px_60px_rgba(0,0,0,.55)] sm:right-5 sm:top-10 sm:w-[56%] sm:p-7">
        <p className="text-xl font-bold leading-tight tracking-[-.02em] sm:text-2xl">{sample.name}</p>
        <p className="mt-1.5 text-sm leading-snug">{sample.headline}</p>
        <p className="mt-1.5 border-b border-[#d5dcd9] pb-3 text-xs text-[#5a6970]">{sample.location}</p>
        <div className="sample-page" dangerouslySetInnerHTML={{ __html: sampleBody }} />
      </div>
    </div>
    <figcaption className="mt-10 text-xs leading-5 text-mist">An example of a fictional person: the source, and the web page made from it.</figcaption>
  </figure>;
}

export default function HomePage() {
  return (
    <main className="overflow-hidden">
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 pb-14 pt-10 lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[.85fr_1.15fr] lg:gap-14 lg:px-8 lg:py-12">
        <div className="min-w-0">
          <h1 className="font-display text-[2.6rem] font-bold leading-[1.02] tracking-[-.045em] text-white sm:text-6xl">
            Your work story.
            <span className="block text-acid">One portable file.</span>
          </h1>
          <p className="mt-5 max-w-md text-lg leading-8 text-mist">
            Write a profile or resume in your browser and keep the file. No account, database, or upload required.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/human" className={primaryAction}>Start writing <ArrowRight className="size-4" aria-hidden /></Link>
            <Link href="/md" className={secondaryAction}>Edit Markdown</Link>
          </div>
        </div>
        <SampleDocument />
      </section>

      <section id="agent" className="scroll-mt-16 border-y border-white/10 bg-panel/60">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-16 lg:grid-cols-[.7fr_1.3fr] lg:gap-14 lg:px-8 lg:py-24">
          <div className="min-w-0">
            <h2 className="max-w-md font-display text-3xl font-semibold leading-tight tracking-[-.03em] text-white sm:text-4xl">Let your agent write the first draft.</h2>
            <p className="mt-4 max-w-md text-base leading-7 text-mist">Copy one instruction into the assistant you already use. It reads the public runbook, asks for your CV or work history, and marks anything it is not sure about.</p>
            <p className="mt-4 max-w-md text-base leading-7 text-mist">Then paste its whole reply into the <Link href="/md" className="text-white underline decoration-white/30 underline-offset-4 hover:decoration-acid">Markdown editor</Link>. The file is found inside the reply and checked.</p>
          </div>
          <AgentHandoff agentReadmeUrl={absoluteSiteUrl("/agent-readme.md")} />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-16 lg:px-8 lg:py-24">
        <h2 className="max-w-4xl font-display text-3xl font-semibold leading-tight tracking-[-.03em] text-white sm:text-4xl">Write it once. Send the format they ask for.</h2>
        <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_1fr] lg:gap-14">
          <dl className="grid min-w-0 content-start gap-8">
            {formats.map(({ icon: Icon, title, description }) => <div key={title} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-4">
              <dt className="contents"><Icon className="mt-1 size-5 text-acid" aria-hidden /><span className="text-lg font-semibold text-white">{title}</span></dt>
              <dd className="col-start-2 mt-1 max-w-lg text-base leading-7 text-mist">{description}</dd>
            </div>)}
          </dl>
          <figure className="min-w-0">
            <pre tabIndex={0} aria-label="JSON Resume example" className="overflow-auto whitespace-pre-wrap rounded-2xl border border-white/10 bg-panel p-5 font-mono text-[.8rem] leading-6 text-mist sm:p-6">{sampleJson}</pre>
            <figcaption className="mt-3 text-xs leading-5 text-mist">Part of the JSON Resume file made from the example.</figcaption>
          </figure>
        </div>
      </section>

      <section className="border-t border-white/10">
        <div className="mx-auto max-w-7xl px-5 py-16 lg:px-8 lg:py-24">
          <h2 className="max-w-4xl font-display text-3xl font-semibold leading-tight tracking-[-.03em] text-white sm:text-4xl">Four questions, answered before you send it.</h2>
          <div className="mt-10 grid gap-x-14 gap-y-9 sm:grid-cols-2">
            {checks.map(({ title, description }) => <div key={title} className="border-t border-white/15 pt-5">
              <h3 className="text-lg font-semibold text-white">{title}</h3>
              <p className="mt-2 max-w-lg text-base leading-7 text-mist">{description}</p>
            </div>)}
          </div>
        </div>
      </section>

      <section className="bg-acid text-ink">
        <div className="mx-auto flex max-w-7xl flex-col items-start gap-8 px-5 py-16 lg:flex-row lg:items-end lg:justify-between lg:px-8 lg:py-20">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-bold leading-tight tracking-[-.03em] sm:text-4xl">You keep the file.</h2>
            <p className="mt-4 text-lg leading-8">A <code className="font-mono font-semibold">.md</code> file is portable plain text. Your draft stays in this browser tab until you download it. Nothing is uploaded. There is no account to close.</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link href="/human" className="inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-6 text-sm font-bold text-white transition hover:bg-[#1b1e24] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink active:scale-[.98] motion-reduce:transition-none">Start writing</Link>
            <Link href="/trust" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink">Read what the site can see</Link>
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-10 text-sm text-mist lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <p>connect.md is open source under the MIT license.</p>
        <nav aria-label="Project links" className="flex flex-wrap gap-x-6">
          <a className={textLink} href="https://github.com/EauDoon/connect.md">Source code</a>
          <a className={textLink} href="/architecture.html">Explore the architecture map</a>
          <a className={textLink} href="/agent-readme.md" type="text/markdown">Agent runbook</a>
          <a className={textLink} href="/llms.txt" type="text/plain">llms.txt</a>
        </nav>
      </footer>
    </main>
  );
}
