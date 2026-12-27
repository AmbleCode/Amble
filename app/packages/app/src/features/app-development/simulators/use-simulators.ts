/**
 * One computer's simulator list and what the person was doing in it. The panel that owns this stays
 * mounted while it is closed, so drafts, "Show all", the open device and the scroll position are
 * there on return. Key the owner by computer: a late answer must never reach another one.
 */
import {
  NATIVE_SIMULATOR_PERMISSIONS,
  type NativePreviewControlRequest,
  type NativeSimulator,
  type NativeSimulatorSetting,
} from "@getpaseo/protocol/native-preview-control";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useHostFeatureAvailability } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

const REFRESH_MS = 5_000;

export type SimulatorPermission = (typeof NATIVE_SIMULATOR_PERMISSIONS)[number];

export interface DeviceDraft {
  url: string;
  app: string;
  permission: SimulatorPermission;
}

export type SimulatorsStatus =
  | "ready"
  | "loading"
  | "offline"
  | "needsUpdate"
  | "needsProject"
  | "loadFailed"
  | "denied";

export interface DeviceMessage {
  ok: boolean;
  text: string;
}

type Failure = "needsProject" | "loadFailed" | "denied";
type ControlResult = Awaited<
  ReturnType<NonNullable<ReturnType<typeof useHostRuntimeClient>>["nativePreview"]["control"]>
>["result"];

const EMPTY_DRAFT: DeviceDraft = { url: "", app: "", permission: "location" };

/** A host that reported its grants and left out management refuses every simulator request. */
export function useCanManageSimulators(serverId: string): boolean {
  const permissions = useSessionStore((state) => state.sessions[serverId]?.serverInfo?.permissions);
  return !permissions || permissions.includes("daemon.manage");
}

export function useSimulators({
  serverId,
  workspaceId,
  active,
}: {
  serverId: string;
  /** Any workspace on the computer addresses the preview channel; one is looked up if absent. */
  workspaceId?: string;
  /** False while the list is closed or hidden: nothing is polled. */
  active: boolean;
}) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeatureAvailability(serverId, "nativeSimulators");
  const allowed = useCanManageSimulators(serverId);

  const [devices, setDevices] = useState<NativeSimulator[] | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, DeviceMessage>>({});
  const [showAll, setShowAll] = useState(false);
  const [openDeviceId, setOpenDeviceId] = useState<string | null>(null);
  const drafts = useRef(new Map<string, DeviceDraft>());
  const scrollOffset = useRef(0);
  const issued = useRef(0);
  const applied = useRef(0);
  const refreshing = useRef(false);
  const submitting = useRef(false);

  const send = useCallback(
    async (
      action: NativePreviewControlRequest["action"],
    ): Promise<ControlResult | "needsProject"> => {
      if (!client) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
      let id = workspaceId;
      if (!id) id = (await client.fetchWorkspaces({ page: { limit: 1 } })).entries[0]?.id;
      if (!id) return "needsProject";
      return (await client.nativePreview.control({ workspaceId: id, action })).result;
    },
    [client, workspaceId],
  );

  /** Takes a list answer unless a later request already answered. */
  const accept = useCallback((result: ControlResult | "needsProject", sequence: number) => {
    if (sequence < applied.current) return;
    applied.current = sequence;
    if (result === "needsProject") {
      setFailure("needsProject");
    } else if (!result.ok) {
      const denied = result.code === "NATIVE_TARGET_DENIED";
      if (denied) setDevices(null);
      setFailure(denied ? "denied" : "loadFailed");
    } else if (!result.simulators) {
      setFailure("loadFailed");
    } else {
      setDevices(result.simulators);
      setFailure(null);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    const sequence = ++issued.current;
    try {
      accept(await send({ kind: "simulators" }), sequence);
    } catch {
      if (sequence >= applied.current) setFailure("loadFailed");
    } finally {
      refreshing.current = false;
    }
  }, [accept, send]);

  const polling = active && connected && supported === true && allowed;
  useEffect(() => {
    if (!polling) return;
    void refresh();
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [polling, refresh]);

  /** One power or setting change at a time, answered on the row of the device it was for. */
  const submit = useCallback(
    async (deviceId: string, action: NativePreviewControlRequest["action"]) => {
      if (submitting.current) return;
      submitting.current = true;
      setPending(deviceId);
      setMessages(({ [deviceId]: _previous, ...rest }) => rest);
      const sequence = ++issued.current;
      const fail = () =>
        setMessages((current) => ({
          ...current,
          [deviceId]: { ok: false, text: t("simulators.settingFailed") },
        }));
      try {
        const result = await send(action);
        if (result === "needsProject" || (!result.ok && result.code === "NATIVE_TARGET_DENIED")) {
          accept(result, sequence);
        } else if (!result.ok || !result.simulators) {
          fail();
        } else {
          accept(result, sequence);
          const text = result.applied;
          if (text) setMessages((current) => ({ ...current, [deviceId]: { ok: true, text } }));
        }
      } catch {
        fail();
      } finally {
        submitting.current = false;
        setPending(null);
      }
    },
    [accept, send, t],
  );

  const power = useCallback(
    (device: NativeSimulator) =>
      void submit(device.id, {
        kind: "simulator-power",
        deviceId: device.id,
        power: device.state === "off" ? "on" : "off",
      }),
    [submit],
  );
  const change = useCallback(
    (deviceId: string, setting: NativeSimulatorSetting) =>
      void submit(deviceId, { kind: "simulator-setting", deviceId, change: setting }),
    [submit],
  );

  const getDraft = useCallback((id: string) => drafts.current.get(id) ?? EMPTY_DRAFT, []);
  const saveDraft = useCallback((id: string, patch: Partial<DeviceDraft>) => {
    drafts.current.set(id, { ...(drafts.current.get(id) ?? EMPTY_DRAFT), ...patch });
  }, []);
  const retry = useCallback(() => void refresh(), [refresh]);
  const toggleAll = useCallback(() => setShowAll((value) => !value), []);
  const closeDevice = useCallback(() => setOpenDeviceId(null), []);

  // Settings exist only while the device is fully on; one that stopped returns to the list.
  const openDevice = devices?.find((item) => item.id === openDeviceId && item.state === "on");
  useEffect(() => {
    if (openDeviceId && devices && !openDevice) setOpenDeviceId(null);
  }, [devices, openDevice, openDeviceId]);

  let status: SimulatorsStatus = devices ? "ready" : "loading";
  if (!allowed) status = "denied";
  else if (!connected) status = "offline";
  else if (supported === false) status = "needsUpdate";
  else if (failure) status = failure;

  return {
    status,
    /** Kept through a failed or lost refresh, and then marked as possibly out of date. */
    devices: status === "denied" || status === "needsUpdate" ? null : devices,
    pending,
    messages,
    showAll,
    toggleAll,
    openDevice,
    openDeviceSettings: setOpenDeviceId,
    closeDevice,
    getDraft,
    saveDraft,
    scrollOffset,
    power,
    change,
    retry,
  };
}

export type SimulatorsController = ReturnType<typeof useSimulators>;
