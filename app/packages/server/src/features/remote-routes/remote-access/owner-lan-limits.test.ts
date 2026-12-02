import type { WebSocket } from "ws";
import { expect, test } from "vitest";
import { ownerLanMessageLimits } from "./owner-lan-limits.js";

test.each([
  { readyState: 1, OPEN: 1 },
  { readyState: 1, OPEN: 1, _receiver: {} },
  { readyState: 1, OPEN: 1, _receiver: { _maxPayload: 0 } },
  { readyState: 3, OPEN: 1, _receiver: { _maxPayload: 1024 * 1024 } },
])("a changed ws receiver or closed socket cannot promote message limits: %j", (socket) => {
  const limits = ownerLanMessageLimits(socket as WebSocket);
  expect(() => limits.admitSession()).toThrow("OWNER_CONNECTION_FAILED");
  expect(limits.queuedBytes).toBe(1024 * 1024);
  expect(limits.bufferedBytes).toBe(1024 * 1024);
});
