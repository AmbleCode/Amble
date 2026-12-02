/**
 * Narrow, React-free public entry for Activity's shared unread count selector.
 *
 * The sidebar project badge and a future Library integration import this module instead of the
 * full Activity surface, so every surface counts the same unit — one distinct eligible root agent
 * awaiting acknowledgement, keyed by host and agent — without pulling Activity UI into its bundle.
 */
export {
  activityAgentKey,
  activityProjectKey,
  buildActivityItems,
  collectActivityCounts,
  countAttentionAgentsByStateForWorkspaces,
  countAttentionAgentsForWorkspaces,
  type ActivityAttentionBreakdown,
  type ActivityCounts,
  type ActivityItem,
  type ActivityState,
} from "./model";
