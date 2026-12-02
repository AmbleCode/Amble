import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import {
  isPerClientPreview,
  PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE,
  startProjectPreview,
  type PreviewClient,
} from "../startup";
import {
  isDesktopTarget,
  targetScript,
  PreviewSetSchema,
  type PreviewSet,
  type PreviewTarget,
} from "./model";

interface PreviewLaunchInput {
  set: PreviewSet;
  targetId?: string;
  client: PreviewClient;
  workspaceId: string;
  scripts: readonly WorkspaceScriptPayload[];
  isActive(): boolean;
  onStatus(status: string): void;
  onServiceStarted?(terminalId: string): void;
  onServiceTerminalAvailable?(terminalId: string): void;
  /** Create loading views before any service's readiness wait. */
  onStarting?(target: PreviewTarget, script: WorkspaceScriptPayload, focus: boolean): void;
  open(target: PreviewTarget, script: WorkspaceScriptPayload, focus: boolean): Promise<void> | void;
  multipleViewers: boolean;
  canLaunchDesktop?: boolean;
  /** True when the host advertises `previewPerClientInstances`. */
  perClientInstancesSupported?: boolean;
}

function selectTargets(input: PreviewLaunchInput) {
  const parsed = PreviewSetSchema.safeParse(input.set);
  if (!parsed.success) throw new Error("PREVIEW_CONFIG_INVALID: Review this preview set.");
  const requested = input.targetId
    ? parsed.data.targets.filter((target) => target.id === input.targetId)
    : parsed.data.targets;
  if (input.targetId && requested.some(isDesktopTarget) && !input.canLaunchDesktop)
    throw new Error("PREVIEW_CONFIG_INVALID: Open this desktop app on its host computer.");
  const targets = requested.filter((target) => !isDesktopTarget(target) || input.canLaunchDesktop);
  if (!targets.length || targets.some((target) => !targetScript(target, input.scripts)))
    throw new Error(
      "PREVIEW_CONFIG_INVALID: Choose an available service or desktop command for every view.",
    );
  return targets;
}

function prepareBrowserViews(input: PreviewLaunchInput, browserTargets: PreviewTarget[]) {
  // Validate private-instance support before opening any shared loading views.
  if (
    !input.perClientInstancesSupported &&
    browserTargets.some((target) => isPerClientPreview(targetScript(target, input.scripts)))
  )
    throw new Error(PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE);
  const selectedBrowser =
    (!input.multipleViewers && browserTargets.find((target) => target.id === "mobile")) ||
    browserTargets[0];
  const views = input.multipleViewers
    ? [...browserTargets.slice(1), ...browserTargets.slice(0, 1)]
    : [selectedBrowser];
  for (const target of views) {
    if (!input.isActive()) return;
    const script = targetScript(target, input.scripts)!;
    if (!isPerClientPreview(script))
      input.onStarting?.(target, script, target.id === selectedBrowser?.id);
  }
  return { views, selectedBrowser };
}

async function runBrowserTargets(input: PreviewLaunchInput, browserTargets: PreviewTarget[]) {
  if (!browserTargets.length) return;
  const prepared = prepareBrowserViews(input, browserTargets);
  if (!prepared) return;
  const { views, selectedBrowser } = prepared;
  const ready = new Map<string, WorkspaceScriptPayload>();
  for (const target of browserTargets) {
    if (!input.isActive()) return;
    if (ready.has(target.scriptName)) continue;
    const existing = targetScript(target, input.scripts);
    // A per-client project never starts the one shared service; the opener loads
    // the authenticated private viewer and the host starts this client's instance.
    if (isPerClientPreview(existing)) {
      if (!input.perClientInstancesSupported) {
        throw new Error(PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE);
      }
      ready.set(target.scriptName, existing!);
      continue;
    }
    const script = await startProjectPreview({ ...input, scriptName: target.scriptName });
    if (!script || !input.isActive()) return;
    ready.set(target.scriptName, script);
  }
  // Create background views first. Selecting the requested view is the final action.
  for (const target of views) {
    if (!input.isActive()) return;
    await input.open(target, ready.get(target.scriptName)!, target.id === selectedBrowser?.id);
  }
}

async function runDesktopTarget(input: PreviewLaunchInput, target: PreviewTarget) {
  if (!input.isActive()) return;
  // Native apps use the existing command lifecycle. They never become browser guests.
  const response = await input.client.listWorkspaceScripts(input.workspaceId);
  if (!input.isActive()) return;
  if (response.error || (response.workspaceId && response.workspaceId !== input.workspaceId))
    throw new Error("PREVIEW_START_FAILED: The desktop app could not start.");
  const { scripts } = response;
  const script = targetScript(target, scripts ?? []);
  if (!script) throw new Error("PREVIEW_CONFIG_INVALID: This desktop app command is unavailable.");
  if (script.lifecycle === "running") {
    if (script.terminalId) input.onServiceTerminalAvailable?.(script.terminalId);
    return;
  }
  input.onStatus(`Opening ${target.name}…`);
  const result = await input.client.startWorkspaceScript(input.workspaceId, target.scriptName);
  if (!input.isActive()) return;
  if (result.error) throw new Error("PREVIEW_START_FAILED: The desktop app could not start.");
  if (result.terminalId) input.onServiceStarted?.(result.terminalId);
  if (result.terminalId && input.isActive()) input.onServiceTerminalAvailable?.(result.terminalId);
}

/** One explicit launch, using the existing service and command lifecycle owners. */
export async function runPreviewTargets(input: PreviewLaunchInput) {
  if (!input.isActive()) return;
  const targets = selectTargets(input);
  // Selecting a browser view can unmount its launcher, so do native starts first.
  for (const target of targets.filter(isDesktopTarget)) await runDesktopTarget(input, target);
  await runBrowserTargets(
    input,
    targets.filter((target) => !isDesktopTarget(target)),
  );
}
