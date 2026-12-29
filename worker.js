// Computes away from the page, so that the page keeps moving meanwhile.
import { configOf, record } from "./recorder.js";

const gone = new Set();
let busy = Promise.resolve(); // one recording at a time

onmessage = ({ data }) => {
  if (data.cancel) { gone.add(data.cancel); return; }
  const { id, base, seed, settings, start, stride } = data;
  busy = busy.then(async () => {
    try {
      if (!gone.has(id)) postMessage({ id, recording: await record(configOf(base, seed, settings), start, stride, () => gone.has(id)) });
    } catch (error) {
      if (!gone.has(id)) postMessage({ id, error: String(error) });
    }
    gone.delete(id);
  });
};
