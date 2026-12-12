// A guest's whole connection (ADR-0357, ADR-0385). It arrives on the existing encrypted LAN or
// relay door and stays here: it never becomes a daemon session, so no daemon request, broadcast or
// binary stream can reach it.
// The messages and their order follow bendavid/paseo-collab bc58ca1bdd (server/guest-session.ts;
// MIT License, Copyright (c) 2026 Josh Bendavid), modified for Amble: the encrypted channel is
// the computer's own, and what a guest may see or do is decided by the share service.
import {
  WorkspaceShareGuestFrameSchema,
  type WorkspaceShareGuestFrame,
  type WorkspaceShareHostFrame,
} from "@getpaseo/protocol/workspace-share";
import type { WorkspaceShareDiagnosticCode } from "@getpaseo/protocol/errors";
import { CODES, WorkspaceShareError, workspaceShareCode } from "./error.js";
import type { GuestHandle, WorkspaceShareService } from "./service.js";

export interface ShareDoorSocket {
  send(data: string): unknown;
  close(code?: number, reason?: string): void;
  on(event: "message" | "close" | "error", listener: (...args: unknown[]) => void): void;
}

const HELLO_BYTES = 2048;
/** Room for the longest prompt in any script once encoded. */
const REQUEST_BYTES = 128 * 1024;
const HELLO_MS = 15_000;
/** A guest says it is there every minute; this long without a word frees its place. */
const SILENCE_MS = 5 * 60_000;
/** Across all shares. */
const MAX_CONNECTIONS = 64;
const MAX_PENDING_PROMPTS = 8;
const CLOSE_CODE = 4003;

type Phase = "hello" | "joining" | "ready" | "closed";
type Hello = Extract<WorkspaceShareGuestFrame, { type: "amble.workspace-share.hello" }>;

function parseFrame(raw: unknown, limit: number): WorkspaceShareGuestFrame {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > limit)
    throw new WorkspaceShareError(CODES.DENIED);
  return WorkspaceShareGuestFrameSchema.parse(JSON.parse(raw));
}

export function createWorkspaceShareDoor(input: { service: Pick<WorkspaceShareService, "join"> }) {
  const { service } = input;
  let connections = 0;

  function attach(socket: ShareDoorSocket, initial: unknown): void {
    if (connections >= MAX_CONNECTIONS) {
      socket.close(CLOSE_CODE, CODES.RATE_LIMITED);
      return;
    }
    connections += 1;
    let phase: Phase = "hello";
    let guest: GuestHandle | undefined;
    let queue: Promise<void> = Promise.resolve();
    let pending = 0;
    let timer: NodeJS.Timeout | undefined;

    const arm = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => finish(CODES.UNAVAILABLE), ms);
      timer.unref?.();
    };
    const release = () => {
      if (phase === "closed") return;
      phase = "closed";
      connections -= 1;
      clearTimeout(timer);
      guest?.leave();
    };
    /** The single exit for outgoing frames: nothing leaves a closed connection. */
    const send = (frame: WorkspaceShareHostFrame) => {
      if (phase === "closed") return;
      try {
        void Promise.resolve(socket.send(JSON.stringify(frame))).catch(() => finish());
      } catch {
        finish();
      }
    };
    function finish(code?: WorkspaceShareDiagnosticCode) {
      if (phase === "closed") return;
      if (code) {
        try {
          const sent = socket.send(JSON.stringify({ type: "amble.workspace-share.closed", code }));
          void Promise.resolve(sent).catch(() => undefined);
        } catch {
          // The transport is already gone.
        }
      }
      release();
      socket.close(CLOSE_CODE, code ?? CODES.UNAVAILABLE);
    }

    async function join(hello: Hello): Promise<void> {
      const handle = await service.join(
        { shareId: hello.shareId, secret: hello.secret, name: hello.name },
        { send, closed: finish },
      );
      if ((phase as Phase) === "closed") {
        handle.leave();
        return;
      }
      guest = handle;
      phase = "ready";
      arm(SILENCE_MS);
      handle.start();
    }

    async function deliver(submit: (text: string) => Promise<void>, text: string): Promise<void> {
      try {
        await submit(text);
        send({ type: "amble.workspace-share.prompt_accepted" });
      } catch (error) {
        send({ type: "amble.workspace-share.prompt_rejected", code: workspaceShareCode(error) });
      }
    }

    function serve(from: GuestHandle, frame: WorkspaceShareGuestFrame): void {
      arm(SILENCE_MS);
      switch (frame.type) {
        case "amble.workspace-share.ping":
          return;
        case "amble.workspace-share.set_name":
          from.rename(frame.name);
          return;
        case "amble.workspace-share.prompt":
          // A view-only guest has no send action: asking to send is not a message, it is a breach.
          if (from.mode !== "send") {
            finish(CODES.DENIED);
            return;
          }
          if (++pending > MAX_PENDING_PROMPTS) {
            finish(CODES.RATE_LIMITED);
            return;
          }
          queue = queue.then(() => deliver(from.prompt, frame.text)).finally(() => (pending -= 1));
          return;
        default:
          finish(CODES.DENIED);
      }
    }

    function receive(raw: unknown): void {
      try {
        if (phase === "hello") {
          const hello = parseFrame(raw, HELLO_BYTES);
          if (hello.type !== "amble.workspace-share.hello")
            throw new WorkspaceShareError(CODES.DENIED);
          phase = "joining";
          arm(HELLO_MS);
          void join(hello).catch((error: unknown) =>
            finish(workspaceShareCode(error, CODES.DENIED)),
          );
        } else if (phase === "ready" && guest) {
          serve(guest, parseFrame(raw, REQUEST_BYTES));
        } else if (phase === "joining") {
          finish(CODES.DENIED);
        }
      } catch {
        // Unknown and malformed frames end the connection.
        finish(CODES.DENIED);
      }
    }

    socket.on("close", () => release());
    socket.on("error", () => finish());
    socket.on("message", receive);
    arm(HELLO_MS);
    receive(initial);
  }

  return { attach };
}

export type WorkspaceShareDoor = ReturnType<typeof createWorkspaceShareDoor>;
