self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));

self.addEventListener("push", (event) => {
  const payload = event.data?.json();
  if (!payload?.title) return;
  event.waitUntil(self.registration.showNotification(payload.title, {
    body: payload.body,
    tag: payload.tag,
    icon: "/icon-192.png",
    data: payload.section,
  }));
});

self.addEventListener("notificationclick", (event) => {
  const { tag, data } = event.notification;
  if (tag !== "studio-test" && !tag.startsWith("studio-reminder-")) return;
  const section = data === "jobs" || data === "payments" ? "&reminder=" + data : "";
  const href = "/studio?app=studio" + section;
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const studio = windows.find((client) => ["/studio", "/studio/"].includes(new URL(client.url).pathname));
    if (studio) {
      if (!section) return studio.focus();
      const target = await studio.navigate(href);
      if (target) return target.focus();
    }
    return self.clients.openWindow(href);
  })());
});
