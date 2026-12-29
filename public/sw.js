/*
 * Hitech ERP — notifications only. The server pushes here, so an alert reaches the person on any
 * other tab, any other program, or with the ERP closed (the browser itself must be running).
 * It caches nothing and never touches page requests.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let n = {};
  try {
    n = event.data ? event.data.json() : {};
  } catch {
    n = { title: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const t of tabs) t.postMessage({ type: "hitech:push" });
      const isTest = n.tag === "hitech-test";
      // Looking at the ERP right now: the page shows its own pop-up.
      if (!isTest && tabs.some((t) => t.focused && t.visibilityState === "visible")) return;
      await self.registration.showNotification(n.title || "Hitech ERP", {
        body: n.body || "",
        tag: n.tag || undefined,
        renotify: Boolean(n.tag),
        icon: "/logo.png",
        badge: "/logo.png",
        requireInteraction: Boolean(n.tag && n.tag.startsWith("hitech-checklist")),
        data: { link: n.link || "/taskopad" },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only ever a path inside the ERP, whatever the message says.
  const raw = (event.notification.data && event.notification.data.link) || "/taskopad";
  const url = new URL(raw, self.location.origin);
  const link = url.origin === self.location.origin ? url.pathname + url.search + url.hash : "/taskopad";
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (tabs.length) {
        await tabs[0].focus();
        tabs[0].postMessage({ type: "hitech:open", link });
      } else {
        await self.clients.openWindow(link);
      }
    })(),
  );
});
