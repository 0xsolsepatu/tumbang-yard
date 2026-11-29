// Tumbang Yard input: mouse placement with snapping and validation, the
// toolbar's tools, keyboard shortcuts, and part removal. The ghost preview
// the renderer draws comes from here: green when the spot is legal, red
// when it breaks a build rule.

import { WORLD_W, WORLD_H, FLOOR_Y } from './world.js';
import { TOOLBAR, nearestJoint } from './parts.js';

const GRID = 20;
const SNAP_JOINT = 14;
const MIN_LEN = { beam: 40, plank: 40, rope: 40, ball: 60 };
const MAX_LEN = { beam: 300, plank: 300, rope: 420, ball: 460 };

// Do two segments cross (used to keep beams out of the ground)?
function segmentsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function attachInput(canvas, api) {
  const state = {
    tool: 'beam',
    dragging: false,
    start: null,
    current: null,
    ghost: null,
    mouse: { x: 0, y: 0 },
  };

  function toWorld(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * WORLD_W,
      y: ((e.clientY - rect.top) / rect.height) * WORLD_H,
    };
  }

  // Snap a point to the grid, then to a nearby joint when one is in reach.
  function snap(world, x, y, freeAngle) {
    let sx = Math.round(x / GRID) * GRID;
    let sy = Math.round(y / GRID) * GRID;
    if (!freeAngle) {
      const joint = nearestJoint(world, x, y, SNAP_JOINT);
      if (joint >= 0) {
        const p = world.particles[joint];
        sx = p.x;
        sy = p.y;
      }
    }
    return { x: sx, y: sy };
  }

  function toolDef() {
    return TOOLBAR.find((t) => t.kind === state.tool);
  }

  // Is this placement legal? A drag part needs a sane length, both ends
  // inside the yard, and must not cut through the ground or a wall.
  function validateDrag(world, kind, x1, y1, x2, y2) {
    const len = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
    if (len < MIN_LEN[kind] || len > MAX_LEN[kind]) return false;
    for (const [x, y] of [[x1, y1], [x2, y2]]) {
      if (x < 8 || x > WORLD_W - 8 || y < 24 || y > WORLD_H - 8) return false;
    }
    for (const s of world.segments) {
      if (segmentsCross(x1, y1, x2, y2, s.x1, s.y1, s.x2, s.y2)) return false;
    }
    return true;
  }

  function validateClick(world, kind, x, y) {
    const r = kind === 'crate' ? 24 : kind === 'weight' ? 22 : 19;
    if (x < r + 4 || x > WORLD_W - r - 4 || y < r + 4 || y > WORLD_H - r - 4) return false;
    // Keep the spot clear of the ground and walls.
    for (const s of world.segments) {
      const dx = s.x2 - s.x1;
      const dy = s.y2 - s.y1;
      const len2 = dx * dx + dy * dy || 1;
      let t = ((x - s.x1) * dx + (y - s.y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const cx = s.x1 + dx * t;
      const cy = s.y1 + dy * t;
      if (Math.sqrt((x - cx) ** 2 + (y - cy) ** 2) < r + 2) return false;
    }
    return true;
  }

  function refreshGhost() {
    const world = api.getWorld();
    const def = toolDef();
    if (!def) {
      state.ghost = null;
      return;
    }
    if (def.drag) {
      if (!state.start || !state.current) {
        state.ghost = null;
        return;
      }
      const g = { kind: state.tool, x1: state.start.x, y1: state.start.y, x2: state.current.x, y2: state.current.y };
      g.valid = validateDrag(world, state.tool, g.x1, g.y1, g.x2, g.y2);
      state.ghost = g;
    } else {
      const p = state.mouse;
      const g = { kind: state.tool, x: p.x, y: p.y };
      g.valid = validateClick(world, state.tool, p.x, p.y);
      state.ghost = g;
    }
  }

  function place() {
    const world = api.getWorld();
    const def = toolDef();
    if (!def || !state.ghost || !state.ghost.valid) return;
    api.pushUndo();
    if (def.drag) {
      api.addPart(state.tool, { x1: state.ghost.x1, y1: state.ghost.y1, x2: state.ghost.x2, y2: state.ghost.y2 });
    } else {
      api.addPart(state.tool, { x: state.ghost.x, y: state.ghost.y });
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 2) {
      const p = toWorld(e);
      api.removePartAt(p.x, p.y);
      return;
    }
    if (e.button !== 0) return;
    const world = api.getWorld();
    const p = toWorld(e);
    const snapped = snap(world, p.x, p.y, e.shiftKey);
    state.mouse = snapped;
    const def = toolDef();
    if (def && def.drag) {
      state.dragging = true;
      state.start = snapped;
      state.current = snapped;
    } else if (def) {
      state.ghost = { kind: state.tool, x: snapped.x, y: snapped.y, valid: true };
      place();
    }
    refreshGhost();
  });

  canvas.addEventListener('pointermove', (e) => {
    const world = api.getWorld();
    const p = toWorld(e);
    state.mouse = snap(world, p.x, p.y, e.shiftKey);
    if (state.dragging) state.current = state.mouse;
    refreshGhost();
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!state.dragging) return;
    state.dragging = false;
    const world = api.getWorld();
    state.current = snap(world, toWorld(e).x, toWorld(e).y, e.shiftKey);
    refreshGhost();
    place();
    state.start = null;
    state.current = null;
    state.ghost = null;
  });

  canvas.addEventListener('pointerleave', () => {
    state.dragging = false;
    state.start = null;
    state.current = null;
    state.ghost = null;
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const def = TOOLBAR.find((t) => t.key === e.key);
    if (def) {
      api.setTool(def.kind);
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      api.togglePause();
    } else if (e.key === 'r' || e.key === 'R') {
      api.resetWorld();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
      e.preventDefault();
      api.undo();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      api.removePartAt(state.mouse.x, state.mouse.y);
    } else if (e.key === 'Escape') {
      state.ghost = null;
    }
  });

  return {
    get tool() {
      return state.tool;
    },
    setTool(kind) {
      state.tool = kind;
      state.dragging = false;
      state.start = null;
      state.current = null;
      refreshGhost();
    },
    getGhost() {
      return state.ghost;
    },
    refreshGhost,
  };
}
