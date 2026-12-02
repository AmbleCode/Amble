import { Platform } from "react-native";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { getIsElectron } from "@/constants/platform";
import { selectPreviewService } from "@/utils/preview-service-selection";
import { resolveWorkspaceScriptLink } from "@/utils/workspace-script-links";
import type { ActiveConnection } from "@/runtime/host-runtime";
import { openStudioPreview } from "./open-preview";
import { revealPreviewTerminal } from "./terminal-placement";
import { openStartingStudioPreview } from "./starting-preview";
import {
  isPerClientPreview,
  PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE,
  startProjectPreview,
  type PreviewClient,
} from "./startup";

export interface LaunchWorkspacePreviewInput {
  client: PreviewClient;
  serverId: string;
  workspaceId: string;
  /** Persisted layout key the Studio panel is opened under. */
  workspaceKey: string;
  scripts: readonly WorkspaceScriptPayload[];
  preferredScriptName?: string;
  activeConnection: ActiveConnection | null;
  isCompact: boolean;
  isLocalStudioHost: boolean;
  /** True when the host advertises `previewPerClientInstances`. */
  perClientInstancesSupported?: boolean;
  /** Skip the existing-tab lookup so a distinct Studio panel is created each call. */
  alwaysNew?: boolean;
  isActive(): boolean;
  onServiceStarted?(terminalId: string): void;
}

/**
 * Explicit app launches show a loading desktop preview while the selected service
 * starts. Compact/native launches retain their existing readiness-first sequence.
 * Web Open preview actions use openDeferredPreview to show the chooser first.
 *
 * Failures throw the stable `PREVIEW_*` messages; the caller owns how they are
 * surfaced. The conditional remote target mirrors `open-preview.ts`: a local
 * Electron host renders the Studio view in-process, every other client needs the
 * daemon-side target.
 */
export async function launchWorkspacePreview(input: LaunchWorkspacePreviewInput): Promise<void> {
  if (!input.isActive()) return;
  const script = selectPreviewService(input.scripts, input.preferredScriptName);
  if (!script) {
    throw new Error("PREVIEW_NO_SERVICE: No app preview service is running for this workspace.");
  }
  // A per-client project never starts the one shared service. Open the authenticated
  // private viewer instead; the host starts (or reuses) this client's own instance.
  if (isPerClientPreview(script)) {
    if (!input.perClientInstancesSupported) {
      throw new Error(PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE);
    }
    await openStudioPreview({
      workspaceKey: input.workspaceKey,
      url: "about:blank",
      isCompact: input.isCompact,
      ...(input.alwaysNew ? { alwaysNew: true } : {}),
      remoteTarget: {
        serverId: input.serverId,
        workspaceId: input.workspaceId,
        scriptName: script.scriptName,
      },
    });
    return;
  }
  const remoteTarget =
    !input.isLocalStudioHost || Platform.OS !== "web" || !getIsElectron()
      ? { serverId: input.serverId, workspaceId: input.workspaceId, scriptName: script.scriptName }
      : undefined;
  const opening = openStartingStudioPreview({
    workspaceKey: input.workspaceKey,
    url:
      resolveWorkspaceScriptLink({ script, activeConnection: input.activeConnection }).primary
        ?.url ?? "about:blank",
    serviceScriptName: script.scriptName,
    isCompact: input.isCompact,
    alwaysNew: input.alwaysNew,
    remoteTarget,
  });
  try {
    const preview = await startProjectPreview({
      client: input.client,
      workspaceId: input.workspaceId,
      scriptName: script.scriptName,
      isActive: input.isActive,
      onStatus: () => undefined,
      onServiceStarted: input.onServiceStarted,
      onServiceTerminalAvailable: (terminalId) => {
        if (input.isActive()) revealPreviewTerminal({ ...input, terminalId });
      },
    });
    if (!preview || !input.isActive()) return;
    const link = resolveWorkspaceScriptLink({
      script: preview,
      activeConnection: input.activeConnection,
    }).primary;
    if (!link) {
      throw new Error("PREVIEW_URL_UNAVAILABLE: Check the app service port and retry.");
    }
    if (opening) {
      opening.complete({ url: link.url, remoteTarget });
      return;
    }
    await openStudioPreview({
      workspaceKey: input.workspaceKey,
      url: link.url,
      isCompact: input.isCompact,
      ...(input.alwaysNew ? { alwaysNew: true } : {}),
      ...(!input.isLocalStudioHost || Platform.OS !== "web" || !getIsElectron()
        ? {
            remoteTarget: {
              serverId: input.serverId,
              workspaceId: input.workspaceId,
              scriptName: script.scriptName,
            },
          }
        : {}),
    });
  } finally {
    opening?.dispose();
  }
}
