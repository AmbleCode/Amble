import { expect, test } from "vitest";
import {
  resolveAttestedViewingRoute,
  isTimeMeteredViewingRoute,
  isUnmeteredViewingRoute,
  privatePreviewViewingRoute,
} from "./route.js";

test.each([
  { external: true, peer: "local_ipc", attestedRoute: "lan", expected: "lan", free: true },
  { external: true, peer: "local_ipc", attestedRoute: "overlay", expected: "overlay", free: false },
  { external: true, peer: "local_ipc", expected: "unknown", free: false },
  { external: true, peer: "loopback", expected: "unknown", free: false },
  { external: false, peer: "local_ipc", expected: "local-ipc", free: true },
  { external: false, peer: "loopback", expected: "local-loopback", free: true },
  { external: false, peer: "external", expected: "unknown", free: false },
  {
    external: true,
    peer: "external",
    transport: "relay",
    attestedRoute: "lan",
    expected: "relay",
    free: false,
  },
  {
    external: true,
    peer: "external",
    transport: "hub",
    attestedRoute: "lan",
    expected: "unknown",
    free: false,
  },
  {
    external: true,
    peer: "external",
    attestedRoute: "direct-wan",
    expected: "direct-wan",
    free: false,
  },
] as const)(
  "host socket provenance $expected cannot be inferred from a direct label",
  ({ expected, free, ...input }) => {
    const route = resolveAttestedViewingRoute(input);
    expect(route).toBe(expected);
    expect(isUnmeteredViewingRoute(route)).toBe(free);
  },
);

test.each([undefined, "rtc", "overlay", "direct-wan", "lan", "local-ipc", "garbage"])(
  "unknown private-preview transport %s cannot impersonate peer-checked LAN",
  (transport) => expect(isUnmeteredViewingRoute(privatePreviewViewingRoute(transport))).toBe(false),
);
test.each(["local", "direct"])(
  "trusted private-preview ingress %s retains its exemption",
  (transport) => {
    expect(isUnmeteredViewingRoute(privatePreviewViewingRoute(transport))).toBe(true);
  },
);

// Review115 C1: a local label alone cannot attest an external physical peer.
test.each([
  { peer: "external", attestedRoute: "local-ipc", expected: "unknown" },
  { peer: "external", attestedRoute: "local-loopback", expected: "unknown" },
  { peer: "local_ipc", attestedRoute: "local-ipc", expected: "local-ipc" },
  { peer: "loopback", attestedRoute: "local-loopback", expected: "local-loopback" },
  { peer: "loopback", attestedRoute: "local-ipc", expected: "unknown" },
  { peer: "local_ipc", attestedRoute: "local-loopback", expected: "unknown" },
] as const)(
  "successor97b external $peer claiming $attestedRoute needs matching local proof",
  ({ expected, ...input }) => {
    const route = resolveAttestedViewingRoute({ ...input, external: true });
    expect(route).toBe(expected);
    expect(isUnmeteredViewingRoute(route)).toBe(expected !== "unknown");
  },
);

// Monthly viewing hours count only traffic Amble carries. A user's own overlay or a direct
// connection costs nothing and Free keeps both, so neither may reserve plan time.
test.each([
  { route: "relay", counted: true },
  { route: "unknown", counted: true },
  { route: "lan", counted: false },
  { route: "local-ipc", counted: false },
  { route: "local-loopback", counted: false },
  { route: "overlay", counted: false },
  { route: "direct-wan", counted: false },
] as const)("route $route counts against monthly viewing hours: $counted", ({ route, counted }) => {
  expect(isTimeMeteredViewingRoute(route)).toBe(counted);
});

test("a missing or forged route label is counted, never exempt", () => {
  for (const route of [undefined, null, "", "Overlay", "garbage", 7])
    expect(isTimeMeteredViewingRoute(route)).toBe(true);
});

test("an overlay is exempt from the timer but is still not a LAN route", () => {
  expect(isTimeMeteredViewingRoute("overlay")).toBe(false);
  expect(isUnmeteredViewingRoute("overlay")).toBe(false);
});
