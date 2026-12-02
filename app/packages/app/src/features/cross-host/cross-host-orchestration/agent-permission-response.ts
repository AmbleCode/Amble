import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "@getpaseo/protocol/agent-types";
import {
  CrossHostAgentPermissionResponseSchema,
  type CrossHostAgentPermissionResponse,
  type CrossHostAgentResult,
} from "@getpaseo/protocol/cross-host-agent-bridge";
import {
  parseQuestionFormQuestions,
  questionShowsTextInput,
} from "@/components/question-form-card-core";

export class CrossHostPermissionResponseError extends Error {
  constructor(
    readonly status: CrossHostAgentResult["status"],
    readonly code: string,
  ) {
    super(code);
  }
}

function refuse(code: string, status: CrossHostAgentResult["status"] = "denied"): never {
  throw new CrossHostPermissionResponseError(status, code);
}

// These reserved native owners decide one request without implicit lasting
// allow/deny choices when updatedPermissions/selectedActionId are absent. Arbitrary/ACP
// profiles have no wire guarantee that missing actions means no hidden choices.
const PLAIN_NATIVE_PERMISSION_PROVIDERS = new Set(["codex", "claude", "opencode"]);

function assertQuestionAnswers(
  pending: AgentPermissionRequest,
  response: Extract<CrossHostAgentPermissionResponse, { behavior: "allow" }>,
): void {
  const questions = parseQuestionFormQuestions(pending.input);
  if (!questions || questions.length > 32)
    refuse("CROSS_HOST_PERMISSION_FORM_UNSUPPORTED", "unavailable");
  const headers: string[] = [];
  for (const question of questions) {
    if (!question.header || headers.includes(question.header))
      refuse("CROSS_HOST_PERMISSION_FORM_UNSUPPORTED", "unavailable");
    headers.push(question.header);
  }
  const answers = response.updatedInput?.answers;
  if (
    !answers ||
    Object.keys(answers).length !== headers.length ||
    !headers.every((header) => Object.hasOwn(answers, header))
  )
    refuse("CROSS_HOST_PERMISSION_ANSWERS_REQUIRED");
  for (const question of questions) {
    const answer = answers[question.header]!;
    if (!answer.trim()) {
      if (answer !== "" || !question.allowEmpty || question.options.length > 0)
        refuse("CROSS_HOST_PERMISSION_ANSWERS_REQUIRED");
    } else if (!questionShowsTextInput(question)) {
      const valid = isOptionAnswer(
        answer,
        question.options.map((option) => option.label),
        question.multiSelect,
      );
      if (valid === null) refuse("CROSS_HOST_PERMISSION_FORM_UNSUPPORTED", "unavailable");
      if (!valid) refuse("CROSS_HOST_PERMISSION_ANSWER_INVALID");
    }
  }
}

function isOptionAnswer(answer: string, labels: string[], multiSelect: boolean): boolean | null {
  if (!multiSelect) return labels.includes(answer);
  // Native selections preserve click order and join labels with commas. A longest
  // prefix is insufficient when labels overlap; bound exploration instead.
  if (labels.length > 64 || labels.some((label) => !label || label.length > 2000)) return null;
  let remainingAttempts = 4096;
  const seen = new Set<string>();
  const used = new Set<number>();
  const visit = (offset: number): boolean | null => {
    const state = `${offset}:${Array.from(used)
      .sort((left, right) => left - right)
      .join(",")}`;
    if (seen.has(state)) return false;
    seen.add(state);
    for (let index = 0; index < labels.length; index++) {
      if (--remainingAttempts < 0) return null;
      if (used.has(index)) continue;
      const label = labels[index]!;
      if (!answer.startsWith(label, offset)) continue;
      const end = offset + label.length;
      if (end === answer.length) return true;
      if (!answer.startsWith(", ", end)) continue;
      used.add(index);
      const result = visit(end + 2);
      used.delete(index);
      if (result !== false) return result;
    }
    return false;
  };
  return visit(0);
}

/** Validate the live normalized request. Native owners retain execution and continuation. */
export function prepareCrossHostPermissionResponse(
  requests: AgentPermissionRequest[] | undefined,
  requestId: string,
  response: CrossHostAgentPermissionResponse,
): AgentPermissionResponse {
  if (!Array.isArray(requests)) refuse("CROSS_HOST_PENDING_REQUESTS_UNAVAILABLE", "unavailable");
  const matching = requests.filter((request) => request.id === requestId);
  if (matching.length !== 1) refuse("CROSS_HOST_PERMISSION_NOT_PENDING", "not_found");
  const pending = matching[0]!;
  const actions = pending.actions ?? [];
  if (response.selectedActionId !== undefined) {
    const selected = actions.filter((action) => action.id === response.selectedActionId);
    if (selected.length !== 1 || selected[0]!.behavior !== response.behavior)
      refuse("CROSS_HOST_PERMISSION_ACTION_INVALID");
  } else if (actions.some((action) => action.behavior === response.behavior)) {
    // In particular, ACP must never default from allow_once to allow_always.
    refuse("CROSS_HOST_PERMISSION_ACTION_REQUIRED");
  } else if (response.behavior === "allow" && actions.length > 0) {
    refuse("CROSS_HOST_PERMISSION_ACTION_INVALID");
  }
  if (response.behavior === "allow" && response.updatedInput && pending.kind !== "question")
    refuse("CROSS_HOST_PERMISSION_INPUT_DENIED");
  if (!response.selectedActionId && !PLAIN_NATIVE_PERMISSION_PROVIDERS.has(pending.provider))
    refuse("CROSS_HOST_PERMISSION_ACTIONS_UNAVAILABLE", "unavailable");
  // Only audited no-persistence owners may take this generic path. An older ACP
  // request could hide reject_always even when no deny choices were advertised.
  if (response.behavior === "deny") return response;
  if (pending.kind === "question") {
    if (response.updatedInput || Array.isArray(pending.input?.questions))
      assertQuestionAnswers(pending, response);
    else if (!response.selectedActionId)
      refuse("CROSS_HOST_PERMISSION_FORM_UNSUPPORTED", "unavailable");
  } else if (pending.kind !== "tool" && !response.selectedActionId) {
    refuse("CROSS_HOST_PERMISSION_ACTION_REQUIRED");
  }
  return response;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .filter((key) => Reflect.get(value, key) !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(Reflect.get(value, key))}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

/** A request-only acknowledgement or another person's different answer is not confirmation. */
export function matchesCrossHostPermissionResolution(
  resolution: unknown,
  response: CrossHostAgentPermissionResponse,
): boolean {
  const parsed = CrossHostAgentPermissionResponseSchema.safeParse(resolution);
  return parsed.success && canonical(parsed.data) === canonical(response);
}
