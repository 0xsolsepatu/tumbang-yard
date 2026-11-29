// Tumbang Yard world: the yard itself, its scenery, the three challenges,
// the cart and the crane ball, and the fixed-step tick that drives it all.
// A world is built from a seed plus a list of player parts, so any state can
// be rebuilt exactly — that is what undo and the scripted screenshots use.

import { makeRng, range } from './rng.js';
import { GRAVITY, STEP, stepPhysics, makeSegment, particleSpeed } from './physics.js';
import { buildDragPart, buildClickPart, removePart, partGeometry, resetPartIds } from './parts.js';

export const WORLD_W = 1280;
export const WORLD_H = 720;
export const FLOOR_Y = 640;
export const CHASM_X1 = 760;
export const CHASM_X2 = 980;
export const PIT_Y = 716;

// The three goals. progress 0..1 feeds the challenge cards; done flips the
// card green and raises the completion banner.
export function freshChallenges() {
  return [
    { id: 'bridge', title: 'Bridge the Gap', desc: 'Span the chasm and roll the cart across it', done: false, progress: 0 },
    { id: 'tower', title: 'Topple the Tower', desc: 'Knock the tower down with one ball swing', done: false, progress: 0 },
    { id: 'crate', title: 'Crate in the Zone', desc: 'Land a crate inside the yellow target zone', done: false, progress: 0 },
  ];
}

// Static ground: two floor slabs with a chasm between them, a pit floor
// under the chasm, and side walls so nothing escapes the yard.
export function buildGround() {
  return [
    makeSegment(-40, FLOOR_Y, CHASM_X1, FLOOR_Y, 0.45, 'ground'),
    makeSegment(CHASM_X2, FLOOR_Y, 1320, FLOOR_Y, 0.45, 'ground'),
    makeSegment(CHASM_X1, FLOOR_Y, CHASM_X1, PIT_Y, 0.4, 'wall'),
    makeSegment(CHASM_X2, FLOOR_Y, CHASM_X2, PIT_Y, 0.4, 'wall'),
    makeSegment(CHASM_X1 - 4, PIT_Y, CHASM_X2 + 4, PIT_Y, 0.5, 'ground'),
    makeSegment(-40, -40, -40, 760, 0.3, 'wall'),
    makeSegment(1320, -40, 1320, 760, 0.3, 'wall'),
  ];
}

// A fresh world: seeded decoration, ground, the tower scenery, the target
// zone and the start pad. Player parts are added on top by the caller.
export function makeWorld(seed) {
  resetPartIds();
  const rng = makeRng(seed);
  const world = {
    seed,
    rng,
    tick: 0,
    paused: false,
    particles: [],
    constraints: [],
    segments: buildGround(),
    parts: [],
    cart: null,
    craneBall: null,
    dust: [],
    flashes: [],
    shake: 0,
    challenges: freshChallenges(),
    completed: [],
    stats: { built: 0, broken: 0, impacts: 0 },
    undoStack: [],
    hills: [
      { base: 560, amp: 46, freq: 0.004, phase: range(rng, 0, 6) },
      { base: 600, amp: 30, freq: 0.007, phase: range(rng, 0, 6) },
    ],
    clouds: Array.from({ length: 5 }, () => ({
      x: range(rng, 0, WORLD_W),
      y: range(rng, 50, 170),
      s: range(rng, 0.7, 1.4),
      v: range(rng, 2, 6),
    })),
    target: { x1: 1000, x2: 1100, y: FLOOR_Y },
    startPad: { x: 60, y: FLOOR_Y },
    towerTop: null,
  };
  buildTower(world);
  return world;
}

// The tower: two crates side by side with a third centred on top. The
// crates sit 60 apart so their corner particles just touch, and the top
// crate rests on the two base crates' solid top edges. The top crate is
// tracked for the topple challenge.
function buildTower(world) {
  const base1 = buildClickPart(world, 'crate', { x: 1140, y: FLOOR_Y - 27 });
  const base2 = buildClickPart(world, 'crate', { x: 1200, y: FLOOR_Y - 27 });
  const top = buildClickPart(world, 'crate', { x: 1170, y: FLOOR_Y - 71 });
  for (const part of [base1, base2, top]) part.scenery = true;
  const topParticle = world.particles[top.particleIds[0]];
  world.towerTop = {
    partId: top.id,
    particleId: top.particleIds[0],
    startX: topParticle.x,
    startY: topParticle.y,
  };
}

// The cart: a plank chassis on two powered wheels, spawned on the start pad.
// It drives itself right; the player only decides where it can go. The
// chassis is built heavy so its weight holds both wheels on the ground and
// the drive cannot pitch it into a permanent wheelie.
export function spawnCart(world) {
  if (world.cart) return world.cart;
  const chassis = buildDragPart(world, 'plank', { x1: 70, y1: 596, x2: 130, y2: 596 }, { inv: 1 / 3 });
  const wheelL = buildClickPart(world, 'wheel', { x: 84, y: 620 });
  const wheelR = buildClickPart(world, 'wheel', { x: 118, y: 620 });
  wheelL.drive = 1200;
  wheelR.drive = 1200;
  for (const part of [chassis, wheelL, wheelR]) part.scenery = true;
  // Axles: hold each wheel under its chassis end, at their built distance
  // so they start unloaded. Diagonal braces make the frame rigid: without
  // them the axles swing horizontal, the wheels stop holding the chassis
  // up, and the cart drags itself apart.
  const axleL = world.constraints.length;
  world.constraints.push({
    a: chassis.particleIds[0], b: wheelL.particleIds[0], rest: 28, stiff: 1, breakAt: 0, stress: 0, stressTicks: 0, alive: true,
  });
  const axleR = world.constraints.length;
  world.constraints.push({
    a: chassis.particleIds[2], b: wheelR.particleIds[0], rest: 28, stiff: 1, breakAt: 0, stress: 0, stressTicks: 0, alive: true,
  });
  const braceL = world.constraints.length;
  world.constraints.push({
    a: chassis.particleIds[0], b: wheelR.particleIds[0], rest: 54, stiff: 1, breakAt: 0, stress: 0, stressTicks: 0, alive: true,
  });
  const braceR = world.constraints.length;
  world.constraints.push({
    a: chassis.particleIds[2], b: wheelL.particleIds[0], rest: 54, stiff: 1, breakAt: 0, stress: 0, stressTicks: 0, alive: true,
  });
  chassis.constraintIds.push(axleL, axleR, braceL, braceR);
  world.cart = {
    chassisId: chassis.id,
    partIds: [chassis.id, wheelL.id, wheelR.id],
    wheelIds: [wheelL.particleIds[0], wheelR.particleIds[0]],
    particleIds: [...chassis.particleIds, wheelL.particleIds[0], wheelR.particleIds[0]],
    maxX: 100,
    powered: true,
  };
  return world.cart;
}

// The crane ball: hangs from a fixed anchor left of the tower, at the
// tower's mid-height, so a swing carries it square into the tower's side.
// At rest it hangs straight below its anchor, clear of the tower.
export function swingCraneBall(world) {
  if (!world.craneBall) {
    const part = buildDragPart(world, 'ball', { x1: 1080, y1: 56, x2: 1080, y2: 587 });
    part.scenery = true;
    world.craneBall = { partId: part.id, ballId: part.ballId, released: false };
  }
  const ball = world.particles[world.craneBall.ballId];
  // Verlet shove: move the previous position back so the ball gains speed.
  // 5.0 px/tick is about 600 px/s: hard enough to scatter the tower's
  // crates instead of just shoving the top one sideways.
  ball.ox = ball.x - 5.0;
  ball.oy = ball.y;
  world.craneBall.released = true;
  return world.craneBall;
}

// Drop a crate from the sky over the middle of the yard; the player guides
// it with deflectors into the target zone. It is the player's crate, so it
// counts for the crate challenge and for undo.
export function dropCrate(world) {
  return buildClickPart(world, 'crate', { x: 640, y: 60 });
}

// Snapshot the player's own parts (not scenery, cart or ball) for undo.
export function snapshotParts(world) {
  return world.parts
    .filter((p) => !p.scenery)
    .map((p) => partGeometry(p));
}

export function pushUndo(world) {
  world.undoStack.push(snapshotParts(world));
  if (world.undoStack.length > 50) world.undoStack.shift();
}

// Rebuild the world from a parts list: same seed, same scenery, same result.
export function rebuildFromParts(seed, partsList) {
  const world = makeWorld(seed);
  for (const geom of partsList) {
    const { kind, ...rest } = geom;
    if (rest.x1 !== undefined) buildDragPart(world, kind, rest);
    else buildClickPart(world, kind, rest);
  }
  world.stats.built = partsList.length;
  return world;
}

export function undo(world) {
  if (world.undoStack.length === 0) return world;
  const partsList = world.undoStack.pop();
  const fresh = rebuildFromParts(world.seed, partsList);
  fresh.undoStack = world.undoStack;
  return fresh;
}

// One fixed tick: physics, then challenge checks, then cosmetic decay.
export function tickWorld(world) {
  world.tick += 1;
  const events = [];
  // Motor drive: powered wheels and cart wheels push right.
  const drive = new Array(world.particles.length).fill(null);
  for (const part of world.parts) {
    if (!part.drive) continue;
    for (const id of part.particleIds) {
      if (world.particles[id].alive) drive[id] = [part.drive, 0];
    }
  }
  stepPhysics(world.particles, world.constraints, world.segments, events, drive);
  // Speed limit for the cart: a wheelie lifts a wheel off the ground, and
  // an airborne wheel feels no friction, so without a cap the drive would
  // run the cart away to absurd speeds and smash the tower on arrival.
  if (world.cart) {
    const MAX_CART_SPEED = 260;
    for (const id of world.cart.wheelIds) {
      const p = world.particles[id];
      if (!p.alive) continue;
      const vx = (p.x - p.ox) / STEP;
      const vy = (p.y - p.oy) / STEP;
      const speed = Math.sqrt(vx * vx + vy * vy);
      if (speed > MAX_CART_SPEED) {
        const k = MAX_CART_SPEED / speed;
        p.ox = p.x - (p.x - p.ox) * k;
        p.oy = p.y - (p.y - p.oy) * k;
      }
    }
  }
  handleEvents(world, events);
  updateChallenges(world);
  // Dust and flashes fade; clouds drift; shake settles.
  for (const d of world.dust) {
    d.life -= 1;
    d.x += d.vx;
    d.y += d.vy;
    d.vy -= 0.02;
  }
  world.dust = world.dust.filter((d) => d.life > 0);
  for (const f of world.flashes) f.life -= 1;
  world.flashes = world.flashes.filter((f) => f.life > 0);
  for (const c of world.clouds) {
    c.x += c.v * (STEP * 60);
    if (c.x > WORLD_W + 120) c.x = -120;
  }
  world.shake *= 0.86;
  if (world.shake < 0.2) world.shake = 0;
}

function handleEvents(world, events) {
  for (const e of events) {
    if (e.type === 'break') {
      world.stats.broken += 1;
      spawnDust(world, e.x, e.y, 10, 0.9);
      world.flashes.push({ x: e.x, y: e.y, life: 10, size: 26 });
      world.shake = Math.max(world.shake, 5);
    } else if (e.type === 'impact') {
      world.stats.impacts += 1;
      if (e.mag > 3.2) {
        spawnDust(world, e.x, e.y, 5, 0.6);
        world.flashes.push({ x: e.x, y: e.y, life: 6, size: 14 + e.mag * 2 });
        if (e.mag > 6) world.shake = Math.max(world.shake, Math.min(8, e.mag * 0.8));
      }
    }
  }
}

function spawnDust(world, x, y, count, spread) {
  for (let i = 0; i < count; i++) {
    const a = world.rng() * Math.PI * 2;
    const sp = 0.4 + world.rng() * 1.6;
    world.dust.push({
      x, y,
      vx: Math.cos(a) * sp * spread,
      vy: Math.sin(a) * sp * spread - 0.4,
      life: 26 + Math.floor(world.rng() * 18),
      size: 3 + world.rng() * 5,
    });
  }
}

function updateChallenges(world) {
  const [bridge, tower, crate] = world.challenges;
  // Bridge: the cart has crossed to the far floor. Crossing cuts the cart's
  // drive: it has arrived, so it rolls to a stop instead of ploughing on
  // into the tower.
  if (world.cart && !bridge.done) {
    let cartX = 0;
    let cartY = 0;
    for (const id of world.cart.particleIds) {
      const p = world.particles[id];
      if (p.alive && p.x > cartX) { cartX = p.x; cartY = p.y; }
    }
    world.cart.maxX = Math.max(world.cart.maxX, cartX);
    bridge.progress = Math.min(1, Math.max(0, (world.cart.maxX - 100) / 900));
    if (cartX > 1000 && cartY < FLOOR_Y - 4) {
      completeChallenge(world, bridge);
      for (const part of world.parts) {
        if (world.cart.partIds.includes(part.id)) part.drive = 0;
      }
      world.cart.powered = false;
    }
  }
  // Tower: the top crate has moved or fallen.
  if (world.towerTop && !tower.done) {
    const p = world.particles[world.towerTop.particleId];
    if (p.alive) {
      const moved = Math.sqrt((p.x - world.towerTop.startX) ** 2 + (p.y - world.towerTop.startY) ** 2);
      tower.progress = Math.min(1, moved / 60);
      if (moved > 60 || p.y > FLOOR_Y - 10) completeChallenge(world, tower);
    }
  }
  // Crate: any crate rests inside the target zone.
  if (!crate.done) {
    let best = 1e9;
    for (const part of world.parts) {
      if (part.kind !== 'crate' || part.scenery) continue;
      for (const id of part.particleIds) {
        const p = world.particles[id];
        if (!p.alive) continue;
        const cx = (world.target.x1 + world.target.x2) / 2;
        const d = Math.abs(p.x - cx);
        if (d < best) best = d;
        const inside = p.x > world.target.x1 && p.x < world.target.x2 && p.y > FLOOR_Y - 60 && p.y < FLOOR_Y + 4;
        if (inside && particleSpeed(p) < 40) completeChallenge(world, crate);
      }
    }
    if (best < 1e9) crate.progress = Math.min(1, Math.max(0, 1 - best / 640));
  }
}

function completeChallenge(world, challenge) {
  if (challenge.done) return;
  challenge.done = true;
  challenge.progress = 1;
  world.completed.push({ id: challenge.id, tick: world.tick });
}

// Remove every player part and transient object, back to the fresh yard.
export function clearPlayerParts(world) {
  pushUndo(world);
  const cartParts = world.cart ? world.cart.partIds : [];
  const ballPart = world.craneBall ? world.craneBall.partId : -1;
  for (const part of [...world.parts]) {
    if (!part.scenery || cartParts.includes(part.id) || part.id === ballPart) {
      removePart(world, part);
    }
  }
  world.cart = null;
  world.craneBall = null;
  world.challenges = freshChallenges();
  world.completed = [];
}
