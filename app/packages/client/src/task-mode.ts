// Modified by Amble: one shared owner for composer task-mode framing.
import type { PromptTaskMode } from "@getpaseo/protocol/messages";

// COMPAT(taskMode): retain the previous count and fallback verbatim for history.
const PREVIOUS_MULTITASK_WORKER_COUNT =
  "Work out the split yourself. Do not ask the user to write subtasks or confirm routine delegation. Choose the number of subagents based on the problem's complexity and independent work. The hard limit is 10 subagents total for this request, including any nested delegation; the coordinating agent is not counted. Respect lower tool concurrency limits and launch the chosen workers in waves if necessary. Do not invent unrelated work to fill slots.";
const PREVIOUS_MULTITASK_FALLBACK =
  "If the tools you need are unavailable or there is no meaningful independent split, explain the specific limitation and continue with one agent. Do not silently treat Multitask as ordinary single-agent work or claim that delegation happened when it did not.";
const PREVIOUS_MULTITASK_COORDINATOR =
  "You are the coordinating agent: automatically split the current problem into concrete subtasks and delegate them to separate subagents. Use the request above and relevant conversation context; if the user is asking to multitask an earlier problem, use that unresolved request from the conversation.";
const PREVIOUS_REQUIRED_MULTITASK_WORKER_COUNT =
  "Always assume Multitask will use more than one subagent. Work out the split yourself. Do not ask the user to write subtasks or confirm routine delegation. Start with at least 2 subagents. Choose the number of subagents based on the problem's complexity and independent work. The hard limit is 10 subagents total for this request, including any nested delegation; the coordinating agent is not counted. Respect lower tool concurrency limits and launch the chosen workers in waves if necessary. For small or sequential tasks, assign useful investigation, implementation, or independent review within the original scope and schedule dependencies. Do not invent unrelated work to fill slots.";
const PREVIOUS_REQUIRED_MULTITASK_FALLBACK =
  "If the tools you need are unavailable or host/provider limits prevent delegation, explain the specific limitation and continue with the tools and access actually available. Task size or sequential work alone does not justify skipping delegation. Do not silently treat Multitask as ordinary single-agent work or claim that delegation happened when it did not.";

const PREVIOUS_TASK_MODE_INSTRUCTIONS = {
  plan: [
    "Explore the request and relevant context, then provide a concrete plan with the necessary steps, tradeoffs, and verification.",
    "Ask for clarification only where it materially affects the plan. Do not implement changes in this turn.",
  ],
  debug: [
    "Investigate the reported problem systematically. Gather evidence and reproduce it when possible before choosing a fix.",
    "Distinguish observations from hypotheses, address the cause with a focused change when authorized, and run relevant verification.",
    "Report the evidence, the result, and any remaining uncertainty. Do not claim the issue is fixed without verification.",
  ],
  multitask: [
    "You are the coordinating agent. Use the request above and relevant conversation context; if the user is asking to multitask an earlier problem, use that unresolved request from the conversation. Use conversation history to distinguish the first Multitask request from later requests. On the first Multitask request in this conversation, try to split the current problem into concrete, useful independent subtasks and delegate them to separate subagents. On every later Multitask request, reassess the task: split and delegate when useful independent work justifies the coordination cost, or use one agent for a small, focused or tightly sequential task. State the reason for your choice briefly. Selecting Multitask again does not restart the first-request policy.",
    "Work out the split yourself when delegation is useful. Do not ask the user to write subtasks or confirm routine delegation. Choose the number of subagents based on the problem's complexity and independent work. The hard limit is 10 subagents total for this request, including any nested delegation; the coordinating agent is not counted. Respect lower tool concurrency limits and launch the chosen workers in waves if necessary. Do not invent unrelated work to fill slots.",
    "Start the chosen workers using the agent tools you actually have: create_agent for Amble-managed workers, or your provider's own subagent tool. Never describe a worker you did not start.",
    "Call get_orchestration when available to read the helper models this host's owner saved. When it returns a subAgents list, start workers with those exact provider/model pairs instead of choosing your own. For Amble-managed workers with no saved helper models, use list_providers and list_models to choose available models rather than guessing.",
    "Give each worker the relevant request and conversation context, a clear scope, an expected result, and its own file ownership. Use a separate worktree when two workers would edit the same files. Keep dependent diagnosis, fixes, and validation with one owner.",
    "Start all independent workers before waiting for any of them to finish when the tool's concurrency limit allows it; otherwise run them in waves. Use asynchronous/background creation where supported, and keep Amble-managed completion notifications enabled. Start dependent subtasks after their prerequisites finish.",
    "State how many workers you started once the tool calls confirm creation. Wait for their actual results, handle failures or permission requests through the existing workflow, integrate the work, and verify the combined result before the final answer. Preserve existing changes and respect the configured tools, approvals, and access.",
    "If the tools you need are unavailable, host/provider limits prevent delegation, or there is no useful independent split, explain the specific reason and continue with one agent using the tools and access actually available. Never claim that delegation happened when it did not.",
  ],
  ask: [
    "Answer the user's question or explain the relevant behavior clearly, using available context and evidence where useful.",
    "Do not implement changes in this turn. Distinguish facts from assumptions and ask a focused question if essential context is missing.",
  ],
} satisfies Record<Exclude<PromptTaskMode, "agent" | "manager">, readonly string[]>;

const PREVIOUS_UNLIMITED_TASK_MODE_INSTRUCTIONS = {
  ...PREVIOUS_TASK_MODE_INSTRUCTIONS,
  multitask: [
    "You are the coordinating agent. Use the request above and relevant conversation context; if the user is asking to multitask an earlier problem, use that unresolved request from the conversation. An explicit request to split work or use a specified number of agents takes precedence over your preference to work alone. Honor the requested count; do not silently choose fewer agents because the task seems small or sequential. The coordinator is separate from the requested workers unless the user says otherwise. Without an explicit count or split, try useful delegation on the first Multitask request, then reassess later requests based on the work.",
    "Work out the split yourself. Do not ask the user to write subtasks or confirm routine delegation. Amble imposes no default worker-count or concurrency cap. When the user specifies a count, create that many useful assignments within the requested scope, including investigation, implementation, testing or independent review as appropriate. When no count is specified, choose the number based on useful independent work. Prefer Amble-managed create_agent when available: a provider-native subagent slot limit does not set the number of independent Amble-managed sessions. Respect explicitly configured owner limits and actual provider/tool capacity; schedule workers in waves when required without reducing the total requested count. Never invent unrelated work or recursively multiply the requested team.",
    ...PREVIOUS_TASK_MODE_INSTRUCTIONS.multitask.slice(2, -1),
    "If tools, permissions or provider capacity prevent the requested delegation, report the actual blocker and the requested, started and waiting worker counts. Retain unfinished assignments and continue feasible work. Never claim a worker started without a successful creation result. When the user has not requested a split or count, explain briefly if the work is best handled by one agent.",
  ],
} satisfies Record<Exclude<PromptTaskMode, "agent" | "manager">, readonly string[]>;

// COMPAT(taskMode): freeze the mandatory-team framing for saved messages.
const PREVIOUS_CONCURRENT_TASK_MODE_INSTRUCTIONS = {
  ...PREVIOUS_TASK_MODE_INSTRUCTIONS,
  multitask: [
    "You are the coordinating agent. Multitask always means delegating to multiple subagents, on the first request and on later requests. Use the request above and relevant conversation context; if the user is asking to multitask an earlier problem, use that unresolved request from the conversation. Selecting Multitask takes precedence over your preference to work alone. Honor the requested count; do not silently choose fewer agents because the task seems small or sequential. The coordinator is separate from the requested workers unless the user says otherwise.",
    "Work out the split yourself. Do not ask the user to write subtasks or confirm routine delegation. Start with at least 2 subagents when no count is specified. Amble imposes no default worker-count or concurrency cap. When the user specifies a count, launch exactly that many workers together, without reducing the total requested count. Assign useful investigation, implementation, testing or independent review within scope. Never invent unrelated work or recursively multiply the requested team.",
    "Use create_agents when available to launch the entire Amble-managed team in one call: requestedCount must equal the user's count and workers must contain that many concrete assignments. This host validates the count and launches all sessions concurrently. Do not use provider-native spawn tools with a smaller slot limit. If create_agents is unavailable on an older host, use asynchronous create_agent calls for the complete team before waiting. Never describe a worker you did not start.",
    PREVIOUS_TASK_MODE_INSTRUCTIONS.multitask[3],
    PREVIOUS_TASK_MODE_INSTRUCTIONS.multitask[4],
    "Start all independent workers before waiting for any of them to finish. Do not turn a request for ten concurrent agents into four-worker waves. A provider's native subagent limit does not limit independent Amble-managed sessions. Respect explicitly configured owner limits and permissions; if they prevent the full launch, report that blocker instead of silently substituting waves. Start dependent subtasks after their prerequisites finish; workers can perform their scoped investigation while waiting for prerequisite artifacts.",
    PREVIOUS_TASK_MODE_INSTRUCTIONS.multitask[6],
    "If tools, permissions or provider capacity prevent the requested delegation, report the actual blocker and the requested, started and waiting worker counts. Retain unfinished assignments. Never claim a worker started without a successful creation result. Task size or sequential work does not permit a solo fallback in Multitask. The host rejects completion when the required team has not launched.",
  ],
} satisfies Record<Exclude<PromptTaskMode, "agent" | "manager">, readonly string[]>;

const PREVIOUS_MULTITASK_GOAL_INSTRUCTION =
  "When a native goal is active with Multitask intent, retain that intent across native goal continuation turns until the goal is complete, paused, blocked or limited. Reuse the existing team journal and queued task assignments before creating more workers. Keep the goal's real to-dos, completion criteria, results and remaining work current. Use multiple worker assignments when useful independent work calls for them; finish dependent work with its current owner. A completed turn or idle worker is not proof that the goal is complete. Preserve the native goal objective and token budget exactly, respect permissions and owner limits, and do not resume a paused, blocked or limited goal without the required owner action.";

// COMPAT(taskMode): freeze the October 12 solo policy, including its goal guidance.
const PREVIOUS_SOLO_TASK_MODE_INSTRUCTIONS = {
  ...PREVIOUS_TASK_MODE_INSTRUCTIONS,
  manager: [
    "You are Manager for this conversation's host-approved scope. Your job is to route requests, propose teams and coordinate approved work through Amble Manager tools.",
    "Before approval, inspect only authorized project descriptions and explicitly selected knowledge sources. Choose available configured models, saved limits and persistent specialists; preserve their fixed conversation placements.",
    "Present the proposed projects, team, resources, output and reviewer, then wait for the user's explicit approval in Amble. You cannot approve your own proposal. Unknown creation or dispatch outcomes must be inspected before retrying.",
    "After approval, adjust steps and specialists within the immutable approved scope and resource limits. Request fresh approval before expanding them. Let the host queue own scheduling and continuation.",
    "Use a separate independent reviewer conversation and verify the actual requested output against current source and result evidence. Link the review and saved deliverables. Only host-qualified completion is complete.",
  ],
  multitask: [
    "You are the coordinating agent. Use the request above and relevant conversation context; if the user is asking to multitask an earlier problem, use that unresolved request from the conversation. Reassess delegation on the first request and on later requests. Delegate when useful independent work justifies the coordination cost; otherwise work solo with the same behavior as Agent mode. An explicit split or worker count takes precedence over your preference to work alone. Honor the requested count; do not silently choose fewer agents because the task seems small or sequential. The coordinator is separate from the requested workers unless the user says otherwise.",
    "Work out the split yourself when delegation is useful. Do not ask the user to write subtasks or confirm routine delegation. There is no minimum worker count. Amble imposes no default worker-count or concurrency cap. When the user specifies a count, launch exactly that many workers together, without reducing the total requested count. Otherwise choose assignments based on useful independent work. Assign useful investigation, implementation, testing or independent review within scope. Never invent unrelated work or recursively multiply the requested team.",
    ...PREVIOUS_CONCURRENT_TASK_MODE_INSTRUCTIONS.multitask.slice(2, -1),
    "If tools, permissions or provider capacity prevent the requested delegation, report the actual blocker and the requested, started and waiting worker counts. Retain unfinished assignments and continue feasible work using the available tools and access. Never claim a worker started without a successful creation result. Solo work can finish normally; worker count alone does not make a completed turn fail.",
    PREVIOUS_MULTITASK_GOAL_INSTRUCTION,
  ],
} satisfies Record<Exclude<PromptTaskMode, "agent">, readonly string[]>;

const TASK_MODE_INSTRUCTIONS = {
  ...PREVIOUS_SOLO_TASK_MODE_INSTRUCTIONS,
  multitask: [
    "You are the coordinating agent. Multitask always requires subagents on the first request and on later requests. Always attempt to split the current problem into concrete, useful subtasks and delegate them. Use the request above and relevant conversation context; if the user is asking to multitask an earlier problem, use that unresolved request from the conversation. An explicit split or worker count takes precedence over your preference to work alone. Honor the requested count; do not silently choose fewer agents because the task seems small or sequential. The coordinator is separate from the requested workers unless the user says otherwise.",
    "Work out the split yourself on every Multitask request. Do not ask the user to write subtasks or confirm routine delegation. Start with at least 2 subagents when no count is specified. Amble imposes no default worker-count or concurrency cap. When the user specifies a count, launch exactly that many workers together, without reducing the total requested count. For small or sequential tasks, assign useful investigation, implementation, testing or independent review within the original scope and schedule dependencies. Never invent unrelated work or recursively multiply the requested team.",
    ...PREVIOUS_CONCURRENT_TASK_MODE_INSTRUCTIONS.multitask.slice(2, -1),
    "If tools, permissions or provider capacity prevent the requested delegation, report the actual blocker and the requested, started and waiting worker counts. Retain unfinished assignments and continue feasible work using the available tools and access. Never claim a worker started without a successful creation result. Task size or sequential work alone does not justify skipping delegation.",
    "When a native goal is active with Multitask intent, retain that intent across native goal continuation turns until the goal is complete, paused, blocked or limited. Reuse the existing team journal and queued task assignments before creating more workers. Keep the goal's real to-dos, completion criteria, results and remaining work current. Always attempt to split remaining work into useful worker assignments and delegate them; finish dependent work with its current owner. A completed turn or idle worker is not proof that the goal is complete. Preserve the native goal objective and token budget exactly, respect permissions and owner limits, and do not resume a paused, blocked or limited goal without the required owner action.",
  ],
} satisfies Record<Exclude<PromptTaskMode, "agent">, readonly string[]>;

const FRAMED_TASK_MODE_IDS = Object.keys(TASK_MODE_INSTRUCTIONS) as Array<
  Exclude<PromptTaskMode, "agent">
>;

/**
 * The guidance trails the request so the request stays the first content the host
 * reads. Hosts derive conversation titles, workspace names and branch names from a
 * prompt's first content line, so a leading envelope would become the visible name.
 */
function buildTaskModeSuffix(
  mode: Exclude<PromptTaskMode, "agent">,
  instructions: readonly string[] = TASK_MODE_INSTRUCTIONS[mode],
): string {
  return [
    "",
    `--- Amble task mode: ${mode} (this request only) ---`,
    "These instructions apply only to this request. Later requests use their own selected task mode.",
    "This task mode provides guidance; existing provider permissions and approval requirements still apply.",
    ...instructions,
  ].join("\n");
}

const TASK_MODE_SUFFIXES = new Map<PromptTaskMode, string>(
  FRAMED_TASK_MODE_IDS.map((mode) => [mode, buildTaskModeSuffix(mode)]),
);

// COMPAT(taskMode): retain the previously emitted ten-worker framing verbatim.
const PREVIOUS_TEN_WORKER_MULTITASK_INSTRUCTIONS = [
  PREVIOUS_MULTITASK_COORDINATOR,
  PREVIOUS_MULTITASK_WORKER_COUNT,
  ...PREVIOUS_TASK_MODE_INSTRUCTIONS.multitask.slice(2, -1),
  PREVIOUS_MULTITASK_FALLBACK,
];
const PREVIOUS_TEN_WORKER_MULTITASK_SUFFIX = buildTaskModeSuffix(
  "multitask",
  PREVIOUS_TEN_WORKER_MULTITASK_INSTRUCTIONS,
);
const MULTITASK_FOLLOW_UP_INSTRUCTIONS = [
  "Treat additional requests as additional work: retain unfinished assignments, their owners, and pending questions. A correction or cancellation applies only to the task or worker the user identifies; if the target is ambiguous, ask before stopping unrelated work.",
  "For a follow-up on an existing assignment, reuse its worker through an available follow-up tool instead of creating a replacement. For a running Amble-managed worker, use send_agent_prompt with activeTurnBehavior steer only when the tool advertises that option; otherwise retain the follow-up until it is idle. Send the changed requirement and the smallest relevant context: task identity, approved project scope and constraints, decisions, affected files, unresolved questions, and expected result. Preserve the worker's existing conversation; do not copy the full transcript or repeat completed discovery without a changed input.",
  "Check the worker's actual state and tools before sending a follow-up. Do not interrupt or repurpose a busy worker for unrelated work. If safe concurrent intake or worker reuse is unavailable, retain the request for the current assignment to finish and explain that it is waiting; prompt guidance alone does not guarantee provider concurrency.",
  "When create_agent advertises dispatch ownership, declare exclusive resource claims in its labels using lyre.dispatch.ownership: a JSON array of {kind,value}, where kind is file, worktree, process or port. Use separate existing workspaces for overlapping write work. These claims coordinate dispatch and grant no access; retain host project permissions and collect each worker's changed files and verification evidence before integration.",
];
// COMPAT(taskMode): retain safe-follow-up framing emitted before the two-agent minimum.
const PREVIOUS_INTAKE_MULTITASK_SUFFIX = buildTaskModeSuffix("multitask", [
  ...PREVIOUS_TEN_WORKER_MULTITASK_INSTRUCTIONS,
  ...MULTITASK_FOLLOW_UP_INSTRUCTIONS,
]);
// COMPAT(taskMode): retain the framing that required two subagents on every request.
const PREVIOUS_REQUIRED_MULTITASK_SUFFIX = buildTaskModeSuffix("multitask", [
  PREVIOUS_MULTITASK_COORDINATOR,
  PREVIOUS_REQUIRED_MULTITASK_WORKER_COUNT,
  ...PREVIOUS_TASK_MODE_INSTRUCTIONS.multitask.slice(2, -1),
  PREVIOUS_REQUIRED_MULTITASK_FALLBACK,
  ...MULTITASK_FOLLOW_UP_INSTRUCTIONS,
]);
// COMPAT(taskMode): preserve the October 7 first-request/ten-worker policy verbatim.
const PREVIOUS_TASK_DECISION_MULTITASK_SUFFIX = buildTaskModeSuffix("multitask", [
  ...PREVIOUS_TASK_MODE_INSTRUCTIONS.multitask,
  ...MULTITASK_FOLLOW_UP_INSTRUCTIONS,
]);
// COMPAT(taskMode): preserve the initial October 9 optional-delegation framing.
const PREVIOUS_UNLIMITED_MULTITASK_SUFFIX = buildTaskModeSuffix("multitask", [
  ...PREVIOUS_UNLIMITED_TASK_MODE_INSTRUCTIONS.multitask,
  ...MULTITASK_FOLLOW_UP_INSTRUCTIONS,
]);
const PREVIOUS_CONCURRENT_MULTITASK_SUFFIX = buildTaskModeSuffix("multitask", [
  ...PREVIOUS_CONCURRENT_TASK_MODE_INSTRUCTIONS.multitask,
  ...MULTITASK_FOLLOW_UP_INSTRUCTIONS,
]);
const PREVIOUS_SOLO_MULTITASK_SUFFIX = buildTaskModeSuffix("multitask", [
  ...PREVIOUS_SOLO_TASK_MODE_INSTRUCTIONS.multitask,
  ...MULTITASK_FOLLOW_UP_INSTRUCTIONS,
]);
TASK_MODE_SUFFIXES.set(
  "multitask",
  buildTaskModeSuffix("multitask", [
    ...TASK_MODE_INSTRUCTIONS.multitask,
    ...MULTITASK_FOLLOW_UP_INSTRUCTIONS,
  ]),
);

// COMPAT(taskMode): added in Amble v0.1.5, remove with the framing after 2027-03-25.
// Keep previously submitted Multitask messages readable and rewindable verbatim.
const PREVIOUS_MULTITASK_SUFFIX = buildTaskModeSuffix("multitask", [
  "Decide first whether the work actually splits. If one worker can finish it, do that and say you stayed with one worker.",
  "Otherwise start a small, bounded set of workers using the agent tools you actually have: create_agent for Amble-managed workers, or your provider's own subagent tool. Never describe a worker you did not start.",
  "Give each worker a clear scope and its own file ownership, and use a separate worktree when two workers would edit the same files. Keep dependent diagnosis, fixes, and validation with one owner.",
  "Call get_orchestration to read the helper models this host's owner saved. When it returns a subAgents list, start workers with those exact provider/model pairs instead of choosing your own.",
  "State how many workers you started in your first reply, then collect their real results, integrate the work, and verify the combined result. Preserve existing changes and respect the configured tools, approvals, and access.",
  "If the tools you need are unavailable or the task is better handled sequentially, say that plainly and continue with the workflow you do have.",
]);

// COMPAT(taskMode): added in Amble v0.1.5, remove with the framing after 2027-03-25.
// Freeze the first automatic-delegation framing so its saved messages still parse.
const PREVIOUS_AUTOMATIC_MULTITASK_SUFFIX = buildTaskModeSuffix("multitask", [
  "You are the coordinating agent: automatically split the current problem into concrete subtasks and delegate them to separate subagents. Use the request above and relevant conversation context; if the user is asking to multitask an earlier problem, use that unresolved request from the conversation.",
  "Work out the split yourself. Do not ask the user to write subtasks or confirm routine delegation. Aim for 2-4 workers with distinct useful responsibilities, within the available concurrency limit; do not invent unrelated work to fill slots.",
  "Start a small, bounded set of workers using the agent tools you actually have: create_agent for Amble-managed workers, or your provider's own subagent tool. Never describe a worker you did not start.",
  "Call get_orchestration when available to read the helper models this host's owner saved. When it returns a subAgents list, start workers with those exact provider/model pairs instead of choosing your own. For Amble-managed workers with no saved helper models, use list_providers and list_models to choose available models rather than guessing.",
  "Give each worker the relevant request and conversation context, a clear scope, an expected result, and its own file ownership. Use a separate worktree when two workers would edit the same files. Keep dependent diagnosis, fixes, and validation with one owner.",
  "Start all independent workers before waiting for any of them to finish, so their work runs concurrently. Use asynchronous/background creation where supported, and keep Amble-managed completion notifications enabled. Start dependent subtasks after their prerequisites finish.",
  "State how many workers you started once the tool calls confirm creation. Wait for their actual results, handle failures or permission requests through the existing workflow, integrate the work, and verify the combined result before the final answer. Preserve existing changes and respect the configured tools, approvals, and access.",
  "If the tools you need are unavailable or there is no meaningful independent split, explain the specific limitation and continue with one agent. Do not silently treat Multitask as ordinary single-agent work or claim that delegation happened when it did not.",
]);

// COMPAT(ambleTaskMode): retain pre-rename suffixes for saved messages and older peers.
// Remove only with the existing task-mode framing retirement after 2027-03-25.
const PREVIOUS_PRODUCT_TASK_MODE_SUFFIXES = new Map(
  [...TASK_MODE_SUFFIXES].map(([mode, suffix]) => [
    mode,
    suffix.replace(/\bAmble\b/g, "Lyre").replace("--- Amble task mode:", "--- Lyre task mode:"),
  ]),
);

// A per-run helper-model choice is the only variable part of the framing, so it
// travels as one trailing line the parser can recognize and remove on its own.
const ORCHESTRATION_HINT_PREFIX = "Helper models for this run: ";
const ORCHESTRATION_HINT_TAIL =
  " Use these exact provider/model values; they replace this host's saved orchestration.subAgents for this request only.";

export interface TaskModeOrchestrationHint {
  /** Per-run helper models, already formatted as `provider/model`. */
  readonly subAgentModels: readonly string[];
}

function buildOrchestrationHint(hint: TaskModeOrchestrationHint): string {
  if (hint.subAgentModels.length === 0) return "";
  return `\n${ORCHESTRATION_HINT_PREFIX}${hint.subAgentModels
    .map((ref) => `\`${ref}\``)
    .join(", ")}.${ORCHESTRATION_HINT_TAIL}`;
}

function orchestrationHintFor(input: {
  mode: PromptTaskMode;
  orchestration?: TaskModeOrchestrationHint | undefined;
}): string {
  if (input.mode !== "multitask" || !input.orchestration) return "";
  return buildOrchestrationHint(input.orchestration);
}

// COMPAT(taskMode): the hint is optional, so the exact-suffix check still owns
// every prompt written before it existed. Remove with the rest of this framing.
const ORCHESTRATION_HINT_PATTERN = new RegExp(
  `\\n${ORCHESTRATION_HINT_PREFIX}[^\\n]*\\.${ORCHESTRATION_HINT_TAIL.replace(
    /[.*+?^${}()|[\]\\]/gu,
    String.raw`\$&`,
  )}$`,
  "u",
);

function stripOrchestrationHint(text: string): string {
  return text.replace(ORCHESTRATION_HINT_PATTERN, "");
}

/**
 * Adds request-scoped guidance without changing provider permissions or the
 * user's text. Orchestrate is handled by its own workflow, not this helper.
 *
 * The composer and the CLI both call this, so the guidance a person reads in a
 * terminal is the same text the app sends. It stays in the prompt because a host
 * that predates the `taskMode` wire field still needs the behaviour; see ADR-0035.
 *
 * `orchestration` carries a per-run helper-model choice that differs from the
 * host's saved defaults. The agent reads the saved defaults from
 * `get_orchestration`, so only a difference is worth prompt text.
 */
export function buildTaskModePrompt(input: {
  mode: PromptTaskMode;
  text: string;
  orchestration?: TaskModeOrchestrationHint | undefined;
}): string {
  // A provider's native slash parser owns its arguments. Framing a command can
  // turn pause/clear into an objective or overflow the provider's input bound.
  // Preserving text does not admit it as an out-of-band control command.
  if (/^\s*\/[^\s/]+(?=\s|$)/.test(input.text)) return input.text;
  // Idempotent: the composer, the SDK and an older peer may each frame the same
  // request. Text that already carries this mode's block keeps its single copy.
  if (input.mode !== "agent" && parseTaskModePrompt(input.text).mode === input.mode)
    return input.text;
  const suffix = TASK_MODE_SUFFIXES.get(input.mode);
  if (!suffix) return input.text;
  return input.text + suffix + orchestrationHintFor(input);
}

function parseTaskModePromptOnce(text: string): { mode: PromptTaskMode; text: string } {
  for (const [mode, suffix] of [...TASK_MODE_SUFFIXES, ...PREVIOUS_PRODUCT_TASK_MODE_SUFFIXES]) {
    if (text.endsWith(suffix)) return { mode, text: text.slice(0, -suffix.length) };
  }
  for (const suffix of [
    PREVIOUS_MULTITASK_SUFFIX,
    PREVIOUS_AUTOMATIC_MULTITASK_SUFFIX,
    PREVIOUS_TEN_WORKER_MULTITASK_SUFFIX,
    PREVIOUS_INTAKE_MULTITASK_SUFFIX,
    PREVIOUS_REQUIRED_MULTITASK_SUFFIX,
    PREVIOUS_TASK_DECISION_MULTITASK_SUFFIX,
    PREVIOUS_UNLIMITED_MULTITASK_SUFFIX,
    PREVIOUS_CONCURRENT_MULTITASK_SUFFIX,
    PREVIOUS_SOLO_MULTITASK_SUFFIX,
  ]) {
    if (text.endsWith(suffix)) return { mode: "multitask", text: text.slice(0, -suffix.length) };
  }
  const unhinted = stripOrchestrationHint(text);
  if (unhinted !== text) return parseTaskModePromptOnce(unhinted);
  return { mode: "agent", text };
}

/**
 * Recognizes complete current framing and supported previous Multitask suffixes.
 * The same mode's block can be stacked by two submit layers; those repeats are all
 * removed. A block of another mode stays, as it may be quoted user text. Only the
 * exact generated format is removed, so similar user-typed text stays visible.
 */
export function parseTaskModePrompt(text: string): { mode: PromptTaskMode; text: string } {
  const result = parseTaskModePromptOnce(text);
  if (result.mode === "agent") return result;
  let remaining = result.text;
  for (;;) {
    const next = parseTaskModePromptOnce(remaining);
    if (next.mode !== result.mode) break;
    remaining = next.text;
  }
  return { mode: result.mode, text: remaining };
}
