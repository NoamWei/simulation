// Drawing shared by the viewer and the watching page.

export const GRID = "#303030", QUIET = "#9c9c9c", BLUE = "#338ced", SURFACE = "#191919";
export const PAD = { left: 44, right: 10, top: 6, bottom: 20 };

export function surface(canvas) {
  const scale = window.devicePixelRatio || 1;
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
  }
  const g = canvas.getContext("2d");
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.clearRect(0, 0, width, height);
  g.font = "11px system-ui, sans-serif";
  return [g, width, height];
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
// Orange eats only B, blue only A, white both. Grouped in steps so that dots draw in batches.
const LEVELS = 33;
const DIET = Array.from({ length: LEVELS }, (_, i) => {
  const t = i / (LEVELS - 1);
  const rgb = t < 0.5 ? mix([255, 154, 92], [242, 242, 242], 2 * t) : mix([242, 242, 242], [125, 184, 255], 2 * t - 1);
  return `rgb(${rgb})`;
});

export const dietColor = (q) => DIET[Math.round(q * (LEVELS - 1))];

// One look for each model: what a creature's colour and size on screen say.
const SPEEDS = Array.from({ length: LEVELS }, (_, i) => `rgb(${mix([190, 72, 20], [255, 226, 190], i / (LEVELS - 1))})`);
const onScale = (v, low, high) => Math.max(0, Math.min(1, Math.log(v / low) / Math.log(high / low)));
export const SPEED_RANGE = [0.1, 1];
export const LOOKS = {
  "food-specialization": { level: ([q]) => Math.round(q * (LEVELS - 1)), colors: DIET, radius: () => 1 },
  "size-speed": {
    level: ([, speed]) => Math.round(onScale(speed, ...SPEED_RANGE) * (LEVELS - 1)), colors: SPEEDS,
    radius: ([size]) => Math.max(0.3, Math.sqrt(size)), // area in proportion to size
  },
};
LOOKS["moving-body"] = LOOKS["size-speed"];
// Bodies are squares drawn to scale over the cells that they cover. Blue is narrow, red is wide.
export const WIDTH_RANGE = [0.4, 3.5];
LOOKS["wide-body"] = {
  level: (genes, width) => Math.round(onScale(width, ...WIDTH_RANGE) * (LEVELS - 1)),
  colors: Array.from({ length: LEVELS }, (_, i) => {
    const t = i / (LEVELS - 1);
    return `rgb(${t < 0.5 ? mix([70, 150, 255], [190, 90, 225], 2 * t) : mix([190, 90, 225], [255, 85, 45], 2 * t - 1)})`;
  }),
  radius: () => 1,
  width: ([size], exponent) => size ** (exponent / 2), // a body covers s^exponent cells
  food: [30, 105, 45],
};

// Experiment 005: the one gene is the kind, 0 for prey and 1 for predators.
export const KINDS = { prey: "#6fb3ff", predator: "#ff5a3c", grass: "#4fae5c" };
LOOKS["predator-prey"] = {
  level: ([kind]) => Math.round(kind) * (LEVELS - 1),
  colors: Array.from({ length: LEVELS }, (_, i) => (i ? KINDS.predator : KINDS.prey)),
  radius: ([kind]) => (kind ? 1.6 : 1),
  food: [30, 105, 45],
};

// Experiment 006: prey are coloured by how loudly they call when they see no predator.
export const CALLS = { alarm: "#ff9f6b", calm: "#ffd84a", response: "#c79bff" };
LOOKS.calls = {
  level: ([kind, , calm]) => (kind ? LEVELS - 1 : Math.round(calm * (LEVELS - 2))),
  colors: Array.from({ length: LEVELS }, (_, i) => (i === LEVELS - 1 ? KINDS.predator : `rgb(${mix([111, 179, 255], [255, 216, 74], i / (LEVELS - 2))})`)),
  radius: ([kind]) => (kind ? 1.6 : 1),
  food: [30, 105, 45],
};

LOOKS.islands = LOOKS.calls;
// Experiment 008: by how often they attack.
LOOKS.mob = { ...LOOKS.calls, level: ([kind, , , , attack]) => (kind ? LEVELS - 1 : Math.round(attack * (LEVELS - 2))) };

// Experiment 009: the kinds of Experiment 005.
LOOKS.chase = LOOKS["predator-prey"];

// Experiment 010: prey by what they do near an orb.
export const ORBS = { towards: "#ff9640", ignore: "#a0a0a0", away: "#5ac8ff", side: "#c79bff", orb: "#ff2d55" };
LOOKS.orbs = {
  level: ([away]) => Math.round((away + 1) / 2 * (LEVELS - 1)),
  colors: Array.from({ length: LEVELS }, (_, i) => {
    const t = i / (LEVELS - 1);
    return `rgb(${t < 0.5 ? mix([255, 150, 64], [160, 160, 160], 2 * t) : mix([160, 160, 160], [90, 200, 255], 2 * t - 1)})`;
  }),
  radius: () => 1,
};

// Experiment 011: a brain is told by three habits (brain.js) before its weights. The first one is
// how much it flees an orb that comes at it, so the colours of Experiment 010 fit.
LOOKS.brain = LOOKS.orbs;
LOOKS.boost = LOOKS.motions = LOOKS.orbs;
// Experiment 014: the kinds. The brains are told by the charts.
LOOKS.rivals = LOOKS["predator-prey"];
export const FIGHTS = { attacks: "#ff9640", weaker: "#ffd84a", stronger: "#c79bff" };
export const BOOST = { on: "#ffe14a", far: "#b08a1e", leaving: "#ff9640" };

/** What prey do at every place around an orb that goes right: arrows, by `stepAt(dx, dy)`. Its third
 * number, if any, is the part of them that boosts there: where most do, the arrow is thick and yellow.
 * `color` is that of whatever stands in the middle. */
export function drawMap(canvas, radius, sight, stepAt, color = ORBS.orb) {
  const [g, width, height] = surface(canvas), reach = radius + sight, cell = Math.min(width, height) / 2 / (reach + 0.6);
  const cx = width / 2, cy = height / 2;
  g.fillStyle = "#0c0c0e"; g.fillRect(0, 0, width, height);
  g.strokeStyle = color; g.lineWidth = 1; g.globalAlpha = 0.45;
  g.beginPath(); g.arc(cx, cy, reach * cell, 0, 7); g.stroke();
  g.globalAlpha = 1;
  g.fillStyle = color;
  g.beginPath(); g.arc(cx, cy, radius * cell, 0, 7); g.fill();
  const arrow = (x, y, dx, dy, tint, thick) => { // from (x, y), y points up
    const length = Math.hypot(dx, dy), head = Math.min(4, length * 0.6) * thick / 1.5;
    if (length < 1) { g.fillStyle = tint; g.beginPath(); g.arc(x, y, 1, 0, 7); g.fill(); return; }
    const ux = dx / length, uy = -dy / length, tx = x + dx, ty = y - dy;
    g.strokeStyle = tint; g.lineWidth = thick; g.lineCap = "round";
    g.beginPath(); g.moveTo(x, y); g.lineTo(tx, ty);
    g.moveTo(tx - head * (ux - uy * 0.7), ty - head * (uy + ux * 0.7)); g.lineTo(tx, ty);
    g.lineTo(tx - head * (ux + uy * 0.7), ty - head * (uy - ux * 0.7)); g.stroke();
  };
  arrow(cx - radius * cell * 0.6, cy, radius * cell * 1.2, 0, "#fff", 2.5);
  const gap = Math.max(1, reach / 7), many = Math.floor(reach / gap);
  for (let i = -many; i <= many; i++) for (let j = -many; j <= many; j++) {
    const dx = i * gap, dy = j * gap, far = Math.hypot(dx, dy);
    if (far > reach || far < radius + gap * 0.3) continue;
    const [a, b, boosts = 0] = stepAt(dx, dy), away = (a * dx + b * dy) / far, long = gap * cell * 0.85;
    arrow(cx + dx * cell, cy - dy * cell, a * long, b * long, boosts > 0.5 ? BOOST.on : LOOKS.orbs.colors[LOOKS.orbs.level([Math.max(-1, Math.min(1, away))])], boosts > 0.5 ? 2.5 : 1.5);
  }
}

/** Orbs to scale, and around each a thin ring: from there prey sense it. */
export function drawOrbs(g, width, size, orbs, radius, sight) {
  const cell = width / size, reach = radius + sight;
  for (const [x, y] of orbs) for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
    const px = (x + dx) * cell, py = width - (y + dy) * cell;
    if (px + reach * cell < 0 || px - reach * cell > width || py + reach * cell < 0 || py - reach * cell > width) continue;
    g.fillStyle = ORBS.orb;
    g.beginPath(); g.arc(px, py, radius * cell, 0, 7); g.fill();
    if (!(sight > 0)) continue;
    g.globalAlpha = 0.45;
    g.strokeStyle = ORBS.orb; g.lineWidth = 1;
    g.beginPath(); g.arc(px, py, reach * cell, 0, 7); g.stroke();
    g.globalAlpha = 1;
  }
}

/** A square around (x, y) in cells, also where it reaches over an edge of the world. */
export function drawBody(g, width, size, x, y, side) {
  const scale = width / size, half = side / 2;
  for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
    const left = x + dx - half, low = y + dy - half;
    if (left < size && left + side > 0 && low < size && low + side > 0)
      g.fillRect(left * scale, width - (low + side) * scale, Math.max(1.5, side * scale), Math.max(1.5, side * scale));
  }
}
export const colorOf = (model, genes, width) => LOOKS[model].colors[LOOKS[model].level(genes, width)];

const FOOD = [[25, 80, 170], [150, 60, 15]]; // at full level
const foodCanvas = document.createElement("canvas");

export function drawFood(g, width, { size, foods, model }, shown = [true, true]) {
  const tints = LOOKS[model]?.food ? [LOOKS[model].food] : FOOD;
  if (foodCanvas.width !== size) foodCanvas.width = foodCanvas.height = size;
  const paint = foodCanvas.getContext("2d");
  const image = paint.createImageData(size, size);
  for (let cx = 0; cx < size; cx++) {
    for (let cy = 0; cy < size; cy++) {
      // y points up, as in the figures.
      const from = cx * size + cy, to = 4 * ((size - 1 - cy) * size + cx);
      for (let c = 0; c < 3; c++) image.data[to + c] = foods.reduce((sum, f, k) => sum + (shown[k] ? (tints[k][c] * f[from]) / 255 : 0), 0);
      image.data[to + 3] = 255;
    }
  }
  paint.putImageData(image, 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(foodCanvas, 0, 0, width, width);
}

export const creatureRadius = (scale) => Math.max(0.9, Math.min(4, scale * 0.22));

export function drawCreatures(g, width, { size, x, y, genes, model = "food-specialization", area_exponent: exponent }) {
  const look = LOOKS[model];
  const scale = width / size, radius = creatureRadius(scale);
  if (look.width) { // the largest first, so that the small stay in sight
    const order = [...genes[0].keys()].sort((a, b) => genes[0][b] - genes[0][a]);
    g.globalAlpha = 0.75;
    for (const i of order) {
      const side = look.width([genes[0][i]], exponent);
      g.fillStyle = look.colors[look.level(null, side)];
      drawBody(g, width, size, x[i], y[i], side);
    }
    g.globalAlpha = 1;
    return;
  }
  const groups = Array.from({ length: LEVELS }, () => []);
  for (let i = 0; i < x.length; i++) groups[look.level(genes.map((v) => v[i]))].push(i);
  groups.forEach((members, level) => {
    g.fillStyle = look.colors[level];
    g.beginPath();
    for (const i of members) {
      const px = x[i] * scale, py = width - y[i] * scale;
      const r = radius * look.radius(genes.map((v) => v[i]));
      g.moveTo(px + r, py);
      g.arc(px, py, r, 0, 7);
    }
    g.fill();
  });
}

export const short = (v) => (v >= 1e6 ? `${+(v / 1e6).toPrecision(3)}M` : v >= 1e4 ? `${+(v / 1e3).toPrecision(3)}k` : `${+v.toPrecision(3)}`);

export function niceTop(v) {
  const unit = 10 ** Math.floor(Math.log10(Math.max(v, 1e-9)));
  return [1, 2, 2.5, 5, 10].map((m) => m * unit).find((m) => m >= v);
}

/** Frame, grid and scales of a chart. */
export function plot(canvas, [x0, x1], top, yTicks = [0, top / 2, top], label = short, xLabel = short) {
  const [g, width, height] = surface(canvas);
  const X = (v) => PAD.left + ((v - x0) / (x1 - x0 || 1)) * (width - PAD.left - PAD.right);
  const Y = (v) => height - PAD.bottom - (v / top) * (height - PAD.top - PAD.bottom);
  g.fillStyle = QUIET;
  g.strokeStyle = GRID;
  g.lineWidth = 1;
  g.textAlign = "right";
  g.textBaseline = "middle";
  for (const tick of yTicks) {
    g.beginPath(); g.moveTo(PAD.left, Y(tick)); g.lineTo(width - PAD.right, Y(tick)); g.stroke();
    g.fillText(label(tick), PAD.left - 6, Y(tick));
  }
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  g.fillText(xLabel(x0), PAD.left, height - 5);
  g.textAlign = "right";
  g.fillText(xLabel(x1), width - PAD.right, height - 5);
  return { g, X, Y, width, height };
}

export function stroke(g, points, color, dash = []) {
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.lineJoin = "round";
  g.setLineDash(dash);
  g.beginPath();
  points.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.stroke();
  g.setLineDash([]);
}
