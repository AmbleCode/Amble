import { exchange } from "@/utils/native-encrypted-relay";
import { openWebPreviewChannel } from "@/utils/preview-channel.web";
import {
  createHostedPreviewTransport as createTransport,
  type HostedPreviewPorts,
} from "@getpaseo/client/internal/preview-transport";
export type {
  HostedPreviewTarget,
  HostedPreviewAuthority,
  HostedPreviewPorts,
  HostedPreviewSession,
} from "@getpaseo/client/internal/preview-transport";
/** Existing browser defaults; Node clients compose the same core with explicit ports. */
export function createHostedPreviewTransport(
  ports: HostedPreviewPorts = { openChannel: openWebPreviewChannel, exchange },
) {
  return createTransport(ports);
}
