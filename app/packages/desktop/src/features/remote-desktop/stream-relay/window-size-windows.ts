import { spawn } from "node:child_process";
import type {
  StreamDenialCode,
  StreamWindowSizeRequest,
  StreamWindowSizeResult,
} from "@getpaseo/protocol/remote-desktop";
import { WINDOWS_WINDOW_SIZE_HELPER_SCRIPT } from "./window-size-windows-helper.js";

export type WindowsWindowSizeRequest = StreamWindowSizeRequest;
export type WindowsWindowSizeOutcome = StreamWindowSizeResult;

export interface WindowsWindowSizeController {
  bind(sessionId: string, rawSourceId: string): void;
  resize(sessionId: string, request: WindowsWindowSizeRequest): Promise<WindowsWindowSizeOutcome>;
  endSession(sessionId: string): void;
  close(): void;
}

export interface WindowsWindowSizeHelper {
  stdin: {
    write(chunk: string): unknown;
    end(): unknown;
    on?(event: "error", listener: () => void): unknown;
  };
  stdout: { on(event: "data", listener: (chunk: Buffer | string) => void): unknown };
  on(event: "error" | "exit", listener: () => void): unknown;
  kill(): unknown;
}

export interface WindowsWindowSizeOptions {
  platform?: NodeJS.Platform;
  spawnHelper?: () => WindowsWindowSizeHelper;
  responseTimeoutMs?: number;
  closeTimeoutMs?: number;
  maxPendingRequests?: number;
  isHostLocked?: () => boolean;
}

type HelperReply = WindowsWindowSizeOutcome | { status: "bound" | "ended" | "closed" };
type HelperCommand =
  | { kind: "bind"; sessionId: string; windowId: string }
  | ((WindowsWindowSizeRequest | { kind: "end" }) & { sessionId: string })
  | { kind: "close" };

interface Binding {
  sessionId: string;
  token: string;
  windowId: string | null;
  active: boolean;
  dispatched: boolean;
  denial: StreamDenialCode | null;
  ready: Promise<HelperReply>;
}

interface PendingRequest {
  id: number;
  command: HelperCommand;
  binding: Binding | null;
  cleanup: boolean;
  resolve(reply: HelperReply): void;
  settled: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

const HELPER_DENIALS = new Set<StreamDenialCode>([
  "STREAM_REVOKED",
  "STREAM_UNAVAILABLE",
  "STREAM_INPUT_DENIED",
  "STREAM_RESIZE_UNSUPPORTED",
  "STREAM_RESIZE_BUSY",
  "STREAM_RESIZE_FAILED",
  "STREAM_RESIZE_CHANGED",
]);
const MAX_HELPER_LINE_LENGTH = 65536;

function denied(code: StreamDenialCode): WindowsWindowSizeOutcome & { status: "denied" } {
  return { status: "denied", code };
}

function exactWindowId(rawSourceId: string): string | null {
  const match = /^window:([1-9][0-9]{0,18}):[0-9]+$/.exec(rawSourceId);
  if (!match || BigInt(match[1]) > 9223372036854775807n) return null;
  return match[1];
}

function validDimension(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 32768;
}

function parseReply(value: object): HelperReply | null {
  if (!("status" in value)) return null;
  if (value.status === "bound" || value.status === "ended" || value.status === "closed") {
    return { status: value.status };
  }
  if (
    value.status === "applied" &&
    "width" in value &&
    "height" in value &&
    validDimension(value.width) &&
    validDimension(value.height)
  ) {
    return { status: "applied", width: value.width, height: value.height };
  }
  if (value.status === "denied" && "code" in value) {
    for (const code of HELPER_DENIALS) {
      if (value.code === code) return denied(code);
    }
  }
  return null;
}

function spawnWindowsHelper(): WindowsWindowSizeHelper {
  return spawn(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_WINDOW_SIZE_HELPER_SCRIPT],
    { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
  );
}

/** Only the capture owner binds HWNDs; remote requests contain dimensions, never a target. */
export function createWindowsWindowSizeController(
  options: WindowsWindowSizeOptions = {},
): WindowsWindowSizeController {
  const platform = options.platform ?? process.platform;
  const spawnHelper = options.spawnHelper ?? spawnWindowsHelper;
  const responseTimeoutMs = options.responseTimeoutMs ?? 10000;
  const closeTimeoutMs = options.closeTimeoutMs ?? 1500;
  const maxPendingRequests = options.maxPendingRequests ?? 32;
  const isHostLocked = options.isHostLocked ?? (() => false);
  const bindings = new Map<string, Binding>();
  const owners = new Map<string, Binding>();
  const pending = new Map<number, PendingRequest>();
  const queue: PendingRequest[] = [];
  let child: WindowsWindowSizeHelper | null = null;
  let active: PendingRequest | null = null;
  let sequence = 0;
  let closed = false;
  let unavailable = false;
  let output = "";

  function mayMutate(): boolean {
    try {
      return isHostLocked() === false;
    } catch {
      // A failed lock-state read must not turn an unknown state into permission.
      return false;
    }
  }

  function settle(request: PendingRequest, reply: HelperReply): void {
    if (request.settled) return;
    request.settled = true;
    request.resolve(reply);
  }

  function dispose(helper: WindowsWindowSizeHelper): void {
    // EOF asks the helper to restore every remaining target; a hung app cannot hold quit open.
    const timer = setTimeout(() => helper.kill(), closeTimeoutMs);
    timer.unref();
    helper.on("exit", () => clearTimeout(timer));
    try {
      helper.stdin.end();
    } catch {
      clearTimeout(timer);
      helper.kill();
    }
  }

  function failHelper(code: StreamDenialCode): void {
    unavailable = true;
    const failed = child;
    child = null;
    for (const binding of bindings.values()) binding.denial = "STREAM_UNAVAILABLE";
    for (const request of pending.values()) {
      if (request.timer) clearTimeout(request.timer);
      settle(request, denied(request === active ? code : "STREAM_UNAVAILABLE"));
    }
    pending.clear();
    queue.length = 0;
    active = null;
    output = "";
    if (failed) dispose(failed);
  }

  function finish(request: PendingRequest, reply: HelperReply): void {
    if (request.timer) clearTimeout(request.timer);
    pending.delete(request.id);
    active = null;
    settle(request, reply);
    drain();
  }

  function receive(helper: WindowsWindowSizeHelper, chunk: Buffer | string): void {
    if (child !== helper) return;
    output += chunk.toString();
    if (output.length > MAX_HELPER_LINE_LENGTH) {
      failHelper("STREAM_RESIZE_FAILED");
      return;
    }
    let newline = output.indexOf("\n");
    while (newline >= 0) {
      const line = output.slice(0, newline).trim();
      output = output.slice(newline + 1);
      if (line) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(line);
        } catch {
          failHelper("STREAM_RESIZE_FAILED");
          return;
        }
        if (typeof parsed !== "object" || parsed === null || !("id" in parsed)) {
          failHelper("STREAM_RESIZE_FAILED");
          return;
        }
        if (active && parsed.id === active.id) {
          const reply = parseReply(parsed);
          if (!reply) {
            failHelper("STREAM_RESIZE_FAILED");
            return;
          }
          finish(active, reply);
        }
      }
      newline = output.indexOf("\n");
    }
  }

  function startHelper(): WindowsWindowSizeHelper {
    const helper = spawnHelper();
    child = helper;
    helper.stdout.on("data", (chunk) => receive(helper, chunk));
    function ended(): void {
      if (child === helper) failHelper("STREAM_UNAVAILABLE");
    }
    helper.on("error", ended);
    helper.on("exit", ended);
    helper.stdin.on?.("error", ended);
    return helper;
  }

  function drain(): void {
    if (active || unavailable) return;
    const request = queue.shift();
    if (!request) return;
    const revoked = !request.cleanup && (closed || !request.binding?.active);
    if (revoked) {
      pending.delete(request.id);
      settle(request, denied("STREAM_REVOKED"));
      drain();
      return;
    }
    active = request;
    request.timer = setTimeout(() => failHelper("STREAM_RESIZE_FAILED"), responseTimeoutMs);
    request.timer.unref();
    try {
      const helper = child ?? startHelper();
      if (request.binding && request.command.kind === "bind") request.binding.dispatched = true;
      const explicitMutation =
        !request.cleanup &&
        (request.command.kind === "resize" || request.command.kind === "restore");
      if (explicitMutation && !mayMutate()) {
        finish(request, denied("STREAM_INPUT_DENIED"));
        return;
      }
      helper.stdin.write(`${JSON.stringify({ id: request.id, ...request.command })}\n`);
    } catch {
      failHelper("STREAM_UNAVAILABLE");
    }
  }

  function enqueue(
    command: HelperCommand,
    binding: Binding | null,
    cleanup = false,
  ): Promise<HelperReply> {
    if (unavailable) return Promise.resolve(denied("STREAM_UNAVAILABLE"));
    if (!cleanup && pending.size >= maxPendingRequests) {
      return Promise.resolve(denied("STREAM_RESIZE_BUSY"));
    }
    return new Promise((resolve) => {
      const request: PendingRequest = {
        id: ++sequence,
        command,
        binding,
        cleanup,
        resolve,
        settled: false,
        timer: null,
      };
      pending.set(request.id, request);
      queue.push(request);
      drain();
    });
  }

  function cancel(binding: Binding): void {
    binding.active = false;
    for (const request of pending.values()) {
      if (request.binding !== binding || request.cleanup) continue;
      settle(request, denied("STREAM_REVOKED"));
      // Keep an already-dispatched operation serialized until its response or timeout.
      if (request === active) continue;
      pending.delete(request.id);
      const index = queue.indexOf(request);
      if (index !== -1) queue.splice(index, 1);
    }
  }

  function endSession(sessionId: string): void {
    const binding = bindings.get(sessionId);
    if (!binding) return;
    bindings.delete(sessionId);
    cancel(binding);
    if (binding.windowId && owners.get(binding.windowId) === binding)
      owners.delete(binding.windowId);
    // Ordered cleanup handles a resize that had already entered Win32 before end was received.
    if (binding.dispatched && child) {
      void enqueue({ kind: "end", sessionId: binding.token }, binding, true);
    }
  }

  return {
    bind(sessionId, rawSourceId) {
      endSession(sessionId);
      if (closed) return;
      const windowId = exactWindowId(rawSourceId);
      const binding: Binding = {
        sessionId,
        token: `window-size-${++sequence}`,
        windowId,
        active: true,
        dispatched: false,
        denial: null,
        ready: Promise.resolve(denied("STREAM_UNAVAILABLE")),
      };
      bindings.set(sessionId, binding);
      if (platform !== "win32" || !windowId) {
        binding.denial = "STREAM_RESIZE_UNSUPPORTED";
        return;
      }
      if (owners.has(windowId)) binding.denial = "STREAM_RESIZE_BUSY";
      else if (unavailable) binding.denial = "STREAM_UNAVAILABLE";
      if (binding.denial) return;
      owners.set(windowId, binding);
      binding.ready = enqueue({ kind: "bind", sessionId: binding.token, windowId }, binding).then(
        (reply) => {
          if (reply.status === "bound") return reply;
          const code = reply.status === "denied" ? reply.code : "STREAM_RESIZE_FAILED";
          binding.denial = code;
          if (windowId && owners.get(windowId) === binding) owners.delete(windowId);
          return denied(code);
        },
      );
    },
    async resize(sessionId, request) {
      if (closed) return denied("STREAM_REVOKED");
      if (platform !== "win32") return denied("STREAM_RESIZE_UNSUPPORTED");
      const binding = bindings.get(sessionId);
      if (!binding) return denied("STREAM_REVOKED");
      if (binding.denial) return denied(binding.denial);
      if (!mayMutate()) return denied("STREAM_INPUT_DENIED");
      if (request.kind === "resize") {
        const validSize = validDimension(request.width) && validDimension(request.height);
        const protocolSize =
          request.width >= 160 &&
          request.height >= 160 &&
          request.width <= 7680 &&
          request.height <= 7680;
        if (!validSize || !protocolSize) {
          return denied("STREAM_RESIZE_FAILED");
        }
      }
      const bound = await binding.ready;
      if (!binding.active || closed) return denied("STREAM_REVOKED");
      if (bound.status === "denied") return bound;
      const reply = await enqueue({ ...request, sessionId: binding.token }, binding);
      if (!binding.active || closed) return denied("STREAM_REVOKED");
      if (reply.status === "applied" || reply.status === "denied") return reply;
      return denied("STREAM_RESIZE_FAILED");
    },
    close() {
      if (closed) return;
      closed = true;
      for (const binding of bindings.values()) cancel(binding);
      bindings.clear();
      owners.clear();
      if (!child) return;
      const closing = child;
      void enqueue({ kind: "close" }, null, true).then(() => {
        if (child === closing) {
          child = null;
          dispose(closing);
        }
        return undefined;
      });
    },
    endSession,
  };
}
