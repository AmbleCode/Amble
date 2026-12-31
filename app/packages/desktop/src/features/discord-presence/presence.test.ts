import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDiscordPresence } from "./presence.js";
import { DEFAULT_DISCORD_PRESENCE_SETTINGS } from "./settings.js";

const applicationId = "123456789012345678";
const enabled = { enabled: true, shareAgentCount: false };
const cleanups: Array<() => Promise<void>> = [];

function testEndpoint(): string {
  const id = randomUUID();
  return process.platform === "win32"
    ? `\\\\?\\pipe\\amble-discord-test-${id}`
    : path.join(tmpdir(), `ad-${id.slice(0, 12)}.sock`);
}

function frame(opcode: number, payload?: object): Buffer {
  const body = payload ? Buffer.from(JSON.stringify(payload)) : Buffer.alloc(0);
  const header = Buffer.alloc(8);
  header.writeUInt32LE(opcode, 0);
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

async function fakeDiscord(options: { rejectActivity?: boolean; ignoreClear?: boolean } = {}) {
  const endpoint = testEndpoint();
  const sockets = new Set<Socket>();
  const requests: Array<{ opcode: number; payload: Record<string, unknown> }> = [];
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    let buffer: Buffer = Buffer.alloc(0);
    socket.on("data", (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 8) {
        const end = 8 + buffer.readUInt32LE(4);
        if (buffer.length < end) return;
        const opcode = buffer.readUInt32LE(0);
        const payload = end === 8 ? {} : JSON.parse(buffer.subarray(8, end).toString("utf8"));
        buffer = buffer.subarray(end);
        requests.push({ opcode, payload });
        if (opcode === 0) {
          const ready = frame(1, { cmd: "DISPATCH", evt: "READY", data: { user: "private" } });
          socket.write(ready.subarray(0, 5));
          void delay(5).then(() => socket.write(Buffer.concat([ready.subarray(5), frame(3)])));
        } else if (opcode === 1) {
          if (options.ignoreClear && !payload.args.activity) continue;
          socket.write(
            frame(1, {
              cmd: payload.cmd,
              nonce: payload.nonce,
              evt: options.rejectActivity ? "ERROR" : null,
            }),
          );
        }
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(endpoint, resolve);
  });
  cleanups.push(async () => {
    for (const socket of sockets) socket.destroy();
    const closed = once(server, "close");
    server.close();
    await closed;
  });
  return {
    endpoint,
    requests,
    disconnect: () => {
      for (const socket of sockets) socket.destroy();
    },
    activities: () =>
      requests.filter(({ opcode }) => opcode === 1).map(({ payload }) => payload.args),
  };
}

function makePresence(overrides: Partial<Parameters<typeof createDiscordPresence>[0]> = {}) {
  const countRunningAgents = vi.fn(async () => 3);
  const presence = createDiscordPresence({ applicationId, countRunningAgents, ...overrides });
  cleanups.push(presence.stop);
  return { presence, countRunningAgents };
}

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

describe("Discord presence over local IPC", () => {
  it("does not look for Discord when disabled or missing an application ID", async () => {
    const paths = vi.fn(() => []);
    const normal = makePresence({ paths });
    const unconfigured = makePresence({ applicationId: "", paths });
    normal.presence.update(DEFAULT_DISCORD_PRESENCE_SETTINGS);
    unconfigured.presence.update(enabled);
    await delay(20);
    await Promise.all([normal.presence.stop(), unconfigured.presence.stop()]);
    expect(paths).not.toHaveBeenCalled();
  });

  it("publishes only fixed activity and elapsed time by default, and clears on opt-out", async () => {
    const discord = await fakeDiscord();
    const { presence, countRunningAgents } = makePresence({
      paths: () => [testEndpoint(), discord.endpoint],
    });
    const now = Math.floor(Date.now() / 1_000);
    presence.update(enabled);
    await vi.waitFor(() => expect(discord.activities()).toHaveLength(1));
    expect(discord.requests[0]).toEqual({ opcode: 0, payload: { v: 1, client_id: applicationId } });
    expect(discord.requests).toContainEqual({ opcode: 4, payload: {} });
    const start = (discord.activities()[0] as { activity: { timestamps: { start: number } } })
      .activity.timestamps.start;
    expect(start).toBeGreaterThanOrEqual(now);
    expect(start).toBeLessThanOrEqual(Math.floor(Date.now() / 1_000));
    expect(discord.activities()).toEqual([
      {
        pid: process.pid,
        activity: { type: 0, details: "Using Amble", timestamps: { start } },
      },
    ]);
    expect(countRunningAgents).not.toHaveBeenCalled();

    presence.update(DEFAULT_DISCORD_PRESENCE_SETTINGS);
    await vi.waitFor(() => expect(discord.activities()[1]).toEqual({ pid: process.pid }));
  });

  it("adds the opt-in count, coalesces changes, and stops sharing the count when asked", async () => {
    const discord = await fakeDiscord();
    let count = 1;
    const { presence } = makePresence({
      paths: () => [discord.endpoint],
      updateIntervalMs: 120,
      countRunningAgents: async () => count,
    });
    presence.update({ ...enabled, shareAgentCount: true });
    await vi.waitFor(
      () =>
        expect(discord.activities()[0]).toMatchObject({
          activity: { details: "Using Amble", state: "1 agent running" },
        }),
      { interval: 5 },
    );
    count = 2;
    count = 0;
    expect(discord.activities()).toHaveLength(1);
    await vi.waitFor(() =>
      expect(discord.activities()[1]).toMatchObject({
        activity: { state: "0 agents running" },
      }),
    );
    await delay(150);
    expect(discord.activities()).toHaveLength(2);

    presence.update(enabled);
    await vi.waitFor(() => expect(discord.activities()).toHaveLength(3));
    expect(discord.activities()[2]).toEqual({
      pid: process.pid,
      activity: { type: 0, details: "Using Amble", timestamps: { start: expect.any(Number) } },
    });
  });

  it("reconnects after Discord closes and preserves the timestamp", async () => {
    const discord = await fakeDiscord();
    const { presence } = makePresence({
      paths: () => [discord.endpoint],
      retryDelaysMs: [10],
    });
    presence.update(enabled);
    await vi.waitFor(() => expect(discord.activities()).toHaveLength(1));
    discord.disconnect();
    await vi.waitFor(() => expect(discord.activities()).toHaveLength(2));
    expect(discord.activities()[1]).toEqual(discord.activities()[0]);
  });

  it("stops retrying after the bounded budget when Discord is absent", async () => {
    const endpoint = testEndpoint();
    const paths = vi.fn(() => [endpoint]);
    const { presence } = makePresence({ paths, retryDelaysMs: [5, 10] });
    presence.update(enabled);
    await vi.waitFor(() => expect(paths).toHaveBeenCalledTimes(3));
    await delay(40);
    expect(paths).toHaveBeenCalledTimes(3);
  });

  it("stays quiet when Discord rejects activity and does not attempt OAuth", async () => {
    const discord = await fakeDiscord({ rejectActivity: true });
    const { presence } = makePresence({ paths: () => [discord.endpoint], retryDelaysMs: [] });
    presence.update(enabled);
    await vi.waitFor(() => expect(discord.activities()).toHaveLength(2));
    expect(
      discord.requests.filter(({ opcode }) => opcode === 1).map(({ payload }) => payload.cmd),
    ).toEqual(["SET_ACTIVITY", "SET_ACTIVITY"]);
  });

  it("waits for a bounded clear on quit even if Discord does not acknowledge it", async () => {
    const discord = await fakeDiscord({ ignoreClear: true });
    const { presence } = makePresence({ paths: () => [discord.endpoint] });
    presence.update(enabled);
    await vi.waitFor(() => expect(discord.activities()).toHaveLength(1));
    await presence.stop();
    expect(discord.activities()[1]).toEqual({ pid: process.pid });
  });
});
