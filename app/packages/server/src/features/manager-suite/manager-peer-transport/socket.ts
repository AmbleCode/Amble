import {
  MANAGER_PEER_HEADER_BYTES,
  MANAGER_PEER_REQUEST_BYTES,
  MANAGER_PEER_RESPONSE_BYTES,
  ManagerPeerHeaderSchema,
  ManagerPeerExecuteSchema,
  ManagerPeerReplySchema,
  ManagerPeerReviewFrameSchema,
  MANAGER_PEER_REVIEW_BYTES,
  ManagerPeerExecutionFrameSchema,
} from "@getpaseo/protocol/manager-peer-wire";
import {
  ManagerPeerErrorCodeSchema,
  type ManagerPeerPayload,
  type ManagerPeerResult,
} from "@getpaseo/protocol/manager-peer";
import { MANAGER_PEER_PRIVATE_EVIDENCE_BYTES } from "@getpaseo/protocol/manager-peer-evidence";
import { ManagerPeerService, type ManagerPeerAdmission } from "../manager-peer/index.js";

export interface ManagerPeerSocket {
  send(data: string): unknown;
  close(code?: number, reason?: string): void;
  acceptSessionMessages?(): void;
  on(event: "message" | "close" | "error", listener: (...args: unknown[]) => void): void;
  off?(event: "message" | "close" | "error", listener: (...args: unknown[]) => void): void;
}

/** A proof-admitted task lane never attaches an ordinary Owner Session. */
export function createManagerPeerDoor(
  service: Pick<ManagerPeerService, "issueChallenge" | "admit" | "execute" | "disconnect">,
  ports?: {
    privateEvidence(
      payload: ManagerPeerPayload,
      result: ManagerPeerResult,
    ): Promise<{ packet: unknown; assertCurrent(): void | Promise<void> } | undefined>;
  },
) {
  const sockets = new Map<ManagerPeerSocket, () => void>();
  let closed = false;
  function attach(socket: ManagerPeerSocket, initial: unknown): void {
    if (closed || sockets.size >= 256 || !socket.off) {
      socket.close(4003, "MANAGER_PEER_UNAVAILABLE");
      return;
    }
    let state: "challenge" | "proof" | "payload" = "challenge";
    let admission: ManagerPeerAdmission | undefined;
    let requestId: string | undefined;
    let active = false;
    let timer: ReturnType<typeof setTimeout>;
    const reset = (idle = 5000) => {
      clearTimeout(timer);
      timer = setTimeout(() => deny("MANAGER_PEER_EXPIRED"), idle);
      timer.unref();
    };
    const send = async (value: unknown) => {
      const bytes = JSON.stringify(ManagerPeerReplySchema.parse(value));
      if (Buffer.byteLength(bytes) > MANAGER_PEER_RESPONSE_BYTES)
        throw new Error("MANAGER_PEER_INVALID_REQUEST");
      await socket.send(bytes);
    };
    const cleanup = () => {
      clearTimeout(timer);
      socket.off?.("message", receive);
      socket.off?.("close", cleanup);
      socket.off?.("error", failure);
      sockets.delete(socket);
      service.disconnect(socket);
    };
    const deny = (code: string) => {
      const parsed = ManagerPeerErrorCodeSchema.safeParse(code);
      const fixed = parsed.success ? parsed.data : "MANAGER_PEER_ACCESS_DENIED";
      cleanup();
      void send({ type: "lyre.manager-peer.denied", code: fixed })
        .finally(() => socket.close(4003, fixed))
        .catch(() => {});
    };
    const failure = () => deny("MANAGER_PEER_UNAVAILABLE");
    const executePayload = async (raw: string, value: unknown) => {
      const review =
        typeof value === "object" &&
        value !== null &&
        "type" in value &&
        value.type === "lyre.manager-peer.review";
      const execution =
        typeof value === "object" &&
        value !== null &&
        "type" in value &&
        value.type === "lyre.manager-peer.execution";
      if (!review && !execution && Buffer.byteLength(raw) > MANAGER_PEER_REQUEST_BYTES)
        throw new Error("MANAGER_PEER_INVALID_REQUEST");
      let payload;
      if (review) payload = ManagerPeerReviewFrameSchema.parse(value);
      else if (execution) payload = ManagerPeerExecutionFrameSchema.parse(value);
      else payload = ManagerPeerExecuteSchema.parse(value);
      if (!admission) throw new Error("MANAGER_PEER_ACCESS_DENIED");
      const handle = admission;
      admission = undefined;
      clearTimeout(timer);
      timer = setTimeout(() => deny("MANAGER_PEER_EXPIRED"), 60000);
      timer.unref();
      const result = await service.execute(
        handle,
        payload.payload,
        "packet" in payload ? payload.packet : undefined,
      );
      const evidence =
        result.state === "completed"
          ? await ports?.privateEvidence(payload.payload, result)
          : undefined;
      if (
        evidence &&
        Buffer.byteLength(JSON.stringify(evidence.packet)) > MANAGER_PEER_PRIVATE_EVIDENCE_BYTES
      )
        throw new Error("MANAGER_PEER_INVALID_REQUEST");
      // The final fence may be asynchronous (it can queue a settled timeline read); a rejection
      // must deny the reply, so it is awaited rather than dropped.
      await evidence?.assertCurrent();
      await send({
        type: "lyre.manager-peer.result",
        result,
        ...(evidence ? { packet: evidence.packet } : {}),
      });
      state = "challenge";
    };
    const receive = (raw: unknown) => {
      if (active || !sockets.has(socket)) {
        deny("MANAGER_PEER_REPLAY");
        return;
      }
      active = true;
      void (async () => {
        const limit = state === "payload" ? MANAGER_PEER_REVIEW_BYTES : MANAGER_PEER_HEADER_BYTES;
        if (typeof raw !== "string" || Buffer.byteLength(raw) > limit)
          throw new Error("MANAGER_PEER_INVALID_REQUEST");
        const value: unknown = JSON.parse(raw);
        if (state === "payload") {
          await executePayload(raw, value);
        } else {
          const header = ManagerPeerHeaderSchema.parse(value);
          if (state === "challenge" && header.type === "lyre.manager-peer.challenge") {
            const challenge = service.issueChallenge(socket, header.request);
            requestId = challenge.requestId;
            await send({ type: "lyre.manager-peer.challenge", challenge });
            state = "proof";
          } else if (state === "proof" && header.type === "lyre.manager-peer.proof") {
            admission = await service.admit(socket, header.proof);
            socket.acceptSessionMessages?.();
            await send({ type: "lyre.manager-peer.admitted", requestId });
            state = "payload";
          } else throw new Error("MANAGER_PEER_REPLAY");
        }
        // The next challenge still owns a five-second proof deadline. An admitted
        // idle data socket may remain open while the separate issuer lease renews.
        if (sockets.has(socket)) resetForCurrentState();
      })()
        .catch((error) =>
          deny(error instanceof Error ? error.message : "MANAGER_PEER_ACCESS_DENIED"),
        )
        .finally(() => {
          active = false;
        });
    };
    function resetForCurrentState() {
      reset(state === "challenge" ? 60000 : 5000);
    }
    sockets.set(socket, cleanup);
    socket.on("message", receive);
    socket.on("close", cleanup);
    socket.on("error", failure);
    reset();
    receive(initial);
  }
  return {
    admissionMaxBytes: MANAGER_PEER_HEADER_BYTES,
    attach,
    close() {
      closed = true;
      for (const [socket, cleanup] of sockets) {
        cleanup();
        socket.close(1001, "MANAGER_PEER_UNAVAILABLE");
      }
    },
  };
}
