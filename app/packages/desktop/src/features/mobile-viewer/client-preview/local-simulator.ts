import { resolveDesktopDaemonStatus } from "../../../daemon/daemon-manager.js";
import { resolveDaemonInstancePath } from "@getpaseo/server/daemon-control";
import { readFileSync, statSync } from "node:fs";
import {
  readSelectedLocalPreviewOffer,
  matchingRtcLocalSocket,
  openLocalNativePreviewChannel,
} from "./local-channel.js";
import type { SimulatorBridgeDependencies } from "./simulator.js";

/** Main-process local owner resolution; a renderer cannot choose the IPC home. */
export const localSimulatorConnection: NonNullable<
  SimulatorBridgeDependencies["localConnection"]
> = async (serverId) => {
  const status = await resolveDesktopDaemonStatus();
  if (status.status !== "running" || status.serverId !== serverId) return undefined;
  const local = await readSelectedLocalPreviewOffer();
  if (!local || local.offer.serverId !== serverId) throw new Error("PREVIEW_ACCESS_DENIED");
  const isCurrent = () => {
    try {
      const file = resolveDaemonInstancePath(status.home);
      const stat = statSync(file);
      if (!stat.isFile() || stat.size > 8192) return false;
      const current = JSON.parse(readFileSync(file, "utf8")) as {
        pid?: number;
        startedAt?: string;
        serverId?: string;
      };
      return (
        current?.pid === status.pid &&
        current?.startedAt === status.startedAt &&
        current?.serverId === serverId
      );
    } catch {
      return false;
    }
  };
  return {
    credential: "local-owner",
    offer: local.offer,
    isCurrent,
    openChannel: async (offer, signal) => {
      if ("kind" in offer) throw new Error("PREVIEW_ACCESS_DENIED");
      if (
        !isCurrent() ||
        offer.serverId !== local.offer.serverId ||
        offer.daemonPublicKeyB64 !== local.offer.daemonPublicKeyB64
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
      const socket = await matchingRtcLocalSocket(offer, signal);
      if (socket !== local.socketPath || !isCurrent()) throw new Error("PREVIEW_ACCESS_DENIED");
      return {
        channel: await openLocalNativePreviewChannel(socket, offer, signal),
        route: { kind: "local" as const, socket, offer },
      };
    },
  };
};
