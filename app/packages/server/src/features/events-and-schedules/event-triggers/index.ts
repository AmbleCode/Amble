export {
  createEventTriggerService,
  EVENT_TRIGGER_NAME_PREFIX,
  EVENT_TRIGGER_PARKED_EVERY_MS,
} from "./service.js";
export type { EventTriggerPorts, EventTriggerSchedules, EventTriggerService } from "./service.js";

import { createEventTriggerService as create } from "./service.js";
import type { EventTriggerPorts } from "./service.js";

/**
 * The one call site in the daemon bootstrap: the capability to spread into the Bots session
 * services. Empty while the saved-task webhook service is not built, which leaves the flag off.
 */
export function eventTriggerCapability(
  webhooks: EventTriggerPorts["webhooks"] | undefined,
  schedules: EventTriggerPorts["schedules"],
  logAction?: EventTriggerPorts["logAction"],
) {
  return webhooks ? { eventTriggers: create({ webhooks, schedules, logAction }) } : {};
}
