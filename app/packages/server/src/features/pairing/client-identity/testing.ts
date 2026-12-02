import {
  createSigningIdentity,
  identityAuthorityDigest,
  signClientIdentity,
  performIdentityOperation,
} from "@getpaseo/relay/e2ee";
import { IdentityProofSession } from "./proof.js";
import type { IdentityOperation } from "@getpaseo/protocol/client-identity";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import type { PreviewAccess } from "../../mobile-viewer/client-preview/access.js";
import { PairingSnapshot as ActualPairingSnapshot, type PairingFaults } from "./snapshot.js";
import { createRequire } from "node:module";
import path from "node:path";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { DEVELOPER_PERMISSIONS } from "@getpaseo/protocol/developer-access";
import type { Principal } from "./schema.js";
const snapshots = new Set<ActualPairingSnapshot>();
export class PairingSnapshot extends ActualPairingSnapshot {
  constructor(home: string, faults?: PairingFaults, deviceLimit?: () => number) {
    super(home, faults, deviceLimit);
    snapshots.add(this);
  }
}
export function closeTestSnapshots() {
  for (const snapshot of snapshots) snapshot.close();
  snapshots.clear();
}
export function pairingTestSql(home: string, sql: string, ...parameters: unknown[]) {
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
    DatabaseSync: new (file: string) => {
      prepare(sql: string): {
        get(...args: unknown[]): Record<string, unknown> | undefined;
        run(...args: unknown[]): unknown;
      };
      close(): void;
    };
  };
  const database = new DatabaseSync(path.join(home, "client-pairings.v1.sqlite"));
  try {
    return sql.startsWith("SELECT")
      ? database.prepare(sql).get(...parameters)
      : database.prepare(sql).run(...parameters);
  } finally {
    database.close();
  }
}
export function enrollTest(
  access: RemoteAccess,
  code: string,
  deviceModel?: string,
): ReturnType<RemoteAccess["enroll"]>;
export function enrollTest(
  access: PreviewAccess,
  code: string,
): ReturnType<PreviewAccess["enroll"]>;
export function enrollTest(
  access: RemoteAccess | PreviewAccess,
  code: string,
  deviceModel?: string,
) {
  return access instanceof RemoteAccess
    ? access.enroll(code, verifiedTestIdentity(code, "owner.enroll"), deviceModel)
    : access.enroll(code, verifiedTestIdentity(code, "preview.enroll"));
}
/** Real signing/verification fixture; never bypasses proof validation. */
export function verifiedTestIdentity(
  authority = "test",
  operation: IdentityOperation = "owner.enroll",
  key = createSigningIdentity(),
) {
  const session = new IdentityProofSession("test-host");
  const challenge = session.issue(
    {
      type: "lyre.identity.challenge",
      operation,
      authorityDigest: identityAuthorityDigest(authority),
      publicKey: key.publicKey,
    },
    operation.startsWith("owner.") ? "owner" : "preview",
  );
  return session.consume(operation, authority, {
    signature: signClientIdentity(key.seed, challenge),
  });
}
export function identityWireRequest(
  request: (input: unknown) => Promise<unknown>,
  input: unknown,
  host = "host",
) {
  const body = input as { type?: string; code?: string };
  if (body.type === "lyre.owner.enroll" || body.type === "lyre.preview.enroll")
    return performIdentityOperation(
      request,
      createSigningIdentity(),
      host,
      body.type === "lyre.owner.enroll" ? "owner.enroll" : "preview.enroll",
      body.code!,
      body,
    );
  return request(input);
}

/**
 * Write the record an earlier build stored for a Developer pairing (project-scoped owner-family
 * principal with the Developer permission preset). The Developer role is retired (ADR-0146), so
 * no current code can issue one; tests use this to prove that such a record is read as a Viewer.
 */
export function seedLegacyDeveloper(
  store: ActualPairingSnapshot,
  input: { projectIds?: string[]; label?: string; extra?: Partial<Principal> } = {},
) {
  const credential = randomBytes(32).toString("base64url");
  const principal: Principal = {
    id: randomUUID(),
    label: input.label ?? "Developer device",
    hash: createHash("sha256").update(credential).digest("hex"),
    permissions: [...DEVELOPER_PERMISSIONS],
    projectIds: input.projectIds ?? ["approved"],
    revoked: false,
    pairedBy: "Test host",
    pairedAt: Date.now(),
    ...input.extra,
  };
  store.transaction((state) => {
    state.owners.push(principal);
    state.links.push({
      family: "owner",
      grantId: principal.id,
      publicKey: createSigningIdentity().publicKey,
    });
  });
  return { principalId: principal.id, credential };
}
