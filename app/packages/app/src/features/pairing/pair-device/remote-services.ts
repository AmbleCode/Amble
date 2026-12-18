import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { PairedDeviceOperation, PairedDeviceResult } from "@getpaseo/protocol/paired-devices";
import type { PairDeviceServices } from "./services";
import { managePairedOwnerHost } from "./owner-host-manager";
import { useSessionStore } from "@/stores/session-store";

/** Compose the original page with this selected host's authenticated operations. */
export function createRemotePairDeviceServices(
  serverId: string,
  client: DaemonClient,
): PairDeviceServices {
  function call<A extends PairedDeviceOperation["action"]>(
    action: A,
    input: Extract<PairedDeviceOperation, { action: A }>["input"],
  ): Promise<Extract<PairedDeviceResult, { action: A }>["value"]>;
  async function call(
    action: PairedDeviceOperation["action"],
    input: PairedDeviceOperation["input"],
  ): Promise<PairedDeviceResult["value"]> {
    const operation = { action, input } as PairedDeviceOperation;
    const result = await client.managePairedDevices(operation);
    if (result.action !== action) throw new Error("OWNER_CONNECTION_UNAVAILABLE");
    return result.value;
  }
  let selfId: string | undefined;
  /** The owner list names what each limited device may do (ADR-0426). */
  const withToggles = async <P extends { id: string; label: string }>(principals: P[]) => {
    const features = useSessionStore.getState().sessions[serverId]?.serverInfo?.features;
    if (features?.deviceToggles !== true) return principals;
    const accounts = features.deviceConnectedAccounts === true;
    const listed = await managePairedOwnerHost({
      serverId,
      action: "list",
      includeToggles: true,
      ...(accounts ? { includeConnectedAccounts: true as const } : {}),
    });
    if (listed.action !== "list") throw new Error("OWNER_CONNECTION_UNAVAILABLE");
    return principals.map((principal) => {
      const item = listed.principals.find((entry) => entry.id === principal.id);
      if (!item) return principal;
      return Object.assign(
        {},
        principal,
        item.toggles ? { label: item.label, toggles: item.toggles } : {},
        accounts ? { connectedAccounts: item.connectedAccounts } : {},
      );
    });
  };
  const state = async () => {
    const result = await call("state", {});
    if (result.serverId !== serverId) throw new Error("OWNER_CONNECTION_UNAVAILABLE");
    selfId = result.principals.find((principal) => principal.self)?.id;
    return result;
  };
  const revoke = async (input: { principalId: string }) => {
    const result = await managePairedOwnerHost({
      serverId,
      action: "revoke",
      ...input,
      kind: "owner",
    });
    if (result.action !== "revoke") throw new Error("OWNER_CONNECTION_UNAVAILABLE");
  };
  return {
    remote: true,
    get selfId() {
      return selfId;
    },
    owner: {
      manageHost: (input) => managePairedOwnerHost({ ...input, serverId }),
      hostState: async () => {
        const value = await state();
        const principals = value.principals.filter((p) => !p.projectIds);
        return { ...value, principals: await withToggles(principals) };
      },
      approve: async (input) => {
        const features = useSessionStore.getState().sessions[serverId]?.serverInfo?.features;
        const result = await managePairedOwnerHost({
          serverId,
          action: "approve",
          label: input.label?.trim() ?? "",
          ...("toggles" in input ? { toggles: input.toggles } : {}),
          // A host without `deviceInvitationPermissions` refuses the field, so it only
          // sees the full-set approval it already understands.
          ...(features?.deviceInvitationPermissions === true && "permissions" in input
            ? { permissions: input.permissions }
            : {}),
        });
        if (result.action !== "approve") throw new Error("OWNER_CONNECTION_UNAVAILABLE");
        return result.invitation;
      },
      revoke,
      setPermissions: async (input) => {
        const result = await managePairedOwnerHost({
          serverId,
          action: "set-permissions",
          ...input,
        });
        if (result.action !== "set-permissions") throw new Error("OWNER_CONNECTION_UNAVAILABLE");
      },
      setToggles: async ({ principalId, toggles }) => {
        const result = await managePairedOwnerHost({
          serverId,
          action: "set-toggles",
          principalId,
          toggles,
        });
        if (result.action !== "set-toggles") throw new Error("OWNER_CONNECTION_UNAVAILABLE");
      },
      setWake: (input) => call("wake", input),
      lanState: async () => (await call("network-state", {})).owner,
      saveLan: async (owner) => (await call("network-save", { owner })).owner,
      saveOverlay: (input) => call("overlay-save", input),
      overlayAdapter: (input) =>
        "list" in input ? call("overlay-adapters", {}) : call("overlay-adapter-save", input),
      lanPin: () => call("network-pin", {}),
    },
    preview: {
      hostState: () => client.getPreviewAccessState(),
      approve: (input) => client.approvePreviewAccess(input),
      revoke: async (input) => {
        await client.revokePreviewAccess(input);
      },
      streamSources: async () => (await client.getPreviewAccessState()).streamSources,
      teamList: () => call("team-list", {}),
      teamCreate: (input) => call("team-create", input),
      teamInvitation: (input) => call("team-invitation", input),
      teamMembers: (input) => call("team-members", input),
      teamKick: (input) => call("team-kick", input),
      teamBan: (input) => call("team-ban", input),
      teamBans: (input) => call("team-bans", input),
      teamUnban: (input) => call("team-unban", input),
      teamDelete: (input) => call("team-delete", input),
      lanState: async () => (await call("network-state", {})).preview,
      saveLan: async (preview) => (await call("network-save", { preview })).preview,
    },
    restart: async () => {
      await client.restartServer("Apply connection settings");
    },
    saveNetwork: (input) => call("network-save", input),
  };
}
