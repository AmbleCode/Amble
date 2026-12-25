// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  type SessionInboundMessage,
  type SessionOutboundMessage,
} from "../messages.js";
import {
  DAEMON_PERMISSIONS,
  OWNER_PERMISSIONS,
  PermissionCeilingError,
  SessionAuthorization,
  assertPermissionsWithinCeiling,
  permissionsForLegacyHubScopes,
  parseDaemonPermissions,
  withLegacyPublishAuthority,
} from "./index.js";

// Some ported modules contribute a nested discriminated union; flatten to leaf objects.
function leafTypes(options: readonly unknown[]): string[] {
  return options.flatMap((option) => {
    const candidate = option as {
      shape?: { type: { value: string } };
      options?: readonly unknown[];
    };
    return candidate.shape ? [candidate.shape.type.value] : leafTypes(candidate.options ?? []);
  });
}

function inboundOperationTypes(): SessionInboundMessage["type"][] {
  return leafTypes(SessionInboundMessageSchema.options) as SessionInboundMessage["type"][];
}

function outboundOperationTypes(): SessionOutboundMessage["type"][] {
  return leafTypes(SessionOutboundMessageSchema.options) as SessionOutboundMessage["type"][];
}

function inboundMessage(type: SessionInboundMessage["type"]): SessionInboundMessage {
  return { type } as SessionInboundMessage;
}

function outboundMessage(type: SessionOutboundMessage["type"]): SessionOutboundMessage {
  if (type === "status")
    return {
      type,
      payload: { status: "agent_create_failed", error: "test", requestId: "test" },
    } as SessionOutboundMessage;
  return { type } as SessionOutboundMessage;
}

describe("SessionAuthorization", () => {
  test("local model discovery and saved configuration require daemon management in both directions", () => {
    const request = {
      type: "localmodel.catalog.request",
      requestId: "local",
      operation: "discover",
    } as const;
    const response = {
      type: "localmodel.catalog.response",
      payload: { requestId: "local", models: [], servers: [] },
    } as const;
    for (const permissions of [
      [],
      ["daemon.read"],
      ["workspace.read", "workspace.write"],
      ["hub.execute"],
    ] as const) {
      const authorization = new SessionAuthorization(permissions);
      expect(authorization.allowsInbound(request)).toBe(false);
      expect(
        authorization.allowsOutbound({
          ...response,
          payload: { ...response.payload, models: [], servers: [] },
        }),
      ).toBe(false);
    }
    const owner = new SessionAuthorization(["daemon.manage"]);
    expect(owner.allowsInbound(request)).toBe(true);
    owner.replacePermissions([]);
    expect(owner.allowsInbound(request)).toBe(false);
  });

  test("user-initiated Ollama model pull requires daemon management and revokes cleanly", () => {
    const request: SessionInboundMessage = {
      type: "localmodel.managed.request",
      requestId: "pull",
      operation: "pull",
      modelId: "granite-4.2-3b-q4-k-m",
      confirmedLicense: "Apache-2.0",
      confirmedModelBytes: 2_244_023_965,
    };
    const response: SessionOutboundMessage = {
      type: "localmodel.managed.response",
      payload: { requestId: "pull", ollama: "running", installed: false, models: [], job: null },
    };
    const denied = new SessionAuthorization(["workspace.read", "hub.execute"]);
    expect(denied.allowsInbound(request)).toBe(false);
    expect(denied.allowsOutbound(response)).toBe(false);
    const owner = new SessionAuthorization(["daemon.manage"]);
    expect(owner.allowsInbound(request)).toBe(true);
    expect(owner.allowsOutbound(response)).toBe(true);
    owner.replacePermissions([]);
    expect(owner.allowsInbound(request)).toBe(false);
    expect(owner.allowsOutbound(response)).toBe(false);
  });

  test("model-server discovery requires daemon.manage in both directions and no narrower grant", () => {
    const request: SessionInboundMessage = {
      type: "modelserver.discovery.request",
      requestId: "mdns",
      options: { mdns: true },
    };
    const response: SessionOutboundMessage = {
      type: "modelserver.discovery.response",
      payload: {
        requestId: "mdns",
        candidates: [],
        diagnostics: [],
        truncated: false,
        deadlineReached: false,
        scannedHosts: 0,
      },
    };
    for (const permissions of [
      [],
      ["daemon.read"],
      ["workspace.read", "workspace.write"],
      ["hub.execute"],
      ["publish.manage"],
    ] as const) {
      const authorization = new SessionAuthorization(permissions);
      expect(authorization.allowsInbound(request)).toBe(false);
      expect(authorization.allowsOutbound(response)).toBe(false);
    }
    const owner = new SessionAuthorization(["daemon.manage"]);
    expect(owner.allowsInbound(request)).toBe(true);
    expect(owner.allowsOutbound(response)).toBe(true);
    owner.replacePermissions([]);
    expect(owner.allowsInbound(request)).toBe(false);
    expect(owner.allowsOutbound(response)).toBe(false);
  });

  test("owner authority covers every session operation", () => {
    const authorization = new SessionAuthorization(OWNER_PERMISSIONS);

    expect(
      inboundOperationTypes().every((type) => authorization.allowsInbound(inboundMessage(type))),
    ).toBe(true);
    expect(
      outboundOperationTypes().every((type) => authorization.allowsOutbound(outboundMessage(type))),
    ).toBe(true);
  });

  test("host wake grants need daemon.read and never workspace-only authority", () => {
    const request: SessionInboundMessage = { type: "host.wake.grant.request", requestId: "wake" };
    expect(new SessionAuthorization(OWNER_PERMISSIONS).allowsInbound(request)).toBe(true);
    expect(new SessionAuthorization(["daemon.read"]).allowsInbound(request)).toBe(true);
    expect(new SessionAuthorization(["workspace.read"]).allowsInbound(request)).toBe(false);
    expect(new SessionAuthorization([]).allowsInbound(request)).toBe(false);
    expect(
      new SessionAuthorization(["daemon.read"]).allowsOutbound({
        type: "host.wake.grant.response",
        payload: { requestId: "wake", ok: false, code: "WAKE_UNAVAILABLE", grant: null },
      }),
    ).toBe(true);
  });

  test("upload download tokens keep the workspace.read boundary", () => {
    // The global-upload branch rides the same message type as the workspace download
    // token, so the permission boundary is decided by the type, not the path shape.
    const uploadTokenRequest: SessionInboundMessage = {
      type: "file_download_token_request",
      cwd: "",
      path: "",
      uploadPath: "/home/user/.paseo/uploads/upload-a/report.pdf",
      requestId: "upload-token",
    };

    expect(new SessionAuthorization(OWNER_PERMISSIONS).allowsInbound(uploadTokenRequest)).toBe(
      true,
    );
    expect(new SessionAuthorization(["workspace.read"]).allowsInbound(uploadTokenRequest)).toBe(
      true,
    );
    // App-only shape: daemon status without workspace authority.
    expect(new SessionAuthorization(["daemon.read"]).allowsInbound(uploadTokenRequest)).toBe(false);
    expect(new SessionAuthorization([]).allowsInbound(uploadTokenRequest)).toBe(false);
  });

  test("semantic permissions authorize operations instead of RPC namespaces", () => {
    const authorization = new SessionAuthorization(["hub.execute"]);

    expect(authorization.allowsInbound(inboundMessage("hub.execution.agent.create.request"))).toBe(
      true,
    );
    expect(authorization.allowsOutbound(outboundMessage("hub.execution.agent.update"))).toBe(true);
    expect(authorization.allowsInbound(inboundMessage("get_providers_snapshot_request"))).toBe(
      true,
    );
    expect(authorization.allowsInbound(inboundMessage("refresh_providers_snapshot_request"))).toBe(
      true,
    );
    expect(authorization.allowsOutbound(outboundMessage("get_providers_snapshot_response"))).toBe(
      true,
    );
    expect(authorization.allowsOutbound(outboundMessage("providers_snapshot_update"))).toBe(true);
    expect(
      authorization.allowsOutbound(outboundMessage("refresh_providers_snapshot_response")),
    ).toBe(true);
    expect(authorization.allowsInbound(inboundMessage("get_daemon_config_request"))).toBe(false);
    expect(authorization.allowsInbound(inboundMessage("provider_diagnostic_request"))).toBe(false);
    expect(authorization.allowsInbound(inboundMessage("ping"))).toBe(false);
    expect(
      authorization.allowsInbound(inboundMessage("hub.management.daemon.get_status.request")),
    ).toBe(false);
  });

  test("changing an agent's account takes the same permission as changing its model", () => {
    const modelChange = new SessionAuthorization(["workspace.write"]);
    const readOnly = new SessionAuthorization(["workspace.read", "daemon.read"]);

    for (const type of ["set_agent_model_request", "agent.provider.continue.request"] as const) {
      expect(modelChange.allowsInbound(inboundMessage(type))).toBe(true);
      expect(readOnly.allowsInbound(inboundMessage(type))).toBe(false);
    }
    expect(modelChange.allowsOutbound(outboundMessage("agent.provider.continue.response"))).toBe(
      true,
    );
    expect(readOnly.allowsOutbound(outboundMessage("agent.provider.continue.response"))).toBe(
      false,
    );
  });

  test("Hub can operate ordinary agents and recover workspaces without daemon administration", () => {
    const authorization = new SessionAuthorization(["hub.execute"]);
    for (const type of [
      "create_agent_request",
      "workspace.title.set.request",
      "fetch_agents_request",
      "fetch_agent_request",
      "agent.timeline.set_subscription.request",
      "send_agent_message_request",
      "workspace.recovery.inspect.request",
      "workspace.archive.inspect.request",
      "workspace.recovery.restore.request",
      "archive_workspace_request",
      "cancel_agent_request",
    ] as const) {
      expect(authorization.allowsInbound(inboundMessage(type))).toBe(true);
    }
    for (const type of [
      "status",
      "agent_update",
      "agent_stream",
      "workspace_update",
      "rpc_error",
      "workspace.title.set.response",
      "fetch_agents_response",
      "fetch_agent_response",
      "agent.timeline.set_subscription.response",
      "send_agent_message_response",
      "workspace.recovery.inspect.response",
      "workspace.archive.inspect.response",
      "workspace.recovery.restore.response",
      "archive_workspace_response",
      "cancel_agent_response",
    ] as const) {
      expect(authorization.allowsOutbound(outboundMessage(type))).toBe(true);
    }
    for (const type of [
      "restart_server_request",
      "terminal_input",
      "hub.management.daemon.permissions.update.request",
    ] as const) {
      expect(authorization.allowsInbound(inboundMessage(type))).toBe(false);
    }
    expect(
      authorization.allowsOutbound({
        type: "status",
        payload: { status: "shutdown_requested", clientId: "owner", requestId: "shutdown" },
      }),
    ).toBe(false);
    authorization.replacePermissions([]);
    expect(authorization.allowsInbound(inboundMessage("send_agent_message_request"))).toBe(false);
    expect(authorization.allowsOutbound(outboundMessage("agent_update"))).toBe(false);
  });

  test("correlated authorization errors can always be emitted", () => {
    const authorization = new SessionAuthorization([]);

    expect(authorization.allowsOutbound(outboundMessage("rpc_error"))).toBe(true);
  });

  test("legacy Hub authority is translated at one compatibility boundary", () => {
    expect(permissionsForLegacyHubScopes(["hub.execution.*"])).toEqual(["hub.execute"]);
    expect(permissionsForLegacyHubScopes(["*"])).toEqual([]);
  });

  test("a pre-publish principal keeps the publishing authority it already exercised", () => {
    for (const permissions of [["daemon.manage"], ["daemon.manage", "workspace.read"]]) {
      const migrated = withLegacyPublishAuthority(permissions);
      expect(migrated).toContain("publish.manage");
      expect(migrated).toContain("daemon.manage");
      expect(new Set(migrated).size).toBe(migrated.length);
    }
    // No daemon authority means no legacy publishing authority to carry forward.
    expect(withLegacyPublishAuthority(["workspace.read"])).toEqual(["workspace.read"]);
    // Already migrated principals are left alone, and the original array is not mutated.
    const current = ["daemon.manage", "publish.manage"];
    expect(withLegacyPublishAuthority(current)).toEqual(current);
    expect(current).toEqual(["daemon.manage", "publish.manage"]);
  });

  test("permission names are semantic", () => {
    expect(
      DAEMON_PERMISSIONS.every(
        (permission) => !permission.includes("*") && !permission.includes("request"),
      ),
    ).toBe(true);
  });

  test("permission parsing validates against the shared registry and removes duplicates", () => {
    expect(parseDaemonPermissions(["hub.execute", "hub.execute"])).toEqual(["hub.execute"]);
    expect(() => parseDaemonPermissions(["hub.execution.*"])).toThrow("Invalid daemon permission");
  });

  test("authorizes agent.queue operations with workspace.read, workspace.write, and hub.execute", () => {
    const readOnly = new SessionAuthorization(["workspace.read"]);
    expect(readOnly.allowsInbound(inboundMessage("agent.queue.sync.request"))).toBe(true);
    expect(readOnly.allowsInbound(inboundMessage("agent.queue.withdraw.request"))).toBe(false);
    expect(readOnly.allowsInbound(inboundMessage("agent.queue.move.request"))).toBe(false);
    expect(readOnly.allowsInbound(inboundMessage("agent.queue.promote.request"))).toBe(false);
    expect(readOnly.allowsOutbound(outboundMessage("agent.queue.sync.response"))).toBe(true);
    expect(readOnly.allowsOutbound(outboundMessage("agent.queue.update"))).toBe(true);
    expect(readOnly.allowsOutbound(outboundMessage("agent.queue.withdraw.response"))).toBe(false);
    expect(readOnly.allowsOutbound(outboundMessage("agent.queue.move.response"))).toBe(false);
    expect(readOnly.allowsOutbound(outboundMessage("agent.queue.promote.response"))).toBe(false);

    const writer = new SessionAuthorization(["workspace.write"]);
    expect(writer.allowsInbound(inboundMessage("agent.queue.withdraw.request"))).toBe(true);
    expect(writer.allowsInbound(inboundMessage("agent.queue.move.request"))).toBe(true);
    expect(writer.allowsInbound(inboundMessage("agent.queue.promote.request"))).toBe(true);
    expect(writer.allowsOutbound(outboundMessage("agent.queue.withdraw.response"))).toBe(true);
    expect(writer.allowsOutbound(outboundMessage("agent.queue.move.response"))).toBe(true);
    expect(writer.allowsOutbound(outboundMessage("agent.queue.promote.response"))).toBe(true);

    const hub = new SessionAuthorization(["hub.execute"]);
    expect(hub.allowsInbound(inboundMessage("agent.queue.withdraw.request"))).toBe(true);
    expect(hub.allowsInbound(inboundMessage("agent.queue.move.request"))).toBe(true);
    expect(hub.allowsInbound(inboundMessage("agent.queue.promote.request"))).toBe(true);
    expect(hub.allowsOutbound(outboundMessage("agent.queue.withdraw.response"))).toBe(true);
    expect(hub.allowsOutbound(outboundMessage("agent.queue.move.response"))).toBe(true);
    expect(hub.allowsOutbound(outboundMessage("agent.queue.promote.response"))).toBe(true);
  });

  test("assertPermissionsWithinCeiling permits subsets and rejects permissions outside the ceiling", () => {
    expect(() =>
      assertPermissionsWithinCeiling(["workspace.read"], ["access.manage", "workspace.read"]),
    ).not.toThrow();
    expect(() =>
      assertPermissionsWithinCeiling(OWNER_PERMISSIONS, OWNER_PERMISSIONS),
    ).not.toThrow();

    let caught: unknown;
    try {
      assertPermissionsWithinCeiling(
        ["workspace.read", "hub.execute", "workspace.write", "hub.execute"],
        ["access.manage", "workspace.read"],
      );
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(PermissionCeilingError);
    expect((caught as PermissionCeilingError).missingPermissions).toEqual([
      "hub.execute",
      "workspace.write",
    ]);
  });

  test("requires both daemon.manage and access.manage for daemon.auth.password.set", () => {
    const daemonOnly = new SessionAuthorization(["daemon.manage"]);
    expect(daemonOnly.allowsInbound(inboundMessage("daemon.auth.password.set.request"))).toBe(
      false,
    );
    expect(daemonOnly.allowsOutbound(outboundMessage("daemon.auth.password.set.response"))).toBe(
      false,
    );

    const accessOnly = new SessionAuthorization(["access.manage"]);
    expect(accessOnly.allowsInbound(inboundMessage("daemon.auth.password.set.request"))).toBe(
      false,
    );
    expect(accessOnly.allowsOutbound(outboundMessage("daemon.auth.password.set.response"))).toBe(
      false,
    );

    const both = new SessionAuthorization(["daemon.manage", "access.manage"]);
    expect(both.allowsInbound(inboundMessage("daemon.auth.password.set.request"))).toBe(true);
    expect(both.allowsOutbound(outboundMessage("daemon.auth.password.set.response"))).toBe(true);
  });
});

describe("Remote Desktop view and control", () => {
  const open = (grant: "desktop-view" | "desktop-control") =>
    ({
      type: "stream.desktop.open.request",
      requestId: "r",
      grant,
    }) as unknown as SessionInboundMessage;
  const viewer = new SessionAuthorization(["workspace.read", "workspace.write", "desktop.use"]);
  const controller = new SessionAuthorization([
    "workspace.read",
    "workspace.write",
    "desktop.use",
    "desktop.control",
  ]);

  test("a device that may only watch can open a view but not control or send input", () => {
    expect(viewer.allowsInbound(open("desktop-view"))).toBe(true);
    expect(viewer.allowsInbound(inboundMessage("stream.desktop.connect.request"))).toBe(true);
    expect(viewer.allowsInbound(open("desktop-control"))).toBe(false);
    expect(viewer.allowsInbound(inboundMessage("stream.desktop.input.request"))).toBe(false);
    expect(viewer.allowsInbound(inboundMessage("stream.desktop.native-input.request"))).toBe(false);
  });

  test("a device with the control grant may do all of it", () => {
    expect(controller.allowsInbound(open("desktop-control"))).toBe(true);
    expect(controller.allowsInbound(inboundMessage("stream.desktop.input.request"))).toBe(true);
    expect(controller.allowsInbound(inboundMessage("stream.desktop.native-input.request"))).toBe(
      true,
    );
  });

  test("control does not stand in for write access, and write access does not stand in for control", () => {
    const writer = new SessionAuthorization(["workspace.read", "workspace.write"]);
    expect(writer.allowsInbound(inboundMessage("stream.desktop.input.request"))).toBe(false);
  });

  test("a desktop-only viewer lane keeps its own interaction scope", () => {
    const lane = new SessionAuthorization(["desktop.use"], true);
    expect(lane.allowsInbound(inboundMessage("stream.desktop.input.request"))).toBe(true);
  });

  test("taking the grant away applies to the open connection", () => {
    const live = new SessionAuthorization(["workspace.read", "desktop.use", "desktop.control"]);
    expect(live.allowsInbound(inboundMessage("stream.desktop.input.request"))).toBe(true);
    live.replacePermissions(["workspace.read", "desktop.use"]);
    expect(live.allowsInbound(inboundMessage("stream.desktop.input.request"))).toBe(false);
  });
});
