import { isRelayQuotaReason } from "@getpaseo/client/internal/daemon-client";
import type { WebSocketLike } from "@getpaseo/client/internal/daemon-client-transport-types";
import { describe, expect, test } from "vitest";
import {
  createRelayQuotaReasonWebSocketFactory,
  RELAY_QUOTA_REASON,
  wrapSocketForRelayQuotaReason,
} from "./websocket-quota-reason";

class FakeSocket implements WebSocketLike {
  readyState = 1;
  binaryType: string | undefined;

  private readonly listeners = new Map<string, Set<(event: unknown) => void>>();

  send(): void {}

  close(): void {}

  addEventListener(event: string, listener: (event: unknown) => void): void {
    const listeners = this.listeners.get(event) ?? new Set();
    listeners.add(listener);
    this.listeners.set(event, listeners);
  }

  removeEventListener(event: string, listener: (event: unknown) => void): void {
    this.listeners.get(event)?.delete(listener);
  }

  listenerCount(event: string): number {
    return this.listeners.get(event)?.size ?? 0;
  }

  emit(event: string, payload: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) {
      listener(payload);
    }
  }
}

function reasonText(event: unknown): string {
  if (event instanceof Error) return event.message;
  if (typeof event === "string") return event;
  if (event && typeof event === "object" && "message" in event) {
    const message = (event as { message?: unknown }).message;
    return typeof message === "string" ? message : "";
  }
  return "";
}

describe("relay quota reason normalization", () => {
  test("normalizes observable 429 refusals to the reason the daemon client parks on", () => {
    const socket = new FakeSocket();
    const wrapped = createRelayQuotaReasonWebSocketFactory(() => socket)("wss://relay.example");
    const seen: unknown[] = [];
    wrapped.addEventListener?.("error", (event) => seen.push(event));
    wrapped.addEventListener?.("close", (event) => seen.push(event));

    socket.emit("error", { message: "HTTP error 429" });
    socket.emit("close", {
      code: 1006,
      reason: "Expected HTTP 101 response but was '429 Too Many Requests'",
    });

    expect(seen).toHaveLength(2);
    for (const event of seen) {
      expect(event).toBeInstanceOf(Error);
      expect(reasonText(event)).toBe(RELAY_QUOTA_REASON);
      expect(isRelayQuotaReason(reasonText(event))).toBe(true);
    }
  });

  test("normalizes a post-upgrade allowance close to the parked quota reason", () => {
    for (const reason of ["RELAY_REQUEST_ALLOWANCE_EXHAUSTED", "RELAY_ALLOWANCE_EXHAUSTED"]) {
      const socket = new FakeSocket();
      const wrapped = wrapSocketForRelayQuotaReason(socket);
      const seen: unknown[] = [];
      wrapped.addEventListener?.("close", (event) => seen.push(event));

      socket.emit("close", { code: 1013, reason });

      expect(seen).toHaveLength(1);
      expect(reasonText(seen[0])).toBe(RELAY_QUOTA_REASON);
      expect(isRelayQuotaReason(reasonText(seen[0]))).toBe(true);
    }
  });

  test("leaves a different relay refusal unchanged", () => {
    const socket = new FakeSocket();
    const wrapped = wrapSocketForRelayQuotaReason(socket);
    const seen: unknown[] = [];
    wrapped.addEventListener?.("close", (event) => seen.push(event));

    const original = { code: 1013, reason: "RELAY_TRAFFIC_UNAVAILABLE" };
    socket.emit("close", original);

    expect(seen[0]).toBe(original);
  });

  test("leaves an error without a quota signal unchanged", () => {
    const socket = new FakeSocket();
    const wrapped = wrapSocketForRelayQuotaReason(socket);
    const seen: unknown[] = [];
    wrapped.addEventListener?.("error", (event) => seen.push(event));

    const original = { message: "ECONNREFUSED 127.0.0.1:6767" };
    socket.emit("error", original);

    expect(seen).toHaveLength(1);
    expect(seen[0]).toBe(original);
    expect(isRelayQuotaReason(reasonText(original))).toBe(false);
  });

  test("removes the wrapped error listener on removal", () => {
    const socket = new FakeSocket();
    const wrapped = wrapSocketForRelayQuotaReason(socket);
    const seen: unknown[] = [];
    const listener = (event: unknown) => seen.push(event);

    wrapped.addEventListener?.("error", listener);
    expect(socket.listenerCount("error")).toBe(1);
    socket.emit("error", { message: "HTTP error 429" });
    expect(seen).toHaveLength(1);

    wrapped.removeEventListener?.("error", listener);
    expect(socket.listenerCount("error")).toBe(0);
    socket.emit("error", { message: "HTTP error 429" });
    expect(seen).toHaveLength(1);
  });
});
