import { expect, test } from "vitest";
import { addDot, addBotsProject, addSpace, editBotsProject } from "../actions";
import { emptyDotsData, readDotsData } from "../model";
import { projectCoordinatorId } from "../project-board/model";
import { COORDINATOR_INSTRUCTIONS, selectProjectCoordinator } from "./coordinator";
import {
  composeCoordinatorInstructions,
  coordinatorSettingsParagraph,
  resolveCoordinatorSettings,
  setCoordinatorSettings,
} from "./coordinator-settings";

function withCoordinator() {
  const data = editBotsProject(
    addBotsProject(addDot(addSpace(emptyDotsData(), "space"), "bot"), "project"),
    "project",
    { spaceId: "space" },
  );
  return selectProjectCoordinator(data, "project");
}
const coordinatorOf = (data: ReturnType<typeof withCoordinator>) =>
  data.dots.find((dot) => dot.id === projectCoordinatorId("project"))!;

test("absent settings resolve to today's behaviour and add nothing to the instructions", () => {
  expect(resolveCoordinatorSettings(undefined)).toEqual({
    checkIn: "blocked",
    staffing: "propose",
    detail: "standard",
  });
  expect(coordinatorSettingsParagraph({})).toBe("");
  expect(composeCoordinatorInstructions(undefined)).toBe(COORDINATOR_INSTRUCTIONS);
  expect(
    composeCoordinatorInstructions({ checkIn: "blocked", staffing: "propose", detail: "standard" }),
  ).toBe(COORDINATOR_INSTRUCTIONS);
});

test("changed settings add one fixed paragraph and keep the approval rule", () => {
  const text = composeCoordinatorInstructions({ checkIn: "milestones", detail: "brief" });
  expect(text.startsWith(COORDINATOR_INSTRUCTIONS)).toBe(true);
  expect(text).toContain("each milestone");
  expect(text).toContain("one or two short sentences");
  expect(text).not.toContain("existing bots; do not propose");
  expect(text).toContain("asking for approval before any bot is created");
  expect(composeCoordinatorInstructions({ staffing: "reuse" })).toContain("existing bots");
});

test("changing a setting stores it, rewrites managed instructions and reverts cleanly", () => {
  const first = withCoordinator();
  const changed = setCoordinatorSettings(first, "project", { detail: "detailed" });
  expect(changed.projects?.[0].coordinatorSettings).toEqual({ detail: "detailed" });
  expect(coordinatorOf(changed).instructions).toBe(
    composeCoordinatorInstructions({ detail: "detailed" }),
  );
  expect(readDotsData(changed).projects?.[0].coordinatorSettings).toEqual({ detail: "detailed" });
  const again = setCoordinatorSettings(changed, "project", { checkIn: "every-piece" });
  expect(again.projects?.[0].coordinatorSettings).toEqual({
    checkIn: "every-piece",
    detail: "detailed",
  });
  const reverted = setCoordinatorSettings(
    setCoordinatorSettings(again, "project", { checkIn: "blocked" }),
    "project",
    { detail: "standard" },
  );
  expect(reverted.projects?.[0]).not.toHaveProperty("coordinatorSettings");
  expect(coordinatorOf(reverted).instructions).toBe(COORDINATOR_INSTRUCTIONS);
});

test("a Coordinator the person edited keeps its instructions", () => {
  const first = withCoordinator();
  const id = projectCoordinatorId("project");
  const edited = {
    ...first,
    dots: first.dots.map((dot) =>
      dot.id === id ? Object.assign({}, dot, { instructions: "Mine" }) : dot,
    ),
  };
  const next = setCoordinatorSettings(edited, "project", { checkIn: "milestones" });
  expect(coordinatorOf(next).instructions).toBe("Mine");
  expect(next.projects?.[0].coordinatorSettings).toEqual({ checkIn: "milestones" });
});

test("settings change no grant, membership or Space", () => {
  const first = withCoordinator();
  const next = setCoordinatorSettings(first, "project", { staffing: "reuse" });
  const { instructions: _a, ...before } = coordinatorOf(first);
  const { instructions: _b, ...after } = coordinatorOf(next);
  expect(after).toEqual(before);
  expect(next.projects?.[0]).toMatchObject({ dotIds: [], spaceId: "space" });
});

test("a new or refreshed Coordinator uses the project's saved settings", () => {
  const data = setCoordinatorSettings(
    editBotsProject(
      addBotsProject(addDot(addSpace(emptyDotsData(), "space"), "bot"), "project"),
      "project",
      { spaceId: "space" },
    ),
    "project",
    { detail: "brief" },
  );
  const opened = selectProjectCoordinator(data, "project");
  expect(coordinatorOf(opened).instructions).toBe(
    composeCoordinatorInstructions({ detail: "brief" }),
  );
});

test("invalid values are rejected when a document is read", () => {
  const project = { id: "p", name: "n", spaceId: null, dotIds: [] };
  expect(() =>
    readDotsData({
      ...emptyDotsData(),
      projects: [{ ...project, coordinatorSettings: { checkIn: "daily" } }],
    }),
  ).toThrow();
  expect(
    readDotsData({
      ...emptyDotsData(),
      projects: [{ ...project, coordinatorSettings: { checkIn: "milestones" } }],
    }).projects?.[0].coordinatorSettings,
  ).toEqual({ checkIn: "milestones" });
});
