import { describe, expect, it } from "vitest";
import type { HubReason } from "./hub-model";
import { splitTasks, taskDoneKey } from "./tasks-model";

const entry = (name: string, reason: HubReason, at = 1) => ({
  name,
  reason,
  doneKey: taskDoneKey(name, at),
});
const names = (list: { name: string }[]) => list.map((item) => item.name);

describe("tasks under Needs you", () => {
  it("ranks waiting work Now and failures Today", () => {
    const split = splitTasks([entry("a", "failed"), entry("b", "approval")], new Set());
    expect(names(split.now)).toEqual(["b"]);
    expect(names(split.today)).toEqual(["a"]);
  });

  it("files a failure marked done, until the conversation moves on", () => {
    const done = new Set([taskDoneKey("a", 1)]);
    expect(names(splitTasks([entry("a", "failed", 1)], done).done)).toEqual(["a"]);
    expect(names(splitTasks([entry("a", "failed", 2)], done).today)).toEqual(["a"]);
  });

  it("never files a waiting approval as done", () => {
    const done = new Set([taskDoneKey("a", 1)]);
    expect(names(splitTasks([entry("a", "approval")], done).now)).toEqual(["a"]);
  });
});
