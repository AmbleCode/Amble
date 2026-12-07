import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { FetchAgentsEntry } from "@getpaseo/client/internal/daemon-client";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { ImportSessionSources } from "@/components/import-session-sources";
import { useSessionStore, type WorkspaceDescriptor } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import { ArchivedChats, type ArchivedChatsProps } from "./archived-chats";
import { openArchivedChat } from "./navigation";

const fixture = vi.hoisted(() => ({ theme: "light", textScale: 1, width: 1280 }));
const routes = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("expo-router", () => ({
  router: { navigate: vi.fn(), dismissTo: vi.fn(), push: vi.fn(), replace: vi.fn() },
  useLocalSearchParams: vi.fn(),
  usePathname: vi.fn(),
}));
vi.mock("@/navigation/workspace-route-navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/navigation/workspace-route-navigation")>()),
  navigateToHostWorkspaceRoute: routes.navigate,
}));
vi.mock("@/utils/host-route-browser", () => ({
  stripHostWorkspaceRouteEchoSearchFromBrowserUrlAfterCommit: vi.fn(),
}));
// Only native theme registration is replaced. Controls and tokens are the shipped UI.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.theme === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, size]) => [key, size * fixture.textScale]),
      ) as Theme["fontSize"],
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: fixture.width < 500 ? "xs" : "lg" },
    }),
    StyleSheet: {
      create: (styles: Styles | ((theme: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

function entry(id: string, workspaceId = "workspace", archived = false): FetchAgentsEntry {
  return {
    agent: {
      id,
      workspaceId,
      title: id,
      provider: "codex",
      cwd: "/sample/project",
      archivedAt: archived ? "2026-10-21T12:00:00Z" : null,
      status: "closed",
      createdAt: "2026-10-20T12:00:00Z",
      updatedAt: "2026-10-21T12:00:00Z",
      lastUserMessageAt: null,
      model: null,
      thinkingOptionId: null,
      currentModeId: null,
      availableModes: [],
      pendingPermissions: [],
      persistence: null,
      labels: {},
      capabilities: {
        supportsStreaming: false,
        supportsSessionPersistence: false,
        supportsDynamicModes: false,
        supportsMcpServers: false,
        supportsReasoningStream: false,
        supportsToolInvocations: false,
      },
    },
    project: {
      projectKey: "sample",
      projectName: "Sample project",
      workspaceName: workspaceId,
      checkout: {
        cwd: "/sample/project",
        isGit: false,
        currentBranch: null,
        remoteUrl: null,
        worktreeRoot: null,
        isPaseoOwnedWorktree: false,
        mainRepoRoot: null,
      },
    },
  };
}
function payload(entries: FetchAgentsEntry[], cursor: string | null = null) {
  return {
    requestId: "fixture",
    entries,
    pageInfo: { hasMore: Boolean(cursor), nextCursor: cursor, prevCursor: null },
  };
}

let root: Root;
let container: HTMLDivElement;
let cache: QueryClient;
let props: ArchivedChatsProps;
const host = "hidden-chat-fixture";
const workspaceKey = `${host}:workspace`;
const leaveSourceSelected = () => undefined;

beforeAll(async () => {
  await i18n.changeLanguage("en");
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  cache?.clear();
  useWorkspaceLayoutStore.getState().purgeWorkspace(workspaceKey);
  useSessionStore.getState().clearSession(host);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(overrides: Partial<ArchivedChatsProps> = {}) {
  props = { ...props, ...overrides };
  await act(async () =>
    root.render(
      <QueryClientProvider client={cache}>
        <ImportSessionSources
          enabled
          showArchived
          showConversation
          source="archived"
          pending={false}
          onChange={leaveSourceSelected}
        />
        <ArchivedChats {...props} />
      </QueryClientProvider>,
    ),
  );
}
async function mount(entries: FetchAgentsEntry[] = []) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await useWorkspaceLayoutStore.persist.rehydrate();
  useWorkspaceLayoutStore.getState().purgeWorkspace(workspaceKey);
  container = document.createElement("div");
  container.dataset.testid = "history-surface";
  container.style.cssText = `width:100%;max-width:528px;padding:16px;box-sizing:border-box;background:${fixture.theme === "dark" ? "#18181b" : "#fff"}`;
  document.body.append(container);
  root = createRoot(container);
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  props = {
    serverId: host,
    search: "",
    supportsSearch: true,
    client: { fetchAgentHistory: vi.fn(async () => payload(entries)) },
    hiddenAgentIdsByWorkspace: {
      [workspaceKey]: new Set(["Hidden discussion", "Moved discussion"]),
    },
    movedAgentIdsByWorkspace: { [workspaceKey]: new Set(["Moved discussion"]) },
    onOpen: vi.fn(),
  };
  await render();
}

test("recovers a hidden chat through the existing navigation and layout owners", async () => {
  fixture.theme = "light";
  fixture.textScale = 1;
  const hidden = entry("Hidden discussion");
  await mount([
    hidden,
    entry("Visible discussion"),
    entry("Archived discussion", "workspace", true),
    entry("Moved discussion"),
    entry("Hidden discussion", "sibling"),
  ]);
  await expect.element(page.getByTestId("archived-chat-Archived discussion")).toBeVisible();
  await page.getByTestId("history-filter-hidden").click();
  await expect.element(page.getByTestId("archived-chat-Hidden discussion")).toBeVisible();
  await expect
    .element(page.getByTestId("archived-chat-Visible discussion"))
    .not.toBeInTheDocument();
  await expect.element(page.getByTestId("archived-chat-Moved discussion")).not.toBeInTheDocument();
  const sessions = useSessionStore.getState();
  sessions.initializeSession(host, null);
  sessions.setWorkspaces(
    host,
    new Map([["workspace", { id: "workspace" } as WorkspaceDescriptor]]),
  );
  useWorkspaceLayoutStore.getState().hideAgent(workspaceKey, hidden.agent.id);
  vi.spyOn(useWorkspaceLayoutStore.persist, "hasHydrated").mockReturnValue(true);
  await render({
    onOpen: (selected) =>
      openArchivedChat(selected, host, {
        rememberDetail: (detail) => sessions.setAgentDetails(host, new Map([[detail.id, detail]])),
        navigate: (agentId, workspaceId) =>
          navigateToAgent({ serverId: host, agentId, workspaceId, pin: true }),
      }),
  });
  await page.getByRole("button", { name: "Open Hidden discussion", exact: true }).click();
  expect(
    useWorkspaceLayoutStore
      .getState()
      .hiddenAgentIdsByWorkspace[workspaceKey]?.has(hidden.agent.id),
  ).toBeFalsy();
  expect(
    useWorkspaceLayoutStore
      .getState()
      .getWorkspaceTabs(workspaceKey)
      .some((tab) => tab.target.kind === "agent" && tab.target.agentId === hidden.agent.id),
  ).toBe(true);
  expect(
    useSessionStore.getState().sessions[host].agentDetails.get(hidden.agent.id)?.archivedAt,
  ).toBeFalsy();
  expect(routes.navigate).toHaveBeenCalledWith(`/h/${host}/workspace/workspace`);
});

test("keeps older pages reachable, retries errors and preserves the filter when Show all widens scope", async () => {
  await mount();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(payload([entry("Visible discussion")], "older"))
    .mockRejectedValueOnce(new Error("denied"))
    .mockResolvedValueOnce(payload([entry("Hidden discussion")]))
    .mockResolvedValue(payload([entry("Hidden discussion"), entry("Other hidden", "sibling")]));
  await render({
    workspaceId: "workspace",
    client: { fetchAgentHistory: fetch },
    hiddenAgentIdsByWorkspace: {
      [workspaceKey]: new Set(["Hidden discussion"]),
      [`${host}:sibling`]: new Set(["Other hidden"]),
    },
  });
  await page.getByTestId("history-filter-hidden").click();
  await expect.element(page.getByTestId("archived-chats-load-more")).toBeVisible();
  await expect.element(page.getByTestId("archived-chats-empty")).not.toBeInTheDocument();
  await page.getByTestId("archived-chats-load-more").click();
  await expect.element(page.getByText("Could not load hidden agents.")).toBeVisible();
  await page.getByTestId("archived-chats-retry").click();
  await expect.element(page.getByTestId("archived-chat-Hidden discussion")).toBeVisible();
  await render({ workspaceId: null });
  await expect.element(page.getByTestId("archived-chat-Other hidden")).toBeVisible();
  await expect
    .element(page.getByTestId("history-filter-hidden"))
    .toHaveAttribute("aria-selected", "true");
  await render({ serverId: "another-host" });
  await expect.element(page.getByText("No hidden agents.")).toBeVisible();
  await render({ client: null });
  await expect.element(page.getByTestId("archived-chat-Hidden discussion")).not.toBeInTheDocument();
});

for (const theme of ["light", "dark"])
  for (const width of [390, 1280]) {
    test(`hidden agent recovery fits ${theme} ${width}px with enlarged text`, async () => {
      fixture.theme = theme;
      fixture.textScale = 1.3;
      fixture.width = width;
      await page.viewport(width, 900);
      const long = entry("Hidden discussion about a very long project name and unfinished work");
      await mount([long]);
      await render({ hiddenAgentIdsByWorkspace: { [workspaceKey]: new Set([long.agent.id]) } });
      await page.getByTestId("history-filter-hidden").click();
      await expect
        .element(page.getByRole("button", { name: `Open ${long.agent.title}`, exact: true }))
        .toBeVisible();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      for (const id of ["import-session-sources", "history-filters"]) {
        const group = container.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
        const bounds = group.getBoundingClientRect();
        const options = Array.from(group.querySelectorAll<HTMLElement>("button, [role=button]"));
        const boxes = options.map((option) => option.getBoundingClientRect());
        const center =
          (Math.min(...boxes.map((box) => box.left)) + Math.max(...boxes.map((box) => box.right))) /
          2;
        expect(Math.abs(center - (bounds.left + bounds.width / 2))).toBeLessThan(1);
        if (id === "history-filters")
          expect(options.map((option) => option.textContent)).toEqual([
            "Hidden agents",
            "Archived chats",
          ]);
      }
      await page.getByTestId("history-surface").screenshot({
        path: `../../../../../../../output/import-options-centered-20261022/hidden-${theme}-${width}.png`,
      });
      await render({ hiddenAgentIdsByWorkspace: {} });
      await expect.element(page.getByText("No hidden agents.")).toBeVisible();
    });
  }
