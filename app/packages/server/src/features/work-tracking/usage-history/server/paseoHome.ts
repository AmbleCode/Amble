// Adapted from matchy233/paseo-token-tally (MIT, Copyright (c) 2026 Matchy).
// Source: server/paseoHome.ts. Uses Amble's home override and default directory.
import * as NodePath from "node:path";

/** The daemon home inherited by agents and this feature. */
export function paseoHome(environment: NodeJS.ProcessEnv, home: string): string {
  const configured = (
    environment["AMBLE_HOME"] ??
    environment["LYRE_HOME"] ??
    environment["PASEO_HOME"]
  )?.trim();
  if (configured) return configured.replace(/^~(?=$|[\\/])/, () => home);
  return NodePath.join(home, ".amble");
}
