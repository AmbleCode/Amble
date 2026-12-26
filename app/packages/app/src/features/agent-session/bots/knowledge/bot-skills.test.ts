import { describe, expect, it } from "vitest";
import type { BotKnowledgeRequest, BotKnowledgeResult } from "@getpaseo/protocol/bot-knowledge";
import type { DotChat } from "../model";
import { botSkillSources, readBotSkills, type BotSkillsPorts } from "./bot-skills";

function chat(agentId: string, patch: Partial<DotChat> = {}): DotChat {
  return {
    draftId: agentId,
    dotId: "bot",
    pageId: null,
    title: agentId,
    createdAt: 1,
    serverId: "pc",
    workspaceId: agentId,
    agentId,
    ...patch,
  } as DotChat;
}

type Answer = (request: BotKnowledgeRequest) => BotKnowledgeResult | string;

function computer(answer: Answer) {
  const asked: string[] = [];
  const ports: BotSkillsPorts = {
    supports: (serverId) => serverId !== "off",
    request: async (_serverId, request) => {
      asked.push(`${request.action}:${request.agentId}`);
      const result = answer(request);
      if (typeof result === "string") throw new Error(result);
      return result;
    },
  };
  return { ports, asked };
}

const grants = (...names: string[]): BotKnowledgeResult => ({
  type: "skill-grants",
  skills: names.map((name) => ({ id: name, name, enabled: true })),
});
const snapshot: BotKnowledgeResult = {
  type: "snapshot",
  snapshot: {
    generation: 0,
    binding: null,
    latestCapture: null,
    archive: [],
    memories: [],
    proposals: [],
  },
};

describe("a Bot's skills", () => {
  it("asks the newest conversation of each workspace, and only the Bot's linked ones", () => {
    expect(
      botSkillSources(
        [
          chat("old", { workspaceId: "w" }),
          chat("new", { workspaceId: "w" }),
          chat("other-bot", { dotId: "someone" }),
          chat("unsent", { agentId: null }),
          chat("laptop", { serverId: "laptop" }),
        ],
        "bot",
      ),
    ).toEqual([
      { serverId: "laptop", targets: [expect.objectContaining({ agentId: "laptop" })] },
      { serverId: "pc", targets: [expect.objectContaining({ agentId: "new" })] },
    ]);
  });

  it("reads through another conversation when one has no access", async () => {
    const { ports } = computer((request) => {
      if (request.agentId === "no-access") return "BOT_KNOWLEDGE_DENIED";
      return request.action === "list_skill_grants" ? grants("Release notes") : snapshot;
    });
    const reading = await readBotSkills([chat("granted"), chat("no-access")], "bot", ports);
    expect(reading.skills.map((skill) => skill.name)).toEqual(["Release notes"]);
    expect(reading).toMatchObject({ started: true, refused: false, unread: [] });
  });

  it("tells a refusal from a computer that did not answer", async () => {
    const refused = computer(() => "BOT_KNOWLEDGE_DENIED");
    expect(await readBotSkills([chat("a")], "bot", refused.ports)).toMatchObject({
      skills: [],
      refused: true,
      unread: [],
    });
    const failed = computer(() => "BOT_KNOWLEDGE_UNAVAILABLE");
    expect(
      await readBotSkills([chat("a"), chat("b", { serverId: "off" })], "bot", failed.ports),
    ).toMatchObject({ skills: [], refused: false, unread: ["off", "pc"] });
  });

  it("offers to add only installed skills that are off, and lists a proposal as waiting", async () => {
    const { ports } = computer((request) => {
      if (request.action === "list_skill_grants")
        return {
          type: "skill-grants",
          skills: [
            { id: "on", name: "On", enabled: true },
            { id: "off", name: "Off", enabled: false },
          ],
        };
      return {
        type: "snapshot",
        snapshot: {
          ...(snapshot as Extract<BotKnowledgeResult, { type: "snapshot" }>).snapshot,
          proposals: [
            { id: "p", kind: "skill", decision: "pending", title: "New", appliedSkill: null },
            { id: "m", kind: "memory", decision: "pending", title: "Memory", appliedSkill: null },
          ] as never,
        },
      };
    });
    const reading = await readBotSkills([chat("a")], "bot", ports);
    expect(reading.skills.map((skill) => [skill.name, skill.state])).toEqual([
      ["New", "pending"],
      ["On", "on"],
    ]);
    expect(reading.available.map((choice) => choice.name)).toEqual(["Off"]);
  });

  it("asks nothing for a Bot that has no conversation", async () => {
    const { ports, asked } = computer(() => grants());
    expect(await readBotSkills([], "bot", ports)).toMatchObject({ started: false, refused: false });
    expect(asked).toEqual([]);
  });
});
