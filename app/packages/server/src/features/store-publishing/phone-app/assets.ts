// Files Amble writes into a project for "Put on my phone". Only the public half of the push
// key pair is ever written here.

export const MARKER = "amble-phone";
export const CODE_PREFIX = "AMBLE1.";

/** The page script: offers notifications and shows the code to give the computer. */
export function phoneClientScript(publicKey: string, serviceWorker: string | null): string {
  return `// ${MARKER}: written by Amble "Put on my phone". The key below is public.
(function () {
  var KEY = ${JSON.stringify(publicKey)};
  var SW = ${JSON.stringify(serviceWorker)};
  if (!("serviceWorker" in navigator)) return;
  if (SW) navigator.serviceWorker.register(SW);
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  var installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;

  function element(tag, text, parent) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    node.style.cssText = "font:14px system-ui,sans-serif;margin:4px";
    if (parent) parent.appendChild(node);
    return node;
  }
  function panel(text) {
    var box = element("div");
    box.style.cssText =
      "position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483647;padding:8px;" +
      "border-radius:12px;background:#fff;color:#111;box-shadow:0 4px 20px rgba(0,0,0,.3)";
    element("div", text, box);
    element("button", "Close", box).onclick = function () {
      box.remove();
    };
    document.body.appendChild(box);
    return box;
  }
  function bytes(value) {
    var raw = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, function (c) {
      return c.charCodeAt(0);
    });
  }
  function code(subscription) {
    var json = subscription.toJSON();
    var value = JSON.stringify({
      e: json.endpoint,
      p: json.keys.p256dh,
      a: json.keys.auth,
      k: KEY.slice(0, 16),
    });
    return ${JSON.stringify(CODE_PREFIX)} + btoa(value).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
  }
  function showCode(subscription) {
    var text = code(subscription);
    var box = panel(
      "Almost done. Send this code to your computer, then paste it into Amble under Put on my phone."
    );
    var field = element("textarea", "", box);
    field.value = text;
    field.readOnly = true;
    field.style.width = "95%";
    element("button", "Copy code", box).onclick = function () {
      field.select();
      navigator.clipboard.writeText(text);
    };
    if (navigator.share)
      element("button", "Share code", box).onclick = function () {
        navigator.share({ text: text });
      };
  }
  function turnOn() {
    return Notification.requestPermission().then(function (permission) {
      if (permission !== "granted") return;
      return navigator.serviceWorker.ready
        .then(function (registration) {
          return registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: bytes(KEY),
          });
        })
        .then(showCode);
    });
  }
  addEventListener("load", function () {
    if (ios && !installed) {
      panel("To use this like an app: tap Share, then Add to Home Screen. Notifications work only after that.");
      return;
    }
    if (!("PushManager" in window) || Notification.permission === "denied") return;
    var open = element("button", "Notifications", document.body);
    open.style.cssText =
      "position:fixed;right:8px;bottom:8px;z-index:2147483646;padding:8px 12px;border-radius:20px;" +
      "border:1px solid #ccc;background:#fff;color:#111;font:13px system-ui,sans-serif";
    open.onclick = function () {
      turnOn().catch(function () {
        panel("Notifications could not be turned on. Check this phone's settings and try again.");
      });
    };
  });
})();
`;
}

/** Push handlers, used by both service workers. */
export const PUSH_WORKER = `// ${MARKER}: written by Amble "Put on my phone".
self.addEventListener("push", function (event) {
  var message = {};
  try {
    message = event.data.json();
  } catch (error) {}
  event.waitUntil(
    self.registration.showNotification(String(message.title || "Notification"), {
      body: String(message.body || ""),
      icon: "amble-icon-192.png",
    })
  );
});
self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(self.registration.scope));
});
`;

/** Offline worker for plain HTML apps: network first, the saved copy when offline. */
export function staticWorker(files: readonly string[]): string {
  return `// ${MARKER}: written by Amble "Put on my phone".
importScripts("amble-push-sw.js");
var CACHE = "${MARKER}-v1";
var FILES = ${JSON.stringify(["./", ...files])};
self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.allSettled(
        FILES.map(function (file) {
          return cache.add(file);
        })
      );
    })
  );
  self.skipWaiting();
});
self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then(function (response) {
        if (response.ok && response.status !== 206) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) {
            cache.put(request, copy);
          });
        }
        return response;
      })
      .catch(function () {
        return caches.match(request).then(function (saved) {
          return saved || (request.mode === "navigate" ? caches.match("./") : Response.error());
        });
      })
  );
});
`;
}

export function manifestObject(name: string) {
  return {
    name,
    short_name: name.slice(0, 12),
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#111111",
    icons: [
      { src: "amble-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "amble-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "amble-icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

/** The plugin entry added to the project's Vite config. */
export function viteEntry(name: string): string {
  const manifest = JSON.stringify(manifestObject(name));
  return `VitePWA({ /* ${MARKER} */ registerType: "autoUpdate", manifest: ${manifest}, workbox: { importScripts: ["amble-push-sw.js"], globPatterns: ["**/*.{js,css,html,ico,png,svg,webp,woff2,json}"] } }),`;
}

export function iconSvg(name: string): string {
  const letter = /[\p{L}\p{N}]/u.exec(name)?.[0]?.toUpperCase() ?? "A";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#111111"/><text x="256" y="256" dy=".35em" text-anchor="middle" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="280" fill="#ffffff">${letter}</text></svg>`;
}
