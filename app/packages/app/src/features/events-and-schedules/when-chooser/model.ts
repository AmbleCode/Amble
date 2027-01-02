import type {
  EventResponsibilityScope,
  EventResponsibilitySnapshot,
} from "@getpaseo/protocol/event-responsibilities";
import type { SourceChoice } from "../event-triggers/model";

export type TriggerChoiceId = "timer" | "event" | "failed_script" | "webhook";

export interface TriggerChoiceDefinition {
  id: TriggerChoiceId;
  titleKey: string;
  descriptionKey: string;
  testID: string;
}

export const TRIGGER_CHOICES: readonly TriggerChoiceDefinition[] = [
  {
    id: "timer",
    titleKey: "choiceTimerTitle",
    descriptionKey: "choiceTimerHint",
    testID: "when-chooser-option-timer",
  },
  {
    id: "event",
    titleKey: "choiceEventTitle",
    descriptionKey: "choiceEventHint",
    testID: "when-chooser-option-event",
  },
  {
    id: "failed_script",
    titleKey: "choiceFailedScriptTitle",
    descriptionKey: "choiceFailedScriptHint",
    testID: "when-chooser-option-failed-script",
  },
  {
    id: "webhook",
    titleKey: "choiceWebhookTitle",
    descriptionKey: "choiceWebhookHint",
    testID: "when-chooser-option-webhook",
  },
];

export const VENDOR_TRIGGER_SOURCES: readonly SourceChoice[] = ["github", "linear", "sentry"];
export const WEBHOOK_TRIGGER_SOURCES: readonly SourceChoice[] = ["webhook"];

export interface ScriptTriggerOption {
  /** Composite key unique per host, project, workspace and script name. */
  key: string;
  serverId: string;
  serverName: string;
  workspaceName: string;
  scope: EventResponsibilityScope;
}

export interface WorkspaceScriptSource {
  serverId: string;
  serverName: string;
  projectId: string | null;
  workspaceId: string;
  workspaceName: string;
  scripts?: readonly { scriptName: string }[] | null;
}

/**
 * Projects configured workspace scripts into selectable responsibility scopes.
 * Only workspaces bound to a registered project can back an event responsibility.
 */
export function buildScriptTriggerOptions(
  workspaces: readonly WorkspaceScriptSource[],
  selectedServerId?: string | null,
): ScriptTriggerOption[] {
  const options: ScriptTriggerOption[] = [];
  const seen = new Set<string>();
  for (const workspace of workspaces) {
    if (selectedServerId && workspace.serverId !== selectedServerId) continue;
    const projectId = workspace.projectId?.trim();
    const workspaceId = workspace.workspaceId.trim();
    if (!projectId || !workspaceId || !workspace.scripts?.length) continue;
    for (const script of workspace.scripts) {
      const scriptName = script.scriptName.trim();
      if (!scriptName) continue;
      const key = `${workspace.serverId}:${projectId}:${workspaceId}:${scriptName}`;
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({
        key,
        serverId: workspace.serverId,
        serverName: workspace.serverName,
        workspaceName: workspace.workspaceName,
        scope: { projectId, workspaceId, scriptName },
      });
    }
  }
  return options.sort((a, b) =>
    `${a.workspaceName}\0${a.scope.scriptName}`.localeCompare(
      `${b.workspaceName}\0${b.scope.scriptName}`,
    ),
  );
}

export type ResponsibilityFailureKind =
  | "denied"
  | "unavailable"
  | "unknown"
  | "alreadyHandedOff"
  | "storageFailed"
  | "failed";

const RESPONSIBILITY_CODES: Record<string, ResponsibilityFailureKind> = {
  event_responsibility_denied: "denied",
  event_responsibility_unavailable: "unavailable",
  event_responsibility_unknown: "unknown",
  event_responsibility_already_handed_off: "alreadyHandedOff",
  event_responsibility_storage_failed: "storageFailed",
  event_workflow_denied: "denied",
  event_workflow_unavailable: "unavailable",
  event_workflow_unknown: "unknown",
};

/** Reads only a known diagnostic code; raw host messages are never shown. */
export function classifyResponsibilityError(error: unknown): {
  kind: ResponsibilityFailureKind;
  code: string;
} {
  let text = "";
  if (error instanceof Error) text = error.message;
  else if (typeof error === "string") text = error;
  const code =
    /\bevent_(?:responsibility|workflow)_[a-z_]+\b/.exec(text)?.[0] ??
    "event_responsibility_unavailable";
  return { kind: RESPONSIBILITY_CODES[code] ?? "failed", code };
}

export function responsibilityAvailabilityKey(
  availability: EventResponsibilitySnapshot["availability"],
): string {
  switch (availability) {
    case "listening":
      return "scriptStateListening";
    case "disabled":
      return "scriptStateDisabled";
    case "capacity":
      return "scriptStateCapacity";
    case "unavailable":
      return "scriptStateUnavailable";
  }
}

export function headerTitleKeyForChoice(choice: TriggerChoiceId | null): string {
  switch (choice) {
    case "event":
      return "choiceEventTitle";
    case "failed_script":
      return "choiceFailedScriptTitle";
    case "webhook":
      return "choiceWebhookTitle";
    case "timer":
    case null:
      return "title";
  }
}
