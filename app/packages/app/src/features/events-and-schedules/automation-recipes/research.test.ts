import { expect, test, vi } from "vitest";
import { automationRecipes, openAutomationRecipes } from "./model";
import type { ResearchInspectResult, ResearchPort } from "./research";

const engineeringIds = new Set(["fix-bug", "build-feature", "review-changes", "prepare-release"]);

test("research-first is reachable and preserves existing recipes, pack drafts and check references", () => {
  const model = openAutomationRecipes();
  expect(automationRecipes.map((recipe) => recipe.id)).toContain("research-first");
  expect(automationRecipes.filter((recipe) => engineeringIds.has(recipe.id))).toHaveLength(4);
  model.select("fix-bug");
  model.edit("Retained bug request.");
  model.setChecks([
    {
      id: "affected-check",
      label: "Affected feature verification",
      owner: "project-review",
      definitionRevision: "definition-v1",
      availability: "available",
      receipt: { id: "receipt-1", status: "passed", inputsMatch: true },
    },
  ]);
  model.selectCheck("affected-check");
  model.select("research-first");
  expect(model.getState().drafts["research-first"]).toBe(
    automationRecipes.find((recipe) => recipe.id === "research-first")!.text,
  );
  model.edit("Retained research request.");
  model.select("prepare-release");
  expect(model.request()).not.toContain("Research brief");
  model.select("fix-bug");
  expect(model.request()).toContain("receipt receipt-1: passed, inputs match");
  expect(model.getState().drafts["fix-bug"]).toBe("Retained bug request.");
  model.select("research-first");
  expect(model.getState().drafts["research-first"]).toBe("Retained research request.");
});

test("an inspected channel records coverage, sources and gaps in the unsent request", async () => {
  const model = openAutomationRecipes();
  model.select("research-first");
  model.setResearchBrief({ query: "Add an image preview", depth: "standard" });
  const inspect = vi.fn<ResearchPort["inspect"]>(async (request) => ({
    type: "channel",
    report: {
      channel: request.channel,
      availability: "available",
      coverage: "partial",
      query: request.query,
      sources: [
        {
          id: "pkg:expo-image",
          label: "expo-image",
          kind: "package",
          revision: "15.0.0",
          url: "https://example.test/expo-image",
        },
      ],
      gaps: ["No physical-device check."],
    },
  }));
  await model.inspectResearchChannel("package-references", { inspect }, true);
  expect(inspect).toHaveBeenCalledExactlyOnceWith({
    action: "inspect",
    channel: "package-references",
    query: "Add an image preview",
    depth: "standard",
  });
  model.setResearchBrief({
    recommendation: "extend",
    rationale: "Reuse the existing preview owner.",
    manualSources: ["src/features/preview/README.md"],
  });
  const text = model.request();
  expect(text).toContain("Packages and references: available · partial · reported by inspection");
  expect(text).toContain(
    "expo-image [pkg:expo-image] · package · revision 15.0.0 · https://example.test/expo-image",
  );
  expect(text).toContain("Search: Add an image preview");
  expect(text).toContain("src/features/preview/README.md (recorded by you)");
  expect(text).toContain("Gaps: No physical-device check.");
  expect(text).toContain("Recommendation: Extend existing — Reuse the existing preview owner.");
  expect(text).toContain("Project modules: unchecked · none · not inspected");
  expect(text).toContain("Unknown: not checked; do not treat this as no existing option.");
  expect(text).toContain("not a new approval gate");
});

test("unavailable channels stay explicit and an unsupported recommendation is not claimed", async () => {
  const model = openAutomationRecipes();
  model.select("research-first");
  model.setResearchBrief({ query: "Preview remote video" });
  const inspect = vi.fn<ResearchPort["inspect"]>(async (request) => ({
    type: "channel",
    report: {
      channel: request.channel,
      availability: "unavailable",
      coverage: "none",
      query: request.query,
      sources: [],
      gaps: [],
    },
  }));
  await model.inspectResearchChannel("amble-tools-skills", { inspect }, true);
  let text = model.request();
  expect(text).toContain("Amble tools and skills: unavailable · none · reported by inspection");
  expect(text).toContain("Unavailable: do not treat this as no existing option.");
  model.setResearchBrief({ recommendation: "build" });
  text = model.request();
  expect(text).toContain("Warning: no recorded source supports this recommendation.");
});

test("a changed query cancels an in-flight inspection and an inactive owner is not called", async () => {
  const model = openAutomationRecipes();
  model.select("research-first");
  let resolveInspection!: (result: ResearchInspectResult) => void;
  const inspect = vi.fn<ResearchPort["inspect"]>(
    () =>
      new Promise<ResearchInspectResult>((resolve) => {
        resolveInspection = resolve;
      }),
  );
  model.setResearchBrief({ query: "first topic" });
  const pending = model.inspectResearchChannel("project-modules", { inspect }, true);
  model.setResearchBrief({ query: "second topic" });
  resolveInspection({
    type: "channel",
    report: {
      channel: "project-modules",
      availability: "available",
      coverage: "complete",
      query: "first topic",
      sources: [],
      gaps: [],
    },
  });
  await pending;
  expect(model.getState().research.channels["project-modules"].availability).toBe("unchecked");
  expect(model.getState().researchBusy).toBeNull();
  await model.inspectResearchChannel("project-modules", { inspect }, false);
  expect(inspect).toHaveBeenCalledOnce();
});

test("inspection failures stay explicit and clear keeps the topic and path", async () => {
  const model = openAutomationRecipes();
  model.select("research-first");
  model.setResearchBrief({ query: "Keep this topic", depth: "standard" });
  const failure = vi.fn<ResearchPort["inspect"]>(async () => {
    throw new Error("RESEARCH_PROJECT_UNAVAILABLE");
  });
  await model.inspectResearchChannel("project-modules", { inspect: failure }, true);
  expect(model.getState().researchError).toBe("RESEARCH_PROJECT_UNAVAILABLE");
  model.setResearchBrief({ recommendation: "adopt", manualSources: ["src/a.ts"] });
  model.clearResearch();
  const state = model.getState();
  expect(state.research.query).toBe("Keep this topic");
  expect(state.research.depth).toBe("standard");
  expect(state.research.recommendation).toBeNull();
  expect(state.research.manualSources).toEqual([]);
  expect(state.research.channels["project-modules"].availability).toBe("unchecked");
  expect(state.researchError).toBeNull();
});
