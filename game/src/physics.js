// Tumbang Yard physics: a small verlet particle engine written for this game.
// Particles carry position and previous position; constraints hold them apart
// at fixed distances; static segments are the ground, walls and ramps.
// Everything runs on plain arrays in insertion order so a seeded world is
// bit-for-bit reproducible from one run to the next.

export const GRAVITY = 900; // pixels per second squared
export const STEP = 1 / 120; // fixed simulation step, seconds
export const AIR_DRAG = 0.999; // velocity kept each tick
export const CONSTRAINT_PASSES = 4; // relaxation passes per tick

// A point mass. inv is inverse mass (0 = pinned in place), r is the
// collision radius, fr the surface friction, alive lets parts be removed
// without renumbering the array (indices stay stable, runs stay identical).
export function makeParticle(x, y, inv, r, fr) {
  return { x, y, ox: x, oy: y, inv, r, fr, alive: true };
}

// A distance link between two particles. stiff 1 is rigid, lower values
// sag. breakAt is the stretch ratio that snaps the link (0 = never breaks);
// stress is this tick's stretch, stressTicks counts consecutive over-stress.
export function makeConstraint(a, b, rest, stiff, breakAt) {
  return { a, b, rest, stiff, breakAt, stress: 0, stressTicks: 0, alive: true };
}

// A static ground piece. kind is 'ground', 'wall' or 'ramp' for rendering.
export function makeSegment(x1, y1, x2, y2, fr, kind) {
  return { x1, y1, x2, y2, fr, kind: kind || 'ground' };
}

// One simulation tick. events collects {type, x, y, mag} for sound, dust
// and shake; callers drain it after each tick.
export function stepPhysics(particles, constraints, segments, events, drive) {
  const dt2 = STEP * STEP;
  const gStep = GRAVITY * dt2;

  // 1. Integrate: verlet with gravity, air drag and motor drive.
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (!p.alive || p.inv === 0) continue;
    const vx = (p.x - p.ox) * AIR_DRAG;
    const vy = (p.y - p.oy) * AIR_DRAG;
    p.ox = p.x;
    p.oy = p.y;
    p.x += vx + (drive && drive[i] ? drive[i][0] : 0) * dt2;
    p.y += vy + gStep + (drive && drive[i] ? drive[i][1] : 0) * dt2;
  }

  // 2. Relax constraints several times; a link past its break stretch snaps.
  for (let pass = 0; pass < CONSTRAINT_PASSES; pass++) {
    for (let i = 0; i < constraints.length; i++) {
      const c = constraints[i];
      if (!c.alive) continue;
      const pa = particles[c.a];
      const pb = particles[c.b];
      if (!pa.alive || !pb.alive) continue;
      let dx = pb.x - pa.x;
      let dy = pb.y - pa.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 0.0001;
      const stretch = Math.abs(dist - c.rest) / c.rest;
      if (pass === 0) {
        c.stress = stretch;
        if (c.breakAt > 0 && stretch > c.breakAt * 0.55) {
          c.stressTicks += 1;
          if (stretch > c.breakAt && c.stressTicks >= 2) {
            c.alive = false;
            // A rod snaps as a whole: every link with its tag goes with it.
            if (c.rodPart !== undefined) {
              for (const other of constraints) {
                if (other.alive && other.rodPart === c.rodPart) other.alive = false;
              }
            }
            events.push({ type: 'break', x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2, mag: 1 });
            continue;
          }
        } else {
          c.stressTicks = 0;
        }
      }
      const diff = ((dist - c.rest) / dist) * c.stiff;
      const wSum = pa.inv + pb.inv;
      if (wSum === 0) continue;
      const wa = pa.inv / wSum;
      const wb = pb.inv / wSum;
      pa.x += dx * diff * wa;
      pa.y += dy * diff * wa;
      pb.x -= dx * diff * wb;
      pb.y -= dy * diff * wb;
    }
  }

  // 3. Collide particles with static segments. A particle's slide is rubbed
  // at most once per tick, however many surfaces it touches: a wheel wedged
  // between a beam, a plank and a brace would otherwise be braked three
  // times over and grind to a crawl.
  const frictionDone = new Set();
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (!p.alive || p.inv === 0) continue;
    for (let s = 0; s < segments.length; s++) {
      collideParticleSegment(p, segments[s], events, 0, null, !frictionDone.has(p) ? frictionDone : null);
    }
  }

  // 3b. Collide particles with rod surfaces: a beam or plank is a smooth deck,
  // not just its three particles, so wheels roll over it instead of dipping
  // between the joints. A rod's own endpoint particles skip its surface.
  // A crate edge is a solid face: its skin is thin, so stacked crates sit
  // flush instead of floating on their corner radii.
  // A joint shared by two surfaces is an interior point of one continuous
  // surface: a wheel crossing it meets the next surface, never the joint
  // itself, so endpoint contacts at shared joints are skipped.
  const sharedJoints = new Set();
  {
    const degree = new Map();
    for (const con of constraints) {
      if (!con.alive || !con.surf) continue;
      for (const id of [con.a, con.b]) degree.set(id, (degree.get(id) || 0) + 1);
    }
    for (const [id, d] of degree) if (d >= 2) sharedJoints.add(id);
  }
  for (let c = 0; c < constraints.length; c++) {
    const con = constraints[c];
    if (!con.alive || !con.surf) continue;
    const pa = particles[con.a];
    const pb = particles[con.b];
    if (!pa.alive || !pb.alive) continue;
    const surf = { x1: pa.x, y1: pa.y, x2: pb.x, y2: pb.y, fr: 0.4, kind: 'deck', a: con.a, b: con.b, up: con.surfUp === true };
    for (let i = 0; i < particles.length; i++) {
      if (i === con.a || i === con.b) continue;
      const p = particles[i];
      if (!p.alive || p.inv === 0) continue;
      collideParticleSegment(p, surf, events, con.skin === undefined ? 5 : con.skin, sharedJoints, !frictionDone.has(p) ? frictionDone : null);
    }
  }

  // 4. Collide particles with each other (circles). Rod particles (beam and
  // plank joints and middles) skip this: their surface is the rod's surf
  // segment, so a wheel rolls along a beam instead of wedging on its joints.
  for (let i = 0; i < particles.length; i++) {
    const a = particles[i];
    if (!a.alive || a.rod) continue;
    for (let j = i + 1; j < particles.length; j++) {
      const b = particles[j];
      if (!b.alive || b.rod) continue;
      const minDist = a.r + b.r;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDist * minDist || d2 === 0) continue;
      const dist = Math.sqrt(d2);
      const overlap = (minDist - dist) / dist;
      const wSum = a.inv + b.inv;
      if (wSum === 0) continue;
      const wa = a.inv / wSum;
      const wb = b.inv / wSum;
      a.x -= dx * overlap * wa;
      a.y -= dy * overlap * wa;
      b.x += dx * overlap * wb;
      b.y += dy * overlap * wb;
      const impact = Math.abs((b.x - b.ox) - (a.x - a.ox)) + Math.abs((b.y - b.oy) - (a.y - a.oy));
      if (impact > 1.6) {
        events.push({ type: 'impact', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, mag: impact });
      }
    }
  }
}

// Push a particle out of a segment and rub off its sliding speed. extraR
// thickens the segment (a rod deck reads wider than its centre line).
// sharedJoints, when given, names particles where two surfaces meet: a
// contact whose closest point is such a joint is the next surface's job.
// frictionSet, when given, is a per-tick set of particles already rubbed:
// a particle in it is pushed out but not rubbed again (its slide is rubbed
// at most once per tick); pass null to skip the rub for this contact.
export function collideParticleSegment(p, seg, events, extraR, sharedJoints, frictionSet) {
  const thick = p.r + (extraR || 0);
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p.x - seg.x1) * dx + (p.y - seg.y1) * dy) / len2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  if (sharedJoints && seg.a !== undefined) {
    if ((t === 0 && sharedJoints.has(seg.a)) || (t === 1 && sharedJoints.has(seg.b))) return;
  }
  const cx = seg.x1 + dx * t;
  const cy = seg.y1 + dy * t;
  // The push direction is the segment's perpendicular facing the side the
  // particle came from (its previous position). A resting particle that
  // sinks a hair under the line is pushed back up, never driven through it.
  const segLen = Math.sqrt(len2) || 1;
  let nx = -dy / segLen;
  let ny = dx / segLen;
  const cameX = p.ox - cx;
  const cameY = p.oy - cy;
  const approach = cameX * nx + cameY * ny;
  if (approach < 0) {
    nx = -nx;
    ny = -ny;
  } else if (approach === 0 && Math.abs(dx) >= Math.abs(dy) && ny > 0) {
    // No approach direction (a part built exactly on the line): flat ground
    // pushes up, so a crate built on the floor stays on it.
    nx = -nx;
    ny = -ny;
  }
  if (seg.up) {
    // A deck is a surface you stand on from above: the push always goes to
    // its upper side, however the particle got underneath it. Without this
    // a wheel rolling on the floor into a ramp rising from the floor is
    // pushed DOWN under the beam (it approached from below) and wedges
    // there instead of climbing onto the deck.
    if (ny > 0 || (ny === 0 && nx > 0)) {
      nx = -nx;
      ny = -ny;
    }
  }
  const dist = Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2);
  if (dist >= thick) return;
  const push = thick - dist;
  p.x += nx * push;
  p.y += ny * push;
  // Friction: bleed the tangential part of the velocity, damp the bounce.
  // The keep factor is gentle per tick so wheels can still roll and a
  // sliding crate stops in a fraction of a second, not instantly. When the
  // caller passes no friction set, the slide is left alone (the particle
  // already rubbed against another surface this tick).
  const vx = p.x - p.ox;
  const vy = p.y - p.oy;
  const vn = vx * nx + vy * ny;
  const tx = vx - vn * nx;
  const ty = vy - vn * ny;
  const grip = frictionSet === null ? 1 : Math.max(0.85, Math.min(0.995, 1 - (seg.fr + p.fr) * 0.08));
  if (frictionSet) frictionSet.add(p);
  const nvx = tx * grip + vn * nx * 0.2;
  const nvy = ty * grip + vn * ny * 0.2;
  p.ox = p.x - nvx;
  p.oy = p.y - nvy;
  const speed = Math.abs(vx) + Math.abs(vy);
  if (speed > 2.4 && events) {
    events.push({ type: 'impact', x: p.x, y: p.y, mag: speed });
  }
}

// Speed of a particle in pixels per second, for rest checks and rolling.
export function particleSpeed(p) {
  const vx = (p.x - p.ox) / STEP;
  const vy = (p.y - p.oy) / STEP;
  return Math.sqrt(vx * vx + vy * vy);
}
