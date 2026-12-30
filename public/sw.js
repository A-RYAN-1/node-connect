// Shows a notification for a new message and opens the app from it. It caches nothing.
// Safari drops a subscription that receives a push and shows nothing, so it always shows one.
const MUST_SHOW = !/Chrome|Firefox/.test(navigator.userAgent);

self.addEventListener("push", (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((tabs) => {
      if (!MUST_SHOW && tabs.some((tab) => tab.focused)) return;
      return self.registration.showNotification("Node Connect", {
        body: "New message",
        tag: "new-message",
        renotify: true,
        icon: "/icon-192.png",
      });
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((tabs) => (tabs[0] ? tabs[0].focus() : self.clients.openWindow("/")))
  );
});
