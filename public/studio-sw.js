self.addEventListener("notificationclick", (event) => {
  if (event.notification.tag !== "studio-test") return;
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const studio = windows.find((client) => ["/studio", "/studio/"].includes(new URL(client.url).pathname));
    if (studio) return studio.focus();
    return self.clients.openWindow("/studio");
  })());
});
