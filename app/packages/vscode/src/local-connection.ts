import { readDaemonInstance, readOwnerEndpoint } from "@getpaseo/server/local-client";
import type { HostConnectionInput } from "./contracts";

type LocalTarget = NonNullable<HostConnectionInput["local"]>;

interface Dependencies {
  readInstance: typeof readDaemonInstance;
  readEndpoint: typeof readOwnerEndpoint;
}

const unavailable = (code: "AMBLE_LOCAL_HOST_UNAVAILABLE" | "AMBLE_LOCAL_OWNER_UNAVAILABLE") =>
  Object.assign(new Error(code), { code });

/** The owner endpoint the selected home's host publishes now. Never a TCP listener. */
export async function currentLocalTarget(
  local: Readonly<Pick<LocalTarget, "home">>,
  readEndpoint: typeof readOwnerEndpoint = readOwnerEndpoint,
): Promise<LocalTarget> {
  const socketPath = await readEndpoint(local.home);
  if (!socketPath) throw unavailable("AMBLE_LOCAL_OWNER_UNAVAILABLE");
  const listen = socketPath.startsWith("\\\\.\\pipe\\") ? socketPath : `unix://${socketPath}`;
  return { home: local.home, socketPath, listen };
}

/** Explicit user-selected Amble home; its host's owner endpoint needs no credential. */
export async function resolveLocalConnection(
  home: string,
  deps: Dependencies = { readInstance: readDaemonInstance, readEndpoint: readOwnerEndpoint },
): Promise<HostConnectionInput> {
  if (!(await deps.readInstance(home))) throw unavailable("AMBLE_LOCAL_HOST_UNAVAILABLE");
  return { url: "ws://localhost/ws", local: await currentLocalTarget({ home }, deps.readEndpoint) };
}
