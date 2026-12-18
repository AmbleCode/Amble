import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type pino from "pino";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  createPushNotifications,
  pushDeviceKey,
  type PushNotificationCoordination,
} from "./index.js";
import { isActiveDeviceFirstKind } from "./active-device-first.js";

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

const HOME = () => mkdtempSync(path.join(tmpdir(), "amble-active-device-first-"));
const AGENT_PAYLOAD = {
  title: "Agent finished",
  body: "Done",
  data: { agentId: "agent-1" },
};
const FINISHED = { kind: "agent" as const, reason: "finished" as const };
const PERMISSION = { kind: "agent" as const, reason: "permission" as const };
const PHONE_A = pushDeviceKey("owner", "phone-a")!;
const PHONE_B = pushDeviceKey("owner", "phone-b")!;

describe("active device first", () => {
  const homes: string[] = [];
  const disposers: Array<() => void> = [];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
  });

  afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
    vi.useRealTimers();
  });

  function setup(coordination: PushNotificationCoordination = {}) {
    const home = HOME();
    homes.push(home);
    const deliveries: string[][] = [];
    const notifications = createPushNotifications({
      logger: createLogger(),
      filePath: path.join(home, "push-tokens.json"),
      now: () => Date.now(),
      deliver: async (tokens) => {
        deliveries.push(tokens);
      },
      isActiveDeviceFirstEnabled: () => true,
      listActiveDevices: () => new Set([PHONE_A]),
      isChatStillUnread: () => true,
      ...coordination,
    });
    disposers.push(() => notifications.dispose());
    notifications.renew("token-a", undefined, {
      principalId: "owner",
      clientId: "phone-a",
      mode: "all",
    });
    notifications.renew("token-b", undefined, {
      principalId: "owner",
      clientId: "phone-b",
      mode: "all",
    });
    return { notifications, deliveries };
  }

  test("off notifies every device immediately", async () => {
    const { notifications, deliveries } = setup({
      isActiveDeviceFirstEnabled: () => false,
    });
    await notifications.send(AGENT_PAYLOAD, FINISHED);
    expect(deliveries).toEqual([["token-a", "token-b"]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("the used device is notified now and the others after 90 seconds if unread", async () => {
    const { notifications, deliveries } = setup();
    await notifications.send(AGENT_PAYLOAD, FINISHED);
    expect(deliveries).toEqual([["token-a"]]);
    await vi.advanceTimersByTimeAsync(89_999);
    expect(deliveries).toEqual([["token-a"]]);
    await vi.advanceTimersByTimeAsync(1);
    expect(deliveries).toEqual([["token-a"], ["token-b"]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("permission requests and questions notify all devices at once", async () => {
    const { notifications, deliveries } = setup();
    await notifications.send({ ...AGENT_PAYLOAD, title: "Agent needs permission" }, PERMISSION);
    expect(deliveries).toEqual([["token-a", "token-b"]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("nobody is delayed when no device was recently used", async () => {
    const { notifications, deliveries } = setup({
      listActiveDevices: () => new Set(),
    });
    await notifications.send(AGENT_PAYLOAD, FINISHED);
    expect(deliveries).toEqual([["token-a", "token-b"]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("the in-app recipient is skipped and other devices still wait", async () => {
    const { notifications, deliveries } = setup();
    await notifications.send(AGENT_PAYLOAD, FINISHED, [], {
      alreadyNotifiedDevices: [PHONE_A],
    });
    expect(deliveries).toEqual([]);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(deliveries).toEqual([["token-b"]]);
  });

  test("a device used only through the in-app recipient delays push devices", async () => {
    const { notifications, deliveries } = setup({
      listActiveDevices: () => new Set([pushDeviceKey("owner", "desktop")!]),
    });
    await notifications.send(AGENT_PAYLOAD, FINISHED, [], {
      alreadyNotifiedDevices: [pushDeviceKey("owner", "desktop")!],
    });
    expect(deliveries).toEqual([]);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(deliveries).toEqual([["token-a", "token-b"]]);
  });

  test("the held delivery is dropped when the chat was read", async () => {
    const isChatStillUnread = vi.fn(() => false);
    const { notifications, deliveries } = setup({ isChatStillUnread });
    await notifications.send(AGENT_PAYLOAD, FINISHED);
    expect(deliveries).toEqual([["token-a"]]);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(isChatStillUnread).toHaveBeenCalledOnce();
    expect(deliveries).toEqual([["token-a"]]);
  });

  test("a held delivery is dropped when unread state cannot be checked", async () => {
    const { notifications, deliveries } = setup({
      isChatStillUnread: async () => {
        throw new Error("status unavailable");
      },
    });
    await notifications.send(AGENT_PAYLOAD, FINISHED);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(deliveries).toEqual([["token-a"]]);
  });

  test("a newer event for the same chat replaces the older held delivery", async () => {
    const { notifications, deliveries } = setup();
    await notifications.send(AGENT_PAYLOAD, FINISHED);
    await notifications.send({ ...AGENT_PAYLOAD, body: "Again" }, FINISHED);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(deliveries).toEqual([["token-a"], ["token-a"], ["token-b"]]);
  });

  test("revoked tokens are not notified when the hold fires", async () => {
    const { notifications, deliveries } = setup();
    await notifications.send(AGENT_PAYLOAD, FINISHED);
    notifications.revoke("token-b");
    await vi.advanceTimersByTimeAsync(90_000);
    expect(deliveries).toEqual([["token-a"]]);
  });

  test("dispose cancels pending handoffs", async () => {
    const { notifications, deliveries } = setup();
    await notifications.send(AGENT_PAYLOAD, FINISHED);
    notifications.dispose();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(deliveries).toEqual([["token-a"]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("builds owner device keys and splits only routine outcomes", () => {
    expect(pushDeviceKey("owner", "phone")).toBe("owner\u0000phone");
    expect(pushDeviceKey(undefined, "phone")).toBe("owner\u0000phone");
    expect(pushDeviceKey("owner", undefined)).toBeNull();
    expect(isActiveDeviceFirstKind(FINISHED)).toBe(true);
    expect(isActiveDeviceFirstKind({ kind: "agent", reason: "error" })).toBe(true);
    expect(isActiveDeviceFirstKind(PERMISSION)).toBe(false);
    expect(isActiveDeviceFirstKind({ kind: "terminal", reason: "finished" })).toBe(false);
    expect(isActiveDeviceFirstKind(undefined)).toBe(false);
    expect(PHONE_B).toBe("owner\u0000phone-b");
  });
});
