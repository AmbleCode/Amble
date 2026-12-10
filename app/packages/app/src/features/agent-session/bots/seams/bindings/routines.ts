// What shared screens may call for routines. Everything is the seam's own except Run now, which
// first asks the person Amble's own question for it and sends nothing on a no.
import { ApiError } from "../errors";
import { currentSeamHost, hostChanged, requireHost } from "../host";
import * as seam from "../api/routines";
import { refuseOtherOwners } from "../routine-rows";
import type { RoutineRunAccepted } from "../../upstream/base/mobile/src/api/generated/model";

export * from "../api/routines";

/** The code for a run the person said no to. */
export const ROUTINE_RUN_CANCELLED = "ROUTINE_RUN_CANCELLED";
/** The code for a run asked where the frame binds no question. */
export const ROUTINE_RUN_NOT_CONFIRMED = "ROUTINE_RUN_NOT_CONFIRMED";

/**
 * Runs a routine once the person says yes to Amble's own "Run this task now?" question. On no
 * nothing is sent (`ROUTINE_RUN_CANCELLED`); with no question bound nothing is sent either.
 */
export async function runRoutine(
  organizationId: string,
  routineId: string,
): Promise<RoutineRunAccepted> {
  // A responsibility or a tracked page is never run from here: refused before anyone is asked.
  refuseOtherOwners(routineId);
  const host = requireHost();
  if (!host.confirmRoutineRun) {
    throw new ApiError("Run this from the routine's own controls.", 409, ROUTINE_RUN_NOT_CONFIRMED);
  }
  const { routine } = await seam.getRoutine(organizationId, routineId);
  const name = routine.title || routine.instruction;
  if (!(await host.confirmRoutineRun({ id: routineId, name }))) {
    throw new ApiError("The routine was not run.", 409, ROUTINE_RUN_CANCELLED);
  }
  // The yes was about this computer's routine: if another computer is bound by now, send nothing.
  if (currentSeamHost() !== host) throw hostChanged();
  return seam.runRoutine(organizationId, routineId);
}
