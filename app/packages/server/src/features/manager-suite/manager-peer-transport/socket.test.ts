import { describe, expect, it, vi } from "vitest";
import type { ManagerPeerBinding, ManagerPeerResult } from "@amble/protocol/manager-peer";
import { createManagerPeerDoor, type ManagerPeerSocket } from "./socket.js";

// A scripted socket and service: only the door's ordering around the final fence is under test.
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
const admission = {
  version: 1,
  binding,
  operation: "status",
  requestId: "request",
  payloadDigest: "d".repeat(64),
};
const result = {
  version: 1,
  grantId: "grant",
  generation: 1,
  requestId: "request",
  operation: "status",
  targetTaskId: "target-task",
  reservationId: "reservation",
  state: "completed",
  evidence: { kind: "issuerLease", expiresAt: 1 },
} as unknown as ManagerPeerResult;

async function drive(assertCurrent: () => void | Promise<void>) {
  const sent: Array<{ type: string }> = [];
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const closed: Array<number | undefined> = [];
  const socket: ManagerPeerSocket = {
    send: (data) => {
      sent.push(JSON.parse(data) as { type: string });
    },
    close: (code) => {
      closed.push(code);
    },
    on: (event, listener) => {
      listeners.set(event, listener);
    },
    off: (event) => {
      listeners.delete(event);
    },
  };
  const service = {
    issueChallenge: () => ({
      ...admission,
      challengeId: "challenge",
      nonce: pin,
      issuedAt: 1,
      expiresAt: 5001,
    }),
    admit: async () => ({}),
    execute: async () => result,
    disconnect: () => {},
  };
  const door = createManagerPeerDoor(service as never, {
    privateEvidence: vi.fn(async () => ({ packet: { snapshot: "current" }, assertCurrent })),
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
  door.attach(socket, JSON.stringify({ type: "amble.manager-peer.challenge", request: admission }));
  await settle();
  listeners.get("message")?.(
    JSON.stringify({
      type: "amble.manager-peer.proof",
      proof: { ...admission, challengeId: "challenge", mac: "e".repeat(64) },
    }),
  );
  await settle();
  listeners.get("message")?.(
    JSON.stringify({ type: "amble.manager-peer.execute", payload: { operation: "status" } }),
  );
  await settle();
  door.close();
  return { sent: sent.map((frame) => frame.type), closed };
}

describe("Manager peer door private evidence fence", () => {
  it("delivers the result when the final fence still holds", async () => {
    const { sent } = await drive(async () => {});
    expect(sent).toContain("amble.manager-peer.result");
  });

  it("denies the reply when the asynchronous final fence rejects", async () => {
    const { sent, closed } = await drive(async () => {
      throw new Error("MANAGER_PEER_SCOPE_INVALID");
    });
    expect(sent).not.toContain("amble.manager-peer.result");
    expect(sent).toContain("amble.manager-peer.denied");
    expect(closed).toContain(4003);
  });

  it("denies the reply when a synchronous final fence throws", async () => {
    const { sent } = await drive(() => {
      throw new Error("MANAGER_PEER_SCOPE_INVALID");
    });
    expect(sent).not.toContain("amble.manager-peer.result");
  });
});
