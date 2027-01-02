// ADR-0426: what each per-device toggle lets a limited device ask for and receive.
// These are lists on purpose. A request or event that is not named here is refused, so
// anything added to the protocol later stays refused until it is added to a toggle.
import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import {
  DEVICE_TOGGLES,
  DEVICE_TOGGLE_RULES,
  type DeviceToggle,
} from "@getpaseo/protocol/remote-access";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import type { DaemonPermission } from "./index.js";

type In = SessionInboundMessage["type"];
type Out = SessionOutboundMessage["type"];

export { DEVICE_TOGGLES, type DeviceToggle };

interface ToggleRule {
  /** What existing handlers check once a request has passed the lists. */
  permissions: readonly DaemonPermission[];
  inbound: readonly In[];
  outbound: readonly Out[];
}

/** Connection upkeep every limited device needs. */
const BASE_INBOUND: ReadonlySet<In> = new Set<In>([
  "client_heartbeat",
  "subscription.release.request",
  "session.events.set_subscription.request",
]);
const BASE_OUTBOUND: ReadonlySet<Out> = new Set<Out>([
  "rpc_error",
  "subscription.release.response",
  "session.events.set_subscription.response",
]);

export const TOGGLE_RULES: Record<DeviceToggle, ToggleRule> = {
  "chats.read": {
    permissions: ["workspace.read"],
    inbound: [
      "fetch_workspaces_request",
      "project.list.request",
      "project.icon.get.request",
      "project_icon_request",
      "fetch_agents_request",
      "fetch_agent_request",
      "fetch_agent_history_request",
      "history.transcripts.search.request",
      "fetch_agent_timeline_request",
      "agent.timeline.set_subscription.request",
      "agent.timeline.search.request",
      "agent.timeline.list_prompts.request",
      "agent.prompts.history.request",
      "agent.reactions.get.request",
      "agent.form_draft.get.request",
      "agent.provider_subagents.list.request",
      "agent.provider_subagents.timeline.get.request",
      "agent.queue.sync.request",
    ],
    outbound: [
      "fetch_workspaces_response",
      "workspace_update",
      "project.list.response",
      "project.icon.get.response",
      "project_icon_response",
      "fetch_agents_response",
      "fetch_agent_response",
      "fetch_agent_history_response",
      "history.transcripts.search.response",
      "fetch_agent_timeline_response",
      "agent_update",
      "agent_stream",
      "agent_status",
      "agent_deleted",
      "agent_archived",
      "agent_permission_request",
      "agent_permission_resolved",
      "agent.timeline.set_subscription.response",
      "agent.timeline.search.response",
      "agent.timeline.list_prompts.response",
      "agent.prompts.history.response",
      "agent.timeline.replacement",
      "agent.timeline.rewind",
      "agent.reactions.get.response",
      "agent.form_draft.get.response",
      "agent.reactions.changed",
      "agent.provider_subagents.list.response",
      "agent.provider_subagents.timeline.get.response",
      "agent.provider_subagents.update",
      "agent.queue.sync.response",
      "agent.queue.update",
    ],
  },
  "chats.send": {
    permissions: ["workspace.write"],
    inbound: [
      "send_agent_message_request",
      "agent.form_draft.set.request",
      "cancel_agent_request",
      "agent_permission_response",
      "clear_agent_attention",
    ],
    outbound: [
      "send_agent_message_response",
      "agent.form_draft.set.response",
      "cancel_agent_response",
      "clear_agent_attention_response",
    ],
  },
  "files.read": {
    permissions: ["workspace.read"],
    inbound: [
      "fetch_workspaces_request",
      "file_explorer_request",
      "fs.file.subscribe.request",
      "fs.file.unsubscribe.request",
      "checkout_status_request",
      "checkout.diff.get.request",
      "checkout.commits.list.request",
      "checkout.commits.file_diff.request",
    ],
    outbound: [
      "fetch_workspaces_response",
      "workspace_update",
      "file_explorer_response",
      "fs.file.subscribe.response",
      "fs.file.unsubscribe.response",
      "fs.file.update",
      "checkout_status_response",
      "checkout.diff.get.response",
      "checkout.commits.list.response",
      "checkout.commits.file_diff.response",
    ],
  },
  "files.write": {
    permissions: ["workspace.write"],
    inbound: ["fs.file.write.request"],
    outbound: ["fs.file.write.response"],
  },
  "watch.calls": {
    // Needs `chats.read`, so the Watch can name the Bots it speaks to; this adds only the call grant.
    permissions: ["workspace.read"],
    inbound: ["watch.call.request"],
    outbound: ["watch.call.response"],
  },
  terminal: {
    permissions: ["workspace.read", "workspace.write"],
    inbound: [
      "fetch_workspaces_request",
      "list_terminals_request",
      "subscribe_terminals_request",
      "unsubscribe_terminals_request",
      "create_terminal_request",
      "agent.shell.run.request",
      "subscribe_terminal_request",
      "unsubscribe_terminal_request",
      "terminal_input",
      "kill_terminal_request",
      "capture_terminal_request",
      "terminal.rename.request",
    ],
    outbound: [
      "fetch_workspaces_response",
      "workspace_update",
      "list_terminals_response",
      "terminals_changed",
      "create_terminal_response",
      "agent.shell.run.response",
      "subscribe_terminal_response",
      "kill_terminal_response",
      "capture_terminal_response",
      "terminal.rename.response",
      "terminal_stream_exit",
      "terminal_attention_required",
    ],
  },
};

const KNOWN: ReadonlySet<string> = new Set(DEVICE_TOGGLES);

/** Unknown names (a newer build wrote them) and toggles missing what they need count as off. */
export function effectiveToggles(stored: readonly string[]): ReadonlySet<DeviceToggle> {
  const known = new Set(stored.filter((value): value is DeviceToggle => KNOWN.has(value)));
  for (const toggle of known) {
    const needs = DEVICE_TOGGLE_RULES[toggle].requires;
    if (needs && !known.has(needs)) known.delete(toggle);
  }
  return known;
}

/** A choice the owner may save: every name is known, none is missing what it needs, not empty. */
export function checkedToggles(requested: readonly string[]): DeviceToggle[] {
  const unique = [...new Set(requested)];
  const effective = effectiveToggles(unique);
  if (!unique.length || effective.size !== unique.length)
    throw new Error("OWNER_PERMISSION_REVIEW_REQUIRED");
  return DEVICE_TOGGLES.filter((toggle) => effective.has(toggle));
}

export function togglesAllowInbound(toggles: ReadonlySet<DeviceToggle>, type: In): boolean {
  if (toggles.size === 0) return false;
  return BASE_INBOUND.has(type) || [...toggles].some((t) => TOGGLE_RULES[t].inbound.includes(type));
}

export function togglesAllowOutbound(toggles: ReadonlySet<DeviceToggle>, type: Out): boolean {
  if (toggles.size === 0) return false;
  return (
    BASE_OUTBOUND.has(type) || [...toggles].some((t) => TOGGLE_RULES[t].outbound.includes(type))
  );
}

export function togglesPermissions(toggles: ReadonlySet<DeviceToggle>): DaemonPermission[] {
  return [...new Set([...toggles].flatMap((t) => TOGGLE_RULES[t].permissions))];
}

/** Requests that name a folder. A limited device may only name one inside a registered project. */
const FOLDER_REQUESTS: ReadonlySet<In> = new Set([
  "file_explorer_request",
  "fs.file.subscribe.request",
  "fs.file.write.request",
  "checkout_status_request",
  "checkout.diff.get.request",
  "checkout.commits.list.request",
  "checkout.commits.file_diff.request",
  "checkout.history.read.request",
  "checkout.history.write.request",
]);

/** The real location, also for a file that does not exist yet. Null when it cannot be known. */
async function resolved(target: string): Promise<string | null> {
  try {
    return await realpath(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") return null;
    const parent = path.dirname(target);
    if (parent === target) return null;
    const base = await resolved(parent);
    return base === null ? null : path.join(base, path.basename(target));
  }
}

/** Git answers for a whole repository, so its top folder must be inside the project too. */
async function repositoryOf(folder: string): Promise<string | null> {
  try {
    await lstat(path.join(folder, ".git"));
    return folder;
  } catch {
    const parent = path.dirname(folder);
    return parent === folder ? null : repositoryOf(parent);
  }
}

const within = (root: string, target: string) => {
  const relative = path.relative(root, target);
  return !relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative);
};

/** Links are followed first, so one inside a project cannot lead a limited device outside it. */
export async function folderRequestAllowed(
  message: SessionInboundMessage,
  roots: () => Promise<readonly string[]>,
): Promise<boolean> {
  if (!FOLDER_REQUESTS.has(message.type)) return true;
  const { cwd, path: file } = message as { cwd?: unknown; path?: unknown };
  if (typeof cwd !== "string" || !path.isAbsolute(cwd)) return false;
  const folder = await resolved(cwd);
  if (folder === null) return false;
  const target = typeof file === "string" ? await resolved(path.resolve(folder, file)) : folder;
  if (target === null) return false;
  const repository = message.type.startsWith("checkout") ? await repositoryOf(folder) : null;
  for (const root of await roots()) {
    const real = await resolved(root);
    if (real === null || !within(real, folder) || !within(real, target)) continue;
    if (repository === null || within(real, repository)) return true;
  }
  return false;
}
