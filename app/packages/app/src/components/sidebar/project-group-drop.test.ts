import { expect, test } from "vitest";
import type { ProjectGroup } from "@/stores/project-groups-store";
import {
  applySidebarProjectDrop,
  groupDragId,
  projectDragId,
  type ProjectDropEntry,
} from "./project-group-drop";

const groups: ProjectGroup[] = [
  { id: "work", name: "Work", keys: ["mac:a", "mac:b"] },
  { id: "other", name: "Other", keys: ["win:d"] },
];
const entries: ProjectDropEntry[] = [
  { kind: "group", groupId: "work", keys: ["mac:a", "mac:b"] },
  { kind: "project", key: "win:c" },
  { kind: "group", groupId: "other", keys: ["win:d"] },
];
const savedOrder = ["mac:a", "mac:b", "offline:old", "win:c", "win:d"];

test("center drop creates a group only after the gesture owner arms its center target", () => {
  const result = applySidebarProjectDrop({
    entries,
    groups,
    savedOrder,
    sourceId: projectDragId("win:c"),
    targetId: projectDragId("mac:a"),
    placement: "center",
  });
  expect(result?.groups.find((group) => group.id === "work")?.keys).toEqual([
    "mac:a",
    "win:c",
    "mac:b",
  ]);
  expect(result?.projectOrder).toEqual(["mac:a", "win:c", "mac:b", "win:d", "offline:old"]);
});

test("center drop between standalone host-qualified projects creates one group", () => {
  const result = applySidebarProjectDrop({
    entries: [
      { kind: "project", key: "mac:a" },
      { kind: "project", key: "win:b" },
    ],
    groups: [],
    savedOrder: ["mac:a", "win:b"],
    sourceId: projectDragId("mac:a"),
    targetId: projectDragId("win:b"),
    placement: "center",
    createGroupId: () => "new-group",
  });
  expect(result?.groups).toEqual([{ id: "new-group", name: "", keys: ["win:b", "mac:a"] }]);
  expect(result?.projectOrder).toEqual(["win:b", "mac:a"]);
});

test("edge drop moves a member out before a top-level project and preserves its named group", () => {
  const result = applySidebarProjectDrop({
    entries,
    groups,
    savedOrder,
    sourceId: projectDragId("mac:a"),
    targetId: projectDragId("win:c"),
    placement: "before",
  });
  expect(result?.groups.find((group) => group.id === "work")).toEqual({
    id: "work",
    name: "Work",
    keys: ["mac:b"],
  });
  expect(result?.projectOrder).toEqual(["mac:b", "mac:a", "win:c", "win:d", "offline:old"]);
});

test("member dropped at another group member edge moves groups at that member position", () => {
  const result = applySidebarProjectDrop({
    entries,
    groups,
    savedOrder,
    sourceId: projectDragId("mac:b"),
    targetId: projectDragId("win:d"),
    placement: "before",
  });
  expect(result?.groups.find((group) => group.id === "other")?.keys).toEqual(["mac:b", "win:d"]);
  expect(result?.groups.find((group) => group.id === "work")?.keys).toEqual(["mac:a"]);
  expect(result?.projectOrder).toEqual(["mac:a", "win:c", "mac:b", "win:d", "offline:old"]);
});

test("group header edge reorders the whole group without changing membership", () => {
  const result = applySidebarProjectDrop({
    entries,
    groups,
    savedOrder,
    sourceId: groupDragId("work"),
    targetId: groupDragId("other"),
    placement: "after",
  });
  expect(result?.groups).toEqual(groups);
  expect(result?.projectOrder).toEqual(["win:c", "win:d", "mac:a", "mac:b", "offline:old"]);
});

test("dropping a member after its own group header moves it to top level", () => {
  const result = applySidebarProjectDrop({
    entries,
    groups,
    savedOrder,
    sourceId: projectDragId("mac:a"),
    targetId: groupDragId("work"),
    placement: "after",
  });
  expect(result?.groups.find((group) => group.id === "work")?.keys).toEqual(["mac:b"]);
  expect(result?.projectOrder).toEqual(["mac:b", "mac:a", "win:c", "win:d", "offline:old"]);
});

test("cancelled or self drops do not mutate grouping or order", () => {
  expect(
    applySidebarProjectDrop({
      entries,
      groups,
      savedOrder,
      sourceId: projectDragId("win:c"),
      targetId: projectDragId("win:c"),
      placement: "center",
    }),
  ).toBeNull();
  expect(groups[0]?.keys).toEqual(["mac:a", "mac:b"]);
  expect(savedOrder).toEqual(["mac:a", "mac:b", "offline:old", "win:c", "win:d"]);
});
