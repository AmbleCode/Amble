import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { DotsData } from "../model";
import { emptyDotsData } from "../model";
import { BotsTimelineToolRow } from "./row";

const state = vi.hoisted(() => ({
  data: null as DotsData | null,
  listeners: new Set<() => void>(),
  load: vi.fn(async () => undefined),
  push: vi.fn(),
  request: vi.fn(),
  allowed: "allowed",
}));
vi.mock("../access", () => ({ useDotsAccess: () => state.allowed }));
// COMPAT(botLiveBrowser): this host does not advertise the live view, so the static card renders.
vi.mock("../host-capabilities", () => ({
  supportsBotsRuntime: () => false,
  supportsBotsConnections: () => false,
  requestBotsLiveBrowser: vi.fn(),
  requestBotRunSchedule: vi.fn(),
  // The approval cards are imported with the row; these cases never reach it.
  requestBotsOwnerApprovals: vi.fn(),
  supportsBotsOwnerApprovals: () => false,
  requestBotsConnections: vi.fn(),
  supportsBotsHostBrowser: () => false,
  // The proposal card is imported with the row; these cases hold no proposal.
  requestBotsKnowledge: vi.fn(),
  supportsBotsKnowledge: () => false,
}));
vi.mock("../host-pages", () => ({
  requestBotsPages: (...args: unknown[]) => state.request(...args),
}));
// The saved page card is only enabled while its computer is connected. The real link rule runs.
vi.mock("../page-chat-link-hook", async () => {
  const { resolveBotsChatPageLink } = await import("../page-chat-link");
  return {
    BotsChatPageLinkNote: () => null,
    useBotsChatPageLink: (
      snapshot: { ready: boolean; data: DotsData },
      serverId: string,
      agentId: string,
      result: { pageId: string; spaceId: string; deleted: boolean } | null,
    ) =>
      result && snapshot.ready
        ? resolveBotsChatPageLink(snapshot.data, { serverId, agentId }, result, {
            hostOnline: true,
          })
        : null,
  };
});
vi.mock("expo-router", () => ({ router: { push: state.push } }));
let snapshot: { data: DotsData; status: string; ready: boolean };
vi.mock("../device-store", () => ({
  dotsRepository: {
    load: state.load,
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      state.listeners.add(listener);
      return () => state.listeners.delete(listener);
    },
    change: (update: (data: DotsData) => DotsData) => {
      state.data = update(state.data!);
      snapshot = { data: state.data, ready: true, status: "saved" };
      for (const listener of state.listeners) listener();
      return true;
    },
    flush: async () => undefined,
  },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (text: string) => text }),
  initReactI18next: { type: "3rdParty", init: () => undefined },
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (
        styles: Record<string, unknown> | ((theme: typeof lightTheme) => Record<string, unknown>),
      ) => (typeof styles === "function" ? styles(lightTheme) : styles),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: typeof lightTheme, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: typeof lightTheme, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint: "md" }),
          ...uniProps?.(lightTheme, { breakpoint: "md" }),
        });
      },
  };
});
const remote = {
  id: "page",
  spaceId: "remote",
  title: "Saved result",
  content: "Page content",
  parentId: null,
  revision: 1,
  updatedAt: 1,
  source: { kind: "agent" as const, agentId: "agent" },
};
const pageDetail = {
  type: "unknown" as const,
  input: {},
  output: { structuredContent: { type: "page", page: remote } },
};
function reset() {
  state.load.mockClear();
  state.push.mockClear();
  state.request.mockReset();
  state.allowed = "allowed";
  state.data = {
    ...emptyDotsData(),
    dots: [
      {
        id: "dot",
        name: "Researcher",
        instructions: "",
        spaceId: "space",
        computerBinding: {
          serverId: "host",
          workspaceId: "workspace",
          source: { kind: "desktop", screenId: "screen" },
        },
      },
    ],
    spaces: [
      {
        id: "space",
        name: "Space",
        description: "",
        hostBinding: { serverId: "host", spaceId: "remote" },
      },
    ],
    chats: [
      {
        draftId: "draft",
        dotId: "dot",
        pageId: null,
        title: "Chat",
        createdAt: 1,
        serverId: "host",
        workspaceId: "workspace",
        agentId: "agent",
      },
    ],
  };
  snapshot = { data: state.data, ready: true, status: "saved" };
}
test.each([1440, 390])(
  "canonical Bots timeline cards retain tool details and open exact results at %ipx",
  async (width) => {
    reset();
    await page.viewport(width, 1000);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <BotsTimelineToolRow
            serverId="host"
            agentId="agent"
            workspaceId="workspace"
            active
            readOnly={false}
            toolName="mcp__amble__computer_snapshot"
            status="running"
          >
            <p>Canonical tool details</p>
          </BotsTimelineToolRow>,
        ),
      );
      await expect.element(page.getByText("Canonical tool details", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Open computer", exact: true }).click();
      expect(state.push).toHaveBeenCalledWith({
        pathname: "/dots",
        params: { specialist: "dot", panel: "computer", conversation: "draft" },
      });
      state.request.mockResolvedValue({ type: "page", page: remote });
      await act(async () =>
        root.render(
          <BotsTimelineToolRow
            serverId="host"
            agentId="agent"
            workspaceId="workspace"
            active
            readOnly={false}
            toolName="create_space_page"
            status="completed"
            detail={pageDetail}
          >
            <p>Canonical tool details</p>
          </BotsTimelineToolRow>,
        ),
      );
      await page.getByRole("button", { name: "Open saved page", exact: true }).click();
      await vi.waitFor(() =>
        expect(state.push).toHaveBeenCalledWith({
          pathname: "/dots",
          params: { space: "space", page: "page" },
        }),
      );
      expect(state.request).toHaveBeenCalledWith("host", {
        action: "read_page",
        spaceId: "remote",
        pageId: "page",
      });
      await expect.element(page.getByText("Canonical tool details", { exact: true })).toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
test("unrelated, inactive and read-only canonical rows never load local Bots data", async () => {
  reset();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    for (const [toolName, active, readOnly] of [
      ["read_file", true, false],
      ["bot_browser_snapshot", false, false],
      ["bot_browser_snapshot", true, true],
    ] as const)
      await act(async () =>
        root.render(
          <BotsTimelineToolRow
            serverId="host"
            agentId="agent"
            workspaceId="workspace"
            active={active}
            readOnly={readOnly}
            toolName={toolName}
            status="completed"
          >
            <p>Original details</p>
          </BotsTimelineToolRow>,
        ),
      );
    expect(state.load).not.toHaveBeenCalled();
    expect(container.textContent).toBe("Original details");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
