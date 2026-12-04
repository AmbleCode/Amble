// Stands in for the web routine reads. The shared rules need only the record's type; Amble's
// schedules are read through the seams.
import type { Routine } from "../api/generated/model";

/** One of the person's routines, as the API returns it. */
export type RoutineRecord = Routine;
