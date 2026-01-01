self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));

self.addEventListener("push", (event) => {
  const payload = event.data?.json();
  if (!payload?.title) return;
  event.waitUntil(self.registration.showNotification(payload.title, {
    body: payload.body,
    tag: payload.tag,
    icon: "/icon-192.png",
    data: { section: payload.section, targetDate: payload.targetDate },
  }));
});

self.addEventListener("notificationclick", (event) => {
  const { tag, data } = event.notification;
  if (tag !== "studio-test" && !tag.startsWith("studio-reminder-")) return;
  const { section, targetDate } = typeof data === "string" ? { section: data } : data || {};
  const validSection = section === "jobs" || section === "payments";
  const params = new URLSearchParams({ app: "studio" });
  if (validSection) params.set("reminder", section);
  if (section === "jobs" && /^\d{4}-\d{2}-\d{2}$/.test(targetDate)) params.set("date", targetDate);
  const href = "/studio?" + params;
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const studio = windows.find((client) => ["/studio", "/studio/"].includes(new URL(client.url).pathname));
    if (studio) {
      await studio.focus();
      if (validSection) studio.postMessage({ type: "studio-reminder", section, targetDate: params.get("date") });
      return;
    }
    return self.clients.openWindow(href);
  })());
});
