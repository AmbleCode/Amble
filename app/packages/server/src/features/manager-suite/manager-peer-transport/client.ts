import {
  ManagerPeerPayloadSchema,
  type ManagerPeerBinding,
  type ManagerPeerPayload,
  type ManagerPeerChallenge,
  type ManagerPeerProof,
  type ManagerPeerResult,
} from "@amble/protocol/manager-peer";
import {
  ManagerPeerReplySchema,
  MANAGER_PEER_RESPONSE_BYTES,
  MANAGER_PEER_REVIEW_BYTES,
  ManagerPeerReviewFrameSchema,
  type ManagerPeerReply,
  ManagerPeerExecutionFrameSchema,
} from "@amble/protocol/manager-peer-wire";
import { managerPeerChallengeRequest, managerPeerDigest } from "../manager-peer/index.js";
import type { ManagerPeerExecutionRef } from "@amble/protocol/manager-peer-execution-ref";

function executionFrame(payload: ManagerPeerPayload, packet: unknown) {
  if (payload.operation === "acceptReview" || payload.operation === "resumeReview")
    return { type: "amble.manager-peer.review", payload, packet };
  if (packet !== undefined) return { type: "amble.manager-peer.execution", payload, packet };
  return { type: "amble.manager-peer.execute", payload };
}
function withExecution(
  payload: ManagerPeerPayload,
  execution?: ManagerPeerExecutionRef,
): ManagerPeerPayload {
  if (execution && execution.generation > 0 && !payload.execution)
    return ManagerPeerPayloadSchema.parse({ ...payload, execution });
  return payload;
}

export interface ManagerPeerChannel {
  send(data: string): Promise<void>;
  message(listener: (data: string | ArrayBuffer) => void): () => void;
  closed(listener: (code: number) => void): () => void;
  close(): void;
}

/** The daemon owns this narrow client and its lifetime; it sends no Owner RPC. */
export function createManagerPeerClient(ports: {
  channel: ManagerPeerChannel;
  binding: ManagerPeerBinding;
  prove(challenge: ManagerPeerChallenge): Promise<ManagerPeerProof>;
  assertCurrent(): void;
  currentExecution?(): Promise<{ execution: ManagerPeerExecutionRef; assertCurrent(): void }>;
}) {
  let tail = Promise.resolve();
  const lifetime = new AbortController();
  const offClosed = ports.channel.closed(() => lifetime.abort());
  const current = () => {
    lifetime.signal.throwIfAborted();
    ports.assertCurrent();
  };
  function exchange(value: unknown, timeoutMs = 5000): Promise<ManagerPeerReply> {
    current();
    return new Promise((resolve, reject) => {
      let settled = false;
      let off = () => {};
      let timer: ReturnType<typeof setTimeout>;
      const finish = (error?: unknown, reply?: ManagerPeerReply) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        off();
        lifetime.signal.removeEventListener("abort", abort);
        if (error) reject(error);
        else resolve(reply!);
      };
      const abort = () => finish(new Error("MANAGER_PEER_UNAVAILABLE"));
      timer = setTimeout(() => finish(new Error("MANAGER_PEER_EXPIRED")), timeoutMs);
      timer.unref();
      lifetime.signal.addEventListener("abort", abort, { once: true });
      off = ports.channel.message((data) => {
        try {
          current();
          if (typeof data !== "string" || Buffer.byteLength(data) > MANAGER_PEER_RESPONSE_BYTES)
            throw new Error("MANAGER_PEER_INVALID_REQUEST");
          const reply = ManagerPeerReplySchema.parse(JSON.parse(data));
          if (reply.type === "amble.manager-peer.denied") throw new Error(reply.code);
          finish(undefined, reply);
        } catch (error) {
          finish(error);
        }
      });
      void ports.channel.send(JSON.stringify(value)).catch((error) => finish(error));
    });
  }
  async function execute(
    requestId: string,
    payload: ManagerPeerPayload,
    packet?: unknown,
  ): Promise<{ result: ManagerPeerResult; packet?: unknown }> {
    const observed = await ports.currentExecution?.();
    current();
    observed?.assertCurrent();
    payload = withExecution(payload, observed?.execution);
    const request = managerPeerChallengeRequest(
      ports.binding,
      requestId,
      payload,
      observed?.execution,
    );
    const assertCurrent = () => {
      current();
      observed?.assertCurrent();
    };
    const reply = await exchange({ type: "amble.manager-peer.challenge", request });
    assertCurrent();
    if (reply.type !== "amble.manager-peer.challenge")
      throw new Error("MANAGER_PEER_PROOF_INVALID");
    const {
      nonce: _nonce,
      challengeId: _challengeId,
      issuedAt: _issuedAt,
      expiresAt: _expiresAt,
      ...actual
    } = reply.challenge;
    if (managerPeerDigest(actual) !== managerPeerDigest(request))
      throw new Error("MANAGER_PEER_PROOF_INVALID");
    const proof = await ports.prove(reply.challenge);
    assertCurrent();
    const admitted = await exchange({ type: "amble.manager-peer.proof", proof });
    assertCurrent();
    if (admitted.type !== "amble.manager-peer.admitted" || admitted.requestId !== requestId)
      throw new Error("MANAGER_PEER_PROOF_INVALID");
    const completed = await exchange(executionFrame(payload, packet), 60000);
    assertCurrent();
    if (
      completed.type !== "amble.manager-peer.result" ||
      completed.result.requestId !== requestId ||
      completed.result.operation !== payload.operation ||
      completed.result.grantId !== ports.binding.grantId ||
      completed.result.generation !== ports.binding.generation ||
      completed.result.targetTaskId !== ports.binding.targetTaskId ||
      managerPeerDigest(completed.result.execution ?? null) !==
        managerPeerDigest(request.execution ?? null)
    )
      throw new Error("MANAGER_PEER_PROOF_INVALID");
    return {
      result: completed.result,
      ...(completed.packet !== undefined ? { packet: completed.packet } : {}),
    };
  }
  return {
    request(requestId: string, value: ManagerPeerPayload): Promise<ManagerPeerResult> {
      const payload = ManagerPeerPayloadSchema.parse(value);
      if (
        payload.operation === "acceptReview" ||
        payload.operation === "resumeReview" ||
        "packetDigest" in payload
      )
        throw new Error("MANAGER_PEER_INVALID_REQUEST");
      const operation = tail.then(() => execute(requestId, payload));
      tail = operation.then(
        () => undefined,
        () => undefined,
      );
      return operation.then((response) => response.result);
    },
    requestReview(
      requestId: string,
      value: Extract<ManagerPeerPayload, { operation: "acceptReview" | "resumeReview" }>,
      packet: unknown,
    ): Promise<ManagerPeerResult> {
      const frame = ManagerPeerReviewFrameSchema.parse({
        type: "amble.manager-peer.review",
        payload: value,
        packet,
      });
      if (Buffer.byteLength(JSON.stringify(frame)) > MANAGER_PEER_REVIEW_BYTES)
        throw new Error("MANAGER_PEER_INVALID_REQUEST");
      const operation = tail.then(() => execute(requestId, frame.payload, frame.packet));
      tail = operation.then(
        () => undefined,
        () => undefined,
      );
      return operation.then((response) => response.result);
    },
    requestExecution(
      requestId: string,
      value: ManagerPeerPayload,
      packet: unknown,
    ): Promise<{ result: ManagerPeerResult; packet?: unknown }> {
      const frame = ManagerPeerExecutionFrameSchema.parse({
        type: "amble.manager-peer.execution",
        payload: value,
        packet,
      });
      if (Buffer.byteLength(JSON.stringify(frame)) > MANAGER_PEER_REVIEW_BYTES)
        throw new Error("MANAGER_PEER_INVALID_REQUEST");
      const operation = tail.then(() => execute(requestId, frame.payload, frame.packet));
      tail = operation.then(
        () => undefined,
        () => undefined,
      );
      return operation;
    },
    requestPrivate(
      requestId: string,
      value: ManagerPeerPayload,
    ): Promise<{ result: ManagerPeerResult; packet?: unknown }> {
      const payload = ManagerPeerPayloadSchema.parse(value);
      if (
        payload.operation === "acceptReview" ||
        payload.operation === "resumeReview" ||
        "packetDigest" in payload
      )
        throw new Error("MANAGER_PEER_INVALID_REQUEST");
      const operation = tail.then(() => execute(requestId, payload));
      tail = operation.then(
        () => undefined,
        () => undefined,
      );
      return operation;
    },
    close() {
      lifetime.abort();
      offClosed();
      ports.channel.close();
    },
  };
}
