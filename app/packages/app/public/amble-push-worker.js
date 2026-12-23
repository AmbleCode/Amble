/* Shows the host's notifications while no Amble tab is open. Follows OpenBot's web push (MIT). */
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = {};
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "Amble", {
      body: message.body || "",
      data: message.data || {},
      icon: "/pwa-icon-192.png",
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows[0];
      if (!open) return self.clients.openWindow("/");
      await open.focus();
      open.postMessage({ type: "amble-push-click", data }, []);
      return undefined;
    }),
  );
});
