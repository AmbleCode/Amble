import type { PreviewOffer } from "@getpaseo/protocol/client-preview";
import { exchange } from "@/utils/native-encrypted-relay";
import { openWebPreviewChannel } from "@/utils/preview-channel.web";
import type { NativeSimulatorChannelOptions } from "@getpaseo/client/native-preview";
import { diagnoseNativePreviewAsync } from "@getpaseo/client/native-preview";
import { nativeBrowserLanProof } from "./native-browser-lan.web";

export { exchange };
export type NativeChannel = Awaited<ReturnType<typeof openWebPreviewChannel>>;
type NativeBrowserContext = Pick<
  NativeSimulatorChannelOptions,
  "credential" | "target" | "targetId" | "grant" | "expectedProjectId" | "remote" | "observe"
> & {
  browserDeviceId?: string;
};

/** Only a saved app-only native record can mint this proof; owner records cannot. */
export function nativeSimulatorChannelOpener(options: NativeBrowserContext) {
  return (offer: PreviewOffer, signal?: AbortSignal) => openNativeChannel(offer, signal, options);
}
export async function openNativeChannel(
  offer: PreviewOffer,
  signal?: AbortSignal,
  options?: NativeBrowserContext,
) {
  if (signal?.aborted) throw new Error("PREVIEW_DISCONNECTED");
  const browserDeviceId = options?.browserDeviceId;
  const proof =
    options && !options.remote && browserDeviceId && "direct" in offer
      ? await diagnoseNativePreviewAsync(options.observe, "proof-create", () =>
          nativeBrowserLanProof(options.credential, {
            serverId: offer.serverId,
            deviceId: browserDeviceId,
            projectId: options.expectedProjectId,
            workspaceId: options.target.workspaceId,
            scriptName: options.target.scriptName,
            targetId: options.targetId,
            grant: options.grant,
          }),
        )
      : undefined;
  if (signal?.aborted) throw new Error("PREVIEW_DISCONNECTED");
  return openWebPreviewChannel(offer, signal, proof);
}

// Browser native-target traffic uses the existing browser subprotocol transport.
// Saved app-only records refresh a timed grant proof on every new channel.
// Native headers cannot be presented by browser WebSockets. The shared channel
// still owns route pinning, encrypted admission and bounded responses.
export async function nativeRequest(
  offer: PreviewOffer,
  input: unknown,
  maxResponseChars = 4096,
  context?: NativeBrowserContext,
): Promise<unknown> {
  const channel = await openNativeChannel(offer, undefined, context);
  try {
    return await exchange(channel, input, maxResponseChars);
  } finally {
    channel.close();
  }
}

export async function nativeRequestWithRoute(
  offer: PreviewOffer,
  input: unknown,
  context?: NativeBrowserContext,
) {
  const channel = await openNativeChannel(offer, undefined, context);
  try {
    return { response: await exchange(channel, input), offer: channel.selectedOffer };
  } finally {
    channel.close();
  }
}
