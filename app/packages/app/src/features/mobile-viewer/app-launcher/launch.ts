import { diagnosticCodeFor } from "@/utils/diagnostic-codes";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import type { PreviewClient } from "@/features/app-development/app-preview";
import { recordDeviceError } from "@/features/diagnostics/error-history/record";

export interface AppLaunchTarget {
  serverId: string;
  workspaceId: string;
  scriptName: string;
}
export const SLOW_START_MESSAGE = "Still waiting for the server to load up...";
export interface AppLaunchStatus {
  phase: "starting" | "opening" | "ready" | "error";
  message: string;
}
export type AppLaunchResult =
  | { status: "opened" | "cancelled" }
  | { status: "error"; message: string };
export interface AppLaunchInput extends AppLaunchTarget {
  client: PreviewClient;
  onStatus(status: AppLaunchStatus): void;
  open(target: AppLaunchTarget, isActive: () => boolean): Promise<void>;
}
export interface AppLauncherDependencies {
  start(input: {
    client: PreviewClient;
    workspaceId: string;
    scriptName: string;
    isActive(): boolean;
    onStatus(status: string): void;
  }): Promise<WorkspaceScriptPayload | null>;
}
const failureMessages: Record<string, string> = {
  PREVIEW_PAID_REQUIRED:
    "Remote viewing is unavailable. Check the host connection and sign-in. Remote viewing off the local network is available on Amble Premium and above; the local network still works.",
  PREVIEW_DISCONNECTED: "The preview disconnected. Reconnect to the host and retry Studio.",
  // Descriptive successor of PREVIEW_DISCONNECTED (docs/error-codes.md).
  PREVIEW_TRANSPORT_DISCONNECTED:
    "The preview disconnected. Reconnect to the host and retry Studio.",
  RUNTIME_PROFILE_UNSUPPORTED:
    "App previews on iPhone require iOS 18.4 or later. Update iOS to continue.",
  PREVIEW_LIST_FAILED: "Unable to read app services. Reconnect to the host and retry.",
  PREVIEW_START_FAILED: "App services could not start. Check their output and start commands.",
  PREVIEW_START_TIMEOUT: "App services did not become healthy. Check their ports and dependencies.",
  PREVIEW_ACCESS_DENIED:
    "Access to this app was denied. Check its host connection and permissions.",
  PREVIEW_ACCESS_REVOKED:
    "Access to this app was revoked. Reconnect through an approved connection.",
  PREVIEW_SUPERSEDED: "A newer preview request replaced this one. Open the app again.",
  PREVIEW_VIEWER_BUSY: "Another app preview is still open. Return to it before switching apps.",
  PREVIEW_CLIENT_UNAVAILABLE:
    "Private app viewing is unavailable on this device. Reopen Amble and check the host connection in Devices & Access.",
  OWNER_REPAIR_REQUIRED:
    "This computer is linked without a usable credential. Remove it, then add this phone again from Devices & Access.",
  OWNER_CREDENTIAL_DENIED:
    "This connection is no longer valid. Pair this phone again from Devices & Access.",
  PREVIEW_CONNECTION_FAILED:
    "The preview channel could not reach the computer. Check that the computer is online and retry.",
  PREVIEW_CONNECTION_TIMEOUT:
    "The computer did not answer the preview request. Check its connection and retry.",
  PREVIEW_CONFIG_INVALID: "This app needs valid saved start commands before launching.",
  PREVIEW_INSTANCE_UNSUPPORTED:
    "This app asks for a separate backend for each client, which this host cannot provide yet. Set preview.backendMode to shared in amble.json, lyre.json or paseo.json.",
};
function failureCode(error: unknown): string {
  let text = "";
  if (error instanceof Error) text = error.message;
  else if (typeof error === "string") text = error;
  const matched = text.match(/\b(?:PREVIEW|OWNER|RUNTIME)_[A-Z_]+\b/)?.[0] ?? "";
  const code = matched ? diagnosticCodeFor(matched) : "";
  return Object.hasOwn(failureMessages, code) ? code : "PREVIEW_LAUNCH_FAILED";
}

export function describeLaunchFailure(error: unknown): string {
  const code = failureCode(error);
  return Object.hasOwn(failureMessages, code)
    ? `${code}: ${failureMessages[code]}`
    : "PREVIEW_LAUNCH_FAILED: Unable to open this app. Check its connection and service output.";
}

/** UI sequencing only. The existing startup owner controls service starts and health checks.
 * Cancellation never stops shared services; it prevents subsequent stale UI work. The injected
 * opener receives the same guard for any asynchronous navigation it owns.
 */
export function createAppLauncher({ start }: AppLauncherDependencies) {
  let generation = 0;
  let tail: Promise<void> = Promise.resolve();
  let active:
    | { target: AppLaunchTarget; client: PreviewClient; result: Promise<AppLaunchResult> }
    | undefined;
  const cancel = () => {
    generation++;
    active = undefined;
  };
  function launch(input: AppLaunchInput): Promise<AppLaunchResult> {
    if (
      active?.client === input.client &&
      active.target.serverId === input.serverId &&
      active.target.workspaceId === input.workspaceId &&
      active.target.scriptName === input.scriptName
    )
      return active.result;
    const attempt = ++generation;
    const isActive = () => generation === attempt;
    const target = {
      serverId: input.serverId,
      workspaceId: input.workspaceId,
      scriptName: input.scriptName,
    };
    const report = (status: AppLaunchStatus) => {
      if (isActive()) input.onStatus(status);
    };
    const run = async (): Promise<AppLaunchResult> => {
      if (!isActive()) return { status: "cancelled" };
      report({ phase: "starting", message: "Starting app services..." });
      try {
        const preview = await start({
          client: input.client,
          workspaceId: input.workspaceId,
          scriptName: input.scriptName,
          isActive,
          onStatus: (status) =>
            report({
              phase: "starting",
              message: /^still waiting/i.test(status)
                ? SLOW_START_MESSAGE
                : "Waiting for app services to respond...",
            }),
        });
        if (!isActive()) return { status: "cancelled" };
        if (
          !preview ||
          preview.scriptName !== input.scriptName ||
          preview.health !== "healthy" ||
          preview.lifecycle !== "running"
        ) {
          throw new Error("PREVIEW_START_FAILED");
        }
        report({ phase: "opening", message: "Opening app..." });
        if (!isActive()) return { status: "cancelled" };
        await input.open(target, isActive);
        if (!isActive()) return { status: "cancelled" };
        report({ phase: "ready", message: "App opened" });
        return { status: "opened" };
      } catch (error) {
        if (!isActive()) return { status: "cancelled" };
        const message = describeLaunchFailure(error);
        recordDeviceError({
          code: failureCode(error),
          deviceKind: "host",
          deviceId: `host:${input.serverId}`,
          deviceLabel: input.serverId,
          workspaceId: input.workspaceId,
          context: { serverId: input.serverId },
        });
        report({ phase: "error", message });
        return { status: "error", message };
      }
    };
    const result = tail.then(run);
    active = { target, client: input.client, result };
    tail = result.then(
      () => {
        if (isActive()) active = undefined;
        return undefined;
      },
      () => {
        if (isActive()) active = undefined;
        return undefined;
      },
    );
    return result;
  }
  return { launch, cancel };
}
