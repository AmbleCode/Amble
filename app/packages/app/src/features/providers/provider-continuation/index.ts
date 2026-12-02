// Continue a chat on another provider (ADR-0111). No confirmation is asked.
// Used by the Bot panel and the composer model selector.
export {
  CONTINUE_CLIENT_CODES,
  continueErrorCode,
  explainBlockedPlan,
  explainContinueError,
  planContinue,
  type ContinueCurrent,
  type ContinuePlan,
  type ContinueTarget,
} from "./continue-on";
export {
  useProviderContinue,
  type ProviderContinueClient,
  type ProviderContinueOutcome,
  type ProviderContinueState,
  type UseProviderContinueInput,
  type UseProviderContinueResult,
} from "./use-provider-continue";
