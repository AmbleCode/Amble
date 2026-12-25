import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TeamsScreen } from "../../../../extensions/amble-teams/client/screen";
import { useWorkspaceAgents } from "../../../../extensions/amble-teams/client/data";
import { clearAllDrafts } from "../../../../extensions/amble-teams/client/drafts";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const fixture = vi.hoisted(() => ({ workspaces: vi.fn(), agents: vi.fn() }));
vi.mock("@amble/plugin/client", () => ({
  useAmble: () => ({ workspaces: { list: fixture.workspaces }, agents: { list: fixture.agents } }),
  useRpc: () => vi.fn(),
  usePeopleAccount: () => ({
    active: false,
    phase: "unavailable",
    userId: null,
    scope: null,
    exchange: async () => {
      throw new Error("This pagination fixture has no account exchange owner.");
    },
    createId: () => "pagination-fixture",
  }),
}));
vi.mock("@amble/plugin/client/react-native", async () => {
  const { ScrollView } = await import("@/components/ui/scroll-view");
  const { ChevronRight } = await import("lucide-react");
  return { ScrollView, Icon: ChevronRight, Modal: () => null, TextInput: () => null };
});
vi.mock("../../../../extensions/amble-teams/client/view", () => ({
  TeamsView: ({ workspaceId }: { workspaceId: string }) => <div>Opened {workspaceId}</div>,
}));

afterEach(() => {
  cleanup();
  clearAllDrafts();
  document.body.style.backgroundColor = "";
  fixture.workspaces.mockReset();
  fixture.agents.mockReset();
});

function wrap(children: React.ReactNode) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={cache}>{children}</QueryClientProvider>);
}

test.each([390, 1280])(
  "Teams picker shows and opens a later workspace at width %s",
  async (width) => {
    await page.viewport(width, 900);
    const theme = width < 720 ? lightTheme : darkTheme;
    document.body.style.backgroundColor = theme.colors.surface0;
    fixture.workspaces
      .mockResolvedValueOnce({ entries: [], pageInfo: { hasMore: true, nextCursor: "later" } })
      .mockResolvedValueOnce({
        entries: [
          {
            id: "ws-later",
            name: "Later workspace with a long name",
            projectDisplayName: "Project",
          },
        ],
        pageInfo: { hasMore: false, nextCursor: null },
      });
    wrap(
      <TeamsScreen
        {...({
          theme: toPluginTheme(theme),
          layout: { compact: width < 720 },
          host: { id: "host", label: "My computer" },
          navigation: {},
          params: {},
        } as unknown as React.ComponentProps<typeof TeamsScreen>)}
      />,
    );
    await page.getByRole("button", { name: "Later workspace with a long name, Project" }).click();
    await expect.element(page.getByText("Opened ws-later")).toBeVisible();
    expect(fixture.workspaces.mock.calls[1][0].page.cursor).toBe("later");
  },
);

function AgentInventory() {
  const query = useWorkspaceAgents("host", "workspace");
  return (
    <div>
      {query.error ? "Inventory denied" : (query.data ?? []).map((agent) => agent.title).join(",")}
    </div>
  );
}

test("workspace agent hook displays later-page conversations and a denied inventory", async () => {
  fixture.agents
    .mockResolvedValueOnce({ entries: [], pageInfo: { hasMore: true, nextCursor: "later" } })
    .mockResolvedValueOnce({
      entries: [
        {
          agent: {
            id: "agent",
            workspaceId: "workspace",
            title: "Later conversation",
            provider: "codex",
            status: "idle",
          },
        },
      ],
      pageInfo: { hasMore: false, nextCursor: null },
    });
  const view = wrap(<AgentInventory />);
  await expect.element(page.getByText("Later conversation")).toBeVisible();
  view.unmount();
  fixture.agents
    .mockResolvedValueOnce({ entries: [], pageInfo: { hasMore: true, nextCursor: "later" } })
    .mockRejectedValueOnce(new Error("denied"));
  wrap(<AgentInventory />);
  await expect.element(page.getByText("Inventory denied")).toBeVisible();
});
