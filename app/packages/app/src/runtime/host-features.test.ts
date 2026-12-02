import { expect, test } from "vitest";
import type { DaemonServerInfo } from "@/stores/session-store";
import {
  hostSupportsFeature,
  selectHostFeature,
  type HostFeatureSessionState,
} from "./host-features";

function serverInfo(
  features: Record<string, unknown>,
  permissions: string[] = [],
): DaemonServerInfo {
  return { features, permissions } as unknown as DaemonServerInfo;
}

function stateWith(
  sessions: Record<string, { serverInfo: DaemonServerInfo | null } | undefined>,
): HostFeatureSessionState {
  return { sessions };
}

test("the update capability is a host advertisement the client cannot infer", () => {
  const owner = serverInfo({ omniRouteRuntimeUpdate: true }, ["daemon.manage", "access.manage"]);
  // A developer session carries manage-adjacent permissions but no daemon.manage, and the
  // host withholds the capability from it. Only the advertisement decides.
  const developer = serverInfo({}, ["workspace.read", "workspace.write", "daemon.read"]);
  const state = stateWith({ owner: { serverInfo: owner }, developer: { serverInfo: developer } });
  expect(selectHostFeature(state, "owner", "omniRouteRuntimeUpdate")).toBe(true);
  expect(selectHostFeature(state, "developer", "omniRouteRuntimeUpdate")).toBe(false);
  expect(hostSupportsFeature(owner, "omniRouteRuntimeUpdate")).toBe(true);
  expect(hostSupportsFeature(null, "omniRouteRuntimeUpdate")).toBe(false);
});

test("COMPAT(lyreWireNames): a v0.1.11 host's lyreRouting counts as ambleRouting", () => {
  expect(hostSupportsFeature(serverInfo({ lyreRouting: true }), "ambleRouting")).toBe(true);
  expect(hostSupportsFeature(serverInfo({ ambleRouting: true }), "ambleRouting")).toBe(true);
  expect(hostSupportsFeature(serverInfo({ lyreRouting: false }), "ambleRouting")).toBe(false);
  expect(hostSupportsFeature(serverInfo({}), "ambleRouting")).toBe(false);
});
