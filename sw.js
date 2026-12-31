// Keeps the whole app on the phone, so that it opens without a network. VERSION and FILES are
// filled in by phone_app.py. A new version is stored whole beside the old one, and then takes over
// at once: every open page is loaded again, so that a page never goes on with files of two versions.
// Only a page that has been open for a while may ask to wait, because its world would be lost
// (update.js). Pages from before update.js cannot ask, and a home screen app could stay on them for days.
const VERSION = "88ef4bd5c19f2560", FILES = ["./", "./brain.js", "./demo-pages.js", "./demo.js", "./draw.js", "./engine.js", "./icon-180.png", "./icon-192.png", "./icon-512.png", "./manifest.json", "./recorder.js", "./source.js", "./style.css", "./update.js", "./worker.js", "./worlds.json"];
const PATIENCE = 1500; // ms for a page to ask

const pages = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });

/** Whether an open page wants to keep the version it has for now. */
async function askedToWait() {
  const answers = (await pages()).map((page) => new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => done(data === "wait");
    setTimeout(done, PATIENCE, false);
    page.postMessage("new version", [port2]);
  }));
  return (await Promise.all(answers)).includes(true);
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const store = await caches.open(VERSION);
    await store.addAll(FILES.map((f) => new Request(f, { cache: "reload" })));
    if (!(await askedToWait())) self.skipWaiting();
  })());
});

self.addEventListener("message", ({ data }) => { if (data === "take over") self.skipWaiting(); });

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((n) => n !== VERSION);
    await Promise.all(old.map((n) => caches.delete(n)));
    await self.clients.claim();
    // Not waited for: the pages are loaded through this worker, which must be active first.
    if (old.length) for (const page of await pages()) page.navigate(page.url).catch(() => {});
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(caches.open(VERSION).then((store) => store.match(event.request, { ignoreSearch: true })).then((kept) => kept ?? fetch(event.request)));
});
