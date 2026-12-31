// Short recordings of a small world, as viewer/demo.py makes them, computed in the browser.
import { simulate } from "./engine.js";

const FRAMES = 120, SECONDS = 1.5, REMEMBERED = 8, CROWDED = 4000, WORLDS = 2;
const TRACE_EVERY = 10; // steps between the points of the charts of Experiments 005 and 006
const LARGE = 64; // cells; wider worlds are sent in a form that is quicker to copy
const PAUSE = 40; // ms of computing before looking whether anyone still waits
const round = (v, digits) => Math.round(v * 10 ** digits) / 10 ** digits;

/** Python rounds halves to the even number, and the number of founders has to agree. */
function roundEven(v) {
  const low = Math.floor(v);
  return v - low === 0.5 ? low + (low % 2) : Math.round(v);
}

/** The configuration of a small world, with the knobs that were moved. As demo_config does. */
export function configOf(base, seed, settings) {
  const config = structuredClone(base);
  config.seed = seed;
  for (const [name, value] of Object.entries(settings)) {
    const [section, field] = name.split(".");
    config[section][field] = value;
  }
  // Fewer founders where they are large: large bodies need more food.
  const pop = config.population;
  if (pop.initial_size > 1) pop.initial_count = roundEven(pop.initial_count / pop.initial_size);
  return config;
}

export class Abandoned extends Error {}

class Recorded {
  constructor(config) {
    this.config = config;
    const first = simulate(config);
    this.crowded = CROWDED * first.constructor.ROOM;
    this.kept = new Map([[0, [first.state, new Map()]]]); // step -> state, children of each creature
  }

  keep(sim, children) {
    const { step, ident } = sim.state;
    const alive = new Map(ident.filter((i) => children.has(i)).map((i) => [i, children.get(i)]));
    this.kept.delete(step);
    this.kept.set(step, [sim.copy(), alive]);
    for (const old of this.kept.keys()) if (this.kept.size > REMEMBERED && old > 0) this.kept.delete(old);
  }

  async record(start, stride, breathe) {
    const from = Math.max(...[...this.kept.keys()].filter((step) => step <= start));
    const [state, kept] = this.kept.get(from), sim = simulate(this.config, state), children = new Map(kept);
    sim.state = sim.copy();
    const alive = () => sim.state.ident.length > 0 && sim.state.ident.length <= this.crowded;
    const advance = () => {
      const event = sim.step();
      for (const { parent } of event.births) children.set(parent, (children.get(parent) ?? 0) + 1);
      return event;
    };
    while (sim.state.step < start && alive()) {
      try { await breathe(); } catch (error) { this.keep(sim, children); throw error; } // the next one goes on from here
      advance();
    }
    if (sim.state.step) this.keep(sim, children);

    const s = sim.state, first = new Map(children), until = performance.now() + 1000 * SECONDS;
    const known = new Map(s.ident.map((id, i) => [id, { parent: s.parent[i], born: s.born[i], genes: s.genes.map((g) => g[i]) }]));
    const frames = [frameOf(sim, null)], happened = [[]];
    const begin = s.step;
    const trace = ["predator-prey", "calls", "islands", "mob", "chase", "orbs", "brain", "boost", "motions", "rivals"].includes(this.config.model) ? [numbersOf(sim)] : null;
    let starved = 0, deaths = 0;
    while (frames.length <= FRAMES && performance.now() < until && alive()) {
      const events = [];
      let eaters, event;
      for (let k = 0; k < stride; k++) {
        await breathe();
        eaters = sim.state.ident.slice();
        event = advance();
        events.push(event);
        for (const b of event.births) known.set(b.id, b);
        starved += event.deaths.filter((d) => d.starved).length;
        deaths += event.deaths.length;
        if (trace && (event.step % TRACE_EVERY === 0 || !sim.state.ident.length)) trace.push(numbersOf(sim));
        if (!alive()) break;
      }
      frames.push(frameOf(sim, new Map(eaters.map((id, i) => [id, event.eaten.map((e) => e[i])]))));
      if (sim.loudness) {
        const called = new Map(eaters.map((id, i) => [id, sim.loudness[i]]));
        frames.at(-1).loudness = frames.at(-1).id.map((id) => called.get(id) ?? 0);
      }
      happened.push(events);
    }

    // As on the computer: those who were born and died unseen are left out, except for the
    // children of creatures that are seen.
    const seen = new Set(), creatures = {};
    for (const f of frames) for (const id of f.id) seen.add(id);
    for (const [id, c] of known) if (seen.has(id) || seen.has(c.parent)) {
      creatures[id] = {
        parent: c.parent, born: c.born, children: first.get(id) ?? 0, genes: [...(sim.shown?.(c.genes) ?? []), ...c.genes].map((g) => round(g, 3)),
        threshold: round(sim.threshold(c.genes), 3), upkeep: round(sim.upkeep(c.genes), 4),
        ...(sim.width && { width: round(sim.width(c.genes[0]), 2) }),
      };
    }
    frames.forEach((f, k) => {
      f.born = happened[k].flatMap((e) => e.births.map((b) => b.id)).filter((id) => id in creatures);
      f.died = happened[k].flatMap((e) => e.deaths).filter((d) => d.id in creatures);
    });
    this.keep(sim, children);
    return {
      start: begin, stride, crowded: sim.state.ident.length > this.crowded, crowded_at: this.crowded, deaths, starved,
      size: this.config.world.size, ...(sim.block && { block: sim.block() }), food_top: (this.config.resources?.capacity ?? 0) * 1.8,
      ...(s.orbs && { orb_radius: this.config.orbs.radius, orb_sight: this.config.movement.sight }), ...(sim.senses && { senses: sim.senses }), ...(this.config.fight && { sight: [this.config.sight.prey, this.config.sight.predator] }), creatures, frames,
      ...(trace && { trace }),
    };
  }
}

/** Step, prey, predators, mean grass in a cell, and the mean of every gene of the prey. */
function numbersOf(sim) {
  const s = sim.state;
  if (s.orbs) { // step, prey, orbs, how many they killed so far, and the mean of every gene
    const n = s.ident.length;
    // Of a brain, what it does is told instead of its weights.
    const told = sim.shown ? s.ident.map((_, i) => sim.shown(s.genes.map((g) => g[i]))) : null;
    const columns = told ? sim.shown(s.genes.map(() => 0)).map((_, k) => told.map((t) => t[k])) : s.genes;
    return [s.step, n, s.orbs.length, s.orbs.reduce((sum, orb) => sum + orb[3], 0), ...columns.map((g) => round(g.reduce((a, b) => a + b, 0) / Math.max(1, n), 4))];
  }
  if (sim.shown) { // Experiment 014: what the brains of the prey do, and then those of the predators
    const told = s.ident.map((_, i) => sim.shown(s.genes.map((g) => g[i]))), counts = [0, 1].map((k) => told.filter((t) => t[0] === k).length);
    const mean = (k, column) => round(told.reduce((sum, t) => sum + (t[0] === k ? t[column] : 0), 0) / Math.max(1, counts[k]), 4);
    return [s.step, ...counts, round(s.food[0].reduce((a, b) => a + b, 0) / s.food[0].length, 4), ...[1, 2, 3].map((c) => mean(0, c)), ...[1, 2, 3, 4, 5, 6, 7].map((c) => mean(1, c))];
  }
  const predators = s.genes[0].filter((kind) => kind).length, [grass] = s.food;
  const prey = s.ident.length - predators, [kind, ...genes] = s.genes; // those of predators are left out
  const means = genes.map((g) => round(g.reduce((sum, v, i) => sum + (kind[i] ? 0 : v), 0) / Math.max(1, prey), 4));
  return [s.step, prey, predators, round(grass.reduce((a, b) => a + b, 0) / grass.length, 4), ...means];
}

function frameOf(sim, eaten) {
  const s = sim.state;
  if (sim.config.world.size > LARGE) return compactFrame(s, eaten);
  const none = s.food.map(() => 0), meals = s.ident.map((id) => eaten?.get(id) ?? none);
  return {
    step: s.step, id: s.ident.slice(), x: s.x.slice(), y: s.y.slice(), energy: s.energy.slice(),
    eaten: s.food.map((_, k) => meals.map((m) => m[k])), food: s.food.map((f) => Float32Array.from(f)),
    ...(s.digesting && { digesting: s.digesting.slice() }),
    ...(s.reserve && { reserve: s.reserve.slice(), boosted: s.boosted.slice(), pause: s.pause.slice() }),
    ...(s.orbs && { orbs: s.orbs.map((orb) => orb.slice(0, 2)) }),
  };
}

/** The same, for worlds of tens of thousands: numbers side by side instead of lists. */
function compactFrame(s, eaten) {
  return {
    step: s.step, id: Float64Array.from(s.ident), x: Float32Array.from(s.x), y: Float32Array.from(s.y), energy: Float32Array.from(s.energy),
    eaten: s.food.map((_, k) => Float32Array.from(s.ident, (id) => eaten?.get(id)?.[k] ?? 0)), food: s.food.map((f) => Float32Array.from(f)),
    ...(s.digesting && { digesting: Int32Array.from(s.digesting) }),
    ...(s.reserve && { reserve: Float32Array.from(s.reserve), boosted: Int32Array.from(s.boosted), pause: Int32Array.from(s.pause) }),
    ...(s.orbs && { orbs: s.orbs.map((orb) => orb.slice(0, 2)) }),
  };
}

const worlds = new Map(); // the latest ones used

/** Up to FRAMES frames after the one at `start`. `gone` says whether anyone still waits. */
export function record(config, start, stride, gone = () => false) {
  const key = JSON.stringify(config), world = worlds.get(key) ?? new Recorded(config);
  worlds.delete(key);
  worlds.set(key, world);
  for (const old of worlds.keys()) if (worlds.size > WORLDS) worlds.delete(old);
  let last = performance.now();
  return world.record(start, stride, () => {
    if (performance.now() - last < PAUSE) return undefined;
    return new Promise((done, stop) => setTimeout(() => {
      last = performance.now();
      if (gone()) stop(new Abandoned("nobody waits for this recording")); else done();
    }));
  });
}
