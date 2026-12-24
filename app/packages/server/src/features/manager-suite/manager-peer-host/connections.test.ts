import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  ManagerPeerBinding,
  ManagerPeerPayload,
  ManagerPeerProof,
} from "@amble/protocol/manager-peer";
import { createManagerPeerConnections } from "./connections.js";
import type { ManagerPeerLink, ManagerPeerLinksStore } from "./links-store.js";
import type { ManagerPeerChannel } from "../manager-peer-transport/index.js";

// A scripted peer on the other end of a pinned channel. It answers the challenge, proof and
// execute frames the real client sends, and can refuse the issuer-lease heartbeat the way a
// target whose native re-proof outlasts the five-second lease does.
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
const content = Buffer.from("finished report");
const evidenceFor = (payload: ManagerPeerPayload) =>
  payload.operation === "outputBytes"
    ? {
        kind: "bytes" as const,
        deliverableId: payload.deliverableId,
        revision: "revision-1",
        digest: "d".repeat(64),
        totalBytes: content.length,
        offset: 0,
        bytesBase64: content.toString("base64"),
        availability: "available" as const,
        eof: true,
      }
    : payload.operation === "issuerLease"
      ? { kind: "issuerLease" as const, expiresAt: Date.now() + 5000 }
      : { kind: "accepted" as const, taskId: binding.targetTaskId };

function fixture() {
  let link: ManagerPeerLink | undefined = {
    binding,
    route: {} as ManagerPeerLink["route"],
    state: "active",
  };
  let leaseGranted = true;
  const opened: string[] = [];
  const sent: string[] = [];
  const links = {
    get: () => link,
    subscribe: () => () => {},
  } as unknown as ManagerPeerLinksStore;
  const open = async (): Promise<ManagerPeerChannel> => {
    const listeners = new Set<(data: string | ArrayBuffer) => void>();
    const closers = new Set<(code: number) => void>();
    const reply = (value: unknown) =>
      queueMicrotask(() => {
        for (const listener of listeners) listener(JSON.stringify(value));
      });
    let pending: { payload: ManagerPeerPayload; requestId: string } | undefined;
    opened.push("channel");
    return {
      async send(data) {
        const frame = JSON.parse(data) as {
          type: string;
          request?: Record<string, unknown> & { requestId: string };
          payload?: ManagerPeerPayload;
        };
        if (frame.type === "amble.manager-peer.challenge") {
          const request = frame.request!;
          pending = { payload: undefined as never, requestId: request.requestId };
          const issuedAt = Date.now();
          reply({
            type: "amble.manager-peer.challenge",
            challenge: {
              ...request,
              challengeId: "challenge",
              nonce: pin,
              issuedAt,
              expiresAt: issuedAt + 5000,
            },
          });
        } else if (frame.type === "amble.manager-peer.proof") {
          reply({ type: "amble.manager-peer.admitted", requestId: pending!.requestId });
        } else if (frame.type === "amble.manager-peer.execute") {
          const payload = frame.payload!;
          sent.push(payload.operation);
          if (payload.operation === "issuerLease" && !leaseGranted)
            return reply({ type: "amble.manager-peer.denied", code: "MANAGER_PEER_EXPIRED" });
          reply({
            type: "amble.manager-peer.result",
            result: {
              version: 1,
              grantId: binding.grantId,
              generation: binding.generation,
              requestId: pending!.requestId,
              operation: payload.operation,
              targetTaskId: binding.targetTaskId,
              reservationId: "reservation",
              state: "completed",
              evidence: evidenceFor(payload),
            },
          });
        }
      },
      message(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      closed(listener) {
        closers.add(listener);
        return () => closers.delete(listener);
      },
      close() {
        for (const listener of closers) listener(1000);
      },
    };
  };
  const connections = createManagerPeerConnections({
    links,
    prove: async () => ({}) as ManagerPeerProof,
    assertTaskCurrent: () => {},
    open,
    changed: () => {},
  });
  return {
    connections,
    request: (requestId: string, payload: ManagerPeerPayload) =>
      connections.request(link!, requestId, payload),
    opened,
    sent,
    refuseLease: () => {
      leaseGranted = false;
    },
    withdraw: () => {
      link = undefined;
    },
  };
}

const bytes = {
  operation: "outputBytes",
  deliverableId: "report",
  offset: 0,
  maxBytes: 524288,
} as const;
const dispatch = { operation: "cancel", reason: "Stop the work" } as const;

afterEach(() => {
  vi.useRealTimers();
});

describe("Manager peer lane lease is dispatch liveness", () => {
  async function lapsedLane() {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    const f = fixture();
    const first = await f.request("live", { operation: "status" });
    expect(() => first.assertCurrent()).not.toThrow();
    // The target's re-proof now outlasts the lease: the heartbeat is refused and the lane retires.
    f.refuseLease();
    await vi.advanceTimersByTimeAsync(1500);
    await vi.advanceTimersByTimeAsync(5000);
    expect(() => first.assertCurrent()).toThrowError("MANAGER_PEER_EXPIRED");
    return { f, first };
  }

  it("reads finished content after the lane lease lapsed, and keeps it current without a lease", async () => {
    const { f } = await lapsedLane();
    const read = await f.request("finished", bytes);
    expect(read.result.evidence?.kind).toBe("bytes");
    expect(() => read.assertCurrent()).not.toThrow();
    expect(() => read.assertObservationCurrent()).not.toThrow();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(() => read.assertCurrent()).not.toThrow();
    expect(() => read.assertObservationCurrent()).not.toThrow();
  });

  it("never dispatches or reads live state on a lane whose lease cannot be renewed", async () => {
    const { f } = await lapsedLane();
    const before = f.sent.filter((operation) => operation !== "issuerLease").length;
    await expect(f.request("dispatch", dispatch)).rejects.toThrowError("MANAGER_PEER_EXPIRED");
    await expect(f.request("live", { operation: "status" })).rejects.toThrowError(
      "MANAGER_PEER_EXPIRED",
    );
    expect(f.sent.filter((operation) => operation !== "issuerLease")).toHaveLength(before);
  });

  it("denies a finished read as soon as the link is withdrawn", async () => {
    const { f } = await lapsedLane();
    const read = await f.request("finished", bytes);
    f.withdraw();
    expect(() => read.assertCurrent()).toThrowError("MANAGER_PEER_REVOKED");
    expect(() => read.assertObservationCurrent()).toThrowError("MANAGER_PEER_REVOKED");
  });

  it("keeps the heartbeat refresh of a live lane bounded by its lease", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    const f = fixture();
    const first = await f.request("live", { operation: "status" });
    await vi.advanceTimersByTimeAsync(1500);
    await vi.advanceTimersByTimeAsync(1500);
    await vi.advanceTimersByTimeAsync(1500);
    // Renewed three times: still current well beyond the original five seconds.
    expect(() => first.assertCurrent()).not.toThrow();
    expect(f.sent.filter((operation) => operation === "issuerLease").length).toBeGreaterThan(2);
    f.refuseLease();
    await vi.advanceTimersByTimeAsync(1500);
    await vi.advanceTimersByTimeAsync(5000);
    expect(() => first.assertCurrent()).toThrowError("MANAGER_PEER_EXPIRED");
  });
});
