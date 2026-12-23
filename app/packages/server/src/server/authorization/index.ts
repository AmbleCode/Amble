// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import { DAEMON_PERMISSIONS, type DaemonPermission } from "@getpaseo/protocol/messages";
import {
  type PermissionRequirement,
  requiredPermissionForInbound,
  requiredPermissionForOutbound,
} from "./operation-permissions.js";
import {
  type DeviceToggle,
  togglesAllowInbound,
  togglesAllowOutbound,
  togglesPermissions,
} from "./device-toggles.js";

export {
  DEVICE_TOGGLES,
  TOGGLE_RULES,
  checkedToggles,
  effectiveToggles,
  folderRequestAllowed,
  type DeviceToggle,
} from "./device-toggles.js";
export { DAEMON_PERMISSIONS, type DaemonPermission };
export { appActionCapability } from "./operation-permissions.js";

const daemonPermissionSet: ReadonlySet<string> = new Set(DAEMON_PERMISSIONS);

export function isDaemonPermission(value: string): value is DaemonPermission {
  return daemonPermissionSet.has(value);
}

export function parseDaemonPermissions(values: readonly string[]): DaemonPermission[] {
  const permissions = [...new Set(values)];
  if (!permissions.every(isDaemonPermission)) throw new Error("Invalid daemon permission");
  return permissions;
}

export { OWNER_PERMISSIONS } from "./owner-permissions.js";

// The preview credential's optional desktop grant is a separate session lane.
// Keep an explicit wire allowlist so future null-permission events cannot leak
// project, source, terminal, or agent state to that lane.
const VIEWER_DESKTOP_INBOUND: ReadonlySet<SessionInboundMessage["type"]> = new Set([
  "stream.desktop.connect.request",
  "stream.desktop.input.request",
  "stream.desktop.native-input.request",
  "stream.desktop.signal.request",
  "stream.desktop.status.request",
  "stream.desktop.open.request",
  "stream.desktop.stop.request",
]);
const VIEWER_DESKTOP_OUTBOUND: ReadonlySet<SessionOutboundMessage["type"]> = new Set([
  "stream.desktop.data",
  "stream.desktop.ended",
  "stream.desktop.signal",
  "stream.desktop.status.response",
  "stream.desktop.open.response",
  "stream.desktop.stop.response",
  "rpc_error",
]);

export class PermissionCeilingError extends Error {
  readonly missingPermissions: readonly DaemonPermission[];

  constructor(missingPermissions: readonly DaemonPermission[], message?: string) {
    super(message ?? `Caller lacks permission to grant: ${missingPermissions.join(", ")}`);
    this.name = "PermissionCeilingError";
    this.missingPermissions = missingPermissions;
  }
}

/** Reject any requested permission that falls outside the caller's effective permission ceiling. */
export function assertPermissionsWithinCeiling(
  requested: readonly DaemonPermission[],
  ceiling: readonly DaemonPermission[],
): void {
  const held = new Set(ceiling);
  const missing = [...new Set(requested.filter((permission) => !held.has(permission)))];
  if (missing.length > 0) {
    throw new PermissionCeilingError(missing);
  }
}

/** Requests that click, type or scroll on a computer's screen, or ask for a session that may. */
export function needsDesktopControl(message: SessionInboundMessage): boolean {
  return (
    message.type === "stream.desktop.input.request" ||
    message.type === "stream.desktop.native-input.request" ||
    (message.type === "stream.desktop.open.request" && message.grant === "desktop-control")
  );
}

export class SessionAuthorization {
  private permissions: ReadonlySet<DaemonPermission>;

  constructor(
    permissions: readonly DaemonPermission[],
    private readonly desktopViewer = false,
    private readonly additionalPermission?: (permission: DaemonPermission) => boolean,
    /**
     * Set for a limited device (ADR-0426), and read on every check so that a change the owner
     * makes applies to the open connection. Returns null once the record has been upgraded to
     * a full Owner grant, so the normal permission set decides again.
     */
    private readonly toggles?: () => ReadonlySet<DeviceToggle> | null,
  ) {
    this.permissions = new Set(permissions);
  }

  /** Null when this is not a limited device. */
  deviceToggles(): ReadonlySet<DeviceToggle> | null {
    return this.toggles?.() ?? null;
  }

  // Callers may pass only a message type. The stream grant checks in requiredPermissionForInbound
  // read other fields and apply only to stream open requests, which always arrive complete; a
  // type-only message falls through to the type's base permission.
  allowsInbound(message: Pick<SessionInboundMessage, "type">): boolean {
    const full = message as SessionInboundMessage;
    const toggles = this.deviceToggles();
    // The permission check still runs, so a granted request that needs more is refused.
    if (toggles && !togglesAllowInbound(toggles, message.type)) return false;
    // Seeing a computer's screen and controlling it are separate grants. A desktop-only viewer
    // lane has its own scope, so this applies to every other connection.
    if (
      !this.isDesktopViewer() &&
      needsDesktopControl(full) &&
      !this.allowsPermission("desktop.control")
    )
      return false;
    if (this.isDesktopViewer())
      return (
        VIEWER_DESKTOP_INBOUND.has(message.type) && this.allows(requiredPermissionForInbound(full))
      );
    return this.allows(requiredPermissionForInbound(full));
  }

  allowsOutbound(message: SessionOutboundMessage): boolean {
    const toggles = this.deviceToggles();
    if (toggles) return togglesAllowOutbound(toggles, message.type);
    if (this.isDesktopViewer())
      return (
        VIEWER_DESKTOP_OUTBOUND.has(message.type) &&
        this.allows(requiredPermissionForOutbound(message))
      );
    return this.allows(requiredPermissionForOutbound(message));
  }

  private isDesktopViewer(): boolean {
    return this.desktopViewer;
  }

  replacePermissions(permissions: readonly DaemonPermission[]): void {
    this.permissions = new Set(permissions);
  }

  listPermissions(): DaemonPermission[] {
    const toggles = this.deviceToggles();
    if (toggles) return togglesPermissions(toggles);
    return [
      ...new Set([
        ...this.permissions,
        ...DAEMON_PERMISSIONS.filter(
          (permission) => this.additionalPermission?.(permission) === true,
        ),
      ]),
    ];
  }

  allowsPermission(permission: DaemonPermission): boolean {
    const toggles = this.deviceToggles();
    if (toggles) return togglesPermissions(toggles).includes(permission);
    return this.permissions.has(permission) || this.additionalPermission?.(permission) === true;
  }

  private allows(requirement: PermissionRequirement | undefined): boolean {
    if (requirement === null) return true;
    // A missing mapping means this build does not recognize the operation. Deny instead
    // of crashing the handler with a TypeError that surfaces as an invalid message.
    if (requirement === undefined) return false;
    if (typeof requirement === "string") return this.allowsPermission(requirement);
    if (Array.isArray(requirement)) {
      return requirement.some((permission) => this.allowsPermission(permission));
    }
    return (requirement as { readonly all: readonly DaemonPermission[] }).all.every((permission) =>
      this.allowsPermission(permission),
    );
  }
}

const LEGACY_HUB_EXECUTION_SCOPE = "hub.execution.*";

export function permissionsForLegacyHubScopes(
  scopes: readonly string[],
): readonly DaemonPermission[] {
  // COMPAT(semanticHubPermissions): added in v0.7, remove after Hub enrollment uses permissions.
  return scopes.includes(LEGACY_HUB_EXECUTION_SCOPE) ? ["hub.execute"] : [];
}

/**
 * COMPAT(publishManage): added in v0.1.x, remove after 2027-03-18. Publishing moved from
 * `daemon.manage` to `publish.manage`. A principal enrolled before the change already exercised
 * publishing through `daemon.manage`; it keeps that authority instead of silently losing it.
 */
export function withLegacyPublishAuthority(
  permissions: readonly DaemonPermission[],
): DaemonPermission[] {
  if (!permissions.includes("daemon.manage") || permissions.includes("publish.manage")) {
    return [...permissions];
  }
  return [...permissions, "publish.manage"];
}
