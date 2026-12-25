import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  ManagerPeerBinding,
  ManagerPeerPayload,
  ManagerPeerProof,
} from "@amble/protocol/manager-peer";
import { createManagerPeerConnections } from "./connections.js";
import type { ManagerPeerLink, ManagerPeerLinksStore } from "./links-store.js";
import { createManagerSourceExecution } from "./source-execution.js";
import { createManagerPeerObservationGuard } from "./source.js";
import { ManagerPeerError, managerPeerDigest } from "../manager-peer/index.js";
import type { ManagerPeerChannel } from "../manager-peer-transport/index.js";

// The packet checks have their own suite. These tests cover the fence around a saved review.
const verification = vi.hoisted(() => ({
  rejects: false,
  beforeSecondRead: undefined as (() => void) | undefined,
}));
vi.mock("../manager-peer-execution/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // Like the real verifier, read the evidence a second time and require the same packet.
  createManagerPeerExecutionEvidenceVerifier: (ports: {
    readCurrent(packet: unknown, authority: unknown): Promise<unknown>;
  }) => ({
    async verifySourceReview(packet: unknown, _task: unknown, authority: unknown) {
      verification.beforeSecondRead?.();
      const again = await ports.readCurrent(packet, authority);
      if (verification.rejects || managerPeerDigest(again) !== managerPeerDigest(packet))
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      return { packet };
    },
  }),
}));

const pin = `${"A".repeat(43)}=`;
const binding: ManagerPeerBinding = {
  version: 1,
  grantId: "grant",
  generation: 1,
  sourceHostId: "source",
  sourcePin: pin,
  targetHostId: "target",
  targetPin: pin,
  sourceTaskId: "task",
  sourceManagerId: "manager",
  proposalRevision: 1,
  proposalDigest: "a".repeat(64),
  envelopeDigest: "b".repeat(64),
  resourcesDigest: "c".repeat(64),
  targetProjectId: "project",
  targetWorkspaceId: "workspace",
  targetTaskId: "target-task",
};

/** A scripted peer behind the real lane owner, so revocation and a drop are the real ones. */
function lanes() {
  let link: ManagerPeerLink = {
    binding,
    route: {} as ManagerPeerLink["route"],
    state: "active",
  };
  const channels: ManagerPeerChannel[] = [];
  const subscribers = new Set<() => void>();
  const open = async (): Promise<ManagerPeerChannel> => {
    const listeners = new Set<(data: string) => void>();
    const closers = new Set<(code: number) => void>();
    const reply = (value: unknown) =>
      queueMicrotask(() => {
        for (const listener of listeners) listener(JSON.stringify(value));
      });
    let requestId = "";
    const channel: ManagerPeerChannel = {
      async send(data) {
        const frame = JSON.parse(data) as {
          type: string;
          request?: { requestId: string };
          payload?: ManagerPeerPayload;
        };
        if (frame.type === "amble.manager-peer.challenge") {
          requestId = frame.request!.requestId;
          const issuedAt = Date.now();
          const challenge = { ...frame.request, challengeId: "challenge", nonce: pin };
          reply({
            type: "amble.manager-peer.challenge",
            challenge: { ...challenge, issuedAt, expiresAt: issuedAt + 5000 },
          });
        } else if (frame.type === "amble.manager-peer.proof") {
          reply({ type: "amble.manager-peer.admitted", requestId });
        } else {
          const operation = frame.payload!.operation;
          reply({
            type: "amble.manager-peer.result",
            result: {
              version: 1,
              grantId: binding.grantId,
              generation: binding.generation,
              requestId,
              operation,
              targetTaskId: binding.targetTaskId,
              reservationId: "reservation",
              state: "completed",
              evidence:
                operation === "issuerLease"
                  ? { kind: "issuerLease", expiresAt: Date.now() + 5000 }
                  : { kind: "accepted", taskId: binding.targetTaskId },
            },
          });
        }
      },
      message(listener) {
        listeners.add(listener as (data: string) => void);
        return () => listeners.delete(listener as (data: string) => void);
      },
      closed(listener) {
        closers.add(listener);
        return () => closers.delete(listener);
      },
      close() {
        for (const listener of closers) listener(1000);
      },
    };
    channels.push(channel);
    return channel;
  };
  const connections = createManagerPeerConnections({
    links: {
      get: () => link,
      subscribe: (listener: () => void) => {
        subscribers.add(listener);
        return () => subscribers.delete(listener);
      },
    } as unknown as ManagerPeerLinksStore,
    prove: async () => ({}) as ManagerPeerProof,
    assertTaskCurrent: () => {},
    open,
    changed: () => {},
  });
  return {
    connections,
    link: () => link,
    revoke() {
      link = { ...link, state: "revoked" };
      for (const listener of subscribers) listener();
    },
    drop() {
      for (const channel of channels) channel.close();
    },
  };
}

async function fixture() {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  const peer = lanes();
  const execution = { generation: 0, digest: "execution" };
  const proposal = { digest: "proposal", revision: 1 };
  const task = { id: "task", resultRevision: 1, proposal, deliverables: [] };
  const review = { attemptId: "attempt", status: "passed", summary: "Accepted" };
  const terminal = { stepId: "step", outputDigest: "first" };
  const packet = {
    kind: "execution-review",
    binding,
    inspection: { attemptId: review.attemptId },
    association: { coreTaskId: "core" },
    sourceTask: task,
    execution,
    plan: null,
    producerTerminals: [terminal],
    review,
  };
  const state = { terminal, task, execution, proposal, plan: null as unknown, reply: packet };
  interface Reply {
    packet: never;
    assertCurrent(): void;
  }
  let latest: Reply | undefined;
  const source = createManagerSourceExecution({
    host: () =>
      ({
        store: {
          remote: {
            get: () => ({ id: "record" }),
            readExecutionDispatch: () => ({
              kind: "execution-review-dispatch",
              execution,
              attemptId: review.attemptId,
            }),
          },
        },
        service: {
          getEffectiveExecution: () => ({
            execution: state.execution,
            approvedEnvelope: state.proposal,
            plan: state.plan,
            task: state.task,
            assertCurrent() {},
          }),
          getProducerTerminal: () => state.terminal,
        },
      }) as never,
    link: () => peer.link(),
    // The same composition the source uses: the lane's guard plus the capture age.
    request: async (link, requestId) => {
      const started = Date.now();
      const response = await peer.connections.request(link, requestId, { operation: "status" });
      latest = {
        packet: state.reply as never,
        assertCurrent: createManagerPeerObservationGuard(response.assertCurrent, started).full,
      };
      return response;
    },
    status: async () => {
      throw new Error("unused");
    },
    evidence: () => latest,
  });
  const authority = { principalKey: "owner", assertCurrent() {} } as never;
  const qualify = () =>
    source.remote.qualifyExecutionReview!(
      { recordId: "record", task } as never,
      { association: { coreTaskId: "core" } } as never,
      authority,
    );
  await qualify();
  return {
    peer,
    state,
    packet,
    // A status poll carries no review evidence, so the grant then has no latest review reply.
    poll() {
      latest = undefined;
    },
    qualify,
    // A later review read that verification turns down.
    async rejectedReply(change: Partial<typeof review>) {
      state.reply = { ...packet, review: { ...review, ...change } };
      verification.rejects = true;
      await expect(qualify()).rejects.toThrow("MANAGER_PEER_REVOKED");
    },
    check: () => source.assertReviewCurrent(task as never, review as never, authority),
    // The second read of a qualification sees something other than the first.
    async changedBetweenReads() {
      verification.beforeSecondRead = () => {
        state.reply = { ...packet, review: { ...review, summary: "Changed" } };
      };
      await expect(qualify()).rejects.toThrow("MANAGER_PEER_REVOKED");
    },
    checkWith: (taskChange: Partial<typeof task>, reviewChange: Partial<typeof review> = {}) =>
      source.assertReviewCurrent(
        { ...task, ...taskChange } as never,
        { ...review, ...reviewChange } as never,
        authority,
      ),
  };
}

afterEach(() => {
  verification.rejects = false;
  verification.beforeSecondRead = undefined;
  vi.useRealTimers();
});

describe("a saved peer execution review", () => {
  it("stays current when a later status poll replaces the grant's reply", async () => {
    const f = await fixture();
    f.poll();
    expect(f.check()).toBe(true);
  });

  it("is refused after the reviewed task has a newer result", async () => {
    const f = await fixture();
    f.poll();
    expect(() => f.checkWith({ resultRevision: 2 })).toThrow("MANAGER_PEER_REVOKED");
  });

  it("is refused after a producer reports newer output", async () => {
    const f = await fixture();
    f.poll();
    f.state.terminal = { stepId: "step", outputDigest: "second" };
    expect(f.check).toThrow("MANAGER_PEER_REVOKED");
  });

  it.each([
    ["says something else", { summary: "Changed" }],
    ["belongs to a newer attempt", { attemptId: "next" }],
  ])("stays refused when a newer review reply %s, even after a poll", async (_name, change) => {
    const f = await fixture();
    await f.rejectedReply(change);
    expect(f.check).toThrow("MANAGER_PEER_REVOKED");
    f.poll();
    expect(f.check).toThrow("MANAGER_PEER_REVOKED");
  });

  it.each([
    ["another task", { id: "other" }, {}],
    ["another review", {}, { summary: "Changed" }],
  ])("is refused for %s", async (_name, taskChange, reviewChange) => {
    const f = await fixture();
    f.poll();
    expect(() => f.checkWith(taskChange, reviewChange)).toThrow("MANAGER_PEER_REVOKED");
  });

  it("is refused when the reply changed between the two reads of a qualification", async () => {
    const f = await fixture();
    await f.changedBetweenReads();
    f.poll();
    expect(f.check).toThrow("MANAGER_PEER_REVOKED");
  });

  it("takes its age from a newer identical reply", async () => {
    const f = await fixture();
    await vi.advanceTimersByTimeAsync(3_000);
    await f.qualify();
    f.poll();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(f.check()).toBe(true);
  });

  it.each([
    ["execution", { generation: 1, digest: "next" }],
    ["proposal", { digest: "next", revision: 2 }],
    ["plan", { steps: [] }],
  ] as const)("is refused after the %s changes", async (field, value) => {
    const f = await fixture();
    f.poll();
    Object.assign(f.state, { [field]: value });
    expect(f.check).toThrow("MANAGER_PEER_REVOKED");
  });

  it("is refused once its own reply is stale, while the connection stays up", async () => {
    const f = await fixture();
    f.poll();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(f.check()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(f.check).toThrow("MANAGER_PEER_EXPIRED");
    expect(() => f.peer.connections.assertCurrent(binding)).not.toThrow();
  });

  it("is refused as soon as the peer link is revoked", async () => {
    const f = await fixture();
    f.poll();
    f.peer.revoke();
    expect(f.check).toThrow("MANAGER_PEER_REVOKED");
  });

  it("is refused as soon as its connection drops", async () => {
    const f = await fixture();
    f.poll();
    f.peer.drop();
    expect(f.check).toThrow("MANAGER_PEER_EXPIRED");
  });
});
