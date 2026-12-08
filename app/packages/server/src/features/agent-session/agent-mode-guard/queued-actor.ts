import { assertActorMayChangeMode, type GuardAgentLookup, type ModeChangeActor } from "./guard.js";

/**
 * Confirms, before a restored queued message runs, that whoever asked for its mode change may
 * still do so. It runs the guard's own check against the agents as they are now, so a caller
 * that has since been archived, removed or moved to a stricter mode no longer carries the request.
 * Anything that throws, including a caller that cannot be loaded, is not confirmed.
 */
export function createQueuedModeActorVerifier(input: {
  agentManager: GuardAgentLookup;
  /** Loads the calling agent so the guard can read its current mode. */
  loadCaller(callerAgentId: string): Promise<unknown>;
}): (request: {
  actor: ModeChangeActor;
  recipientId: string;
  sessionMode: string;
}) => Promise<boolean> {
  return async ({ actor, recipientId, sessionMode }) => {
    try {
      if (actor.kind === "agent") await input.loadCaller(actor.callerAgentId);
      assertActorMayChangeMode(actor, input.agentManager, recipientId, sessionMode);
      return true;
    } catch {
      return false;
    }
  };
}
