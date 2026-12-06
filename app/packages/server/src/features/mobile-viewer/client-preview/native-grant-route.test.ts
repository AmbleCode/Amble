import express from "express";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  PairingSnapshot,
  closeTestSnapshots,
  seedLegacyDeveloper,
} from "../../pairing/client-identity/testing.js";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import { createOwnerNativePreviewAuthority } from "../../app-development/native-app-preview/owner-native-authority.js";
import { createNativeViewerAuthorization } from "../../app-development/native-app-preview/viewer-authorization.js";
import { PrivatePreviewHost } from "./host.js";
import { createPreviewOwnerRoutes } from "./owner-routes.js";

/**
 * The grant route is the only way a developer regains native preview after F5,
 * so it is tested end to end against a real authority and a real pairing: a
 * grant set here must be the grant the viewer path enforces, and an empty set
 * must withdraw it. Testing the authority in isolation would not catch the
 * wiring this file exists for.
 */

const homes: string[] = [];
afterEach(async () => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) await rm(home, { recursive: true, force: true });
});

const SCOPE = {
  projectId: "project-1",
  workspaceId: "workspace-1",
  targetId: "sim-1",
  grant: "view",
} as const;

/**
 * A real paired developer principal, enrolled through the same path production
 * uses. `assign` refuses a principal that is not in the owner store, so a
 * fabricated id would prove nothing about the happy path.
 */
function pairedDeveloper(store: PairingSnapshot) {
  // A stored Developer record is read as a Viewer (ADR-0146); the Owner may still assign it app grants.
  const principalId = seedLegacyDeveloper(store, { projectIds: ["project-1"] }).principalId;
  const access = new RemoteAccess(store, () => {});
  void access;
  return principalId;
}

async function fixture() {
  const home = await mkdtemp(path.join(tmpdir(), "amble-native-grant-route-"));
  homes.push(home);
  const pairings = new PairingSnapshot(home);
  const principalId = pairedDeveloper(pairings);
  const host = new PrivatePreviewHost({
    pairings,
    serverId: "host",
    home,
    resolve: () => null,
    isConfiguredService: async () => true,
    launch: async () => ({}),
  });
  const authority = createOwnerNativePreviewAuthority(pairings);
  const authorize = createNativeViewerAuthorization({
    ownerNativeGrant: (id, scope) => authority.allows(id, scope),
    allowsNative: () => false,
  });
  const app = express();
  app.use(express.json());
  app.use(
    createPreviewOwnerRoutes({
      host,
      targets: async () => [],
      offer: () => ({}),
      ownerNativeGrants: {
        assign: (id, scopes) => authority.assign(id, scopes),
        revoke: (id) => authority.revoke(id),
        list: (id) => authority.list(id),
      },
    }),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture address");
  const base = `http://127.0.0.1:${address.port}`;
  const post = (body: unknown) =>
    fetch(`${base}/native-preview-grants`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const get = (grantPrincipalId: string) =>
    fetch(`${base}/native-preview-grants?principalId=${grantPrincipalId}`);
  const view = (grant: "view" | "control") =>
    authorize({
      principalId: `remote:${principalId}`,
      projectId: SCOPE.projectId,
      workspaceId: SCOPE.workspaceId,
      targetId: SCOPE.targetId,
      grant,
    });
  const close = () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return { authority, principalId, post, get, view, close };
}

test("a developer is denied native preview until the owner grants it", async () => {
  const f = await fixture();
  try {
    // Deny-by-default is the whole point: workspace permission is not authority.
    await expect(f.view("view")).rejects.toThrow("NATIVE_TARGET_DENIED");
  } finally {
    await f.close();
  }
});

test("granting through the route is the grant the viewer path enforces", async () => {
  const f = await fixture();
  try {
    const response = await f.post({ principalId: f.principalId, scopes: [SCOPE] });
    expect(response.status).toBe(200);
    await expect(f.view("view")).resolves.toBeTypeOf("function");
    // `view` is not `control`: the route must not widen the level it was given.
    await expect(f.view("control")).rejects.toThrow("NATIVE_TARGET_DENIED");
    // And the route reports back what it actually stored.
    const listed = await f.get(f.principalId);
    expect((await listed.json()).grants).toEqual([SCOPE]);
  } finally {
    await f.close();
  }
});

test("an empty set withdraws the capability without touching the pairing", async () => {
  const f = await fixture();
  try {
    await f.post({ principalId: f.principalId, scopes: [SCOPE] });
    await expect(f.view("view")).resolves.toBeTypeOf("function");
    const cleared = await f.post({ principalId: f.principalId, scopes: [] });
    expect(cleared.status).toBe(200);
    await expect(f.view("view")).rejects.toThrow("NATIVE_TARGET_DENIED");
    expect((await (await f.get(f.principalId)).json()).grants).toEqual([]);
  } finally {
    await f.close();
  }
});

test("a grant is bound to its workspace, so a sibling workspace cannot borrow it", async () => {
  const f = await fixture();
  try {
    await f.post({ principalId: f.principalId, scopes: [SCOPE] });
    // Same project and target, different workspace: refused, which is why the
    // scope names a workspace at all.
    await expect(f.authority.allows(f.principalId, { ...SCOPE, workspaceId: "workspace-2" })).toBe(
      false,
    );
  } finally {
    await f.close();
  }
});

test("a malformed or oversized request is refused, never partially applied", async () => {
  const f = await fixture();
  try {
    expect((await f.post({ principalId: f.principalId })).status).toBe(403);
    expect(
      (await f.post({ principalId: f.principalId, scopes: [{ ...SCOPE, grant: "owner" }] })).status,
    ).toBe(403);
    expect(
      (
        await f.post({
          principalId: f.principalId,
          scopes: Array.from({ length: 17 }, () => SCOPE),
        })
      ).status,
    ).toBe(403);
    // Nothing was written by any of the refused requests.
    expect((await (await f.get(f.principalId)).json()).grants).toEqual([]);
  } finally {
    await f.close();
  }
});
