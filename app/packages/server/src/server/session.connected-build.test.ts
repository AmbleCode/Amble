import { expect, test, vi } from "vitest";
import { Session } from "./session.js";
import { SessionAuthorization } from "./authorization/index.js";
import {
  ConnectedBuildService,
  type ConnectedBuildAuthority,
} from "../features/native-builds/connected-build/index.js";

// Amble has one Owner (plus the App-Only viewer), so connected-build authority is the
// Owner's live read and write grant. The Developer principal/resource-policy inputs of the
// original fixture are not carried, and neither is its native-export test: the native
// development host is not composed into Session on this branch.
function fixture() {
  const session: Session = Object.create(Session.prototype);
  const service: ConnectedBuildService = Object.create(ConnectedBuildService.prototype);
  const socket = {};
  const source = new AbortController();
  const grant = new AbortController();
  const workspace = {
    workspaceId: "workspace",
    projectId: "project",
    cwd: "C:/approved",
    archivedAt: null,
    untrustedSource: undefined as unknown,
  };
  const project = { projectId: "project", rootPath: "C:/approved", archivedAt: null };
  const workspaceRegistry = { get: vi.fn(async () => workspace) };
  const projectRegistry = { get: vi.fn(async () => project) };
  const placementIdentities = new Map<string, string>();
  Object.assign(session, {
    connectedBuild: service,
    connectedBuildLifetime: grant,
    authorization: new SessionAuthorization(["workspace.read", "workspace.write"]),
    isCleanedUp: false,
    viewerDesktop: false,
    clientSources: new Map([[socket, {}]]),
    delivery: { currentSource: socket, requestSignal: source.signal },
    workspaceRegistry,
    projectRegistry,
    placementIdentities,
    // The fixture changes placements directly instead of through registry mutation events.
    observePlacements: () => {},
  });
  const authority = () =>
    (
      session as unknown as {
        connectedBuildAuthority(
          id: string,
          service: ConnectedBuildService,
        ): Promise<ConnectedBuildAuthority | null>;
      }
    ).connectedBuildAuthority("workspace", service);
  return {
    session,
    authority,
    workspace,
    source,
    grant,
    revoke: () => {
      Object.assign(session, { authorization: new SessionAuthorization([]) });
    },
    rebind: () => {
      placementIdentities.set("workspace:workspace", "moved");
    },
  };
}

test("connected build authority binds the actual source, Owner and registry placement", async () => {
  const f = fixture();
  const authority = await f.authority();
  expect(authority?.principalId).toBe("local-owner");
  expect(authority?.current()).toBe(true);
  expect(await authority?.authorize()).toBe(true);
  f.rebind();
  expect(authority?.current()).toBe(false);
  expect(await authority?.authorize()).toBe(false);
});

test.each(["source", "grant", "permission"])(
  "connected build retires retained %s authority",
  async (kind) => {
    const f = fixture();
    const authority = await f.authority();
    expect(authority).not.toBeNull();
    if (kind === "source") f.source.abort();
    if (kind === "grant") f.grant.abort();
    if (kind === "permission") f.revoke();
    expect(authority?.current()).toBe(false);
    expect(await authority?.authorize()).toBe(false);
  },
);

test("connected build does not infer authority from viewer access or a missing source", async () => {
  const viewer = fixture();
  Object.assign(viewer.session, {
    viewerDesktop: true,
    authorization: new SessionAuthorization(["workspace.read", "workspace.write"], true),
  });
  expect(await viewer.authority()).toBeNull();
  const detached = fixture();
  Object.assign(detached.session, { delivery: { currentSource: undefined } });
  expect(await detached.authority()).toBeNull();
});

test("connected build rechecks source trust instead of allowing an existing grant to override it", async () => {
  const f = fixture();
  const authority = await f.authority();
  expect(await authority?.authorize()).toBe(true);
  f.workspace.untrustedSource = { reason: "untrusted" };
  expect(await authority?.authorize()).toBe(false);
});
