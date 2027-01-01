import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import {
  PreviewDirectFrames,
  PREVIEW_DIRECT_CHALLENGE,
  PREVIEW_DIRECT_PROOF,
  PREVIEW_DIRECT_ACCEPTED,
} from "@getpaseo/protocol/preview-direct";
import type { PreviewDirectEndpoint, PreviewOffer } from "@getpaseo/protocol/client-preview";
import { openPinnedEncryptedChannel } from "../../../daemon/encrypted-relay.js";
import { selectLanSourceAddress } from "./lan-interface.js";

export async function openDirectPreviewChannel(
  offer: Extract<PreviewOffer, { version: 2 }>,
  endpoint: PreviewDirectEndpoint,
  signal?: AbortSignal,
) {
  // The LAN candidate pins its physical source address. The overlay candidate routes through
  // the OS overlay adapter, so it must not reuse a LAN source address.
  const lan = offer.direct !== undefined && offer.direct.address === endpoint.address;
  const channel = await openPinnedEncryptedChannel(
    offer,
    `ws://${endpoint.address}:${endpoint.port}/api/client-preview/direct`,
    signal,
    lan ? { localAddress: selectLanSourceAddress(endpoint.address) } : {},
  );
  let frames: PreviewDirectFrames | undefined;
  let accepted = false;
  const listeners = new Set<(data: string | ArrayBuffer) => void>();
  let ready!: () => void;
  let fail!: (error: Error) => void;
  const proof = new Promise<void>((resolve, reject) => {
    ready = resolve;
    fail = reject;
  });
  const reject = (code: string) => {
    fail(new Error(code));
    channel.close();
  };
  const timer = setTimeout(() => reject("PREVIEW_CONNECTION_TIMEOUT"), 5000);
  const offClose = channel.closed((code) =>
    // A bare 4003 cannot distinguish revocation from denial or listener
    // withdrawal; precise reasons arrive over the authenticated channel.
    fail(new Error(code === 4004 ? "E2EE_UPDATE_REQUIRED" : "PREVIEW_DISCONNECTED")),
  );
  const offMessage = channel.message((data) => {
    try {
      if (!frames) {
        if (typeof data !== "string" || data.length > 200) throw new Error();
        const value = fromAmbleWire(JSON.parse(data));
        if (
          !value ||
          typeof value !== "object" ||
          Array.isArray(value) ||
          Object.keys(value).length !== 2 ||
          value.type !== PREVIEW_DIRECT_CHALLENGE ||
          typeof value.nonce !== "string"
        )
          throw new Error();
        frames = new PreviewDirectFrames(value.nonce, "client");
        void channel
          .send(frames.encode(PREVIEW_DIRECT_PROOF))
          .catch(() => reject("PREVIEW_DISCONNECTED"));
        return;
      }
      const decoded = frames.decode(data);
      if (!accepted) {
        if (decoded !== PREVIEW_DIRECT_ACCEPTED) throw new Error();
        accepted = true;
        ready();
        return;
      }
      for (const listener of listeners) listener(decoded);
    } catch {
      reject("PREVIEW_ACCESS_DENIED");
    }
  });
  try {
    await proof;
    signal?.throwIfAborted();
  } catch (error) {
    offMessage();
    channel.close();
    throw error;
  } finally {
    clearTimeout(timer);
    offClose();
  }
  return {
    ...channel,
    send: (data: string | ArrayBuffer) => channel.send(frames!.encode(data)),
    message: (listener: (data: string | ArrayBuffer) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
