import { afterEach, describe, expect, test, vi } from "vitest";
import pino from "pino";
import type { FileGitStatusSnapshot } from "@getpaseo/protocol/file-git-status";
import {
  SessionInboundMessageSchema,
  type SessionInboundMessage,
  type SessionOutboundMessage,
} from "../../messages.js";
import { createGitHubService } from "../../../services/github-service.js";
import { expandTilde } from "../../../utils/path.js";
import { createNoopWorkspaceGitService } from "../../test-utils/workspace-git-service-stub.js";
import { SessionDelivery } from "../owned-subscriptions/index.js";
import { CheckoutSession, type CheckoutSessionHost } from "./checkout-session.js";

type Subscribe = Extract<SessionInboundMessage, { type: "checkout.file_status.subscribe.request" }>;
type Bootstrap = Extract<
  SessionOutboundMessage,
  { type: "checkout.file_status.subscribe.response" }
>;
const disposals: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  for (const dispose of disposals.splice(0).toReversed()) await dispose();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((accept) => {
    resolve = accept;
  });
  return { promise, resolve };
}

function metadata(cwd = "/repo", revision = "one"): FileGitStatusSnapshot {
  return {
    cwd,
    revision,
    state: "ready",
    pathStyle: "posix",
    omitted: 0,
    generatedAt: "2026-10-16T00:00:00Z",
    files: [{ path: "a.ts", indexStatus: "M", workingStatus: " ", conflicted: false }],
  };
}

function fixture(
  options: {
    allowed?: CheckoutSessionHost["canReadFileGitStatus"];
    bootstrap?: Promise<FileGitStatusSnapshot>;
    initialUpdate?: FileGitStatusSnapshot;
    unavailable?: boolean;
  } = {},
) {
  const foreignSource = {};
  const emitted: Array<{
    source: object;
    message: SessionOutboundMessage;
    owningSourcePermitted: boolean;
    foreignSourcePermitted: boolean;
  }> = [];
  const arrivals = new Map<string, Array<(message: SessionOutboundMessage) => void>>();
  const delivery: SessionDelivery = new SessionDelivery((source, message) => {
    emitted.push({
      source,
      message,
      owningSourcePermitted: delivery.permits(source, message),
      foreignSourcePermitted: delivery.permits(foreignSource, message),
    });
    arrivals.get(message.type)?.shift()?.(message);
  });
  disposals.push(() => delivery.close());
  const producer: Array<{
    cwd: string;
    emit(snapshot: FileGitStatusSnapshot): void;
    unsubscribe: ReturnType<typeof vi.fn>;
  }> = [];
  const started = deferred<void>();
  const subscribe = vi.fn(
    async (cwd: string, listener: (snapshot: FileGitStatusSnapshot) => void) => {
      const unsubscribe = vi.fn(() => {});
      producer.push({ cwd, emit: listener, unsubscribe });
      if (options.initialUpdate) listener(options.initialUpdate);
      started.resolve();
      return { snapshot: options.bootstrap ? await options.bootstrap : metadata(cwd), unsubscribe };
    },
  );
  const allowed = vi.fn(options.allowed ?? (async () => true));
  const checkout = new CheckoutSession({
    host: {
      emit: (message) => {
        if (!delivery.reply(message)) throw new Error("Unexpected unowned checkout reply");
      },
      canReadFileGitStatus: allowed,
      emitWorkspaceUpdateForCwd: async () => {},
      handleWorkspaceGitBranchSnapshot: () => {},
      renameCurrentBranch: async (_cwd, branch) => ({
        previousBranch: null,
        currentBranch: branch,
      }),
    },
    gitMutation: {
      checkoutExistingBranch: async () => ({ source: "local" }),
      notifyGitMutation: async () => {},
    },
    workspaceGitService: createNoopWorkspaceGitService({
      subscribeCheckoutFileStatus: options.unavailable ? undefined : subscribe,
    }),
    github: createGitHubService(),
    checkoutDiffManager: {
      read: async ({ cwd }) => ({ cwd, files: [], error: null }),
      subscribe: async ({ cwd }) => ({
        initial: { cwd, files: [], error: null },
        unsubscribe: () => {},
      }),
      scheduleRefreshForCwd: () => {},
    },
    gitMetadataGenerator: {
      generateCommitMessage: async () => "",
      generatePullRequestText: async () => ({ title: "", body: "" }),
    },
    paseoHome: "/fixture/amble-home",
    worktreesRoot: undefined,
    logger: pino({ level: "silent" }),
  });
  const open = (source: object, input: Partial<Subscribe> = {}) => {
    delivery.attach(source, true);
    const request: Subscribe = {
      type: "checkout.file_status.subscribe.request",
      cwd: "/repo",
      requestId: crypto.randomUUID(),
      ...input,
    };
    return delivery.request(source, request, () =>
      checkout.handleSubscribeFileStatusRequest(request, delivery),
    );
  };
  const openLegacy = (source: object) => {
    delivery.attach(source, false);
    const request: Subscribe = {
      type: "checkout.file_status.subscribe.request",
      cwd: "/repo",
      requestId: "legacy",
    };
    return delivery.request(source, request, () =>
      checkout.handleSubscribeFileStatusRequest(request, delivery),
    );
  };
  const unsubscribe = (source: object, subscriptionId: string) => {
    const request: Extract<
      SessionInboundMessage,
      { type: "checkout.file_status.unsubscribe.request" }
    > = {
      type: "checkout.file_status.unsubscribe.request",
      subscriptionId,
    };
    return delivery.request(source, request, () =>
      checkout.handleUnsubscribeFileStatusRequest(request, delivery),
    );
  };
  function bootstrap(source: object): Bootstrap {
    const message = emitted.find(
      (entry) =>
        entry.source === source && entry.message.type === "checkout.file_status.subscribe.response",
    )?.message;
    if (!message || message.type !== "checkout.file_status.subscribe.response")
      throw new Error("Bootstrap missing");
    return message;
  }
  function next(type: SessionOutboundMessage["type"]) {
    const arrival = deferred<SessionOutboundMessage>();
    const queue = arrivals.get(type) ?? [];
    queue.push(arrival.resolve);
    arrivals.set(type, queue);
    return arrival.promise;
  }
  return {
    emitted,
    foreignSource,
    producer,
    started,
    subscribe,
    allowed,
    delivery,
    open,
    openLegacy,
    unsubscribe,
    bootstrap,
    next,
  };
}

describe("CheckoutSession Files metadata ownership", () => {
  test("formats scope exactly as requested while observing the expanded cwd", async () => {
    const source = {};
    const owner = fixture();
    owner.delivery.attach(owner.foreignSource, true);
    await owner.open(source, { cwd: "~/repo", requestId: "formatted" });
    expect(owner.producer[0]?.cwd).toBe(expandTilde("~/repo"));
    expect(owner.allowed.mock.calls).toEqual([["~/repo"], ["~/repo"]]);
    expect(owner.bootstrap(source)).toMatchObject({
      type: "checkout.file_status.subscribe.response",
      payload: {
        cwd: "~/repo",
        requestId: "formatted",
        files: metadata().files,
      },
    });
    expect(owner.bootstrap(source).payload.subscriptionId).toBeTruthy();
    expect(owner.emitted.find((entry) => entry.message === owner.bootstrap(source))).toMatchObject({
      owningSourcePermitted: true,
      foreignSourcePermitted: false,
    });
    expect(owner.delivery.permits(source, owner.bootstrap(source))).toBe(false);
    expect(owner.delivery.permits(owner.foreignSource, owner.bootstrap(source))).toBe(false);
  });

  test("streams only to the owner and foreign unsubscribe cannot stop its producer", async () => {
    const owner = fixture();
    const source = {},
      foreign = {};
    await owner.open(source);
    const id = owner.bootstrap(source).payload.subscriptionId;
    await owner.unsubscribe(foreign, id);
    expect(owner.producer[0]?.unsubscribe).not.toHaveBeenCalled();
    const update = owner.next("checkout.file_status.update");
    owner.producer[0]!.emit(metadata("/repo", "two"));
    expect(await update).toMatchObject({
      type: "checkout.file_status.update",
      payload: {
        cwd: "/repo",
        revision: "two",
        subscriptionId: id,
      },
    });
    expect(owner.emitted.at(-1)?.source).toBe(source);
    await owner.unsubscribe(source, id);
    expect(owner.producer[0]?.unsubscribe).toHaveBeenCalledTimes(1);
    const previous = owner.emitted.length;
    owner.producer[0]!.emit(metadata("/repo", "late"));
    expect(owner.emitted).toHaveLength(previous);
  });

  test("buffers an update before bootstrap and preserves response-before-update ordering", async () => {
    const owner = fixture({ initialUpdate: metadata("/repo", "newer") });
    const source = {};
    const update = owner.next("checkout.file_status.update");
    await owner.open(source);
    await update;
    expect(owner.emitted.map((entry) => entry.message.type)).toEqual([
      "checkout.file_status.subscribe.response",
      "checkout.file_status.update",
    ]);
    expect(owner.emitted.at(-1)?.message).toMatchObject({ payload: { revision: "newer" } });
  });

  test("denies before subscribing and does not create source demand", async () => {
    const owner = fixture({ allowed: async () => false });
    await expect(owner.open({})).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
    expect(owner.subscribe).not.toHaveBeenCalled();
    expect(owner.delivery.registrationCount).toBe(0);
    expect(owner.emitted).toEqual([]);
  });

  test("revocation during bootstrap denies metadata and tears down its completed producer", async () => {
    let permitted = true;
    const gate = deferred<FileGitStatusSnapshot>();
    const owner = fixture({ allowed: async () => permitted, bootstrap: gate.promise });
    disposals.push(() => gate.resolve(metadata()));
    const pending = owner.open({});
    const denial = expect(pending).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
    await owner.started.promise;
    permitted = false;
    gate.resolve(metadata());
    await denial;
    expect(owner.emitted).toEqual([]);
    expect(owner.producer[0]?.unsubscribe).toHaveBeenCalledTimes(1);
    expect(owner.delivery.registrationCount).toBe(0);
  });

  test("a revoked update emits metadata-free ended then stops all later production", async () => {
    let permitted = true;
    const owner = fixture({ allowed: async () => permitted });
    const source = {};
    await owner.open(source);
    const id = owner.bootstrap(source).payload.subscriptionId;
    permitted = false;
    const ended = owner.next("checkout.file_status.ended");
    owner.producer[0]!.emit(metadata("/repo", "private-after-revoke"));
    expect(await ended).toEqual({
      type: "checkout.file_status.ended",
      payload: {
        subscriptionId: id,
        code: "PERMISSION_DENIED",
      },
    });
    await owner.delivery.releaseFromSource(source, id);
    expect(owner.producer[0]?.unsubscribe).toHaveBeenCalledTimes(1);
    const previous = owner.emitted.length;
    owner.producer[0]!.emit(metadata("/repo", "later"));
    expect(owner.emitted).toHaveLength(previous);
    expect(JSON.stringify(owner.emitted)).not.toContain("private-after-revoke");
  });

  test("late bootstrap after source detach emits nothing and calls teardown exactly once", async () => {
    const gate = deferred<FileGitStatusSnapshot>();
    const owner = fixture({ bootstrap: gate.promise });
    disposals.push(() => gate.resolve(metadata()));
    const source = {};
    const pending = owner.open(source);
    await owner.started.promise;
    const closed = owner.delivery.detach(source);
    gate.resolve(metadata());
    await Promise.all([pending, closed]);
    expect(owner.emitted).toEqual([]);
    expect(owner.producer[0]?.unsubscribe).toHaveBeenCalledTimes(1);
    expect(owner.delivery.registrationCount).toBe(0);
  });

  test("host source cleanup cannot retire another source with the same cwd", async () => {
    const owner = fixture();
    const source = {},
      sibling = {};
    await owner.open(source);
    await owner.open(sibling);
    const id = owner.bootstrap(source).payload.subscriptionId;
    await owner.delivery.releaseFromSource(sibling, id);
    expect(owner.producer[0]?.unsubscribe).not.toHaveBeenCalled();
    await owner.delivery.releaseFromSource(source, id);
    expect(owner.producer[0]?.unsubscribe).toHaveBeenCalledTimes(1);
    expect(owner.producer[1]?.unsubscribe).not.toHaveBeenCalled();
    const update = owner.next("checkout.file_status.update");
    owner.producer[1]!.emit(metadata("/repo", "sibling"));
    await update;
    expect(owner.emitted.at(-1)?.source).toBe(sibling);
  });

  test("missing host implementation fails without creating a subscription", async () => {
    const owner = fixture({ unavailable: true });
    await expect(owner.open({})).rejects.toThrow("FILE_GIT_STATUS_UNAVAILABLE");
    expect(owner.subscribe).not.toHaveBeenCalled();
    expect(owner.delivery.registrationCount).toBe(0);
  });

  test("a nonmodern source cannot open this new family or start its watcher", async () => {
    const owner = fixture();
    await expect(owner.openLegacy({})).rejects.toThrow("FILE_GIT_STATUS_UNAVAILABLE");
    expect(owner.subscribe).not.toHaveBeenCalled();
    expect(owner.allowed).not.toHaveBeenCalled();
    expect(owner.delivery.registrationCount).toBe(0);
    expect(owner.emitted).toEqual([]);
  });

  test("the request schema rejects caller-supplied IDs for the owned-only family", () => {
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "checkout.file_status.subscribe.request",
        cwd: "/repo",
        requestId: "chosen",
        subscriptionId: "caller-controlled",
      }).success,
    ).toBe(false);
  });
});
