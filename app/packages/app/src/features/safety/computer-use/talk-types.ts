/** Wire shapes between the Talk, it clicks settings panel and the desktop local-owner bridge. */
export interface TalkStepView {
  description: string;
  action: { action: string; args: Record<string, unknown> };
  verdict: "allow" | "confirm" | "deny";
  reason: string;
  ran: boolean;
}

export interface TalkResponse {
  ok: boolean;
  route: "instant" | "chat";
  mode: "dry-run" | "live";
  status?: "preview" | "needs-confirmation" | "done" | "denied" | "error";
  app?: string;
  steps: TalkStepView[];
  message: string;
  confirmation?: { token: string; actions: string[]; reasons: string[] };
}

export type TalkBridgeInput =
  | {
      action: "request";
      command: string;
      app: string;
      mode: "dry-run" | "live";
    }
  | { action: "confirm"; token: string; approve: boolean }
  | { action: "stop" };

export function canRunTalkPreview(response: TalkResponse): boolean {
  return (
    response.ok === true &&
    response.route === "instant" &&
    response.mode === "dry-run" &&
    Array.isArray(response.steps) &&
    response.steps.length > 0 &&
    response.steps.every(
      (step) =>
        (step.verdict === "allow" || step.verdict === "confirm") &&
        typeof step.action?.action === "string" &&
        !["click", "double_click", "right_click"].includes(step.action.action),
    )
  );
}
