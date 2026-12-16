import { expect, test, vi } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import { hashDaemonPassword } from "./auth.js";

test("an owner bearer on raw loopback TCP cannot fall through into local owner authority", async () => {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype);
  server.passwordStore = new DaemonPasswordStore();
  server.attachSocket = vi.fn();
  const ws = { close: vi.fn() };
  await server.attachAuthenticatedSocket(ws, {
    socket: { remoteAddress: "127.0.0.1" },
    headers: { "sec-websocket-protocol": "paseo.bearer.retained-owner-credential" },
  });
  expect(server.attachSocket).not.toHaveBeenCalled();
  expect(ws.close).toHaveBeenCalledWith(4003, "OWNER_REPAIR_REQUIRED");
});

test("raw loopback retains explicit local development and configured password admission", async () => {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype);
  server.passwordStore = new DaemonPasswordStore();
  const order: string[] = [];
  server.attachSocket = vi.fn(() => {
    order.push("attached");
  });
  const ws = {
    close: vi.fn(),
    pause: vi.fn(() => {
      order.push("paused");
    }),
    resume: vi.fn(() => {
      order.push("resumed");
    }),
  };
  const request = { socket: { remoteAddress: "127.0.0.1" }, headers: {} };
  await server.attachAuthenticatedSocket(ws, request);
  server.passwordStore = new DaemonPasswordStore({
    initialHash: hashDaemonPassword("local-password"),
  });
  await server.attachAuthenticatedSocket(ws, {
    ...request,
    headers: { "sec-websocket-protocol": "paseo.bearer.local-password" },
  });
  expect(server.attachSocket).toHaveBeenCalledTimes(2);
  expect(order).toEqual(["paused", "attached", "resumed", "paused", "attached", "resumed"]);
  expect(ws.close).not.toHaveBeenCalled();
});

test("raw loopback stays paused until asynchronous attachment completes", async () => {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype);
  server.passwordStore = new DaemonPasswordStore();
  let finishAttachment!: () => void;
  const attached = new Promise<void>((resolve) => {
    finishAttachment = resolve;
  });
  server.attachSocket = vi.fn(() => attached);
  const ws = { close: vi.fn(), pause: vi.fn(), resume: vi.fn() };
  const pending = server.attachAuthenticatedSocket(ws, {
    socket: { remoteAddress: "127.0.0.1" },
    headers: {},
  });
  expect(ws.pause).toHaveBeenCalledTimes(1);
  expect(server.attachSocket).toHaveBeenCalledTimes(1);
  expect(ws.resume).not.toHaveBeenCalled();
  finishAttachment();
  await pending;
  expect(ws.resume).toHaveBeenCalledTimes(1);
  expect(ws.close).not.toHaveBeenCalled();
});

test("raw loopback resumes when attachment rejects without accepting a session", async () => {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype);
  server.passwordStore = new DaemonPasswordStore();
  server.attachSocket = vi.fn().mockRejectedValue(new Error("attachment denied"));
  const ws = { close: vi.fn(), pause: vi.fn(), resume: vi.fn() };
  await expect(
    server.attachAuthenticatedSocket(ws, { socket: { remoteAddress: "127.0.0.1" }, headers: {} }),
  ).rejects.toThrow("attachment denied");
  expect(ws.pause).toHaveBeenCalledTimes(1);
  expect(ws.resume).toHaveBeenCalledTimes(1);
  expect(server.attachSocket).toHaveBeenCalledTimes(1);
});
