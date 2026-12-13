// Stands in for the web check-in reads. The shared rules need only the setting's type.
import type { CheckIn } from "./api/generated/model";

/** One Bot's check-in, as the API returns it. */
export type ProactiveSetting = CheckIn;
