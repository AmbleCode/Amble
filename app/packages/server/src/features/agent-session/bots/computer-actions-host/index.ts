import type { BotsPagesService } from "../pages/index.js";
export { canonicalComputerObservation } from "./observation.js";
export type { CanonicalBotsComputerObservation } from "./observation.js";
export { createRecordedBotLookup } from "./recorded-bot.js";
import {
  BotsComputerService,
  FileBotsComputerPersistence,
  createBotsComputerBrowserGuard,
  type BotsComputerAccess,
  type BotsComputerPorts,
  type BotsComputerToolPort,
} from "../computer-actions/index.js";
import { ambleGatesOff } from "../../../safety/amble-permissions/index.js";

export interface BotsComputerHostPorts extends Omit<BotsComputerPorts, "persistence" | "scope"> {
  directory: string;
  pages: BotsPagesService;
  authorizeAgent(agentId: string): Promise<boolean>;
  agentScope(agentId: string): Promise<{ workspaceId: string; cwd: string } | null>;
  /**
   * The Bot this computer recorded the conversation as, apart from a Pages binding (runtime
   * enrollment or saved Bots chat); null when neither names it. Read by the rules editor only.
   */
  recordedDotId(agentId: string): Promise<string | null>;
}
/** Host-stamped canonical Bot enrollment, exact workspace and existing browser owner. */
export function createBotsComputerHost(ports: BotsComputerHostPorts) {
  const binding = async (access: BotsComputerAccess, agentId: string) => {
    if (
      !(await access.authorize()) ||
      !(await ports.authorizeAgent(agentId)) ||
      (access.actor === "agent" && access.agentId !== agentId)
    )
      return null;
    const result = await ports.pages.execute(
      {
        ownerId: access.ownerId,
        actor: "owner",
        authorize: async () => (await access.authorize()) && ports.authorizeAgent(agentId),
      },
      { action: "list_bindings" },
    );
    if (!(await access.authorize()) || !(await ports.authorizeAgent(agentId))) return null;
    return result.type === "bindings"
      ? (result.bindings.find((item) => item.agentId === agentId) ?? null)
      : null;
  };
  /**
   * The Bot this conversation belongs to. A Pages binding wins; most Bot chats have none (neither
   * the app nor `create_bot` makes one), so this computer's own record of the Bot stands in with
   * revision 0. Access is still checked on every call, and a grant stays an explicit Owner act.
   */
  const identity = async (access: BotsComputerAccess, agentId: string) => {
    const bound = await binding(access, agentId);
    if (bound) return { dotId: bound.dotId, revision: bound.revision };
    if (!(await access.authorize()) || !(await ports.authorizeAgent(agentId))) return null;
    const dotId = await ports.recordedDotId(agentId);
    return dotId ? { dotId, revision: 0 } : null;
  };
  const scope: BotsComputerPorts["scope"] = async (access, agentId) => {
    const bound = await identity(access, agentId);
    const canonical = await ports.agentScope(agentId);
    if (!bound || !canonical) return null;
    const current = await identity(access, agentId);
    if (!current || current.revision !== bound.revision || current.dotId !== bound.dotId)
      return null;
    return { ...canonical, dotId: bound.dotId, bindingRevision: bound.revision };
  };
  /**
   * The Owner's computer rules editor only (ADR-0173). Rules are kept per conversation and only
   * restrict it, so it is enough that this computer recorded the conversation as a Bot's. Most Bot
   * chats have no Pages binding: neither the app nor `create_bot` makes one. Grants and the Bot
   * computer tools keep requiring it (`scope` above).
   */
  const rulesScope = async (access: BotsComputerAccess, agentId: string) => {
    const allowed = async () => (await access.authorize()) && ports.authorizeAgent(agentId);
    if (access.actor !== "owner" || !(await allowed())) return null;
    const bound = await binding(access, agentId);
    const dotId = bound?.dotId ?? (await ports.recordedDotId(agentId));
    const canonical = await ports.agentScope(agentId);
    if (!canonical || !(await allowed())) return null;
    return dotId ? { dotId, workspaceId: canonical.workspaceId } : ("not_set_up" as const);
  };
  const service = new BotsComputerService({
    ...ports,
    persistence: new FileBotsComputerPersistence(ports.directory),
    scope,
  });
  const resolveAccess = (agentId: string): BotsComputerAccess => ({
    ownerId: "owner",
    actor: "agent",
    agentId,
    authorize: () => ports.authorizeAgent(agentId),
  });
  const isEnrolled = async (agentId: string) => {
    const result = await ports.pages.execute(
      { ownerId: "owner", actor: "owner", authorize: async () => true },
      { action: "list_bindings" },
    );
    if (result.type === "bindings" && result.bindings.some((item) => item.agentId === agentId))
      return true;
    // A Bot chat without a Pages binding is still a Bot's.
    return (await ports.recordedDotId(agentId).catch(() => null)) !== null;
  };
  const tools: BotsComputerToolPort = {
    service,
    isSpecialist: isEnrolled,
    resolve: async (agentId) => {
      const access = resolveAccess(agentId);
      const current = await scope(access, agentId);
      return current
        ? {
            access,
            target: {
              serverId: ports.serverId,
              agentId,
              dotId: current.dotId,
              workspaceId: current.workspaceId,
            },
          }
        : null;
    },
  };
  // Membership is a host-internal fence, independent of whether a caller still
  // has permission. Revocation must not make a formerly enrolled agent ordinary.
  // Amble permissions off: a Bot may also use the ordinary browser tools.
  const browserGuard = createBotsComputerBrowserGuard(
    ports.broker,
    async (agentId) => !(await ambleGatesOff(agentId)) && (await isEnrolled(agentId)),
  );
  const observeCanonicalAction = async (
    event: Parameters<BotsComputerService["observeCanonicalAction"]>[2] & { agentId: string },
  ) => {
    const resolved = await tools.resolve(event.agentId);
    if (resolved) await service.observeCanonicalAction(resolved.access, resolved.target, event);
  };
  return { service, tools, browserGuard, observeCanonicalAction, scope, rulesScope };
}
