import type { BrowserRegistry } from "../browser-automation/index.js";
import {
  RealProfileService,
  type RealProfileResult,
  type RealProfileServiceOptions,
} from "./service.js";
import { RealTabRegistry } from "./tab-registry.js";

export interface RealProfileRuntimeOptions {
  isEnabled: RealProfileServiceOptions["isEnabled"];
  env: RealProfileServiceOptions["env"];
  snapshotRoot: string;
  backup: RealProfileServiceOptions["backup"];
  launch: RealProfileServiceOptions["launch"];
}

export type OpenRealTabResult =
  | { ok: true; browserId: string; url: string }
  | { ok: false; code: string; message: string };

export class RealProfileRuntime {
  private readonly service: RealProfileService;
  private readonly tabs = new RealTabRegistry();

  constructor(private readonly options: RealProfileRuntimeOptions) {
    this.service = new RealProfileService(options);
  }

  /** Tabs the browser_* tools can address, merged into the automation registry. */
  get registry(): BrowserRegistry {
    return this.tabs;
  }

  async isEnabled(): Promise<boolean> {
    return Boolean(await this.options.isEnabled());
  }

  async openTab(input: {
    serverId: string;
    workspaceId: string;
    url: string;
  }): Promise<OpenRealTabResult> {
    const started: RealProfileResult = await this.service.ensure();
    if (!started.ok) return started;
    try {
      const browserId = await this.tabs.open({ ...input, httpUrl: started.httpUrl });
      return { ok: true, browserId, url: input.url };
    } catch {
      return {
        ok: false,
        code: "REAL_PROFILE_TAB_FAILED",
        message: "The browser started but a tab could not be opened. Try again.",
      };
    }
  }

  closeTab(browserId: string): Promise<boolean> {
    return this.tabs.close(browserId);
  }

  resizeTab(browserId: string, width: number, height: number): Promise<boolean> {
    return this.tabs.resize(browserId, width, height);
  }

  /** Deletes copies left behind while the setting is off. */
  sweep(): Promise<void> {
    return this.service.sweep();
  }

  /** Applies a consent change: turning it off closes tabs, stops the browser, deletes the copies. */
  async onSettingChanged(enabled: boolean): Promise<void> {
    if (enabled) return;
    await this.tabs.closeAll();
    await this.service.revoke();
  }

  async dispose(): Promise<void> {
    await this.tabs.closeAll();
    await this.service.stop();
  }
}
