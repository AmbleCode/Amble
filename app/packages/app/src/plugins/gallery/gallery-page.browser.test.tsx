import React, { act, type ElementType } from "react";
import { Button } from "@/components/ui/button";
import { ActionRegistryProvider, createActionRegistry, createActionScopeStore } from "@/actions";
import { ExplorePage } from "@/screens/settings/explore";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { openExternalUrl } from "@/utils/open-external-url";
import { PluginGalleryPage, type PluginGalleryView } from "./gallery-page";

vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: (factory: unknown) => (typeof factory === "function" ? factory(darkTheme) : factory),
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
    },
    withUnistyles:
      (Component: ElementType, mapping?: (theme: unknown) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: unknown) => object }) => (
        <Component {...mapping?.(darkTheme)} {...uniProps?.(darkTheme)} {...props} />
      ),
    useUnistyles: () => ({
      theme: darkTheme,
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "dark", getTheme: () => darkTheme },
  };
});
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn(async () => undefined) }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeClient: () => ({}),
  useHosts: () => [],
}));
vi.mock("@/plugins/registry", () => ({ useInstalledPlugins: () => [] }));
vi.mock("@/features/navigation/settings-timing", () => ({
  useSectionContentReport: () => undefined,
}));
vi.mock("@/components/markdown/parser-ready", () => ({ preloadMarkdownParser: () => undefined }));
const fixture = vi.hoisted(() => {
  const plugins = [
    ["worktree-include", "Worktree Include", "Carry selected files into new worktrees."],
    ["side-chat", "Side Chat", "Open a separate conversation alongside a workspace."],
    ["theme-tools", "Theme Tools", "Preview and manage workspace themes."],
    ["project-notes", "Project Notes", "Keep workspace reference notes close at hand."],
  ].map(([id, name, description]) => ({
    id: `amble/${id}`,
    name,
    description,
    author: { github: "AmbleCode", name: "Amble" },
    categories: ["workspace"],
    artifact: {},
    repository: { url: `https://github.com/AmbleCode/amble-${id}` },
    media: [],
    updatedAt: "2026-12-28",
    scorecardSummary: id === "worktree-include" ? { review: { status: "passed" } } : undefined,
  }));
  const skills = [
    ["weekly-review-planning", "Plan your week", "built-in"],
    ["llm-wiki", "Organize project notes", "optional"],
    ["excalidraw", "Sketch a diagram", "optional"],
  ].map(([name, description, group]) => ({
    id: name,
    name,
    description,
    library: { category: "Productivity", group },
  }));
  const updates: { id: string }[] = [];
  const repository = (name: string, official: boolean, description: string) => ({
    repository: name,
    url: `https://github.com/${name}`,
    name: name.split("/")[1]!,
    description,
    license: "MIT",
    commit: "0123456789abcdef0123456789abcdef01234567",
    official,
  });
  const community = [
    repository("AmbleCode/amble-side-chat", true, "The same plugin as the Side Chat listing."),
    repository("example-dev/branch-cleaner", false, "Tidy merged branches."),
  ];
  const thirdParty = {
    ...plugins[0]!,
    id: "sam/standup-notes",
    name: "Standup Notes",
    description: "Draft a standup from recent sessions.",
    author: { github: "sam", name: "Sam" },
    repository: { url: "https://github.com/sam/standup-notes" },
  };
  const source = {
    thirdParty,
    community,
    directoryFails: false,
    communityFails: false,
    listThirdParty: false,
  };
  return { plugins, skills, updates, source, confirm: vi.fn(async () => false) };
});
vi.mock("./queries", () => ({
  useLivePluginList: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  usePluginDirectory: () => {
    const { source, plugins } = fixture;
    if (source.directoryFails)
      return {
        supported: true,
        query: { isError: true, error: new Error("Registry is unreachable"), refetch: vi.fn() },
      };
    return {
      supported: true,
      query: {
        data: {
          plugins: source.listThirdParty ? [...plugins, source.thirdParty] : plugins,
          featured: plugins.map((plugin) => plugin.id),
          categories: [{ slug: "workspace", label: "Workspace" }],
        },
      },
    };
  },
  usePrefetchPluginListing: () => vi.fn(),
  usePluginUpdates: () => ({ data: fixture.updates }),
}));
vi.mock("./actions", () => ({ usePluginActions: () => ({}) }));
vi.mock("./operations", () => ({ usePluginOperation: () => undefined }));
vi.mock("@/agent-skills", async () => ({
  ...(await import("@/agent-skills/library")),
  AgentSkillsSection: () => null,
  SkillCatalogSection: ({ search }: { search: string }) => (
    <div data-testid="fixture-skill-catalog">{search}</div>
  ),
}));
vi.mock("@/features/agent-learning/skill-proposals", () => ({ SkillProposalsSection: () => null }));
vi.mock("@/features/connections/service-connections", () => ({
  ServiceConnectionsPage: ({ discovery }: { discovery: { query: string; installed: boolean } }) => (
    <div data-testid="fixture-connections">{discovery.query}</div>
  ),
}));
vi.mock("@/features/knowledge-and-memory/setup-import", () => ({
  SetupImportHostSection: () => null,
  useSetupImportHost: () => ({ available: true }),
}));
vi.mock("@/contexts/toast-context", () => ({ useToast: () => ({}) }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (data: unknown) => unknown) =>
    select({ sessions: { host: { serverInfo: { permissions: ["daemon.manage"] } } } }),
}));
vi.mock("@/data/query", () => ({
  useFetchQuery: ({ queryKey }: { queryKey: readonly string[] }) => {
    if (queryKey[0] !== "community-plugins") return { data: fixture.skills, refetch: vi.fn() };
    const { communityFails, community } = fixture.source;
    return communityFails
      ? { isError: true, error: new Error("offline"), refetch: vi.fn() }
      : { data: community, isError: false, refetch: vi.fn() };
  },
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("@/plugins/gallery", async () => ({
  ...(await import("./gallery-page")),
  usePluginUpdates: (await import("./queries")).usePluginUpdates,
  PluginGalleryMenu: ({ addLabel }: { addLabel: string }) => (
    <Button variant="outline">{addLabel}</Button>
  ),
}));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("./installed-tab", () => ({ InstalledTab: () => null }));
vi.mock("./install-sheet", () => ({ InstallPluginSheet: () => null }));
vi.mock("./plugins-off-alert", () => ({ PluginsOffAlert: () => null }));

let container: HTMLDivElement;
let root: Root;
let actions: ReturnType<typeof createActionRegistry>;
let scopes: ReturnType<typeof createActionScopeStore>;

function renderInSettings(children: React.ReactNode) {
  root.render(
    <ActionRegistryProvider actions={actions} scopes={scopes}>
      {children}
    </ActionRegistryProvider>,
  );
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  fixture.confirm.mockClear();
  fixture.updates.length = 0;
  Object.assign(fixture.source, {
    directoryFails: false,
    communityFails: false,
    listThirdParty: false,
  });
  container = document.createElement("div");
  container.style.padding = "16px";
  container.style.fontFamily = "system-ui, sans-serif";
  container.dataset.testid = "explore-fixture";
  container.style.background = "#181b1a";
  document.body.appendChild(container);
  root = createRoot(container);
  scopes = createActionScopeStore();
  actions = createActionRegistry({ scopes });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

test.each([
  ["desktop", 1280],
  ["phone", 390],
])("shows a submit link on every plugin tab at %s width", async (name, width) => {
  await page.viewport(width, 844);
  const tabs: PluginGalleryView[] = ["browse", "installed"];
  for (const tab of tabs) {
    await act(async () => {
      renderInSettings(
        <PluginGalleryPage
          serverId="host"
          view={tab}
          query=""
          compactBrowse={false}
          onBrowse={() => {}}
        />,
      );
    });
    const link = page.getByTestId("plugin-submit-link");
    await expect.element(link).toHaveTextContent("Submit a plugin");
    const box = link.element().getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(width);
  }
  await page.screenshot({ path: `../../../.vitest-screenshots/submit-plugin-${name}.png` });

  await act(async () => {
    await page.getByTestId("plugin-submit-link").click();
  });
  expect(openExternalUrl).toHaveBeenLastCalledWith(
    "https://github.com/AmbleCode/amble-plugins/issues/new?template=submit-plugin.yml",
  );
});

test.each([
  ["desktop", 1280, 900],
  ["phone", 390, 844],
])(
  "shows Explore and shares search with the selected source at %s width",
  async (name, width, height) => {
    await page.viewport(width, height);
    await act(async () =>
      renderInSettings(
        <>
          <h1 style={{ marginTop: 0, color: "#f5f5f5" }}>Explore</h1>
          <ExplorePage serverId="host" />
        </>,
      ),
    );
    await expect.element(page.getByTestId("explore-page")).toBeVisible();
    const first = page.getByTestId("plugin-listing-amble/worktree-include");
    const second = page.getByTestId("plugin-listing-amble/side-chat");
    await expect.element(first).toBeVisible();
    await expect
      .poll(() => {
        const left = first.element().getBoundingClientRect();
        const right = second.element().getBoundingClientRect();
        return name === "desktop" ? left.top === right.top : left.top < right.top;
      })
      .toBe(true);
    expect(container.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      element: page.getByTestId("explore-fixture"),
      path: `../../../.vitest-screenshots/explore-${name}.png`,
    });

    await page.getByTestId("skill-library-add-weekly-review-planning").click();
    expect(fixture.confirm).toHaveBeenCalled();

    await page.getByTestId("explore-search").fill("Worktree");
    await expect.element(first).toBeVisible();
    await expect.element(second).not.toBeInTheDocument();
    await page.getByTestId("explore-filter-connectors").click();
    await expect.element(page.getByTestId("fixture-connections")).toHaveTextContent("Worktree");
    await page.getByTestId("explore-filter-skills").click();
    await page.getByTestId("explore-installed").click();
    await expect.element(page.getByTestId("fixture-skill-catalog")).toHaveTextContent("Worktree");
  },
);

test("names the number of plugin updates on the Installed tab", async () => {
  await act(async () => renderInSettings(<ExplorePage serverId="host" />));
  await expect.element(page.getByTestId("explore-installed")).toHaveTextContent(/^Installed$/);

  fixture.updates.push({ id: "worktree-include" }, { id: "side-chat" });
  await act(async () => renderInSettings(<ExplorePage serverId="host" />));
  await expect
    .element(page.getByTestId("explore-installed"))
    .toHaveTextContent("Installed · Updates: 2");
});

const ROWS =
  '[data-testid^="plugin-listing-"], [data-testid^="plugin-community-"]:not([data-testid^="plugin-community-install-"])';
const rowIds = () =>
  Array.from(container.querySelectorAll('[data-testid="plugin-directory-list"]'), (list) =>
    Array.from(list.querySelectorAll(ROWS), (row) => row.getAttribute("data-testid")),
  ).flat();

async function openPlugins() {
  await act(async () => renderInSettings(<ExplorePage serverId="host" initialFilter="plugins" />));
}

test.each([
  ["desktop", 1280, 900],
  ["phone", 390, 1000],
])("lists Amble and community plugins together at %s width", async (name, width, height) => {
  fixture.source.listThirdParty = true;
  await page.viewport(width, height);
  await openPlugins();
  await expect
    .element(page.getByTestId("plugin-community-example-dev/branch-cleaner"))
    .toBeVisible();

  // Amble's first; the repository the directory already lists is not repeated.
  expect(rowIds()).toEqual([
    "plugin-listing-amble/project-notes",
    "plugin-listing-amble/side-chat",
    "plugin-listing-amble/theme-tools",
    "plugin-listing-amble/worktree-include",
    "plugin-listing-sam/standup-notes",
    "plugin-community-example-dev/branch-cleaner",
  ]);
  const row = (id: string) => page.getByTestId(id);
  await expect.element(row("plugin-listing-amble/side-chat")).toHaveTextContent("Amble");
  await expect.element(row("plugin-listing-sam/standup-notes")).toHaveTextContent("Community");
  await expect
    .element(row("plugin-community-example-dev/branch-cleaner"))
    .toHaveTextContent(/Community.*Not reviewed · MIT/);
  await expect.element(page.getByTestId("explore-source-community")).not.toBeInTheDocument();
  expect(container.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({
    element: page.getByTestId("explore-fixture"),
    path: `../../../.vitest-screenshots/plugins-one-list-${name}.png`,
  });

  await page.getByTestId("explore-search").fill("branch");
  await expect.poll(rowIds).toEqual(["plugin-community-example-dev/branch-cleaner"]);
});

test.each([
  ["directory", "plugin-community-example-dev/branch-cleaner", "plugin-directory-retry"],
  ["community", "plugin-listing-amble/side-chat", "plugin-community-retry"],
])("keeps the other plugins listed when the %s fails", async (failing, shown, retry) => {
  fixture.source.directoryFails = failing === "directory";
  fixture.source.communityFails = failing === "community";
  await page.viewport(390, 844);
  await openPlugins();
  await expect.element(page.getByTestId(retry)).toBeVisible();
  await expect.element(page.getByTestId(shown)).toBeVisible();
  await page.screenshot({
    element: page.getByTestId("explore-fixture"),
    path: `../../../.vitest-screenshots/plugins-one-list-${failing}-down.png`,
  });
});
