import { exchange } from "./native-encrypted-relay";
import { openWebPreviewChannel } from "./preview-channel.web";
import { identityRequest } from "@/features/pairing/client-identity";
import {
  createAppStreamClient,
  protectAppStreamClient,
  sharedAppBlocks,
  type StreamSafetyClient,
  connectSavedBrowserNative,
  openSavedNativeBrowserChannel,
  type AppStreamClient,
  type AppStreamPorts,
  type StreamChannel,
} from "@/features/mobile-viewer/client-preview/hosted/index";
import type { PreviewOffer } from "@getpaseo/protocol/client-preview";
import type { NativePreviewDiagnosticObserver } from "@getpaseo/client/native-preview";

/**
 * The real ports for a browser: the shared encrypted channel, plus the identity
 * proof the host requires before it will redeem an invitation code.
 *
 * Enrollment goes through `identityRequest` exactly as the native client does, so
 * the host's challenge is answered by this browser's installation identity and no
 * second credential path exists. Stream frames are authenticated by the saved
 * credential on the same channel, so they need no second proof.
 */
export function createAppStreamPorts(observe?: NativePreviewDiagnosticObserver): AppStreamPorts {
  const openChannel = async (offer: PreviewOffer): Promise<StreamChannel> => {
    const channel = await openWebPreviewChannel(offer);
    return {
      send: (input) => channel.send(typeof input === "string" ? input : JSON.stringify(input)),
      message: (listener) => channel.message((data) => listener(data)),
      closed: (listener) => channel.closed(listener),
      close: () => channel.close(),
    };
  };
  return {
    connectNative: (record, signal) => connectSavedBrowserNative(record, signal, observe),
    openChannel,
    renderedPorts: { openChannel: openWebPreviewChannel, exchange },
    exchange: (channel, input, maxResponseChars) =>
      exchange(channel as never, input, maxResponseChars),
    // The host challenges every enrollment, so the code only ever leaves this
    // browser inside an answered identity exchange.
    enrollRequest: (offer, code) =>
      identityRequest(
        offer.serverId,
        "preview.enroll",
        code,
        { type: "lyre.preview.enroll", code },
        () => openChannel(offer) as never,
        (channel, value) => exchange(channel as never, value),
      ),
    // The same link the native client refreshes: without it a saved credential
    // eventually stops being attributable and the app "worked yesterday".
    linkRequest: async (offer, credential, connection) => {
      const proof = (negotiated: boolean) =>
        identityRequest(
          offer.serverId,
          "preview.link",
          credential,
          {
            type: "lyre.preview.link",
            credential,
            ...(negotiated ? { includePreviewCapabilities: true } : {}),
          },
          () =>
            (connection?.nativePreview
              ? openSavedNativeBrowserChannel(connection, undefined, observe)
              : openChannel(offer)) as never,
          (channel, value) => exchange(channel as never, value),
          negotiated ? { expectLinked: false } : undefined,
        );
      try {
        return await proof(true);
      } catch {
        return proof(false);
      }
    },
    // A team code is redeemed through the same authenticated exchange; the host
    // answers with one device per team target.
    enrollTeamRequest: (offer, code) =>
      identityRequest(
        offer.serverId,
        "preview.enroll",
        code,
        { type: "lyre.preview.enroll", code },
        () => openChannel(offer) as never,
        (channel, value) => exchange(channel as never, value),
      ),
  };
}

let client: StreamSafetyClient | undefined;

/** The app-stream client for this origin, or undefined outside a browser. */
export function getAppStreamClient(
  storage: Storage,
  observe?: NativePreviewDiagnosticObserver,
): StreamSafetyClient | undefined {
  if (typeof window === "undefined") return undefined;
  return (client ??= protectAppStreamClient(
    createAppStreamClient(storage, createAppStreamPorts(observe)),
    sharedAppBlocks,
  ));
}
