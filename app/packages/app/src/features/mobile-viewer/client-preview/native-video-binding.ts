import type { NativeSimulatorChannel } from "./simulator-channel";
/** Native phone presentation keeps its current platform media owner. */
export async function attachNativeVideo(
  channel: NativeSimulatorChannel,
  _signal?: AbortSignal,
  _allowRelayRetry = false,
) {
  return channel;
}
