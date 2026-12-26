// What a client may not ask for while an agent has just sent input to this computer. The host
// cannot tell an agent's click in the Amble window from the person's, so for that time it refuses
// the requests that answer an approval or widen what an agent may do, whoever sends them.
//
// The list is what is known today, not proof that nothing else matters. See README.md.

/** How long after an agent's input an approval answer is refused: long enough for its click to land. */
export const AMBLE_ANSWER_SETTLE_MS = 3_000;
/** How long after an agent's input a permission-changing request is refused. */
export const AMBLE_SETTINGS_LOCK_MS = 60_000;

export const AMBLE_UI_LOCKED = "COMPUTER_USE_AMBLE_CONTROL_ACTIVE";

const SETTINGS_REQUESTS: ReadonlySet<string> = new Set([
  "agent.config.apply.request",
  "agent.create.request",
  "agent.provider.switch.request",
  "api_keys.manage.request",
  "approval.preapproved.request",
  "approval.rules.request",
  "create_agent_request",
  "daemon.auth.password.set.request",
  "daemon.config.reload.request",
  "daemon.get_pairing_offer.request",
  "dangerous.commands.set_policy.request",
  "host.wake.grant.request",
  "hub.management.daemon.connect.request",
  "hub.management.daemon.permissions.update.request",
  "import_agent_request",
  "mcp_server.approval_codes.create.request",
  "network.tunnel.create_ticket.request",
  "paired.devices.request",
  "password_managers.manage.request",
  "plugin.addon.install.request",
  "plugin.directory.install.request",
  "plugin.enable.request",
  "plugin.source.install.request",
  "plugin.trust.request",
  "remote.models.lending.set.request",
  "resume_agent_request",
  "sandbox.container.create.request",
  "schedule/create",
  "schedule/update",
  "set_agent_feature_request",
  "set_agent_mode_request",
  "set_daemon_config_request",
  "team.member_access.request",
  "terminal_input",
  "write_project_config_request",
]);

/** Requests that only ever answer an approval. */
const ANSWER_REQUESTS: ReadonlySet<string> = new Set([
  "bot.owner-approvals.request",
  "channel.agent.pairing.approve.request",
  "mcp_server.approvals.decide.request",
  "preview.access.approve.request",
]);

/** The fields of a client message this reads. */
export interface UiLockMessage {
  type: string;
  response?: { behavior?: unknown };
  action?: unknown;
}

/** How long after an agent's input this request stays refused, or 0 when it is never held. */
export function ambleUiLockWindow(message: UiLockMessage): number {
  // Declining cannot widen anything, so a deny is always accepted.
  if (message.type === "agent_permission_response") {
    return message.response?.behavior === "deny" ? 0 : AMBLE_ANSWER_SETTLE_MS;
  }
  if (message.type === "stream.desktop.agent.request") {
    return message.action === "approve" ? AMBLE_ANSWER_SETTLE_MS : 0;
  }
  if (ANSWER_REQUESTS.has(message.type)) return AMBLE_ANSWER_SETTLE_MS;
  return SETTINGS_REQUESTS.has(message.type) ? AMBLE_SETTINGS_LOCK_MS : 0;
}
