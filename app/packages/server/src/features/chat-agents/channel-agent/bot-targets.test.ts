import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { createChannelAgentService } from "./service.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const bot = { agentId: "agent-1", dotId: "dot-1" };
const config: ChannelAgentConnectionConfig = {
  connectionId: "to-bot",
  platform: "telegram",
  provider: "claude",
  mode: "chat",
  projectId: null,
  allowedUserIds: ["person"],
  allowedChannelIds: ["channel"],
  enabled: true,
  credentials: { platform: "telegram", botToken: "123:synthetic" },
  bot,
};
const management = { assertCurrent: () => undefined };

describe("saving a connection that names a Bot", () => {
  let directory: string;
  const services: ReturnType<typeof createChannelAgentService>[] = [];
  const saved = (name: string) => JSON.parse(readFileSync(path.join(directory, name), "utf8"));
  function open() {
    const service = createChannelAgentService({
      directory,
      transportFactory: () => ({
        start: async () => undefined,
        stop: async () => undefined,
        status: () => ({ state: "online" }),
      }),
      execution: {
        authorize: async () => true,
        create: async () => ({ agentId: "agent-1", workspaceId: "ws" }),
        run: async () => ({ status: "completed", text: "ok" }),
        cancel: async () => undefined,
      },
    });
    services.push(service);
    return service;
  }
  beforeEach(() => {
    directory = createTempDirSync("amble-channel-bot-", { cleanup: "manual" });
  });
  afterEach(async () => {
    for (const service of services.splice(0)) await service.dispose();
    removeTempDirSync(directory);
  });

  it("keeps the shared list readable by an older host, with the Bot connection off", async () => {
    const service = open();
    await service.start();
    await service.configure(config, management);
    const [stored] = saved("connections.json").connections;
    expect(stored.config).not.toHaveProperty("bot");
    expect(stored.config.enabled).toBe(false);
    expect(saved("bot-targets.json").targets).toEqual([
      { connectionId: "to-bot", revision: stored.revision, enabled: true, bot },
    ]);
  });

  it("restores the Bot and its enabled state after a restart", async () => {
    const first = open();
    await first.start();
    await first.configure(config, management);
    await first.dispose();
    const again = open();
    expect(await again.list()).toMatchObject([{ connectionId: "to-bot", enabled: true, bot }]);
  });

  it("leaves the connection off when another host has since changed it", async () => {
    const first = open();
    await first.start();
    await first.configure(config, management);
    await first.dispose();
    const list = saved("connections.json");
    list.connections[0].revision = "22222222-2222-4222-a222-222222222222";
    writeFileSync(path.join(directory, "connections.json"), JSON.stringify(list));
    const [status] = await open().list();
    expect(status).toMatchObject({ enabled: false, state: "disabled" });
    expect(status).not.toHaveProperty("bot");
  });

  it("leaves the connection off when the Bot file cannot be read", async () => {
    const first = open();
    await first.start();
    await first.configure(config, management);
    await first.dispose();
    writeFileSync(path.join(directory, "bot-targets.json"), "not json");
    const [status] = await open().list();
    expect(status).toMatchObject({ enabled: false, state: "disabled" });
    expect(status).not.toHaveProperty("bot");
  });

  it("forgets the Bot once the connection stops naming one", async () => {
    const service = open();
    await service.start();
    await service.configure(config, management);
    const { bot: _, ...general } = config;
    await service.configure(general, management);
    expect(saved("bot-targets.json").targets).toEqual([]);
    expect(saved("connections.json").connections[0].config.enabled).toBe(true);
  });

  it("writes no Bot file for connections that never named one", async () => {
    const service = open();
    await service.start();
    const { bot: _, ...general } = config;
    await service.configure(general, management);
    expect(existsSync(path.join(directory, "bot-targets.json"))).toBe(false);
  });
});
