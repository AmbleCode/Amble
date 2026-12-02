// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { execFileSync } from "node:child_process";
import { hostname } from "node:os";

let hostName: string | undefined;

// macOS's kernel hostname comes from DHCP/reverse DNS and can be "UNKNOWN";
// ComputerName is the name the user gave the Mac.
export function getHostName(): string {
  if (hostName !== undefined) return hostName;
  if (process.platform === "darwin") {
    try {
      hostName = execFileSync("/usr/sbin/scutil", ["--get", "ComputerName"], {
        encoding: "utf8",
        timeout: 2_000,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    } catch {
      // A missing ComputerName must not prevent the host from starting.
    }
  }
  hostName ||= hostname();
  return hostName;
}
