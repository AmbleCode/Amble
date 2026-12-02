/**
 * Activity feature public entry.
 *
 * Library and other consumers that only need the shared unread count should import the narrower
 * `@/features/navigation/activity/count` instead, which is React-free.
 */
export { ActivityScreen } from "./activity-screen";
export { WorkspaceAttentionScreen, WorkspaceAttentionExplorer } from "./workspace-attention-screen";
export { workspaceAttentionPanelRegistration } from "./workspace-attention-panel";
export { ActivityUpcoming } from "./upcoming";
export {
  selectActivityCounts,
  selectActivityHosts,
  selectActivityItems,
  useActivityCounts,
  useActivityItems,
  type ActivitySessionSlice,
  type ActivitySessions,
} from "./hooks";
export {
  ACTIVITY_ATTENTION_STATES,
  activityAgentKey,
  activityProjectKey,
  activityProjectOptions,
  activityStateFromBucket,
  buildActivityItems,
  collectActivityCounts,
  countAttentionAgentsByStateForWorkspaces,
  countAttentionAgentsForWorkspaces,
  deriveAgentActivityBucket,
  filterActivityItems,
  groupActivityByProject,
  groupActivitySections,
  isAttentionVisible,
  isEligibleActivityAgent,
  scopeActivityItems,
  type ActivityAttentionBreakdown,
  type ActivityCounts,
  type ActivityFilter,
  type ActivityHostInput,
  type ActivityItem,
  type ActivityProjectGroup,
  type ActivityProjectOption,
  type ActivityScope,
  type ActivitySection,
  type ActivitySectionId,
  type ActivityState,
  type ActivityTaskProgress,
} from "./model";
