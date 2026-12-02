import { readDaemonInstance, readLocalCredentialForTarget } from "@getpaseo/server/local-client";
import type { HostConnectionInput } from "./contracts";

interface Dependencies {
  readInstance: typeof readDaemonInstance;
  readCredential: typeof readLocalCredentialForTarget;
}

/** Explicit user-selected Amble home; the existing owner binds proof to its listen target. */
export async function resolveLocalConnection(
  home: string,
  deps: Dependencies = {
    readInstance: readDaemonInstance,
    readCredential: readLocalCredentialForTarget,
  },
): Promise<HostConnectionInput> {
  const instance = await deps.readInstance(home);
  const listen = instance?.listen;
  if (typeof listen !== "string")
    throw Object.assign(new Error("AMBLE_LOCAL_HOST_UNAVAILABLE"), {
      code: "AMBLE_LOCAL_HOST_UNAVAILABLE",
    });
  let socketPath: string | undefined;
  if (listen.startsWith("unix://") || listen.startsWith("pipe://")) socketPath = listen.slice(7);
  else if (listen.startsWith("\\\\.\\pipe\\")) socketPath = listen;
  if (!socketPath || !deps.readCredential(home, listen))
    throw Object.assign(new Error("AMBLE_LOCAL_OWNER_UNAVAILABLE"), {
      code: "AMBLE_LOCAL_OWNER_UNAVAILABLE",
    });
  return { url: "ws://localhost/ws", local: { home, socketPath, listen } };
}

export function localCredential(input: HostConnectionInput): string | undefined {
  if (!input.local) return;
  const proof = readLocalCredentialForTarget(input.local.home, input.local.listen);
  if (!proof)
    throw Object.assign(new Error("AMBLE_LOCAL_OWNER_UNAVAILABLE"), {
      code: "AMBLE_LOCAL_OWNER_UNAVAILABLE",
    });
  return proof;
}
