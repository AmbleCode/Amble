import { beforeEach, describe, expect, it, vi } from "vitest";
import { useBrowserStore } from "@/desktop/browser/store";
import {
  collectAllPanes,
  collectAllTabs,
  findPaneContainingTab,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { openBrowserLinkRequest } from "./open";
import { resolveBrowserNewTabRequest } from ".";

const { settings, routing, openExternalUrl, askWithCheckbox } = vi.hoisted(() => ({
  settings: { serviceUrlBehavior: "ask" as "ask" | "in-app" | "external" },
  routing: { current: { kind: "local" } as { kind: "local" | "remote"; support?: string } },
  openExternalUrl: vi.fn(async () => {}),
  askWithCheckbox: vi.fn(),
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => {}),
    removeItem: vi.fn(async () => {}),
  },
}));
vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-settings")>()),
  loadAppSettingsFromStorage: async () => settings,
  persistAppSettings: vi.fn(async () => {}),
}));
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  isElectronRuntime: () => true,
  getDesktopHost: () => ({ dialog: { askWithCheckbox } }),
}));
vi.mock("@/desktop/browser/proxy", () => ({
  readHostBrowserRouting: () => routing.current,
  shouldRouteWorkspaceUrlToProxiedBrowser: () => false,
}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl }));
vi.mock("@/i18n/i18next", () => ({ i18n: { t: (key: string) => key } }));

const WORKSPACE = "server:workspace";
const PLAY_URL = "https://play.google.com/store/apps/details?id=com.example.app";

function panes() {
  return collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[WORKSPACE]!.root);
}

function openSource(
  input: Parameters<ReturnType<typeof useBrowserStore.getState>["createBrowser"]>[0],
) {
  const browserId = useBrowserStore.getState().createBrowser(input);
  useWorkspaceLayoutStore.getState().openTab({
    workspaceKey: WORKSPACE,
    target: { kind: "browser", browserId },
    intent: "reveal",
  });
  return browserId;
}

function newBrowsers(sourceBrowserId: string) {
  return Object.values(useBrowserStore.getState().browsersById).filter(
    (browser) => browser.browserId !== sourceBrowserId,
  );
}

async function click(
  sourceBrowserId: string,
  flags: { userInitiated?: boolean; background?: boolean; inApp?: boolean; url?: string } = {
    userInitiated: true,
  },
) {
  const { url = PLAY_URL, ...rest } = flags;
  const request = resolveBrowserNewTabRequest({
    payload: { sourceBrowserId, url, profileId: "default", ...rest },
    workspaceLayout: useWorkspaceLayoutStore.getState().layoutByWorkspace[WORKSPACE],
  });
  await openBrowserLinkRequest({ serverId: "server", workspaceKey: WORKSPACE, request: request! });
}

beforeEach(() => {
  useBrowserStore.setState({ browsersById: {} });
  useWorkspaceLayoutStore.setState({ layoutByWorkspace: {} });
  settings.serviceUrlBehavior = "ask";
  routing.current = { kind: "local" };
  openExternalUrl.mockClear();
  askWithCheckbox.mockReset();
});

describe("a link clicked in an Amble browser tab follows the link setting", () => {
  it("opens an Amble tab for In Amble", async () => {
    settings.serviceUrlBehavior = "in-app";
    const source = openSource({ initialUrl: "http://127.0.0.1/console" });
    await click(source);
    expect(newBrowsers(source).map((browser) => browser.url)).toEqual([PLAY_URL]);
    expect(openExternalUrl).not.toHaveBeenCalled();
    expect(askWithCheckbox).not.toHaveBeenCalled();
  });

  it("opens the default browser for External browser", async () => {
    settings.serviceUrlBehavior = "external";
    const source = openSource({ initialUrl: "http://127.0.0.1/console" });
    await click(source);
    expect(openExternalUrl).toHaveBeenCalledExactlyOnceWith(PLAY_URL);
    expect(newBrowsers(source)).toEqual([]);
  });

  it.each([
    [true, 1, 0],
    [false, 0, 1],
  ])("asks for Ask and honours the answer (%s)", async (confirmed, tabs, external) => {
    askWithCheckbox.mockResolvedValue({ confirmed, dontAskAgain: false });
    const source = openSource({ initialUrl: "http://127.0.0.1/console" });
    await click(source);
    expect(askWithCheckbox).toHaveBeenCalledTimes(1);
    expect(newBrowsers(source)).toHaveLength(tabs);
    expect(openExternalUrl).toHaveBeenCalledTimes(external);
  });

  it.each(["ask", "external"] as const)(
    "keeps a window opened by a page script in Amble (%s)",
    async (behavior) => {
      settings.serviceUrlBehavior = behavior;
      const source = openSource({ initialUrl: "http://127.0.0.1/console" });
      await click(source, {});
      expect(newBrowsers(source)).toHaveLength(1);
      expect(openExternalUrl).not.toHaveBeenCalled();
      expect(askWithCheckbox).not.toHaveBeenCalled();
    },
  );

  it.each(["ask", "external"] as const)(
    "obeys Open Link in New Tab whatever the setting (%s)",
    async (behavior) => {
      settings.serviceUrlBehavior = behavior;
      const source = openSource({ initialUrl: "http://127.0.0.1/console" });
      await click(source, { inApp: true });
      expect(newBrowsers(source)).toHaveLength(1);
      expect(openExternalUrl).not.toHaveBeenCalled();
      expect(askWithCheckbox).not.toHaveBeenCalled();
    },
  );

  it("never sends an agent's tab to the default browser", async () => {
    settings.serviceUrlBehavior = "external";
    const source = openSource({ initialUrl: "http://127.0.0.1/", createdByAgentId: "agent-1" });
    await click(source);
    expect(newBrowsers(source).map((browser) => browser.createdByAgentId)).toEqual(["agent-1"]);
    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it.each(["ask", "external"] as const)(
    "never takes a tab routed through another computer off that route (%s)",
    async (behavior) => {
      settings.serviceUrlBehavior = behavior;
      routing.current = { kind: "remote", support: "supported" };
      const source = openSource({ initialUrl: "http://127.0.0.1/", profileSlug: "work" });
      await click(source);
      expect(newBrowsers(source)).toHaveLength(1);
      expect(newBrowsers(source)[0]).toMatchObject({ routingMode: "host", profileSlug: "work" });
      expect(openExternalUrl).not.toHaveBeenCalled();
      expect(askWithCheckbox).not.toHaveBeenCalled();
    },
  );

  it("follows the setting for a tab the person set to browse from this computer", async () => {
    settings.serviceUrlBehavior = "external";
    routing.current = { kind: "remote", support: "supported" };
    const source = openSource({ initialUrl: "http://127.0.0.1/", routingMode: "local" });
    await click(source);
    expect(openExternalUrl).toHaveBeenCalledExactlyOnceWith(PLAY_URL);
  });
});

describe("the new Amble tab", () => {
  beforeEach(() => {
    settings.serviceUrlBehavior = "in-app";
  });

  it("keeps the source tab's profile and local routing", async () => {
    const source = openSource({
      initialUrl: "http://127.0.0.1/",
      profileId: "customer",
      routingMode: "local",
    });
    await click(source);
    expect(newBrowsers(source)[0]).toMatchObject({ profileId: "customer", routingMode: "local" });
  });

  it("opens next to its source even when another pane has focus", async () => {
    const source = openSource({ initialUrl: "http://127.0.0.1/" });
    const sourcePane = panes()[0]!.id;
    useWorkspaceLayoutStore.getState().splitPaneEmpty(WORKSPACE, {
      targetPaneId: sourcePane,
      position: "right",
    });
    expect(useWorkspaceLayoutStore.getState().layoutByWorkspace[WORKSPACE]!.focusedPaneId).not.toBe(
      sourcePane,
    );
    await click(source);
    const [created] = newBrowsers(source);
    const root = useWorkspaceLayoutStore.getState().layoutByWorkspace[WORKSPACE]!.root;
    const tab = collectAllTabs(root).find(
      (entry) => entry.target.kind === "browser" && entry.target.browserId === created!.browserId,
    );
    expect(findPaneContainingTab(root, tab!.tabId)?.id).toBe(sourcePane);
  });

  it("stays behind the current tab for a middle or Ctrl click", async () => {
    const source = openSource({ initialUrl: "http://127.0.0.1/" });
    const before = panes()[0]!.focusedTabId;
    await click(source, { userInitiated: true, background: true });
    expect(newBrowsers(source)).toHaveLength(1);
    expect(panes()[0]!.focusedTabId).toBe(before);
  });
});
