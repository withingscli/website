import { clamp, seededRandom, TAU } from "./maths.js";

const bump = (x, centre, width) => Math.exp(-(((x - centre) / width) ** 2));
export function heartbeat(position) {
  const x = position - Math.floor(position);
  return 0.11 * bump(x, 0.22, 0.035) - 0.14 * bump(x, 0.345, 0.012) + bump(x, 0.375, 0.014)
    - 0.3 * bump(x, 0.41, 0.014) + 0.2 * bump(x, 0.6, 0.05);
}

function arc(out, radius, height, from, to, spacing, strength) {
  const count = Math.max(1, Math.round((Math.abs(to - from) * radius) / spacing));
  for (let index = 0; index < count; index += 1) {
    out.push(radius, from + ((index + 0.5) / count) * (to - from), height, strength);
  }
}

function place(out, x, y, z, strength) {
  out.push(Math.hypot(x, z), Math.atan2(x, z), y, strength);
}

export const FIGURES = {
  orbit() {},

  gauges(out, { values, from = 0.42, to = 1.56, radius = 0.6 }) {
    values.forEach((value, index) => {
      const height = from + (index / Math.max(1, values.length - 1)) * (to - from);
      const tint = index % 2 ? -1 : 1;
      const start = -Math.PI * 0.62;
      for (let row = 0; row < 3; row += 1) {
        arc(out, radius, height + (row - 1) * 0.021, start, start + TAU * clamp(value), 0.021, 1.05 * tint);
      }
      arc(out, radius, height, start + TAU * clamp(value), start + TAU, 0.036, 0.26 * tint);
    });
  },

  trace(out, { beats = 6, height = 1.3, reach = 0.34, radius = 0.62 }) {
    const steps = 9000, spacing = 0.0125;
    let travelled = spacing, previous = heartbeat(0) * reach;
    for (let index = 0; index < steps; index += 1) {
      const turned = index / steps, lift = heartbeat(turned * beats) * reach;
      travelled += Math.hypot((TAU * radius) / steps, lift - previous);
      previous = lift;
      if (travelled < spacing) continue;
      travelled = 0;
      const tint = lift > reach * 0.3 ? -1 : 1;
      out.push(radius, turned * TAU, height + lift, 0.95 * tint);
      out.push(radius + 0.01, turned * TAU, height + lift - 0.014, 0.45 * tint);
    }
    arc(out, radius, height - reach * 0.5, 0, TAU, 0.03, 0.22);
    arc(out, radius, height + reach * 1.12, 0, TAU, 0.03, 0.22);
  },

  pressure(out, { systolic, diastolic, full = 200, radius = 0.56 }) {
    for (let row = 0; row < 15; row += 1) arc(out, radius, 0.16 + row * 0.108, 0, TAU, 0.027, row % 2 ? -0.55 : 0.55);
    [[systolic, 1.34, -1], [diastolic, 1.22, 1]].forEach(([value, height, tint]) => {
      const start = -Math.PI * 0.62;
      for (let row = 0; row < 4; row += 1) {
        arc(out, radius + 0.16, height + row * 0.019, start, start + (TAU * value) / full, 0.02, 1.2 * tint);
      }
      arc(out, radius + 0.16, height + 0.028, start + (TAU * value) / full, start + TAU, 0.034, 0.3 * tint);
    });
  },

  night(out, { stages, radius = 0.62, base = 0.62, step = 0.23 }) {
    const total = stages.reduce((sum, [, minutes]) => sum + minutes, 0);
    let turned = 0;
    stages.forEach(([level, minutes], index) => {
      const from = turned * TAU, to = (turned + minutes / total) * TAU;
      const height = base + level * step;
      const tint = level < 1 || level === 2 ? -1 : 1;
      for (let row = 0; row < 4; row += 1) arc(out, radius, height + row * 0.019, from, to, 0.021, 1.1 * tint);
      for (let below = base - 0.1; below < height - 0.03; below += 0.06) arc(out, radius, below, from, to, 0.05, 0.24 * tint);
      const next = stages[(index + 1) % stages.length][0];
      const low = base + Math.min(level, next) * step, high = base + Math.max(level, next) * step;
      for (let between = low; between < high; between += 0.02) out.push(radius, to, between, 0.85);
      turned += minutes / total;
    });
  },

  terrain(out, { stages, width = 2.5, step = 0.13 }) {
    const total = stages.reduce((sum, [, minutes]) => sum + minutes, 0);
    let passed = 0;
    stages.forEach(([level, minutes]) => {
      const from = (passed / total - 0.5) * width, to = ((passed + minutes) / total - 0.5) * width;
      const height = 0.05 + level * step, tint = level < 1 || level === 2 ? -1 : 1;
      const columns = Math.max(1, Math.round((to - from) / 0.026));
      for (let column = 0; column < columns; column += 1) {
        const x = from + ((column + 0.5) / columns) * (to - from);
        for (let z = -0.40; z <= 0.42; z += 0.052) place(out, x, height, z, (z > 0.39 ? 1.4 : 0.6) * tint);
        for (let y = height - 0.03; y > 0; y -= 0.034) place(out, x, y, 0.42, 0.7 * tint);
      }
      passed += minutes;
    });
  },

  month(out, { days, radius = 1.02, reach = 0.95 }) {
    const highest = Math.max(...days);
    const share = TAU / days.length;
    days.forEach((steps, day) => {
      const from = day * share + share * 0.14, to = (day + 1) * share - share * 0.14;
      const tall = (steps / highest) * reach, tint = steps / highest > 0.7 ? -1 : 1;
      for (let y = 0.012; y < tall; y += 0.034) arc(out, radius, y, from, to, 0.03, 0.5 * tint);
      for (const y of [tall, tall + 0.016]) arc(out, radius, y, from, to, 0.022, 1.35 * tint);
    });
    arc(out, radius + 0.09, 0.012, 0, TAU, 0.05, 0.3);
  },
};

export function spareOrbits(target, start, count) {
  const random = seededRandom(start + 17);
  for (let index = start; index < count; index += 1) {
    const near = random() < 0.35;
    const radius = near ? 0.75 + random() * 0.5 : 1.2 + random() * 2.2;
    target.set(
      [radius, random() * TAU, near ? random() * 2 : random() ** 1.6 * 2.3, (random() < 0.45 ? 0.05 + random() * 0.3 : 0.02) * (random() < 0.3 ? -1 : 1)],
      index * 4,
    );
  }
}
