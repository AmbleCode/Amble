import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { createSenderScheduleGuard } from "./index.js";

const CONNECTION = "connection-1";
const config = (allowedUserIds: string[]) =>
  ({
    connectionId: CONNECTION,
    platform: "telegram",
    allowedUserIds,
    allowedChannelIds: ["room"],
  }) as unknown as ChannelAgentConnectionConfig;
const chat = (id: string) => ({ id, labels: { "lyre.channel.connection": CONNECTION } });

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), "sender-schedules-"));
});
afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function host() {
  const agents: { id: string; labels?: Record<string, string> }[] = [
    chat("alice-chat"),
    chat("bob-chat"),
    { id: "alice-child", labels: { "paseo.parent-agent-id": "alice-chat" } },
    { id: "owner-agent" },
  ];
  const schedules: { id: string; status: string; target: { type: string; agentId?: string } }[] =
    [];
  const codes: string[] = [];
  let failPause = false;
  const service = {
    list: async () => schedules,
    pause: async (id: string) => {
      if (failPause) throw new Error("disk");
      schedules.find((entry) => entry.id === id)!.status = "paused";
    },
    createOrReplace: async (input: { id: string; agentId?: string }) => {
      schedules.push({
        id: input.id,
        status: "active",
        target: input.agentId ? { type: "agent", agentId: input.agentId } : { type: "new-agent" },
      });
      return { id: input.id };
    },
  };
  const open = () =>
    createSenderScheduleGuard({
      directory,
      schedules: service,
      agents: { listAll: async () => agents },
      onDiagnostic: (code) => codes.push(code),
    });
  return {
    agents,
    service,
    codes,
    open,
    status: (id: string) => schedules.find((entry) => entry.id === id)?.status,
    failPauses: (value: boolean) => {
      failPause = value;
    },
  };
}

async function seeded() {
  const test = host();
  const guard = test.open();
  await guard.conversation("alice-chat", { userId: "alice", channelId: "room" });
  await guard.conversation("bob-chat", { userId: "bob", channelId: "room" });
  const as = (agentId?: string) => guard.recording(test.service, agentId);
  await as("alice-chat").createOrReplace({ id: "alice-new-agent" });
  await as("alice-chat").createOrReplace({ id: "alice-heartbeat", agentId: "alice-chat" });
  await as("alice-child").createOrReplace({ id: "alice-child-made" });
  await as("bob-chat").createOrReplace({ id: "bob-made" });
  await as("owner-agent").createOrReplace({ id: "owner-made" });
  return { ...test, guard, as };
}

describe("schedules of a removed chat sender", () => {
  it("pauses the sender's own, heartbeat and sub-agent schedules and no one else's", async () => {
    const test = await seeded();
    await test.guard.changed(config(["alice", "bob"]), config(["bob"]));
    expect(test.status("alice-new-agent")).toBe("paused");
    expect(test.status("alice-heartbeat")).toBe("paused");
    expect(test.status("alice-child-made")).toBe("paused");
    expect(test.status("bob-made")).toBe("active");
    expect(test.status("owner-made")).toBe("active");
  });

  it("follows an agent started by one of the sender's scheduled runs", async () => {
    const test = await seeded();
    test.agents.push({ id: "run-agent", labels: { "paseo.schedule-id": "alice-new-agent" } });
    await test.as("run-agent").createOrReplace({ id: "made-by-run" });
    await test.guard.changed(config(["alice", "bob"]), config(["bob"]));
    expect(test.status("made-by-run")).toBe("paused");
  });

  it("pauses every conversation's schedules when the connection is removed", async () => {
    const test = await seeded();
    await test.guard.changed(config(["alice", "bob"]), null);
    expect(test.status("alice-new-agent")).toBe("paused");
    expect(test.status("bob-made")).toBe("paused");
    expect(test.status("owner-made")).toBe("active");
  });

  it("pauses nothing when a sender is only added", async () => {
    const test = await seeded();
    await test.guard.changed(config(["alice"]), config(["alice", "bob"]));
    expect(test.status("alice-new-agent")).toBe("active");
    expect(test.status("bob-made")).toBe("active");
  });

  it("treats a conversation with no recorded person as removed", async () => {
    const test = await seeded();
    test.agents.push(chat("older-chat"));
    await test.as("older-chat").createOrReplace({ id: "older-made" });
    await test.guard.changed(config(["alice", "bob"]), config(["bob"]));
    expect(test.status("older-made")).toBe("paused");
    expect(test.status("bob-made")).toBe("active");
  });

  it("finishes a failed removal after a restart", async () => {
    const test = await seeded();
    test.failPauses(true);
    await test.guard.changed(config(["alice", "bob"]), config(["bob"]));
    expect(test.status("alice-new-agent")).toBe("active");
    expect(test.codes).toContain("CHANNEL_SENDER_SCHEDULE_PAUSE_FAILED");
    test.failPauses(false);
    await test.open().resume();
    expect(test.status("alice-new-agent")).toBe("paused");
    expect(test.status("bob-made")).toBe("active");
  });

  it("leaves a schedule the owner resumed alone after the removal finished", async () => {
    const test = await seeded();
    await test.guard.changed(config(["alice", "bob"]), config(["bob"]));
    await test.service.list().then((all) => (all[0].status = "active"));
    await test.open().resume();
    expect(test.status("alice-new-agent")).toBe("active");
  });
});
