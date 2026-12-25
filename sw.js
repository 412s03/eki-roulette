// えきルーレット東京 — オフライン用のキャッシュ
// 更新を出すときは VERSION の数字を上げる
const VERSION = "v4";
const CACHE = "eki-roulette-" + VERSION;
const CORE = [
  "./",
  "index.html",
  "about.html",
  "app.css",
  "data.js",
  "guide.js",
  "odai.js",
  "routes.js",
  "app.js",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "icons/favicon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(CORE))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("eki-roulette-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // フォント：一度読んだらキャッシュから
  if (url.host === "fonts.googleapis.com" || url.host === "fonts.gstatic.com") {
    e.respondWith(
      caches.open(CACHE).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok || res.type === "opaque") await c.put(req, res.clone());
        return res;
      }),
    );
    return;
  }
  if (url.origin !== location.origin) return;
  // 自分のファイル：ネット優先。4秒待っても返事がない、またはつながらなければキャッシュ
  e.respondWith(
    (async () => {
      const net = fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
        }
        return res;
      });
      net.catch(() => {});
      const saved = async () =>
        (await caches.match(req, { ignoreSearch: true })) ||
        (req.mode === "navigate"
          ? caches.match(/\/about(\.html)?$/.test(url.pathname) ? "about.html" : "index.html")
          : undefined);
      try {
        const late = new Promise((r) => setTimeout(r, 4000));
        const res = await Promise.race([net, late]);
        return res || (await saved()) || (await net);
      } catch (err) {
        return (await saved()) || Response.error();
      }
    })(),
  );
});
