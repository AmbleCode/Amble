import { describe, expect, it } from "vitest";
import { DotsDataSchema, type DotsData } from "../model";
import { addDot } from "../actions";
import { botsSetupSuggestion, planTeamChange, type BotsTeamChange } from "./setup-change";

const empty = (): DotsData =>
  DotsDataSchema.parse({
    version: 1,
    dots: [],
    spaces: [],
    pages: [],
    tab: "dots",
    selectedSpaceId: null,
    selectedDotId: null,
    selectedPageId: null,
    tasks: {},
    query: "",
    layout: "list",
  });
const data = () =>
  addDot(addDot(empty(), "a", { name: "Ada", instructions: "" }), "b", {
    name: "Bo",
    instructions: "",
  });
const plan = (current: DotsData, change: BotsTeamChange, texts: Record<string, string> = {}) =>
  planTeamChange({ data: current, teamInstructions: texts, change, newId: "team" });

describe("a suggested team change", () => {
  it("creates a team without granting anything or moving the selection", () => {
    const before = data();
    const made = plan(before, {
      type: "create_team",
      name: "Ops",
      members: ["ada", "Bo"],
      instructions: "Be brief.",
    });
    if (made.state !== "ready") throw new Error(made.state);
    expect(made.data.projects).toEqual([
      { id: "team", name: "Ops", spaceId: null, dotIds: ["a", "b"] },
    ]);
    expect(made.data.dots).toEqual(before.dots);
    expect(made.data.selectedProjectId).toBe(before.selectedProjectId);
    expect(made.instructions).toBe("Be brief.");
  });

  it("is done once the device holds what was asked", () => {
    const change: BotsTeamChange = { type: "create_team", name: "Ops", members: ["Ada"] };
    const made = plan(data(), change);
    if (made.state !== "ready") throw new Error(made.state);
    expect(plan(made.data, change).state).toBe("done");
    const rename: BotsTeamChange = { type: "update_team", team: "Ops", name: "Desk" };
    const renamed = plan(made.data, rename);
    if (renamed.state !== "ready") throw new Error(renamed.state);
    expect(plan(renamed.data, rename).state).toBe("done");
    const removed = plan(renamed.data, { type: "delete_team", team: "Desk" });
    if (removed.state !== "ready") throw new Error(removed.state);
    expect(removed.data.projects).toEqual([]);
    expect(removed.data.dots).toHaveLength(2);
  });

  it("changes nothing when a name matches no one Bot or team", () => {
    const current = data();
    expect(plan(current, { type: "create_team", name: "Ops", members: ["Cy"] })).toEqual({
      state: "problem",
      problem: "unknownBot",
      name: "Cy",
    });
    expect(plan(current, { type: "update_team", team: "Ops" }).state).toBe("problem");
  });

  it("removes neither of two teams that share a name", () => {
    const made = plan(data(), { type: "create_team", name: "Ops", members: ["Ada"] });
    if (made.state !== "ready") throw new Error(made.state);
    const twice = {
      ...made.data,
      projects: [...made.data.projects!, { ...made.data.projects![0]!, id: "other" }],
    };
    expect(plan(twice, { type: "delete_team", team: "Ops" })).toEqual({
      state: "problem",
      problem: "unknownTeam",
      name: "Ops",
    });
  });

  it("is read only from a finished setup call", () => {
    const detail = {
      type: "unknown" as const,
      input: {},
      output: {
        kind: "setup_suggestion",
        change: { type: "set_skill", skill: "notes", enabled: true },
        reason: "Useful.",
      },
    };
    const call = { toolName: "suggest_setup_change", status: "completed", detail };
    expect(botsSetupSuggestion(call)?.change.type).toBe("set_skill");
    expect(botsSetupSuggestion({ ...call, status: "running" })).toBeNull();
    expect(botsSetupSuggestion({ ...call, toolName: "other" })).toBeNull();
  });
});
