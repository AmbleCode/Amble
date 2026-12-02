import { hostname } from "node:os";

/** A bounded device label for grants created at this computer's trusted owner surface. */
export function pairingComputerLabel(): string {
  return (
    hostname()
      .replace(/\.local$/i, "")
      .trim()
      .slice(0, 80) || "This computer"
  );
}
