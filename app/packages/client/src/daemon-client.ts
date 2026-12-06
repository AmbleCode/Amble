// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export * from "./daemon-client-core.js";
import type { DaemonClientConfig } from "./daemon-client-core.js";
import { AmbleClientRpc } from "./features/amble-client/index.js";
import { strictProtocolCodec } from "./daemon-protocol-codec-strict.js";

export class DaemonClient extends AmbleClientRpc {
  constructor(config: DaemonClientConfig) {
    super({
      ...config,
      protocolCodec: config.protocolCodec ?? strictProtocolCodec,
    });
  }
}
