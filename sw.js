// Keeps the whole app on the phone, so that it opens without a network. VERSION and FILES are
// filled in by phone_app.py. Another version is stored beside this one and used from the next
// opening, so that files of two versions never meet.
const VERSION = "6fb02588bfeef79e", FILES = ["./", "./brain.js", "./demo-pages.js", "./demo.js", "./draw.js", "./engine.js", "./icon-180.png", "./icon-192.png", "./icon-512.png", "./manifest.json", "./recorder.js", "./source.js", "./style.css", "./worker.js", "./worlds.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((store) => store.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n !== VERSION).map((n) => caches.delete(n)))));
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(caches.open(VERSION).then((store) => store.match(event.request, { ignoreSearch: true })).then((kept) => kept ?? fetch(event.request)));
});
