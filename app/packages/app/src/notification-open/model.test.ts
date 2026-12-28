// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { createNotificationOpenRouter, parseNotificationOpenTarget } from "./model";
import type { NotificationOpenSource, NotificationTap } from "./source";

class FakeSource implements NotificationOpenSource {
  listeners = new Set<(tap: NotificationTap) => void>();
  acknowledged: string[] = [];
  launchReads = 0;
  constructor(readonly launch: NotificationTap | null) {}
  subscribe(onTap: (tap: NotificationTap) => void) {
    this.listeners.add(onTap);
    return () => {
      this.listeners.delete(onTap);
    };
  }
  async takeLaunchTap() {
    this.launchReads++;
    return this.launch;
  }
  acknowledge(tap: NotificationTap) {
    this.acknowledged.push(tap.id);
  }
  tap(tap: NotificationTap) {
    for (const listener of this.listeners) listener(tap);
  }
}
const launch: NotificationTap = {
  id: "one",
  data: { serverId: "host", workspaceId: "stale", agentId: "agent" },
};
async function flush() {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

describe("notification open", () => {
  it.each([
    [undefined, null],
    [null, null],
    [[], null],
    [{ agentId: "a" }, null],
    [{ serverId: " " }, null],
    [{ serverId: " h " }, { kind: "host", serverId: "h" }],
    [
      { serverId: "h", agentId: "a" },
      { kind: "agent", serverId: "h", agentId: "a" },
    ],
    [
      { serverId: "h", workspaceId: "stale", agentId: "a" },
      { kind: "agent", serverId: "h", agentId: "a" },
    ],
    [
      { serverId: "h", workspaceId: "w", terminalId: "t", agentId: "a" },
      { kind: "terminal", serverId: "h", workspaceId: "w", terminalId: "t" },
    ],
    [{ kind: "plugin", serverId: "h", pluginId: "p" }, null],
    [{ kind: "plugin", serverId: "h", notificationId: "n" }, null],
    [
      {
        kind: "plugin",
        serverId: "h",
        pluginId: "ci",
        notificationId: "n-1",
        open: { type: "screen", screenId: "report", params: { id: "42" } },
        data: { buildId: 42 },
      },
      {
        kind: "plugin",
        serverId: "h",
        pluginId: "ci",
        notificationId: "n-1",
        open: { type: "screen", screenId: "report", params: { id: "42" } },
        data: { buildId: 42 },
      },
    ],
  ])("parses %j", (data, expected) => {
    expect(parseNotificationOpenTarget(data)).toEqual(expected);
  });

  function setup(whenReadyToNavigate = () => Promise.resolve()) {
    const source = new FakeSource(launch);
    const agents: unknown[] = [];
    const routes: string[] = [];
    const terminals: unknown[] = [];
    const router = createNotificationOpenRouter({
      source,
      openAgent: (target) => {
        agents.push(target);
      },
      openTerminal: (target) => {
        terminals.push(target);
      },
      openRoute: (route) => {
        routes.push(route);
      },
      whenReadyToNavigate,
    });
    return { source, agents, routes, terminals, router };
  }

  it("takes the launch tap once across remounts", async () => {
    const { source, agents, router } = setup();
    router.start()();
    const stop = router.start();
    await flush();
    expect(source.launchReads).toBe(1);
    expect(agents).toEqual([{ serverId: "host", agentId: "agent" }]);
    stop();
  });

  it("ignores listener replay of the launch tap after remount", async () => {
    const { source, agents, router } = setup();
    const stop = router.start();
    await flush();
    stop();
    const stopAgain = router.start();
    source.tap(launch);
    await flush();
    expect(agents).toEqual([{ serverId: "host", agentId: "agent" }]);
    expect(source.acknowledged).toEqual(["one"]);
    stopAgain();
  });

  it("waits for readiness before dispatch and acknowledgement", async () => {
    let ready = () => {};
    const readiness = new Promise<void>((resolve) => {
      ready = resolve;
    });
    const { source, agents, router } = setup(() => readiness);
    const stop = router.start();
    await flush();
    expect(agents).toEqual([]);
    expect(source.acknowledged).toEqual([]);
    ready();
    await flush();
    expect(agents).toEqual([{ serverId: "host", agentId: "agent" }]);
    expect(source.acknowledged).toEqual(["one"]);
    stop();
  });

  it("acknowledges each distinct tap including invalid targets", async () => {
    const { source, agents, router } = setup();
    const stop = router.start();
    await flush();
    source.tap({ id: "two", data: { serverId: "host", agentId: "second" } });
    source.tap({ id: "invalid", data: undefined });
    await flush();
    expect(agents).toEqual([
      { serverId: "host", agentId: "agent" },
      { serverId: "host", agentId: "second" },
    ]);
    expect(source.acknowledged).toEqual(["one", "two", "invalid"]);
    stop();
  });

  it("dispatches terminals and hosts through their navigation capabilities", async () => {
    const { source, routes, terminals, router } = setup();
    const stop = router.start();
    source.tap({
      id: "terminal",
      data: { serverId: "host", workspaceId: "ws", terminalId: "term" },
    });
    source.tap({ id: "host", data: { serverId: "host" } });
    await flush();
    expect(routes).toEqual(["/h/host"]);
    expect(terminals).toEqual([
      { kind: "terminal", serverId: "host", workspaceId: "ws", terminalId: "term" },
    ]);
    stop();
  });

  describe("permission action buttons", () => {
    const approve: NotificationTap = {
      id: "approve",
      actionIdentifier: "approve",
      data: { serverId: "host", agentId: "a", permissionRequestId: "req" },
    };

    function setupPermission(respond: () => Promise<boolean>) {
      const source = new FakeSource(null);
      const agents: unknown[] = [];
      const answers: unknown[] = [];
      const router = createNotificationOpenRouter({
        source,
        openAgent: (target) => {
          agents.push(target);
        },
        openTerminal: () => {},
        openRoute: () => {},
        whenReadyToNavigate: () => Promise.resolve(),
        respondToPermission: async (action) => {
          answers.push(action);
          return respond();
        },
      });
      return { source, agents, answers, router };
    }

    it("answers the request without opening the agent", async () => {
      const { source, agents, answers, router } = setupPermission(async () => true);
      const stop = router.start();
      source.tap(approve);
      await flush();
      expect(answers).toEqual([
        {
          serverId: "host",
          agentId: "a",
          requestId: "req",
          response: { behavior: "allow" },
        },
      ]);
      expect(agents).toEqual([]);
      expect(source.acknowledged).toEqual(["approve"]);
      stop();
    });

    it("opens the agent when the answer cannot be sent", async () => {
      const { source, agents, router } = setupPermission(async () => false);
      const stop = router.start();
      source.tap(approve);
      await flush();
      expect(agents).toEqual([{ serverId: "host", agentId: "a" }]);
      stop();
    });
  });

  describe("inline reply action", () => {
    function setupReply(replyImpl: (action: unknown) => Promise<boolean>) {
      const source = new FakeSource(null);
      const agents: unknown[] = [];
      const replies: unknown[] = [];
      let ready = () => {};
      const router = createNotificationOpenRouter({
        source,
        openAgent: (target) => {
          agents.push(target);
        },
        openTerminal: () => {},
        openRoute: () => {},
        whenReadyToNavigate: () =>
          new Promise<void>((resolve) => {
            ready = resolve;
          }),
        replyToAgent: async (action) => {
          replies.push(action);
          return replyImpl(action);
        },
      });
      return { source, agents, replies, router, ready: () => ready() };
    }

    it("sends a reply without opening the app or waiting for navigation", async () => {
      const { source, agents, replies, router } = setupReply(async () => true);
      const stop = router.start();
      source.tap({
        id: "reply-1",
        actionIdentifier: "reply",
        userText: "  Ship it  ",
        data: { serverId: "host", agentId: "a", reason: "finished" },
      });
      await flush();
      expect(replies).toEqual([{ serverId: "host", agentId: "a", text: "Ship it" }]);
      expect(agents).toEqual([]);
      expect(source.acknowledged).toEqual(["reply-1"]);
      stop();
    });

    it("acknowledges failed replies without opening the app or replaying", async () => {
      const { source, agents, replies, router } = setupReply(async () => false);
      const stop = router.start();
      const tap: NotificationTap = {
        id: "reply-fail",
        actionIdentifier: "reply",
        userText: "Try again",
        data: { serverId: "host", agentId: "a", reason: "finished" },
      };
      source.tap(tap);
      source.tap(tap);
      await flush();
      expect(replies).toHaveLength(1);
      expect(agents).toEqual([]);
      expect(source.acknowledged).toEqual(["reply-fail"]);
      stop();
    });

    it("ignores blank replies without sending or opening the app", async () => {
      const { source, agents, replies, router } = setupReply(async () => true);
      const stop = router.start();
      source.tap({
        id: "reply-empty",
        actionIdentifier: "reply",
        userText: "   ",
        data: { serverId: "host", agentId: "a", reason: "finished" },
      });
      await flush();
      expect(replies).toEqual([]);
      expect(agents).toEqual([]);
      expect(source.acknowledged).toEqual(["reply-empty"]);
      stop();
    });
  });
});
