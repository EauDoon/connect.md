import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

import { renderBodyHtml, toStandaloneHtml } from "../lib/html-export";
import { parseDateRange, toJsonResume, type JsonResume } from "../lib/json-resume";
import { starterFor } from "../lib/markdown";
import { SAMPLE_PROFILE, SAMPLE_RESUME } from "../lib/sample-documents";
import { hasValidationErrors, hasValidationWarnings, validateDraft } from "../lib/validation";

const { validate } = createRequire(import.meta.url)("@jsonresume/schema") as {
  validate: (resume: unknown, callback: (errors: unknown, valid: boolean) => void) => void;
};

function schemaErrors(resume: JsonResume) {
  let result: unknown = "not called";
  validate(JSON.parse(JSON.stringify(resume)), (errors) => { result = errors; });
  return result;
}

const withExperience = (section: string) => SAMPLE_RESUME.replace(/## Experience\n[\s\S]*?(?=\n## Education)/u, `## Experience\n\n${section}\n`);

describe("sample documents", () => {
  it("pass validation with nothing to fix", () => {
    for (const [kind, markdown] of [["profile", SAMPLE_PROFILE], ["resume", SAMPLE_RESUME]] as const) {
      const issues = validateDraft(markdown, kind);
      expect(hasValidationErrors(issues), JSON.stringify(issues)).toBe(false);
      expect(hasValidationWarnings(issues), JSON.stringify(issues)).toBe(false);
    }
  });
});

describe("JSON Resume export", () => {
  it("matches the published JSON Resume schema", () => {
    for (const [kind, markdown] of [["profile", SAMPLE_PROFILE], ["resume", SAMPLE_RESUME], ["profile", starterFor("profile")], ["resume", starterFor("resume")]] as const) {
      expect(schemaErrors(toJsonResume(markdown, kind).resume)).toBeNull();
    }
  });

  it("maps the sample resume without inventing or losing a field", () => {
    const { resume, notes } = toJsonResume(SAMPLE_RESUME, "resume");
    expect(resume.basics).toMatchObject({ name: "Farah Iskandar", label: "Operations engineer", location: { city: "Singapore", countryCode: "SG" } });
    expect(resume.work[0]).toMatchObject({ position: "Lead operations engineer", name: "Tidewell Cold Chain", startDate: "2023", summary: "Singapore" });
    expect(resume.work[0]).not.toHaveProperty("endDate");
    expect(resume.work[1]).toMatchObject({ startDate: "2019", endDate: "2023" });
    expect(resume.work[0].highlights).toHaveLength(2);
    expect(resume.skills.map((skill) => skill.name)).toContain("Incident review");
    expect(notes).toEqual([
      expect.stringContaining("Headline"),
      "Professional details: occupations, industries, seniority, work modes, open to have no matching field and were left out."
    ]);
  });

  it("exports contact channels only when the document discloses them", () => {
    const channels = "contact:\n  disclosure: public\n  channels:\n    - type: email\n      value: farah@example.com\n    - type: url\n      value: https://example.com/farah\n    - type: url\n      value: https://example.org/notes\n      label: Notes\n";
    const disclosed = SAMPLE_RESUME.replace(/contact:\n(?: .*\n)+/u, channels);
    expect(disclosed).toContain("farah@example.com");
    expect(toJsonResume(disclosed, "resume").resume.basics).toMatchObject({ email: "farah@example.com", url: "https://example.com/farah", profiles: [{ network: "Notes", url: "https://example.org/notes" }] });
    expect(schemaErrors(toJsonResume(disclosed, "resume").resume)).toBeNull();
    for (const disclosure of ["platform_only", "none"]) {
      const hidden = JSON.stringify(toJsonResume(disclosed.replace("disclosure: public", `disclosure: ${disclosure}`), "resume"));
      expect(hidden).not.toContain("example.com/farah");
      expect(hidden).not.toContain("farah@example.com");
    }
  });

  it("leaves starter placeholders out", () => {
    expect(JSON.stringify(toJsonResume(starterFor("profile"), "profile").resume)).not.toMatch(/unspecified/iu);
  });

  it("does not report the undisclosed starter seniority as left out", () => {
    expect(toJsonResume(starterFor("resume"), "resume").notes.join("\n")).not.toContain("seniority");
    const edited = starterFor("resume").replace("label: Not disclosed", "label: Senior");
    expect(toJsonResume(edited, "resume").notes.join("\n")).toContain("Professional details: seniority");
  });

  it("exports a value whose starter id was left unchanged", () => {
    const edited = starterFor("profile").replace("label: Unspecified location", "label: Singapore").replace("label: Unspecified skill", "label: Python");
    expect(toJsonResume(edited, "profile").resume).toMatchObject({ basics: { location: { address: "Singapore" } }, skills: [{ name: "Python" }] });
    expect(toStandaloneHtml(edited, "profile")).toContain("<li>Singapore</li>");
  });

  it("reads explicit date ranges and nothing else", () => {
    expect(parseDateRange("2022 to present")).toEqual({ startDate: "2022" });
    expect(parseDateRange("since March 2021")).toEqual({ startDate: "2021-03" });
    expect(parseDateRange("Mar 2022 to Sept 2024")).toEqual({ startDate: "2022-03", endDate: "2024-09" });
    expect(parseDateRange("2019-05 to 2020")).toEqual({ startDate: "2019-05", endDate: "2020" });
    expect(parseDateRange("2018 \u2013 2020")).toEqual({ startDate: "2018", endDate: "2020" });
    for (const text of ["2022", "Spring 2022 to 2023", "2024 to 2021", "Room 2019-13", "2022 to later", ""]) expect(parseDateRange(text)).toBeNull();
  });

  it("keeps wrapped text whole and lists what it cannot carry", () => {
    const { resume, notes } = toJsonResume(withExperience([
      "### Engineer · Example Works", "", "Context: 2020 to 2022 · Remote", "", "Ran the pager", "rotation.", "- Cut restarts by moving", "  state out of the process.", "- Wrote the runbook.", "  - Nested detail", "", "```sh", "make deploy", "```"
    ].join("\n")), "resume");
    expect(resume.work).toEqual([{ position: "Engineer", name: "Example Works", startDate: "2020", endDate: "2022", summary: "Remote\n\nRan the pager rotation.", highlights: ["Cut restarts by moving state out of the process.", "Wrote the runbook."] }]);
    expect(notes.join("\n")).toContain("Nested detail");
    expect(notes.join("\n")).toContain("make deploy");

    const bullets = toJsonResume(withExperience("### Engineer · Example Works\n\n- First point that\n  wraps here.\n- Second point."), "resume").resume.work[0];
    expect(bullets.highlights).toEqual(["First point that wraps here.", "Second point."]);
  });

  it("reads dates when text or another list style follows the context line", () => {
    const [first, second] = toJsonResume(withExperience("### Lead · Works\n\nContext: 2023 to present · Singapore\n* Moved 40 depots\n\n### Analyst · Freight\n\nContext: 2019 to 2021 · Ipoh\nPlanned capacity."), "resume").resume.work;
    expect(first).toEqual({ position: "Lead", name: "Works", startDate: "2023", summary: "Singapore", highlights: ["Moved 40 depots"] });
    expect(second).toMatchObject({ startDate: "2019", endDate: "2021", summary: "Ipoh\n\nPlanned capacity." });
  });

  it("writes plain text and keeps link addresses", () => {
    const { resume } = toJsonResume(withExperience("### Lead · [Works](https://works.example)\n\n- **Moved** [40](https://x.example/a) `depots` to <https://log.example>.\n- See [notes][n].\n\n[n]: https://n.example/1"), "resume");
    expect(resume.work[0]).toEqual({ position: "Lead", name: "Works (https://works.example)", highlights: ["Moved 40 (https://x.example/a) depots to https://log.example.", "See notes (https://n.example/1)."] });
  });

  it("keeps a free-text location out of the city field", () => {
    const place = (location: string) => toJsonResume(SAMPLE_PROFILE.replace(/location:\n(?: .*\n)+/u, `location:\n  scheme: connectmd-user-location\n  id: connectmd-user-place\n${location}`), "profile");
    expect(place("  label: Remote (EU)\n").resume.basics.location).toEqual({ address: "Remote (EU)" });
    const split = place("  label: Head office\n  city: Ipoh\n  timezone: Asia/Kuala_Lumpur\n");
    expect(split.resume.basics.location).toEqual({ city: "Ipoh" });
    expect(split.notes.join("\n")).toMatch(/Head office[\s\S]*Asia\/Kuala_Lumpur/u);
  });

  it("reports education details, because the format has no field for them", () => {
    const { resume, notes } = toJsonResume(SAMPLE_RESUME.replace("Context: 2016 to 2019", "Context: 2016 to 2019 · Ipoh\n\n- First class"), "resume");
    expect(resume.education).toEqual([{ institution: "Ngee Heng Polytechnic", studyType: "Diploma in Logistics Engineering", startDate: "2016", endDate: "2019" }]);
    expect(notes.join("\n")).toMatch(/Education: "Ngee Heng Polytechnic: Ipoh"[\s\S]*First class/u);
  });

  it("lists every part of the document that it leaves out", () => {
    const notes = (markdown: string, kind: "profile" | "resume" = "profile") => toJsonResume(markdown, kind).notes.join("\n");
    const clean = notes(SAMPLE_PROFILE);
    expect(clean.split("\n")).toHaveLength(1);
    expect(notes(`${SAMPLE_PROFILE}\n## Volunteering\n\nTeaches first aid.\n`)).toContain("Volunteering");
    expect(notes(`${SAMPLE_PROFILE}\n## Summary\n\nShort text.\n`)).toContain("Summary: this section");
    expect(notes(`${SAMPLE_RESUME}\n## About\n\nShort text.\n`, "resume")).toContain("About: this section");
    expect(notes(SAMPLE_PROFILE.replace("## About", "Hello there.\n\n## About"))).toContain("Hello there.");
    const skills = notes(SAMPLE_PROFILE.replace("- Python", "- Python\n- Terraform\n\nCertified in Kubernetes."));
    expect(skills).toContain('"Terraform"');
    expect(skills).toContain('"Certified in Kubernetes."');
    expect(skills).not.toContain('"Python"');
    const contact = notes(SAMPLE_PROFILE.replace(/contact:\n(?: .*\n)+/u, "contact:\n  disclosure: public\n  channels:\n    - type: email\n      value: a@example.com\n    - type: email\n      value: b@example.com\n    - type: platform\n      value: '@farah'\n      label: Chat\n"));
    expect(contact).toContain('"b@example.com"');
    expect(contact).toContain('"Chat: @farah"');
    expect(contact).not.toContain('"a@example.com"');
  });
});

describe("web page export", () => {
  it("is one file that runs no script and requests nothing", () => {
    const html = toStandaloneHtml(SAMPLE_PROFILE, "profile");
    expect(html).toContain("<title>Farah Iskandar</title>");
    expect(html).toContain("default-src 'none'");
    expect(html).not.toMatch(/<script|<link|<img|<iframe|@import|url\(/iu);
    expect(html.match(/<h1>/gu)).toHaveLength(1);
    expect(html).not.toContain("Context: ");
    expect(html).toContain('<ul class="tags">');
  });

  it("asks crawlers to skip a private document only", () => {
    const visible = SAMPLE_PROFILE.replace(/visibility: \w+/u, "visibility: public");
    expect(toStandaloneHtml(visible, "profile")).not.toContain("noindex");
    expect(toStandaloneHtml(visible.replace("visibility: public", "visibility: private"), "profile")).toContain("noindex");
  });

  it("neutralises markup and unsafe links from the document", () => {
    const attack = `<script>alert(1)</script>\n\n[run](javascript:alert(1)) <img src=x onerror=alert(1)> ![Team photo](https://tracker.example/p.png)`;
    const html = toStandaloneHtml(SAMPLE_PROFILE.replace("## Skills", `${attack}\n\n## Skills`).replace("name: Farah Iskandar", "name: 'Farah </title><script>x</script>'"), "profile");
    expect(html).not.toMatch(/<script|<img|javascript:|onerror=/iu);
    expect(html).not.toContain("tracker.example");
    expect(html).toContain("[Image not included: Team photo]");
    expect(html).toContain("&#60;/title&#62;");
  });

  it("prints the value of every public contact channel", () => {
    const html = toStandaloneHtml(SAMPLE_PROFILE.replace(/contact:\n(?: .*\n)+/u, "contact:\n  disclosure: public\n  channels:\n    - type: platform\n      value: '@farah'\n      label: Chat\n    - type: url\n      value: https://example.org/notes\n      label: Notes\n"), "profile");
    expect(html).toContain("<li>Chat: @farah</li>");
    expect(html).toContain('<li>Notes: <a href="https://example.org/notes" rel="noreferrer">example.org/notes</a></li>');
  });

  it("links footnotes in both directions", () => {
    const html = renderBodyHtml("---\nname: A\n---\n# A\n\nFact.[^1]\n\n[^1]: Source.");
    const ids = new Set([...html.matchAll(/ id="([^"]+)"/gu)].map((match) => match[1]));
    const targets = [...html.matchAll(/href="#([^"]+)"/gu)].map((match) => match[1]);
    expect(targets).toHaveLength(2);
    for (const target of [...targets, "footnote-label"]) expect(ids).toContain(target);
  });

  it("gives headings unique link targets", () => {
    const html = renderBodyHtml("---\nname: A\n---\n# A\n\n## Work\n\n## Work\n\n[Jump](#work)");
    const ids = [...html.matchAll(/ id="([^"]+)"/gu)].map((match) => match[1]);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });
});
