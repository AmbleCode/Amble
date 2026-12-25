import {
  registerRemotePreviewCleanup,
  resolveNativeRemotePreview,
} from "@/features/remote-routes/remote-access/client";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { exchange } from "@/utils/native-encrypted-relay";
import { openWebPreviewChannel } from "@/utils/preview-channel.web";
import { explainWebChannelFailure } from "./route-cause";
import type { PreviewOffer } from "@amble/protocol/client-preview";
import { createHostedCookieJar } from "./hosted-cookies";
import { streamHostedHttp, type HostedHttpHead, type HostedHttpRequest } from "./hosted-http";
import { hostedHtmlPolicy, injectHostedRuntime } from "./hosted-html";
import { createHostedPreviewTransport, type HostedPreviewSession } from "./hosted-transport";
import { openHostedRtcViewer, type HostedRtcViewer } from "./hosted-rtc-viewer";
import { serveHostedWebSocket } from "./hosted-websocket";
import type { RemoteStudioBridge } from "./remote-studio";

// Owned-domain target remains gated: same-site browser isolation is unresolved.
const PREVIEW_DOMAIN = "preview.lyrestudio.net";
const MAX_ACTIVE_REQUESTS = 40;
const MAX_HEADERS = 128;
const MAX_BODY_BYTES = 16 * 1024 * 1024;

interface Viewer {
  serverId: string;
  browserId: string;
  origin: string;
  session: HostedPreviewSession;
  rtcViewer?: HostedRtcViewer;
  jar: ReturnType<typeof createHostedCookieJar>;
  frame?: HTMLIFrameElement;
  port?: MessagePort;
  requests: Set<AbortController>;
  cspPolicies: string[];
  documentReady: boolean;
  closed: boolean;
  closing?: Promise<void>;
}

interface BrokerRequest {
  type: "amble.preview.request";
  method: string;
  url: string;
  credentials: "omit" | "same-origin" | "include";
  destination: string;
  headers: [string, string][];
  body: ArrayBuffer | null;
}

function newViewerId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

function requestFromBroker(
  raw: unknown,
  viewer: Viewer,
): {
  request: HostedHttpRequest;
  url: URL;
  credentials: BrokerRequest["credentials"];
  destination: string;
} {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error("PREVIEW_ACCESS_DENIED");
  const value = raw as Partial<BrokerRequest>;
  if (
    value.type !== "amble.preview.request" ||
    typeof value.url !== "string" ||
    typeof value.method !== "string" ||
    typeof value.destination !== "string" ||
    !["omit", "same-origin", "include"].includes(value.credentials ?? "") ||
    !Array.isArray(value.headers) ||
    value.headers.length > MAX_HEADERS ||
    (value.body !== null && !(value.body instanceof ArrayBuffer))
  )
    throw new Error("PREVIEW_ACCESS_DENIED");
  const url = new URL(value.url);
  if (
    url.origin !== viewer.origin ||
    url.username ||
    url.password ||
    url.hash ||
    url.pathname.startsWith("/__amble/") ||
    value.destination.length > 64 ||
    (value.body?.byteLength ?? 0) > MAX_BODY_BYTES
  )
    throw new Error("PREVIEW_ACCESS_DENIED");
  const headers: [string, string][] = value.headers.map((header) => {
    if (
      !Array.isArray(header) ||
      header.length !== 2 ||
      typeof header[0] !== "string" ||
      typeof header[1] !== "string"
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    return [header[0], header[1]];
  });
  const cookie = value.credentials === "omit" ? "" : viewer.jar.requestHeader(url.href);
  return {
    url,
    credentials: value.credentials!,
    destination: value.destination,
    request: {
      method: value.method,
      path: url.pathname + url.search,
      headers,
      ...(value.body ? { body: new Uint8Array(value.body) } : {}),
      ...(cookie ? { cookie } : {}),
    },
  };
}

function responseHeaders(
  head: HostedHttpHead,
  viewer: Viewer,
  url: URL,
  credentials: BrokerRequest["credentials"],
): { headers: [string, string][]; cookieChanged: boolean } {
  const result: [string, string][] = [];
  let cookieChanged = false;
  for (const [name, value] of head.headers) {
    if (name === "set-cookie") {
      if (credentials !== "omit")
        cookieChanged = viewer.jar.setFromResponse(value, url.href) || cookieChanged;
      continue;
    }
    if (
      [
        "connection",
        "transfer-encoding",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "trailer",
        "upgrade",
      ].includes(name)
    )
      continue;
    if (name === "content-encoding" && value.toLowerCase() !== "identity")
      throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
    if (name === "location") {
      const redirect = new URL(value, url);
      if (
        ["localhost", "127.0.0.1", "[::1]"].includes(redirect.hostname) &&
        ["http:", "https:"].includes(redirect.protocol)
      ) {
        // A framework's localhost redirect remains on this exact pinned app;
        // the host never receives the redirect's port as a destination.
        result.push([
          name,
          `${viewer.origin}${redirect.pathname}${redirect.search}${redirect.hash}`,
        ]);
        continue;
      }
      if (redirect.origin !== viewer.origin || redirect.username || redirect.password)
        throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
    }
    result.push([name, value]);
  }
  return { headers: result, cookieChanged };
}

async function serveRequest(viewer: Viewer, raw: unknown, port: MessagePort) {
  if (viewer.closed || viewer.requests.size >= MAX_ACTIVE_REQUESTS) {
    port.postMessage({ type: "error" });
    port.close();
    return;
  }
  const controller = new AbortController();
  viewer.requests.add(controller);
  let pulls = 0;
  let wake: (() => void) | undefined;
  port.addEventListener("message", ({ data }) => {
    if (data?.type === "cancel") controller.abort();
    if (data?.type === "pull" && pulls < 2) {
      pulls++;
      wake?.();
    }
  });
  const waitForPull = async () => {
    while (!controller.signal.aborted) {
      if (pulls > 0) break;
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
    }
    wake = undefined;
    controller.signal.throwIfAborted();
    pulls--;
  };
  const abort = () => wake?.();
  controller.signal.addEventListener("abort", abort);
  let fatalDocument = false;
  try {
    const { request, url, credentials, destination } = requestFromBroker(raw, viewer);
    const channel = await viewer.session.connect();
    if (viewer.closed) throw new Error("PREVIEW_ACCESS_REVOKED");
    let htmlHead: HostedHttpHead | undefined;
    let htmlHeaders: [string, string][] = [];
    const htmlChunks: Uint8Array[] = [];
    let htmlLength = 0;
    await streamHostedHttp(
      channel,
      request,
      {
        head(value) {
          const { headers, cookieChanged } = responseHeaders(value, viewer, url, credentials);
          const contentType = headers.find(([name]) => name === "content-type")?.[1] ?? "";
          if (
            request.method !== "HEAD" &&
            value.status !== 204 &&
            value.status !== 304 &&
            destination === "document" &&
            /(?:^|;)\s*text\/html(?:;|$)/i.test(contentType)
          ) {
            fatalDocument = true;
            htmlHead = value;
            htmlHeaders = headers.filter(([name]) => name !== "content-length");
          } else {
            port.postMessage({
              type: "head",
              status: value.status,
              headers,
              ...(cookieChanged ? { visibleCookies: viewer.jar.visibleEntries(url.href) } : {}),
            });
          }
        },
        async data(bytes) {
          if (htmlHead) {
            htmlLength += bytes.byteLength;
            if (htmlLength > 2 * 1024 * 1024) throw new Error("PREVIEW_BUFFER_LIMIT");
            htmlChunks.push(bytes.slice());
            return;
          }
          await waitForPull();
          const copy = bytes.slice();
          port.postMessage({ type: "chunk", bytes: copy.buffer }, [copy.buffer]);
        },
      },
      controller.signal,
    );
    if (htmlHead && !viewer.closed) {
      const body = new Uint8Array(htmlLength);
      let offset = 0;
      for (const chunk of htmlChunks) {
        body.set(chunk, offset);
        offset += chunk.length;
      }
      const visibleCookies = viewer.jar.visibleEntries(url.href);
      const htmlText = new TextDecoder("utf-8", { fatal: true }).decode(body);
      const policy = hostedHtmlPolicy(htmlHead.headers, htmlText);
      viewer.cspPolicies.push(...policy.csp);
      const transformed = injectHostedRuntime(body, htmlHead.headers, visibleCookies);
      viewer.documentReady = true;
      port.postMessage({
        type: "head",
        status: htmlHead.status,
        headers: htmlHeaders,
        visibleCookies,
      });
      await waitForPull();
      port.postMessage({ type: "chunk", bytes: transformed.buffer }, [transformed.buffer]);
      fatalDocument = false;
    }
    if (!viewer.closed) port.postMessage({ type: "end" });
  } catch {
    port.postMessage({ type: "error" });
    if (fatalDocument) {
      viewer.closed = true;
      for (const request of viewer.requests) request.abort();
      viewer.jar.clear();
      viewer.port?.postMessage({ type: "amble.preview.close" });
      viewer.closing ??= Promise.all([viewer.session.close(), viewer.rtcViewer?.close()]).then(
        () => undefined,
      );
      void viewer.closing.catch(() => undefined);
    }
  } finally {
    controller.signal.removeEventListener("abort", abort);
    controller.abort();
    viewer.requests.delete(controller);
    port.close();
  }
}

async function serveSocket(viewer: Viewer, raw: unknown, port: MessagePort) {
  if (viewer.closed || !viewer.documentReady || viewer.requests.size >= MAX_ACTIVE_REQUESTS) {
    port.postMessage({ type: "error" });
    port.close();
    return;
  }
  const controller = new AbortController();
  viewer.requests.add(controller);
  try {
    await serveHostedWebSocket(raw, {
      session: viewer.session,
      viewerOrigin: viewer.origin,
      cspPolicies: [...viewer.cspPolicies],
      cookieForRequest: (url) => viewer.jar.requestHeader(url),
      setCookieFromHandshake: (value, url) => viewer.jar.setFromResponse(value, url),
      port,
      signal: controller.signal,
    });
  } finally {
    controller.abort();
    viewer.requests.delete(controller);
  }
}

/** The broker and app are both untrusted; only this Amble-side owner has host authority. */
export function createHostedStudioBridge(): RemoteStudioBridge {
  const viewers = new Map<string, Viewer>();
  const serverGenerations = new Map<string, number>();
  let activeGeneration = 0;
  let transition = Promise.resolve();
  const exclusive = async <T>(work: () => Promise<T>): Promise<T> => {
    const previous = transition;
    let release!: () => void;
    transition = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await work();
    } finally {
      release();
    }
  };
  const closeViewer = async (viewerId: string) => {
    const viewer = viewers.get(viewerId);
    if (!viewer) return;
    if (!viewer.closing) {
      viewer.closed = true;
      for (const request of viewer.requests) request.abort();
      viewer.port?.postMessage({ type: "amble.preview.close" });
      viewer.port?.close();
      viewer.jar.clear();
      viewer.closing = Promise.all([viewer.session.close(), viewer.rtcViewer?.close()]).then(
        () => undefined,
      );
    }
    await viewer.closing;
    viewers.delete(viewerId);
  };
  window.addEventListener("message", (event) => {
    if (event.data?.type !== "amble.preview.ready") return;
    for (const viewer of viewers.values()) {
      if (
        viewer.closed ||
        event.origin !== viewer.origin ||
        event.source !== viewer.frame?.contentWindow
      )
        continue;
      for (const request of viewer.requests) request.abort();
      viewer.port?.close();
      const channel = new MessageChannel();
      viewer.port = channel.port1;
      channel.port1.addEventListener("message", (message) => {
        if (viewer.closed || viewer.port !== channel.port1) return;
        if (message.data?.type === "amble.preview.cookie-write" && message.ports.length === 0) {
          const { raw, url } = message.data;
          if (typeof raw !== "string" || typeof url !== "string") return;
          try {
            const parsed = new URL(url);
            if (parsed.origin !== viewer.origin) return;
            viewer.jar.setFromDocument(raw, url);
            channel.port1.postMessage({
              type: "amble.preview.cookie-sync",
              visibleCookies: viewer.jar.visibleEntries(url),
            });
          } catch {
            /* untrusted app input */
          }
          return;
        }
        if (message.ports.length !== 1) return;
        if (message.data?.type === "amble.preview.websocket")
          void serveSocket(viewer, message.data, message.ports[0]);
        else void serveRequest(viewer, message.data, message.ports[0]);
      });
      viewer.frame.contentWindow?.postMessage({ type: "amble.preview.bind" }, viewer.origin, [
        channel.port2,
      ]);
      break;
    }
  });
  registerRemotePreviewCleanup(async (serverId) => {
    serverGenerations.set(serverId, (serverGenerations.get(serverId) ?? 0) + 1);
    await exclusive(() =>
      Promise.all(
        [...viewers]
          .filter(([, viewer]) => viewer.serverId === serverId)
          .map(([viewerId]) => closeViewer(viewerId)),
      ).then(() => undefined),
    );
  });
  return {
    async open({ serverId, target, browserId }) {
      // A new Studio selection owns the sole viewer. An earlier async open may
      // finish later, but must close its host lease instead of publishing it.
      const selection = ++activeGeneration;
      return exclusive(async () => {
        await Promise.all([...viewers.keys()].map((viewerId) => closeViewer(viewerId)));
        if (selection !== activeGeneration) throw new Error("PREVIEW_ACCESS_REVOKED");
        const generation = serverGenerations.get(serverId) ?? 0;
        const authority = await resolveNativeRemotePreview(serverId);
        if ((serverGenerations.get(serverId) ?? 0) !== generation || selection !== activeGeneration)
          throw new Error("PREVIEW_ACCESS_REVOKED");
        const runtime = getHostRuntimeStore();
        const client = runtime.getClient(serverId);
        const mayUseRtc =
          useSessionStore.getState().sessions[serverId]?.serverInfo?.features?.previewRtcLan ===
            true && client?.isConnected === true;
        let rtcViewer: HostedRtcViewer | undefined;
        let route: "rtc" | "web" | undefined;
        let rtcFailed = false;
        const openWeb = (offer: PreviewOffer, signal?: AbortSignal) =>
          openWebPreviewChannel(offer, signal).catch((error: unknown) => {
            if (signal?.aborted) throw error;
            throw explainWebChannelFailure(
              error,
              "version" in offer ? offer : undefined,
              rtcFailed ? ["lan-failed"] : [],
            );
          });
        const transport = createHostedPreviewTransport({
          async openChannel(offer, signal) {
            if (route === "rtc" && rtcViewer) return rtcViewer.openChannel(signal);
            if (route === "web" || !mayUseRtc || !client) return openWeb(offer, signal);
            try {
              rtcViewer = await openHostedRtcViewer(client, target, signal);
              const channel = await rtcViewer.openChannel(signal);
              route = "rtc";
              return channel;
            } catch {
              await rtcViewer?.close();
              rtcViewer = undefined;
              rtcFailed = true;
              route = "web";
              return openWeb(offer, signal);
            }
          },
          exchange,
        });
        let session: HostedPreviewSession;
        try {
          session = await transport.open(authority, target);
          if (
            (serverGenerations.get(serverId) ?? 0) !== generation ||
            selection !== activeGeneration
          ) {
            await session.close();
            throw new Error("PREVIEW_ACCESS_REVOKED");
          }
        } catch (error) {
          await rtcViewer?.close();
          throw error;
        }
        const viewerId = newViewerId();
        const origin = `https://${viewerId}.${PREVIEW_DOMAIN}`;
        viewers.set(viewerId, {
          serverId,
          browserId,
          origin,
          session,
          rtcViewer,
          jar: createHostedCookieJar(origin),
          requests: new Set(),
          cspPolicies: [],
          documentReady: false,
          closed: false,
        });
        return {
          viewerId,
          url: `${origin}/__amble/broker`,
          partition: `amble-private-${viewerId}`,
        };
      });
    },
    close: ({ viewerId }) => exclusive(() => closeViewer(viewerId)),
    state: async ({ viewerId }) => {
      const viewer = viewers.get(viewerId);
      if (!viewer || viewer.closed) throw new Error("PREVIEW_ACCESS_REVOKED");
      return viewer.session.state();
    },
    keepRunning: async ({ viewerId }) => {
      const viewer = viewers.get(viewerId);
      if (!viewer || viewer.closed) throw new Error("PREVIEW_ACCESS_REVOKED");
      return viewer.session.keepRunning();
    },
    attachFrame: ({ viewerId, frame }) => {
      const viewer = viewers.get(viewerId);
      if (!viewer || viewer.closed || !frame) return;
      if (new URL(frame.src).origin !== viewer.origin) throw new Error("PREVIEW_ACCESS_DENIED");
      viewer.frame = frame;
    },
  };
}
