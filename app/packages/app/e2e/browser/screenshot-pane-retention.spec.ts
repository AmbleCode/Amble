import { randomUUID } from "node:crypto";
import { expect, test } from "../support/fixtures";
import { getServerId } from "../support/helpers/server-id";
import { buildHostWorkspaceOpenRoute } from "../../src/utils/host-routes";
import type { BrowserRecord } from "../../src/desktop/browser/store/state";
import type { WorkspaceLayout } from "../../src/stores/workspace-layout-store";
import type { WorkspaceTab } from "../../src/workspace-tabs/model";

// Built here because the app's browser-store module reaches react-native, which the Playwright
// runner cannot load.
function renderedPreviewRecord(browserId: string, now: number): BrowserRecord {
  return {
    browserId,
    profileSlug: "default",
    // The web pane draws the preview toolbar only around a live preview; an ordinary
    // browser page there is the "desktop-only" notice.
    profilePartition: `amble-rendered-${"0".repeat(32)}`,
    url: "about:blank",
    title: "",
    isLoading: false,
    canGoBack: false,
    canGoForward: false,
    faviconUrl: null,
    lastError: null,
    viewport: { mode: "responsive" },
    audioMuted: false,
    createdAt: now,
  };
}

for (const arrangement of ["agent-left", "agent-right", "compact"] as const) {
  test(`app screenshot focuses the composer without changing ${arrangement} layout`, async ({
    page,
    withWorkspace,
    e2eWorkerClient,
  }, testInfo) => {
    const compact = arrangement === "compact";
    await page.setViewportSize({ width: compact ? 390 : 1440, height: 900 });
    const workspace = await withWorkspace({ prefix: "screenshot-pane-" });
    const agent = await e2eWorkerClient.createAgent({
      provider: "mock",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      title: "Screenshot conversation",
    });
    // Substitute Electron IPC; the real renderer, layout, attachment service,
    // composer and isolated daemon remain in use. Test files live in localStorage.
    await page.addInitScript(() => {
      let captures = 0;
      window.ambleDesktop = {
        platform: "win32",
        invoke: async (command, args) => {
          // The test daemon is already running; the app must not try to start its own.
          if (command === "get_desktop_settings")
            return { daemon: { manageBuiltInDaemon: false, keepRunningAfterQuit: true } };
          if (command === "write_attachment_base64") {
            const path = `/screenshot-test/${args!.attachmentId}.png`;
            const base64 = args!.base64 as string;
            localStorage.setItem(path, base64);
            return { path, byteSize: atob(base64).length };
          }
          if (command === "read_file_base64") return localStorage.getItem(args!.path as string);
          if (command === "garbage_collect_attachment_files") return 0;
          if (command === "delete_attachment_file") {
            localStorage.removeItem(args!.path as string);
            return true;
          }
          return null;
        },
        events: { on: () => () => undefined },
        browser: {
          profilePartition: "persist:screenshot-layout-test",
          registerAttachedBrowser: async () => undefined,
          captureElement: async () => {
            if (++captures === 1) return null;
            const canvas = document.createElement("canvas");
            canvas.width = 320;
            canvas.height = 180;
            const context = canvas.getContext("2d")!;
            context.fillStyle = "#295ba6";
            context.fillRect(0, 0, 320, 180);
            context.fillStyle = "white";
            context.font = "20px sans-serif";
            context.fillText("App screenshot fixture", 24, 90);
            return canvas.toDataURL("image/png");
          },
        },
      };
      const settingsKey = "@amble:app-settings";
      const settings = JSON.parse(localStorage.getItem(settingsKey) ?? "{}");
      localStorage.setItem(
        settingsKey,
        JSON.stringify({ ...settings, experienceMode: "developer" }),
      );
    });
    const serverId = getServerId();
    await page.goto(
      buildHostWorkspaceOpenRoute(serverId, workspace.workspaceId, `agent:${agent.id}`),
    );
    const composer = page
      .getByRole("textbox", { name: "Message agent..." })
      .filter({ visible: true });
    await expect(composer).toBeEditable({ timeout: 30_000 });
    await composer.fill("Keep my unsent screenshot description");
    const browserId = randomUUID();
    const agentTab: WorkspaceTab = {
      tabId: `agent_${agent.id}`,
      target: { kind: "agent", agentId: agent.id },
      createdAt: 1,
    };
    const previewTab: WorkspaceTab = {
      tabId: `browser_${browserId}`,
      target: { kind: "browser", browserId },
      createdAt: 2,
      state: { ambleView: "studio", previewLayout: "script", serviceScriptName: null },
    };
    const pane = (id: string, tabs: WorkspaceTab[], focusedTabId: string) => ({
      kind: "pane" as const,
      pane: { id, tabs, tabIds: tabs.map((tab) => tab.tabId), focusedTabId },
    });
    const agentPane = pane("custom-agent", [agentTab], agentTab.tabId);
    const appPane = pane("custom-app", [previewTab], previewTab.tabId);
    const layout: WorkspaceLayout = {
      root: compact
        ? pane("custom-only", [agentTab, previewTab], previewTab.tabId)
        : {
            kind: "group",
            group: {
              id: "custom-split",
              direction: "horizontal",
              children: arrangement === "agent-left" ? [agentPane, appPane] : [appPane, agentPane],
              sizes: [0.42, 0.58],
            },
          },
      focusedPaneId: compact ? "custom-only" : "custom-app",
    };
    const workspaceKey = `${serverId}:${workspace.workspaceId}`;
    await page.evaluate(
      ({ workspaceKey: key, layout: seededLayout, browser }) => {
        const saved = JSON.parse(localStorage.getItem("workspace-layout-state")!);
        saved.state.layoutByWorkspace[key] = seededLayout;
        saved.state.sidePaneIdByWorkspace = {};
        saved.state.explorerPaneIdByWorkspace = {};
        localStorage.setItem("workspace-layout-state", JSON.stringify(saved));
        localStorage.setItem(
          "workspace-browser-store",
          JSON.stringify({
            state: { browsersById: { [browser.browserId]: browser } },
            version: 0,
          }),
        );
      },
      {
        workspaceKey,
        layout,
        browser: renderedPreviewRecord(browserId, 2),
      },
    );
    await page.reload();
    const screenshot = page.getByTestId("studio-attach-screenshot").filter({ visible: true });
    await expect(screenshot).toBeVisible({ timeout: 30_000 });
    const readLayout = () =>
      page.evaluate(
        (key) =>
          JSON.parse(localStorage.getItem("workspace-layout-state")!).state.layoutByWorkspace[key],
        workspaceKey,
      );
    const before = await readLayout();
    await screenshot.click();
    await expect(page.getByText(/Unable to capture the app viewport/)).toBeVisible();
    expect(await readLayout()).toEqual(before);
    // In some layouts the failure toast covers the button, and it stays while the pointer is on it.
    await page.mouse.move(0, 0);
    await expect(page.getByTestId("app-toast-message")).toHaveCount(0);
    await screenshot.click();
    await expect(
      page.getByTestId("composer-image-attachment-pill").filter({ visible: true }),
    ).toBeVisible();
    await expect(composer).toHaveValue("Keep my unsent screenshot description");
    const after = await readLayout();
    if (compact) {
      const expectedRoot: WorkspaceLayout["root"] = structuredClone(before.root);
      const focusRecipient = (node: WorkspaceLayout["root"]) => {
        if (node.kind === "group") node.group.children.forEach(focusRecipient);
        else if (node.pane.id === "custom-only") node.pane.focusedTabId = agentTab.tabId;
      };
      focusRecipient(expectedRoot);
      expect(after.root).toEqual(expectedRoot);
      expect(after.focusedPaneId).toBe("custom-only");
    } else {
      expect(after.root).toEqual(before.root);
      expect(after.focusedPaneId).toBe("custom-agent");
      await expect(screenshot).toBeVisible();
    }
    await page.screenshot({ path: testInfo.outputPath(`${arrangement}-attached.png`) });
    await page.reload();
    await expect(composer).toHaveValue("Keep my unsent screenshot description");
    await expect(
      page.getByTestId("composer-image-attachment-pill").filter({ visible: true }),
    ).toBeVisible();
  });
}
