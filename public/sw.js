// Мінімальний service worker: дає змогу встановити застосунок і відкрити оболонку без мережі.
// Дані (/api) ніколи не кешуються — джерело правди сервер.
const CACHE = "ms-shell-v2";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/manifest.webmanifest", "/icon.svg"])));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.pathname.startsWith("/api/") || url.origin !== location.origin) return;
  // мережа першою, кеш — запасний варіант
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("/"))),
  );
});

// Push приходить без вмісту: деталі беремо з сервера вже на пристрої (за сесією користувача).
async function showInbox() {
  let title = "MoneySaver";
  let body = "Відкрий «Вхідні», щоб перевірити нові операції";
  try {
    const res = await fetch("/api/inbox", { credentials: "same-origin" });
    if (res.ok) {
      const items = await res.json();
      if (items.length) {
        const it = items[0];
        title = `${it.amount.toLocaleString("uk-UA")} ₴ · ${it.merchant || "Monobank"}`;
        body = items.length > 1 ? `Обери категорію. Усього у «Вхідних»: ${items.length}` : "Обери категорію";
      } else {
        body = "Нових операцій немає";
      }
    }
  } catch {}
  await self.registration.showNotification(title, { body, icon: "/icon-192.png", tag: "inbox", renotify: true, data: "/?inbox" });
}

self.addEventListener("push", (e) => e.waitUntil(showInbox()));

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      if (!list.length) return self.clients.openWindow(e.notification.data);
      list[0].postMessage("open-inbox");
      return list[0].focus();
    }),
  );
});
