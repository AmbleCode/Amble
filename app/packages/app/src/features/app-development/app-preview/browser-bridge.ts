import { getDesktopHost } from "@/desktop/host";
import {
  resolveNativeRemotePreview,
  registerRemotePreviewCleanup,
} from "@/features/remote-routes/remote-access/client";
import { isLocalPreviewHost } from "@/utils/local-preview-origin";
import { createHostedStudioBridge } from "./hosted-bridge";
import { createHostedRenderedStudioBridge } from "./hosted-rendered-bridge";
import type { RemoteStudioBridge } from "./remote-studio";
import { createIframePreviewAuthentication } from "@/features/mobile-viewer/preview-authentication";

const viewers = new Map<string, string>();
const authentication = new Map<string, ReturnType<typeof createIframePreviewAuthentication>>();
const generations = new Map<string, number>();
async function request(body: unknown) {
  const response = await fetch("/__lyre/preview", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Amble-Preview-Control": "1",
      "X-Lyre-Preview-Control": "1",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const value = await response.json();
  if (!response.ok)
    throw new Error(
      value.code === "PREVIEW_CLIENT_UNAVAILABLE" || value.code === "PREVIEW_PAID_REQUIRED"
        ? value.code
        : "PREVIEW_ACCESS_DENIED",
    );
  return value;
}
const bridge: RemoteStudioBridge = {
  async open(input) {
    const generation = generations.get(input.serverId) ?? 0;
    const record = await resolveNativeRemotePreview(input.serverId);
    const result = await request({
      operation: "open",
      input: { offer: record.offer, credential: record.credential, target: input.target },
    });
    if (generation !== (generations.get(input.serverId) ?? 0)) {
      await request({ operation: "close", viewerId: result.viewerId });
      throw new Error("PREVIEW_ACCESS_REVOKED");
    }
    // Only a private loopback gateway URL may enter the browser viewport.
    const url = new URL(result.url);
    if (url.protocol !== "http:" || !/^[a-f0-9]{48}\.localhost$/.test(url.hostname) || !url.port)
      throw new Error("PREVIEW_ACCESS_DENIED");
    viewers.set(result.viewerId, input.serverId);
    authentication.set(
      result.viewerId,
      createIframePreviewAuthentication(url.origin, (control) =>
        request({ operation: "authentication", viewerId: result.viewerId, input: control }),
      ),
    );
    return result;
  },
  async close({ viewerId }) {
    authentication.get(viewerId)?.close();
    authentication.delete(viewerId);
    await request({ operation: "close", viewerId });
    viewers.delete(viewerId);
  },
  state: ({ viewerId }) => request({ operation: "state", viewerId }),
  keepRunning: ({ viewerId }) => request({ operation: "keep-running", viewerId }),
  attachFrame: ({ viewerId, frame }) => authentication.get(viewerId)?.attach(frame),
  authentication: (viewerId) => authentication.get(viewerId)?.port,
};
let registered = false;
let hosted: RemoteStudioBridge | undefined;
let rendered: RemoteStudioBridge | undefined;
let embedded: RemoteStudioBridge | undefined;

/** Explicit embedded-client composition; no origin or Electron authority is inferred. */
export function installStudioPreviewBridge(value: RemoteStudioBridge): () => void {
  if (embedded) throw new Error("PREVIEW_CLIENT_ALREADY_COMPOSED");
  embedded = value;
  return () => {
    if (embedded === value) embedded = undefined;
  };
}
// The reviewed shared-site preview origin permits native domain-cookie access across
// viewers. Keep this source path dormant until a browser-enforced isolation design,
// preview-origin TLS/DNS and live host acceptance have passed.
const HOSTED_PREVIEW_BOUNDARY_ACCEPTED = false;
const HOSTED_RENDERED_PREVIEW_ACCEPTED = true;
export function getStudioPreviewBridge(): RemoteStudioBridge | null {
  if (embedded) return embedded;
  const desktop = getDesktopHost();
  if (desktop) return desktop.clientPreview ?? null;
  if (typeof window === "undefined") return null;
  if (
    window.location.origin === "https://app.amblecode.com" ||
    window.location.origin === "https://app.lyrestudio.net" ||
    !isLocalPreviewHost(window.location)
  ) {
    if (HOSTED_RENDERED_PREVIEW_ACCEPTED) return (rendered ??= createHostedRenderedStudioBridge());
    if (HOSTED_PREVIEW_BOUNDARY_ACCEPTED) return (hosted ??= createHostedStudioBridge());
    return null;
  }
  if (!isLocalPreviewHost(window.location)) return null;
  if (!registered) {
    registered = true;
    registerRemotePreviewCleanup(async (serverId) => {
      generations.set(serverId, (generations.get(serverId) ?? 0) + 1);
      await Promise.all(
        [...viewers]
          .filter(([, host]) => host === serverId)
          .map(([viewerId]) => bridge.close({ viewerId })),
      );
    });
  }
  return bridge;
}
