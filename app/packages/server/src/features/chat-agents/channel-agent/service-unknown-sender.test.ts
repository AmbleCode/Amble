import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { createChannelAgentService } from "./service.js";
import type {
  ChannelExecution,
  ChannelPairingInbox,
  ChannelTransportFactory,
} from "./contracts.js";
import { createUnknownSenderMemory, unknownSenderNotice } from "./unknown-sender.js";

const base: ChannelAgentConnectionConfig = {
  connectionId: "bot-1",
  platform: "matrix",
  provider: "claude",
  mode: "chat",
  projectId: null,
  allowedUserIds: ["@alice:x.org"],
  allowedChannelIds: ["!room:x.org", "!home:x.org"],
  homeChannelIds: ["!home:x.org"],
  enabled: true,
  credentials: {
    platform: "matrix",
    homeserverUrl: "https://matrix.x.org",
    userId: "@amble:x.org",
    accessToken: "token",
  },
};
const admission = { assertCurrent: () => undefined };

let directory: string;
let service: ReturnType<typeof createChannelAgentService>;
let pairing: ChannelPairingInbox | undefined;
let notify: ReturnType<typeof vi.fn>;
const diagnostics: string[] = [];
const factory: ChannelTransportFactory = (options) => {
  pairing = options.pairing;
  return {
    start: async () => undefined,
    stop: async () => undefined,
    status: () => ({ state: "online" }),
    notify: notify as never,
  };
};
const execution: ChannelExecution = {
  authorize: async () => true,
  create: async () => ({ agentId: "a", workspaceId: "w" }),
  run: async () => ({ status: "completed", text: "ok" }),
  cancel: async () => undefined,
};
beforeEach(() => {
  directory = mkdtempSync(path.join(os.tmpdir(), "amble-unknown-"));
  diagnostics.length = 0;
  notify = vi.fn(async () => undefined);
  service = createChannelAgentService({
    directory,
    execution,
    transportFactory: factory,
    onDiagnostic: (code) => diagnostics.push(code),
  });
});
afterEach(async () => {
  await service.dispose();
  rmSync(directory, { recursive: true, force: true });
});
async function open(patch: Partial<ChannelAgentConnectionConfig> = {}) {
  await service.start();
  return service.configure({ ...base, ...patch }, admission);
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

describe("unknown-sender owner warning ", () => {
  it("warns the home channel once per sender and never answers the stranger", async () => {
    await open();
    pairing!.ignored!({ userId: "@mallory:x.org", channelId: "!dm:x.org" });
    pairing!.ignored!({ userId: "@mallory:x.org", channelId: "!dm:x.org" });
    await settle();
    expect(notify).toHaveBeenCalledOnce();
    const [target, text] = notify.mock.calls[0]!;
    expect(target).toEqual({ channelId: "!home:x.org" });
    expect(text).toContain("Matrix");
    // The id is shown with the mention sigil broken so it cannot ping.
    expect(text).toContain("@\u200bmallory:x.org");
    expect(diagnostics.filter((c) => c === "CHANNEL_UNKNOWN_SENDER_IGNORED")).toHaveLength(2);
    expect(diagnostics).toContain("CHANNEL_UNKNOWN_SENDER_NOTICE_SENT");
    // A second stranger is a new notice.
    pairing!.ignored!({ userId: "@eve:x.org", channelId: "!dm2:x.org" });
    await settle();
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("stays silent for listed senders, under pairing, and without a home channel", async () => {
    await open();
    pairing!.ignored!({ userId: "@alice:x.org", channelId: "!dm:x.org" });
    await settle();
    expect(notify).not.toHaveBeenCalled();

    await service.configure({ ...base, dmPolicy: "pairing" }, admission);
    pairing!.ignored!({ userId: "@bob:x.org", channelId: "!dm:x.org" });
    await settle();
    expect(notify).not.toHaveBeenCalled();

    await service.configure({ ...base, homeChannelIds: [] }, admission);
    pairing!.ignored!({ userId: "@carol:x.org", channelId: "!dm:x.org" });
    await settle();
    expect(notify).not.toHaveBeenCalled();
    expect(diagnostics).toContain("CHANNEL_UNKNOWN_SENDER_IGNORED");
  });

  it("never posts into the stranger's own chat, and reports a failed send", async () => {
    await open();
    pairing!.ignored!({ userId: "@mallory:x.org", channelId: "!home:x.org" });
    await settle();
    expect(notify).not.toHaveBeenCalled();
    notify.mockRejectedValueOnce(new Error("down"));
    pairing!.ignored!({ userId: "@eve:x.org", channelId: "!dm:x.org" });
    await settle();
    expect(diagnostics).toContain("CHANNEL_UNKNOWN_SENDER_NOTICE_FAILED");
  });
});

describe("unknown-sender memory", () => {
  it("is bounded and forgets the oldest sender first", () => {
    const memory = createUnknownSenderMemory(2);
    expect(memory.firstTime("c", "a")).toBe(true);
    expect(memory.firstTime("c", "b")).toBe(true);
    expect(memory.firstTime("c", "c")).toBe(true);
    expect(memory.firstTime("c", "b")).toBe(false);
    expect(memory.firstTime("c", "a")).toBe(true);
  });
  it("breaks link and mention sigils in the shown id", () => {
    expect(unknownSenderNotice("discord", "<@123>")).toContain("<\u200b@\u200b123>\u200b");
  });
});
