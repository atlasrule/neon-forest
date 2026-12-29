// The history of this land, in the order it happened. Everything that shows rock, or grows on it, asks here.
//   1. A river plain sinks slowly: sand and clay by turns, one very thick sand among them (the cap).
//   2. The pile is lifted once, a little higher towards the sea, and cracks: two faults.
//   3. Rain and streams strip it back. Where the cap still holds there is a high plain, and it ends in one long scarp; every stream falls over it.
//   4. Lava rises along one of the faults, a dyke, and runs out over the low ground at the shore, thinner and faster cooled the further it got.
//   5. The sea planes the shore down to a shelf and leaves the hardest of it as headlands.
// This file needs nothing from the others, so that the land can be carved with it.
const hash = (a) => {
  const s = Math.sin(a * 127.1 + 45.95) * 43758.5453;
  return s - Math.floor(s);
};
export const LOW = -20,
  HIGH = 40,
  STEP = 0.02,
  CAP = 10; // the top of the cap, in metres of the pile
export const beds = [],
  which = new Int16Array(Math.ceil((HIGH - LOW) / STEP));
{
  let n = 0;
  const r = () => hash(n++),
    bed = (y, t, sand, hard) =>
      beds.push({
        y,
        t,
        hard: hard ?? (sand ? 0.66 + 0.34 * r() : 0.08 + 0.34 * r()),
        tone: sand ? 0.55 + 0.45 * r() : 0.4 * r(),
        gap: Math.min(1.5, Math.max(0.34, t * (0.8 + 0.4 * r()))), // from joint to joint: about as far as the bed is thick
        o: r() * 9,
      }),
    fill = (y, end) => {
      let sand = true;
      while (y < end) {
        for (let i = 0, k = sand ? 1 + ((r() * 2.6) | 0) : 1 + ((r() * 3) | 0); i < k && y < end; i++) {
          let t = sand ? 0.55 + 1.15 * r() * r() + 0.2 * r() : 0.13 + 0.26 * r();
          if (end - y - t < 0.15) t = end - y;
          bed(y, t, sand);
          y += t;
        }
        sand = !sand;
      }
    };
  fill(LOW, CAP - 3.5);
  // under the cap lies tight clay: what seeps through the sand comes out on top of it
  for (let i = 0, y = CAP - 3.5; i < 4; i++, y += 0.3) bed(y, 0.3, false, 0.1 + 0.08 * i);
  bed(CAP - 2.3, 2.3, true, 0.97);
  bed(CAP, 0.24, false, 0.2);
  fill(CAP + 0.24, HIGH);
  for (let i = 0, b = 0; i < which.length; i++) {
    while (b < beds.length - 1 && beds[b + 1].y <= LOW + i * STEP) b++;
    which[i] = b;
  }
}
export const bedAt = (Y) => beds[which[Math.min(which.length - 1, Math.max(0, ((Y - LOW) / STEP) | 0))]];
// tilt: the pile sinks inland and a little to one side. lips: where the streams go over the edge, always off the top of the cap.
// faults: { x, z, dx, dz, off, throw }: a line, and how far the side beyond it has slipped
export const TILT = [0.022, -0.045];
export function lieIn({ lips, faults }, x, y, z) {
  let s = 0,
    w = 0;
  for (const l of lips) {
    const q = 1 / ((l.x - x) ** 2 + (l.z - z) ** 2 + 500);
    s += q * (l.y + TILT[0] * (x - l.x) + TILT[1] * (z - l.z));
    w += q;
  }
  let Y = y - (w ? s / w : 0) + CAP - 0.04;
  for (const f of faults) if ((x - f.x) * f.dz - (z - f.z) * f.dx > f.off) Y += f.throw;
  return Y;
}
// how well the ground resists at this level of the pile, over the metre or two that matter to soil and slope: 0 clay, 1 sandstone
const SOFT = new Float32Array(which.length);
{
  const R = Math.round(0.8 / STEP);
  let s = 0;
  const h = (i) => beds[which[Math.min(which.length - 1, Math.max(0, i))]].hard;
  for (let i = -R; i <= R; i++) s += h(i);
  for (let i = 0; i < which.length; i++) {
    SOFT[i] = s / (2 * R + 1);
    s += h(i + R + 1) - h(i - R);
  }
}
export const firm = (Y) => SOFT[Math.min(which.length - 1, Math.max(0, ((Y - LOW) / STEP) | 0))];

// Where the bedrock comes to light. On any slope the beds run out into the air one after another; the hard ones stay behind as ledges, as long as the soil over
// them is thin. So this needs no list of places: only the ground, how steep it is, and which bed lies there. Y: the ground's height in the pile.
// Answer: how far the rock stands above the ground, below 0 where earth covers it
export function emerge(Y, steep, thin) {
  const b = bedAt(Y);
  if (b.hard < 0.55) return -1;
  const m = thin + Math.min(0.42, steep * 1.15) + (b.hard - 0.8) * 0.35;
  if (m < 0.27) return -1;
  const k = Math.min(1, (m - 0.27) / 0.2);
  // it reaches up to the bed's own top: a step at the foot, nothing at the upper end
  const up = b.y + b.t - Y;
  return up * Math.min(1, 0.95 / b.t) * k + 0.06 * k - 0.45 * (1 - k);
}
