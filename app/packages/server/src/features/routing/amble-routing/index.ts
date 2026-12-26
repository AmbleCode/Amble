import { AmbleRoutingCoordinator, type RoutingConnectionCatalog } from "./coordinator.js";
import { RoutingChatStore } from "./chat-store.js";
import { RoutingListStore } from "./list-store.js";
import { createRoutingPolicy, type RoutingPolicy, type RoutingPolicyOptions } from "./policy.js";
import { AmbleRoutingService } from "./service.js";
import { RoutingUsageStore } from "./usage-store.js";

export { describeRoutingConnection, type RoutingProviderDefinition } from "./catalog.js";
export {
  AMBLE_ROUTING_ENTRY_LABEL,
  AMBLE_ROUTING_LABEL_PREFIX,
  routingCreationLabels,
  routingLabels,
  stripRoutingLabels,
  type ChatRoutingState,
} from "./chat-state.js";
export { routingEntryVisibleToCaller, type RoutingCallerLookup } from "./caller-visibility.js";
export { chooseSafeMode, modeRestrictiveness, type ModeCandidate } from "./mode-safety.js";
export {
  AmbleRoutingCoordinator,
  type FailoverInput,
  type FailoverPlan,
  type RequestStartPlan,
  type RoutingProviderEntry,
  type RoutingConnectionCatalog,
  type RoutingLimitedAccount,
  type RoutingTarget,
} from "./coordinator.js";
export { isRoutingSwitchableFailure, type SwitchMode } from "./engine.js";
export { createRoutingPolicy, type RoutingPolicy, type RoutingPolicyOptions } from "./policy.js";
export type { RoutingConnection } from "./policy.js";
export { isAmbleRoutingRequest, AmbleRoutingService } from "./service.js";
export type { AmbleRoutingRequest, AmbleRoutingResponse } from "./service.js";
export {
  createAmbleRoutingSession,
  type AmbleRoutingSession,
  type AmbleRoutingSessionPorts,
} from "./session.js";
export { FORK_LOST_LINE, formatResetTime, switchFailedNotice } from "./notices.js";
export { parseLimitInfo, type LimitInfo } from "./limit-info.js";
export { fallbackCooldownMs } from "./cooldown.js";
export { copyAside, readJsonFileTolerant, writeJsonFileAtomic } from "./json-file.js";
export {
  isRoutingProvider,
  AmbleRoutingCreationError,
  routeMcpCreation,
  routeSessionCreation,
  type RoutedCreation,
  type RoutingEnrollment,
  type RoutingStart,
} from "./creation.js";

export interface AmbleRoutingOptions {
  /** Host state directory. Holds the list and the per-connection usage records. */
  home: string;
  catalog: RoutingConnectionCatalog;
  /** The limit-policy hooks; defaults follow the October 27 legal research. */
  policy?: RoutingPolicy;
  policyOptions?: RoutingPolicyOptions;
  now?: () => number;
  timeZone?: string;
  /** Deterministic random source for the random strategy in tests. */
  random?: () => number;
}

export interface AmbleRouting {
  coordinator: AmbleRoutingCoordinator;
  service: AmbleRoutingService;
}

/** Construct the routing feature. No timers or listeners are started, so nothing to dispose. */
export function createAmbleRouting(options: AmbleRoutingOptions): AmbleRouting {
  const coordinator = new AmbleRoutingCoordinator({
    lists: new RoutingListStore({ home: options.home, now: options.now }),
    chats: new RoutingChatStore({ home: options.home, now: options.now }),
    usage: new RoutingUsageStore({ home: options.home, now: options.now }),
    catalog: options.catalog,
    policy: options.policy ?? createRoutingPolicy(options.policyOptions),
    now: options.now,
    timeZone: options.timeZone,
    random: options.random,
  });
  return { coordinator, service: new AmbleRoutingService(coordinator) };
}
