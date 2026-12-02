import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  DesktopGatewayConfigSchema,
  type DesktopGatewayConfig,
} from "@getpaseo/protocol/whole-desktop";
import { ensurePrivateFile, writePrivateFileAtomicSync } from "../../../server/private-files.js";

export const defaultDesktopConfig = (platform: string): DesktopGatewayConfig => ({
  enabled: false,
  protocol: platform === "darwin" ? "vnc" : "rdp",
  guacdPort: 4822,
  targetHost: "127.0.0.1",
  targetPort: platform === "darwin" ? 5900 : 3389,
  username: "",
  domain: "",
  ignoreCertificate: false,
  clipboard: false,
});
const documentSchema = z.object({
  config: DesktopGatewayConfigSchema,
  password: z.string().max(4096),
});
export interface DesktopConfigStore {
  read(): { config: DesktopGatewayConfig; password: string };
  write(config: DesktopGatewayConfig, password?: string): void;
}
/** Password stays in a private host file and never enters mutable config or responses. */
export function createDesktopConfigStore(home: string, platform: string): DesktopConfigStore {
  const file = path.join(home, "remote-desktop", "gateway.json");
  return {
    read() {
      try {
        ensurePrivateFile(file);
        return documentSchema.parse(JSON.parse(readFileSync(file, "utf8")));
      } catch {
        return { config: defaultDesktopConfig(platform), password: "" };
      }
    },
    write(config, password) {
      const next = documentSchema.parse({ config, password: password ?? this.read().password });
      writePrivateFileAtomicSync(file, JSON.stringify(next));
    },
  };
}
