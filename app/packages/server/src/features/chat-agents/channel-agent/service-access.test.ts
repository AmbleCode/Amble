import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { createChannelAgentService } from "./service.js";
import type {
  ChannelDelivery,
  ChannelExecution,
  ChannelPairingInbox,
  ChannelTransportFactory,
} from "./contracts.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const base: ChannelAgentConnectionConfig = {
  connectionId: "bot-1",
  platform: "matrix",
  provider: "claude",
  mode: "chat",
  projectId: null,
  allowedUserIds: ["@alice:x.org", "@peer:x.org"],
  allowedChannelIds: ["!room:x.org"],
  enabled: true,
  credentials: {
    platform: "matrix",
    homeserverUrl: "https://matrix.x.org",
    userId: "@amble:x.org",
    accessToken: "token",
  },
};
const admission = { assertCurrent: () => undefined };
let seq = 0;
function delivery(patch: Partial<ChannelDelivery["message"]> = {}): ChannelDelivery {
  seq += 1;
  return {
    message: {
      eventId: `event-${seq}`,
      platform: "matrix",
      workspaceId: "x.org",
      channelId: "!room:x.org",
      threadId: "matrix:!room:x.org",
      userId: "@alice:x.org",
      text: `Hello ${seq}`,
      occurredAt: new Date().toISOString(),
      ...patch,
    },
    reply: vi.fn(async () => undefined),
  };
}

let directory: string;
let execution: ChannelExecution;
let service: ReturnType<typeof createChannelAgentService>;
let receive: (value: ChannelDelivery) => Promise<void>;
let pairing: ChannelPairingInbox | undefined;
const diagnostics: string[] = [];
const factory: ChannelTransportFactory = (options) => {
  receive = options.onMessage;
  pairing = options.pairing;
  return {
    start: async () => undefined,
    stop: async () => undefined,
    status: () => ({ state: "online" }),
  };
};
beforeEach(() => {
  directory = createTempDirSync("amble-access-", { cleanup: "manual" });
  diagnostics.length = 0;
  execution = {
    authorize: vi.fn(async () => true),
    create: vi.fn(async () => ({ agentId: "agent-1", workspaceId: "workspace-1" })),
    run: vi.fn(async () => ({ status: "completed" as const, text: "Answer" })),
    cancel: vi.fn(async () => undefined),
  };
  service = createChannelAgentService({
    directory,
    execution,
    transportFactory: factory,
    onDiagnostic: (code) => diagnostics.push(code),
  });
});
afterEach(async () => {
  await service.dispose();
  removeTempDirSync(directory);
});
async function open(patch: Partial<ChannelAgentConnectionConfig>) {
  await service.start();
  return service.configure({ ...base, ...patch }, admission);
}

describe("pairing through the host", () => {
  it("issues a code only under pairing, and the owner's approval admits that sender", async () => {
    await open({ dmPolicy: "pairing", allowedChannelIds: [] });
    const reply = await pairing!.request({ userId: "@bob:x.org", channelId: "!dm:x.org" });
    const code = /code is ([A-Z2-9]{8})\./u.exec(reply ?? "")?.[1];
    expect(code).toBeDefined();
    expect(diagnostics).toContain("CHANNEL_PAIRING_CODE_ISSUED");
    // Asking again right away is silent (rate limit).
    expect(
      await pairing!.request({ userId: "@bob:x.org", channelId: "!dm:x.org" }),
    ).toBeUndefined();
    expect((await service.list())[0]!.pendingPairingCount).toBe(1);
    expect(service.pairingList("bot-1", admission).pending.map((p) => p.userId)).toEqual([
      "@bob:x.org",
    ]);

    const before = delivery({ userId: "@bob:x.org", channelId: "!dm:x.org", chatKind: "dm" });
    await receive(before);
    await service.idle();
    expect(execution.run).not.toHaveBeenCalled();

    expect(await service.pairingApprove("bot-1", code!, admission)).toEqual({
      outcome: "approved",
      userId: "@bob:x.org",
    });
    expect(diagnostics).toContain("CHANNEL_PAIRING_APPROVED");
    expect((await service.list())[0]!.allowedUserIds).toContain("@bob:x.org");
    expect((await service.list())[0]!.pendingPairingCount).toBe(0);

    const after = delivery({ userId: "@bob:x.org", channelId: "!dm:x.org", chatKind: "dm" });
    await receive(after);
    await service.idle();
    expect(execution.run).toHaveBeenCalledOnce();
    // A paired sender is still refused in a group that is not listed.
    const group = delivery({ userId: "@bob:x.org", channelId: "!other:x.org", chatKind: "group" });
    await receive(group);
    await service.idle();
    expect(execution.run).toHaveBeenCalledOnce();
  });

  it("offers nothing under allowlist and never writes the code to disk in clear", async () => {
    await open({});
    expect(
      await pairing!.request({ userId: "@bob:x.org", channelId: "!dm:x.org" }),
    ).toBeUndefined();
    await service.configure({ ...base, dmPolicy: "pairing" }, admission);
    const reply = await pairing!.request({ userId: "@bob:x.org", channelId: "!dm:x.org" });
    const code = /code is ([A-Z2-9]{8})\./u.exec(reply ?? "")![1]!;
    expect(readFileSync(path.join(directory, "pairing.json"), "utf8")).not.toContain(code);
    expect(readFileSync(path.join(directory, "connections.json"), "utf8")).not.toContain(code);
  });

  it("locks after five wrong codes and refuses the right one", async () => {
    await open({ dmPolicy: "pairing" });
    const reply = await pairing!.request({ userId: "@bob:x.org", channelId: "!dm:x.org" });
    const code = /code is ([A-Z2-9]{8})\./u.exec(reply ?? "")![1]!;
    for (let i = 0; i < 4; i++)
      expect((await service.pairingApprove("bot-1", "AAAAAAAA", admission)).outcome).toBe(
        "invalid",
      );
    expect((await service.pairingApprove("bot-1", "AAAAAAAA", admission)).outcome).toBe("locked");
    expect((await service.pairingApprove("bot-1", code, admission)).outcome).toBe("locked");
    expect((await service.list())[0]!.allowedUserIds).not.toContain("@bob:x.org");
  });

  it("clear drops pending requests", async () => {
    await open({ dmPolicy: "pairing" });
    await pairing!.request({ userId: "@bob:x.org", channelId: "!dm:x.org" });
    expect(service.pairingClear("bot-1", admission)).toBe(1);
    expect(service.pairingList("bot-1", admission).pending).toEqual([]);
  });
});

describe("DM and group policy through the host", () => {
  it("dmPolicy disabled drops a listed sender's DM but not a group message", async () => {
    await open({ dmPolicy: "disabled" });
    await receive(delivery({ chatKind: "dm" }));
    await service.idle();
    expect(execution.run).not.toHaveBeenCalled();
    await receive(delivery({ chatKind: "group" }));
    await service.idle();
    expect(execution.run).toHaveBeenCalledOnce();
  });
  it("groupPolicy disabled drops group messages and unknown kinds", async () => {
    await open({ groupPolicy: "disabled" });
    await receive(delivery({ chatKind: "group" }));
    await receive(delivery({}));
    await service.idle();
    expect(execution.run).not.toHaveBeenCalled();
    await receive(delivery({ chatKind: "dm", channelId: "!room:x.org" }));
    await service.idle();
    expect(execution.run).toHaveBeenCalledOnce();
  });
});

describe("host bot loop guard", () => {
  it("stops a marked bot after four hops, a human message starts a new chain, Matrix included", async () => {
    await open({ botUserIds: ["@peer:x.org"] });
    const peer = (text: string) => delivery({ userId: "@peer:x.org", text });
    for (const n of [1, 2, 3, 4]) await receive(peer(`ask ${n}`));
    await service.idle();
    expect(execution.run).toHaveBeenCalledTimes(4);
    await receive(peer("ask 5"));
    await service.idle();
    expect(execution.run).toHaveBeenCalledTimes(4);
    expect(diagnostics).toContain("CHANNEL_BOT_LOOP_GUARDED");
    await receive(delivery({ userId: "@alice:x.org", text: "human here" }));
    await service.idle();
    expect(execution.run).toHaveBeenCalledTimes(5);
    await receive(peer("ask 6"));
    await service.idle();
    expect(execution.run).toHaveBeenCalledTimes(6);
  });
  it("does not answer a bot's answer to the reply it was just sent", async () => {
    await open({ botUserIds: ["@peer:x.org"] });
    await receive(delivery({ userId: "@peer:x.org", text: "question" }));
    await service.idle();
    await receive(delivery({ userId: "@peer:x.org", text: "thanks, bye" }));
    await service.idle();
    expect(execution.run).toHaveBeenCalledOnce();
  });
  it("leaves unmarked senders alone", async () => {
    await open({});
    for (let i = 0; i < 6; i++) await receive(delivery({ text: `same ${i}` }));
    await service.idle();
    expect(execution.run).toHaveBeenCalledTimes(6);
  });
});
