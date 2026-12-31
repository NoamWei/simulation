// Keeps the app on the newest version. sw.js stores a new version and loads the page again. A page
// that has been open for more than a minute may show a world that ran for long, which would be lost,
// so there the person decides, with a button.
const FRESH = 60000; // ms
const workers = navigator.serviceWorker;

function offer(registration) {
  if (document.getElementById("update")) return;
  const button = document.createElement("button");
  button.id = "update";
  button.className = "primary";
  button.textContent = "יש גרסה חדשה. לחצו כדי לעדכן (העולם יתחיל מחדש)";
  button.style.cssText = "position:fixed;z-index:9;inset-inline:12px;bottom:calc(12px + env(safe-area-inset-bottom));padding:12px";
  button.onclick = () => { button.disabled = true; (registration.waiting ?? registration.installing)?.postMessage("take over"); };
  document.body.append(button);
}

if (workers) {
  const before = workers.controller;
  workers.addEventListener("message", async ({ data, ports: [port] }) => {
    if (data !== "new version") return;
    const wait = !!before && performance.now() > FRESH;
    port.postMessage(wait ? "wait" : "go");
    if (wait) offer(await workers.getRegistration());
  });
  // The new worker loads the page again. If it could not, the page does it.
  workers.addEventListener("controllerchange", () => { if (before) setTimeout(() => location.reload(), 2000); });
  workers.register("./sw.js", { updateViaCache: "none" }).then((registration) => {
    if (registration.waiting && before) registration.waiting.postMessage("take over"); // the page has just opened
    // An app on the home screen may stay open for days without being loaded again.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") registration.update().catch(() => {});
    });
  }).catch(() => {});
}
