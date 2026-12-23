import type { DocumentKind } from "@/lib/markdown";

/**
 * One fictional person, written twice: once as a profile and once as a resume.
 * The home page renders these and both workspaces can load them, so they must
 * always pass validation and use only what the guided form can edit.
 */

const reference = (label: string) => `id: connectmd-user-${label.toLowerCase().replace(/[^a-z0-9]+/gu, "-")}
    label: ${label}`;

const list = (scheme: string, labels: string[]) => labels.map((label) => `  - scheme: ${scheme}\n    ${reference(label)}`).join("\n");

const SKILLS = ["Incident review", "Capacity planning", "Python", "Vendor management"];

const professionalFields = `occupations:
${list("connectmd-user-occupation", ["Operations engineer"])}
industries:
${list("connectmd-user-industry", ["Logistics"])}
location:
  scheme: connectmd-user-location
  id: connectmd-user-singapore
  label: Singapore
  country_code: SG
  city: Singapore
skills:
${list("connectmd-user-skill", SKILLS)}
languages:
  - scheme: connectmd-user-language
    ${reference("English")}
    proficiency: native_or_bilingual
  - scheme: connectmd-user-language
    ${reference("Malay")}
    proficiency: professional
seniority:
  scheme: connectmd-user-seniority
  id: connectmd-user-lead
  label: Lead
work_modes:
  - hybrid
availability:
  status: not_disclosed
open_to:
${list("connectmd-user-open-to", ["Advisory work"])}
organizations: []
public_representation:
  status: not_disclosed
contact:
  disclosure: none
visibility: private`;

const experience = `### Lead operations engineer · Tidewell Cold Chain

Context: 2023 to present · Singapore

- Moved 40 depots from phone calls to one shared incident log.
- Cut the time to spot a failed freezer from 3 hours to 20 minutes.

### Operations analyst · Harbourline Freight

Context: 2019 to 2023 · Johor Bahru

- Built the weekly capacity plan that dispatch still uses.
- Trained 12 shift leads to run their own incident reviews.`;

const education = `### Ngee Heng Polytechnic · Diploma in Logistics Engineering

Context: 2016 to 2019`;

const skills = SKILLS.map((skill) => `- ${skill}`).join("\n");

export const SAMPLE_PROFILE = `---
schema: connect.md/profile
schema_version: 2
handle: farah-iskandar
name: Farah Iskandar
headline: I keep cold-chain warehouses running when equipment fails.
${professionalFields}
---

# Farah Iskandar

## About

I run operations for a network of cold-storage depots. My work is the unglamorous part: alarms that reach the right person, plans that survive a busy week, and reviews that fix the cause.

## Experience

${experience}

## Education

${education}

## Skills

${skills}
`;

export const SAMPLE_RESUME = `---
schema: connect.md/resume
schema_version: 2
slug: farah-iskandar-resume
name: Farah Iskandar
title: Operations engineer
headline: I keep cold-chain warehouses running when equipment fails.
${professionalFields}
---

# Farah Iskandar

## Summary

Operations engineer with a record of faster fault detection and calmer shifts across a network of cold-storage depots.

## Experience

${experience}

## Education

${education}

## Skills

${skills}
`;

export function sampleFor(kind: DocumentKind) {
  return kind === "profile" ? SAMPLE_PROFILE : SAMPLE_RESUME;
}
