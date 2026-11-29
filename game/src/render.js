// Tumbang Yard rendering: everything the player sees, drawn on one canvas.
// Thick dark outlines and saturated material colours keep every part readable
// even when a screenshot is shrunk to contact-sheet size. Nothing here touches
// the simulation except through the world object it is handed.

import { WORLD_W, WORLD_H, FLOOR_Y, CHASM_X1, CHASM_X2, PIT_Y } from './world.js';

// A stable pseudo-random value from an integer, for decoration that must
// look identical on every frame without consuming the simulation RNG.
function hashFrac(i) {
  const h = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return h - Math.floor(h);
}

export function drawWorld(ctx, world, ghost) {
  ctx.save();
  // Screen shake: a deterministic wobble from the tick count, never random.
  if (world.shake > 0.2) {
    const s = world.shake;
    ctx.translate(Math.sin(world.tick * 1.7) * s * 0.5, Math.cos(world.tick * 1.3) * s * 0.5);
  }
  drawSky(ctx, world);
  drawGround(ctx, world);
  drawTargetZone(ctx, world);
  drawStartPad(ctx, world);
  drawParts(ctx, world);
  drawDust(ctx, world);
  drawFlashes(ctx, world);
  if (ghost) drawGhost(ctx, ghost);
  ctx.restore();
}

function drawSky(ctx, world) {
  const sky = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  sky.addColorStop(0, '#6fb7e8');
  sky.addColorStop(0.55, '#a5d8f0');
  sky.addColorStop(1, '#eaf6ff');
  ctx.fillStyle = sky;
  ctx.fillRect(-20, -20, WORLD_W + 40, WORLD_H + 40);
  // Sun, clear of the toolbar and the top bar.
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath();
  ctx.arc(330, 86, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 217, 77, 0.7)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    ctx.beginPath();
    ctx.moveTo(330 + Math.cos(a) * 42, 86 + Math.sin(a) * 42);
    ctx.lineTo(330 + Math.cos(a) * 56, 86 + Math.sin(a) * 56);
    ctx.stroke();
  }
  // Clouds drift with the simulation clock.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  for (const c of world.clouds) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 46 * c.s, 16 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x + 30 * c.s, c.y + 6 * c.s, 32 * c.s, 12 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x - 32 * c.s, c.y + 7 * c.s, 28 * c.s, 11 * c.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Two layers of distant hills.
  for (const hill of world.hills) {
    ctx.fillStyle = hill.base === 560 ? '#7ec850' : '#5da83f';
    ctx.beginPath();
    ctx.moveTo(-20, WORLD_H);
    for (let x = -20; x <= WORLD_W + 20; x += 20) {
      ctx.lineTo(x, hill.base + Math.sin(x * hill.freq + hill.phase) * hill.amp);
    }
    ctx.lineTo(WORLD_W + 20, WORLD_H);
    ctx.closePath();
    ctx.fill();
  }
}

function drawGround(ctx, world) {
  // Dirt body.
  ctx.fillStyle = '#8a5a33';
  ctx.fillRect(-20, FLOOR_Y, CHASM_X1 + 20, WORLD_H - FLOOR_Y + 20);
  ctx.fillRect(CHASM_X2, FLOOR_Y, WORLD_W - CHASM_X2 + 20, WORLD_H - FLOOR_Y + 20);
  // Pit floor under the chasm, darker and rocky.
  ctx.fillStyle = '#5d3a1e';
  ctx.fillRect(CHASM_X1, PIT_Y, CHASM_X2 - CHASM_X1, WORLD_H - PIT_Y + 20);
  ctx.fillStyle = '#6e4525';
  for (let i = 0; i < 8; i++) {
    const x = CHASM_X1 + 14 + hashFrac(i) * (CHASM_X2 - CHASM_X1 - 28);
    const y = PIT_Y + 4 + hashFrac(i + 40) * 8;
    ctx.beginPath();
    ctx.ellipse(x, y, 8 + hashFrac(i + 80) * 8, 4 + hashFrac(i + 90) * 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Grass strips on top of each slab.
  ctx.fillStyle = '#58b368';
  ctx.fillRect(-20, FLOOR_Y - 6, CHASM_X1 + 20, 10);
  ctx.fillRect(CHASM_X2, FLOOR_Y - 6, WORLD_W - CHASM_X2 + 20, 10);
  ctx.fillStyle = '#3f9e4d';
  for (let i = 0; i < 60; i++) {
    const x = hashFrac(i + 200) * WORLD_W;
    if (x > CHASM_X1 - 4 && x < CHASM_X2 + 4) continue;
    const h = 4 + hashFrac(i + 300) * 6;
    ctx.fillRect(x, FLOOR_Y - 6 - h, 2, h);
  }
  // Dirt speckles.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
  for (let i = 0; i < 90; i++) {
    const x = hashFrac(i + 400) * WORLD_W;
    if (x > CHASM_X1 && x < CHASM_X2) continue;
    const y = FLOOR_Y + 8 + hashFrac(i + 500) * (WORLD_H - FLOOR_Y - 14);
    ctx.fillRect(x, y, 3, 2);
  }
  // Chasm warning stripes on both lips.
  ctx.save();
  ctx.beginPath();
  ctx.rect(CHASM_X1 - 26, FLOOR_Y - 6, 26, 8);
  ctx.rect(CHASM_X2, FLOOR_Y - 6, 26, 8);
  ctx.clip();
  ctx.fillStyle = '#f6c453';
  ctx.fillRect(CHASM_X1 - 26, FLOOR_Y - 6, 26, 8);
  ctx.fillRect(CHASM_X2, FLOOR_Y - 6, 26, 8);
  ctx.fillStyle = '#23272e';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(CHASM_X1 - 26 + i * 13, FLOOR_Y - 6, 6, 8);
    ctx.fillRect(CHASM_X2 + i * 13, FLOOR_Y - 6, 6, 8);
  }
  ctx.restore();
  // Yard label on the left slab.
  ctx.fillStyle = 'rgba(35, 39, 46, 0.55)';
  ctx.font = 'bold 13px "Trebuchet MS", Verdana, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TUMBANG YARD', 24, FLOOR_Y + 34);
}

function drawTargetZone(ctx, world) {
  const t = world.target;
  ctx.save();
  ctx.fillStyle = 'rgba(246, 196, 83, 0.35)';
  ctx.fillRect(t.x1, FLOOR_Y - 4, t.x2 - t.x1, 8);
  ctx.strokeStyle = '#d9a416';
  ctx.lineWidth = 3;
  ctx.strokeRect(t.x1, FLOOR_Y - 4, t.x2 - t.x1, 8);
  ctx.fillStyle = '#d9a416';
  for (let x = t.x1 + 8; x < t.x2 - 4; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, FLOOR_Y - 4);
    ctx.lineTo(x + 8, FLOOR_Y - 4);
    ctx.lineTo(x, FLOOR_Y + 4);
    ctx.closePath();
    ctx.fill();
  }
  // Flag pole and label, on the zone's left edge, clear of the crane ball.
  ctx.strokeStyle = '#7a4a21';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(t.x1 + 4, FLOOR_Y - 4);
  ctx.lineTo(t.x1 + 4, FLOOR_Y - 52);
  ctx.stroke();
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.moveTo(t.x1 + 4, FLOOR_Y - 52);
  ctx.lineTo(t.x1 + 30, FLOOR_Y - 44);
  ctx.lineTo(t.x1 + 4, FLOOR_Y - 36);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7a4a21';
  ctx.font = 'bold 14px "Trebuchet MS", Verdana, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TARGET', (t.x1 + t.x2) / 2, FLOOR_Y - 58);
  ctx.restore();
}

function drawStartPad(ctx, world) {
  const p = world.startPad;
  ctx.save();
  ctx.strokeStyle = '#2e8b57';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(p.x - 24, FLOOR_Y - 46, 140, 46);
  ctx.setLineDash([]);
  ctx.fillStyle = '#2e8b57';
  ctx.font = 'bold 14px "Trebuchet MS", Verdana, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START', p.x + 46, FLOOR_Y - 54);
  ctx.restore();
}

function drawParts(ctx, world) {
  for (const part of world.parts) {
    if (part.removed) continue;
    drawPart(ctx, world, part);
  }
  drawStress(ctx, world);
}

function partPoints(world, part) {
  return part.particleIds.map((id) => world.particles[id]);
}

function drawPart(ctx, world, part) {
  const pts = partPoints(world, part);
  if (pts.some((p) => !p || !p.alive)) return;
  switch (part.kind) {
    case 'beam':
    case 'plank': {
      const a = pts[0];
      const b = pts[2];
      const w = part.kind === 'beam' ? 16 : 12;
      const color = part.kind === 'beam' ? '#b07a3f' : '#d9a55f';
      // Dark outline, then the wood, then grain lines.
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#5d3a1e';
      ctx.lineWidth = w + 4;
      lineBetween(ctx, a, b);
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      lineBetween(ctx, a, b);
      ctx.strokeStyle = 'rgba(93, 58, 30, 0.45)';
      ctx.lineWidth = 1.5;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      ctx.beginPath();
      ctx.moveTo(a.x + nx * (w * 0.22), a.y + ny * (w * 0.22));
      ctx.lineTo(b.x + nx * (w * 0.22), b.y + ny * (w * 0.22));
      ctx.moveTo(a.x - nx * (w * 0.22), a.y - ny * (w * 0.22));
      ctx.lineTo(b.x - nx * (w * 0.22), b.y - ny * (w * 0.22));
      ctx.stroke();
      // Sunlit top edge: a pale line along the upper side so the wood reads
      // as a lit surface, not a flat fill.
      const ux = ny > 0 ? -nx : nx;
      const uy = ny > 0 ? -ny : ny;
      ctx.strokeStyle = 'rgba(255, 235, 200, 0.6)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(a.x + ux * (w * 0.30), a.y + uy * (w * 0.30));
      ctx.lineTo(b.x + ux * (w * 0.30), b.y + uy * (w * 0.30));
      ctx.stroke();
      // Rivets at the joints.
      ctx.fillStyle = '#3d2b18';
      for (const p of pts) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'wheel':
    case 'motor': {
      const c = pts[0];
      const isMotor = part.kind === 'motor';
      ctx.fillStyle = '#2f3542';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#171b22';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = isMotor ? '#f6c453' : '#8a93a5';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 8, 0, Math.PI * 2);
      ctx.fill();
      // Spokes rotate with the spin the game tracks.
      ctx.strokeStyle = isMotor ? '#7a5c00' : '#4a5160';
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const a = part.spin + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(c.x + Math.cos(a) * 8, c.y + Math.sin(a) * 8);
        ctx.lineTo(c.x + Math.cos(a) * 15, c.y + Math.sin(a) * 15);
        ctx.stroke();
      }
      if (isMotor) {
        // Lightning bolt on the hub.
        ctx.fillStyle = '#23272e';
        ctx.beginPath();
        ctx.moveTo(c.x + 2, c.y - 6);
        ctx.lineTo(c.x - 3, c.y + 1);
        ctx.lineTo(c.x + 0, c.y + 1);
        ctx.lineTo(c.x - 2, c.y + 6);
        ctx.lineTo(c.x + 3, c.y - 1);
        ctx.lineTo(c.x + 0, c.y - 1);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'rope': {
      ctx.strokeStyle = '#6e4f27';
      ctx.lineWidth = 6;
      ctx.lineJoin = 'round';
      pathThrough(ctx, pts);
      ctx.strokeStyle = '#a67c52';
      ctx.lineWidth = 3.5;
      pathThrough(ctx, pts);
      break;
    }
    case 'crate': {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = '#c98f4e';
      ctx.fill();
      ctx.strokeStyle = '#7a4a21';
      ctx.lineWidth = 3;
      ctx.stroke();
      // Cross planks.
      ctx.strokeStyle = 'rgba(122, 74, 33, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.moveTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[3].x, pts[3].y);
      ctx.stroke();
      break;
    }
    case 'weight': {
      const c = pts[0];
      ctx.fillStyle = '#3d4451';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#171b22';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 14, Math.PI * 1.1, Math.PI * 1.7);
      ctx.stroke();
      ctx.fillStyle = '#171b22';
      ctx.beginPath();
      ctx.arc(c.x, c.y - 20, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'ball': {
      // Chain from the anchor through the rope particles to the ball.
      const chain = pts.slice(0, -1);
      ctx.strokeStyle = '#4a5160';
      ctx.lineWidth = 4;
      pathThrough(ctx, chain);
      const c = pts[pts.length - 1];
      // Spikes around the ball.
      ctx.fillStyle = '#23272e';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.4;
        ctx.beginPath();
        ctx.moveTo(c.x + Math.cos(a - 0.12) * 20, c.y + Math.sin(a - 0.12) * 20);
        ctx.lineTo(c.x + Math.cos(a) * 30, c.y + Math.sin(a) * 30);
        ctx.lineTo(c.x + Math.cos(a + 0.12) * 20, c.y + Math.sin(a + 0.12) * 20);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#2f3542';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#171b22';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 15, Math.PI * 1.1, Math.PI * 1.7);
      ctx.stroke();
      break;
    }
    default:
      break;
  }
}

function lineBetween(ctx, a, b) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function pathThrough(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
}

// Red glow and crack ticks on links under heavy stress, so the player sees
// a beam about to snap before it does.
function drawStress(ctx, world) {
  const pulse = 0.6 + 0.4 * Math.sin(world.tick * 0.35);
  for (const c of world.constraints) {
    if (!c.alive || !c.breakAt || c.stress < 0.55) continue;
    const a = world.particles[c.a];
    const b = world.particles[c.b];
    if (!a.alive || !b.alive) continue;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    ctx.save();
    ctx.globalAlpha = pulse * Math.min(1, c.stress);
    ctx.strokeStyle = '#e4572e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(mx - 8, my - 5);
    ctx.lineTo(mx - 2, my + 2);
    ctx.lineTo(mx + 3, my - 3);
    ctx.lineTo(mx + 9, my + 4);
    ctx.stroke();
    ctx.restore();
  }
}

function drawDust(ctx, world) {
  for (const d of world.dust) {
    const alpha = Math.max(0, d.life / 40) * 0.55;
    ctx.fillStyle = `rgba(214, 186, 140, ${alpha})`;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFlashes(ctx, world) {
  for (const f of world.flashes) {
    const alpha = Math.max(0, f.life / 10);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      ctx.beginPath();
      ctx.moveTo(f.x + Math.cos(a) * 4, f.y + Math.sin(a) * 4);
      ctx.lineTo(f.x + Math.cos(a) * f.size, f.y + Math.sin(a) * f.size);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// The placement preview: the part at half opacity, green when the spot is
// legal, red when it is not.
function drawGhost(ctx, ghost) {
  ctx.save();
  ctx.globalAlpha = 0.55;
  const color = ghost.valid ? '#2ecc71' : '#e74c3c';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  if (ghost.kind === 'beam' || ghost.kind === 'plank' || ghost.kind === 'rope') {
    ctx.beginPath();
    ctx.moveTo(ghost.x1, ghost.y1);
    ctx.lineTo(ghost.x2, ghost.y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ghost.x1, ghost.y1, 5, 0, Math.PI * 2);
    ctx.arc(ghost.x2, ghost.y2, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (ghost.kind === 'ball') {
    ctx.beginPath();
    ctx.moveTo(ghost.x1, ghost.y1);
    ctx.lineTo(ghost.x2, ghost.y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ghost.x2, ghost.y2, 22, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const r = ghost.kind === 'crate' ? 22 : ghost.kind === 'weight' ? 20 : 17;
    ctx.beginPath();
    ctx.arc(ghost.x, ghost.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ghost.x, ghost.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
