import { BOOST, KINDS, LOOKS, colorOf, drawBody, drawFood, drawMap, drawOrbs, niceTop, plot, short, stroke, surface } from "./draw.js";
import { PAGES } from "./demo-pages.js";
import { BOOST_WEIGHTS, RIVALS, WEIGHTS, nearOther, respond, respondBoost } from "./brain.js";
import * as source from "./source.js";

const $ = (id) => document.getElementById(id);
const number = (v) => v.toLocaleString("en");
const LARGE = 64; // cells; a wider world is drawn more simply, and only when it changed
const FRAMES = 120; // in one recording
const BINS = 40, SAMPLE = 100, COLUMNS = 800; // the charts keep at most this many moments
const strideFor = (speed) => ({ 4: 1, 20: 1, 100: 5, 500: 25, 2000: 100 })[speed];

let world = null, coming = null, computing = new AbortController(); // the recording on screen, and the one after it
let step = 0, reached = 0; // a fraction while moving between two steps
let playing = true, waiting = false, last = 0, drawn = -1, ticket = 0;
let followed = null, log = [], logged = 0;
// columns[k][c]: share of creatures in every bin of chart c at step k * every. When there are too
// many, every second one is dropped, so that a world of any length fits.
let columns = [], every = SAMPLE;
// For pages with `lines`: [step, prey, predators, grass] every few steps, only the latest part.
let trace = [];
const KEPT = 20000, SEEN = 5000; // steps in memory, and on the charts

const asked = new URLSearchParams(location.search).get("experiment");
let experiment = asked in PAGES ? asked : Object.keys(PAGES).at(-1);
const page = () => PAGES[experiment];
let knobs = null, moved = {}, seed = 0; // the parameters on offer, and those that were changed

const speed = () => Number($("speed").value);
const endOf = (w) => w.frames.at(-1).step;

let stride = 0; // of the recording asked for last
async function fetchWorld(start) {
  const data = await source.recording({ experiment, world: $("world-choice").value, seed, start, stride, settings: moved }, computing.signal);
  for (const f of data.frames) { // where each creature is in the lists, made when first needed
    let at = null;
    Object.defineProperty(f, "at", { get: () => (at ??= new Map(Array.from(f.id, (id, i) => [id, i]))) });
  }
  return data;
}

/** Show the world at `target`, computed again with the frames that the chosen speed needs. */
async function go(target) {
  const mine = ++ticket;
  computing.abort(); // the computer stops working on what nobody will see
  computing = new AbortController();
  stride = strideFor(speed());
  coming = null;
  waiting = true;
  $("clock").textContent = "מחשב את העולם";
  notice("מחשב את העולם");
  // Frames must fall on the steps that the charts keep, whatever the stride.
  const unit = stride > 5 ? SAMPLE : FRAMES;
  try {
    const data = await fetchWorld(Math.floor(target / unit) * unit);
    if (mine !== ticket) return; // another choice was made meanwhile
    show(data);
    step = Math.min(target, endOf(data));
  } catch (error) {
    if (mine === ticket) failed(error, () => go(target));
  }
}

// Where a value stands on the scale of a chart, from 0 to 1, and back.
const place = ({ low, high, log }, v) => (log ? Math.log(v / low) / Math.log(high / low) : (v - low) / (high - low));
const valueAt = ({ low, high, log }, part) => (log ? low * (high / low) ** part : low + (high - low) * part);

function show(data) {
  world = data;
  waiting = false;
  drawn = -1;
  for (const point of data.trace ?? []) if (!trace.length || point[0] > trace.at(-1)[0]) trace.push(point);
  while (trace.length && trace[0][0] < trace.at(-1)[0] - KEPT) trace.shift();
  if (!page().lines) for (const f of data.frames) {
    if (f.step % every || columns[f.step / every]) continue;
    columns[f.step / every] = page().charts.map((c) => {
      const bins = new Array(BINS).fill(0);
      for (const id of f.id) bins[Math.max(0, Math.min(BINS - 1, Math.floor(place(c, c.of ? c.of(data.creatures[id]) : data.creatures[id].genes[c.gene]) * BINS)))] += 1 / f.id.length;
      return bins;
    });
    if (columns.length > COLUMNS) {
      columns = columns.filter((_, k) => k % 2 === 0);
      every *= 2;
    }
  }
}

// Fetched ahead of time, so that one recording runs into the next without a stop.
function prepareNext() {
  const start = endOf(world);
  if (coming || world.crowded || !world.frames.at(-1).id.length) return;
  const mine = ticket;
  coming = { data: null };
  const slot = coming;
  fetchWorld(start).then((data) => { slot.data = data; }).catch((error) => {
    if (mine !== ticket) return;
    if (error.refused) slot.refused = true; // told when what was already computed has been shown
    else failed(error, () => { coming = null; });
  });
}

const BROKEN = "העולם הזה נתקל בשגיאה בחישוב. אפשר לשנות פרמטר, או ללחוץ על ״מההתחלה״.";

/** Text over the world: why nothing moves. */
function notice(text) {
  if ($("notice").textContent !== text) $("notice").textContent = text;
  $("notice").hidden = !text;
}

function failed(error, action) {
  if (error.refused) { // the same request would fail again
    waiting = true;
    $("clock").textContent = "החישוב נכשל";
    notice(BROKEN);
    return;
  }
  $("clock").textContent = "אין תשובה מהמחשב, מנסה שוב";
  notice("אין תשובה מהמחשב, מנסה שוב");
  const mine = ticket;
  setTimeout(() => { if (mine === ticket) action(); }, 2000);
}

const wrap = (v, size) => ((v % size) + size) % size;
function between(a, b, t, size, block = size) {
  // Someone who went to another island does not walk there.
  const corner = Math.floor(a / block) * block;
  if (Math.floor(b / block) * block !== corner) return a;
  return corner + shortWay(a - corner, b - corner, t, block);
}
function shortWay(a, b, t, size) { // the short way round: the edges of the world are joined
  let d = b - a;
  if (d > size / 2) d -= size; else if (d < -size / 2) d += size;
  return wrap(a + d * t, size);
}
// The last frame may come sooner than the others: a world ends at the step where all died.
const frameNow = () => (step >= endOf(world) ? world.frames.length - 1
  : Math.min(world.frames.length - 1, Math.floor((step - world.start) / world.stride)));

let shownLarge = null; // what is on the canvas

/** Tens of thousands of creatures: dots by colour, without arcs of energy or steps in between. */
function drawLarge() {
  const f = world.frames[frameNow()], canvas = $("world"), look = LOOKS[page().model];
  const wanted = [f, followed, canvas.clientWidth, canvas.width, window.devicePixelRatio];
  if (shownLarge?.every((v, k) => v === wanted[k])) return;
  const [g, width] = surface(canvas), cell = width / world.size;
  const foods = f.food.map((food) => food.map((v) => 12 + 243 * Math.min(1, v / world.food_top * 1.6)));
  drawFood(g, width, { size: world.size, foods, model: page().model });
  const groups = new Map();
  f.id.forEach((id, i) => {
    const { genes } = world.creatures[id], color = colorOf(page().model, genes);
    if (!groups.has(color)) groups.set(color, [Math.max(1, cell * 0.45) * look.radius(genes), []]);
    groups.get(color)[1].push(i);
  });
  for (const [color, [side, members]] of [...groups].sort((a, b) => a[1][0] - b[1][0])) { // large ones on top
    g.fillStyle = color;
    for (const i of members) g.fillRect(f.x[i] * cell - side / 2, width - f.y[i] * cell - side / 2, side, side);
  }
  const i = followed === null ? undefined : f.at.get(followed);
  if (i !== undefined) {
    g.strokeStyle = "#fff"; g.lineWidth = 2;
    g.beginPath(); g.arc(f.x[i] * cell, width - f.y[i] * cell, 8, 0, 7); g.stroke();
  }
  shownLarge = [f, followed, canvas.clientWidth, canvas.width, window.devicePixelRatio];
}

function drawWorld() {
  if (world.size > LARGE) { drawLarge(); return; }
  shownLarge = null;
  const [g, width] = surface($("world"));
  const { size, frames, creatures, food_top: top, stride } = world, look = LOOKS[page().model];
  const now = frameNow(), f = frames[now], next = frames[Math.min(now + 1, frames.length - 1)];
  // Between distant frames a creature wandered; a straight glide would be a made-up path.
  const t = stride === 1 ? Math.min(1, step - f.step) : 0;
  const cell = width / size, base = Math.max(2.5, cell * 0.2), close = width / size > 24;
  const X = (x) => x * cell, Y = (y) => width - y * cell;

  if (!f.food.length) { g.fillStyle = "#0c0c0e"; g.fillRect(0, 0, width, width); }
  else for (let cx = 0; cx < size; cx++) for (let cy = 0; cy < size; cy++) {
    const a = Math.min(1, f.food[0][cx * size + cy] / top * 1.6), b = Math.min(1, (f.food[1]?.[cx * size + cy] ?? 0) / top * 1.6);
    g.fillStyle = look.food ? `rgb(${look.food.map((c) => Math.round(12 + c * a))})` : `rgb(${12 + 25 * a + 110 * b},${12 + 60 * a + 45 * b},${14 + 125 * a + 12 * b})`;
    g.fillRect(cx * cell, width - (cy + 1) * cell, cell - 0.5, cell - 0.5);
  }

  if (world.block < size) { // the shores of the islands
    g.strokeStyle = "#dfe8f0"; g.lineWidth = 2;
    g.beginPath();
    for (let at = world.block; at < size; at += world.block) { g.moveTo(at * cell, 0); g.lineTo(at * cell, width); g.moveTo(0, at * cell); g.lineTo(width, at * cell); }
    g.stroke();
  }

  if (f.orbs) drawOrbs(g, width, size, f.orbs.map(([x, y], k) => (t && next.orbs[k] ? [shortWay(x, next.orbs[k][0], t, size), shortWay(y, next.orbs[k][1], t, size)] : [x, y])), world.orb_radius, world.orb_sight);

  if (stride === 1 && f.at.has(followed)) { // where it has been
    g.fillStyle = "#fff";
    for (let k = Math.max(0, now - 25); k <= now; k++) {
      const i = frames[k].at.get(followed);
      if (i === undefined) continue;
      g.globalAlpha = 0.6 * (1 - (now - k) / 26);
      g.beginPath(); g.arc(X(frames[k].x[i]), Y(frames[k].y[i]), 2, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }

  const order = [...f.id.keys()];
  if (look.width) order.sort((a, b) => creatures[f.id[b]].width - creatures[f.id[a]].width); // small ones on top
  order.forEach((i) => {
    const id = f.id[i];
    const j = t ? next.at.get(id) : undefined;
    const x = X(j === undefined ? f.x[i] : between(f.x[i], next.x[j], t, size, world.block));
    const y = Y(j === undefined ? f.y[i] : between(f.y[i], next.y[j], t, size, world.block));
    const c = creatures[id], r = look.width ? Math.max(1, c.width * cell / 2) : base * look.radius(c.genes);
    const grown = stride === 1 && c.parent >= 0 ? Math.min(1, 0.4 + 0.6 * (step - c.born) / 6) : 1;
    g.fillStyle = colorOf(page().model, c.genes, c.width);
    if (look.width) {
      g.globalAlpha = 0.75;
      drawBody(g, width, size, x / cell, (width - y) / cell, c.width * grown);
      g.globalAlpha = 1;
    } else { g.beginPath(); g.arc(x, y, r * grown, 0, 7); g.fill(); }
    if (stride === 1 && !look.width && !page().noEnergy) {
      g.strokeStyle = "#5ec26a";
      g.lineWidth = close ? 2 : 1.3;
      g.beginPath(); g.arc(x, y, r * grown + g.lineWidth, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * Math.min(1, f.energy[i] / c.threshold)); g.stroke();
    }
    if (f.reserve && page().noEnergy && stride === 1 && f.reserve[i] < 0.999) { // energy for boosts, of whoever is not full
      g.strokeStyle = "#5ec26a"; g.lineWidth = close ? 2 : 1.3;
      g.beginPath(); g.arc(x, y, r * grown + g.lineWidth, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * f.reserve[i]); g.stroke();
    }
    if (f.boosted?.[i]) {
      g.strokeStyle = BOOST.on; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, r + 4, 0, 7); g.stroke();
    }
    if (id === followed) {
      g.strokeStyle = "#fff"; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, r + 7, 0, 7); g.stroke();
    }
  });

  if (stride === 1) for (let k = Math.max(0, now - 6); k <= now; k++) for (const d of frames[k].died) {
    g.globalAlpha = Math.max(0, 1 - (step - d.step) / 7);
    g.strokeStyle = "#ff7070"; g.lineWidth = 2;
    const x = X(d.x), y = Y(d.y), r = base;
    g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke();
    g.globalAlpha = 1;
  }
}

let mapped = []; // what the map of brains shows, and when it was drawn
/** What brains do around an orb: that of the followed creature, or the mean of forty. */
function drawBrain(canvas) {
  const f = world.frames[frameNow()], mine = f.at.has(followed) ? followed : null, now = performance.now();
  if (mapped[0] === world && mapped[1] === mine && mapped[2] === canvas.clientWidth && now - mapped[3] < 400) return;
  mapped = [world, mine, canvas.clientWidth, now];
  const ids = mine === null ? f.id.filter((_, i) => i % Math.ceil(f.id.length / 40) === 0) : [mine];
  const boosts = page().model === "boost", energy = mine === null || !boosts ? 1 : f.reserve[f.at.get(mine)];
  const brains = ids.map((id) => world.creatures[id].genes.slice(-(boosts ? BOOST_WEIGHTS : WEIGHTS))); // after its habits
  drawMap(canvas, world.orb_radius, world.orb_sight, (dx, dy) => {
    const far = Math.hypot(dx, dy), close = 1 - (far - world.orb_radius) / world.orb_sight, sum = [0, 0, 0];
    for (const weights of brains) {
      const [a, b, boost = 0] = boosts ? respondBoost(weights, dx / far, dy / far, close, 1, 0, energy, world.senses) : respond(weights, dx / far, dy / far, close, 1, 0, world.senses);
      sum[0] += a / brains.length; sum[1] += b / brains.length; sum[2] += boost / brains.length;
    }
    return sum;
  });
}

let kindsMapped = {}; // the same for each of the two maps of Experiment 014
/** What prey do around a predator, or predators around a prey: the followed one, or the mean of forty. */
function drawKindMap(canvas, kind) {
  const f = world.frames[frameNow()], now = performance.now(), i = f.at.get(followed), old = kindsMapped[kind] ?? [];
  const mine = i !== undefined && world.creatures[followed].genes[0] === kind ? followed : null;
  if (old[0] === world && old[1] === mine && old[2] === canvas.clientWidth && now - old[3] < 400) return;
  kindsMapped[kind] = [world, mine, canvas.clientWidth, now];
  const all = Array.from(f.id).filter((id) => world.creatures[id].genes[0] === kind);
  const ids = mine === null ? all.filter((_, k) => k % Math.ceil(all.length / 40) === 0) : [mine];
  const brains = ids.map((id) => world.creatures[id].genes.slice(-RIVALS.WEIGHTS));
  const food = mine === null ? 0.5 : Math.min(1, f.energy[i] / world.creatures[mine].threshold), reserve = mine === null ? 1 : f.reserve[i];
  const sight = world.sight[kind], radius = Math.min(0.3, sight / 4);
  drawMap(canvas, radius, sight - radius, (dx, dy) => {
    const sum = [0, 0, 0];
    for (const weights of brains) nearOther(weights, dx, dy, sight, food, reserve).forEach((v, k) => { sum[k] += v / brains.length; });
    return sum;
  }, kind ? KINDS.prey : KINDS.predator);
}

/** Lines over time, and the loop that two of them draw together. */
function drawLines() {
  const seen = page().seen ?? SEEN;
  const upTo = trace.filter(([at]) => at <= step), now = Math.max(seen, step), from = now - seen;
  const shown = upTo.filter(([at]) => at >= from);
  // A line is a column of the trace, or computed from the points up to one of them.
  const valueOf = (k) => (typeof k === "function" ? (p, i) => k(upTo, upTo.length - shown.length + i) : (p) => p[k]);
  page().charts.forEach((c, which) => {
    const canvas = $(`chart-${which}`);
    if (c.map) { if (c.of) drawKindMap(canvas, c.of === "prey" ? 0 : 1); else drawBrain(canvas); return; }
    if (c.loop) {
      const top = c.loop.map((k) => niceTop(Math.max(1, ...shown.map((p) => p[k]))));
      const { g, X, Y } = plot(canvas, [0, top[0]], top[1]);
      const points = shown.map((p) => [X(p[c.loop[0]]), Y(p[c.loop[1]])]);
      stroke(g, points.slice(-300), "#777"); // the last 3,000 steps
      stroke(g, points.slice(-50), "#fff");
      if (points.length) { g.fillStyle = "#fff"; g.beginPath(); g.arc(...points.at(-1), 4, 0, 7); g.fill(); }
      return;
    }
    const [low, high] = c.range ?? [0, niceTop(Math.max(c.least ?? 1, ...c.lines.flatMap(([k]) => shown.map(valueOf(k)))))], top = high - low;
    const { g, X, Y } = plot(canvas, [from, now], top, [0, top / 2, top], (v) => short(v + low));
    for (const [k, color] of c.lines) { const value = valueOf(k); stroke(g, shown.map((p, i) => [X(p[0]), Y(value(p, i) - low)]), color); }
  });
  $("groups").textContent = page().summary(upTo.slice(-seen / 10));
}

function drawHistory() {
  if (page().lines) { drawLines(); return; }
  const right = Math.max(5000, reached);
  const wide = Math.max(1, Math.ceil(right / every / 400)); // no more columns than pixels
  const upTo = Math.floor(reached / every);
  page().charts.forEach((c, which) => {
    const label = (part) => short(+valueAt(c, part).toPrecision(2));
    const { g, X, Y } = plot($(`chart-${which}`), [0, right], 1, [0, 0.5, 1], label);
    for (let k = 0; k <= upTo; k += wide) {
      const bins = columns[k]?.[which];
      if (!bins) continue;
      const x = X(k * every), w = X((k + wide) * every) - x + 0.4;
      bins.forEach((part, b) => {
        const density = part * BINS;
        if (density < 0.05) return;
        g.fillStyle = c.color(valueAt(c, (b + 0.5) / BINS));
        g.globalAlpha = Math.min(1, 0.12 + density / 7);
        g.fillRect(x, Y((b + 1) / BINS), Math.min(w, X(right) - x), Y(0) - Y(1 / BINS) + 0.4);
      });
    }
    g.globalAlpha = 1;
    g.strokeStyle = "#fff"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(X(step), Y(1)); g.lineTo(X(step), Y(0)); g.stroke();
  });
  const f = world.frames[frameNow()];
  $("groups").textContent = f.id.length ? page().summary(f.id.map((id) => world.creatures[id].genes), f.id.map((id) => world.creatures[id])) : "";
}

function follow(id) {
  followed = id;
  log = [];
  logged = step;
  drawn = -1;
}

/** What matters most about the followed creature, over a corner of the world. */
function showCard() {
  const card = $("card");
  card.hidden = followed === null;
  if (card.hidden) return;
  const f = world.frames[frameNow()], c = world.creatures[followed], i = f.at.get(followed);
  const make = (tag, text = "") => { const e = document.createElement(tag); e.textContent = text; return e; };
  const line = (name, value) => { const p = make("p"), v = make("span", value); v.dir = "ltr"; p.append(make("span", name), v); return p; }; // ltr keeps a minus before its number
  const head = make("div"), dot = make("i"), text = $("card-text");
  head.className = "head";
  if (c) dot.style.background = colorOf(page().model, c.genes, c.width);
  head.append(dot, make("span", `יצור ${followed}`));
  if (!c || i === undefined) { text.replaceChildren(head, line("כבר לא חי", ""), make("div", log.at(-1) ?? "")); return; }
  // It leaves the corner in which the creature is.
  const left = f.y[i] > world.size / 2 && f.x[i] < world.size / 2;
  card.style.left = left ? "auto" : "6px";
  card.style.right = left ? "6px" : "auto";
  const meter = make("div"), fill = make("i");
  meter.className = "meter";
  fill.style.width = `${Math.min(100, 100 * (f.reserve && page().noEnergy ? f.reserve[i] : f.energy[i] / c.threshold))}%`;
  meter.append(fill);
  const rows = (page().brief ?? page().traits)(c.genes, c);
  if (f.loudness && !c.genes[0]) rows.push(["קורא עכשיו", f.loudness[i].toFixed(2)]);
  if (f.digesting?.[i]) rows.push(["מעכל עוד", f.digesting[i]]);
  if (f.reserve && page().model === "rivals") rows.push(["אנרגיה", `${Math.round(100 * f.energy[i] / c.threshold)}%`]);
  if (f.reserve) rows.push(["אנרגיה לבוסט", `${Math.round(100 * f.reserve[i])}%`], ["עכשיו", f.boosted[i] ? "בבוסט" : "תנועה רגילה"], ...(f.pause[i] ? [["לא מתרבה עוד", f.pause[i]]] : []));
  else if (page().noEnergy) meter.hidden = true;
  else rows.push(["אנרגיה", `${Math.round(100 * f.energy[i] / c.threshold)}%`]);
  text.replaceChildren(head, ...rows.map(([name, value]) => line(name, value)), meter,
    line("גיל", number(f.step - c.born)), line("צאצאים", childrenOf(c)));
}

const childrenOf = (c) => c.children + world.frames.slice(0, frameNow() + 1).flatMap((x) => x.born).filter((id) => world.creatures[id].parent === followed).length;

function showCreature() {
  const f = world.frames[frameNow()], c = world.creatures[followed], i = f.at.get(followed);
  const make = (tag, text) => { const e = document.createElement(tag); e.textContent = text; return e; };
  const quiet = (text) => { const p = make("p", text); p.className = "quiet"; return p; };
  $("who").textContent = followed === null ? "מעקב אחרי יצור" : `יצור ${followed}`;
  if (followed === null) {
    $("creature").replaceChildren(quiet("לחצו על יצור כדי לעקוב אחריו. הכי נוח במהירות של 4 צעדים בשנייה, כי יצור חי בממוצע כ-200 צעדים."));
    $("log").replaceChildren();
    return;
  }
  for (const frame of world.frames) {
    if (frame.step <= logged || frame.step > step) continue;
    for (const id of frame.born) if (world.creatures[id].parent === followed)
      log.push(`צעד ${number(world.creatures[id].born)}: נולד לו צאצא, יצור ${id}, עם ${page().child(world.creatures[id].genes)}`);
    for (const d of frame.died) if (d.id === followed)
      log.push(`צעד ${number(d.step)}: מת ${d.fought ? "בקרב עם טורף אחר" : d.caught ? page().killed ?? "כי נטרף" : d.starved ? "מרעב" : "במקרה"}, בגיל ${number(d.age)} צעדים`);
  }
  logged = Math.max(logged, f.step);
  if (i === undefined) $("creature").replaceChildren(quiet("היצור הזה כבר לא חי. לחצו על יצור אחר כדי לעקוב אחריו."));
  else {
    const meter = document.createElement("div"), list = document.createElement("dl"), fill = document.createElement("i");
    meter.className = "meter";
    fill.style.width = `${Math.min(100, 100 * f.energy[i] / c.threshold)}%`;
    meter.append(fill);
    const rows = [...page().traits(c.genes, c), ["גיל", `${number(f.step - c.born)} צעדים`], ["צאצאים", childrenOf(c)]];
    if (!page().noEnergy && f.step > world.start && c.born !== f.step) rows.push(["בצעד האחרון", `${page().ate(f.eaten.map((meals) => meals[i]), c.genes)}, שילם ${c.upkeep.toFixed(3)}`]);
    if (f.digesting?.[i]) rows.push(["מעכל עוד", `${f.digesting[i]} צעדים`]);
    if (f.reserve) rows.push(["אנרגיה לבוסט", `${Math.round(100 * f.reserve[i])}%`], ["בצעד האחרון", f.boosted[i] ? "בוסט" : "תנועה רגילה"], ...(f.pause[i] ? [["לא מתרבה עוד", `${f.pause[i]} צעדים`]] : []));
    if (f.loudness?.[i]) rows.push(["קרא עכשיו", `בעוצמה ${f.loudness[i].toFixed(2)}`]);
    for (const [name, value] of rows) list.append(make("dt", name), make("dd", value));
    $("creature").replaceChildren(...(page().noEnergy ? [] : [quiet(`אנרגיה: ${f.energy[i].toFixed(2)} מתוך ${c.threshold.toFixed(2)}`), meter]), list);
  }
  $("log").replaceChildren(...log.slice(-5).reverse().map((text) => make("li", text)));
}

function whyStill() {
  const f = world.frames[frameNow()];
  if (!f.id.length && page().ended) return `כולם מתו בצעד ${number(f.step)}. ${page().ended(trace)}`;
  if (!f.id.length) {
    const eaten = page().lines && trace.find((p) => p[1] === 0);
    if (eaten?.[2] > 0) return `כולם מתו בצעד ${number(f.step)}. הנטרפים נגמרו עד צעד ${number(eaten[0])}, ואחריהם הטורפים מתו מרעב. הכפתור ״אותו עולם, מזל אחר״ מתחיל אותו עולם מחדש עם הגרלות אחרות.`;
    const hungry = world.starved > world.deaths / 2 ? " רובם מתו מרעב: עם הערכים האלה הם לא אוכלים מספיק כדי לשלם על הקיום." : "";
    return `כולם מתו בצעד ${number(f.step)}.${hungry} שינוי של פרמטר מתחיל עולם חדש. כדי לראות לאט מה קרה, אפשר לבחור 4 צעדים בשנייה וללחוץ על ״מההתחלה״.`;
  }
  if (step < endOf(world)) return "";
  if (world.crowded) return `בצעד ${number(f.step)} יש יותר מ-${number(world.crowded_at)} יצורים, יותר ממה שהדף יכול להציג. ההדגמה נעצרת כאן. שינוי של פרמטר מתחיל עולם חדש.`;
  if (coming?.refused) return BROKEN;
  if (world.size > LARGE) return ""; // it pauses often, and a notice would hide the world
  return playing && !coming?.data ? "מחשב את ההמשך" : "";
}

function tick(time) {
  requestAnimationFrame(tick);
  const passed = Math.min(0.1, (time - last) / 1000);
  last = time;
  if (!world || waiting) return;
  if (playing) {
    step = Math.min(endOf(world), step + passed * speed());
    prepareNext();
    if (step === endOf(world) && coming?.data) {
      const { data } = coming;
      coming = null;
      show(data);
    }
  }
  reached = Math.max(reached, step);
  drawWorld();
  notice(whyStill());
  const now = world.start + frameNow() * world.stride;
  if (now === drawn) return;
  drawn = now;
  // Only the recording on screen can be replayed: the past of a world is not stored.
  $("time").min = world.start;
  $("time").max = Math.max(world.start + 1, Math.floor(Math.min(reached, endOf(world))));
  $("time").value = Math.floor(step);
  const f = world.frames[frameNow()], n = f.id.length;
  $("clock").textContent = n === 0 ? `צעד ${number(f.step)}: כולם מתו`
    : world.crowded && f === world.frames.at(-1) ? `צעד ${number(f.step)}: יותר מ-${number(world.crowded_at)} יצורים, וההדגמה נעצרת כאן`
    : `צעד ${number(f.step)}, ${number(n)} יצורים`;
  drawHistory();
  showCreature();
  showCard(); // after the log, which it quotes
}

$("world").onclick = (event) => {
  if (!world) return;
  const box = $("world").getBoundingClientRect(), { size } = world, f = world.frames[frameNow()];
  const x = (event.clientX - box.left) / box.width * size, y = (1 - (event.clientY - box.top) / box.height) * size;
  const gap = (a, b) => { const d = Math.abs(a - b); return Math.min(d, size - d); };
  let best = null, nearest = Infinity;
  f.id.forEach((id, i) => {
    const w = world.creatures[id].width; // of bodies under the pointer, the smallest is on top
    const d = w && Math.max(gap(f.x[i], x), gap(f.y[i], y)) <= w / 2 ? w - 1e6 : gap(f.x[i], x) ** 2 + gap(f.y[i], y) ** 2;
    if (d < nearest) { nearest = d; best = id; }
  });
  follow(best);
};
function setPlaying(on) { playing = on; $("play").textContent = on ? "השהיה" : "הפעלה"; }
function restart() { reached = 0; columns = []; trace = []; every = SAMPLE; follow(null); setPlaying(true); go(0); }
$("play").onclick = () => setPlaying(!playing);
$("again").onclick = restart;
$("unfollow").onclick = () => follow(null);
$("world-choice").onchange = () => { moved = {}; showKnobs(); restart(); };
$("defaults").onclick = () => { moved = {}; showKnobs(); restart(); };
$("luck").onclick = () => { seed = (seed + 1) % 10; restart(); };
// Compared with what was asked for, which may still be on its way.
$("speed").onchange = () => { if (stride && strideFor(speed()) !== stride) go(Math.floor(step)); };
$("time").oninput = () => {
  const target = Number($("time").value);
  if (followed !== null) follow(null);
  if (target >= world.start && target <= endOf(world)) { step = target; drawn = -1; } else go(target);
};

const digits = (step) => (String(step).split(".")[1] ?? "").length;

function readAddress() {
  const query = new URLSearchParams(location.search);
  try {
    return { world: query.get("world"), moved: JSON.parse(query.get("settings") ?? "{}") ?? {} };
  } catch { return { world: null, moved: {} }; }
}
let wanted = readAddress();

/** The address always describes the world on screen, so that it can be kept or sent. */
function writeAddress() {
  const query = new URLSearchParams({ experiment, world: $("world-choice").value });
  if (Object.keys(moved).length) query.set("settings", JSON.stringify(moved));
  try { history.replaceState(null, "", `?${query}`); } catch { /* a frame that keeps its address */ }
}

function showKnobs() {
  const base = knobs.worlds[$("world-choice").value], ranges = { ...knobs.ranges, ...knobs.ranges_of?.[$("world-choice").value] };
  $("knobs").replaceChildren(...Object.entries(ranges).filter(([name]) => name in base).map(([name, [low, high, step]]) => {
    const [text, hint] = page().knobs[name] ?? [name, ""];
    const label = document.createElement("label"), title = document.createElement("span"), value = document.createElement("output");
    const input = document.createElement("input");
    Object.assign(input, { type: "range", min: low, max: high, step, value: moved[name] ?? base[name], dir: "ltr" });
    input.setAttribute("aria-label", text);
    const print = () => {
      const now = name in moved ? moved[name] : base[name];
      value.textContent = (+now).toFixed(Math.min(4, Math.max(digits(step), step >= 1 ? 0 : 2)));
      label.classList.toggle("moved", name in moved);
    };
    input.oninput = () => { value.textContent = (+input.value).toFixed(Math.min(4, Math.max(digits(step), step >= 1 ? 0 : 2))); };
    // A new world only when the slider is let go, not for every value on the way.
    input.onchange = () => {
      const chosen = Number(input.value);
      if (Math.abs(chosen - base[name]) < step / 2) { delete moved[name]; input.value = base[name]; } else moved[name] = chosen;
      print();
      noteKnobs();
      restart();
    };
    title.textContent = text;
    print();
    label.append(title, value, input);
    if (hint) { const small = document.createElement("small"); small.textContent = hint; label.append(small); }
    return label;
  }));
  noteKnobs();
}

function noteKnobs() {
  writeAddress();
  const count = Object.keys(moved).length;
  $("settings-note").textContent = count
    ? `שינית ${count === 1 ? "פרמטר אחד" : `${count} פרמטרים`}. זה עולם משלך, והניסוי עצמו לא משתנה.`
    : "אלה הערכים של הניסוי. הזזת פרמטר מתחילה עולם חדש, והניסוי עצמו לא משתנה.";
  $("defaults").disabled = !count;
}

async function openExperiment() {
  const p = page(), mine = experiment;
  const found = await source.knobs(mine).catch(() => null);
  if (mine !== experiment) return;
  if (!found) { setTimeout(openExperiment, 2000); return; }
  knobs = found;
  $("experiment").value = experiment;
  trace = [];
  $("title").textContent = `גרסה פשוטה של ניסוי ${experiment}`;
  $("note").textContent = "אותם חוקים, עולם קטן ופחות יצורים. זו הדגמה ולא תוצאת ניסוי: כשיש פחות יצורים, למזל יש משקל גדול יותר.";
  $("world-choice").replaceChildren(...p.worlds.map(([value, text]) => new Option(text, value)));
  if (wanted) { // the address holds a world that someone chose
    if (wanted.world in knobs.worlds) $("world-choice").value = wanted.world;
    moved = Object.fromEntries(Object.entries(wanted.moved).filter(([name]) => name in knobs.ranges));
    wanted = null;
  }
  showKnobs();
  $("charts").replaceChildren(...p.charts.map(({ label }, c) => {
    const name = document.createElement("p"), canvas = document.createElement("canvas");
    name.className = "quiet";
    name.textContent = label;
    canvas.id = `chart-${c}`;
    canvas.className = p.charts[c].map ? "chart map" : "chart";
    canvas.setAttribute("aria-label", p.charts[c].map ? label : `${label}, לאורך הזמן`);
    const chart = document.createElement("div");
    chart.append(name, canvas);
    return chart;
  }));
  $("legend").innerHTML = p.legend;
  $("rules").replaceChildren(...p.rules.map((text) => { const li = document.createElement("li"); li.textContent = text; return li; }));
  $("difference").textContent = p.difference;
  restart();
}
$("experiment").onchange = () => { waiting = true; experiment = $("experiment").value; moved = {}; openExperiment(); };

async function start() {
  const names = await source.catalog().catch(() => []);
  const title = (id) => names.find((c) => c.id === id)?.title;
  $("experiment").replaceChildren(...Object.keys(PAGES).map((id) => new Option(title(id) ? `${id}: ${title(id)}` : id, id)));
  await openExperiment();
  requestAnimationFrame(tick);
}
start();
