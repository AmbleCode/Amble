import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import {
  createChannelAgentService,
  type ChannelExecution,
} from "../../../features/chat-agents/channel-agent/index.js";
import { Session } from "../../session.js";
import { SessionAuthorization } from "../../authorization/index.js";
import type { SessionInboundMessage } from "../../messages.js";
import { SessionDelivery } from "../owned-subscriptions/index.js";
import { createChannelAgentSessionHandler } from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const config: ChannelAgentConnectionConfig = {
  connectionId: "bot-1",
  platform: "telegram",
  provider: "claude",
  mode: "chat",
  projectId: null,
  allowedUserIds: ["user-1"],
  allowedChannelIds: ["channel-1"],
  enabled: true,
  credentials: { platform: "telegram", botToken: "123:synthetic-original" },
};
const replacement: ChannelAgentConnectionConfig = {
  ...config,
  allowedUserIds: ["user-2"],
  credentials: { platform: "telegram", botToken: "123:synthetic-replacement" },
};
function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});
async function fixture() {
  const directory = createTempDirSync("amble-channel-management-", { cleanup: "manual" });
  let allowed = true;
  const emit = vi.fn();
  const delivery = new SessionDelivery(emit);
  const source = {};
  const session = Object.assign(Object.create(Session.prototype) as Session, {
    isCleanedUp: false,
    isRemote: true,
    viewerDesktop: false,
    developerPolicy: undefined,
    principalId: "owner-A",
    authorization: new SessionAuthorization(["daemon.manage"]),
    revalidatePrincipal: () => ({ permissions: allowed ? ["daemon.manage"] : [] }),
    delivery,
  });
  const execution: ChannelExecution = {
    authorize: vi.fn(async () => true),
    create: vi.fn(),
    run: vi.fn(),
    cancel: vi.fn(),
  };
  const start = vi.fn(async () => undefined),
    stop = vi.fn(async () => undefined);
  let failed = false;
  const factory = vi.fn(() => ({
    start,
    stop,
    status: () => ({ state: failed ? ("failed" as const) : ("online" as const) }),
  }));
  const service = createChannelAgentService({ directory, execution, transportFactory: factory });
  const handler = createChannelAgentSessionHandler({
    service,
    emit,
    active: () => !session["isCleanedUp"],
    captureManagement: () => session["captureChannelManagement"](),
  });
  const dispatch = (message: SessionInboundMessage) =>
    delivery.request(source, message, () => handler(message)!);
  let requestId = 0;
  const configure = (connection = config) =>
    dispatch({
      type: "channel.agent.connections.configure.request",
      requestId: `configure-${++requestId}`,
      connection,
    });
  const remove = () =>
    dispatch({
      type: "channel.agent.connections.remove.request",
      requestId: `remove-${++requestId}`,
      connectionId: config.connectionId,
    });
  const snapshot = () => readFileSync(path.join(directory, "connections.json"), "utf8");
  cleanups.push(async () => {
    await service.dispose();
    await delivery.close();
    removeTempDirSync(directory);
  });
  await service.start();
  await configure();
  start.mockClear();
  stop.mockClear();
  factory.mockClear();
  emit.mockClear();
  return {
    service,
    session,
    execution,
    factory,
    start,
    stop,
    emit,
    delivery,
    source,
    dispatch,
    configure,
    remove,
    snapshot,
    revoke: () => {
      allowed = false;
    },
    failTransport: () => {
      failed = true;
    },
  };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
function revoke(f: Fixture, change: string) {
  switch (change) {
    case "disconnect":
      return f.delivery.detach(f.source);
    case "permission":
      f.revoke();
      break;
    case "cleanup":
      Object.assign(f.session, { isCleanedUp: true });
      break;
    case "principal":
      Object.assign(f.session, { principalId: "owner-B" });
      break;
    case "missing-principal":
      Object.assign(f.session, { principalId: undefined });
      break;
    case "missing-lookup":
      Object.assign(f.session, { revalidatePrincipal: undefined });
      break;
    case "developer":
      Object.assign(f.session, { developerPolicy: {} });
      break;
    case "viewer":
      Object.assign(f.session, { viewerDesktop: true });
      break;
    default:
      throw new Error("Unknown synthetic revocation");
  }
}
it.each([
  "disconnect",
  "permission",
  "cleanup",
  "principal",
  "missing-principal",
  "missing-lookup",
  "developer",
  "viewer",
])(
  "actual Session authority prevents credential/grant/transport mutation after %s during authorization",
  async (change) => {
    const f = await fixture(),
      entered = gate(),
      release = gate();
    const before = f.snapshot();
    vi.mocked(f.execution.authorize).mockImplementationOnce(async () => {
      entered.resolve();
      await release.promise;
      return true;
    });
    const pending = f.configure(replacement);
    const rejected = expect(pending).rejects.toThrow("CHANNEL_MANAGEMENT_REVOKED");
    await entered.promise;
    await revoke(f, change);
    release.resolve();
    await rejected;
    expect(f.snapshot()).toBe(before);
    expect(f.factory).not.toHaveBeenCalled();
    expect(f.start).not.toHaveBeenCalled();
    expect(f.stop).not.toHaveBeenCalled();
    expect(f.execution.create).not.toHaveBeenCalled();
    expect(f.execution.run).not.toHaveBeenCalled();
    expect(f.emit).not.toHaveBeenCalled();
  },
);
it.each(["remove", "disabled-configure"])(
  "revoked queued %s cannot mutate durable state",
  async (operation) => {
    const f = await fixture(),
      entered = gate(),
      release = gate();
    const before = f.snapshot();
    vi.mocked(f.execution.authorize).mockImplementationOnce(async () => {
      entered.resolve();
      await release.promise;
      return true;
    });
    const held = f.configure({
      ...config,
      connectionId: "bot-2",
      credentials: { platform: "telegram", botToken: "456:synthetic" },
    });
    const heldRejected = expect(held).rejects.toThrow("CHANNEL_MANAGEMENT_REVOKED");
    await entered.promise;
    const queued =
      operation === "remove" ? f.remove() : f.configure({ ...replacement, enabled: false });
    const queuedRejected = expect(queued).rejects.toThrow("CHANNEL_MANAGEMENT_REVOKED");
    f.revoke();
    release.resolve();
    await Promise.all([heldRejected, queuedRejected]);
    expect(f.snapshot()).toBe(before);
    expect(f.factory).not.toHaveBeenCalled();
    expect(f.stop).not.toHaveBeenCalled();
    expect(f.start).not.toHaveBeenCalled();
  },
);
it.each(["remove", "configure"])(
  "stale queued %s cannot overwrite a newer binding; a later reviewed request can",
  async (operation) => {
    const f = await fixture(),
      entered = gate(),
      release = gate();
    vi.mocked(f.execution.authorize).mockImplementationOnce(async () => {
      entered.resolve();
      await release.promise;
      return true;
    });
    const held = f.configure(replacement);
    await entered.promise;
    const queued = operation === "remove" ? f.remove() : f.configure({ ...config, enabled: false });
    const rejected = expect(queued).rejects.toThrow("CHANNEL_CONNECTION_CHANGED");
    release.resolve();
    await held;
    await rejected;
    const saved = f.snapshot();
    expect(saved).toContain("synthetic-replacement");
    expect(saved).not.toContain("synthetic-original");
    expect((await f.service.list())[0]!.allowedUserIds).toEqual(["user-2"]);
    expect(f.factory).toHaveBeenCalledOnce();
    expect(f.start).toHaveBeenCalledOnce();
    expect(f.stop).toHaveBeenCalledOnce();
    if (operation === "remove") {
      await f.remove();
      expect(await f.service.list()).toEqual([]);
    } else {
      await f.configure({ ...config, enabled: false });
      expect((await f.service.list())[0]!.enabled).toBe(false);
    }
  },
);
it.each(["retry", "replacement"])(
  "revocation during %s teardown prevents a later launch",
  async (operation) => {
    const f = await fixture(),
      entered = gate(),
      release = gate();
    f.failTransport();
    const before = f.snapshot();
    f.stop.mockImplementationOnce(async () => {
      entered.resolve();
      await release.promise;
    });
    const pending = f.configure(operation === "retry" ? config : replacement);
    const rejected = expect(pending).rejects.toThrow("CHANNEL_MANAGEMENT_REVOKED");
    await entered.promise;
    f.revoke();
    release.resolve();
    await rejected;
    expect(f.factory).not.toHaveBeenCalled();
    expect(f.start).not.toHaveBeenCalled();
    // A replacement committed synchronously while authorized remains saved; revocation
    // fences subsequent launch. Retry does not change the saved configuration.
    if (operation === "retry") expect(f.snapshot()).toBe(before);
    else expect(f.snapshot()).toContain("synthetic-replacement");
  },
);
it("an old disconnected source remains revoked after the same socket object is reattached", async () => {
  const f = await fixture(),
    entered = gate(),
    release = gate();
  const before = f.snapshot();
  vi.mocked(f.execution.authorize).mockImplementationOnce(async () => {
    entered.resolve();
    await release.promise;
    return true;
  });
  const pending = f.configure(replacement),
    rejected = expect(pending).rejects.toThrow("CHANNEL_MANAGEMENT_REVOKED");
  await entered.promise;
  await f.delivery.detach(f.source);
  f.delivery.attach(f.source, false);
  release.resolve();
  await rejected;
  expect(f.snapshot()).toBe(before);
  expect(f.factory).not.toHaveBeenCalled();
  await f.configure(replacement);
  expect(f.factory).toHaveBeenCalledOnce();
});
it("suppresses a held list response after live owner permission is revoked", async () => {
  const f = await fixture(),
    entered = gate(),
    release = gate();
  vi.spyOn(f.service, "list").mockImplementationOnce(async () => {
    entered.resolve();
    await release.promise;
    return [];
  });
  const pending = f.dispatch({
    type: "channel.agent.connections.list.request",
    requestId: "list-held",
  });
  await entered.promise;
  f.revoke();
  release.resolve();
  await pending;
  expect(f.emit).not.toHaveBeenCalled();
});
it("preserves local owner management without a cloud principal or account lookup", async () => {
  const f = await fixture();
  Object.assign(f.session, {
    isRemote: false,
    principalId: undefined,
    revalidatePrincipal: undefined,
  });
  await f.configure(replacement);
  expect(f.factory).toHaveBeenCalledOnce();
  expect(f.snapshot()).toContain("synthetic-replacement");
});
