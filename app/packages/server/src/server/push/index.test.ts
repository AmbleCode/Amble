// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { readFileSync } from "node:fs";
import path from "node:path";
import type pino from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
} from "@getpaseo/protocol/notification-preferences";

import { createPushNotifications } from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

function createLogger(): pino.Logger {
  const logger = {
    child: () => logger,
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };
  return logger as unknown as pino.Logger;
}

describe("push notifications", () => {
  const homes: string[] = [];

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    for (const home of homes.splice(0)) {
      removeTempDirSync(home);
    }
  });

  test.each(["token", "principal", "expired", "off", "mine", "muted", "rebound", "rotation"])(
    "retry rechecks current recipient authority: %s",
    async (change) => {
      vi.useFakeTimers();
      const home = createTempDirSync("amble-push-retry-authority-", { cleanup: "manual" });
      homes.push(home);
      let now = 1000;
      const request = vi
        .fn<typeof fetch>()
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValue(Response.json({ data: [{ status: "ok" }] }));
      vi.stubGlobal("fetch", request);
      const notifications = createPushNotifications({
        logger: createLogger(),
        filePath: path.join(home, "tokens.json"),
        now: () => now,
      });
      const identity = { principalId: "owner", clientId: "phone", mode: "all" as const };
      notifications.renew("original", undefined, identity);
      const sent = notifications.send({
        title: "Finished",
        body: "Done",
        data: { workspaceId: "workspace" },
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(request).toHaveBeenCalledOnce();
      if (change === "token") notifications.revoke("original");
      if (change === "principal") notifications.revokePrincipal("owner");
      if (change === "expired") now += 48 * 60 * 60 * 1000;
      if (change === "off")
        notifications.renew("original", undefined, { ...identity, mode: "off" });
      if (change === "mine")
        notifications.renew("original", undefined, { ...identity, mode: "mine" });
      if (change === "muted")
        notifications.renew("original", undefined, {
          ...identity,
          workspaceNotificationMutes: { workspace: null },
        });
      if (change === "rebound")
        notifications.renew("original", undefined, { ...identity, principalId: "someone-else" });
      if (change === "rotation") {
        notifications.renew("replacement", undefined, identity);
        notifications.revoke("original");
      }
      await vi.runAllTimersAsync();
      await sent;
      expect(request).toHaveBeenCalledOnce();
      notifications.dispose();
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  test("a retry keeps eligible peers without adding new recipients", async () => {
    vi.useFakeTimers();
    const home = createTempDirSync("amble-push-retry-peers-", { cleanup: "manual" });
    homes.push(home);
    const request = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(Response.json({ data: [{ status: "ok" }] }));
    vi.stubGlobal("fetch", request);
    const notifications = createPushNotifications({
      logger: createLogger(),
      filePath: path.join(home, "tokens.json"),
    });
    notifications.renew("revoked", undefined, { principalId: "owner", clientId: "phone" });
    notifications.renew("retained", undefined, {
      principalId: "owner",
      clientId: "tablet",
      mode: "mine",
    });
    const sent = notifications.send({ title: "Finished", body: "Done" }, undefined, [
      { principalId: "owner", clientId: "tablet" },
    ]);
    await vi.advanceTimersByTimeAsync(0);
    notifications.revoke("revoked");
    notifications.renew("new", undefined, { mode: "all" });
    await vi.runAllTimersAsync();
    await sent;
    expect(request).toHaveBeenCalledTimes(2);
    expect(
      JSON.parse(request.mock.calls[1][1]!.body as string).map(
        (message: { to: string }) => message.to,
      ),
    ).toEqual(["retained"]);
    notifications.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  test("a push carries each phone's icon number, remembered across a restart", async () => {
    const home = createTempDirSync("amble-push-badge-", { cleanup: "manual" });
    homes.push(home);
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ data: [{ status: "ok" }, { status: "ok" }] }));
    vi.stubGlobal("fetch", request);
    const filePath = path.join(home, "tokens.json");
    const before = createPushNotifications({ logger: createLogger(), filePath });
    before.renew("counting", undefined, {
      principalId: "owner",
      clientId: "phone",
      appBadge: { mode: "unread", otherComputers: 1 },
    });
    before.renew("older-app", undefined, { principalId: "owner", clientId: "tablet" });
    before.dispose();
    const after = createPushNotifications({
      logger: createLogger(),
      filePath,
      countAppBadge: async () => () => 2,
    });
    await after.send({ title: "Finished", body: "Done" });
    const sent = JSON.parse(request.mock.calls[0][1]!.body as string) as Array<{
      to: string;
      badge?: number;
    }>;
    expect(sent.map(({ to, badge }) => [to, badge])).toEqual([
      ["counting", 3],
      ["older-app", undefined],
    ]);
    after.dispose();
  });

  test("a push carries each phone's chosen notification sound, remembered across a restart", async () => {
    const home = createTempDirSync("amble-push-sound-", { cleanup: "manual" });
    homes.push(home);
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ data: [{ status: "ok" }, { status: "ok" }] }));
    vi.stubGlobal("fetch", request);
    const filePath = path.join(home, "tokens.json");
    const before = createPushNotifications({ logger: createLogger(), filePath });
    before.renew("tone", undefined, {
      principalId: "owner",
      clientId: "phone-a",
      notificationSound: "bell",
    });
    before.renew("silent-default", undefined, { principalId: "owner", clientId: "phone-b" });
    before.dispose();
    const after = createPushNotifications({ logger: createLogger(), filePath });
    await after.send({ title: "Finished", body: "Done" });
    const sent = JSON.parse(request.mock.calls[0][1]!.body as string) as Array<{
      to: string;
      sound?: string;
      channelId?: string;
    }>;
    expect(sent.map(({ to, sound, channelId }) => [to, sound, channelId])).toEqual([
      ["tone", "notification_bell.wav", "amble-notification-bell"],
      ["silent-default", "default", undefined],
    ]);
    after.dispose();
  });

  test("disposed notification owner does not start a delivery", async () => {
    const home = createTempDirSync("amble-push-disposed-", { cleanup: "manual" });
    homes.push(home);
    const deliver = vi.fn(async () => {});
    const notifications = createPushNotifications({
      logger: createLogger(),
      filePath: path.join(home, "tokens.json"),
      deliver,
    });
    notifications.renew("phone");
    notifications.dispose();
    await notifications.send({ title: "Finished", body: "Done" });
    expect(deliver).not.toHaveBeenCalled();
  });

  test.each(["rebound", "preference", "renewal"])(
    "an old invalid-device response cannot revoke a newer lease: %s",
    async (change) => {
      const home = createTempDirSync("amble-push-old-ticket-", { cleanup: "manual" });
      homes.push(home);
      let now = 1000;
      let reply!: (response: Response) => void;
      const request = vi.fn<typeof fetch>().mockImplementationOnce(
        () =>
          new Promise((done) => {
            reply = done;
          }),
      );
      vi.stubGlobal("fetch", request);
      const deliveries: string[][] = [];
      const options = {
        logger: createLogger(),
        filePath: path.join(home, "tokens.json"),
        now: () => now,
      };
      const notifications = createPushNotifications(options);
      const identity = { principalId: "owner", clientId: "phone", mode: "all" as const };
      notifications.renew("phone", undefined, identity);
      const sent = notifications.send({ title: "Finished", body: "Done" });
      // The old ticket must already be in flight when the lease changes.
      await vi.waitFor(() => expect(request).toHaveBeenCalled());
      if (change === "rebound") {
        notifications.revoke("phone");
        notifications.renew("phone", undefined, {
          ...identity,
          principalId: "new-owner",
          clientId: "new-client",
        });
      }
      if (change === "preference")
        notifications.renew("phone", undefined, { ...identity, mode: "mine" });
      if (change === "renewal") {
        now += 25 * 60 * 60 * 1000;
        notifications.renew("phone", undefined, identity);
      }
      reply(
        Response.json({ data: [{ status: "error", details: { error: "DeviceNotRegistered" } }] }),
      );
      await sent;
      notifications.dispose();
      const restarted = createPushNotifications({
        ...options,
        deliver: async (tokens) => {
          deliveries.push(tokens);
        },
      });
      await restarted.send({ title: "Still authorized", body: "Done" }, undefined, [
        { principalId: "owner", clientId: "phone" },
      ]);
      expect(deliveries).toEqual([["phone"]]);
      restarted.dispose();
    },
  );

  test("an offline device stops receiving notifications after 48 hours", async () => {
    const home = createTempDirSync("paseo-push-notifications-", { cleanup: "manual" });
    homes.push(home);
    const filePath = path.join(home, "push-tokens.json");
    let now = Date.parse("2026-08-10T00:00:00.000Z");
    const deliveries: string[][] = [];
    const pushNotifications = createPushNotifications({
      logger: createLogger(),
      filePath,
      now: () => now,
      deliver: async (tokens) => deliveries.push(tokens),
    });

    pushNotifications.renew("ExponentPushToken[offline-device]");
    now += 48 * 60 * 60 * 1000;
    await pushNotifications.send({ title: "Agent finished", body: "Done" });

    expect(deliveries).toEqual([]);
    expect(JSON.parse(readFileSync(filePath, "utf8"))).toEqual({ subscriptions: [] });
  });

  test("online revocation stops notifications immediately", async () => {
    const home = createTempDirSync("paseo-push-notifications-", { cleanup: "manual" });
    homes.push(home);
    const deliveries: string[][] = [];
    const pushNotifications = createPushNotifications({
      logger: createLogger(),
      filePath: path.join(home, "push-tokens.json"),
      now: () => Date.parse("2026-08-10T00:00:00.000Z"),
      deliver: async (tokens) => deliveries.push(tokens),
    });

    pushNotifications.renew("ExponentPushToken[online-device]");
    pushNotifications.revoke("ExponentPushToken[online-device]");
    await pushNotifications.send({ title: "Agent finished", body: "Done" });

    expect(deliveries).toEqual([]);
  });

  test("per-device modes filter offline delivery, survive restart and honor principal revocation", async () => {
    const home = createTempDirSync("amble-notification-modes-", { cleanup: "manual" });
    homes.push(home);
    const deliveries: string[][] = [];
    const options = {
      logger: createLogger(),
      filePath: path.join(home, "push-tokens.json"),
      deliver: async (tokens: string[]) => {
        deliveries.push(tokens);
      },
    };
    const notifications = createPushNotifications(options);
    notifications.renew("mine", undefined, {
      mode: "mine",
      principalId: "owner",
      clientId: "phone",
    });
    notifications.renew("all", undefined, { mode: "all", principalId: "owner", clientId: "mac" });
    notifications.renew("off", undefined, {
      mode: "off",
      principalId: "owner",
      clientId: "tablet",
    });
    notifications.renew("other-principal", undefined, {
      mode: "mine",
      principalId: "someone-else",
      clientId: "phone",
    });
    const restarted = createPushNotifications(options);
    await restarted.send({ title: "Queued message finished" }, undefined, [
      { principalId: "owner", clientId: "phone", queued: true },
    ]);
    expect(deliveries.pop()).toEqual(["mine", "all"]);
    await restarted.send({ title: "Terminal finished" });
    expect(deliveries.pop()).toEqual(["all"]);
    // Mode changes apply even while the old token's lease is still fresh.
    restarted.renew("all", undefined, { mode: "off", principalId: "owner", clientId: "mac" });
    restarted.revokePrincipal("owner");
    await restarted.send({ title: "Agent needs permission" }, undefined, [
      { principalId: "owner", clientId: "phone" },
    ]);
    expect(deliveries).toEqual([]);
    const revoked = createPushNotifications(options);
    await revoked.send({ title: "Agent finished" }, undefined, [
      { principalId: "owner", clientId: "phone" },
    ]);
    expect(deliveries).toEqual([]);
  });

  test("workspace deadlines filter persisted push leases across restart and resume", async () => {
    const home = createTempDirSync("amble-workspace-mute-", { cleanup: "manual" });
    homes.push(home);
    let now = 1000;
    const deliveries: string[][] = [];
    const options = {
      logger: createLogger(),
      filePath: path.join(home, "push-tokens.json"),
      now: () => now,
      deliver: async (tokens: string[]) => {
        deliveries.push(tokens);
      },
    };
    const notifications = createPushNotifications(options);
    const identity = { mode: "all" as const, principalId: "owner", clientId: "phone" };
    notifications.renew("phone", undefined, {
      ...identity,
      workspaceNotificationMutes: { muted: 2000, off: null },
    });
    notifications.renew("other-device", undefined, { ...identity, clientId: "desktop" });
    const restarted = createPushNotifications(options);
    const payload = (workspaceId: string) => ({
      title: "Needs attention",
      body: "Done",
      data: { workspaceId },
    });
    await restarted.send(payload("muted"));
    expect(deliveries.pop()).toEqual(["other-device"]);
    await restarted.send(payload("unrelated"));
    expect(deliveries.pop()).toEqual(["phone", "other-device"]);
    now = 2000;
    await restarted.send(payload("muted"));
    expect(deliveries.pop()).toEqual(["phone", "other-device"]);
    await restarted.send(payload("off"));
    expect(deliveries.pop()).toEqual(["other-device"]);
    // A preference update must persist even though the existing lease is still fresh.
    restarted.renew("phone", undefined, { ...identity, workspaceNotificationMutes: {} });
    const resumed = createPushNotifications(options);
    await resumed.send(payload("off"));
    expect(deliveries.pop()).toEqual(["phone", "other-device"]);
    resumed.revokePrincipal("owner");
    await resumed.send(payload("off"));
    expect(deliveries).toEqual([]);
  });

  test("agent deadlines filter persisted push leases across restart and resume", async () => {
    const home = createTempDirSync("amble-agent-mute-", { cleanup: "manual" });
    homes.push(home);
    let now = 1000;
    const deliveries: string[][] = [];
    const options = {
      logger: createLogger(),
      filePath: path.join(home, "push-tokens.json"),
      now: () => now,
      deliver: async (tokens: string[]) => {
        deliveries.push(tokens);
      },
    };
    const notifications = createPushNotifications(options);
    const identity = { mode: "all" as const, principalId: "owner", clientId: "phone" };
    notifications.renew("phone", undefined, {
      ...identity,
      agentNotificationMutes: { muted: 2000, off: null },
    });
    notifications.renew("other-device", undefined, { ...identity, clientId: "desktop" });
    const restarted = createPushNotifications(options);
    const payload = (agentId: string) => ({
      title: "Needs attention",
      body: "Done",
      data: { agentId },
    });
    await restarted.send(payload("muted"));
    expect(deliveries.pop()).toEqual(["other-device"]);
    await restarted.send(payload("unrelated"));
    expect(deliveries.pop()).toEqual(["phone", "other-device"]);
    now = 2000;
    await restarted.send(payload("muted"));
    expect(deliveries.pop()).toEqual(["phone", "other-device"]);
    await restarted.send(payload("off"));
    expect(deliveries.pop()).toEqual(["other-device"]);
    // A preference update must persist even though the existing lease is still fresh.
    restarted.renew("phone", undefined, { ...identity, agentNotificationMutes: {} });
    const resumed = createPushNotifications(options);
    await resumed.send(payload("off"));
    expect(deliveries.pop()).toEqual(["phone", "other-device"]);
  });

  test("tokens registered without preferences retain legacy push filtering while explicit defaults apply new defaults", async () => {
    const home = createTempDirSync("paseo-push-notifications-", { cleanup: "manual" });
    homes.push(home);
    const deliveries: string[][] = [];
    const pushNotifications = createPushNotifications({
      logger: createLogger(),
      filePath: path.join(home, "push-tokens.json"),
      now: () => Date.parse("2026-08-10T00:00:00.000Z"),
      deliver: async (tokens) => deliveries.push(tokens),
    });

    pushNotifications.renew("ExponentPushToken[legacy-device]");
    pushNotifications.renew("ExponentPushToken[modern-device]", DEFAULT_NOTIFICATION_PREFERENCES);

    // Amble: legacy tokens keep finished and error pushes; modern defaults skip finished.
    await pushNotifications.send(
      { title: "Agent finished", body: "Done" },
      { kind: "agent", reason: "finished" },
    );
    expect(deliveries).toEqual([["ExponentPushToken[legacy-device]"]]);

    await pushNotifications.send(
      { title: "Agent needs attention", body: "Encountered an error." },
      { kind: "agent", reason: "error" },
    );
    expect(deliveries).toEqual([
      ["ExponentPushToken[legacy-device]"],
      ["ExponentPushToken[legacy-device]", "ExponentPushToken[modern-device]"],
    ]);
  });

  test("per-token filtering delivers to eligible tokens and skips ineligible ones in the same send call", async () => {
    const home = createTempDirSync("paseo-push-notifications-", { cleanup: "manual" });
    homes.push(home);
    const deliveries: string[][] = [];
    const pushNotifications = createPushNotifications({
      logger: createLogger(),
      filePath: path.join(home, "push-tokens.json"),
      now: () => Date.parse("2026-08-10T00:00:00.000Z"),
      deliver: async (tokens) => deliveries.push(tokens),
    });

    const phoneAPrefs: NotificationPreferences = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      events: {
        ...DEFAULT_NOTIFICATION_PREFERENCES.events,
        agentFinished: true,
      },
      plugins: {
        enabled: true,
        muted: ["muted-on-a"],
      },
    };
    const phoneBPrefs: NotificationPreferences = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      events: {
        ...DEFAULT_NOTIFICATION_PREFERENCES.events,
        agentFinished: false,
      },
      plugins: {
        enabled: true,
        muted: [],
      },
    };
    const phoneCPrefs: NotificationPreferences = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      enabled: false,
      hidePreviews: false,
      events: {
        agentPermission: true,
        agentError: true,
        agentFinished: true,
        terminalNeedsInput: true,
        terminalFinished: true,
      },
    };

    pushNotifications.renew("ExponentPushToken[phone-a]", phoneAPrefs);
    pushNotifications.renew("ExponentPushToken[phone-b]", phoneBPrefs);
    pushNotifications.renew("ExponentPushToken[phone-c]", phoneCPrefs);

    await pushNotifications.send(
      { title: "Agent finished", body: "Done" },
      { kind: "agent", reason: "finished" },
    );
    expect(deliveries).toEqual([["ExponentPushToken[phone-a]"]]);

    await pushNotifications.send(
      { title: "Plugin alert", body: "Check failed" },
      { kind: "plugin", pluginId: "muted-on-a" },
    );
    expect(deliveries).toEqual([["ExponentPushToken[phone-a]"], ["ExponentPushToken[phone-b]"]]);
  });
});

test("a device that hides previews gets no message text, command, path or approve buttons", async () => {
  const home = createTempDirSync("amble-push-hide-previews-", { cleanup: "manual" });
  const delivered: Array<{ tokens: string[]; payload: unknown }> = [];
  const notifications = createPushNotifications({
    logger: createLogger(),
    filePath: path.join(home, "tokens.json"),
    deliver: async (tokens, payload) => {
      delivered.push({ tokens, payload });
    },
  });
  const payload = {
    title: "Agent needs permission",
    body: "rm -rf /home/sam/project",
    categoryId: "agent-permission",
    data: {
      serverId: "host",
      workspaceId: "workspace",
      agentId: "agent",
      reason: "permission",
      permissionRequestId: "request",
      botName: "Payroll",
    },
  };
  try {
    notifications.renew("full", DEFAULT_NOTIFICATION_PREFERENCES);
    notifications.renew("hidden", { ...DEFAULT_NOTIFICATION_PREFERENCES, hidePreviews: true });

    await notifications.send(payload, { kind: "agent", reason: "permission" });

    expect(delivered).toEqual([
      { tokens: ["full"], payload },
      {
        tokens: ["hidden"],
        payload: {
          title: "Agent needs permission",
          body: "Open Amble to view.",
          data: {
            serverId: "host",
            workspaceId: "workspace",
            agentId: "agent",
            reason: "permission",
          },
        },
      },
    ]);
  } finally {
    notifications.dispose();
    removeTempDirSync(home);
  }
});
