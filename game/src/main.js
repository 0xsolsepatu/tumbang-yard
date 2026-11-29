// Tumbang Yard entry point: the game loop, the HUD, and the deterministic
// screenshot mode. Interactive play runs a fixed-step simulation under
// requestAnimationFrame; ?shot=N instead builds a scripted scene, runs it a
// fixed number of ticks, and freezes for the screenshot.

import { makeWorld, tickWorld, spawnCart, swingCraneBall, dropCrate, clearPlayerParts, undo, pushUndo, rebuildFromParts, WORLD_W, WORLD_H } from './world.js';
import { buildDragPart, buildClickPart, removePart, TOOLBAR } from './parts.js';
import { drawWorld } from './render.js';
import { attachInput } from './input.js';
import { STEP } from './physics.js';
import { runShot, shotLabel } from './shots.js';
import { initSound, playThud, playCreak, playSnap, playChime, playClick, setSoundEnabled } from './sound.js';

const SEED = 20261129;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

let world = makeWorld(SEED);
let lastTime = 0;
let accumulator = 0;
let shownCompleted = 0;
let soundOn = true;

const params = new URLSearchParams(window.location.search);
const shotNumber = Number(params.get('shot') || 0);

// --- HUD: toolbar -------------------------------------------------------

const toolbarEl = document.getElementById('toolbar');
for (const tool of TOOLBAR) {
  const btn = document.createElement('button');
  btn.className = 'tool';
  btn.dataset.kind = tool.kind;
  btn.innerHTML = `<span class="tool-key">${tool.key}</span><span class="tool-label">${tool.label}</span><span class="tool-hint">${tool.hint}</span>`;
  btn.addEventListener('click', () => {
    initSound();
    playClick();
    setTool(tool.kind);
  });
  toolbarEl.appendChild(btn);
}

function setTool(kind) {
  input.setTool(kind);
  for (const btn of toolbarEl.querySelectorAll('.tool')) {
    btn.classList.toggle('selected', btn.dataset.kind === kind);
  }
  document.getElementById('status').textContent = TOOLBAR.find((t) => t.kind === kind).hint;
}

// --- HUD: challenge cards ----------------------------------------------

const challengesEl = document.getElementById('challenges');
function buildChallengeCards() {
  challengesEl.innerHTML = '';
  for (const c of world.challenges) {
    const card = document.createElement('div');
    card.className = 'challenge';
    card.id = `challenge-${c.id}`;
    card.innerHTML = `<div class="challenge-title">${c.title}</div><div class="challenge-desc">${c.desc}</div><div class="challenge-bar"><div class="challenge-fill"></div></div><div class="challenge-state">Not started</div>`;
    challengesEl.appendChild(card);
  }
}

function updateChallengeCards() {
  for (const c of world.challenges) {
    const card = document.getElementById(`challenge-${c.id}`);
    if (!card) continue;
    card.classList.toggle('done', c.done);
    card.querySelector('.challenge-fill').style.width = `${Math.round(c.progress * 100)}%`;
    card.querySelector('.challenge-state').textContent = c.done
      ? 'Complete!'
      : c.progress > 0.02
        ? `${Math.round(c.progress * 100)}% there`
        : 'Not started';
  }
  const doneCount = world.challenges.filter((c) => c.done).length;
  document.getElementById('score').textContent = `Challenges ${doneCount}/3`;
  document.getElementById('parts-count').textContent = `Parts ${world.parts.filter((p) => !p.scenery).length} · Broken ${world.stats.broken}`;
}

// --- HUD: completion banner --------------------------------------------

const bannerEl = document.getElementById('banner');
function showBanner(challenge, sticky) {
  bannerEl.innerHTML = `<div class="banner-kicker">Challenge complete</div><div class="banner-title">${challenge.title}</div><div class="banner-sub">Your construction did it — build more, break more.</div>`;
  bannerEl.classList.add('show');
  // A screenshot freezes the frame, so its banner never times out.
  if (!sticky) setTimeout(() => bannerEl.classList.remove('show'), 5200);
}

// --- HUD: action buttons ------------------------------------------------

function wireButton(id, fn) {
  document.getElementById(id).addEventListener('click', () => {
    initSound();
    playClick();
    fn();
  });
}

wireButton('btn-cart', () => {
  spawnCart(world);
  document.getElementById('status').textContent = 'Cart rolling! Build it a road across the chasm.';
});
wireButton('btn-ball', () => {
  swingCraneBall(world);
  document.getElementById('status').textContent = 'Wrecking ball swinging — aim it at the tower.';
});
wireButton('btn-crate', () => {
  dropCrate(world);
  document.getElementById('status').textContent = 'Crate dropped — guide it into the yellow zone.';
});
wireButton('btn-undo', () => doUndo());
wireButton('btn-clear', () => {
  clearPlayerParts(world);
  document.getElementById('status').textContent = 'Yard cleared. Build something new.';
});
wireButton('btn-pause', () => togglePause());
wireButton('btn-sound', () => {
  soundOn = !soundOn;
  setSoundEnabled(soundOn);
  document.getElementById('btn-sound').textContent = soundOn ? 'Sound on' : 'Sound off';
});

function togglePause() {
  world.paused = !world.paused;
  document.getElementById('btn-pause').textContent = world.paused ? 'Play' : 'Pause';
  document.getElementById('status').textContent = world.paused ? 'Paused — press Space to resume.' : 'Simulation running.';
}

function doUndo() {
  const fresh = undo(world);
  if (fresh !== world) {
    world = fresh;
    buildChallengeCards();
    shownCompleted = 0;
    document.getElementById('status').textContent = 'Undone.';
  }
}

function resetWorld() {
  world = makeWorld(SEED);
  buildChallengeCards();
  shownCompleted = 0;
  document.getElementById('status').textContent = 'Fresh yard. The tower, the chasm and the target are waiting.';
}

// --- Input ---------------------------------------------------------------

const input = attachInput(canvas, {
  getWorld: () => world,
  pushUndo: () => pushUndo(world),
  addPart: (kind, geom) => {
    const part = geom.x1 !== undefined ? buildDragPart(world, kind, geom) : buildClickPart(world, kind, geom);
    if (part) world.stats.built += 1;
    return part;
  },
  removePartAt: (x, y) => {
    let best = null;
    let bestD = 24;
    for (const part of world.parts) {
      if (part.scenery) continue;
      for (const id of part.particleIds) {
        const p = world.particles[id];
        if (!p.alive) continue;
        const d = Math.sqrt((p.x - x) ** 2 + (p.y - y) ** 2);
        if (d < bestD) {
          bestD = d;
          best = part;
        }
      }
    }
    if (best) {
      pushUndo(world);
      removePart(world, best);
      document.getElementById('status').textContent = `Removed a ${best.kind}.`;
    }
  },
  setTool,
  togglePause,
  resetWorld,
  undo: doUndo,
});

window.addEventListener('pointerdown', initSound, { once: true });

// --- Simulation ----------------------------------------------------------

function spinWheels() {
  for (const part of world.parts) {
    if (part.kind !== 'wheel' && part.kind !== 'motor') continue;
    const p = world.particles[part.particleIds[0]];
    if (!p || !p.alive) continue;
    const vx = (p.x - p.ox) / STEP;
    part.spin = (part.spin || 0) + (vx * STEP) / 17;
  }
}

function playStepEvents() {
  // Sound follows the simulation's own signals: a fresh break snaps, a
  // shake spike thuds. Impacts alone would spam the speaker, so they stay
  // visual (dust and flashes) unless they shake the screen.
  if (playStepEvents.lastBroken === undefined) {
    playStepEvents.lastBroken = world.stats.broken;
    playStepEvents.lastShake = 0;
    return;
  }
  if (world.stats.broken > playStepEvents.lastBroken) playSnap();
  if (world.shake > 4 && world.shake > playStepEvents.lastShake) playThud(world.shake / 8);
  // A beam straining near its break point creaks, throttled so it stays rare.
  if (world.tick % 45 === 0) {
    let maxStress = 0;
    for (const c of world.constraints) {
      if (c.alive && c.breakAt > 0 && c.stress > maxStress) maxStress = c.stress;
    }
    if (maxStress > 0.85) playCreak();
  }
  playStepEvents.lastBroken = world.stats.broken;
  playStepEvents.lastShake = world.shake;
}

function frame(time) {
  const dt = Math.min(0.1, (time - lastTime) / 1000 || 0);
  lastTime = time;
  if (!world.paused) {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < 8) {
      tickWorld(world);
      spinWheels();
      accumulator -= STEP;
      steps += 1;
    }
    if (steps === 8) accumulator = 0;
    playStepEvents();
    // A newly completed challenge raises the banner and a chime.
    if (world.completed.length > shownCompleted) {
      const challenge = world.challenges.find((c) => c.id === world.completed[world.completed.length - 1].id);
      shownCompleted = world.completed.length;
      if (challenge) {
        showBanner(challenge);
        playChime();
      }
    }
  }
  updateChallengeCards();
  drawWorld(ctx, world, input.getGhost());
  requestAnimationFrame(frame);
}

// --- Boot -----------------------------------------------------------------

buildChallengeCards();
setTool('beam');

if (shotNumber >= 1 && shotNumber <= 4) {
  // Deterministic screenshot mode: fixed scene, fixed ticks, frozen frame.
  document.body.classList.add('shot-mode');
  document.getElementById('status').textContent = `Shot ${shotNumber}: ${shotLabel(shotNumber)}`;
  runShot(world, shotNumber);
  spinWheels();
  updateChallengeCards();
  if (world.completed.length > 0) {
    const challenge = world.challenges.find((c) => c.id === world.completed[world.completed.length - 1].id);
    if (challenge) showBanner(challenge, true);
  }
  drawWorld(ctx, world, null);
  document.title = `Tumbang Yard — shot ${shotNumber}`;
  window.__shotReady = true;
} else {
  document.getElementById('status').textContent = 'Pick a tool, drag to build. Roll the cart across the chasm!';
  requestAnimationFrame((t) => {
    lastTime = t;
    requestAnimationFrame(frame);
  });
}
