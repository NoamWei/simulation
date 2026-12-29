// Where the demo page gets its worlds from: here, the phone computes them.
const about = fetch(new URL("./worlds.json", import.meta.url)).then((a) => a.json());
const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
const waiting = new Map();
let asked = 0;

worker.onmessage = ({ data: { id, recording, error } }) => {
  const [done, fail] = waiting.get(id) ?? [];
  waiting.delete(id);
  if (error) fail?.(Object.assign(new Error(error), { refused: true })); else done?.(recording);
};
worker.onerror = () => {
  for (const [, fail] of waiting.values()) fail(Object.assign(new Error("the worker stopped"), { refused: true }));
  waiting.clear();
};

export const catalog = () => about.then((a) => a.catalog);
export const knobs = (experiment) => about.then((a) => a.knobs[experiment]);

export async function recording({ experiment, world, seed, start, stride, settings }, signal) {
  const base = (await about).configs[experiment][world], id = ++asked;
  signal.throwIfAborted();
  return new Promise((done, fail) => {
    waiting.set(id, [done, fail]);
    signal.addEventListener("abort", () => {
      waiting.delete(id);
      worker.postMessage({ cancel: id });
      fail(signal.reason);
    }, { once: true });
    worker.postMessage({ id, base, seed, settings, start, stride });
  });
}
