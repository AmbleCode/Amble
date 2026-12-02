import { createHash } from "node:crypto";
import type { ManagerScope } from "@getpaseo/protocol/manager";
import {
  ManagerError,
  type ManagerAuthority,
  type ManagerDurablePrincipal,
} from "../manager/index.js";

export interface ManagerPrincipalSnapshot {
  permissions: readonly string[];
  developer?: { projectIds: readonly string[] };
}

export interface ManagerAuthorityPorts {
  principal(principalId: string): ManagerPrincipalSnapshot | null;
  assertHostCurrent?(): void;
}

function fingerprint(principal: ManagerPrincipalSnapshot, identity: string): string {
  let role = "granted";
  if (principal.developer) role = "developer";
  else if (principal.permissions.includes("daemon.manage")) role = "owner";
  const permissions = ["workspace.read", "workspace.write"].filter((permission) =>
    principal.permissions.includes(permission),
  );
  return createHash("sha256").update(JSON.stringify({ identity, role, permissions })).digest("hex");
}

/** Only the authenticated host/session composition may select a local owner anchor. */
export function captureManagerAuthority(
  ports: ManagerAuthorityPorts,
  input: {
    requestId: string;
    principalId?: string;
    localOwner?: boolean;
    origin: "user" | "coordinator" | "continuation";
    assertRequestCurrent?(): void;
    expectedAuthorityKey?: string;
    signal?: AbortSignal;
  },
): ManagerAuthority {
  const current = (): ManagerPrincipalSnapshot => {
    ports.assertHostCurrent?.();
    input.assertRequestCurrent?.();
    if (input.principalId) {
      const principal = ports.principal(input.principalId);
      if (principal) return principal;
    } else if (input.localOwner === true) {
      return {
        permissions: ["workspace.read", "workspace.write", "workspace.manage", "daemon.manage"],
      };
    }
    throw new ManagerError("MANAGER_ACCESS_DENIED");
  };
  const captured = current();
  const principalKey =
    !captured.developer && captured.permissions.includes("daemon.manage")
      ? "owner"
      : `device:${input.principalId}`;
  const identity = input.principalId ?? "local-owner";
  const authorityKey = fingerprint(captured, identity);
  if (input.expectedAuthorityKey && input.expectedAuthorityKey !== authorityKey)
    throw new ManagerError("MANAGER_ACCESS_DENIED");
  const assertCurrent = () => {
    const principal = current();
    if (
      fingerprint(principal, identity) !== authorityKey ||
      !principal.permissions.includes("workspace.write") ||
      !principal.permissions.includes("workspace.read")
    )
      throw new ManagerError("MANAGER_ACCESS_DENIED");
  };
  const assertScope = (scope: ManagerScope) => {
    assertCurrent();
    const principal = current();
    if (scope.kind === "host") {
      if (principal.developer || !principal.permissions.includes("daemon.manage"))
        throw new ManagerError("MANAGER_ACCESS_DENIED");
    } else if (principal.developer && !principal.developer.projectIds.includes(scope.projectId)) {
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    }
  };
  const durablePrincipal: ManagerDurablePrincipal = {
    principalKey,
    authorityKey,
    durable: true,
    ...(input.principalId ? { principalId: input.principalId } : {}),
  };
  return {
    principalKey,
    requestId: input.requestId,
    origin: input.origin,
    durablePrincipal,
    ...(input.signal ? { signal: input.signal } : {}),
    assertCurrent,
    assertScope,
    recheck: async () => {
      assertCurrent();
    },
  };
}

/** Restores a host reference, never the old session or a serialized permission list. */
export function restoreManagerAuthority(
  ports: ManagerAuthorityPorts,
  principal: ManagerDurablePrincipal,
  requestId: string,
): ManagerAuthority {
  const authority = captureManagerAuthority(ports, {
    requestId,
    principalId: principal.principalId,
    localOwner: !principal.principalId,
    origin: "continuation",
    expectedAuthorityKey: principal.authorityKey,
  });
  if (principal.principalKey !== authority.principalKey)
    throw new ManagerError("MANAGER_ACCESS_DENIED");
  return authority;
}
