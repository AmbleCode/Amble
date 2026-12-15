import { describe, expect, it } from "vitest";
import type { AgentSkillCatalogItem } from "@getpaseo/protocol/messages";
import type { BotLearningProposal } from "@getpaseo/protocol/bot-knowledge";
import { savedFromSuggestion, visibleSkills } from "./skills-list-model";

const item = (patch: Partial<AgentSkillCatalogItem>): AgentSkillCatalogItem => ({
  id: "deploy",
  name: "Deploy",
  description: "Ship the app",
  source: "user",
  scope: "computer",
  providers: [],
  installed: true,
  editable: true,
  removable: true,
  revision: "a".repeat(64),
  ...patch,
});

describe("saved skills list", () => {
  const items = [
    item({}),
    item({ id: "p1", name: "Project one", scope: "project", projectId: "proj", source: "project" }),
    item({ id: "p2", name: "Other project", scope: "project", projectId: "other" }),
    item({ id: "locked", name: "Locked", editable: false, removable: false }),
  ];

  it("shows computer skills and this project's skills that can be changed or removed", () => {
    expect(visibleSkills(items, "proj", "").map((entry) => entry.id)).toEqual(["deploy", "p1"]);
    expect(visibleSkills(items, null, "").map((entry) => entry.id)).toEqual(["deploy"]);
  });

  it("searches name, description and source", () => {
    expect(visibleSkills(items, "proj", "ship").map((entry) => entry.id)).toEqual(["deploy", "p1"]);
    expect(visibleSkills(items, "proj", "one").map((entry) => entry.id)).toEqual(["p1"]);
    expect(visibleSkills(items, "proj", "nothing")).toEqual([]);
  });

  it("matches a skill to the suggestion that was applied to it", () => {
    const proposal = {
      appliedSkill: { id: "p1", projectId: "proj", revision: "b".repeat(64) },
    } as BotLearningProposal;
    expect(savedFromSuggestion(items[1]!, [proposal])).toBe(true);
    expect(savedFromSuggestion(items[0]!, [proposal])).toBe(false);
  });
});
