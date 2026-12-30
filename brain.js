// The network of Experiment 011, as in engine/models/brain.py. The page draws with it, and the
// engine for phones (phone/engine.js) moves prey with it.
export const INPUTS = 5, HIDDEN = 4, WEIGHTS = (INPUTS + 1) * HIDDEN + (HIDDEN + 1) * 2;
const inputs = new Float64Array(INPUTS), hidden = new Float64Array(HIDDEN), out = [0, 0];

/** The step of one prey, at most 1 long. (ox, oy) points from the orb to it, (hx, hy) where the orb
 * is going. `senses` holds distance, heading and compass. */
export function respond(weights, ox, oy, close, hx, hy, senses) {
  const own = senses[2] === 0;
  inputs[0] = own ? 1 : ox;
  inputs[1] = own ? 0 : oy;
  inputs[2] = close * senses[0];
  inputs[3] = (own ? hx * ox + hy * oy : hx) * senses[1];
  inputs[4] = (own ? hy * ox - hx * oy : hy) * senses[1];
  let at = 0;
  for (let j = 0; j < HIDDEN; j++) {
    let total = 0;
    for (let k = 0; k < INPUTS; k++) total += weights[at + k] * inputs[k];
    hidden[j] = Math.tanh(total + weights[at + INPUTS]);
    at += INPUTS + 1;
  }
  for (let j = 0; j < 2; j++) {
    let total = 0;
    for (let k = 0; k < HIDDEN; k++) total += weights[at + k] * hidden[k];
    out[j] = total + weights[at + HIDDEN];
    at += HIDDEN + 1;
  }
  const length = Math.max(1, Math.sqrt(out[0] * out[0] + out[1] * out[1])), a = out[0] / length, b = out[1] / length;
  return own ? [a * ox - b * oy, a * oy + b * ox] : [a, b];
}

/** What a brain does near an orb, for people: see `habits` in brain.py. */
export function habits(weights, senses) {
  const told = [0, 0, 0], sides = senses[2] ? 8 : 1, cos = Math.sqrt(0.75), sin = 0.5;
  for (let k = 0; k < sides; k++) {
    const angle = 2 * Math.PI * k / sides, ox = Math.cos(angle), oy = Math.sin(angle);
    [1, -1].forEach((sign, column) => {
      const [a, b] = respond(weights, ox, oy, 0.5, sign * ox, sign * oy, senses);
      told[column] += (a * ox + b * oy) / sides;
    });
    for (const turn of [1, -1]) {
      const [a, b] = respond(weights, ox, oy, 0.5, cos * ox - turn * sin * oy, cos * oy + turn * sin * ox, senses);
      told[2] += turn * (a * oy - b * ox) / (2 * sides);
    }
  }
  return told;
}
