import { expect, test } from "vitest";
import { addDot } from "./actions";
import { emptyDotsData, readDotsData } from "./model";
import { keepsBotModelSetting, selectBotsModel, botsModelSelectionKey } from "./model-selection";

test("each specialist retains its own model and computer without changing drafts or grants", () => {
  const original = addDot(addDot(emptyDotsData(), "writer"), "reviewer");
  original.tasks = { writer: "Unsent writing", reviewer: "Unsent review" };
  original.dots[0].profileBinding = { serverId: "first", profileId: "saved-profile" };
  const writer = { serverId: "first", provider: "custom-provider", model: "chosen/model" };
  const reviewer = { serverId: "second", provider: "another-provider", model: "another/model" };
  const saved = selectBotsModel(selectBotsModel(original, "writer", writer), "reviewer", reviewer);
  const restored = readDotsData(JSON.parse(JSON.stringify(saved)));
  expect(restored.dots[0]).toMatchObject({ modelBinding: writer, profileBinding: null });
  expect(restored.dots[1]).toMatchObject({ modelBinding: reviewer });
  expect(restored.tasks).toEqual(original.tasks);
  expect(restored.spaces).toEqual([]);
  expect(restored.dots[0].policy).toBeUndefined();
  expect(original.dots[0].profileBinding?.profileId).toBe("saved-profile");
  const cleared = selectBotsModel(restored, "writer", null);
  expect(cleared.dots[0].modelBinding).toBeNull();
  expect(cleared.dots[1].modelBinding).toEqual(reviewer);
});

test("old specialist data is unchanged and malformed model choices do not mutate it", () => {
  const original = addDot(emptyDotsData(), "writer");
  expect(readDotsData(original)).toEqual(original);
  expect(readDotsData(original).dots[0].modelBinding).toBeUndefined();
  expect(() =>
    selectBotsModel(original, "writer", { serverId: "", provider: "p", model: "m" }),
  ).toThrow();
  expect(() =>
    selectBotsModel(original, "writer", { serverId: "h", provider: "p", model: "x".repeat(1001) }),
  ).toThrow();
  expect(selectBotsModel(original, "absent", { serverId: "h", provider: "p", model: "" })).toBe(
    original,
  );
  expect(original.dots[0].modelBinding).toBeUndefined();
});

test("newer model or profile choices cancel stale prepared-chat navigation", () => {
  const data = addDot(addDot(emptyDotsData(), "writer"), "reviewer");
  const key = botsModelSelectionKey(data);
  const model = { serverId: "host", provider: "p", model: "m" };
  expect(botsModelSelectionKey(selectBotsModel(data, "writer", model))).toBe(key);
  expect(botsModelSelectionKey(selectBotsModel(data, "reviewer", model))).not.toBe(key);
  const withProfile = structuredClone(data);
  withProfile.dots[1].profileBinding = { serverId: "h", profileId: "p" };
  expect(botsModelSelectionKey(withProfile)).not.toBe(key);
});

test("only a Coordinator or a connected Bot keeps the model setting; saved values stay on disk", () => {
  const data = addDot(emptyDotsData(), "writer");
  const [dot] = data.dots;
  const saved = { serverId: "first", provider: "claude", model: "chosen/model" };
  const bound = selectBotsModel(data, "writer", saved);
  expect(keepsBotModelSetting(bound, bound.dots[0]!)).toBe(false);
  expect(bound.dots[0]!.modelBinding).toEqual(saved);
  const unbound = { ...dot!, profileBinding: null };
  expect(keepsBotModelSetting(data, unbound)).toBe(false);
  expect(
    keepsBotModelSetting(data, {
      id: "writer",
      modelBinding: { ...saved, provider: "ag-ui-helper" },
    }),
  ).toBe(true);
  const coordinated = {
    projects: [
      { id: "launch", name: "Launch", coordinatorId: "writer" },
    ] as unknown as typeof data.projects,
  };
  expect(keepsBotModelSetting(coordinated, { id: "coordinator-launch" })).toBe(true);
});
