import type { AgentOwner } from "../../../server/agent/agent-owner.js";

export interface MessageAgent {
  workspaceId?: string | null;
  archivedAt?: string | null;
  /** A hidden helper agent, which tools never show. */
  internal?: boolean;
  owner?: AgentOwner;
  restartRecovery?: { principalId?: string } | null;
  provider?: string;
  config?: { model?: string | null } | null;
}
interface Principal {
  permissions: readonly string[];
  /** Present on a project-scoped Developer principal, which is never an Owner. */
  developer?: object;
}

/**
 * The connection that carries a request, as proven by its server-side session record.
 * Built only by the Session from its authenticated principal; never from request fields.
 */
export interface OwnerConnectionActor {
  principalId: string;
  /** Audit rows already emitted for this send, so re-checks do not repeat them. */
  audited?: Set<string>;
  /** Throws when the connection is no longer an authenticated Owner (revoked, downgraded, closed). */
  assertCurrent(): void;
}

export interface AuthorityAuditEntry {
  /**
   * APPLIED: an Owner connection's authority replaced another stored credential.
   * ADOPTED: an agent's dead stored owner was replaced by a live Owner (see `adoptOwner`).
   */
  code: "OWNER_AUTHORITY_APPLIED" | "OWNER_AUTHORITY_ADOPTED";
  actorPrincipalId: string;
  agentId: string;
  storedOwner: string;
  sourceAgentId: string;
}

export interface AgentMessageAuthorityDependencies<A extends MessageAgent = MessageAgent> {
  read(agentId: string): Promise<A | null | undefined>;
  workspaceActive(workspaceId: string): Promise<boolean>;
  requirePrincipal(principalId: string): Principal;
  /**
   * Whether the sender may learn about this agent. Only decides how a refused send is worded;
   * it never allows one. Absent when nothing narrows what a sender may see.
   */
  mayRead?(sourceAgentId: string, targetAgentId: string): Promise<boolean>;
  /**
   * Records a live Owner as an agent's stored owner. Only called for an agent whose stored
   * owner credential is revoked or unknown, after the Owner was re-checked live. The host
   * decides whether the record may change (for example, it never touches the local owner)
   * and returns false when it left the record alone, so nothing is audited as a change.
   * Healing is best effort: a failure never blocks the request that was already authorized.
   */
  adoptOwner?(agentId: string, principalId: string): Promise<boolean | void>;
  audit(entry: AuthorityAuditEntry): void;
}

const CREDENTIAL_DENIED = "OWNER_CREDENTIAL_DENIED";
const ACCESS_DENIED = "DEVELOPER_ACCESS_DENIED";
const isCredentialDenied = (error: unknown): boolean =>
  error instanceof Error && error.message === CREDENTIAL_DENIED;

/**
 * The principals an agent may act under, most authoritative first: its stored owner
 * credential, then the live session that last drove it. `restartRecovery.principalId` is
 * written by the host from an authenticated session on each user turn, never from request
 * fields. Re-pairing a device revokes its old grant, which strands the stored owner of every
 * agent created under it; the driving session is what still proves who is acting.
 */
const messagePrincipalIds = (agent: MessageAgent): string[] => {
  const ids: string[] = [];
  if (agent.owner?.kind === "device") ids.push(agent.owner.principalId);
  const driver = agent.restartRecovery?.principalId;
  if (driver && !ids.includes(driver)) ids.push(driver);
  return ids;
};

interface LivePrincipal {
  id: string;
  principal: Principal;
  index: number;
}

/**
 * The first candidate that is still live. Only a revoked or unknown credential moves on to
 * the next candidate; any other failure is a real error and propagates. When none is live the
 * first denial is returned so callers deny exactly as they did before.
 */
function firstLivePrincipal(
  ids: readonly string[],
  requirePrincipal: (principalId: string) => Principal,
): LivePrincipal | { denied: unknown } {
  let denied: unknown;
  for (const [index, id] of ids.entries()) {
    try {
      return { id, principal: requirePrincipal(id), index };
    } catch (error) {
      if (!isCredentialDenied(error)) throw error;
      denied ??= error;
    }
  }
  return { denied };
}

/**
 * The Owner / Viewer split for a live principal. Only two roles remain (Owner and Viewer; Team
 * members are Viewers). An Owner holds the full Owner permission set, so the check is not a
 * second credential test: liveness (revoked or unknown credentials) is proved by
 * `requirePrincipal`, which throws before this runs. A Viewer or app-only principal, or a
 * record downgraded below Owner, never becomes an Owner. COMPAT(developerRole): a stored
 * Developer grant (marker, and never `daemon.manage`) is likewise never widened to Owner.
 */
export function isOwnerPrincipal(
  principal: { permissions: readonly string[]; developer?: object } | null | undefined,
): boolean {
  return (
    !!principal &&
    !principal.developer &&
    principal.permissions.includes("daemon.manage") &&
    principal.permissions.includes("workspace.write")
  );
}

interface Adoption {
  principalId: string;
  storedOwner: string;
}

/** The state of one authorization check, shared by the helpers below. */
interface Check<A extends MessageAgent> {
  sourceAgentId: string;
  targetAgentId: string;
  target: A;
  ownerActor: OwnerConnectionActor | undefined;
  applied: AuthorityAuditEntry[];
  /** Dead stored owners to replace with a live Owner, once that Owner is re-checked. */
  adoptions: Map<string, Adoption>;
}

/**
 * Authorizes an agent-to-agent message. Each agent's stored owner credential is
 * re-validated; when that credential is revoked or unknown, the live session that last
 * drove the agent stands in, subject to the same permission checks. A request
 * that arrives over an authenticated Owner connection (`actor`) applies that connection's
 * Owner authority instead, and the substitution is audited. Placement (workspace/project)
 * checks always run.
 *
 * A source with no live principal is still denied, and so is a target whose stored owner is
 * dead when the call comes from an agent: a revoked device's agent can neither act nor
 * message a live agent. A live Owner that authorizes a call adopts the dead stamp (audited),
 * so agents created afterwards inherit a live owner instead of the revoked grant.
 */
export function createAgentMessageAuthority<A extends MessageAgent>(
  dependencies: AgentMessageAuthorityDependencies<A>,
) {
  const actorIsOwner = (actor: OwnerConnectionActor): boolean => {
    actor.assertCurrent();
    return isOwnerPrincipal(dependencies.requirePrincipal(actor.principalId));
  };
  const storedOwnerIsDead = (agent: MessageAgent): boolean => {
    if (agent.owner?.kind !== "device") return false;
    try {
      dependencies.requirePrincipal(agent.owner.principalId);
      return false;
    } catch (error) {
      if (!isCredentialDenied(error)) throw error;
      return true;
    }
  };

  /** An Owner connection's authority replaces the stored credential; audit the substitution. */
  const applyActorAuthority = (
    check: Check<A>,
    actor: OwnerConnectionActor,
    agentId: string,
    agent: MessageAgent,
    storedOwner: string,
  ): void => {
    if (storedOwner === actor.principalId) return;
    check.applied.push({
      code: "OWNER_AUTHORITY_APPLIED",
      actorPrincipalId: actor.principalId,
      agentId,
      storedOwner,
      sourceAgentId: check.sourceAgentId,
    });
    if (storedOwnerIsDead(agent))
      check.adoptions.set(agentId, { principalId: actor.principalId, storedOwner });
  };

  /** The live principal an agent may send under; throws when it has none. */
  const requireSender = (ids: readonly string[]): LivePrincipal => {
    const live = firstLivePrincipal(ids, dependencies.requirePrincipal);
    if ("denied" in live) throw live.denied;
    if (
      !live.principal.permissions.some(
        (permission) => permission === "workspace.write" || permission === "hub.execute",
      )
    )
      throw new Error(ACCESS_DENIED);
    return live;
  };

  /** Agent-originated call: the agent acts under its stored owner, or its live driver. */
  const authorizeStoredPrincipal = async (
    check: Check<A>,
    agentId: string,
    agent: MessageAgent,
    ids: readonly string[],
  ): Promise<void> => {
    const live = requireSender(ids);
    const { principal } = live;
    // The stored owner was dead and a live Owner is driving this agent: record that Owner.
    if (live.index > 0 && agent.owner?.kind === "device" && isOwnerPrincipal(principal))
      check.adoptions.set(agentId, { principalId: live.id, storedOwner: ids[0] });
  };

  /** Replace dead stored owners with the live Owner that vouched for the call. */
  const adoptDeadOwners = async (
    check: Check<A>,
    emit: (entry: AuthorityAuditEntry) => void,
  ): Promise<void> => {
    for (const [agentId, { principalId, storedOwner }] of check.adoptions) {
      // The adopting Owner must still be live at the moment the record changes.
      if (!isOwnerPrincipal(dependencies.requirePrincipal(principalId)))
        throw new Error(CREDENTIAL_DENIED);
      if (!dependencies.adoptOwner) continue;
      let changed: boolean | void;
      try {
        changed = await dependencies.adoptOwner(agentId, principalId);
      } catch {
        continue; // Already authorized; the next call retries the healing.
      }
      if (changed === false) continue;
      emit({
        code: "OWNER_AUTHORITY_ADOPTED",
        actorPrincipalId: principalId,
        agentId,
        storedOwner,
        sourceAgentId: check.sourceAgentId,
      });
    }
  };

  /** Close the revocation window across the awaits, then audit and heal. */
  const settle = async (check: Check<A>): Promise<void> => {
    const { ownerActor } = check;
    if (ownerActor && !actorIsOwner(ownerActor)) throw new Error(CREDENTIAL_DENIED);
    const audited = ownerActor ? (ownerActor.audited ??= new Set<string>()) : undefined;
    const emit = (entry: AuthorityAuditEntry) => {
      // Audit only an authority that was actually applied, once per send.
      const key = `${entry.code}|${entry.agentId}|${entry.storedOwner}`;
      if (audited?.has(key)) return;
      audited?.add(key);
      dependencies.audit(entry);
    };
    for (const entry of check.applied) emit(entry);
    await adoptDeadOwners(check, emit);
  };

  /** Whether the sender, checked as for any send, may be told about the recipient. */
  const mayExplain = async (
    sourceAgentId: string,
    targetAgentId: string,
    source: MessageAgent,
    actor: OwnerConnectionActor | undefined,
  ): Promise<boolean> => {
    if (source.workspaceId && !(await dependencies.workspaceActive(source.workspaceId)))
      return false;
    if (dependencies.mayRead && !(await dependencies.mayRead(sourceAgentId, targetAgentId)))
      return false;
    // Checked after the awaits, so a revocation during them is seen.
    const ids = messagePrincipalIds(source);
    const asOwner = actor !== undefined && actorIsOwner(actor);
    if (!asOwner && ids.length > 0) requireSender(ids);
    return true;
  };

  /**
   * The refusal for a missing or archived recipient. The send is refused either way; a sender
   * that fails any of its own checks, or asks about a hidden agent, is not told which.
   */
  const unavailableRecipient = async (
    sourceAgentId: string,
    targetAgentId: string,
    source: MessageAgent,
    target: MessageAgent | null | undefined,
    actor: OwnerConnectionActor | undefined,
  ): Promise<Error> => {
    const explain =
      !target?.internal &&
      (await mayExplain(sourceAgentId, targetAgentId, source, actor).catch(() => false));
    if (!explain) return new Error(ACCESS_DENIED);
    return new Error(
      target
        ? `Agent ${targetAgentId} is archived and cannot receive messages. Start a new agent for this work.`
        : `Agent ${targetAgentId} not found. Check the ID, or start a new agent for this work.`,
    );
  };

  return async (
    sourceAgentId: string,
    targetAgentId: string,
    actor?: OwnerConnectionActor,
  ): Promise<void> => {
    const source = await dependencies.read(sourceAgentId);
    const target = await dependencies.read(targetAgentId);
    if (!source) throw new Error(ACCESS_DENIED);
    if (!target || target.archivedAt)
      throw await unavailableRecipient(sourceAgentId, targetAgentId, source, target, actor);
    // Re-read the live record on every check: revocation or downgrade ends it at once.
    const ownerActor = actor && actorIsOwner(actor) ? actor : undefined;
    const check: Check<A> = {
      sourceAgentId,
      targetAgentId,
      target,
      ownerActor,
      applied: [],
      adoptions: new Map(),
    };
    for (const [agentId, agent] of [
      [sourceAgentId, source],
      [targetAgentId, target],
    ] as const) {
      if (agent.workspaceId && !(await dependencies.workspaceActive(agent.workspaceId)))
        throw new Error(ACCESS_DENIED);
      const ids = messagePrincipalIds(agent);
      if (ids.length === 0) continue;
      if (ownerActor) applyActorAuthority(check, ownerActor, agentId, agent, ids[0]);
      else await authorizeStoredPrincipal(check, agentId, agent, ids);
    }
    await settle(check);
  };
}

/**
 * The Owner authority a Session's connection carries, from its server-side record only.
 * Local sockets, closed sessions and sessions without a principal get none.
 */
export function ownerConnectionActor(session: {
  isRemote: boolean;
  principalId: string | undefined;
  /** A session bound by a Developer policy never carries Owner authority. */
  hasDeveloperPolicy?: boolean;
  isCleanedUp(): boolean;
  revalidate: ((principalId: string) => Parameters<typeof isOwnerPrincipal>[0]) | undefined;
}): OwnerConnectionActor | undefined {
  const { principalId, revalidate } = session;
  if (!session.isRemote || !principalId || session.hasDeveloperPolicy || !revalidate)
    return undefined;
  return {
    principalId,
    audited: new Set<string>(),
    assertCurrent: () => {
      if (session.isCleanedUp() || !isOwnerPrincipal(revalidate(principalId)))
        throw new Error("OWNER_CREDENTIAL_DENIED");
    },
  };
}
