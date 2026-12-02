import { expect, test } from "vitest";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { DeviceSchema, PrincipalSchema, SnapshotSchema } from "./schema.js";

test("build downloads are an optional explicit persisted grant; old devices stay denied", () => {
  const device = {
    id: "viewer",
    label: "Viewer",
    hash: "a".repeat(64),
    revoked: false,
    target: { workspaceId: "workspace", scriptName: "amble-local-publish:app" },
  };
  expect(DeviceSchema.parse(device).allowBuildDownloads).toBeUndefined();
  expect(DeviceSchema.parse({ ...device, allowBuildDownloads: true }).allowBuildDownloads).toBe(
    true,
  );
  expect(DeviceSchema.safeParse({ ...device, allowBuildDownloads: "true" }).success).toBe(false);
});

const principal = {
  id: "owner",
  label: "Owner device",
  hash: "c".repeat(64),
  permissions: [...OWNER_PERMISSIONS],
  revoked: false,
};

test("a pairing written before the native grant field still parses, and grants nothing", () => {
  const parsed = PrincipalSchema.parse(principal);
  expect(parsed.nativePreviewGrants).toBeUndefined();
  expect(
    SnapshotSchema.parse({
      version: 1,
      generation: 3,
      owners: [parsed],
      previews: [],
      links: [],
    }).owners[0]?.nativePreviewGrants,
  ).toBeUndefined();
});

test("an explicit native grant list is stored on the owner record", () => {
  const scope = {
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    grant: "control",
  };
  expect(
    PrincipalSchema.parse({ ...principal, nativePreviewGrants: [scope] }).nativePreviewGrants,
  ).toEqual([scope]);
});

test("a malformed, overlong or unknown-field native grant list is rejected", () => {
  const scope = {
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    grant: "control",
  };
  // Absent workspace scope: the record would be satisfiable by a second
  // workspace exposing the same target id.
  expect(() =>
    PrincipalSchema.parse({
      ...principal,
      nativePreviewGrants: [{ projectId: "project", targetId: "target", grant: "control" }],
    }),
  ).toThrow();
  expect(() =>
    PrincipalSchema.parse({ ...principal, nativePreviewGrants: [{ ...scope, grant: "owner" }] }),
  ).toThrow();
  expect(() =>
    PrincipalSchema.parse({ ...principal, nativePreviewGrants: [{ ...scope, unexpected: 1 }] }),
  ).toThrow();
  expect(() =>
    PrincipalSchema.parse({
      ...principal,
      nativePreviewGrants: Array.from({ length: 17 }, () => scope),
    }),
  ).toThrow();
});

test("a newer daemon's grant field is dropped, not misread, by this schema", () => {
  // Non-strict PrincipalSchema plus an optional field means a rollback ignores
  // the grant and therefore denies native preview instead of widening it.
  const parsed = PrincipalSchema.parse({ ...principal, nativePreviewGrants: undefined, extra: 1 });
  expect("extra" in parsed).toBe(false);
  expect(parsed.nativePreviewGrants).toBeUndefined();
});
