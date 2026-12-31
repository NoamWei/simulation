// The network of Experiment 011, as in engine/models/brain.py. The page draws with it, and the
// engine for phones (phone/engine.js) moves prey with it.
export const INPUTS = 5, HIDDEN = 4, WEIGHTS = (INPUTS + 1) * HIDDEN + (HIDDEN + 1) * 2;
const inputs = new Float64Array(INPUTS + 1), hidden = new Float64Array(HIDDEN), out = [0, 0, 0];
// Experiment 012, as in engine/models/boost.py: one more input, the prey's energy, and one more output.
export const BOOST_WEIGHTS = (INPUTS + 2) * HIDDEN + (HIDDEN + 1) * 3;

/** Fills `out` from `inputs`. */
function feed(weights, ins, outs) {
  let at = 0;
  for (let j = 0; j < HIDDEN; j++) {
    let total = 0;
    for (let k = 0; k < ins; k++) total += weights[at + k] * inputs[k];
    hidden[j] = Math.tanh(total + weights[at + ins]);
    at += ins + 1;
  }
  for (let j = 0; j < outs; j++) {
    let total = 0;
    for (let k = 0; k < HIDDEN; k++) total += weights[at + k] * hidden[k];
    out[j] = total + weights[at + HIDDEN];
    at += HIDDEN + 1;
  }
}

/** The step of one prey, at most 1 long. (ox, oy) points from the orb to it, (hx, hy) where the orb
 * is going. `senses` holds distance, heading and compass. */
export function respond(weights, ox, oy, close, hx, hy, senses) {
  return ask(weights, ox, oy, close, hx, hy, senses, INPUTS, 2);
}

/** The same for a prey of Experiment 012, and whether it wants to boost the step. */
export function respondBoost(weights, ox, oy, close, hx, hy, energy, senses) {
  inputs[INPUTS] = energy * senses[3];
  const [a, b] = ask(weights, ox, oy, close, hx, hy, senses, INPUTS + 1, 3);
  return [a, b, 1 / (1 + Math.exp(-out[2])) > 0.5];
}

function ask(weights, ox, oy, close, hx, hy, senses, ins, outs) {
  const own = senses[2] === 0;
  inputs[0] = own ? 1 : ox;
  inputs[1] = own ? 0 : oy;
  inputs[2] = close * senses[0];
  inputs[3] = (own ? hx * ox + hy * oy : hx) * senses[1];
  inputs[4] = (own ? hy * ox - hx * oy : hy) * senses[1];
  feed(weights, ins, outs);
  const length = Math.max(1, Math.sqrt(out[0] * out[0] + out[1] * out[1])), a = out[0] / length, b = out[1] / length;
  return own ? [a * ox - b * oy, a * oy + b * ox] : [a, b];
}

/** What a brain does near an orb, for people: see `habits` in brain.py. */
export function habits(weights, senses, ask = respond) {
  const told = [0, 0, 0], sides = senses[2] ? 8 : 1, cos = Math.sqrt(0.75), sin = 0.5;
  for (let k = 0; k < sides; k++) {
    const angle = 2 * Math.PI * k / sides, ox = Math.cos(angle), oy = Math.sin(angle);
    [1, -1].forEach((sign, column) => {
      const [a, b] = ask(weights, ox, oy, 0.5, sign * ox, sign * oy, senses);
      told[column] += (a * ox + b * oy) / sides;
    });
    for (const turn of [1, -1]) {
      const [a, b] = ask(weights, ox, oy, 0.5, cos * ox - turn * sin * oy, cos * oy + turn * sin * ox, senses);
      told[2] += turn * (a * oy - b * ox) / (2 * sides);
    }
  }
  return told;
}

/** The habits of a brain of Experiment 012 that is full of energy: see `habits` in boost.py. */
export function boostHabits(weights, senses) {
  const full = (w, ox, oy, close, hx, hy, s) => respondBoost(w, ox, oy, close, hx, hy, 1, s);
  const told = [0, 0, 0], sides = senses[2] ? 8 : 1;
  for (let k = 0; k < sides; k++) {
    const angle = 2 * Math.PI * k / sides, ox = Math.cos(angle), oy = Math.sin(angle);
    [[0.9, 1], [0.1, 1], [0.5, -1]].forEach(([close, sign], column) => {
      told[column] += full(weights, ox, oy, close, sign * ox, sign * oy, senses)[2] / sides;
    });
  }
  return [...habits(weights, senses, full), ...told];
}

// Experiment 014, as in engine/models/rivals.py, where the inputs and the habits are explained.
const R_IN = 10, R_HIDDEN = 4, R_OUT = 4;
export const RIVALS = { INPUTS: R_IN, WEIGHTS: (R_IN + 1) * R_HIDDEN + (R_HIDDEN + 1) * R_OUT };
const cells = new Float64Array(R_HIDDEN), told = new Float64Array(R_OUT);

/** The arrow of the step in the creature's own axes, and whether it wants to boost and to attack. */
export function think(weights, given) {
  let at = 0;
  for (let j = 0; j < R_HIDDEN; j++) {
    let total = 0;
    for (let k = 0; k < R_IN; k++) total += weights[at + k] * given[k];
    cells[j] = Math.tanh(total + weights[at + R_IN]);
    at += R_IN + 1;
  }
  for (let j = 0; j < R_OUT; j++) {
    let total = 0;
    for (let k = 0; k < R_HIDDEN; k++) total += weights[at + k] * cells[k];
    told[j] = total + weights[at + R_HIDDEN];
    at += R_HIDDEN + 1;
  }
  const length = Math.max(1, Math.sqrt(told[0] * told[0] + told[1] * told[1]));
  return [told[0] / length, told[1] / length, told[2] > 0, told[3] > 0];
}

/** What a creature does at (dx, dy) from one of the other kind that goes right, in the axes of the world. */
export function nearOther(weights, dx, dy, sight, food, reserve) {
  const far = Math.hypot(dx, dy), ox = dx / far, oy = dy / far;
  const [a, b, boosts] = think(weights, [1, 1 - far / sight, ox, -oy, 0, 0, 0, 0, food, reserve]);
  return [a * ox - b * oy, a * oy + b * ox, boosts];
}

export function rivalHabits([kind, ...weights]) {
  const other = (close) => think(weights, [1, close, kind ? -1 : 1, 0, 0, 0, 0, 0, 0.5, 1]);
  const rival = (food, stronger) => think(weights, [0, 0, 0, 0, 1, 0, 0.9, stronger, food, 1]);
  return [kind, other(0.5)[0], +other(0.9)[2], +other(0.1)[2],
    ...(kind ? [rival(0.5, 0)[0], +rival(0.15, 0)[3], +rival(0.8, 0.4)[3], +rival(0.5, -0.4)[3]] : [0, 0, 0, 0])];
}
