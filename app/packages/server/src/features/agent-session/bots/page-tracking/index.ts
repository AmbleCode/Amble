/**
 * Bots page Tracking. `compare.ts` is the page-change comparison (pure), `condition.ts` the three
 * conditions and the page text rules, `access.ts` and `routes.ts` the read order over existing owners,
 * `service.ts` the Owner-only records, checks, timer, audit and notes, `host.ts` the composition.
 */
export * from "./compare.js";
export { createBotsTrackingHost } from "./host.js";
export type { BotsTrackingHostPorts } from "./host.js";
export { BotsTrackingService, TrackingError } from "./service.js";
