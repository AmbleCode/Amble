import { expect, test } from "vitest";
import {
  addDot,
  addSpace,
  addBotsProject,
  assignProjectBot,
  editBotsProject,
  removeDot,
  removeEmptySpace,
  removeBotsProject,
  setDefaultSpace,
} from "../actions";
import { emptyDotsData, readDotsData, botsWorkspaceTarget } from "../model";
import { botChatLabel, botRoleSummary, projectBotRows } from "./model";

function fixture() {
  return addBotsProject(
    addDot(addDot(addSpace(emptyDotsData(), "space"), "one"), "two"),
    "project",
  );
}

test("projects group multiple bots without changing grants, drafts or canonical links", () => {
  const initial = { ...fixture(), tasks: { one: "Unsent draft" } };
  const next = assignProjectBot(
    assignProjectBot(initial, "project", "one", true),
    "project",
    "two",
    true,
  );
  const selected = editBotsProject(next, "project", { name: "Research", spaceId: "space" });
  expect(readDotsData(selected).projects).toEqual([
    { id: "project", name: "Research", spaceId: "space", dotIds: ["one", "two"] },
  ]);
  expect(selected.dots).toBe(initial.dots);
  expect(selected.chats).toBe(initial.chats);
  expect(selected.tasks).toBe(initial.tasks);
  expect(() => setDefaultSpace(selected, "one", "space")).toThrow("DOTS_PAGE_SCOPE_DENIED");
  expect(assignProjectBot(selected, "project", "one", true).projects?.[0].dotIds).toEqual([
    "one",
    "two",
  ]);
});

test("invalid project references and duplicate IDs fail closed; legacy data stays unchanged", () => {
  const data = fixture();
  const project = data.projects![0];
  for (const invalid of [
    { ...project, spaceId: "missing" },
    { ...project, dotIds: ["missing"] },
    { ...project, dotIds: ["one", "one"] },
  ])
    expect(() => readDotsData({ ...data, projects: [invalid] })).toThrow();
  expect(() => readDotsData({ ...data, projects: [project, project] })).toThrow();
  const legacy = emptyDotsData();
  expect(readDotsData(legacy)).toEqual(legacy);
  expect(readDotsData(legacy).projects).toBeUndefined();
});

test("removing a bot or empty Space updates only project references; removing a project keeps work", () => {
  const data = editBotsProject(assignProjectBot(fixture(), "project", "one", true), "project", {
    spaceId: "space",
  });
  expect(readDotsData(removeDot(data, "one")).projects![0].dotIds).toEqual([]);
  expect(readDotsData(removeEmptySpace(data, "space")).projects![0].spaceId).toBeNull();
  const removed = removeBotsProject(data, "project");
  expect(removed.projects).toEqual([]);
  expect(removed.dots).toBe(data.dots);
  expect(removed.spaces).toBe(data.spaces);
  expect(removed.tasks).toBe(data.tasks);
  expect(removed.chats).toBe(data.chats);
});

test("overview distinguishes unsent drafts, saved conversations and approved defaults", () => {
  const data = editBotsProject(assignProjectBot(fixture(), "project", "one", true), "project", {
    spaceId: "space",
  });
  data.tasks.one = "Unsent task";
  data.chats = [2, 1].map((createdAt) => ({
    draftId: `draft-${createdAt}`,
    dotId: "one",
    pageId: null,
    title: `Conversation ${createdAt}`,
    createdAt,
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent",
  }));
  expect(projectBotRows(data, data.projects![0])[0]).toMatchObject({
    taskDraft: "Unsent task",
    spaceState: "needs-access",
    latestChat: { draftId: "draft-2" },
  });
  data.dots[0].authorizedSpaceIds = ["space"];
  expect(projectBotRows(data, data.projects![0])[0].spaceState).toBe("available");
  const selected = setDefaultSpace(data, "one", "space");
  expect(projectBotRows(selected, selected.projects![0])[0].spaceState).toBe("default");
  expect(projectBotRows(selected, selected.projects![0])).toHaveLength(1);
});

test("a bot's chat label never repeats the bot's name", () => {
  const t = (key: string) => key;
  expect(botChatLabel("Growth: SEO and content", "growth: seo and content", t)).toBe(
    "Open latest chat",
  );
  expect(botChatLabel("  Keyword research  ", "Growth", t)).toBe("Keyword research");
  expect(botChatLabel("   ", "Growth", t)).toBe("Untitled chat");
});

test("a bot's role summary is its first plain instruction line, bounded", () => {
  expect(botRoleSummary("")).toBe("");
  expect(botRoleSummary("  \n \n")).toBe("");
  expect(botRoleSummary("\n\nTriage bugs.\nSecond line")).toBe("Triage bugs.");
  expect(botRoleSummary("## **Research** `competitors`\nmore")).toBe("Research competitors");
  expect(botRoleSummary("- Watch the  inbox")).toBe("Watch the inbox");
  expect(botRoleSummary("3D modeling assistant")).toBe("3D modeling assistant");
  expect(botRoleSummary("2FA support")).toBe("2FA support");
  expect(botRoleSummary("1. Triage bugs")).toBe("Triage bugs");
  expect(botRoleSummary("😀".repeat(100))).toBe(`${"😀".repeat(79)}…`);
  const long = botRoleSummary("a".repeat(200));
  expect(long.length).toBeLessThanOrEqual(80);
  expect(long.endsWith("…")).toBe(true);
});

test("a bot has a viewable workspace only when a saved conversation or computer binding supplies one", () => {
  const base = fixture();
  const first = base.dots[0];
  expect(botsWorkspaceTarget(base, first)).toBeNull();
  const bound = {
    ...base,
    dots: base.dots.map((dot) =>
      dot.id === first.id
        ? { ...dot, computerBinding: { serverId: "host", workspaceId: "workspace", source: null } }
        : dot,
    ),
  };
  expect(botsWorkspaceTarget(bound, bound.dots[0])).toEqual({
    serverId: "host",
    workspaceId: "workspace",
    agentId: null,
  });
  const chatBound = readDotsData({
    ...base,
    chats: [
      {
        draftId: "draft",
        dotId: first.id,
        pageId: null,
        title: "Work",
        createdAt: 1,
        serverId: "host",
        workspaceId: "chat-workspace",
        agentId: "agent",
      },
    ],
  });
  expect(botsWorkspaceTarget(chatBound, chatBound.dots[0])).toEqual({
    serverId: "host",
    workspaceId: "chat-workspace",
    agentId: "agent",
  });
});
