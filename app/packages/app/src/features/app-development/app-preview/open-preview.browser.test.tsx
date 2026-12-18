import { expect, test, vi } from "vitest";
import { Platform } from "react-native";
import { openRemotePreview } from "@/features/mobile-viewer/client-preview";
import {
  createFixedBrowserViewport,
  createWorkspaceBrowser,
  previewSizeKey,
  useBrowserStore,
} from "@/desktop/browser/store";
import {
  collectAllPanes,
  collectAllTabs,
  findPaneById,
  findPaneContainingTab,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { closeStudioPreviewsForHost, openDeferredPreview, openStudioPreview } from "./open-preview";
import { revealPreviewTerminal } from "./terminal-placement";
import { openStartingStudioPreview } from "./starting-preview";

vi.mock("@/features/mobile-viewer/client-preview", () => ({ openRemotePreview: vi.fn() }));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn() },
  usePathname: () => "/",
  useRouter: () => ({}),
  useNavigation: () => ({}),
  useLocalSearchParams: () => ({}),
}));
// The layout store pulls the plugin registry and the host runtime, whose module graph
// includes the image-consent feature. Mock the native crypto module so the browser suite
// loads the real runtime; no test here hashes image content.
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digest: vi.fn(async () => new Uint8Array()),
  digestStringAsync: vi.fn(async () => ""),
  randomUUID: () => crypto.randomUUID(),
}));

test("a loading preview opens in the focused pane and completes in the same tab", () => {
  const workspaceKey = `starting-preview:${crypto.randomUUID()}`;
  const store = useWorkspaceLayoutStore.getState();
  const draft = store.openTab({
    workspaceKey,
    target: { kind: "draft", draftId: "typing" },
    intent: "new",
    state: { draft: "Keep typing" },
  })!;
  const opening = openStartingStudioPreview({
    workspaceKey,
    url: "about:blank",
    serviceScriptName: "mobile",
    isCompact: false,
  })!;
  const preview = store
    .getWorkspaceTabs(workspaceKey)
    .find((tab) => tab.target.kind === "browser")!;
  const layout = () => useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
  try {
    const panes = collectAllPanes(layout().root);
    expect(panes).toHaveLength(1);
    expect(panes[0].tabIds).toContain(preview.tabId);
    expect(panes[0].tabIds).toContain(draft);
    expect(preview.state).toMatchObject({ awaitingStart: true, serviceScriptName: "mobile" });
    for (const terminalId of ["backend", "frontend", "frontend"])
      revealPreviewTerminal({ workspaceKey, terminalId, isCompact: false });
    const pane = findPaneContainingTab(layout().root, preview.tabId)!;
    expect(pane.focusedTabId).toBe(preview.tabId);
    expect(pane.tabIds).toHaveLength(4);
    opening.complete({ url: "http://localhost:5173" });
    expect(
      store.getWorkspaceTabs(workspaceKey).filter((tab) => tab.target.kind === "browser"),
    ).toHaveLength(1);
    expect(
      store.getWorkspaceTabs(workspaceKey).find((tab) => tab.tabId === preview.tabId)?.state,
    ).toMatchObject({ awaitingStart: false, serviceUrl: "http://localhost:5173" });
    expect(store.getWorkspaceTabs(workspaceKey).find((tab) => tab.tabId === draft)?.state).toEqual({
      draft: "Keep typing",
    });
    expect(findPaneContainingTab(layout().root, preview.tabId)?.focusedTabId).toBe(preview.tabId);
  } finally {
    opening.dispose();
    for (const tab of store.getWorkspaceTabs(workspaceKey)) {
      if (tab.target.kind === "browser")
        useBrowserStore.getState().removeBrowser(tab.target.browserId);
      store.closeTab(workspaceKey, tab.tabId);
    }
  }
});

test("closed loading previews stay closed and a failed launch reuses its retry tab", () => {
  const workspaceKey = `starting-preview-retry:${crypto.randomUUID()}`;
  const store = useWorkspaceLayoutStore.getState();
  const input = {
    workspaceKey,
    url: "http://localhost:5173",
    serviceScriptName: "mobile",
    isCompact: false,
  };
  const first = openStartingStudioPreview(input)!;
  first.dispose();
  const second = openStartingStudioPreview(input)!;
  const previews = store
    .getWorkspaceTabs(workspaceKey)
    .filter((tab) => tab.target.kind === "browser");
  expect(previews).toHaveLength(1);
  store.closeTab(workspaceKey, previews[0].tabId);
  second.complete({ url: "http://localhost:5173" });
  expect(
    store.getWorkspaceTabs(workspaceKey).filter((tab) => tab.target.kind === "browser"),
  ).toHaveLength(0);
  second.dispose();
  if (previews[0].target.kind === "browser")
    useBrowserStore.getState().removeBrowser(previews[0].target.browserId);
  for (const tab of store.getWorkspaceTabs(workspaceKey)) store.closeTab(workspaceKey, tab.tabId);
});

test("preview startup terminals share its tab row and keep the site selected", async () => {
  const store = useWorkspaceLayoutStore.getState();
  const workspaceKey = `preview-terminals:${crypto.randomUUID()}`;
  const draftId = store.openTab({
    workspaceKey,
    target: { kind: "draft", draftId: "retained-conversation" },
    state: { retainedDraft: "Keep this draft" },
    intent: "new",
  })!;
  const manualId = store.openTab({
    workspaceKey,
    target: { kind: "terminal", terminalId: "manual-shell" },
    intent: "background",
  })!;
  const firstPreview = {
    workspaceKey,
    url: "http://localhost:4173",
    isCompact: false,
    previewTarget: {
      id: "default:mobile",
      name: "Mobile",
      scriptName: "preview",
      viewport: { mode: "fixed" as const, width: 390, height: 844 },
    },
  };
  try {
    // A terminal previously opened in the main pane must be reused and moved.
    store.openTab({
      workspaceKey,
      target: { kind: "terminal", terminalId: "backend" },
      intent: "background",
    });
    for (const terminalId of ["backend", "frontend"])
      revealPreviewTerminal({ workspaceKey, terminalId, isCompact: false });
    // Terminals open beside the conversation; no split is forced.
    expect(
      collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey].root),
    ).toHaveLength(1);
    await openStudioPreview({
      ...firstPreview,
      focus: false,
      previewTarget: {
        ...firstPreview.previewTarget,
        id: "default:desktop",
        name: "Desktop",
        viewport: { mode: "fixed", width: 1366, height: 768 },
      },
    });
    await openStudioPreview(firstPreview);
    const current = () => useWorkspaceLayoutStore.getState();
    const layout = () => current().layoutByWorkspace[workspaceKey];
    const tabs = store.getWorkspaceTabs(workspaceKey);
    const previews = tabs.filter((tab) => tab.target.kind === "browser");
    const frontend = tabs.find(
      (tab) => tab.target.kind === "terminal" && tab.target.terminalId === "frontend",
    )!;
    expect(previews).toHaveLength(2);
    expect(tabs.find((tab) => tab.tabId === draftId)?.state).toEqual({
      retainedDraft: "Keep this draft",
    });
    const mobile = previews.find(
      (tab) => (tab.state as { previewTargetId?: string })?.previewTargetId === "default:mobile",
    )!;
    const sourcePane = findPaneContainingTab(layout().root, mobile.tabId)!;
    expect(findPaneContainingTab(layout().root, manualId)?.id).toBe(sourcePane.id);
    expect(sourcePane.focusedTabId).toBe(mobile.tabId);
    const _backend = tabs.find(
      (tab) => tab.target.kind === "terminal" && tab.target.terminalId === "backend",
    )!;
    store.focusTab(workspaceKey, mobile.tabId);
    // Late IDs and repeated starts neither cover the preview nor duplicate tabs.
    for (const terminalId of ["backend", "frontend", "frontend"])
      revealPreviewTerminal({ workspaceKey, terminalId, isCompact: false });
    expect(layout().focusedPaneId).toBe(sourcePane.id);
    expect(findPaneById(layout().root, sourcePane.id)?.focusedTabId).toBe(mobile.tabId);
    expect(
      store.getWorkspaceTabs(workspaceKey).filter((tab) => tab.target.kind === "terminal"),
    ).toHaveLength(3);
    for (const terminal of tabs.filter(
      (tab) => tab.target.kind === "terminal" && tab.target.terminalId !== "manual-shell",
    ))
      expect(findPaneContainingTab(layout().root, terminal.tabId)?.id).toBe(sourcePane.id);
    expect(findPaneContainingTab(layout().root, frontend.tabId)?.id).toBe(sourcePane.id);
    expect(findPaneContainingTab(layout().root, draftId)?.id).toBe(sourcePane.id);
    expect(current().layoutByWorkspace[`${workspaceKey}:other`]).toBeUndefined();
  } finally {
    for (const tab of store.getWorkspaceTabs(workspaceKey)) {
      if (tab.target.kind === "browser")
        useBrowserStore.getState().removeBrowser(tab.target.browserId);
      store.closeTab(workspaceKey, tab.tabId);
    }
  }
});

test("a merged start keeps the last preview target selected over a trailing terminal", async () => {
  const store = useWorkspaceLayoutStore.getState();
  const workspaceKey = `preview-merged:${crypto.randomUUID()}`;
  const draftId = store.openTab({
    workspaceKey,
    target: { kind: "draft", draftId: "merged-conversation" },
    state: { retainedDraft: "Keep this draft" },
    intent: "new",
  })!;
  const desktop = createWorkspaceBrowser({ initialUrl: "http://localhost:4173" });
  const mobile = createWorkspaceBrowser({ initialUrl: "http://localhost:3900" });
  try {
    const desktopTabId = store.openTab({
      workspaceKey,
      target: { kind: "browser", browserId: desktop.browserId },
      state: { ambleView: "studio", previewTargetId: "default:desktop" },
      intent: "new",
    })!;
    const mobileTabId = store.openTab({
      workspaceKey,
      target: { kind: "browser", browserId: mobile.browserId },
      state: { ambleView: "studio", previewTargetId: "default:mobile" },
      intent: "new",
    })!;
    // The manual terminal is last, so a start that left focus to normalize would
    // select the terminal and hide the website the person is looking at.
    const manualId = store.openTab({
      workspaceKey,
      target: { kind: "terminal", terminalId: "manual-shell" },
      intent: "background",
    })!;
    store.focusTab(workspaceKey, mobileTabId);
    revealPreviewTerminal({ workspaceKey, terminalId: "backend", isCompact: false });
    const current = () => useWorkspaceLayoutStore.getState();
    const layout = () => current().layoutByWorkspace[workspaceKey];
    const previewPaneId = findPaneContainingTab(layout().root, mobileTabId)!.id;
    expect(findPaneContainingTab(layout().root, draftId)?.id).toBe(previewPaneId);
    expect(findPaneContainingTab(layout().root, desktopTabId)?.id).toBe(previewPaneId);
    expect(findPaneContainingTab(layout().root, manualId)?.id).toBe(previewPaneId);
    const backend = store
      .getWorkspaceTabs(workspaceKey)
      .find((tab) => tab.target.kind === "terminal" && tab.target.terminalId === "backend")!;
    expect(findPaneContainingTab(layout().root, backend.tabId)?.id).toBe(previewPaneId);
    // The last preview target stays selected; neither the first preview nor the
    // trailing manual terminal may take the website's place.
    expect(findPaneById(layout().root, previewPaneId)?.focusedTabId).toBe(mobileTabId);
    expect(layout().focusedPaneId).toBe(previewPaneId);
  } finally {
    for (const tab of store.getWorkspaceTabs(workspaceKey)) {
      if (tab.target.kind === "browser")
        useBrowserStore.getState().removeBrowser(tab.target.browserId);
      store.closeTab(workspaceKey, tab.tabId);
    }
  }
});

test("compact and native starts do not create desktop terminal panes", () => {
  const original = Platform.OS;
  const workspaceKey = `compact-preview-terminals:${crypto.randomUUID()}`;
  try {
    revealPreviewTerminal({ workspaceKey, terminalId: "frontend", isCompact: true });
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    revealPreviewTerminal({ workspaceKey, terminalId: "frontend", isCompact: false });
    expect(useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey]).toBeUndefined();
  } finally {
    Object.defineProperty(Platform, "OS", { value: original, configurable: true });
  }
});

test("phone links pass their page separately from the host target and replace the prior developer view", async () => {
  const original = Platform.OS;
  try {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    const remote = { serverId: "host", workspaceId: "workspace", scriptName: "docs" };
    await openStudioPreview({
      workspaceKey: "host:workspace",
      url: "about:blank",
      isCompact: true,
      serviceScriptName: "docs",
      remoteTarget: { ...remote, initialPath: "/guide?q=1#setup" },
    });
    expect(openRemotePreview).toHaveBeenLastCalledWith(remote, {
      expanded: true,
      replaceExisting: true,
      initialPath: "/guide?q=1#setup",
    });
    await openStudioPreview({
      workspaceKey: "host:workspace",
      url: "about:blank",
      isCompact: true,
      serviceScriptName: "docs",
      remoteTarget: remote,
    });
    expect(openRemotePreview).toHaveBeenLastCalledWith(remote, {
      expanded: true,
      replaceExisting: true,
      initialPath: "/",
    });
  } finally {
    Object.defineProperty(Platform, "OS", { value: original, configurable: true });
  }
});

test("running another app on a phone replaces the viewer left open for the last one", async () => {
  const original = Platform.OS;
  try {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    const remote = { serverId: "host", workspaceId: "workspace", scriptName: "web" };
    await openStudioPreview({
      workspaceKey: "host:workspace",
      url: "about:blank",
      isCompact: true,
      replaceExisting: true,
      remoteTarget: remote,
    });
    expect(openRemotePreview).toHaveBeenLastCalledWith(remote, {
      expanded: true,
      replaceExisting: true,
    });
  } finally {
    Object.defineProperty(Platform, "OS", { value: original, configurable: true });
  }
});

test("alwaysNew opens an independent preview panel for the same service each call", async () => {
  const store = useWorkspaceLayoutStore.getState();
  const workspaceKey = `preview-new-test:${crypto.randomUUID()}`;
  const base = { workspaceKey, url: "http://localhost:4173", isCompact: true };
  const browserTabs = () =>
    collectAllTabs(useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey].root).filter(
      (tab) => tab.target.kind === "browser",
    );
  try {
    // Without the bypass the same service URL reuses one panel.
    await openStudioPreview(base);
    await openStudioPreview(base);
    expect(browserTabs()).toHaveLength(1);

    // The New tab menu passes alwaysNew, so a second launch is a second panel.
    await openStudioPreview({ ...base, alwaysNew: true });
    await openStudioPreview({ ...base, alwaysNew: true });

    const tabs = browserTabs();
    expect(tabs).toHaveLength(3);
    const browserIds = tabs.map((tab) =>
      tab.target.kind === "browser" ? tab.target.browserId : "",
    );
    const tabIds = tabs.map((tab) => tab.tabId);
    expect(new Set(browserIds).size).toBe(3);
    expect(new Set(tabIds).size).toBe(3);
  } finally {
    for (const tab of store.getWorkspaceTabs(workspaceKey)) {
      if (tab.target.kind === "browser")
        useBrowserStore.getState().removeBrowser(tab.target.browserId);
      store.closeTab(workspaceKey, tab.tabId);
    }
  }
});

test("awaitingStart opens the studio split with an empty guest and no service URL", async () => {
  const store = useWorkspaceLayoutStore.getState();
  const workspaceKey = `preview-deferred-test:${crypto.randomUUID()}`;
  try {
    await openStudioPreview({
      workspaceKey,
      url: "about:blank",
      isCompact: true,
      alwaysNew: true,
      awaitingStart: true,
    });
    const tab = store
      .getWorkspaceTabs(workspaceKey)
      .find((entry) => entry.target.kind === "browser");
    if (!tab || tab.target.kind !== "browser") throw new Error("Expected browser tab");
    expect(tab.state).toMatchObject({ ambleView: "studio", awaitingStart: true });
    expect(useBrowserStore.getState().browsersById[tab.target.browserId]).toMatchObject({
      url: "about:blank",
    });
    expect(tab.state).not.toHaveProperty("serviceUrl");
    expect(tab.state).not.toHaveProperty("remoteStudio");
  } finally {
    for (const tab of store.getWorkspaceTabs(workspaceKey)) {
      if (tab.target.kind === "browser")
        useBrowserStore.getState().removeBrowser(tab.target.browserId);
      store.closeTab(workspaceKey, tab.tabId);
    }
  }
});

test("linked pages retain their exact path and service scope without reusing another page", async () => {
  const store = useWorkspaceLayoutStore.getState();
  const workspaceKey = `linked-preview:${crypto.randomUUID()}`;
  const browserTabs = () =>
    store.getWorkspaceTabs(workspaceKey).filter((tab) => tab.target.kind === "browser");
  const input = {
    workspaceKey,
    url: "about:blank",
    isCompact: true,
    serviceScriptName: "docs",
    remoteTarget: {
      serverId: "host",
      workspaceId: "project",
      scriptName: "docs",
      initialPath: "/guide?q=1#setup",
    },
  };
  try {
    await openStudioPreview(input);
    await openStudioPreview(input);
    const first = browserTabs()[0];
    expect(first.state).toMatchObject({
      serviceScriptName: "docs",
      remoteStudio: input.remoteTarget,
    });
    expect(browserTabs()).toHaveLength(1);
    await openStudioPreview({
      ...input,
      remoteTarget: { ...input.remoteTarget, initialPath: "/reference" },
    });
    expect(browserTabs()).toHaveLength(2);
    expect(browserTabs()[0].state).toMatchObject({
      remoteStudio: { initialPath: "/guide?q=1#setup" },
    });
  } finally {
    for (const tab of store.getWorkspaceTabs(workspaceKey)) {
      if (tab.target.kind === "browser")
        useBrowserStore.getState().removeBrowser(tab.target.browserId);
      store.closeTab(workspaceKey, tab.tabId);
    }
  }
});

test("two saved sizes retain separate browser sessions and switching reuses the right view", async () => {
  const store = useWorkspaceLayoutStore.getState();
  const workspaceKey = `preview-set-test:${crypto.randomUUID()}`;
  const base = { workspaceKey, url: "http://localhost:4173", isCompact: true };
  const desktop = {
    id: "default:desktop",
    name: "Desktop",
    scriptName: "preview",
    viewport: { mode: "fixed" as const, width: 1366, height: 768 },
  };
  const mobile = {
    id: "default:mobile",
    name: "Mobile",
    scriptName: "preview",
    viewport: { mode: "fixed" as const, width: 390, height: 844 },
  };
  const tabs = () =>
    collectAllTabs(useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey].root).filter(
      (tab) => tab.target.kind === "browser",
    );
  try {
    await openStudioPreview({ ...base, previewTarget: desktop });
    const first = tabs()[0];
    if (first.target.kind !== "browser") throw new Error("Expected browser");
    useBrowserStore.getState().updateBrowser(first.target.browserId, {
      url: "http://localhost:4173/form",
      canGoBack: true,
    });
    await openStudioPreview({ ...base, previewTarget: mobile, focus: false });
    expect(tabs()).toHaveLength(2);
    const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
    expect(findPaneById(layout.root, layout.focusedPaneId)?.focusedTabId).toBe(first.tabId);
    const second = tabs().find((tab) => tab.tabId !== first.tabId)!;
    if (second.target.kind !== "browser") throw new Error("Expected browser");
    expect(useBrowserStore.getState().browsersById[second.target.browserId].viewport).toEqual(
      mobile.viewport,
    );
    await openStudioPreview({ ...base, previewTarget: mobile });
    await openStudioPreview({ ...base, previewTarget: desktop });
    expect(tabs()).toHaveLength(2);
    expect(useBrowserStore.getState().browsersById[first.target.browserId]).toMatchObject({
      url: "http://localhost:4173/form",
      canGoBack: true,
      viewport: desktop.viewport,
    });
    // The same named target in a second workspace must not steal this viewer.
    await openStudioPreview({
      ...base,
      workspaceKey: `${workspaceKey}:other`,
      previewTarget: desktop,
    });
    const other = store.getWorkspaceTabs(`${workspaceKey}:other`)[0];
    expect(other.target).not.toEqual(first.target);
  } finally {
    for (const key of [workspaceKey, `${workspaceKey}:other`]) {
      for (const tab of store.getWorkspaceTabs(key)) {
        if (tab.target.kind === "browser")
          useBrowserStore.getState().removeBrowser(tab.target.browserId);
        store.closeTab(key, tab.tabId);
      }
    }
  }
});

test("closing a host's previews removes only that host's studio tabs across workspaces", async () => {
  const workspaceA = `preview-teardown-one:${crypto.randomUUID()}`;
  const workspaceB = `preview-teardown-two:${crypto.randomUUID()}`;
  const abandoned = { serverId: "host-a", workspaceId: "workspace-1", scriptName: "app" };
  const kept = { serverId: "host-b", workspaceId: "workspace-1", scriptName: "app" };
  const remoteStudioHosts = (key: string) =>
    useWorkspaceLayoutStore
      .getState()
      .getWorkspaceTabs(key)
      .map(
        (tab) =>
          (tab.state as { remoteStudio?: { serverId?: string } } | undefined)?.remoteStudio
            ?.serverId,
      )
      .filter((serverId): serverId is string => Boolean(serverId));
  try {
    await openStudioPreview({
      workspaceKey: workspaceA,
      url: "about:blank",
      isCompact: true,
      remoteTarget: abandoned,
    });
    await openStudioPreview({
      workspaceKey: workspaceB,
      url: "about:blank",
      isCompact: true,
      remoteTarget: abandoned,
    });
    await openStudioPreview({
      workspaceKey: workspaceA,
      url: "about:blank",
      isCompact: true,
      remoteTarget: kept,
      alwaysNew: true,
    });

    expect(remoteStudioHosts(workspaceA)).toEqual(["host-a", "host-b"]);
    expect(closeStudioPreviewsForHost("host-a")).toBe(2);
    expect(remoteStudioHosts(workspaceA)).toEqual(["host-b"]);
    expect(remoteStudioHosts(workspaceB)).toEqual([]);
    expect(closeStudioPreviewsForHost("host-a")).toBe(0);
  } finally {
    for (const key of [workspaceA, workspaceB]) {
      for (const tab of useWorkspaceLayoutStore.getState().getWorkspaceTabs(key)) {
        if (tab.target.kind === "browser")
          useBrowserStore.getState().removeBrowser(tab.target.browserId);
        useWorkspaceLayoutStore.getState().closeTab(key, tab.tabId);
      }
    }
  }
});

test("a remote app opens one studio tab per host source", async () => {
  const store = useWorkspaceLayoutStore.getState();
  const workspaceKey = `preview-remote-app:${crypto.randomUUID()}`;
  const target = {
    serverId: "srv-host",
    sourceId: "unity-my-game",
    title: "My Game",
    grant: "view" as const,
  };
  const browserTabs = () =>
    store.getWorkspaceTabs(workspaceKey).filter((tab) => tab.target.kind === "browser");
  try {
    await openStudioPreview({
      workspaceKey,
      url: "about:blank",
      isCompact: true,
      remoteApp: target,
    });
    await openStudioPreview({
      workspaceKey,
      url: "about:blank",
      isCompact: true,
      remoteApp: target,
    });
    expect(browserTabs()).toHaveLength(1);
    expect(browserTabs()[0]?.state).toMatchObject({ remoteApp: target });

    await openStudioPreview({
      workspaceKey,
      url: "about:blank",
      isCompact: true,
      remoteApp: { ...target, sourceId: "file-notes-doc", title: "Notes" },
    });
    expect(browserTabs()).toHaveLength(2);
  } finally {
    for (const tab of store.getWorkspaceTabs(workspaceKey)) {
      if (tab.target.kind === "browser")
        useBrowserStore.getState().removeBrowser(tab.target.browserId);
      store.closeTab(workspaceKey, tab.tabId);
    }
  }
});

test("openDeferredPreview opens the studio tab beside the agent without starting a service", async () => {
  const store = useWorkspaceLayoutStore.getState();
  const workspaceKey = `guided-default-split:${crypto.randomUUID()}`;
  try {
    store.openTab({
      workspaceKey,
      target: { kind: "agent", agentId: "agent-1" },
      intent: "new",
    });

    openDeferredPreview({ workspaceKey, isCompact: false });
    await Promise.resolve();

    const tabs = useWorkspaceLayoutStore.getState().getWorkspaceTabs(workspaceKey);
    const studio = tabs.find((tab) => tab.target.kind === "browser");
    if (!studio || studio.target.kind !== "browser") throw new Error("Expected studio tab");
    expect(studio.state).toMatchObject({ ambleView: "studio", awaitingStart: true });
    expect(studio.state).not.toHaveProperty("serviceUrl");
    expect(studio.state).not.toHaveProperty("remoteStudio");

    const agent = tabs.find((tab) => tab.target.kind === "agent");
    expect(agent).toBeDefined();
    const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
    const paneOf = (tabId: string) =>
      collectAllPanes(layout.root).find((pane) => pane.tabIds.includes(tabId));
    expect(paneOf(studio.tabId)?.id).toBeDefined();
    // No forced split: the app preview opens in the same pane as the chat.
    expect(paneOf(agent!.tabId)?.id).toBe(paneOf(studio.tabId)?.id);
  } finally {
    for (const tab of store.getWorkspaceTabs(workspaceKey)) {
      if (tab.target.kind === "browser")
        useBrowserStore.getState().removeBrowser(tab.target.browserId);
      store.closeTab(workspaceKey, tab.tabId);
    }
  }
});

test("desktop Studio opens as a normal tab and keeps the existing agent draft", async () => {
  const store = useWorkspaceLayoutStore.getState();
  const workspaceKey = `studio-order:${crypto.randomUUID()}`;
  const draftId = store.openTab({
    workspaceKey,
    target: { kind: "draft", draftId: "retained-draft" },
    intent: "new",
  });
  try {
    await openStudioPreview({ workspaceKey, url: "http://localhost:4173", isCompact: false });
    const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
    const panes = collectAllPanes(layout.root);
    const appTab = store
      .getWorkspaceTabs(workspaceKey)
      .find((tab) => tab.target.kind === "browser");
    expect(appTab).toBeDefined();
    expect(panes).toHaveLength(1);
    expect(panes[0].tabIds).toContain(appTab!.tabId);
    expect(panes[0].tabIds).toContain(draftId);
    store.focusTab(workspaceKey, draftId!);
    await openStudioPreview({ workspaceKey, url: "http://localhost:4173", isCompact: false });
    expect(
      store.getWorkspaceTabs(workspaceKey).filter((tab) => tab.target.kind === "browser"),
    ).toHaveLength(1);
    expect(
      store
        .getWorkspaceTabs(workspaceKey)
        .filter((tab) => tab.target.kind === "draft")
        .map((tab) => tab.tabId),
    ).toEqual([draftId]);
  } finally {
    for (const tab of store.getWorkspaceTabs(workspaceKey)) {
      if (tab.target.kind === "browser")
        useBrowserStore.getState().removeBrowser(tab.target.browserId);
      store.closeTab(workspaceKey, tab.tabId);
    }
  }
});

test("reopening a saved view keeps the size chosen for it in that workspace", async () => {
  const workspaceId = crypto.randomUUID();
  const workspaceKey = `view-size:${workspaceId}`;
  const mobile = createFixedBrowserViewport(390, 844);
  const target = {
    id: "mobile",
    name: "Mobile",
    scriptName: "mobile",
    viewport: { mode: "fixed" as const, width: 390, height: 844 },
  };
  const input = {
    workspaceKey,
    url: "http://localhost:5173",
    isCompact: false,
    previewTarget: target,
  };
  const store = useWorkspaceLayoutStore.getState();
  const viewport = () => {
    const tab = store
      .getWorkspaceTabs(workspaceKey)
      .find((entry) => entry.target.kind === "browser");
    return tab?.target.kind === "browser"
      ? useBrowserStore.getState().browsersById[tab.target.browserId]?.viewport
      : undefined;
  };
  await openStudioPreview(input);
  expect(viewport()).toEqual(mobile);
  useBrowserStore
    .getState()
    .rememberPreviewSize(
      { key: previewSizeKey("view-size", workspaceId, "mobile"), viewViewport: target.viewport },
      { viewport: { mode: "responsive" } },
    );
  await openStudioPreview(input);
  expect(viewport()).toEqual({ mode: "responsive" });
  for (const tab of store.getWorkspaceTabs(workspaceKey)) {
    if (tab.target.kind === "browser")
      useBrowserStore.getState().removeBrowser(tab.target.browserId);
    store.closeTab(workspaceKey, tab.tabId);
  }
});
