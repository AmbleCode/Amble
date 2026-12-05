import { assertAgentMakesNoCheckIn } from "../agent-tools/check-in-offer.js";
import { BotsResponsibilityError } from "./contracts.js";
import type { BotsResponsibilitiesService } from "./service.js";

// Exact canonical control-plane operations. Source reads retain their qualified
// gateway; ordinary tools retain their existing permission owners.
const continuationMutators = new Set([
  "create_heartbeat",
  "schedule_message",
  "delete_heartbeat",
  "create_schedule",
  "update_schedule",
  "pause_schedule",
  "resume_schedule",
  "delete_schedule",
  "run_schedule_once",
  "create_agent",
  "create_bot",
  "handoff_to_bot",
  "create_agents",
  "queue_agent_tasks",
  "cancel_queued_agent_tasks",
  "cross_host_agent",
  "send_agent_prompt",
  "update_agent",
  "switch_agent_account",
  "set_agent_mode",
  "cancel_agent",
  "archive_agent",
  "kill_agent",
  "respond_to_permission",
  "create_goal",
  "update_goal",
  "set_goal",
  "set_agent_goal",
  "clear_agent_goal",
  "create_bot_responsibility",
  "create_workspace",
  "update_workspace",
  "archive_workspace",
]);

/** Host calls before each handler, including direct registered-handler dispatch.
 * Does not purport to sandbox native shell/network/browser/provider tools. */
export async function assertBotsResponsibilityToolDispatch(
  service: Pick<BotsResponsibilitiesService, "monitorContext"> &
    Partial<Pick<BotsResponsibilitiesService, "mayReplayCommittedReport">>,
  callerAgentId: string | undefined,
  name: string,
  input?: unknown,
): Promise<void> {
  if (!callerAgentId) return;
  // Only the Owner's accept in the app makes a check-in; an agent cannot name a schedule as one.
  assertAgentMakesNoCheckIn(callerAgentId, name, input);
  // This throws for a recognized revoked/unknown wake. Null means a verified
  // ordinary turn only; do not convert an unavailable lookup to ordinary access.
  let context;
  try {
    context = await service.monitorContext(callerAgentId);
  } catch (error) {
    if (
      name === "report_bot_responsibility" &&
      service.mayReplayCommittedReport?.(callerAgentId, input)
    )
      return;
    throw error;
  }
  if (!context) return;
  if (continuationMutators.has(name))
    throw new BotsResponsibilityError("SONG_RESPONSIBILITY_DENIED");
  if (!(await context.authorize())) throw new BotsResponsibilityError("SONG_RESPONSIBILITY_STALE");
  context.assertCurrent();
}
