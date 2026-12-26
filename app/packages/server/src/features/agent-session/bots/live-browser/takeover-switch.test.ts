import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import type { LiveBrowserAccess } from "./contracts.js";
import { createBotsLiveBrowserWiring } from "./wiring.js";

const homes: string[] = [];
afterEach(async () => {
  await Promise.all(homes.splice(0).map(removeTempDir));
});

async function home() {
  const directory = await createTempDir("takeover-switch-");
  homes.push(directory);
  return directory;
}

function computer(paseoHome: string, beforeTake?: () => Promise<void>) {
  return createBotsLiveBrowserWiring({
    paseoHome,
    broker: {
      execute: async () => ({ ok: false }) as never,
      getRegisteredClientCount: () => 0,
      supportsCommand: () => false,
    },
    audit: { startRun: async () => beforeTake?.() },
    isBotAgent: async () => true,
    grant: async () => ({ browserId: "tab", workspaceId: "workspace", active: true }),
    initiator: () => ({ kind: "person", sourceId: "owner" }),
    announce: async () => undefined,
  });
}

function device(remote: boolean, overrides: Partial<LiveBrowserAccess> = {}): LiveBrowserAccess {
  return {
    principalId: "owner",
    ownerAllowed: () => true,
    fromOtherDevice: () => remote,
    supportsTakeoverSwitch: () => true,
    manageTakeoverAccess: () => true,
    ...overrides,
  };
}

const here = device(false);
const elsewhere = device(true);
const bot = { botId: "agent" };

describe("the switch for take-over from other devices", () => {
  it("is on until the owner turns it off, and stays off after a restart", async () => {
    const paseoHome = await home();
    const { host } = computer(paseoHome);
    const read = { action: "takeover_access", ...bot };
    await expect(host.request(elsewhere, read, "laptop")).resolves.toMatchObject({
      takeoverAllowed: true,
    });
    await host.request(here, { action: "set_takeover_access", ...bot, allowed: false }, "pc");
    const restarted = computer(paseoHome).host;
    await expect(restarted.request(here, read, "pc")).resolves.toMatchObject({
      takeoverAllowed: false,
    });
    await expect(
      restarted.request(elsewhere, { action: "take", ...bot }, "laptop"),
    ).rejects.toThrow("BOT_LIVE_TAKEOVER_OFF");
  });

  it("ends a take-over another device has, at once, and leaves this computer's alone", async () => {
    const { host, control } = computer(await home());
    const off = { action: "set_takeover_access", ...bot, allowed: false };
    const take = { action: "take", ...bot };

    await host.request(elsewhere, take, "laptop");
    expect(control.get("agent").holder).toBe("human");
    await host.request(here, off, "pc");
    expect(control.get("agent")).toMatchObject({ holder: "bot", recoveryRequired: true });
    await expect(host.request(elsewhere, take, "laptop")).rejects.toThrow("BOT_LIVE_TAKEOVER_OFF");
    await expect(
      host.request(elsewhere, { action: "state", ...bot }, "laptop"),
    ).resolves.toMatchObject({ takeoverOff: true });

    const local = await host.request(here, take, "pc");
    expect(local).toMatchObject({ heldByYou: true });
    expect(local.takeoverOff).toBeUndefined();
    await host.request(here, off, "pc");
    expect(control.get("agent").holder).toBe("human");
  });

  it("is refused to anyone but the owner, and to a client that does not know it", async () => {
    const { host } = computer(await home());
    const off = { action: "set_takeover_access", ...bot, allowed: false };
    await expect(
      host.request(device(true, { ownerAllowed: () => false }), off, "guest"),
    ).rejects.toThrow("BOT_LIVE_DENIED");
    await expect(
      host.request(device(false, { manageTakeoverAccess: () => false }), off, "cli"),
    ).rejects.toThrow("BOT_LIVE_DENIED");
    await expect(
      host.request(device(true, { supportsTakeoverSwitch: () => false }), off, "old"),
    ).rejects.toThrow("BOT_LIVE_INVALID");
  });

  it("follows the connection that currently holds the browser, even for the same owner", async () => {
    const { host, control } = computer(await home());
    const take = { action: "take", ...bot };
    const off = { action: "set_takeover_access", ...bot, allowed: false };
    await host.request(elsewhere, take, "laptop");
    await host.request(here, take, "pc");
    await host.closeSession("laptop");
    await host.request(here, off, "pc");
    expect(control.holdsSession("agent", "pc")).toBe(true);

    await host.request(here, { ...off, allowed: true }, "pc");
    await host.request(elsewhere, take, "laptop");
    await host.request(here, off, "pc");
    expect(control.get("agent").holder).toBe("bot");
  });

  it("blocks a remote take already waiting on its audit write when the owner turns access off", async () => {
    const started = Promise.withResolvers<void>();
    const audited = Promise.withResolvers<void>();
    const { host, control } = computer(await home(), () => {
      started.resolve();
      return audited.promise;
    });
    const taking = host.request(elsewhere, { action: "take", ...bot }, "laptop");
    const refused = expect(taking).rejects.toThrow("BOT_LIVE_TAKEOVER_OFF");
    await started.promise;
    try {
      await host.request(here, { action: "set_takeover_access", ...bot, allowed: false }, "pc");
    } finally {
      audited.resolve();
    }
    await refused;
    expect(control.get("agent").holder).toBe("bot");
  });

  it("refuses an older client on another device without sending it a key it would reject", async () => {
    const { host } = computer(await home());
    await host.request(here, { action: "set_takeover_access", ...bot, allowed: false }, "pc");
    const old = device(true, { supportsTakeoverSwitch: () => false });
    const state = await host.request(old, { action: "state", ...bot }, "old");
    expect(state).not.toHaveProperty("takeoverOff");
    await expect(host.request(old, { action: "take", ...bot }, "old")).rejects.toThrow(
      "BOT_LIVE_TAKEOVER_OFF",
    );
  });

  it("counts a saved file it cannot read as off", async () => {
    const paseoHome = await home();
    const directory = path.join(paseoHome, "bot", "live-browser");
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "takeover-access.json"), "{");
    await expect(
      computer(paseoHome).host.request(elsewhere, { action: "take", ...bot }, "laptop"),
    ).rejects.toThrow("BOT_LIVE_TAKEOVER_OFF");
  });
});
