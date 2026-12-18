import { describe, expect, it, vi } from "vitest";
import { buildWorkspaceTabMenuEntries } from "@/screens/workspace/workspace-tab-menu";
import type { WorkspaceTabDescriptor } from "@/screens/workspace/workspace-tabs-types";

const exportChat = vi.hoisted(() => vi.fn());
vi.mock("./export-chat", () => ({ exportChat }));

function entries(surface: "desktop" | "mobile", target: WorkspaceTabDescriptor["target"]) {
  return buildWorkspaceTabMenuEntries({
    surface,
    tab: { key: "t", tabId: "t", kind: target.kind, target } as WorkspaceTabDescriptor,
    index: 0,
    tabCount: 1,
    menuTestIDBase: "menu",
    onCopyResumeCommand: vi.fn(),
    onCopyAgentId: vi.fn(),
    onCopyTerminalId: vi.fn(),
    onReloadAgent: vi.fn(),
    onRenameTab: vi.fn(),
    onCloseTab: vi.fn(),
    onCloseTabsBefore: vi.fn(),
    onCloseTabsAfter: vi.fn(),
    onCloseOtherTabs: vi.fn(),
  });
}

describe("Export chat menu entry", () => {
  it.each(["desktop", "mobile"] as const)(
    "is in a chat's %s tab menu and exports that chat",
    async (surface) => {
      exportChat.mockClear();
      const entry = entries(surface, { kind: "agent", agentId: "agent-123" }).find(
        (row) => row.kind === "item" && row.key === "export-chat",
      );
      expect(entry).toMatchObject({ label: "Export Chat…", testID: "menu-export-chat" });
      if (entry?.kind !== "item") throw new Error("Missing Export chat");
      entry.onSelect();
      await vi.waitFor(() => expect(exportChat).toHaveBeenCalledExactlyOnceWith("agent-123"));
    },
  );

  it("is not in a terminal's menu", () => {
    expect(
      entries("desktop", { kind: "terminal", terminalId: "t1" }).some(
        (row) => row.kind === "item" && row.key === "export-chat",
      ),
    ).toBe(false);
  });
});
