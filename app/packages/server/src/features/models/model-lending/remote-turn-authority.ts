import { localOwnerPrincipal } from "../../../server/authorization/local-owner.js";
import {
  providerAccountSharingPolicy,
  type ProviderAccountSharingMetadata,
} from "./eligibility.js";

export interface RemoteTurnAuthority {
  /** The chat's current provider. Absent while no chat or saved record is known. */
  provider: string | undefined;
  definition(provider: string): ProviderAccountSharingMetadata | undefined;
  principalId: string | undefined;
  /** Live lookup of a paired principal; throws or returns undefined once revoked. */
  revalidate: ((principalId: string) => { permissions: readonly string[] } | undefined) | undefined;
  /** Whether this connection was admitted with host management. */
  admittedToManage: boolean;
  /** A Hub relationship is host-wired and keeps its own rules; this check does not cover it. */
  hubExecution: boolean;
  /** Called with the reason just before a turn is refused, so a denial can be explained in logs. */
  onDenied?: (reason: RemoteTurnDenial) => void;
}

export interface RemoteTurnDenial {
  provider: string;
  knownProvider: boolean;
  policy: "local-only" | "owner-only";
  admittedToManage: boolean;
  principalHasManage: boolean;
}

/**
 * May another device run a turn in this chat now? Throws when it may not. It deliberately ignores
 * whether the connection is still open, so a phone that goes to sleep keeps its own turn.
 */
export function assertRemoteTurnAuthority(input: RemoteTurnAuthority): void {
  if (input.hubExecution) return;
  const principal = livePrincipal(input);
  if (input.principalId && !principal?.permissions.includes("workspace.write"))
    throw new Error("ACCESS_DENIED");
  if (input.provider === undefined) return;
  const definition = input.definition(input.provider);
  // A provider this computer does not list yet (an account added moments ago, a plugin still
  // loading) is not a sharing decision. It is held to the owner-only rule: a device with host
  // management gets the ordinary provider answer, and nobody else is offered more than before.
  const policy = definition
    ? providerAccountSharingPolicy(input.provider, definition)
    : "owner-only";
  if (policy === "lendable") return;
  const principalHasManage = principal?.permissions.includes("daemon.manage") === true;
  if (policy === "owner-only" && input.admittedToManage && principalHasManage) return;
  input.onDenied?.({
    provider: input.provider,
    knownProvider: definition !== undefined,
    policy,
    admittedToManage: input.admittedToManage,
    principalHasManage,
  });
  throw new Error("REMOTE_MODEL_DENIED");
}

function livePrincipal({ principalId, revalidate }: RemoteTurnAuthority) {
  if (!principalId) return undefined;
  try {
    return localOwnerPrincipal(principalId) ?? revalidate?.(principalId);
  } catch {
    return undefined;
  }
}
