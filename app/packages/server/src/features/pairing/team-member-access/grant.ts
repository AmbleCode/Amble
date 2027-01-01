/**
 * What one teammate may reach on this computer. Every switch starts off, and an operation
 * that is not named here is refused.
 *
 * `developer`, `chats: "send"`, `apps: "run"`, `desktop: "control"` and any Bot level let the
 * person run code as this computer's user. They are trust levels, not a sandbox: such a person
 * could change these records. Only the read and view levels are limits.
 */
import { z } from "zod";

const Id = z.string().min(1).max(200);
const Ids = z.array(Id).max(256);

export const TeamSwitchesSchema = z.strictObject({
  chats: z.strictObject({
    level: z.enum(["off", "read", "send"]),
    projectIds: Ids,
    chatIds: Ids,
  }),
  apps: z.strictObject({
    level: z.enum(["off", "view", "run"]),
    targets: z.array(z.strictObject({ workspaceId: Id, scriptName: Id })).max(256),
  }),
  developer: z.boolean(),
  desktop: z.strictObject({ level: z.enum(["off", "view", "control"]), screenIds: Ids }),
  bots: z
    .array(
      z.strictObject({
        botId: Id,
        level: z.enum(["use", "manage"]),
        /** The workspaces the Bot was connected to when the owner approved it. */
        workspaceIds: Ids,
      }),
    )
    .max(64),
});
export type TeamSwitches = z.infer<typeof TeamSwitchesSchema>;

export const TeamGrantSchema = z.strictObject({
  id: z.string().uuid(),
  orgId: z.string().uuid(),
  accountId: z.string().uuid(),
  /** The membership the owner gave access to. A rejoined person needs access again. */
  memberRef: z.string().uuid(),
  /** The name the owner saw when adding this person; shown beside their messages. */
  label: z.string().min(1).max(160),
  /** How teammate work is contained. A value this build does not know refuses the grant. */
  isolation: z.literal("none"),
  switches: TeamSwitchesSchema,
  revision: z.number().int().positive(),
  createdAt: z.number().int().nonnegative(),
});
export type TeamGrant = z.infer<typeof TeamGrantSchema>;

export function noTeamSwitches(): TeamSwitches {
  return {
    chats: { level: "off", projectIds: [], chatIds: [] },
    apps: { level: "off", targets: [] },
    developer: false,
    desktop: { level: "off", screenIds: [] },
    bots: [],
  };
}

export type TeamPreset = "viewer" | "collaborator" | "developer";

/** A preset only fills in switches. Remote desktop and Bots are always chosen one by one. */
export function teamPreset(
  preset: TeamPreset,
  scope: {
    projectIds?: string[];
    chatIds?: string[];
    targets?: TeamSwitches["apps"]["targets"];
  },
): TeamSwitches {
  const reading = preset === "viewer";
  return {
    ...noTeamSwitches(),
    chats: {
      level: reading ? "read" : "send",
      projectIds: [...(scope.projectIds ?? [])],
      chatIds: [...(scope.chatIds ?? [])],
    },
    apps: { level: reading ? "view" : "run", targets: [...(scope.targets ?? [])] },
    developer: preset === "developer",
  };
}

export type TeamOperation =
  | { kind: "chat"; action: "read" | "send"; chatId: string; projectId: string | null }
  | { kind: "app"; action: "view" | "run"; workspaceId: string; scriptName: string }
  | { kind: "developer" }
  | { kind: "desktop"; action: "view" | "control"; screenId: string }
  /** `workspaceIds` is every workspace the Bot is connected to now, read by the host. */
  | { kind: "bot"; action: "use" | "manage"; botId: string; workspaceIds: readonly string[] };

export function grantAllows(grant: TeamGrant, operation: TeamOperation): boolean {
  const { switches } = grant;
  switch (operation.kind) {
    case "chat": {
      const { level, projectIds, chatIds } = switches.chats;
      if (level === "off" || (level === "read" && operation.action !== "read")) return false;
      return (
        chatIds.includes(operation.chatId) ||
        (operation.projectId !== null && projectIds.includes(operation.projectId))
      );
    }
    case "app": {
      const { level, targets } = switches.apps;
      if (level === "off" || (level === "view" && operation.action !== "view")) return false;
      return targets.some(
        (target) =>
          target.workspaceId === operation.workspaceId &&
          target.scriptName === operation.scriptName,
      );
    }
    case "developer":
      return switches.developer;
    case "desktop": {
      const { level, screenIds } = switches.desktop;
      if (level === "off" || (level === "view" && operation.action !== "view")) return false;
      return screenIds.includes(operation.screenId);
    }
    case "bot": {
      const bot = switches.bots.find((candidate) => candidate.botId === operation.botId);
      if (!bot || (bot.level === "use" && operation.action !== "use")) return false;
      // A Bot connected to a new workspace pauses until the owner approves it again.
      return operation.workspaceIds.every((id) => bot.workspaceIds.includes(id));
    }
    default:
      return false;
  }
}
