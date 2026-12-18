import { describe, expect, it } from "vitest";
import type { PetState } from "@/features/agent-session/bots/pets";
import type { BotsProject, Dot, DotChat, DotsData } from "../model";
import { projectCoordinatorId } from "../project-board/model";
import { chatDateLabel, teamChats } from "./team-chats-model";

const dot = (id: string) => ({ id, name: id, instructions: "" }) as Dot;
const project = (id: string, dotIds: string[]) =>
  ({ id, name: id, dotIds, spaceId: null }) as unknown as BotsProject;
const chat = (dotId: string, createdAt: number) => ({ dotId, createdAt }) as DotChat;

const alphaCoordinator = projectCoordinatorId("alpha");
const data = {
  dots: [dot("writer"), dot("editor"), dot(alphaCoordinator)],
  projects: [project("beta", ["editor"]), project("alpha", ["writer", "editor", "gone"])],
  tasks: { [alphaCoordinator]: "  plan the launch  ", [projectCoordinatorId("beta")]: "   " },
  chats: [],
} as unknown as DotsData;

describe("teamChats", () => {
  it("gives one card per project in the saved project order", () => {
    const teams = teamChats(data, new Map(), new Map());
    expect(teams.map((team) => team.project.id)).toEqual(["beta", "alpha"]);
  });

  it("lists saved members only, without the Coordinator, so the subtitle counts the team", () => {
    const [beta, alpha] = teamChats(data, new Map(), new Map());
    expect(alpha!.members.map((member) => member.id)).toEqual(["writer", "editor"]);
    expect(beta!.members.map((member) => member.id)).toEqual(["editor"]);
    expect(alpha!.members.some((member) => member.id === alphaCoordinator)).toBe(false);
  });

  it("has no Coordinator until the project room first creates one", () => {
    const [beta, alpha] = teamChats(data, new Map(), new Map());
    expect(beta!.coordinator).toBeNull();
    expect(alpha!.coordinator?.id).toBe(alphaCoordinator);
  });

  it("places the card by the Coordinator's own reported state, like any Bot on the hub", () => {
    const states = new Map<string, PetState>([
      [alphaCoordinator, "waiting"],
      ["writer", "failed"],
    ]);
    const [beta, alpha] = teamChats(data, states, new Map());
    expect(alpha).toMatchObject({ bucket: "needs", reason: "approval" });
    // A member's failure does not move the team card: only the Coordinator's state counts.
    expect(beta).toMatchObject({ bucket: "ready", reason: "idle" });
  });

  it("keeps the Coordinator's unsent draft trimmed and ignores a blank one", () => {
    const [beta, alpha] = teamChats(data, new Map(), new Map());
    expect(alpha).toMatchObject({ draft: "plan the launch", bucket: "ready", reason: "draft" });
    expect(beta!.draft).toBeNull();
  });

  it("restores the Coordinator's newest conversation, never a member's", () => {
    const latest = new Map([
      [alphaCoordinator, chat(alphaCoordinator, 9)],
      ["editor", chat("editor", 20)],
    ]);
    const [beta, alpha] = teamChats(data, new Map(), latest);
    expect(alpha!.chat?.createdAt).toBe(9);
    expect(beta!.chat).toBeNull();
  });

  it("has no cards when there are no projects", () => {
    expect(teamChats({ ...data, projects: undefined }, new Map(), new Map())).toEqual([]);
  });
});

describe("chatDateLabel", () => {
  it("shows no date for a zero, negative, missing or non-finite time", () => {
    expect(chatDateLabel(0)).toBeNull();
    expect(chatDateLabel(-5)).toBeNull();
    expect(chatDateLabel(Number.NaN)).toBeNull();
    expect(chatDateLabel(undefined)).toBeNull();
    expect(chatDateLabel(null)).toBeNull();
  });

  it("shows the local date for a real time", () => {
    const at = Date.UTC(2026, 11, 1, 12);
    expect(chatDateLabel(at)).toBe(new Date(at).toLocaleDateString());
  });
});
