// Buildable parts for Tumbang Yard.
// Each part kind knows how to turn a placement (drag from A to B, or a click
// at a point) into particles and constraints in the world. Parts only ever
// add to the physics arrays; removing a part flips its particles and
// constraints dead, so indices never shift and replays stay identical.

import { makeParticle, makeConstraint } from './physics.js';

// Toolbar catalogue: key, label, what it costs in spirit (all free here),
// and the placement style the input layer uses.
export const TOOLBAR = [
  { kind: 'beam', key: '1', label: 'Beam', hint: 'Drag: strong wooden beam', drag: true },
  { kind: 'plank', key: '2', label: 'Plank', hint: 'Drag: light flat plank', drag: true },
  { kind: 'wheel', key: '3', label: 'Wheel', hint: 'Click: rolls and bounces', drag: false },
  { kind: 'motor', key: '4', label: 'Motor', hint: 'Click: powered wheel, drives right', drag: false },
  { kind: 'rope', key: '5', label: 'Rope', hint: 'Drag: sagging rope, ties things', drag: true },
  { kind: 'crate', key: '6', label: 'Crate', hint: 'Click: heavy wooden box', drag: false },
  { kind: 'weight', key: '7', label: 'Weight', hint: 'Click: iron ball, smashes', drag: false },
  { kind: 'ball', key: '8', label: 'Wrecking ball', hint: 'Drag: anchor to ball, hangs and swings', drag: true },
];

export const PART_COLORS = {
  beam: '#b07a3f',
  plank: '#d9a55f',
  wheel: '#2f3542',
  motor: '#f6c453',
  rope: '#8a6d3b',
  crate: '#c98f4e',
  weight: '#3d4451',
  ball: '#23272e',
};

let nextPartId = 1;
export function resetPartIds() {
  nextPartId = 1;
}

// Find a live particle near a point (a joint to snap to), or null.
export function nearestParticle(world, x, y, maxDist) {
  let best = -1;
  let bestD = maxDist;
  for (let i = 0; i < world.particles.length; i++) {
    const p = world.particles[i];
    if (!p.alive) continue;
    const dx = p.x - x;
    const dy = p.y - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

// A part record: kind, the particles and constraints it owns, its placement
// geometry (kept so undo can rebuild it), and per-kind extras.
function recordPart(world, kind, geom, particleIds, constraintIds, extra) {
  const part = {
    id: nextPartId++,
    kind,
    geom,
    particleIds,
    constraintIds,
    scenery: false,
    angle: 0,
    spin: 0,
    ...(extra || {}),
  };
  world.parts.push(part);
  return part;
}

// A rod's three constraints share its id, so the whole rod snaps when one
// link does. Ropes and crates are not tagged: a rope splits link by link.
function tagRodConstraints(world, part) {
  for (const id of part.constraintIds) world.constraints[id].rodPart = part.id;
}

function addParticle(world, x, y, inv, r, fr) {
  const p = makeParticle(x, y, inv, r, fr);
  world.particles.push(p);
  return world.particles.length - 1;
}

function addConstraint(world, a, b, rest, stiff, breakAt) {
  const c = makeConstraint(a, b, rest, stiff, breakAt);
  world.constraints.push(c);
  return world.constraints.length - 1;
}

// A joint is a rod endpoint: the only particles a new rod snaps to, so a
// beam chains onto another beam and never onto a crate corner or a wheel.
export function nearestJoint(world, x, y, maxDist) {
  let best = -1;
  let bestD = maxDist;
  for (let i = 0; i < world.particles.length; i++) {
    const p = world.particles[i];
    if (!p.alive || !p.joint) continue;
    const dx = p.x - x;
    const dy = p.y - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

// A rod end that lands on solid ground is pinned there: a bridge chained
// onto the ground holds instead of sliding off its own lips.
function pinIfOnGround(world, id) {
  const p = world.particles[id];
  for (const s of world.segments) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = s.x1 + dx * t;
    const cy = s.y1 + dy * t;
    if (Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2) < 10) {
      p.inv = 0;
      return;
    }
  }
}

// A rod of three particles (ends + middle so it collides along its length).
// An end that lands on an existing joint reuses that particle, so beams
// chained end to end share a joint and hold together as one structure.
function buildRod(world, kind, x1, y1, x2, y2, opts) {
  let aId = nearestJoint(world, x1, y1, 14);
  let bId = nearestJoint(world, x2, y2, 14);
  if (aId >= 0 && aId === bId) {
    aId = -1;
    bId = -1;
  }
  const ax = aId >= 0 ? world.particles[aId].x : x1;
  const ay = aId >= 0 ? world.particles[aId].y : y1;
  const bx = bId >= 0 ? world.particles[bId].x : x2;
  const by = bId >= 0 ? world.particles[bId].y : y2;
  if (aId < 0) aId = addParticle(world, x1, y1, opts.inv, opts.r, opts.fr);
  if (bId < 0) bId = addParticle(world, x2, y2, opts.inv, opts.r, opts.fr);
  world.particles[aId].joint = true;
  world.particles[bId].joint = true;
  pinIfOnGround(world, aId);
  pinIfOnGround(world, bId);
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.sqrt(dx * dx + dy * dy);
  const ids = [
    aId,
    addParticle(world, (ax + bx) / 2, (ay + by) / 2, opts.inv, opts.r, opts.fr),
    bId,
  ];
  for (const id of ids) world.particles[id].rod = true;
  const half = len / 2;
  const cons = [
    addConstraint(world, ids[0], ids[1], half, 1, opts.breakAt),
    addConstraint(world, ids[1], ids[2], half, 1, opts.breakAt),
    // The backbone: end to end, so the rod is a rigid triangle and its
    // middle cannot sag under gravity like a hinge.
    addConstraint(world, ids[0], ids[2], len, 1, opts.breakAt),
  ];
  // A rod is a smooth deck when surf is on: wheels roll along its surface,
  // not its joints. A support post leaves surf off so its top never blocks
  // the deck it holds up. A deck is one-sided-up: things stand on it from
  // above, so the push always goes to its upper side (see physics).
  if (opts.surf !== false) {
    world.constraints[cons[0]].surf = true;
    world.constraints[cons[1]].surf = true;
    world.constraints[cons[0]].surfUp = true;
    world.constraints[cons[1]].surfUp = true;
  }
  return { ids, cons, len };
}

// Drag parts: beam, plank, rope, wrecking ball. geom is {x1,y1,x2,y2};
// opts passes build options through (a support post leaves surf off, a
// cart chassis can be built heavier than a plain plank).
export function buildDragPart(world, kind, geom, opts) {
  const { x1, y1, x2, y2 } = geom;
  if (kind === 'beam') {
    const rod = buildRod(world, kind, x1, y1, x2, y2, { inv: opts && opts.inv !== undefined ? opts.inv : 1 / 2, r: 6, fr: 0.35, breakAt: 1.1, surf: opts ? opts.surf : undefined });
    const part = recordPart(world, kind, geom, rod.ids, rod.cons, { len: rod.len });
    tagRodConstraints(world, part);
    return part;
  }
  if (kind === 'plank') {
    const rod = buildRod(world, kind, x1, y1, x2, y2, { inv: opts && opts.inv !== undefined ? opts.inv : 1 / 1.2, r: 5, fr: 0.3, breakAt: 1.18 });
    const part = recordPart(world, kind, geom, rod.ids, rod.cons, { len: rod.len });
    tagRodConstraints(world, part);
    return part;
  }
  if (kind === 'rope') {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.sqrt(dx * dx + dy * dy);
    const count = Math.max(2, Math.round(len / 26));
    const ids = [];
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      ids.push(addParticle(world, x1 + dx * t, y1 + dy * t, 1 / 0.5, 3, 0.2));
    }
    // Tie each end to a nearby joint when one is in reach.
    const cons = [];
    const ends = [ids[0], ids[ids.length - 1]];
    const points = [{ x: x1, y: y1 }, { x: x2, y: y2 }];
    for (let e = 0; e < 2; e++) {
      const joint = nearestParticle(world, points[e].x, points[e].y, 16);
      if (joint >= 0 && joint !== ends[e]) {
        const jp = world.particles[joint];
        const rest = Math.sqrt((jp.x - points[e].x) ** 2 + (jp.y - points[e].y) ** 2);
        cons.push(addConstraint(world, ends[e], joint, rest, 1, 0));
      }
    }
    for (let i = 0; i < count; i++) {
      cons.push(addConstraint(world, ids[i], ids[i + 1], len / count, 0.95, 1.3));
    }
    return recordPart(world, kind, geom, ids, cons, { len });
  }
  if (kind === 'ball') {
    // A wrecking ball: a pinned anchor, a rope chain, a heavy spiked ball.
    const anchor = addParticle(world, x1, y1, 0, 4, 0);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.sqrt(dx * dx + dy * dy);
    const count = Math.max(3, Math.round(len / 26));
    const ids = [anchor];
    for (let i = 1; i < count; i++) {
      const t = i / count;
      ids.push(addParticle(world, x1 + dx * t, y1 + dy * t, 1 / 0.5, 3, 0.2));
    }
    const ballId = addParticle(world, x2, y2, 1 / 14, 22, 0.25);
    ids.push(ballId);
    const cons = [];
    for (let i = 0; i < ids.length - 1; i++) {
      cons.push(addConstraint(world, ids[i], ids[i + 1], len / count, 0.98, 0));
    }
    return recordPart(world, kind, geom, ids, cons, { ballId, anchorId: anchor, len });
  }
  return null;
}

// Click parts: wheel, motor, crate, weight. geom is {x, y}.
export function buildClickPart(world, kind, geom) {
  const { x, y } = geom;
  if (kind === 'wheel' || kind === 'motor') {
    const id = addParticle(world, x, y, 1 / 4, 17, 0.15);
    return recordPart(world, kind, geom, [id], [], { drive: kind === 'motor' ? 1400 : 0 });
  }
  if (kind === 'weight') {
    const id = addParticle(world, x, y, 1 / 12, 20, 0.25);
    return recordPart(world, kind, geom, [id], [], {});
  }
  if (kind === 'crate') {
    const half = 22;
    const corners = [
      [x - half, y - half],
      [x + half, y - half],
      [x + half, y + half],
      [x - half, y + half],
    ];
    const ids = corners.map(([cx, cy]) => addParticle(world, cx, cy, 1 / 3, 5, 0.4));
    const cons = [];
    const edge = half * 2;
    const diag = Math.sqrt(2) * edge;
    for (let i = 0; i < 4; i++) {
      const id = addConstraint(world, ids[i], ids[(i + 1) % 4], edge, 1, 0);
      // Crate faces are solid: other parts rest on the edges, so crates stack.
      world.constraints[id].surf = true;
      world.constraints[id].skin = -3;
      cons.push(id);
    }
    cons.push(addConstraint(world, ids[0], ids[2], diag, 1, 0));
    cons.push(addConstraint(world, ids[1], ids[3], diag, 1, 0));
    return recordPart(world, kind, geom, ids, cons, { size: edge });
  }
  return null;
}

// Remove a part: its particles and constraints stop simulating and drawing.
export function removePart(world, part) {
  for (const id of part.particleIds) world.particles[id].alive = false;
  for (const id of part.constraintIds) world.constraints[id].alive = false;
  part.removed = true;
  world.parts = world.parts.filter((p) => p !== part);
}

// Geometry a part was built from, for undo snapshots and scripted shots.
export function partGeometry(part) {
  return { kind: part.kind, ...part.geom };
}
