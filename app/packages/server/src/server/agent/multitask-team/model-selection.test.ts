import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  MULTITASK_MODEL_SELECTION_GUIDANCE,
  ModelChoiceSchema,
  TeamAssignmentStore,
  deriveModelSelectionHints,
  modelSelectionEnabled,
  teamAssignmentDigest,
} from "./index.js";

const priced = (id: string, output: number) => ({
  id,
  metadata: { cost: { input: output / 4, output }, contextWindowMaxTokens: 200000 },
});

describe("deriveModelSelectionHints", () => {
  it("ranks cost relative to the same listing", () => {
    const hints = deriveModelSelectionHints([priced("a", 1), priced("b", 5), priced("c", 25)]);
    expect(hints.map((model) => model.selectionHints.costClass)).toEqual(["low", "medium", "high"]);
    expect(hints[0].selectionHints).toMatchObject({
      costBasis: "provider-cost-relative",
      contextWindowTokens: 200000,
      capabilityTier: "unknown",
    });
  });

  it("marks cost unknown without enough provider data and never guesses a tier", () => {
    const hints = deriveModelSelectionHints([
      priced("a", 1),
      priced("b", 9),
      { id: "gpt-x", metadata: null },
      { id: "no-metadata" },
    ]);
    expect(hints.map((model) => model.selectionHints.costClass)).toEqual([
      "unknown",
      "unknown",
      "unknown",
      "unknown",
    ]);
    expect(hints.every((model) => model.selectionHints.capabilityTier === "unknown")).toBe(true);
    expect(hints[2].selectionHints.costBasis).toBe("none");
  });

  it("does not split identical prices into low and high", () => {
    const hints = deriveModelSelectionHints([priced("a", 3), priced("b", 3), priced("c", 3)]);
    expect(hints.every((model) => model.selectionHints.costClass === "medium")).toBe(true);
  });

  it("keeps the original model fields", () => {
    const [model] = deriveModelSelectionHints([{ id: "x", label: "X", metadata: null }]);
    expect(model).toMatchObject({ id: "x", label: "X" });
  });
});

describe("provider descriptions", () => {
  it("surfaces label, description and default marker verbatim so latest can beat previous", () => {
    const hints = deriveModelSelectionHints([
      { id: "opus-5-5", label: "Opus 5.5", description: "Latest release", isDefault: true },
      {
        id: "opus-5",
        label: "Opus 5",
        description: "Previous release",
        contextWindowMaxTokens: 1000000,
      },
      { id: "plain" },
    ]);
    expect(hints[0].selectionHints).toMatchObject({
      label: "Opus 5.5",
      description: "Latest release",
      isDefault: true,
    });
    expect(hints[1].selectionHints).toMatchObject({
      description: "Previous release",
      contextWindowTokens: 1000000,
    });
    expect(hints[2].selectionHints.description).toBeUndefined();
    expect(MULTITASK_MODEL_SELECTION_GUIDANCE).toMatch(/latest release over one marked previous/);
    expect(MULTITASK_MODEL_SELECTION_GUIDANCE).toMatch(/most powerful for production/);
    expect(MULTITASK_MODEL_SELECTION_GUIDANCE).toMatch(/best for everyday tasks/);
  });
});

describe("model choice", () => {
  it("accepts a bounded tier and reason only", () => {
    expect(ModelChoiceSchema.safeParse({ tier: "best", reason: "Runs a migration." }).success).toBe(
      true,
    );
    expect(ModelChoiceSchema.safeParse({ tier: "cheap", reason: "x" }).success).toBe(false);
    expect(ModelChoiceSchema.safeParse({ tier: "mid", reason: "" }).success).toBe(false);
    expect(ModelChoiceSchema.safeParse({ tier: "mid", reason: "x".repeat(201) }).success).toBe(
      false,
    );
    expect(ModelChoiceSchema.safeParse({ tier: "mid", reason: "x", extra: 1 }).success).toBe(false);
  });

  it("states the owner's tier rules and the user-wins rule", () => {
    expect(MULTITASK_MODEL_SELECTION_GUIDANCE).toMatch(/never the cheapest/);
    expect(MULTITASK_MODEL_SELECTION_GUIDANCE).toMatch(/best model available/);
    expect(MULTITASK_MODEL_SELECTION_GUIDANCE).toMatch(/do not silently substitute/);
  });

  it("puts the user's notes and explicit choices before the heuristics and never overrides them", () => {
    const g = MULTITASK_MODEL_SELECTION_GUIDANCE;
    const user = g.indexOf("FIRST follow anything the user has said");
    expect(user).toBe(g.indexOf("FIRST"));
    for (const source of [
      "their message",
      "saved project or profile",
      "explicitly named model or profile",
      "orchestration or project context",
    ])
      expect(g.indexOf(source)).toBeGreaterThan(user);
    const heuristics = g.indexOf("THEN, only where the user said nothing");
    expect(heuristics).toBeGreaterThan(g.indexOf("orchestration or project context"));
    for (const rule of ["never the cheapest", "stronger model", "best model available"])
      expect(g.indexOf(rule)).toBeGreaterThan(heuristics);
    expect(g).toMatch(/always win and are never overridden/);
    expect(g).toMatch(/own knowledge/);
  });

  it("records the choice in the saved team and keeps old digests stable", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "team-model-choice-"));
    try {
      const store = new TeamAssignmentStore(directory);
      const assignments = [
        { title: "Search", objective: "Find usages", provider: "p/m1" },
        {
          title: "Deploy",
          objective: "Ship",
          provider: "p/m2",
          modelChoice: { tier: "best" as const, reason: "Production release." },
        },
      ];
      const workers = [{ title: "a" }, { title: "b" }];
      expect(teamAssignmentDigest({ requestedCount: 2, workers })).toBe(
        teamAssignmentDigest({ requestedCount: 2, workers }),
      );
      await store.run({
        parentId: "parent",
        requestId: "r1",
        digest: teamAssignmentDigest({ assignments }),
        assignments,
        launch: async () => ({
          success: true,
          requested: 2,
          started: 2,
          workers: [{ index: 0 }, { index: 1 }],
        }),
      });
      const saved = await store.get("parent", "r1");
      expect(saved?.assignments[0].modelChoice).toBeUndefined();
      expect(saved?.assignments[1].modelChoice).toEqual({
        tier: "best",
        reason: "Production release.",
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

describe("opt-in switch", () => {
  it("is off unless explicitly true", () => {
    expect(modelSelectionEnabled(undefined)).toBe(false);
    expect(modelSelectionEnabled(null)).toBe(false);
    expect(modelSelectionEnabled({})).toBe(false);
    expect(modelSelectionEnabled({ autoSelectModels: false })).toBe(false);
    expect(modelSelectionEnabled({ autoSelectModels: "true" })).toBe(false);
    expect(modelSelectionEnabled({ autoSelectModels: true })).toBe(true);
  });
});
