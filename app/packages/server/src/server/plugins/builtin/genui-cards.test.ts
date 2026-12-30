// The two Appearance switches decide what agents are told about and what render_ui accepts.
import { describe, expect, it } from "vitest";
import { allowedCards, CORE_CARDS } from "../../../../../../extensions/genui/shared/card-sets";
import { compile } from "../../../../../../extensions/genui/shared/core";
import { COMPONENTS } from "../../../../../../extensions/genui/shared/core/catalog";
import { specProblems } from "../../../../../../extensions/genui/shared/fallback";
import { buildFullInstructions } from "../../../../../../extensions/genui/shared/instructions";

const CORE_ONLY = { coreCards: true, extraCards: false };
const ALL = { coreCards: true, extraCards: true };
const names = Object.keys(COMPONENTS);
const extra = names.filter((name) => !allowedCards(CORE_ONLY).has(name as keyof typeof COMPONENTS));
const noFiles = async () => ({ ok: false as const, error: "no files here" });

/** Extra cards named as a call, e.g. `Snippet(`, or listed by name in prose. */
function extraMentions(text: string): string[] {
  return extra.filter((name) => {
    // "Status(", "File(" and the like are calls; bare words such as "status" are not cards.
    const call = new RegExp(`(?<![A-Za-z.])${name}\\(`);
    return call.test(text);
  });
}

describe("Generative UI card switches", () => {
  it("splits the catalog into 43 core and 45 extra cards", () => {
    expect(CORE_CARDS.size).toBe(43);
    expect(extra).toHaveLength(45);
    expect(extra).toContain("Gallery");
    expect(allowedCards(ALL).size).toBe(names.length);
    expect(allowedCards({ coreCards: false, extraCards: true }).size).toBe(0);
  });

  it("tells agents only about core cards while extra cards are off", () => {
    for (const web of [true, false]) {
      const text = buildFullInstructions(web, ["~/x"], CORE_ONLY);
      expect(extraMentions(text)).toEqual([]);
      for (const card of CORE_CARDS) expect(text).toContain(card);
      // Extra cards the prose could name without a bracket.
      expect(text).not.toMatch(
        /\b(Snippet|Calendar|EditableTable|Walkthrough|Hotspots|CalendarHeatmap|SegmentedBar|Swatches|ImageSearch|Findings|Sparkline)\b/,
      );
    }
  });

  it("tells agents about every card with extra cards on, and nothing with core off", () => {
    const text = buildFullInstructions(true, [], ALL);
    for (const name of names) expect(text).toContain(`${name}(`);
    expect(buildFullInstructions(true, [], { coreCards: false, extraCards: true })).toBe("");
  });

  it("every example in the instructions compiles and uses only the cards that are on", async () => {
    for (const switches of [CORE_ONLY, ALL]) {
      const text = buildFullInstructions(true, [], switches);
      const examples = [...text.matchAll(/^```ui\n([\s\S]*?)\n```$/gm)].map((match) => match[1]!);
      expect(examples.length).toBeGreaterThan(5);
      for (const example of examples) {
        expect(compile(example).program, example).not.toBeNull();
        const { problems } = await specProblems(example, noFiles, allowedCards(switches));
        expect(problems.join("\n"), example).not.toContain("Turned off");
      }
    }
  });

  it("refuses a turned-off card, wherever it is named", async () => {
    const spec = 'Card("x", [Details("more", [false ? Sparkline([1, 2]) : Text("hi")])])';
    const off = await specProblems(spec, noFiles, allowedCards(CORE_ONLY));
    expect(off.problems.join("\n")).toContain("Turned off in Settings > Appearance: Sparkline.");
    const on = await specProblems(spec, noFiles, allowedCards(ALL));
    expect(on.problems).toEqual([]);
  });

  it("does not offer turned-off cards when a name is wrong", async () => {
    const { problems } = await specProblems('Card("x", [zzz()])', noFiles, allowedCards(CORE_ONLY));
    expect(extraMentions(problems.join("\n"))).toEqual([]);
    expect(problems.join("\n")).not.toContain("Sparkline");
  });

  it("still draws a turned-off card from an earlier chat", () => {
    expect(compile('Card("x", [Sparkline([1, 2])])').program).not.toBeNull();
  });
});
