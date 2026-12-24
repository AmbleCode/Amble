/* The worker serves only opaque, client-owned media sources. No file paths or credentials. */
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("message", (event) => {
  if (event.data?.type === "amble-media-hello" && event.source?.id && event.ports[0])
    event.ports[0].postMessage({ owner: event.source.id });
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/__amble/media/")) return;
  event.respondWith(serve(event, url));
});
async function serve(event, url) {
  const path = /^\/__amble\/media\/(player|video)\/([a-f0-9-]{36})$/.exec(url.pathname);
  if (!path || !["GET", "HEAD"].includes(event.request.method))
    return new Response(null, { status: 404 });
  const owner = await self.clients.get(url.searchParams.get("owner"));
  if (!owner || new URL(owner.url).origin !== url.origin)
    return new Response(null, { status: 403 });
  if (path[1] === "player") {
    const src = `${url.pathname.replace("/player/", "/video/")}?owner=${encodeURIComponent(owner.id)}`;
    return new Response(
      `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,video{width:100%;height:100%;margin:0;background:#000}video{object-fit:contain}</style><video controls playsinline preload="metadata" src="${src}"></video>`,
      {
        headers: {
          "Content-Type": "text/html",
          "Cache-Control": "no-store",
          "Content-Security-Policy":
            "sandbox allow-same-origin; default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'",
        },
      },
    );
  }
  const viewer = await self.clients.get(event.clientId);
  if (!viewer || viewer.url !== url.href.replace("/video/", "/player/"))
    return new Response(null, { status: 403 });
  const channel = new MessageChannel();
  const port = channel.port1;
  let release;
  let timer;
  let rejectPending;
  let closed = false;
  event.waitUntil(
    new Promise((resolve) => {
      release = resolve;
    }),
  );
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    rejectPending?.(new Error("VIDEO_DISCONNECTED"));
    rejectPending = undefined;
    port.postMessage({ close: true });
    port.close();
    release();
  };
  function receive() {
    return new Promise((resolve, reject) => {
      if (closed) {
        reject(new Error("VIDEO_DISCONNECTED"));
        return;
      }
      rejectPending = reject;
      timer = setTimeout(close, 30_000);
      port.addEventListener(
        "message",
        (message) => {
          clearTimeout(timer);
          rejectPending = undefined;
          resolve(message.data);
        },
        { once: true },
      );
      port.start();
    });
  }
  try {
    const headPromise = receive();
    owner.postMessage(
      { type: "amble-media-request", key: path[2], range: event.request.headers.get("range") },
      [channel.port2],
    );
    const head = await headPromise;
    const headers = {
      "Content-Type": head.mimeType,
      "Content-Length": String(head.length),
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    };
    if (head.contentRange) headers["Content-Range"] = head.contentRange;
    if (head.status === 416 || event.request.method === "HEAD" || head.length === 0) {
      close();
      return new Response(null, { status: head.status, headers });
    }
    let remaining = head.length;
    const body = new ReadableStream({
      async pull(controller) {
        try {
          const reply = receive();
          port.postMessage({ read: true });
          const data = await reply;
          if (data.error || !data.bytes?.length || data.bytes.length > remaining)
            throw new Error("VIDEO_DISCONNECTED");
          remaining -= data.bytes.length;
          controller.enqueue(data.bytes);
          if (!remaining) {
            controller.close();
            close();
          }
        } catch (error) {
          controller.error(error);
          close();
        }
      },
      cancel: close,
    });
    return new Response(body, { status: head.status, headers });
  } catch {
    close();
    return new Response(null, { status: 503 });
  }
}
