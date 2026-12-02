import { expect, test, vi } from "vitest";
import {
  addProjectToGroup,
  applyProjectDrop,
  buildGroupedEntries,
  createProjectGroup,
  dissolveProjectGroup,
  findGroupForMember,
  generateProjectGroupId,
  normalizeProjectGroups,
  removeProjectFromGroup,
  renameProjectGroup,
  reorderProjectGroupMembers,
  resolveProjectGroupName,
  setProjectGroupMemberOrder,
  type ProjectGroup,
} from "./state";
import { createProjectGroups } from "./index";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: async (key: string) => {
      data.delete(key);
    },
  };
}

function group(id: string, keys: string[], name = ""): ProjectGroup {
  return { id, keys, name };
}

const newGroupId = () => "group-test";

test("a drop creates one group and later drops move membership between groups", () => {
  let groups = applyProjectDrop([], "a", "b", newGroupId);
  expect(groups).toEqual([{ id: "group-test", name: "", keys: ["b", "a"] }]);

  groups = applyProjectDrop(groups, "c", "b", newGroupId);
  expect(groups).toEqual([{ id: "group-test", name: "", keys: ["b", "c", "a"] }]);

  const second = applyProjectDrop([], "x", "y", () => "group-second");
  groups = normalizeProjectGroups([...groups, ...second]);
  expect(groups).toHaveLength(2);

  groups = addProjectToGroup(groups, "group-second", "a");
  expect(findGroupForMember(groups, "a")?.id).toBe("group-second");
  expect(findGroupForMember(groups, "b")?.keys).toEqual(["b", "c"]);
  expect(findGroupForMember(groups, "x")?.keys).toEqual(["y", "x", "a"]);
});

test("moving a member out keeps the source group with its remaining project", () => {
  const first = group("g1", ["a", "b"]);
  const second = group("g2", ["x", "y"]);
  const groups = addProjectToGroup([first, second], "g2", "a");
  expect(groups).toEqual([
    { id: "g1", name: "", keys: ["b"] },
    { id: "g2", name: "", keys: ["x", "y", "a"] },
  ]);
  expect(findGroupForMember(groups, "b")?.id).toBe("g1");
});

test("dropping a grouped project onto a standalone project forms a new group", () => {
  const groups = applyProjectDrop(
    [group("old", ["a", "b"], "Named group")],
    "a",
    "standalone",
    () => "new",
  );
  expect(groups).toEqual([group("old", ["b"], "Named group"), group("new", ["standalone", "a"])]);
});

test("dropping a member onto a sibling reorders it inside the group", () => {
  const groups = reorderProjectGroupMembers([group("g1", ["a", "b", "c"])], "g1", "c", "a");
  expect(groups[0]?.keys).toEqual(["a", "c", "b"]);
});

test("an explicit removal dissolves a group that would be left with one project", () => {
  expect(removeProjectFromGroup([group("g1", ["a", "b"])], "g1", "a")).toEqual([]);
  expect(removeProjectFromGroup([group("g1", ["a", "b"], "Team apps")], "g1", "a")).toEqual([
    group("g1", ["b"], "Team apps"),
  ]);
  expect(removeProjectFromGroup([group("g1", ["a", "b", "c"])], "g1", "a")[0]?.keys).toEqual([
    "b",
    "c",
  ]);
});

test("a group can start around one project and grow later", () => {
  const created = createProjectGroup([group("g1", ["a", "b"])], "c", newGroupId);
  expect(created).toEqual([
    { id: "g1", name: "", keys: ["a", "b"] },
    { id: "group-test", name: "", keys: ["c"] },
  ]);

  const grown = addProjectToGroup(created, "group-test", "a");
  expect(findGroupForMember(grown, "a")?.keys).toEqual(["c", "a"]);
  expect(findGroupForMember(grown, "b")?.keys).toEqual(["b"]);
});

test("moving a project out of one group and into a new one releases the old membership", () => {
  const created = createProjectGroup([group("g1", ["a", "b"])], "a", newGroupId);
  expect(created).toEqual([
    { id: "g1", name: "", keys: ["b"] },
    { id: "group-test", name: "", keys: ["a"] },
  ]);
  expect(findGroupForMember(created, "b")?.id).toBe("g1");
});

test("dissolving a group returns its members to the list", () => {
  expect(dissolveProjectGroup([group("g1", ["a", "b"]), group("g2", ["c", "d"])], "g1")).toEqual([
    { id: "g2", name: "", keys: ["c", "d"] },
  ]);
});

test("member order persistence keeps members hidden from the drag as a remainder", () => {
  const groups = setProjectGroupMemberOrder([group("g1", ["a", "b", "c", "d"])], "g1", ["d", "a"]);
  expect(groups[0]?.keys).toEqual(["d", "a", "b", "c"]);
});

test("rename trims and caps the group name, and blank falls back to the default", () => {
  const renamed = renameProjectGroup([group("g1", ["a", "b"], "old")], "g1", "  Team apps  ");
  expect(renamed[0]?.name).toBe("Team apps");
  expect(resolveProjectGroupName(renamed[0]!)).toBe("Team apps");
  expect(resolveProjectGroupName(renameProjectGroup(renamed, "g1", "   ")[0]!)).toBe("Group");
});

test("buildGroupedEntries uses the first visible member position and hides unseen members", () => {
  const items = ["a", "b", "c", "d"].map((key) => ({ key }));
  const groups = [group("g1", ["b", "d"]), group("g2", ["c", "missing"])];
  const entries = buildGroupedEntries({ items, keyOf: (item) => item.key, groups });
  expect(
    entries.map((entry) => (entry.kind === "project" ? entry.item.key : entry.group.id)),
  ).toEqual(["a", "g1", "g2"]);
  const first = entries[1];
  if (first.kind !== "group") throw new Error("expected group entry");
  expect(first.members.map((member) => member.key)).toEqual(["b", "d"]);
  const second = entries[2];
  if (second.kind !== "group") throw new Error("expected group entry");
  expect(second.members.map((member) => member.key)).toEqual(["c"]);
  expect(
    buildGroupedEntries({
      items,
      keyOf: (item) => item.key,
      groups: [group("g3", ["missing1", "missing2"])],
    }),
  ).toHaveLength(4);
});

test("buildGroupedEntries keeps a project inside its group in group order", () => {
  const items = [{ key: "a" }, { key: "b" }, { key: "c" }];
  const entries = buildGroupedEntries({
    items,
    keyOf: (item) => item.key,
    groups: [group("g1", ["c", "a"])],
  });
  expect(entries).toHaveLength(2);
  const [first, second] = entries;
  expect(first.kind).toBe("group");
  if (first.kind !== "group" || second.kind !== "project")
    throw new Error("unexpected entry shape");
  expect(first.members.map((member) => member.key)).toEqual(["c", "a"]);
  expect(second.item.key).toBe("b");
});

test("buildGroupedEntries renders every project flat when no groups exist", () => {
  const items = [{ key: "a" }, { key: "b" }];
  const entries = buildGroupedEntries({ items, keyOf: (item) => item.key, groups: [] });
  expect(entries).toEqual([
    { kind: "project", item: { key: "a" } },
    { kind: "project", item: { key: "b" } },
  ]);
});

test("groups persisted before the store moved still load from the launcher key", async () => {
  const storage = memory();
  storage.data.set(
    "amble-quick-launcher-groups-v1",
    JSON.stringify({
      state: { groups: [{ id: "legacy", name: "Old group", keys: ["a", "b"] }] },
      version: 0,
    }),
  );
  const store = createProjectGroups(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().groups).toEqual([{ id: "legacy", name: "Old group", keys: ["a", "b"] }]);
});

test("groups persist per device and invalid storage is discarded", async () => {
  const storage = memory();
  const store = createProjectGroups(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  store.getState().applyProjectDrop("a", "b");
  store.getState().applyProjectDrop("c", "b");
  store.getState().createGroupForProject("solo");
  const restarted = createProjectGroups(storage);
  await vi.waitFor(() => expect(restarted.persist.hasHydrated()).toBe(true));
  const groups = restarted.getState().groups;
  expect(groups.find((entry) => entry.keys.includes("b"))?.keys).toEqual(["b", "c", "a"]);
  expect(groups.some((entry) => entry.keys.length === 1 && entry.keys[0] === "solo")).toBe(true);

  storage.data.set(
    "amble-quick-launcher-groups-v1",
    JSON.stringify({
      state: { groups: [{ id: "one", name: "", keys: [] }] },
      version: 0,
    }),
  );
  const invalid = createProjectGroups(storage);
  await vi.waitFor(() => expect(invalid.persist.hasHydrated()).toBe(true));
  expect(invalid.getState().groups).toEqual([]);
});

test("generated ids are unique enough for two quick groups", () => {
  expect(generateProjectGroupId()).not.toBe(generateProjectGroupId());
});
