const PREVIEW_NOTIFICATION_DATA_KEY = "preview";

export type PreviewNotificationState = "ready" | "failed";

export interface PreviewNotificationData {
  [key: string]: unknown;
  serverId: string;
  workspaceId: string;
  scriptName: string;
  preview: PreviewNotificationState;
}

export interface PreviewNotificationPayload {
  title: string;
  body: string;
  data: PreviewNotificationData;
}

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isPreviewNotificationData(
  data: Record<string, unknown> | null | undefined,
): data is PreviewNotificationData {
  if (!data) {
    return false;
  }
  const state = data[PREVIEW_NOTIFICATION_DATA_KEY];
  return (
    (state === "ready" || state === "failed") &&
    readNonEmptyString(data.serverId) !== null &&
    readNonEmptyString(data.workspaceId) !== null &&
    readNonEmptyString(data.scriptName) !== null
  );
}

function buildReadyBody(input: { scriptName: string; port?: number | null }): string {
  if (input.scriptName === "preview") {
    return input.port ? `Ready on port ${input.port}.` : "Ready to view.";
  }
  return input.port
    ? `${input.scriptName} is ready on port ${input.port}.`
    : `${input.scriptName} is ready.`;
}

function buildFailedBody(input: { scriptName: string; exitCode?: number | null }): string {
  const detail =
    input.exitCode != null ? `exited with code ${input.exitCode}` : "stopped unexpectedly";
  return input.scriptName === "preview" ? `${detail}.` : `${input.scriptName} ${detail}.`;
}

function buildPreviewTitle(input: { scriptName: string; state: PreviewNotificationState }): string {
  const isDefaultPreview = input.scriptName === "preview";
  if (input.state === "ready") {
    return isDefaultPreview ? "Preview ready" : "Service ready";
  }
  return isDefaultPreview ? "Preview failed" : "Service failed";
}

export function buildPreviewNotificationPayload(input: {
  serverId: string;
  workspaceId: string;
  scriptName: string;
  state: PreviewNotificationState;
  port?: number | null;
  exitCode?: number | null;
}): PreviewNotificationPayload {
  const title = buildPreviewTitle({ scriptName: input.scriptName, state: input.state });
  const body =
    input.state === "ready"
      ? buildReadyBody({ scriptName: input.scriptName, port: input.port })
      : buildFailedBody({ scriptName: input.scriptName, exitCode: input.exitCode });

  return {
    title,
    body,
    data: {
      serverId: input.serverId,
      workspaceId: input.workspaceId,
      scriptName: input.scriptName,
      preview: input.state,
    },
  };
}
