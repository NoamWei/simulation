// The engine of alife/engine, written again for a browser, so that a phone can compute a world
// by itself. The rules, the order of the phases and every random draw are the same. A test runs
// both and compares them (tests/test_phone.py). A model that is added there and not here is
// simply not offered on the phone.
//
// Neutral markers are left out: no rule reads them, and leaving them out shifts no other draw.

import { BOOST_WEIGHTS, RIVALS, WEIGHTS, boostHabits, habits, respond, respondBoost, rivalHabits, think } from "./brain.js";

// --- Random numbers: Philox4x32-10, a function of seed, stream, step and creature ---------------

const INIT_POSITION = 0, INIT_ENERGY = 1, MOVE = 2, DEATH = 3, MUTATION_Q = 4, MUTATION_Q_OCCURS = 6;
const MUTATION_SIZE = 8, MUTATION_SIZE_OCCURS = 9, MUTATION_SPEED = 12, MUTATION_SPEED_OCCURS = 13;
const FOOD_ARRIVES = 16, EATING_ORDER = 17, HUNT = 18;
const FALSE_SIGHT = 19, INIT_GENE = 20, MUTATION_CALL = 24, MUTATION_CALL_OCCURS = 28, MIGRATES = 40, ATTACK = 41;
const ORB_APPEARS = 42, ORB_HEADS = 43, ORB_TURNS = 44, BIRTH = 45, ORB_REVERSES = 50, FIGHT = 51;
const INIT_WEIGHT = 1000, MUTATION_WEIGHT = 2000, MUTATION_WEIGHT_OCCURS = 3000;

/** The upper 32 bits of a product of two 32-bit numbers. */
function high(a, b) {
  const al = a & 0xffff, ah = a >>> 16, bl = b & 0xffff, bh = b >>> 16;
  const low = al * bl, middle = ah * bl + (low >>> 16), other = al * bh + (middle & 0xffff);
  return ah * bh + (middle >>> 16) + (other >>> 16);
}

const UNIT = 2 ** -53, TWO32 = 2 ** 32;
let U = 0, V = 0; // the pair drawn last: two independent uniforms in [0, 1)

function draw(seed, stream, step, ident) {
  let c0 = ident >>> 0, c1 = Math.floor(ident / TWO32) >>> 0, c2 = step >>> 0, c3 = stream;
  let k0 = seed >>> 0, k1 = Math.floor(seed / TWO32) >>> 0;
  for (let round = 0; round < 10; round++) {
    const h0 = high(0xd2511f53, c0), l0 = Math.imul(0xd2511f53, c0) >>> 0;
    const h1 = high(0xcd9e8d57, c2), l1 = Math.imul(0xcd9e8d57, c2) >>> 0;
    c0 = (h1 ^ c1 ^ k0) >>> 0;
    c1 = l1;
    c2 = (h0 ^ c3 ^ k1) >>> 0;
    c3 = l0;
    k0 = (k0 + 0x9e3779b9) >>> 0;
    k1 = (k1 + 0xbb67ae85) >>> 0;
  }
  U = (c0 * 2097152 + (c1 >>> 11)) * UNIT;
  V = (c2 * 2097152 + (c3 >>> 11)) * UNIT;
}

function uniform(seed, stream, step, ident) {
  draw(seed, stream, step, ident);
  return U;
}

function normal(seed, stream, step, ident) { // leaves the pair in U and V
  draw(seed, stream, step, ident);
  const radius = Math.sqrt(-2 * Math.log(1 - U)), angle = 2 * Math.PI * V;
  U = radius * Math.cos(angle);
  V = radius * Math.sin(angle);
  return U;
}

// --- Shared rules -------------------------------------------------------------------------------

function wrap(value, size) {
  value %= size;
  if (value < 0) value += size;
  return value >= size ? 0 : value; // a tiny negative value can round up to exactly `size`
}

function reflect(value) {
  while (value < 0 || value > 1) value = value < 0 ? -value : 2 - value;
  return value;
}

const COLUMNS = ["ident", "parent", "born", "x", "y", "energy"];

class World {
  static FOODS = 1;
  static COLUMNS = COLUMNS;
  static ROOM = 1; // for how many more creatures than usual a page has room

  constructor(config, state = null) {
    this.config = config;
    const size = config.world.size, res = config.resources;
    this.wave = Array.from({ length: res ? size : 0 }, (_, i) =>
      res.spatial_amplitude * Math.sin(2 * Math.PI * res.spatial_waves * (i + 0.5) / size));
    this.state = state ?? this.founders();
  }

  copy() { // of the state
    const s = this.state, { COLUMNS } = this.constructor;
    return { ...s, ...Object.fromEntries(COLUMNS.map((c) => [c, s[c].slice()])), genes: s.genes.map((g) => g.slice()), food: s.food.map((f) => f.slice()), ...(s.orbs && { orbs: s.orbs.map((o) => o.slice()) }) };
  }

  capacity(step) { // of every food, by x
    const res = this.config.resources;
    const time = res.temporal_amplitude * Math.sin(2 * Math.PI * step / res.temporal_period);
    return [1, -1].slice(0, this.constructor.FOODS).map((sign) => this.wave.map((w) => res.capacity * (1 + sign * (w + time))));
  }

  founders() {
    const { world: { size }, population: pop, resources: res, seed } = this.config, n = pop.initial_count;
    const genome = this.founderGenome();
    const s = { step: 0, next: n, genes: genome.map((g) => new Array(n).fill(g)) };
    for (const c of COLUMNS) s[c] = new Array(n).fill(0);
    s.parent.fill(-1);
    const low = pop.initial_energy_low, span = pop.initial_energy_high - low, threshold = this.threshold(genome);
    for (let i = 0; i < n; i++) {
      s.ident[i] = i;
      draw(seed, INIT_POSITION, 0, i);
      s.x[i] = U * size;
      s.y[i] = V * size;
      s.energy[i] = threshold * (low + span * uniform(seed, INIT_ENERGY, 0, i));
    }
    s.food = this.capacity(0).map((byX) => Float64Array.from({ length: size * size }, (_, c) => res.initial_fraction * byX[Math.floor(c / size)]));
    return s;
  }

  /** One step. Returns what each creature ate, by food, and the births and deaths. */
  step() {
    const s = this.state, now = s.step + 1;
    this.move(now);
    const eaten = this.consume(now);
    this.metabolize(eaten);
    const deaths = this.die(now);
    const births = this.reproduce(now);
    this.regrow(now);
    s.step = now;
    return { step: now, eaten, births, deaths };
  }

  scatter(now) { // the control in which everyone lands anywhere
    const s = this.state, { seed, world: { size } } = this.config;
    for (let i = 0; i < s.ident.length; i++) {
      draw(seed, MOVE, now, s.ident[i]);
      s.x[i] = wrap(U * size, size);
      s.y[i] = wrap(V * size, size);
    }
  }

  walk(now, length) {
    const s = this.state, { seed, world: { size } } = this.config;
    for (let i = 0; i < s.ident.length; i++) {
      normal(seed, MOVE, now, s.ident[i]);
      s.x[i] = wrap(s.x[i] + length(i) * U, size);
      s.y[i] = wrap(s.y[i] + length(i) * V, size);
    }
  }

  deathProbability() { return this.config.mortality.background; }

  die(now) {
    const s = this.state, probability = this.deathProbability(), deaths = [];
    const columns = [...this.constructor.COLUMNS.map((c) => s[c]), ...s.genes];
    let kept = 0;
    for (let i = 0; i < s.ident.length; i++) {
      const starved = s.energy[i] <= 0;
      if (starved || uniform(this.config.seed, DEATH, now, s.ident[i]) < probability) {
        deaths.push({ id: s.ident[i], step: now, starved: starved && !this.caught?.[i], caught: !!this.caught?.[i] && !this.lost?.[i], fought: !!this.lost?.[i], age: now - s.born[i], x: s.x[i], y: s.y[i] });
      } else {
        if (kept !== i) for (const column of columns) column[kept] = column[i];
        kept++;
      }
    }
    for (const column of columns) column.length = kept;
    return deaths;
  }

  reproduce(now) {
    const s = this.state, births = [], adults = s.ident.length;
    for (let i = 0; i < adults; i++) {
      const genome = s.genes.map((g) => g[i]);
      if (!(s.energy[i] >= this.threshold(genome)) || s.pause?.[i] > 0) continue;
      s.energy[i] = (s.energy[i] - this.birthCost(genome)) / 2;
      const ident = s.next++, child = this.inherit(genome, ident, now);
      const newborn = { ident, parent: s.ident[i], born: now, x: s.x[i], y: s.y[i], energy: s.energy[i] };
      for (const c of this.constructor.COLUMNS) s[c].push(newborn[c] ?? (this.constructor.FROM_PARENT?.includes(c) ? s[c][i] : 0));
      child.forEach((v, k) => s.genes[k].push(v));
      births.push({ id: ident, parent: s.ident[i], born: now, genes: child });
    }
    return births;
  }

  regrow(now) {
    const decay = Math.exp(-this.config.resources.regrowth), size = this.config.world.size, s = this.state;
    this.capacity(now).forEach((byX, k) => {
      const food = s.food[k];
      for (let cx = 0, c = 0; cx < size; cx++) for (let cy = 0; cy < size; cy++, c++) food[c] = byX[cx] - (byX[cx] - food[c]) * decay;
    });
  }
}

// --- Experiment 001: two foods, one gene --------------------------------------------------------

class FoodSpecialization extends World {
  static FOODS = 2;

  founderGenome() { return [this.config.population.initial_q]; }
  threshold() { return this.config.reproduction.threshold; }
  birthCost() { return this.config.reproduction.cost; }
  upkeep() { return this.config.metabolism.maintenance_cost + this.config.metabolism.movement_cost; }

  move(now) {
    const { mode, step_std: std } = this.config.movement;
    if (mode === "local") this.walk(now, () => std); else this.scatter(now);
  }

  deathProbability() {
    const { mortality, competition, world } = this.config;
    return competition.mode === "none" ? mortality.background + competition.crowding_mortality * (this.state.ident.length / world.size ** 2) : mortality.background;
  }

  consume() {
    const s = this.state, { world: { size }, metabolism: met, competition } = this.config, n = s.ident.length;
    const able = (share) => (met.tradeoff_exponent === 1 ? share : share ** met.tradeoff_exponent);
    const rates = [new Array(n), new Array(n)];
    for (let i = 0; i < n; i++) {
      rates[0][i] = met.uptake_rate * able(s.genes[0][i]);
      rates[1][i] = met.uptake_rate * able(1 - s.genes[0][i]);
    }
    if (competition.mode === "none") return rates.map((rate) => rate.map((r) => competition.food_level * r));
    return rates.map((rate, k) => {
      const demand = new Float64Array(size * size), food = s.food[k];
      for (let i = 0; i < n; i++) demand[Math.floor(s.x[i]) * size + Math.floor(s.y[i])] += rate[i];
      const perRate = demand.map((d, c) => {
        if (d <= 0) return 0;
        const level = food[c];
        food[c] = level * Math.exp(-d);
        return level * -Math.expm1(-d) / d;
      });
      return rate.map((r, i) => r * perRate[Math.floor(s.x[i]) * size + Math.floor(s.y[i])]);
    });
  }

  metabolize([a, b]) {
    const s = this.state, cost = this.upkeep(), { efficiency } = this.config.metabolism;
    for (let i = 0; i < s.ident.length; i++) s.energy[i] += efficiency * (a[i] + b[i]) - cost;
  }

  inherit([q], ident, now) {
    const { seed, mutation: { probability, std } } = this.config;
    if (uniform(seed, MUTATION_Q_OCCURS, now, ident) < probability) q = reflect(q + std * normal(seed, MUTATION_Q, now, ident));
    return [q];
  }
}

// --- Experiment 002: size and speed, each with a price ------------------------------------------

class SizeSpeed extends World {
  founderGenome() { return [this.config.population.initial_size, this.config.population.initial_speed]; }
  threshold([size]) { return this.config.reproduction.threshold * size; }
  birthCost([size]) { return this.config.reproduction.cost * size; }

  bodyCost(size) { return this.config.metabolism.size_cost * size; }
  upkeep([size, speed]) {
    const met = this.config.metabolism;
    return met.base_cost + this.bodyCost(size) + met.speed_cost * size ** met.speed_cost_size_exponent * (speed * speed);
  }

  move(now) {
    const speed = this.state.genes[1];
    if (this.config.movement.mode === "local") this.walk(now, (i) => speed[i]); else this.scatter(now);
  }

  consume() {
    const s = this.state, { world: { size }, metabolism: met, competition: { contest_exponent: contest } } = this.config;
    const food = s.food[0], n = s.ident.length, weight = new Array(n), sizes = s.genes[0];
    const demand = new Float64Array(size * size), weights = new Float64Array(size * size);
    const cell = (i) => Math.floor(s.x[i]) * size + Math.floor(s.y[i]);
    for (let i = 0; i < n; i++) {
      const rate = met.uptake_rate * sizes[i] ** met.uptake_exponent;
      weight[i] = rate * sizes[i] ** contest;
      demand[cell(i)] += rate;
      weights[cell(i)] += weight[i];
    }
    const gone = demand.map((d, c) => (d > 0 ? food[c] * -Math.expm1(-d) : 0));
    const eaten = weight.map((w, i) => gone[cell(i)] * (w / weights[cell(i)]));
    demand.forEach((d, c) => { if (d > 0) food[c] *= Math.exp(-d); });
    return [eaten];
  }

  metabolize([eaten]) {
    const s = this.state, { efficiency } = this.config.metabolism, [size, speed] = s.genes;
    for (let i = 0; i < s.ident.length; i++) s.energy[i] += efficiency * eaten[i] - this.upkeep([size[i], speed[i]]);
  }

  inherit([size, speed], ident, now) {
    const { seed, mutation: mut } = this.config;
    if (uniform(seed, MUTATION_SIZE_OCCURS, now, ident) < mut.probability) size *= Math.exp(mut.size_std * normal(seed, MUTATION_SIZE, now, ident));
    if (uniform(seed, MUTATION_SPEED_OCCURS, now, ident) < mut.probability) speed *= Math.exp(mut.speed_std * normal(seed, MUTATION_SPEED, now, ident));
    return [size, speed];
  }
}

// --- Experiment 003: a joint price --------------------------------------------------------------

class MovingBody extends SizeSpeed {
  bodyCost(size) { return this.config.metabolism.size_cost * size ** this.config.metabolism.size_cost_exponent; }
}

// --- Experiment 004: a body takes up room -------------------------------------------------------

const overlap = (cell, low, high) => Math.max(0, Math.min(high, cell + 1) - Math.max(low, cell));

class WideBody extends MovingBody {
  width(size) { return size ** (this.config.metabolism.uptake_exponent / 2); }
  tie(genome) { // where width times speed is fixed, size decides speed
    const fixed = this.config.movement.width_times_speed;
    return fixed > 0 ? [genome[0], fixed / this.width(genome[0])] : genome;
  }
  founderGenome() { return this.tie(super.founderGenome()); }
  body(size) { return size ** this.config.reproduction.size_exponent; }
  threshold([size]) { return this.config.reproduction.threshold * this.body(size); }
  birthCost([size]) { return this.config.reproduction.cost * this.body(size); }

  inherit(genome, ident, now) {
    const child = super.inherit(genome, ident, now), largest = this.config.mutation.largest_size;
    if (largest > 0) child[0] = Math.min(child[0], largest);
    return this.tie(child);
  }

  /** Calls visit(cell, rate) for every cell under creature i. */
  covered(i, visit) {
    const s = this.state, { world: { size: world }, metabolism: met } = this.config;
    const half = Math.min(this.width(s.genes[0][i]), world) / 2;
    const left = s.x[i] - half, right = s.x[i] + half, low = s.y[i] - half, high = s.y[i] + half;
    for (let a = Math.floor(left); a <= Math.floor(right); a++) {
      const across = overlap(a, left, right), row = ((a % world) + world) % world * world;
      for (let b = Math.floor(low); b <= Math.floor(high); b++) {
        const rate = met.uptake_rate * across * overlap(b, low, high);
        if (rate > 0) visit(row + ((b % world) + world) % world, rate);
      }
    }
  }

  consume(now) {
    const { competition: { sharing }, seed } = this.config, s = this.state, n = s.ident.length;
    if (sharing === "area") return this.consumeTogether();
    const order = Array.from({ length: n }, (_, i) => i); // the oldest first
    if (sharing === "newest_first") order.reverse();
    if (sharing === "random_order") {
      const keys = s.ident.map((ident) => uniform(seed, EATING_ORDER, now, ident));
      order.sort((a, b) => keys[a] - keys[b]);
    }
    const food = s.food[0], eaten = new Array(n).fill(0);
    for (const i of order) this.covered(i, (cell, rate) => {
      const taken = food[cell] * -Math.expm1(-rate);
      food[cell] -= taken;
      eaten[i] += taken;
    });
    return [eaten];
  }

  consumeTogether() {
    const s = this.state, { world: { size }, competition: { contest_exponent: contest } } = this.config, n = s.ident.length;
    const demand = new Float64Array(size * size), weights = new Float64Array(size * size), eaten = new Array(n).fill(0);
    const strength = s.genes[0].map((v) => v ** contest), food = s.food[0];
    for (let i = 0; i < n; i++) this.covered(i, (cell, rate) => { demand[cell] += rate; weights[cell] += rate * strength[i]; });
    const gone = demand.map((d, c) => (d > 0 ? food[c] * -Math.expm1(-d) : 0));
    for (let i = 0; i < n; i++) this.covered(i, (cell, rate) => { eaten[i] += gone[cell] * (rate * strength[i] / weights[cell]); });
    demand.forEach((d, c) => { if (d > 0) food[c] *= Math.exp(-d); });
    return [eaten];
  }

  regrow(now) {
    const { resources: res, world: { size }, seed } = this.config;
    if (res.arrival === "steady") return super.regrow(now);
    const probability = -Math.expm1(-res.regrowth), food = this.state.food[0], [byX] = this.capacity(now);
    for (let c = 0; c < size * size; c++) if (uniform(seed, FOOD_ARRIVES, now, c) < probability) food[c] = byX[Math.floor(c / size)];
  }
}

// --- Experiment 005: grass, prey and predators --------------------------------------------------

const PREY = 0, PREDATOR = 1;

class PredatorPrey extends World {
  static COLUMNS = [...COLUMNS, "digesting"];
  static ROOM = 1.5;

  founderGenome() { return [PREY]; }
  founders() {
    const pop = this.config.population, prey = Math.trunc(pop.initial_prey);
    pop.initial_count = prey + Math.trunc(pop.initial_predators);
    const s = super.founders(), ratio = this.threshold([PREDATOR]) / this.threshold([PREY]);
    for (let i = prey; i < pop.initial_count; i++) {
      s.genes[0][i] = PREDATOR;
      s.energy[i] *= ratio;
    }
    s.digesting = new Array(pop.initial_count).fill(0);
    return s;
  }

  threshold([kind]) { return kind === PREY ? this.config.reproduction.threshold : this.config.predator.threshold; }
  birthCost([kind]) { return kind === PREY ? this.config.reproduction.cost : this.config.predator.birth_cost; }
  upkeep([kind]) { return kind === PREY ? this.config.metabolism.upkeep : this.config.predator.upkeep; }

  cell(i) { return Math.floor(this.state.x[i]) * this.config.world.size + Math.floor(this.state.y[i]); }

  move(now) {
    const { mode, prey_step: prey, predator_step: predator } = this.config.movement, [kind] = this.state.genes;
    if (mode === "local") this.walk(now, (i) => (kind[i] === PREY ? prey : predator)); else this.scatter(now);
  }

  consume() { // the prey
    const s = this.state, [kind] = s.genes, [food] = s.food, rate = this.config.metabolism.uptake_rate;
    const demand = new Float64Array(food.length);
    kind.forEach((k, i) => { if (k === PREY) demand[this.cell(i)] += rate; });
    const gone = demand.map((d, c) => (d > 0 ? food[c] * -Math.expm1(-d) : 0));
    const eaten = kind.map((k, i) => (k === PREY ? gone[this.cell(i)] * (rate / demand[this.cell(i)]) : 0));
    demand.forEach((d, c) => { if (d > 0) food[c] *= Math.exp(-d); });
    return [eaten];
  }

  /** Which prey each predator took, or -1. All hunt at the same moment. */
  hunt(now) {
    const s = this.state, [kind] = s.genes, { seed, predator } = this.config, here = new Map();
    kind.forEach((k, i) => {
      if (k !== PREY) return;
      const cell = this.cell(i);
      if (here.has(cell)) here.get(cell).push(i); else here.set(cell, [i]);
    });
    return kind.map((k, i) => {
      const prey = k === PREY || s.digesting[i] > 0 ? undefined : here.get(this.cell(i));
      if (!prey) return -1;
      draw(seed, HUNT, now, s.ident[i]);
      return U < 1 - (1 - predator.catch_probability) ** prey.length ? prey[Math.floor(V * prey.length)] : -1;
    });
  }

  metabolize([eaten]) {
    const s = this.state, { metabolism, predator } = this.config, n = s.ident.length;
    for (let i = 0; i < n; i++) s.energy[i] += metabolism.efficiency * eaten[i];
    const target = this.hunt(s.step + 1), takers = new Array(n).fill(0);
    for (const prey of target) if (prey >= 0) takers[prey]++;
    for (let i = 0; i < n; i++) {
      s.digesting[i] = Math.max(s.digesting[i] - 1, 0);
      if (target[i] < 0) continue;
      s.digesting[i] = Math.trunc(predator.digestion);
      s.energy[i] += predator.efficiency * s.energy[target[i]] / takers[target[i]];
    }
    this.caught = takers.map((count) => count > 0);
    for (let i = 0; i < n; i++) s.energy[i] = this.caught[i] ? 0 : s.energy[i] - this.upkeep([s.genes[0][i]]);
  }

  inherit(genome) { return genome; } // nothing evolves here
}

/** The given creatures by cell, and the cells within `reach` cells of a creature. The edges of a
    square of `block` cells are joined. */
function neighbourhood(world, chosen, reach, block) {
  const { x, y } = world.state, { size } = world.config.world, here = new Map(), r = Math.ceil(reach);
  for (const i of chosen) {
    const cell = world.cell(i);
    if (here.has(cell)) here.get(cell).push(i); else here.set(cell, [i]);
  }
  const near = 2 * r + 1 >= block ? Array.from({ length: block }, (_, k) => k) : Array.from({ length: 2 * r + 1 }, (_, k) => k - r);
  const short = (d) => (d > block / 2 ? d - block : d < -block / 2 ? d + block : d); // the edges are joined
  return (i, visit) => {
    const cx = Math.floor(x[i]), cy = Math.floor(y[i]);
    const left = Math.floor(cx / block) * block, low = Math.floor(cy / block) * block;
    for (const a of near) for (const b of near) {
      const members = here.get((left + (cx - left + a + block) % block) * size + low + (cy - low + b + block) % block);
      if (members) for (const m of members) {
        const dx = short(x[m] - x[i]), dy = short(y[m] - y[i]), square = dx * dx + dy * dy;
        if (square <= reach * reach) visit(m, dx, dy, square);
      }
    }
  };
}

// --- Experiment 006: prey that call ---------------------------------------------------------------

const GENES_006 = [[1, 0], [2, 0], [3, -1]]; // alarm, calm, response: place in the genome, lowest value

class Calls extends PredatorPrey {
  get evolving() { return GENES_006; }
  founderGenome() {
    const pop = this.config.population;
    return [PREY, pop.initial_alarm, pop.initial_calm, pop.initial_response];
  }
  founders() {
    const s = super.founders(), { seed, population: pop } = this.config, variety = pop.initial_variety;
    for (let i = 0; i < s.ident.length; i++) this.evolving.forEach(([gene, low], k) => {
      s.genes[gene][i] = s.genes[0][i] === PREY
        ? (1 - variety) * s.genes[gene][i] + variety * (low + (1 - low) * uniform(seed, INIT_GENE + k, 0, i)) : 0;
    });
    return s;
  }

  block() { return this.config.world.size; } // the edges of a square of so many cells are joined

  neighbourhood(chosen, reach) { return neighbourhood(this, chosen, reach, this.block()); }

  move(now) {
    const s = this.state, [kind, alarm, calm, response] = s.genes, n = kind.length;
    const { seed, communication: com, movement } = this.config;
    const all = Array.from(kind.keys()), prey = all.filter((i) => kind[i] === PREY);
    const predators = this.neighbourhood(all.filter((i) => kind[i] !== PREY), com.sight);
    const sees = new Array(n).fill(false);
    for (const i of prey) predators(i, () => { sees[i] = true; });
    if (com.sees === "random" && prey.length) {
      const share = sees.filter((v) => v).length / prey.length;
      for (const i of prey) sees[i] = uniform(seed, FALSE_SIGHT, now, s.ident[i]) < share;
    }
    const loudness = this.loudness = kind.map((k, i) => (k !== PREY ? 0 : sees[i] ? alarm[i] : calm[i]));
    const calls = this.neighbourhood(prey.filter((i) => loudness[i] > 0), com.hearing);
    const driftX = new Array(n).fill(0), driftY = new Array(n).fill(0);
    if (com.reaction_step > 0) for (const i of prey) {
      let px = 0, py = 0;
      calls(i, (m, dx, dy, square) => {
        if (m === i || square === 0) return; // a newborn stands exactly on its parent
        const distance = Math.sqrt(square);
        px += loudness[m] * dx / distance;
        py += loudness[m] * dy / distance;
      });
      const length = Math.sqrt(px * px + py * py), scale = com.reaction_step * response[i];
      driftX[i] = scale * (px / (1 + length));
      driftY[i] = scale * (py / (1 + length));
    }
    for (let i = 0; i < n; i++) {
      const step = kind[i] === PREY ? movement.prey_step : movement.predator_step;
      normal(seed, MOVE, now, s.ident[i]);
      this.travel(i, step * U + driftX[i], step * V + driftY[i], now);
    }
  }

  travel(i, dx, dy) {
    const s = this.state, { size } = this.config.world;
    s.x[i] = wrap(s.x[i] + dx, size);
    s.y[i] = wrap(s.y[i] + dy, size);
  }

  metabolize(eaten) { // paid before the hunt, so a predator gets what is left
    const { energy } = this.state, { cost } = this.config.communication;
    this.loudness.forEach((v, i) => { energy[i] -= cost * v; });
    super.metabolize(eaten);
    const { rate } = this.config.sharing, [kind] = this.state.genes, total = new Map(), count = new Map();
    if (!(rate > 0)) return;
    // Among those that the predators left, after all have paid.
    const prey = Array.from(kind.keys()).filter((i) => kind[i] === PREY && !this.caught[i]);
    for (const i of prey) {
      const cell = this.cell(i);
      total.set(cell, (total.get(cell) ?? 0) + energy[i]);
      count.set(cell, (count.get(cell) ?? 0) + 1);
    }
    for (const i of prey) energy[i] += rate * (total.get(this.cell(i)) / count.get(this.cell(i)) - energy[i]);
  }

  inherit(genome, ident, now) {
    if (genome[0] !== PREY) return genome;
    const { seed, mutation: { probability, std } } = this.config, child = genome.slice();
    this.evolving.forEach(([gene, low], k) => {
      let unit = (genome[gene] - low) / (1 - low);
      if (uniform(seed, MUTATION_CALL_OCCURS + k, now, ident) < probability) unit = reflect(unit + std * normal(seed, MUTATION_CALL + k, now, ident));
      child[gene] = low + (1 - low) * unit;
    });
    return child;
  }
}

// --- Experiment 007: islands ---------------------------------------------------------------------

class Islands extends Calls {
  block() { return this.config.world.size / this.config.world.islands_across; }

  travel(i, dx, dy, now) {
    const s = this.state, { seed, world: { islands_across: across }, movement: { migration } } = this.config, block = this.block();
    let a = Math.floor(s.x[i] / block), b = Math.floor(s.y[i] / block);
    const u = wrap(s.x[i] - a * block + dx, block), v = wrap(s.y[i] - b * block + dy, block);
    draw(seed, MIGRATES, now, s.ident[i]);
    if (across > 1 && U < migration) {
      const islands = across * across, to = (a * across + b + 1 + Math.floor(V * (islands - 1))) % islands;
      a = Math.floor(to / across);
      b = to % across;
    }
    const within = (island, place) => (island * block + place < (island + 1) * block ? island * block + place : island * block);
    s.x[i] = within(a, u);
    s.y[i] = within(b, v);
  }
}

// --- Experiment 008: prey that attack together -----------------------------------------------------

class Mob extends Calls {
  get evolving() { return [...GENES_006, [4, 0]]; }
  founderGenome() { return [...super.founderGenome(), this.config.population.initial_attack]; }

  metabolize(eaten) {
    const s = this.state, [kind, , , , courage] = s.genes, { seed, attack } = this.config, here = new Map();
    kind.forEach((k, i) => {
      if (k === PREY) return;
      const cell = this.cell(i);
      if (here.has(cell)) here.get(cell).push(i); else here.set(cell, [i]);
    });
    const attackers = new Array(kind.length).fill(0);
    kind.forEach((k, i) => {
      const predators = k === PREY && s.energy[i] > attack.cost ? here.get(this.cell(i)) : undefined;
      if (!predators) return;
      draw(seed, ATTACK, s.step + 1, s.ident[i]);
      if (!(U < courage[i])) return;
      attackers[predators[Math.floor(V * predators.length)]]++;
      s.energy[i] -= attack.cost;
    });
    // The step that begins now is counted too.
    attackers.forEach((count, i) => { if (count >= attack.needed) s.digesting[i] = Math.max(s.digesting[i], Math.trunc(attack.rest) + 1); });
    super.metabolize(eaten);
  }
}

// --- Experiment 009: predators and prey that see each other ----------------------------------------

class Chase extends PredatorPrey {
  static ROOM = 10; // for its large worlds

  founders() {
    const s = super.founders(), { world: { size }, population: { predators_side: side } } = this.config;
    if (side > 0) for (let i = 0; i < s.ident.length; i++) if (s.genes[0][i] === PREDATOR) {
      s.x[i] *= side / size;
      s.y[i] *= side / size;
    }
    return s;
  }

  /** Which of `viewed` is nearest to each of `viewers`, and the way there. Of equals, the oldest.
      Closest cells come first, so that a crowded world is quick to search. */
  nearest(viewers, viewed, reach, seen) {
    if (!(reach > 0) || !viewers.length || !viewed.length) return;
    const { x, y, ident } = this.state, { size } = this.config.world, r = Math.ceil(reach);
    const first = new Int32Array(size * size + 1), members = new Int32Array(viewed.length), cells = [];
    for (const i of viewed) first[this.cell(i) + 1]++;
    for (let c = 0; c < size * size; c++) first[c + 1] += first[c];
    const filled = first.slice();
    for (const i of viewed) members[filled[this.cell(i)]++] = i;
    const short = (d) => (d > size / 2 ? d - size : d < -size / 2 ? d + size : d); // the edges are joined
    const near = 2 * r + 1 >= size ? Array.from({ length: size }, (_, k) => k) : Array.from({ length: 2 * r + 1 }, (_, k) => k - r);
    for (const a of near) for (const b of near) cells.push([Math.max(Math.abs(short(a)), Math.abs(short(b))), a, b]);
    cells.sort((one, other) => one[0] - other[0]);
    const rings = Int32Array.from(cells, (c) => c[0]), across = Int32Array.from(cells, (c) => c[1] + size), up = Int32Array.from(cells, (c) => c[2] + size);
    for (const i of viewers) {
      const cx = Math.floor(x[i]), cy = Math.floor(y[i]);
      let best = reach * reach, m = -1, wx = 0, wy = 0;
      for (let c = 0; c < rings.length; c++) {
        if (rings[c] > 1 && best < (rings[c] - 1) ** 2) break; // the others are at least ring - 1 cells away
        const cell = ((cx + across[c]) % size) * size + (cy + up[c]) % size;
        for (let k = first[cell]; k < first[cell + 1]; k++) {
          if (members[k] === i) continue; // nobody sees itself, where viewers and viewed are of one kind
          const other = members[k], dx = short(x[other] - x[i]), dy = short(y[other] - y[i]), square = dx * dx + dy * dy;
          if (square < best || (square === best && (m < 0 || ident[other] < ident[m]))) { best = square; m = other; wx = dx; wy = dy; }
        }
      }
      if (m >= 0) seen[i] = { who: m, dx: wx, dy: wy };
    }
  }

  move(now) {
    const { sight, movement, seed, world: { size } } = this.config;
    if ((sight.predator === 0 && sight.prey === 0) || now < sight.opens_at) { super.move(now); return; }
    const s = this.state, [kind] = s.genes, all = Array.from(kind.keys()), seen = new Array(kind.length).fill(null);
    const prey = all.filter((i) => kind[i] === PREY), predators = all.filter((i) => kind[i] !== PREY);
    this.nearest(predators.filter((i) => s.digesting[i] === 0), prey, sight.predator, seen);
    this.nearest(prey, predators, sight.prey, seen);
    for (const i of all) {
      const step = kind[i] === PREY ? movement.prey_step : movement.predator_step, way = seen[i];
      normal(seed, MOVE, now, s.ident[i]);
      let dx = step * U, dy = step * V;
      if (way) { // sight turns the step and never makes it longer
        const length = Math.sqrt(dx * dx + dy * dy), distance = Math.sqrt(way.dx * way.dx + way.dy * way.dy);
        if (kind[i] !== PREY) {
          const part = distance > length ? length / distance : 1;
          dx = part * way.dx;
          dy = part * way.dy;
        } else if (distance > 0) {
          dx = -length * (way.dx / distance);
          dy = -length * (way.dy / distance);
        }
      }
      s.x[i] = wrap(s.x[i] + dx, size);
      s.y[i] = wrap(s.y[i] + dy, size);
    }
  }
}

// --- Experiment 010: orbs that kill what they touch ------------------------------------------------

class Orbs extends World {
  static FOODS = 0;
  static ROOM = 1.5;

  threshold() { return 1; }
  upkeep() { return 0; }
  short(d) { const { size } = this.config.world; return d > size / 2 ? d - size : d < -size / 2 ? d + size : d; }

  /** The genes of the first prey, one list for each gene. */
  founderGenes(n) {
    const { population: pop, seed } = this.config, variety = pop.initial_variety;
    return [pop.initial_away, pop.initial_side].map((value, k) =>
      Array.from({ length: n }, (_, i) => (1 - variety) * value + variety * (-1 + 2 * uniform(seed, INIT_GENE + k, 0, i))));
  }

  founders() {
    const { world: { size }, population: pop, orbs, seed } = this.config, n = Math.trunc(pop.initial_count);
    const s = { step: 0, next: n, food: [], genes: this.founderGenes(n), orbs: this.appear(0, Math.trunc(orbs.count), 0) };
    for (const c of COLUMNS) s[c] = new Array(n).fill(0);
    s.parent.fill(-1);
    s.energy.fill(1); // there is none here: 1 means alive
    for (let i = 0; i < n; i++) {
      s.ident[i] = i;
      draw(seed, INIT_POSITION, 0, i);
      s.x[i] = U * size;
      s.y[i] = V * size;
    }
    return s;
  }

  /** Each orb is x, y, heading, and how many it killed. */
  appear(first, count, now) {
    const { world: { size }, seed } = this.config;
    return Array.from({ length: count }, (_, k) => {
      draw(seed, ORB_APPEARS, now, first + k);
      const x = U * size, y = V * size;
      return [x, y, 2 * Math.PI * uniform(seed, ORB_HEADS, now, first + k), 0];
    });
  }

  /** The step of prey i when it senses no orb. */
  alone() { return [0, 0]; }

  /** The step of prey i, at most 1 long, because of an orb. (ox, oy) points from the orb to it. */
  reaction(i, ox, oy) {
    const [away, side] = this.state.genes, length = Math.max(1, Math.sqrt(away[i] * away[i] + side[i] * side[i]));
    return [(away[i] * ox - side[i] * oy) / length, (away[i] * oy + side[i] * ox) / length];
  }

  /** What else changes the heading of an orb, once the prey have moved: Experiment 013. */
  steer() {}

  move(now) {
    const s = this.state, { seed, world: { size }, movement: go, orbs: { radius, speed, turn } } = this.config;
    const reach = go.sight > 0 ? radius + go.sight : 0, n = s.ident.length;
    for (let i = 0; i < n; i++) {
      let best = reach, near = null, ox = 0, oy = 0; // away from the nearest orb
      for (const orb of s.orbs) {
        const dx = this.short(s.x[i] - orb[0]), dy = this.short(s.y[i] - orb[1]), distance = Math.sqrt(dx * dx + dy * dy);
        if (distance > 0 && distance <= best) { best = distance; near = orb; ox = dx / distance; oy = dy / distance; }
      }
      const [stepX, stepY] = near ? this.reaction(i, ox, oy, best, near) : this.alone(i);
      normal(seed, MOVE, now, s.ident[i]);
      s.x[i] = wrap(s.x[i] + (go.random_step * U + go.reaction_step * stepX), size);
      s.y[i] = wrap(s.y[i] + (go.random_step * V + go.reaction_step * stepY), size);
    }
    const steps = s.orbs.map((orb, k) => {
      orb[2] += turn * normal(seed, ORB_TURNS, now, k);
      this.steer(orb, k, now);
      const step = [speed * Math.cos(orb[2]), speed * Math.sin(orb[2])];
      orb[0] = wrap(orb[0] + step[0], size);
      orb[1] = wrap(orb[1] + step[1], size);
      return step;
    });
    this.caught = new Array(n).fill(false);
    for (let i = 0; i < n; i++) for (let k = 0; k < steps.length; k++) {
      const [sx, sy] = steps[k], square = sx * sx + sy * sy;
      let dx = this.short(s.x[i] - s.orbs[k][0]), dy = this.short(s.y[i] - s.orbs[k][1]);
      const back = Math.min(1, Math.max(0, square > 0 ? -(dx * sx + dy * sy) / square : 0)); // along the path behind the orb
      dx += back * sx;
      dy += back * sy;
      if (dx * dx + dy * dy <= radius * radius) { this.caught[i] = true; s.orbs[k][3]++; break; }
    }
  }

  consume() { return []; }
  metabolize() { this.caught.forEach((caught, i) => { if (caught) this.state.energy[i] = 0; }); }

  reproduce(now) {
    const s = this.state, births = [], adults = s.ident.length, { seed, reproduction: { birth, room } } = this.config;
    const chance = birth * Math.max(0, 1 - adults / room);
    for (let i = 0; i < adults; i++) {
      if (s.pause?.[i] > 0 || !(uniform(seed, BIRTH, now, s.ident[i]) < chance)) continue;
      const ident = s.next++, child = this.inherit(s.genes.map((g) => g[i]), ident, now);
      const newborn = { ident, parent: s.ident[i], born: now, x: s.x[i], y: s.y[i], energy: 1 };
      // What only some models have, a child takes from its parent.
      for (const c of this.constructor.COLUMNS) s[c].push(newborn[c] ?? s[c][i]);
      child.forEach((v, k) => s.genes[k].push(v));
      births.push({ id: ident, parent: s.ident[i], born: now, genes: child });
    }
    return births;
  }

  inherit(genome, ident, now) {
    const { seed, mutation: { probability, std } } = this.config;
    return genome.map((value, k) => {
      let unit = (value + 1) / 2;
      if (uniform(seed, MUTATION_CALL_OCCURS + k, now, ident) < probability) unit = reflect(unit + std * normal(seed, MUTATION_CALL + k, now, ident));
      return -1 + 2 * unit;
    });
  }

  regrow(now) { // nothing grows, but this phase ends the step: here new orbs appear
    const every = Math.trunc(this.config.orbs.added_every), { orbs } = this.state;
    if (every && now % every === 0) orbs.push(...this.appear(orbs.length, 1, now));
  }
}

// --- Experiment 011: a small neural network in every prey ---------------------------------------------

class Brain extends Orbs {
  static WEIGHTS = WEIGHTS;
  get senses() { const { distance, heading, compass } = this.config.senses; return [distance, heading, compass]; }
  shown(weights) { return habits(weights, this.senses); }

  founderGenes(n) {
    const { population: { initial_spread: spread }, seed } = this.config;
    return Array.from({ length: this.constructor.WEIGHTS }, (_, k) => Array.from({ length: n }, (_, i) => spread * normal(seed, INIT_WEIGHT + k, 0, i)));
  }

  reaction(i, ox, oy, distance, orb) {
    const { orbs: { radius }, movement: { sight } } = this.config, weights = this.state.genes.map((g) => g[i]);
    return respond(weights, ox, oy, 1 - (distance - radius) / sight, Math.cos(orb[2]), Math.sin(orb[2]), this.senses);
  }

  inherit(weights, ident, now) {
    const { seed, mutation: { probability, std } } = this.config;
    // A draw is always below 1, so at probability 1 there is no need for one.
    return weights.map((value, k) => (probability === 1 || uniform(seed, MUTATION_WEIGHT_OCCURS + k, now, ident) < probability ? value + std * normal(seed, MUTATION_WEIGHT + k, now, ident) : value));
  }
}

// --- Experiment 012: a brain that can also boost a step ------------------------------------------------

class Boost extends Brain {
  static WEIGHTS = BOOST_WEIGHTS;
  static COLUMNS = [...COLUMNS, "reserve", "boosted", "pause"]; // energy for boosts, 1 if the last step was one, and steps until it may have children

  get senses() { return [...super.senses, this.config.senses.energy]; }
  shown(weights) { return boostHabits(weights, this.senses); }

  founders() {
    const s = super.founders();
    return { ...s, reserve: new Array(s.ident.length).fill(1), boosted: new Array(s.ident.length).fill(0), pause: new Array(s.ident.length).fill(0) };
  }

  alone(i) {
    const s = this.state;
    s.reserve[i] = Math.min(1, s.reserve[i] + this.config.boost.refill);
    s.boosted[i] = 0;
    s.pause[i] = Math.max(0, s.pause[i] - 1);
    return [0, 0];
  }

  reaction(i, ox, oy, distance, orb) {
    const { orbs: { radius }, movement: { sight }, boost: { factor, cost } } = this.config, s = this.state;
    const [a, b, wants] = respondBoost(s.genes.map((g) => g[i]), ox, oy, 1 - (distance - radius) / sight, Math.cos(orb[2]), Math.sin(orb[2]), s.reserve[i], this.senses);
    if (!wants || s.reserve[i] < cost - 1e-9) { this.alone(i); return [a, b]; }
    s.reserve[i] = Math.max(0, s.reserve[i] - cost);
    s.boosted[i] = 1;
    s.pause[i] = this.pauseAt(s.step);
    return [factor * a, factor * b];
  }

  /** How long a boost stops prey from having children in the step after `step`. */
  pauseAt(step) {
    const { pause, pause_from: from, pause_every: every } = this.config.boost;
    if (step < from) return 0;
    return every === 0 ? pause : Math.min(pause, 1 + Math.floor((step - from) / every));
  }
}

// --- Experiment 013: orbs that move in different ways ----------------------------------------------------

class Motions extends Brain {
  steer(orb, k, now) {
    const { x, y } = this.state, { seed, orbs: { curl, chase, reverse } } = this.config;
    orb[2] += curl;
    if (chase > 0) {
      let best = Infinity, tx = 0, ty = 0; // the nearest prey
      for (let i = 0; i < x.length; i++) {
        const dx = this.short(x[i] - orb[0]), dy = this.short(y[i] - orb[1]);
        if (dx * dx + dy * dy < best) { best = dx * dx + dy * dy; tx = dx; ty = dy; }
      }
      if (best > 0 && best < Infinity) {
        const cos = Math.cos(orb[2]), sin = Math.sin(orb[2]);
        orb[2] += Math.min(chase, Math.max(-chase, Math.atan2(cos * ty - sin * tx, cos * tx + sin * ty)));
      }
    }
    if (reverse > 0 && uniform(seed, ORB_REVERSES, now, k) < reverse) orb[2] += Math.PI;
  }
}

// --- Experiment 014: predators and prey with a brain, and fights between predators -------------------------

const REST = 1e-9; // of rounding, as in Experiment 012

class Rivals extends Chase {
  static COLUMNS = [...PredatorPrey.COLUMNS, "reserve", "boosted", "pause", "hx", "hy"]; // the last two: the direction of the last step
  static FROM_PARENT = ["reserve", "boosted", "pause"];

  founderGenome() { return [PREY, ...new Array(RIVALS.WEIGHTS).fill(0)]; }
  shown(genes) { return rivalHabits(genes); }

  founders() {
    const s = super.founders(), n = s.ident.length, { population: { initial_spread: spread }, seed } = this.config;
    if (spread > 0) for (let k = 0; k < RIVALS.WEIGHTS; k++) for (let i = 0; i < n; i++) s.genes[k + 1][i] = spread * normal(seed, INIT_WEIGHT + k, 0, i);
    const fill = (v) => new Array(n).fill(v);
    return { ...s, reserve: fill(1), boosted: fill(0), pause: fill(0), hx: fill(0), hy: fill(0) };
  }

  move(now) {
    const s = this.state, [kind] = s.genes, n = kind.length, { seed, sight, movement: go, boost, fight, world: { size } } = this.config;
    const all = Array.from(kind.keys()), prey = all.filter((i) => kind[i] === PREY), predators = all.filter((i) => kind[i] !== PREY);
    const other = new Array(n).fill(null), rival = new Array(n).fill(null);
    this.nearest(predators.filter((i) => s.digesting[i] === 0), prey, sight.predator, other);
    this.nearest(prey, predators, sight.prey, other);
    this.nearest(predators, predators, sight.predator, rival);
    this.attacked = new Array(n).fill(-1);
    const { INPUTS, WEIGHTS: many } = RIVALS, inputs = new Float64Array(INPUTS), weights = new Float64Array(many);
    const movedX = new Float64Array(n), movedY = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const hunter = kind[i] !== PREY, random = hunter ? go.predator_step : go.prey_step, m = other[i], r = rival[i];
      normal(seed, MOVE, now, s.ident[i]);
      let dx = random * U, dy = random * V, boosted = false;
      if (m || r) {
        const reach = hunter ? sight.predator : sight.prey, reaction = hunter ? go.predator_reaction : go.prey_reaction, threshold = this.threshold([kind[i]]);
        const seen = m ?? r, far = Math.sqrt(seen.dx * seen.dx + seen.dy * seen.dy);
        const ox = far > 0 ? -seen.dx / far : 1, oy = far > 0 ? -seen.dy / far : 0;
        inputs.fill(0);
        if (m) {
          const hx = s.hx[m.who], hy = s.hy[m.who];
          inputs[0] = 1;
          inputs[1] = 1 - far / reach;
          inputs[2] = hx * ox + hy * oy;
          inputs[3] = hy * ox - hx * oy;
        }
        if (r) {
          const gap = Math.sqrt(r.dx * r.dx + r.dy * r.dy), rx = gap > 0 ? -r.dx / gap : 0, ry = gap > 0 ? -r.dy / gap : 0;
          inputs[4] = rx * ox + ry * oy;
          inputs[5] = ry * ox - rx * oy;
          inputs[6] = 1 - gap / reach;
          inputs[7] = Math.min(1, Math.max(-1, (s.energy[i] - s.energy[r.who]) / threshold));
        }
        inputs[8] = Math.min(1, s.energy[i] / threshold);
        inputs[9] = s.reserve[i];
        for (let k = 0; k < many; k++) weights[k] = s.genes[k + 1][i];
        const [a, b, wants, attacks] = think(weights, inputs);
        boosted = wants && s.reserve[i] >= boost.cost - REST;
        const length = boosted ? reaction * boost.factor : reaction;
        dx += length * (a * ox - b * oy);
        dy += length * (a * oy + b * ox);
        if (fight.allowed === 1 && attacks && r) this.attacked[i] = r.who;
      }
      s.reserve[i] = boosted ? Math.max(0, s.reserve[i] - boost.cost) : Math.min(1, s.reserve[i] + boost.refill);
      s.pause[i] = boosted ? boost.pause : Math.max(0, s.pause[i] - 1);
      s.boosted[i] = +boosted;
      movedX[i] = dx;
      movedY[i] = dy;
    }
    for (let i = 0; i < n; i++) { // after everyone has looked at the last steps of the others
      const dx = movedX[i], dy = movedY[i], far = Math.sqrt(dx * dx + dy * dy);
      s.hx[i] = far > 0 ? dx / far : 0;
      s.hy[i] = far > 0 ? dy / far : 0;
      s.x[i] = wrap(s.x[i] + dx, size);
      s.y[i] = wrap(s.y[i] + dy, size);
    }
  }

  metabolize(eaten) {
    const s = this.state, n = s.ident.length, { seed, predator, fight } = this.config, attacks = [];
    this.attacked.forEach((r, i) => {
      if (r < 0 || s.digesting[i] !== 0 || this.cell(i) !== this.cell(r)) return;
      draw(seed, FIGHT, s.step + 1, s.ident[i]);
      attacks.push([U, V, i, r]);
    });
    attacks.sort((one, two) => one[0] - two[0]);
    const lost = this.lost = new Array(n).fill(false), won = new Array(n).fill(false);
    for (const [, luck, i, r] of attacks) {
      if (won[i] || lost[i] || won[r] || lost[r]) continue;
      const [winner, loser] = luck < 1 / (1 + (s.energy[r] / s.energy[i]) ** fight.advantage) ? [i, r] : [r, i];
      won[winner] = lost[loser] = true;
      s.energy[winner] += fight.gain * s.energy[loser] - fight.cost;
      s.energy[loser] = 0;
    }
    // Neither hunts in this step, which is itself counted as one of digestion.
    for (let i = 0; i < n; i++) if (won[i]) s.digesting[i] = Math.trunc(predator.digestion) + 1; else if (lost[i]) s.digesting[i] = 1;
    super.metabolize(eaten);
    lost.forEach((v, i) => { if (v) { s.energy[i] = 0; this.caught[i] = true; } });
  }

  inherit([kind, ...weights], ident, now) {
    const { seed, mutation: { probability, std } } = this.config;
    return [kind, ...weights.map((value, k) => (probability === 1 || uniform(seed, MUTATION_WEIGHT_OCCURS + k, now, ident) < probability ? value + std * normal(seed, MUTATION_WEIGHT + k, now, ident) : value))];
  }
}

export const MODELS = {
  "food-specialization": FoodSpecialization,
  "size-speed": SizeSpeed,
  "moving-body": MovingBody,
  "wide-body": WideBody,
  "predator-prey": PredatorPrey,
  "calls": Calls,
  "islands": Islands,
  "mob": Mob,
  "chase": Chase,
  "orbs": Orbs,
  "brain": Brain,
  "boost": Boost,
  "motions": Motions,
  "rivals": Rivals,
};
export const simulate = (config, state) => new MODELS[config.model](config, state);
