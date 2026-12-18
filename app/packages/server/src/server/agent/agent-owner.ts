// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";
import { isLocalOwnerPrincipalId } from "../authorization/local-owner.js";

export const AgentOwnerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("device"),
    principalId: z.string().min(1).max(128),
  }),
  z.object({
    kind: z.literal("daemon"),
    daemonId: z.string(),
    executionId: z.string(),
  }),
]);

export type AgentOwner = z.infer<typeof AgentOwnerSchema>;

/** The stamp a subagent inherits: a paired device's. The local owner is never stamped. */
export function pairedDeviceOwner(
  owner: AgentOwner | undefined,
): Extract<AgentOwner, { kind: "device" }> | undefined {
  if (owner?.kind !== "device" || isLocalOwnerPrincipalId(owner.principalId)) return undefined;
  return owner;
}
export type DaemonAgentOwner = Extract<AgentOwner, { kind: "daemon" }>;

export function daemonExecutionKey(owner: DaemonAgentOwner): string {
  return `${owner.daemonId}\0${owner.executionId}`;
}
