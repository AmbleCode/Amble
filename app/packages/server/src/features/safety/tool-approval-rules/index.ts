/** Public entry for per-tool approval rules (ADR-0452). Hosts import from here only. */
export { createToolRulesPreToolUseHook } from "./claude-hook.js";
export {
  forgetExpiredPrompts,
  listExpiredPrompts,
  recordExpiredPrompt,
  resetExpiredPromptsForTest,
  ruleProposal,
  saveExpiredAsRule,
} from "./expired.js";
export { evaluateToolRules, globMatches, parseToolRule, ToolRulesUnavailable } from "./rules.js";
export type { ToolRule, ToolRulesEvaluation } from "./rules.js";
export {
  applyToolApprovalRules,
  clampToolRuleResponse,
  displayInvocation,
  explainToolCall,
  toolRuleMetadataOf,
} from "./seam.js";
export type { ToolRuleDecision } from "./seam.js";
export { handleToolApprovalRulesRequest } from "./settings.js";
export type { ToolApprovalRulesSessionPorts } from "./settings.js";
export { putToolRule, readToolRules, removeToolRule, TOOL_RULES_FILE } from "./store.js";
