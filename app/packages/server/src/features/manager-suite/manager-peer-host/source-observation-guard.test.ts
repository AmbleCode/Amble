import { expect, test } from "vitest";
import { ManagerPeerError } from "../manager-peer/index.js";
import { createManagerPeerObservationGuard, MANAGER_PEER_CAPTURE_WINDOW_MS } from "./source.js";

// Owner decision: a finished terminal's observation may outlive the capture window, its
// identity may not. Running observations keep the window. See source.ts createManagerPeerObservationGuard.

test("an expired observation still proves identity for a finished terminal", () => {
  const observedAt = 1_000;
  const guard = createManagerPeerObservationGuard(
    () => {},
    observedAt,
    () => observedAt + MANAGER_PEER_CAPTURE_WINDOW_MS,
  );

  expect(() => guard.full()).toThrow(expect.objectContaining({ code: "MANAGER_PEER_EXPIRED" }));
  expect(() => guard.identity()).not.toThrow();
});

test("an expired running observation is still refused", () => {
  const observedAt = 1_000;
  const guard = createManagerPeerObservationGuard(
    () => {},
    observedAt,
    () => observedAt + MANAGER_PEER_CAPTURE_WINDOW_MS + 1,
  );

  // Running state uses `full`; the age is never waived for it.
  expect(() => guard.full()).toThrow("MANAGER_PEER_EXPIRED");
});

test("a finished terminal's relaxed guard still refuses a changed identity", () => {
  const guard = createManagerPeerObservationGuard(
    () => {
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    },
    1_000,
    () => 60_000,
  );

  expect(() => guard.identity()).toThrow("MANAGER_PEER_REVOKED");
  expect(() => guard.full()).toThrow("MANAGER_PEER_REVOKED");
});
