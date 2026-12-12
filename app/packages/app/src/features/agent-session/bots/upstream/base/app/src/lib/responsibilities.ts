// Stands in for the web responsibility reads. The shared rules need only the record's type.
import type { Goal } from "./api/generated/model";

/** One responsibility, as the API returns it. */
export type ResponsibilityRecord = Goal;
