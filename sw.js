/* Agenda Smart — service worker de notificações push */
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: "Agenda Smart", body: event.data?.text() || "Você tem um lembrete." }; }
  const title = data.title || "Agenda Smart";
  const options = { body: data.body || "Você tem um lembrete.", data: { url: data.url || "./painel.html" }, tag: data.tag || "agenda-smart-lembrete", renotify: false };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  // Resolve pela pasta onde o Service Worker está registrado (ex.: /repositorio/), não pela raiz do domínio,
  // para funcionar no GitHub Pages em subpasta. URLs de outra origem caem no painel.
  const scope = self.registration.scope;
  let target = new URL(event.notification.data?.url || "./painel.html", scope);
  if (target.origin !== self.location.origin) target = new URL("./painel.html", scope);
  target = target.href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const client of list) { if (client.url === target && "focus" in client) return client.focus(); }
    return clients.openWindow(target);
  }));
});
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
