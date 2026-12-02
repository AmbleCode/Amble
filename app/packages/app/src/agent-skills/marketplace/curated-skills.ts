/**
 * Curated skill marketplace entries.
 *
 * These are owner-authored starting points, not downloads. Selecting one only
 * seeds the existing reviewed setup import; nothing is written until the person
 * chooses a project, reviews every file and approves the import.
 */
import type { SetupImportSeed } from "@/features/knowledge-and-memory/setup-import";

export const CURATED_SKILL_CATEGORIES = [
  "Website design",
  "Images",
  "Video game design",
  "Documents",
  "Spreadsheets",
  "Presentations",
  "Testing",
  "Writing",
  "App building",
  "Research",
] as const;

export type CuratedSkillCategory = (typeof CURATED_SKILL_CATEGORIES)[number];

export interface CuratedSkill {
  /** Import namespace and SKILL.md name. */
  id: string;
  title: string;
  category: CuratedSkillCategory;
  summary: string;
  /** Short, concrete capabilities shown in the skill detail. */
  highlights: readonly string[];
  source: string;
  text: string;
}

/**
 * Where a bundled skill came from, shown beside the listing and repeated inside
 * its SKILL.md.
 *
 * The entries are written for Amble from widely used public agent-skill practice.
 * None is a copy of a named upstream repository, and no upstream endorses them.
 * Keep this wording honest: the marketplace never claims third-party review,
 * authorship or support.
 */
function sourceLabel(topic: string): string {
  return `Amble curated marketplace. Adapted from widely used public agent practices for ${topic}.`;
}

/**
 * Provenance comment placed after the frontmatter of every curated SKILL.md.
 *
 * The comment travels with the file after install, so a reader can still see
 * where the instructions came from. It is a comment rather than a frontmatter
 * field because SKILL.md frontmatter accepts only known keys.
 */
function provenanceComment(topic: string): string {
  return [
    "<!--",
    `Source: ${sourceLabel(topic)}`,
    "Not copied from a named upstream repository; no endorsement is implied.",
    "Starting point only. Review and edit this file for the project before relying on it.",
    "-->",
  ].join("\n");
}

export const CURATED_SKILLS: readonly CuratedSkill[] = [
  {
    id: "web-design",
    title: "Website design",
    category: "Website design",
    summary:
      "Design and build a marketing page, portfolio or product screen with clear hierarchy, responsive layout and accessible controls.",
    highlights: [
      "Choose the page's one action and headline before styling anything",
      "Build mobile-first with a restrained type scale and one accent",
      "Check keyboard order, contrast, long labels and translated strings",
    ],
    source: sourceLabel("web design"),
    text: `---
name: web-design
description: Design and build a polished marketing page, portfolio or product screen. Use for landing pages, responsive layouts, typography, color and accessible interaction.
---

${provenanceComment("web design")}

# Website design

Use this skill when the task is a public-facing web page or a product screen that should look considered rather than templated.

## Start with the job

- Name the one action the page asks people to take.
- Write the headline before styling anything. If the headline is vague, the layout cannot fix it.
- List the real content: navigation, proof, pricing and contact details. Do not design placeholder cards that survive into production.

## Composition

- Give every section one purpose and one dominant element.
- Use a strong type scale with no more than three sizes above body text.
- Let spacing carry grouping. Use borders only where a relationship needs to be explicit.
- Choose one accent color and reserve it for the primary action and the active state.

## Build

- Work mobile first, then widen at one or two breakpoints. Avoid a separate mobile design.
- Prefer semantic elements and native controls over rebuilt widgets.
- Keep body contrast readable and focus states visible on every interactive element.
- Load the smallest useful images and set explicit dimensions so the layout does not shift.

## Finish

- Check long headings, long button labels and translated strings.
- Test keyboard order, focus visibility and reduced motion.
- Inspect the page at phone, tablet and desktop widths before calling it done.
- Report what was verified in a browser and what still needs a device check.
`,
  },
  {
    id: "image-studio",
    title: "Images",
    category: "Images",
    summary:
      "Plan, generate and select images for a product, article or brand surface, including prompts, aspect ratios and asset handoff.",
    highlights: [
      "Pick the image's job, placement and aspect ratio first",
      "Write prompts from subject, composition, light, material and exclusions",
      "Record the prompt, model, seed and license for every selected image",
    ],
    source: sourceLabel("image generation"),
    text: `---
name: image-studio
description: Plan, generate and select images for a product, article or brand surface. Use for image prompts, aspect ratios, visual consistency and asset handoff.
---

${provenanceComment("image generation")}

# Image studio

Use this skill when a task needs generated or selected images, not when it needs code that draws them.

## Decide the role of the image

- Say what the image must communicate in one sentence.
- Choose the placement and aspect ratio before writing the prompt: hero, card, illustration, icon or background.
- Match an existing visual language when the project has one. Ask for the reference rather than inventing a second style.

## Write the prompt

Cover these in order:

1. Subject and action.
2. Composition and camera or viewpoint.
3. Light and mood.
4. Materials, palette and texture.
5. What must not appear.

Keep the prompt concrete. Replace taste words such as "beautiful" with visible properties such as "soft side light, matte clay surface, deep green background".

## Iterate

- Change one variable at a time.
- Generate a small set, compare at final display size, then refine.
- Reject images with unreadable text, broken hands or shapes, or details that contradict the content.

## Hand off

- Record the prompt, model, seed if available, and license for every selected image.
- Export at the size the layout uses and provide a smaller preview.
- Write alternative text that describes the information the image adds, not its style.
`,
  },
  {
    id: "game-design",
    title: "Video game design",
    category: "Video game design",
    summary:
      "Turn a game idea into a scoped, playable design with a core loop, mechanics, tuning ranges and a first playtest plan.",
    highlights: [
      "State the player fantasy and the smallest playable version",
      "Test the core loop without art or story before adding systems",
      "Prototype the riskiest mechanic and plan the first playtest",
    ],
    source: sourceLabel("game design"),
    text: `---
name: game-design
description: Turn a game idea into a playable, scoped design. Use for core loops, mechanics, level flow, balancing, prototyping and playtest notes.
---

${provenanceComment("game design")}

# Video game design

Use this skill when the task involves designing, reviewing or prototyping a game.

## Define the fantasy

- State what the player gets to do and how that should feel.
- Name the target session length and the platform.
- Write the smallest version that still delivers the fantasy.

## Core loop

Describe the loop in verbs: what the player does, what changes, what they earn, and why they repeat it.
Then check the loop without art or story. If it is not interesting in text, more content will not save it.

## Mechanics

- Give each mechanic one purpose and one clear input.
- Define failure, recovery and reward before adding secondary systems.
- Prefer tuning values in data over hard-coded numbers.
- Write the numbers you expect to tune, and the range each should explore.

## Scope

- Separate must-have, nice-to-have and post-launch.
- Prototype the riskiest mechanic first.
- Track the cost of every new system in content, interface, audio and testing.

## Playtest

- Ask testers to narrate what they expect before they act.
- Record where they hesitate, stop or misunderstand.
- Fix the cause, not the symptom. Changing a tutorial rarely fixes a confusing layout.

## Deliver

Provide a one-page design summary, the core loop, the prototype plan, open questions and the next smallest test.
`,
  },
  {
    id: "document-builder",
    title: "Documents",
    category: "Documents",
    summary:
      "Write and format a review-ready report, proposal, brief or letter with a clear structure and checked sources.",
    highlights: [
      "Lead with the conclusion and give each section one point",
      "Separate confirmed facts from assumptions and open questions",
      "Verify every number, name and quotation before export",
    ],
    source: sourceLabel("document writing"),
    text: `---
name: document-builder
description: Write and format a polished document such as a report, proposal, brief or letter. Use for structure, headings, tables, citations and review-ready output.
---

${provenanceComment("document writing")}

# Document builder

Use this skill when the deliverable is a document someone will read, share or print.

## Establish the brief

- Identify the reader and the decision or action the document supports.
- Confirm length, format, deadline and required sections.
- Ask for the source material instead of inventing facts.

## Structure

- Lead with the conclusion, recommendation or request.
- Use headings that state the point of the section, not just its topic.
- Keep one idea per paragraph and one main point per section.
- Put detailed evidence in an appendix when it interrupts the argument.

## Write

- Prefer short sentences and concrete nouns.
- Define acronyms on first use.
- Separate confirmed facts from assumptions and open questions.
- Cite sources with enough detail that a reader can find them.

## Format

- Apply consistent heading levels, spacing and list styles.
- Use tables only when they help comparison; keep them narrow enough to print.
- Number pages and include a title, owner and date when the document travels.
- Check that emphasis is not the only way meaning is conveyed.

## Review

- Read once for structure, once for accuracy, once for tone.
- Verify every number, name and quotation against its source.
- Check the export at its final size and confirm images and tables are not clipped.
`,
  },
  {
    id: "spreadsheet-analyst",
    title: "Spreadsheets",
    category: "Spreadsheets",
    summary:
      "Clean, structure and analyze tabular data with durable formulas, honest summaries and a short written readout.",
    highlights: [
      "Preserve the raw sheet and separate input, calculation and output",
      "Prefer formulas, checked totals and a visible denominator",
      "Lead the readout with the answer, then the supporting chart",
    ],
    source: sourceLabel("spreadsheet analysis"),
    text: `---
name: spreadsheet-analyst
description: Clean, structure and analyze tabular data in a spreadsheet. Use for formulas, summaries, charts, validation and a short written readout.
---

${provenanceComment("spreadsheet analysis")}

# Spreadsheet analysis

Use this skill when the task is to make a spreadsheet trustworthy or to answer a question from tabular data.

## Understand the data

- Confirm the unit of a row, the time range and how missing values are recorded.
- Preserve the raw sheet and work on a copy.
- Note duplicates, mixed types and suspicious outliers before calculating anything.

## Structure

- Keep one header row with unique, readable names.
- Separate input, calculation and output areas.
- Prefer formulas over pasted values so the sheet can be refreshed.
- Use absolute references deliberately and name important ranges.

## Analyze

- Write the question before the formula.
- Check totals against an independent count or known figure.
- Show the denominator for every percentage.
- Make assumptions explicit in their own cells so a reader can change them.

## Present

- Lead with the answer, then the chart or table that supports it.
- Label axes with units and keep a zero baseline unless a difference chart is clearer.
- Round for reading and keep full precision in the source cells.
- Summarize limitations, missing data and what would change the conclusion.

## Verify

Recalculate after edits, spot-check a sample of rows by hand, and confirm that filtered views do not hide an error.
`,
  },
  {
    id: "slide-storyteller",
    title: "Presentations",
    category: "Presentations",
    summary:
      "Outline and build a presentation that argues one clear point, with speaker-ready slides and a rehearsal check.",
    highlights: [
      "Fix the one sentence the audience should remember",
      "Put the claim in each title and support it with one visual",
      "Read the deck as a sequence of titles before rehearsing",
    ],
    source: sourceLabel("presentation design"),
    text: `---
name: slide-storyteller
description: Outline and build a presentation that argues a clear point. Use for pitch decks, reviews, training and conference talks with speaker-ready slides.
---

${provenanceComment("presentation design")}

# Presentation story

Use this skill when the output is slides someone will present.

## Fix the argument

- Write the audience, the decision and the one sentence they should remember.
- Choose the length from the time available, not from the content you happen to have.
- Draft the story in plain prose before opening any slide tool.

## Structure

- Open with the situation and the stakes.
- Move through one claim per slide, each supported by a single piece of evidence.
- Close with the recommendation, the ask and the next step.
- Keep a backup section for detail you expect to be asked about.

## Design slides

- Put the claim in the title.
- Reduce each slide to the minimum needed to support that claim.
- Use one visual per slide and give it enough size to read.
- Keep body text large and sparse. Never fill a slide with a document.

## Check

- Read the deck as a sequence of titles. If the argument does not make sense, fix the order.
- Test on the projector or call client you will actually use.
- Confirm fonts, contrast and any embedded media survive export.
- Rehearse the transitions and note where a slide needs a spoken explanation.
`,
  },
  {
    id: "webapp-tester",
    title: "Web app testing",
    category: "Testing",
    summary:
      "Plan and run browser checks for a web app or preview, covering primary flows, empty and error states, and honest evidence.",
    highlights: [
      "List the primary flow, recovery and one destructive guard",
      "Exercise empty, loading, error and denied states from the real entry",
      "Report what passed, failed and was not tested with exact steps",
    ],
    source: sourceLabel("web app testing"),
    text: `---
name: webapp-tester
description: Plan and run browser checks for a web app or preview. Use for smoke tests, reproduction steps, form flows, responsive checks and honest evidence.
---

${provenanceComment("web app testing")}

# Web app testing

Use this skill when you need to verify that a running interface actually works.

## Prepare

- Identify the URL, build and account state under test.
- List the flows that matter most: first load, primary action, recovery and a destructive guard.
- Confirm which surfaces are in scope. A local preview is not an installed or remote check.

## Exercise the flow

- Start from the real entry point, not a deep link that skips setup.
- Follow the sequence a person would use, including back navigation and refresh.
- Capture the exact steps, expected result and actual result.
- Check empty, loading, error and denied states when the feature has them.

## Inspect

- Confirm visible text, enabled and disabled controls, focus order and error placement.
- Test narrow and wide layouts with long labels.
- Check console and network output for failures that the screen hides.

## Report

- State what passed, what failed and what was not tested.
- Include the environment, build identity and any credentials that differ from production.
- Attach a screenshot or console excerpt only when it proves the claim.
- Never describe a mocked or stub surface as a live integration check.
`,
  },
  {
    id: "brand-copywriter",
    title: "Brand copy",
    category: "Writing",
    summary:
      "Write and edit product copy in a consistent voice, from headlines and landing pages to calls to action.",
    highlights: [
      "Collect good and bad voice examples before drafting",
      "Lead with the reader's situation and support every claim",
      "Cut throat clearing, then read the result aloud",
    ],
    source: sourceLabel("product copywriting"),
    text: `---
name: brand-copywriter
description: Write and edit product copy in a consistent voice. Use for headlines, landing pages, emails, calls to action and polishing text so it sounds human.
---

${provenanceComment("product copywriting")}

# Brand copy

Use this skill when the words carry the product, not when the task is code.

## Learn the voice

- Collect three examples the owner considers good and three they consider wrong.
- Note sentence length, formality, humor and the words the brand avoids.
- Reuse the product's real vocabulary for features and roles.

## Draft

- Lead with the reader's situation or the result they want.
- Prefer concrete verbs and numbers over adjectives.
- Support every claim. If the proof is missing, ask for it or remove the claim.
- Keep one idea per sentence and one promise per section.

## Edit

- Cut setup phrases and throat clearing.
- Remove stacked qualifiers and repeated labels.
- Break any sentence that needs a second read.
- Read the result aloud. Fix what sounds like a brochure rather than a person.

## Check

- Name the action with its outcome.
- Keep calls to action specific and different from each other.
- Confirm that headings still make sense out of context.
- Do not invent testimonials, metrics or endorsements.
`,
  },
  {
    id: "mcp-builder",
    title: "MCP integration",
    category: "App building",
    summary:
      "Design and build a Model Context Protocol server or tool integration with narrow schemas, bounded input and safe errors.",
    highlights: [
      "Define the exact job, caller and limits of the tool",
      "Bound every input, return stable fields and reject unknown fields",
      "Test success, invalid input, denial and timeout paths",
    ],
    source: sourceLabel("tool integration"),
    text: `---
name: mcp-builder
description: Design and build a Model Context Protocol server or tool integration. Use for tool schemas, safe arguments, error handling, tests and connection review.
---

${provenanceComment("tool integration")}

# MCP integration builder

Use this skill when an agent needs a new external tool or a reviewed MCP server.

## Define the surface

- Name the exact job the tool performs and who is allowed to call it.
- Prefer a few precise tools over one generic command runner.
- Write down what the tool reads, what it changes and what it must never touch.

## Schema

- Give every input a clear name, type, range and description.
- Make required and optional fields explicit.
- Return structured results with stable field names.
- Bound every array, string and timeout.

## Safety

- Validate arguments before dispatch and reject unknown fields.
- Keep credentials in the host's existing credential owner; never accept them as tool arguments.
- Require explicit approval for destructive or external side effects.
- Log the tool name and outcome without logging private content or stored credentials.

## Implement

- Keep transport setup separate from business logic so the logic can be tested directly.
- Handle cancellation and malformed responses without crashing the server.
- Return actionable errors that distinguish permission denial from failure.

## Verify

- Test success, invalid input, denial and timeout paths.
- Inspect the tool through the existing connections surface before calling it from an agent.
- Record what you could verify locally and what still needs a live service.
`,
  },
  {
    id: "research-brief",
    title: "Research brief",
    category: "Research",
    summary:
      "Research a question and deliver a sourced brief with visible confidence, contradictions and remaining unknowns.",
    highlights: [
      "Frame the decision, deadline and evidence the brief needs",
      "Keep each source's claim and passage separate from interpretation",
      "Leave contradictions, confidence and unknowns visible",
    ],
    source: sourceLabel("research"),
    text: `---
name: research-brief
description: Research a question and deliver a sourced brief. Use for market scans, option comparisons, background reading and evidence-backed recommendations.
---

${provenanceComment("research")}

# Research brief

Use this skill when the answer depends on gathering and weighing sources.

## Frame the question

- Write the decision the brief supports and the deadline.
- List what is known, what is assumed and what must be found.
- Set the scope: geography, time range, audience and depth.

## Gather

- Prefer primary sources, official documentation and current data.
- Record the title, publisher, date, link and the exact passage you rely on.
- Separate a source's claim from your interpretation.
- Stop when new sources repeat what you already have.

## Weigh

- Compare sources on date, method and independence.
- Mark confidence for each important claim.
- Treat marketing, undated pages and single anecdotes as weak evidence.
- Keep contradictions visible instead of averaging them away.

## Write

- Lead with the answer and the confidence behind it.
- Support each claim with a citation that a reader can open.
- Distinguish what the sources show from what you recommend.
- List limitations, open questions and what evidence would change the conclusion.

## Deliver

State the sources inspected, the date of the search and any access limits. Never invent a citation or describe an unread page as reviewed.
`,
  },
];

export function curatedSkillSeed(skill: CuratedSkill): SetupImportSeed {
  return {
    kind: "skill",
    target: "agents",
    // Claude Code natively reads .claude/skills; Codex and agentskills-compatible
    // tools read .agents/skills. Both copies come from the same reviewed package.
    targets: ["agents", "claude"],
    namespace: skill.id,
    source: skill.source,
    text: skill.text,
    companions: "[]",
  };
}
