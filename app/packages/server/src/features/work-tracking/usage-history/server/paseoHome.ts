// Adapted from matchy233/paseo-token-tally (MIT, Copyright (c) 2026 Matchy).
// Source: server/paseoHome.ts. Uses Amble's home override and default home.
import { resolveDefaultHome } from "../../../../server/amble-home.js";

/** The daemon home inherited by agents and this feature. */
export function paseoHome(environment: NodeJS.ProcessEnv, home: string): string {
  const configured = (
    environment["AMBLE_HOME"] ??
    environment["LYRE_HOME"] ??
    environment["PASEO_HOME"]
  )?.trim();
  if (configured) return configured.replace(/^~(?=$|[\\/])/, () => home);
  return resolveDefaultHome(home);
}
