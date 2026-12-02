import { randomUUID } from "node:crypto";
import type { BrowserRegistry, TabContents } from "../browser-automation/index.js";
import { CdpConnection } from "./cdp-connection.js";
import { createCdpTab, type CdpTab } from "./cdp-tab.js";

interface RealTab {
  browserId: string;
  workspaceId: string;
  targetId: string;
  httpUrl: string;
  tab: CdpTab;
}

/** Tabs opened in the real-profile browser, addressable by the browser_* tools. */
export class RealTabRegistry implements BrowserRegistry {
  private readonly tabs = new Map<string, RealTab>();
  private readonly activeByWorkspace = new Map<string, string>();
  private nextContentsId = 1_000_000;

  async open(input: { workspaceId: string; url: string; httpUrl: string }): Promise<string> {
    const response = await fetch(`${input.httpUrl}/json/new?${encodeURIComponent(input.url)}`, {
      method: "PUT",
    });
    if (!response.ok) throw new Error("The browser refused to open a new tab.");
    const target = (await response.json()) as { id?: string; webSocketDebuggerUrl?: string };
    if (!target.id || !target.webSocketDebuggerUrl) {
      throw new Error("The browser returned no tab to control.");
    }
    const connection = await CdpConnection.connect(target.webSocketDebuggerUrl);
    const browserId = randomUUID();
    const tab = await createCdpTab({
      id: this.nextContentsId++,
      connection,
      onClosed: () => this.forget(browserId),
    });
    this.tabs.set(browserId, {
      browserId,
      workspaceId: input.workspaceId,
      targetId: target.id,
      httpUrl: input.httpUrl,
      tab,
    });
    this.activeByWorkspace.set(input.workspaceId, browserId);
    return browserId;
  }

  async close(browserId: string): Promise<boolean> {
    const entry = this.tabs.get(browserId);
    if (!entry) return false;
    this.forget(browserId);
    entry.tab.dispose();
    await fetch(`${entry.httpUrl}/json/close/${encodeURIComponent(entry.targetId)}`).catch(
      () => {},
    );
    return true;
  }

  async resize(browserId: string, width: number, height: number): Promise<boolean> {
    const contents = this.getTabContents(browserId);
    if (!contents?.sendDebugCommand) return false;
    await contents.sendDebugCommand("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    return true;
  }

  /** Drops every tab, for example when the setting is turned off. */
  async closeAll(): Promise<void> {
    for (const id of this.tabs.keys()) await this.close(id);
  }

  has(browserId: string): boolean {
    return this.tabs.has(browserId);
  }

  private forget(browserId: string) {
    const entry = this.tabs.get(browserId);
    if (!entry) return;
    this.tabs.delete(browserId);
    if (this.activeByWorkspace.get(entry.workspaceId) === browserId) {
      this.activeByWorkspace.delete(entry.workspaceId);
    }
  }

  listRegisteredBrowserIds(): string[] {
    return [...this.tabs.keys()];
  }
  listRegisteredBrowserIdsForWorkspace(workspaceId: string): string[] {
    return [...this.tabs.values()]
      .filter((t) => t.workspaceId === workspaceId)
      .map((t) => t.browserId);
  }
  getTabContents(browserId: string): TabContents | null {
    const entry = this.tabs.get(browserId);
    return entry && !entry.tab.contents.isDestroyed() ? entry.tab.contents : null;
  }
  getBrowserWorkspaceId(browserId: string): string | null {
    return this.tabs.get(browserId)?.workspaceId ?? null;
  }
  getWorkspaceActiveBrowserId(workspaceId: string): string | null {
    return this.activeByWorkspace.get(workspaceId) ?? null;
  }
}

/** Presents two registries as one; the first registry wins on an id clash (ids are UUIDs). */
export function combineRegistries(
  primary: BrowserRegistry,
  secondary: BrowserRegistry,
): BrowserRegistry {
  return {
    listRegisteredBrowserIds: () => [
      ...primary.listRegisteredBrowserIds(),
      ...secondary.listRegisteredBrowserIds(),
    ],
    listRegisteredBrowserIdsForWorkspace: (workspaceId) => [
      ...primary.listRegisteredBrowserIdsForWorkspace(workspaceId),
      ...secondary.listRegisteredBrowserIdsForWorkspace(workspaceId),
    ],
    getTabContents: (id) => primary.getTabContents(id) ?? secondary.getTabContents(id),
    getBrowserWorkspaceId: (id) =>
      primary.getBrowserWorkspaceId(id) ?? secondary.getBrowserWorkspaceId(id),
    getWorkspaceActiveBrowserId: (workspaceId) =>
      secondary.getWorkspaceActiveBrowserId(workspaceId) ??
      primary.getWorkspaceActiveBrowserId(workspaceId),
  };
}
