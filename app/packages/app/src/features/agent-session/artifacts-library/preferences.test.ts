import { expect, it } from "vitest";
import { createArtifactPreferences } from "./preferences";

it("persists favorites across restarts without persisting file content or search text", async () => {
  let saved: string | null = null;
  const storage = {
    getItem: () => saved,
    setItem: (_key: string, value: string) => {
      saved = value;
    },
    removeItem: () => {
      saved = null;
    },
  };
  const first = createArtifactPreferences(storage);
  await first.persist.rehydrate();
  first.getState().toggleFavorite("mac:report");
  first.getState().setFilters({ query: "private draft" });
  expect(JSON.parse(saved!)).toEqual({ state: { favorites: ["mac:report"] }, version: 1 });
  const reopened = createArtifactPreferences(storage);
  await reopened.persist.rehydrate();
  expect(reopened.getState().favorites).toEqual(["mac:report"]);
  expect(reopened.getState().filters.query).toBe("");
  reopened.getState().toggleFavorite("mac:report");
  expect(reopened.getState().favorites).toEqual([]);
});

it("recovers from malformed persisted favorites", async () => {
  const store = createArtifactPreferences({
    getItem: () => '{"state":{"favorites":42}}',
    setItem: () => {},
    removeItem: () => {},
  });
  await store.persist.rehydrate();
  expect(store.getState().favorites).toEqual([]);
});

it("defaults to 30 days and preserves the range with other filters until cleared", () => {
  const store = createArtifactPreferences({
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  });
  expect(store.getState().filters.timeFrame).toBe("last30");
  store.getState().setFilters({ timeFrame: "last90", query: "report", projectId: "project" });
  store.getState().setFilters({ favoritesOnly: true });
  expect(store.getState().filters).toMatchObject({
    timeFrame: "last90",
    query: "report",
    projectId: "project",
    favoritesOnly: true,
  });
  store.getState().clearFilters();
  expect(store.getState().filters).toMatchObject({
    timeFrame: "last30",
    query: "",
    projectId: "",
    favoritesOnly: false,
  });
});
