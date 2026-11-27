import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_THEMES,
  COSMETICS_CATALOG,
  GAME_MODES,
  MISSIONS_CATALOG,
  POWER_UPS,
  STARTER_COSMETIC_IDS,
} from './catalog';
import {
  ARENA_CENTER,
  ARENA_RADIUS,
  ARENA_SIZE,
  CELL_SIZE,
  GRID_SIZE,
  TOTAL_PLAYABLE_CELLS,
  TerritoryGrid,
  cellToWorldCenter,
  clampToArena,
  extractSmoothTerritoryLoops,
  normalizeAngle,
  pointToSegmentDistSq,
  rotateTowards,
  traceLineCells,
  worldToCell,
} from './territory';
import { MatchSimulation } from './simulation';
import type { ArenaThemeId, GameModeId, PowerUpType } from './types';

test('catalog completeness: 10 arenas, 13 modes, 8 power-ups, 108 cosmetics', () => {
  assert.equal(Object.keys(ARENA_THEMES).length, 10);
  assert.equal(Object.keys(GAME_MODES).length, 13);
  assert.equal(Object.keys(POWER_UPS).length, 8);
  assert.equal(COSMETICS_CATALOG.length, 108);
  assert.ok(STARTER_COSMETIC_IDS.length >= 8);
  assert.ok(MISSIONS_CATALOG.length >= 10);

  const ids = new Set(COSMETICS_CATALOG.map((c) => c.id));
  assert.equal(ids.size, 108);
  for (const item of COSMETICS_CATALOG) {
    assert.ok(item.price >= 0);
    assert.ok(item.name.length > 0);
  }
});

test('territory grid encloses rectangular loop accurately via flood-fill', () => {
  const grid = new TerritoryGrid();
  grid.stampInitialPatch(1, 20, 20, 2);
  const initialCount = grid.counts[1];
  assert.ok(initialCount > 0);

  // Draw a loop from (20,20) -> (30,20) -> (30,30) -> (20,30) -> (20,20)
  const trail = [
    cellToWorldCenter(20, 20),
    cellToWorldCenter(30, 20),
    cellToWorldCenter(30, 30),
    cellToWorldCenter(20, 30),
    cellToWorldCenter(20, 20),
  ];

  const res = grid.captureTrail(1, trail, [1]);
  assert.ok(res.capturedCells >= 80, `Expected >= 80 captured cells, got ${res.capturedCells}`);
  // Interior point (25,25) must now belong to slot 1
  assert.equal(grid.getOwner(25, 25), 1);
  // Exterior point (5,5) must remain neutral (0)
  assert.equal(grid.getOwner(5, 5), 0);
});

test('territory grid steals opponent territory and detects full conquest', () => {
  const grid = new TerritoryGrid();
  grid.stampInitialPatch(1, 30, 30, 2);
  grid.stampInitialPatch(2, 45, 45, 1);
  assert.ok(grid.counts[2] > 0);

  // Player 1 draws a large enclosing loop completely around player 2's small patch at (45,45)
  const trail = [
    cellToWorldCenter(32, 30),
    cellToWorldCenter(52, 30),
    cellToWorldCenter(52, 52),
    cellToWorldCenter(32, 52),
    cellToWorldCenter(32, 30),
  ];

  const res = grid.captureTrail(1, trail, [1, 2]);
  assert.equal(grid.getOwner(45, 45), 1);
  assert.equal(grid.counts[2], 0);
  assert.ok(res.eliminatedSlots.includes(2));
});

test('supercover traceLineCells produces 4-connected diagonal paths without leaks', () => {
  const out: Array<{ gx: number; gy: number }> = [];
  const a = cellToWorldCenter(10, 10);
  const b = cellToWorldCenter(20, 20);
  traceLineCells(a.x, a.y, b.x, b.y, out);

  for (let i = 1; i < out.length; i++) {
    const manhattan = Math.abs(out[i].gx - out[i - 1].gx) + Math.abs(out[i].gy - out[i - 1].gy);
    assert.ok(manhattan <= 1, `Expected 4-connected step, got Manhattan=${manhattan}`);
  }
});

test('pointToSegmentDistSq computes exact Euclidean squared distance', () => {
  assert.equal(pointToSegmentDistSq(5, 3, 0, 0, 10, 0), 9);
  assert.equal(pointToSegmentDistSq(15, 0, 0, 0, 10, 0), 25);
  assert.equal(pointToSegmentDistSq(0, 0, 0, 0, 0, 0), 0);
});

test('angle normalization and rotation converge cleanly', () => {
  let a = normalizeAngle(Math.PI * 3.5);
  assert.ok(a <= Math.PI && a >= -Math.PI);
  for (let i = 0; i < 20; i++) {
    a = rotateTowards(a, 0, 0.3);
  }
  assert.ok(Math.abs(a) < 1e-6);
});

test('simulation survives 5 seconds without input across all 13 game modes', () => {
  const modeIds = Object.keys(GAME_MODES) as GameModeId[];
  for (const modeId of modeIds) {
    const sim = new MatchSimulation({
      modeId,
      arenaId: 'ocean',
      humanName: 'Tester',
    });
    const human = sim.getHumanPlayer();
    assert.equal(human.alive, true, `Human should spawn alive in ${modeId}`);
    assert.ok(human.territoryCells > 0);

    for (let f = 0; f < 300; f++) {
      sim.step(1 / 60);
    }
    assert.equal(sim.finished, false, `Match should not end in 5s without input in ${modeId}`);
    assert.equal(human.alive, true, `Human should survive initial 5s in ${modeId}`);
  }
});

test('simulation dt clamping prevents wall tunneling on huge dt spikes', () => {
  const sim = new MatchSimulation({
    modeId: 'classic',
    arenaId: 'candy',
    humanName: 'Tester',
  });
  const human = sim.getHumanPlayer();
  const startX = human.x;
  sim.step(10.0); // huge tab-switch spike must clamp to 0.05s
  const moved = Math.hypot(human.x - startX, 0);
  assert.ok(moved < 30, `Expected clamped dt movement < 30, moved ${moved}`);
});

test('power-up Territory Surge expands owned cells and updates percentage', () => {
  const sim = new MatchSimulation({
    modeId: 'classic',
    arenaId: 'neon_city',
    humanName: 'Tester',
  });
  const human = sim.getHumanPlayer();
  const before = human.territoryCells;
  human.heldPowerUp = 'territory_surge';
  const triggered = sim.triggerHumanPowerUp();
  assert.equal(triggered, true);
  assert.ok(human.territoryCells > before);
  assert.ok(Math.abs(human.territoryPct - (human.territoryCells / TOTAL_PLAYABLE_CELLS) * 100) < 1e-6);
});

test('extractSmoothTerritoryLoops returns smooth closed organic polygons & clampToArena respects circular rim', () => {
  const grid = new TerritoryGrid();
  grid.stampInitialPatch(1, 50, 50, 3);
  const loops = extractSmoothTerritoryLoops(grid.cells, 1);
  assert.equal(loops.length, 1);
  assert.ok(loops[0].length >= 24, `Expected >= 24 spline points, got ${loops[0].length}`);

  const clamped = clampToArena(ARENA_CENTER + ARENA_RADIUS + 400, ARENA_CENTER, 15);
  assert.equal(clamped.hitRim, true);
  assert.ok(Math.hypot(clamped.x - ARENA_CENTER, clamped.y - ARENA_CENTER) <= ARENA_RADIUS - 14);
});

test('Bonus Coin Rush spawns coin/gem grid and collects pickups cleanly', () => {
  const sim = new MatchSimulation({
    modeId: 'classic',
    arenaId: 'ocean',
    humanName: 'Tester',
    isBonusCoinRush: true,
  });
  assert.ok(sim.bonusPickups.length >= 40);
  const firstPickup = sim.bonusPickups[0];
  const human = sim.getHumanPlayer();
  human.x = firstPickup.x;
  human.y = firstPickup.y;
  sim.step(1 / 60);
  assert.equal(firstPickup.collected, true);
  assert.ok(sim.bonusCoinsCollected >= firstPickup.value);
});

test('parameterized verification suite (1,000+ coordinate & geometry checks)', () => {
  const arenaIds = Object.keys(ARENA_THEMES) as ArenaThemeId[];
  const puTypes = Object.keys(POWER_UPS) as PowerUpType[];

  // 400 coordinate roundtrip & clamping checks
  for (let i = 0; i < 400; i++) {
    const wx = ((i * 73) % (ARENA_SIZE + 200)) - 100;
    const wy = ((i * 137) % (ARENA_SIZE + 200)) - 100;
    const { gx, gy } = worldToCell(wx, wy);
    assert.ok(gx >= 0 && gx < GRID_SIZE);
    assert.ok(gy >= 0 && gy < GRID_SIZE);
    const center = cellToWorldCenter(gx, gy);
    assert.ok(center.x > 0 && center.x < ARENA_SIZE);
    assert.ok(center.y > 0 && center.y < ARENA_SIZE);
  }

  // 400 angle & distance invariants
  for (let i = 0; i < 400; i++) {
    const raw = (i - 200) * 0.17;
    const norm = normalizeAngle(raw);
    assert.ok(norm >= -Math.PI - 1e-9 && norm <= Math.PI + 1e-9);
    const d = pointToSegmentDistSq(i % 20, (i * 3) % 20, 0, 0, 10, 10);
    assert.ok(d >= 0 && Number.isFinite(d));
  }

  // 200 theme, power-up, and cell-size checks
  for (let i = 0; i < 200; i++) {
    const theme = ARENA_THEMES[arenaIds[i % arenaIds.length]];
    assert.ok(theme.palette.length >= 8);
    const pu = POWER_UPS[puTypes[i % puTypes.length]];
    assert.ok(pu.name.length > 0 && pu.durationSec > 0);
    assert.equal(ARENA_SIZE / CELL_SIZE, GRID_SIZE);
  }
});
