// Tumbang Yard scripted shots: deterministic scenes for the screenshots.
// Each shot rebuilds the yard from a fixed seed, places a fixed set of parts
// with exact coordinates, runs the simulation a fixed number of ticks, and
// freezes. Same seed plus same script always gives the same picture, so the
// screenshots are reproducible renders of the game's own code.

import { tickWorld, spawnCart, swingCraneBall, dropCrate } from './world.js';
import { buildDragPart, buildClickPart } from './parts.js';

export const SHOT_COUNT = 4;

// The bridge: a trestle deck across the chasm. Three beams chained end to
// end share joints; two posts stand on the pit floor under the joints, so
// the deck rests on the lips and the posts instead of floating in the air.
function buildBridge(world) {
  buildDragPart(world, 'beam', { x1: 744, y1: 636, x2: 832, y2: 630 });
  buildDragPart(world, 'beam', { x1: 832, y1: 630, x2: 908, y2: 630 });
  buildDragPart(world, 'beam', { x1: 908, y1: 630, x2: 984, y2: 636 });
  buildDragPart(world, 'beam', { x1: 832, y1: 712, x2: 832, y2: 630 }, { surf: false });
  buildDragPart(world, 'beam', { x1: 908, y1: 712, x2: 908, y2: 630 }, { surf: false });
}

// A launch ramp the cart can climb and fly off: a steep beam up to a flat
// top, with a post under the flat top's far end standing on the pit floor.
// Kept to single surfaces on purpose: an earlier version braced the slope
// with a parallel plank and a diagonal right under it, and the wheel ground
// against all three at once and crawled up the ramp at 15 px/s.
function buildRamp(world) {
  buildDragPart(world, 'beam', { x1: 600, y1: 648, x2: 740, y2: 540 });
  buildDragPart(world, 'beam', { x1: 740, y1: 540, x2: 800, y2: 540 });
  buildDragPart(world, 'beam', { x1: 800, y1: 712, x2: 800, y2: 540 }, { surf: false });
}

const SHOTS = {
  // 1 — Cover: the bridge mid-load, the cart crossing, toolbar visible.
  1: {
    label: 'bridge crossing',
    ticks: 480,
    setup(world) {
      buildBridge(world);
      spawnCart(world);
    },
  },
  // 2 — The tower mid-collapse: the wrecking ball has just smashed into it.
  2: {
    label: 'tower collapse',
    ticks: 160,
    setup(world) {
      swingCraneBall(world);
    },
  },
  // 3 — The cart mid-flight off a player-built ramp over the chasm.
  3: {
    label: 'ramp flight',
    ticks: 490,
    setup(world) {
      buildRamp(world);
      spawnCart(world);
    },
  },
  // 4 — The result: the cart has crossed, the bridge challenge is complete
  // and the banner is up, with the player's bridge still standing.
  4: {
    label: 'challenge complete',
    ticks: 980,
    setup(world) {
      buildBridge(world);
      spawnCart(world);
    },
  },
};

export function shotLabel(n) {
  return (SHOTS[n] && SHOTS[n].label) || 'unknown';
}

// Run one shot: fixed setup, then exactly N fixed ticks. Returns the world
// frozen at the moment the screenshot should be taken.
export function runShot(world, n) {
  const shot = SHOTS[n];
  if (!shot) return world;
  shot.setup(world);
  for (let i = 0; i < shot.ticks; i++) tickWorld(world);
  world.paused = true;
  return world;
}

// A dropped crate for the crate challenge, used by the interactive game
// rather than the shots.
export function shotDropCrate(world) {
  return dropCrate(world);
}
