// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createNodeDeflateRawCodec } from "@getpaseo/protocol/node-frame-codec";
import { parseHostTarget } from "@getpaseo/protocol/host-target";
import { DaemonClientCore, type DaemonClientConfig } from "../daemon-client-core.js";
import type { DaemonClient } from "../daemon-client.js";
import { leanProtocolCodec } from "../daemon-protocol-codec-lean.js";
import { HostTransportBudget } from "./buffering.js";
import { createHostTransportFactory, type HostTransportOptions } from "./transport.js";

export { parseHostTarget };
export { HostTransportBudget } from "./buffering.js";
export { createHostTransportFactory, type HostTransportOptions } from "./transport.js";
export type { HostTransportSpec } from "@getpaseo/protocol/host-target";
export type { DaemonTransport } from "../daemon-client-transport-types.js";
export type { SshTunnel, SshTunnelOptions } from "./ssh-tunnel.js";
export { createSshTunnel, resolveSshFailureDetail } from "./ssh-tunnel.js";
export { DaemonClientCore };
export type { DaemonClient } from "../daemon-client.js";
export {
  createTerminalActions,
  type PaseoTerminal,
  type PaseoTerminalActions,
} from "../terminals/index.js";

type LeanHostClientConfig = Omit<DaemonClientConfig, "url"> &
  Pick<HostTransportOptions, "webSocketAgent" | "sshEnv">;

function buildLeanClient<T extends DaemonClientCore>(
  Client: new (config: DaemonClientConfig) => T,
  connection: string,
  config: LeanHostClientConfig,
  budget?: HostTransportBudget,
): T {
  const target = parseHostTarget(connection);
  const { webSocketAgent, sshEnv, transportFactory, ...clientConfig } = config;
  return new Client({
    ...clientConfig,
    frameCodecs: clientConfig.frameCodecs ?? [createNodeDeflateRawCodec()],
    protocolCodec: clientConfig.protocolCodec ?? leanProtocolCodec,
    url: "ws://host-connector/ws",
    ...(target.password ? { password: target.password } : {}),
    transportFactory:
      transportFactory ??
      createHostTransportFactory(connection, budget, { webSocketAgent, sshEnv }),
  });
}

/**
 * Node host client that uses envelope-level protocol parsing instead of loading
 * the 11.5 MB AOT validator, full Zod message schemas, or relay E2EE upfront.
 * Relay E2EE is still loaded dynamically when connecting to a pairing offer.
 *
 * This is the core client only. Callers that use the Amble RPC methods must use
 * `createLeanRpcHostClient`, which loads that layer on demand.
 */
export function createLeanHostClient(
  connection: string,
  config: LeanHostClientConfig,
  budget?: HostTransportBudget,
): DaemonClientCore {
  return buildLeanClient(DaemonClientCore, connection, config, budget);
}

/**
 * The lean client with the Amble RPC layers attached. The mixin is a dynamic import so
 * the thin CLI commands and `--version` keep the Zod protocol schemas out of their
 * startup graph; the RPC layer is present by the time any of its methods is called.
 */
export async function createLeanRpcHostClient(
  connection: string,
  config: LeanHostClientConfig,
  budget?: HostTransportBudget,
): Promise<DaemonClient> {
  const { AmbleClientRpc } = await import("../features/amble-client/index.js");
  class LeanRpcHostClient extends AmbleClientRpc {}
  return buildLeanClient(LeanRpcHostClient, connection, config, budget);
}
