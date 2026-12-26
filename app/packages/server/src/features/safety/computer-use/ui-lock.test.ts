import { describe, expect, it } from "vitest";
import { AMBLE_ANSWER_SETTLE_MS, AMBLE_SETTINGS_LOCK_MS, ambleUiLockWindow } from "./ui-lock.js";

describe("requests held while an agent drives this computer", () => {
  it("holds every way of answering an approval, but never a decline", () => {
    const held = (message: Parameters<typeof ambleUiLockWindow>[0]) =>
      expect(ambleUiLockWindow(message)).toBe(AMBLE_ANSWER_SETTLE_MS);
    held({ type: "agent_permission_response", response: { behavior: "allow" } });
    held({ type: "agent_permission_response" });
    held({ type: "stream.desktop.agent.request", action: "approve" });
    held({ type: "bot.owner-approvals.request" });
    held({ type: "mcp_server.approvals.decide.request" });
    held({ type: "preview.access.approve.request" });
    held({ type: "channel.agent.pairing.approve.request" });
    expect(
      ambleUiLockWindow({ type: "agent_permission_response", response: { behavior: "deny" } }),
    ).toBe(0);
  });

  it.each([
    "set_agent_mode_request",
    "set_agent_feature_request",
    "agent.config.apply.request",
    "create_agent_request",
    "agent.create.request",
    "set_daemon_config_request",
    "write_project_config_request",
    "daemon.get_pairing_offer.request",
    "daemon.auth.password.set.request",
    "approval.preapproved.request",
    "terminal_input",
    "import_agent_request",
    "resume_agent_request",
    "schedule/create",
    "schedule/update",
    "approval.rules.request",
    "dangerous.commands.set_policy.request",
    "mcp_server.approval_codes.create.request",
    "plugin.addon.install.request",
    "plugin.directory.install.request",
    "plugin.enable.request",
    "plugin.source.install.request",
    "plugin.trust.request",
    "remote.models.lending.set.request",
    "team.member_access.request",
  ])("holds %s", (type) => {
    expect(ambleUiLockWindow({ type })).toBe(AMBLE_SETTINGS_LOCK_MS);
  });

  it("does not hold reading, stopping or an agent's desktop input", () => {
    for (const type of ["fetch_agents_request", "cancel_agent_request", "ping"]) {
      expect(ambleUiLockWindow({ type })).toBe(0);
    }
    expect(ambleUiLockWindow({ type: "stream.desktop.agent.request", action: "stop" })).toBe(0);
  });
});
