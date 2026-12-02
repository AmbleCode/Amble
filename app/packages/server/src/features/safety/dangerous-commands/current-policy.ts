import { resolveAmbleHome } from "../../../server/amble-home.js";
import { type FloorPolicy, loadFloorPolicy } from "./floor.js";

/** The owner policy, read fresh so an edit applies to the next request without a restart. */
export function currentFloorPolicy(): FloorPolicy {
  return loadFloorPolicy(resolveAmbleHome());
}
