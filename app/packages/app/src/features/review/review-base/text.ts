/** Root-owned resource proposal: workspace.git.reviewBase. No source contents in UI copy. */
export const REVIEW_BASE_COPY = {
  title: "Comparison base",
  trigger: "Comparison base: {{base}}",
  workspace: "Workspace base",
  search: "Search loaded branches",
  empty: "No loaded branches match.",
  loading: "Loading comparison branches…",
  failed: "Comparison branches are unavailable. Retry or use the workspace base.",
  unsupported:
    "Choosing a comparison base requires updated Git reference support on this computer.",
  offline: "Reconnect to choose a comparison base.",
  denied: "Comparison branches are unavailable for this workspace access.",
  loadMore: "Load more branches",
  retry: "Retry",
  reset: "Use workspace base",
  local: "Local branch",
  remote: "Remote branch",
  storage: "This choice could not be remembered on this device.",
  coverage: "Search covers loaded branches. Load more to include additional branches.",
  unavailable:
    "The saved comparison base is unavailable on this computer. Use the workspace base or choose another branch.",
} as const;
export type ReviewBaseCopyKey = keyof typeof REVIEW_BASE_COPY;
