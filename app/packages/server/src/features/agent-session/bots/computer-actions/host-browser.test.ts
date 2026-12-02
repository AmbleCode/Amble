import { describe, expect, it, vi } from "vitest";
import type { BrowserAutomationResult } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type { BotsComputerTarget } from "@getpaseo/protocol/song-computer";
import { BotsComputerService } from "./service.js";
import type {
  BotsComputerAccess,
  BotsComputerPorts,
  BotsComputerState,
  BotsHostBrowserPort,
} from "./contracts.js";

const foreign = "44444444-4444-4444-8444-444444444444";
const tab = "22222222-2222-4222-8222-222222222222";
const target: BotsComputerTarget = {
  serverId: "host",
  agentId: "agent",
  dotId: "dot",
  workspaceId: "workspace",
};

function fixture(options: { hostBrowser?: BotsHostBrowserPort | null; enabled?: boolean } = {}) {
  let state: BotsComputerState | null = null;
  let owned = new Set<string>();
  let openedCount = 0;
  let failSave = false;
  const closedTabs: string[] = [];
  const hostBrowser: BotsHostBrowserPort | undefined =
    options.hostBrowser === null
      ? undefined
      : (options.hostBrowser ?? {
          probe: async () => ({ available: true }),
          ownsTab: (id) => owned.has(id),
        });
  const broker: BotsComputerPorts["broker"] = {
    execute: vi.fn(async ({ command, workspaceId }) => {
      let result: BrowserAutomationResult;
      if (command.command === "new_tab") {
        openedCount++;
        const id = openedCount === 1 ? tab : `${tab.slice(0, -1)}${openedCount}`;
        owned.add(id);
        result = {
          command: "new_tab",
          browserId: id,
          workspaceId: workspaceId ?? "",
          url: "about:blank",
        };
      } else if (command.command === "close_tab") {
        closedTabs.push(command.args.browserId);
        owned.delete(command.args.browserId);
        result = { command: "close_tab", browserId: command.args.browserId };
      } else {
        result = {
          command: "list_tabs",
          tabs: [...owned].map((browserId) => ({
            browserId,
            workspaceId: "workspace",
            url: "about:blank",
            title: "",
            isActive: true,
            isLoading: false,
          })),
        };
      }
      return { requestId: "native", ok: true as const, result };
    }),
  };
  const owner: BotsComputerAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
  };
  const agent: BotsComputerAccess = { ...owner, actor: "agent", agentId: "agent" };
  const service = new BotsComputerService({
    serverId: "host",
    broker,
    browserEnabled: () => options.enabled ?? true,
    ...(hostBrowser ? { hostBrowser } : {}),
    scope: async (_a, id) =>
      id === "agent"
        ? { dotId: "dot", bindingRevision: 1, workspaceId: "workspace", cwd: "/w" }
        : null,
    persistence: {
      load: async () => structuredClone(state),
      save: async (_o, value) => {
        if (failSave) throw new Error("disk");
        state = structuredClone(value);
      },
    },
    beginOperation: async () => ({
      revision: 1,
      signal: new AbortController().signal,
      assertCurrent: async () => {},
      release: vi.fn(),
    }),
  });
  return {
    failSave: () => void (failSave = true),
    live: () => owned.size,
    adopt: (id: string) => void owned.add(id),
    closed: () => closedTabs,
    service,
    owner,
    agent,
    broker,
    opened: () => openedCount,
    state: () => state!,
    forget: () => (owned = new Set()),
  };
}

describe("host browser (daemon-owned headless) source", () => {
  it("reports a real probe result and never grants by itself", async () => {
    const f = fixture();
    const status = await f.service.request(f.owner, { ...target, action: "host_browser_status" });
    expect(status).toMatchObject({
      type: "song_computer_host_browser",
      available: true,
      code: null,
    });
    expect(f.opened()).toBe(0);
    expect(f.state()).toBeNull();
  });

  it("reports unavailable truthfully when the host has no browser or the probe fails", async () => {
    for (const f of [
      fixture({ hostBrowser: null }),
      fixture({
        hostBrowser: {
          probe: async () => ({ available: false, code: "browser_unsupported" }),
          ownsTab: () => false,
        },
      }),
      fixture({
        hostBrowser: {
          probe: async () => {
            throw new Error("boom");
          },
          ownsTab: () => false,
        },
      }),
      fixture({ enabled: false }),
    ]) {
      const status = await f.service.request(f.owner, { ...target, action: "host_browser_status" });
      expect(status).toMatchObject({
        available: false,
        code: "SONG_COMPUTER_HOST_BROWSER_UNAVAILABLE",
      });
      await expect(
        f.service.request(f.owner, {
          ...target,
          action: "grant_host_browser",
          expectedRevision: 0,
        }),
      ).rejects.toMatchObject({
        code: expect.stringMatching(/HOST_BROWSER_UNAVAILABLE|BROWSER_DISABLED/),
      });
      expect(f.state()).toBeNull();
    }
  });

  it("opens one tab in the exact workspace and grants it", async () => {
    const f = fixture();
    const granted = await f.service.request(f.owner, {
      ...target,
      action: "grant_host_browser",
      expectedRevision: 0,
    });
    expect(granted.grant).toMatchObject({ browserId: tab, enabled: true, revision: 1 });
    expect(f.state().journal.at(-1)).toMatchObject({ action: "grant", actor: "owner" });
    expect(f.opened()).toBe(1);
  });

  it("closes the tab it opened on revoke, then opens a fresh one without exhausting tabs", async () => {
    const f = fixture();
    const grant = (expectedRevision: number) =>
      f.service.request(f.owner, { ...target, action: "grant_host_browser", expectedRevision });
    await grant(0);
    await f.service.request(f.owner, { ...target, action: "revoke", expectedRevision: 1 });
    expect(f.closed()).toEqual([tab]);
    expect(f.live()).toBe(0);
    for (let revision = 2; revision < 12; revision += 2) {
      await grant(revision);
      await f.service.request(f.owner, {
        ...target,
        action: "revoke",
        expectedRevision: revision + 1,
      });
    }
    expect(f.live()).toBe(0);
  });

  it("never closes a foreign tab granted through the ordinary grant path", async () => {
    const f = fixture();
    await f.service.request(f.owner, {
      ...target,
      action: "grant_host_browser",
      expectedRevision: 0,
    });
    await f.service.request(f.owner, { ...target, action: "revoke", expectedRevision: 1 });
    f.adopt(foreign);
    await f.service.request(f.owner, {
      ...target,
      action: "grant",
      browserId: foreign,
      expectedRevision: 2,
    });
    await f.service.request(f.owner, { ...target, action: "revoke", expectedRevision: 3 });
    expect(f.closed()).not.toContain(foreign);
    expect(f.live()).toBe(1);
  });

  it("closes a tab that landed outside the headless host", async () => {
    const f = fixture({
      hostBrowser: { probe: async () => ({ available: true }), ownsTab: () => false },
    });
    await expect(
      f.service.request(f.owner, { ...target, action: "grant_host_browser", expectedRevision: 0 }),
    ).rejects.toMatchObject({ code: "SONG_COMPUTER_HOST_BROWSER_UNAVAILABLE" });
    expect(f.closed()).toEqual([tab]);
  });

  it("denies the agent, a stale revision and a wrong workspace", async () => {
    const f = fixture();
    await expect(
      f.service.request(f.agent, { ...target, action: "grant_host_browser", expectedRevision: 0 }),
    ).rejects.toMatchObject({ code: "SONG_COMPUTER_DENIED" });
    await expect(
      f.service.request(f.owner, {
        ...target,
        workspaceId: "other",
        action: "host_browser_status",
      }),
    ).rejects.toMatchObject({ code: "SONG_COMPUTER_DENIED" });
    await expect(
      f.service.request(f.owner, { ...target, action: "grant_host_browser", expectedRevision: 5 }),
    ).rejects.toMatchObject({ code: "SONG_COMPUTER_CONFLICT" });
    expect(f.state()?.grants ?? []).toHaveLength(0);
  });

  it("fails closed when the opened tab is not owned by the headless host", async () => {
    const f = fixture({
      hostBrowser: { probe: async () => ({ available: true }), ownsTab: () => false },
    });
    await expect(
      f.service.request(f.owner, { ...target, action: "grant_host_browser", expectedRevision: 0 }),
    ).rejects.toMatchObject({ code: "SONG_COMPUTER_HOST_BROWSER_UNAVAILABLE" });
    expect(f.state()).toBeNull();
  });

  it("refuses a stale revision before opening, and closes a tab it opened when the commit fails", async () => {
    const f = fixture();
    await expect(
      f.service.request(f.owner, { ...target, action: "grant_host_browser", expectedRevision: 3 }),
    ).rejects.toMatchObject({ code: "SONG_COMPUTER_CONFLICT" });
    expect(f.opened()).toBe(0);
    const failing = fixture();
    failing.failSave();
    await expect(
      failing.service.request(failing.owner, {
        ...target,
        action: "grant_host_browser",
        expectedRevision: 0,
      }),
    ).rejects.toBeDefined();
    expect(failing.opened()).toBe(1);
    expect(failing.closed()).toEqual([tab]);
  });

  it("acts through the granted tab with the existing one-use snapshot receipt rules", async () => {
    const f = fixture();
    await f.service.request(f.owner, {
      ...target,
      action: "grant_host_browser",
      expectedRevision: 0,
    });
    await expect(
      f.service.action(f.agent, target, {
        action: "click",
        snapshotId: "33333333-3333-4333-8333-333333333333",
        ref: "@e1",
      }),
    ).rejects.toMatchObject({ code: "SONG_COMPUTER_STALE_SNAPSHOT" });
  });
});
