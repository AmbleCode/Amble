import { describe, expect, it } from "vitest";
import { buildHub } from "../bots-overview/hub-model";
import { emptyDotsData, readDotsData, type DotsData } from "../model";
import {
  addBotToNewProject,
  addGroupProject,
  moveBotsProject,
  OTHER_HEADING,
  projectHeadings,
} from "./model";

const bot = (id: string) => ({ id, name: id, instructions: "", spaceId: null });
const project = (id: string, dotIds: string[]) => ({ id, name: id, spaceId: null, dotIds });
const data = (projects: ReturnType<typeof project>[]): DotsData =>
  readDotsData({ ...emptyDotsData(), dots: ["a", "b", "c"].map(bot), projects });
const resting = (saved: DotsData) => buildHub(saved.dots, new Map(), {}, new Map()).ready;
const dotIds = (items: ReturnType<typeof resting>) => items.map((item) => item.dot.id);
const drawn = (saved: DotsData) =>
  projectHeadings(resting(saved), saved.projects ?? [])?.map((heading) => [
    heading.key,
    dotIds(heading.items),
  ]) ?? null;

describe("projectHeadings", () => {
  it("draws no headings when no resting bot is in a project", () => {
    expect(drawn(data([]))).toBeNull();
    expect(drawn(data([project("empty", [])]))).toBeNull();
  });

  it("follows the saved project order, lists a bot under each of its projects and the rest last", () => {
    const saved = data([project("two", ["b", "a"]), project("one", ["a"])]);
    expect(drawn(saved)).toEqual([
      ["two", ["a", "b"]],
      ["one", ["a"]],
      [OTHER_HEADING, ["c"]],
    ]);
  });

  it("lists a project's Coordinator first under its heading, never under Other", () => {
    const saved = readDotsData({
      ...emptyDotsData(),
      dots: ["a", "b", "c", "coordinator-team"].map(bot),
      projects: [project("team", ["a", "b"])],
    });
    expect(drawn(saved)).toEqual([
      ["team", ["coordinator-team", "a", "b"]],
      [OTHER_HEADING, ["c"]],
    ]);
  });

  it("keeps a bot that needs the person out of the headings", () => {
    const saved = data([project("one", ["a", "b"])]);
    const hub = buildHub(saved.dots, new Map([["a", "waiting" as const]]), {}, new Map());
    const headings = projectHeadings(hub.ready, saved.projects ?? []);
    expect(headings?.flatMap((heading) => dotIds(heading.items))).toEqual(["b", "c"]);
    expect(hub.needs.map((item) => item.dot.id)).toEqual(["a"]);
  });
});

describe("moveBotsProject", () => {
  const saved = data([project("x", ["a"]), project("hidden", []), project("y", ["b"])]);
  const order = (value: DotsData) => value.projects?.map((entry) => entry.id);

  it("passes over projects that have no heading", () => {
    expect(order(moveBotsProject(saved, "y", -1, ["x", "y"]))).toEqual(["y", "x", "hidden"]);
    expect(order(moveBotsProject(saved, "x", 1, ["x", "y"]))).toEqual(["hidden", "y", "x"]);
  });

  it("changes nothing at either end or for an unknown project", () => {
    expect(moveBotsProject(saved, "x", -1, ["x", "y"])).toBe(saved);
    expect(moveBotsProject(saved, "y", 1, ["x", "y"])).toBe(saved);
    expect(moveBotsProject(saved, "gone", 1, ["x", "y"])).toBe(saved);
  });

  it("changes no member, Space or name", () => {
    const moved = moveBotsProject(saved, "y", -1, ["x", "y"]);
    expect(new Set(moved.projects)).toEqual(new Set(saved.projects));
  });
});

describe("addBotToNewProject", () => {
  it("makes a project with the bot and no Space, keeping the open project", () => {
    const saved = { ...data([project("x", ["a"])]), selectedProjectId: "x" };
    const next = addBotToNewProject(saved, { projectId: "new", name: "Home", dotId: "b" });
    expect(next.projects?.at(-1)).toEqual({
      id: "new",
      name: "Home",
      spaceId: null,
      dotIds: ["b"],
    });
    expect(next.selectedProjectId).toBe("x");
    expect(next.spaces).toEqual(saved.spaces);
    expect(next.dots).toEqual(saved.dots);
  });
});

describe("addGroupProject", () => {
  it("makes a project of the picked Bots, named after them, with no Space", () => {
    const next = addGroupProject(data([]), { projectId: "group", dotIds: ["a", "b"] });
    expect(next.projects).toEqual([
      { id: "group", name: "a, b", spaceId: null, dotIds: ["a", "b"] },
    ]);
    expect(next.dots).toEqual(data([]).dots);
  });
});
