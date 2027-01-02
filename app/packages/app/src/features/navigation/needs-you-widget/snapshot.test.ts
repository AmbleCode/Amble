import { describe, expect, it } from "vitest";
import type { ActivityItem } from "@/features/navigation/activity/badge-source/index";
import {
  buildNeedsYouWidgetSnapshot,
  NEEDS_YOU_WIDGET_REFRESH_MS,
  shouldReplaceNeedsYouSnapshot,
} from "./snapshot";

function item(serverId: string, agentId: string, state: ActivityItem["state"]): ActivityItem {
  return { serverId, agentId, state } as ActivityItem;
}

const build = (items: ActivityItem[], now = 1000) =>
  buildNeedsYouWidgetSnapshot({
    items,
    liveServerIds: new Set(["mac"]),
    asksQuestion: ({ agentId }) => agentId.startsWith("q"),
    now,
  });

describe("needs you widget snapshot", () => {
  it("counts approvals, questions and failures on connected computers only", () => {
    expect(
      build([
        item("mac", "a", "needs_input"),
        item("mac", "q1", "needs_input"),
        item("mac", "f", "failed"),
        item("mac", "r", "running"),
        item("mac", "done", "ready"),
        item("offline", "b", "needs_input"),
      ]),
    ).toEqual({ schemaVersion: 1, approvals: 1, questions: 1, failed: 1, updatedAtMs: 1000 });
  });

  it("caps each count", () => {
    const many = Array.from({ length: 120 }, (_, index) => item("mac", `a${index}`, "failed"));
    expect(build(many).failed).toBe(99);
  });

  it("writes again only for a changed count or an old one", () => {
    const first = build([]);
    expect(shouldReplaceNeedsYouSnapshot(null, first)).toBe(true);
    expect(shouldReplaceNeedsYouSnapshot(first, build([], 2000))).toBe(false);
    expect(
      shouldReplaceNeedsYouSnapshot(first, build([item("mac", "a", "needs_input")], 2000)),
    ).toBe(true);
    expect(
      shouldReplaceNeedsYouSnapshot(first, build([], 1000 + NEEDS_YOU_WIDGET_REFRESH_MS)),
    ).toBe(true);
  });
});
