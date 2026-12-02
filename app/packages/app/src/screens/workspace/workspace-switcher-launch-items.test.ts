import { describe, expect, test } from "vitest";
import type { WorkspaceTabLaunchItem } from "@/workspace-tabs/launcher";
import { selectMobileSwitcherLaunchItems } from "./workspace-switcher-launch-items";

function item(id: string): WorkspaceTabLaunchItem {
  return { id } as WorkspaceTabLaunchItem;
}

describe("selectMobileSwitcherLaunchItems", () => {
  test("keeps Agent, Terminal, and every terminal profile in catalog order", () => {
    const items = [
      item("agent"),
      item("terminal"),
      item("files"),
      item("preview"),
      item("terminal-profile:claude"),
      item("terminal-profile:codex"),
      item("terminal-profile:opencode"),
      item("terminal-profile:pi"),
      item("terminal-profile:custom"),
      item("diff"),
    ];

    expect(selectMobileSwitcherLaunchItems(items).map(({ id }) => id)).toEqual([
      "agent",
      "terminal",
      "terminal-profile:claude",
      "terminal-profile:codex",
      "terminal-profile:opencode",
      "terminal-profile:pi",
      "terminal-profile:custom",
    ]);
  });
});
