import type { ProviderInstallSnapshot } from "@getpaseo/protocol/provider-install";
import { working, type Recipe } from "./use-cli-update";

type Job = ProviderInstallSnapshot["job"];

export function noticeKey(serverId: string, recipe: Recipe): string {
  return `${serverId}:${recipe.id}:${recipe.version}`;
}

export function confirmationMessage(recipe: Recipe): string {
  if (recipe.installedVersion === recipe.version)
    return `Amble will refresh ${recipe.label}'s managed dependencies. The CLI version stays at v${recipe.version}. Running sessions stay in place.`;
  if (recipe.source === "system")
    return `Amble will install its supported ${recipe.label} v${recipe.version} on this computer and use it for new agent sessions. Your existing CLI and running sessions stay in place.`;
  return `Amble will use ${recipe.label} v${recipe.version} for new agent sessions on this computer. Running sessions stay in place.`;
}

function selectRecipe(
  snapshot: ProviderInstallSnapshot | null,
  selected: Recipe | null,
  job: Job,
  dismissed: ReadonlySet<string> | null,
  serverId: string,
) {
  // Active jobs remain visible even when their offer was previously dismissed.
  if (working(job)) return snapshot?.recipes.find((item) => item.id === job?.providerId);
  if (selected && (!job || job.providerId === selected.id)) return selected;
  return snapshot?.recipes.find(
    (item) => item.updateAvailable === true && !dismissed?.has(noticeKey(serverId, item)),
  );
}

function progressState(
  recipe: Recipe,
  inspected: Recipe | undefined,
  job: Job,
  requesting: boolean,
  selected: boolean,
  error: string,
) {
  const success = Boolean(
    job?.phase === "installed" &&
    !requesting &&
    inspected?.installedVersion === recipe.version &&
    inspected?.source === "managed" &&
    inspected?.updateAvailable === false,
  );
  const verifying = selected && job?.phase === "installed" && !success && !error;
  return { success, verifying, busy: requesting || working(job) || verifying };
}

function content(
  recipe: Recipe,
  job: Job,
  state: ReturnType<typeof progressState>,
  requesting: boolean,
  cancelling: boolean,
  error: string,
) {
  let message = `Installed ${recipe.installedVersion}; Amble supports v${recipe.version}.`;
  if (recipe.installedVersion === recipe.version)
    message = `A managed dependency refresh is available. The CLI version stays at v${recipe.version}.`;
  let title = `${recipe.label} update available`;
  let variant: "default" | "success" | "error" = "default";
  if (state.success) {
    title = `${recipe.label} updated`;
    message = `Verified v${recipe.version}. New agent sessions will use this version.`;
    variant = "success";
  }
  if (state.busy) {
    title = `Updating ${recipe.label}…`;
    message = job?.message || "Starting CLI update…";
    if (state.verifying) message = "Checking the installed version…";
    if (requesting) message = cancelling ? "Cancelling CLI update…" : "Starting CLI update…";
  }
  if (job?.phase === "error" || job?.phase === "cancelled" || error) {
    message = error || job?.message || message;
    variant = "error";
  }
  return { title, message, variant };
}

export function cliUpdatePresentation({
  snapshot,
  selected,
  job,
  dismissed,
  serverId,
  requesting,
  cancelling,
  error,
}: {
  snapshot: ProviderInstallSnapshot | null;
  selected: Recipe | null;
  job: Job;
  dismissed: ReadonlySet<string> | null;
  serverId: string;
  requesting: boolean;
  cancelling: boolean;
  error: string;
}) {
  const recipe = selectRecipe(snapshot, selected, job, dismissed, serverId);
  if (!recipe) return null;
  const currentJob = job?.providerId === recipe.id ? job : null;
  const inspected = snapshot?.recipes.find((item) => item.id === recipe.id);
  const state = progressState(recipe, inspected, currentJob, requesting, Boolean(selected), error);
  return {
    recipe,
    ...state,
    ...content(recipe, currentJob, state, requesting, cancelling, error),
    canCancel: currentJob?.phase === "installing" && !requesting,
  };
}
