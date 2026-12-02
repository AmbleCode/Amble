import { createConnection } from "node:net";
import type { DesktopGatewayConfig } from "@getpaseo/protocol/whole-desktop";

/** Probe from the host, even when guacd addresses this host through Docker. No login. */
export function probeDesktopTarget(config: DesktopGatewayConfig): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({
      host: config.targetHost === "::1" ? "::1" : "127.0.0.1",
      port: config.targetPort,
    });
    const finish = (available: boolean) => {
      socket.destroy();
      resolve(available);
    };
    socket.setTimeout(1500, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}
