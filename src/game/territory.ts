import type { Vec2 } from './types.ts';

export const GRID_SIZE = 100;
export const CELL_SIZE = 28;
export const ARENA_SIZE = GRID_SIZE * CELL_SIZE; // 2800 x 2800 world units
export const ARENA_CENTER = ARENA_SIZE / 2; // 1400
export const ARENA_RADIUS = ARENA_SIZE * 0.48; // 1344 circular arena radius
export const TOTAL_CELLS = GRID_SIZE * GRID_SIZE;

// Precomputed circular playable mask so flood-fill respects the circular rim
const PLAYABLE_MASK = new Uint8Array(TOTAL_CELLS);
let playableCount = 0;
for (let gy = 0; gy < GRID_SIZE; gy++) {
  for (let gx = 0; gx < GRID_SIZE; gx++) {
    const cx = (gx + 0.5) * CELL_SIZE - ARENA_CENTER;
    const cy = (gy + 0.5) * CELL_SIZE - ARENA_CENTER;
    if (cx * cx + cy * cy <= ARENA_RADIUS * ARENA_RADIUS) {
      PLAYABLE_MASK[gy * GRID_SIZE + gx] = 1;
      playableCount++;
    }
  }
}
export const TOTAL_PLAYABLE_CELLS = playableCount;

export interface CaptureResult {
  capturedCells: number;
  totalOwned: number;
  stolenBySlot: Record<number, number>;
  eliminatedSlots: number[];
}

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function rotateTowards(current: number, target: number, maxDelta: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return normalizeAngle(target);
  return normalizeAngle(current + Math.sign(diff) * maxDelta);
}

export function isInsideArena(x: number, y: number, pad = 0): boolean {
  const dx = x - ARENA_CENTER;
  const dy = y - ARENA_CENTER;
  const maxR = Math.max(0, ARENA_RADIUS - pad);
  return dx * dx + dy * dy <= maxR * maxR;
}

export function clampToArena(x: number, y: number, pad = 0): { x: number; y: number; hitRim: boolean } {
  const dx = x - ARENA_CENTER;
  const dy = y - ARENA_CENTER;
  const maxR = Math.max(1, ARENA_RADIUS - pad);
  const distSq = dx * dx + dy * dy;
  if (distSq <= maxR * maxR) {
    return { x, y, hitRim: false };
  }
  const dist = Math.sqrt(distSq);
  return {
    x: ARENA_CENTER + (dx / dist) * maxR,
    y: ARENA_CENTER + (dy / dist) * maxR,
    hitRim: true,
  };
}

export function worldToCell(x: number, y: number): { gx: number; gy: number } {
  return {
    gx: clamp(Math.floor(x / CELL_SIZE), 0, GRID_SIZE - 1),
    gy: clamp(Math.floor(y / CELL_SIZE), 0, GRID_SIZE - 1),
  };
}

export function cellToWorldCenter(gx: number, gy: number): Vec2 {
  return {
    x: (gx + 0.5) * CELL_SIZE,
    y: (gy + 0.5) * CELL_SIZE,
  };
}

export function isCellPlayable(gx: number, gy: number): boolean {
  if (gx < 0 || gx >= GRID_SIZE || gy < 0 || gy >= GRID_SIZE) return false;
  return PLAYABLE_MASK[gy * GRID_SIZE + gx] === 1;
}

export function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq <= 1e-6) {
    return apx * apx + apy * apy;
  }
  const t = clamp((apx * abx + apy * aby) / abLenSq, 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

/**
 * Supercover grid line rasterization so diagonal trails never leave gaps
 * that would leak during flood-fill enclosure.
 */
export function traceLineCells(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  out: Array<{ gx: number; gy: number }>,
): void {
  const start = worldToCell(x0, y0);
  const end = worldToCell(x1, y1);
  let gx = start.gx;
  let gy = start.gy;
  const dx = Math.abs(end.gx - gx);
  const dy = Math.abs(end.gy - gy);
  const sx = gx < end.gx ? 1 : -1;
  const sy = gy < end.gy ? 1 : -1;
  let err = dx - dy;

  out.push({ gx, gy });
  let guard = 0;
  while ((gx !== end.gx || gy !== end.gy) && guard++ < GRID_SIZE * 4) {
    const e2 = 2 * err;
    const prevY = gy;
    let movedX = false;
    let movedY = false;
    if (e2 > -dy) {
      err -= dy;
      gx += sx;
      movedX = true;
    }
    if (e2 < dx) {
      err += dx;
      gy += sy;
      movedY = true;
    }
    // Fill one orthogonal bridge on diagonal steps so 4-neighbor BFS never leaks
    if (movedX && movedY) {
      out.push({ gx, gy: prevY });
    }
    out.push({ gx, gy });
  }
}

export class TerritoryGrid {
  public readonly cells: Uint8Array;
  private readonly visited: Uint8Array;
  private readonly queue: Int32Array;
  public readonly counts: Int32Array;
  public version = 1;

  constructor() {
    this.cells = new Uint8Array(TOTAL_CELLS);
    this.visited = new Uint8Array(TOTAL_CELLS);
    this.queue = new Int32Array(TOTAL_CELLS);
    this.counts = new Int32Array(32);
  }

  public reset(): void {
    this.cells.fill(0);
    this.counts.fill(0);
    this.version++;
  }

  public getOwner(gx: number, gy: number): number {
    if (gx < 0 || gx >= GRID_SIZE || gy < 0 || gy >= GRID_SIZE) return 0;
    return this.cells[gy * GRID_SIZE + gx];
  }

  public getOwnerAtWorld(x: number, y: number): number {
    const { gx, gy } = worldToCell(x, y);
    return this.cells[gy * GRID_SIZE + gx];
  }

  public stampInitialPatch(slotIndex: number, centerGx: number, centerGy: number, radiusCells = 3): void {
    const rSq = radiusCells * radiusCells + 0.65;
    for (let dy = -radiusCells; dy <= radiusCells; dy++) {
      for (let dx = -radiusCells; dx <= radiusCells; dx++) {
        // Circular starter blob just like Paper.io 2
        if (dx * dx + dy * dy > rSq) continue;
        const gx = clamp(centerGx + dx, 1, GRID_SIZE - 2);
        const gy = clamp(centerGy + dy, 1, GRID_SIZE - 2);
        const idx = gy * GRID_SIZE + gx;
        if (!PLAYABLE_MASK[idx]) continue;
        const prev = this.cells[idx];
        if (prev !== slotIndex) {
          if (prev > 0) this.counts[prev] = Math.max(0, this.counts[prev] - 1);
          this.cells[idx] = slotIndex;
          this.counts[slotIndex]++;
        }
      }
    }
    this.version++;
  }

  public clearOwner(slotIndex: number): void {
    let changed = false;
    for (let i = 0; i < TOTAL_CELLS; i++) {
      if (this.cells[i] === slotIndex) {
        this.cells[i] = 0;
        changed = true;
      }
    }
    this.counts[slotIndex] = 0;
    if (changed) this.version++;
  }

  public recount(): void {
    this.counts.fill(0);
    for (let i = 0; i < TOTAL_CELLS; i++) {
      const owner = this.cells[i];
      if (owner > 0) this.counts[owner]++;
    }
  }

  /**
   * Stamps the player's continuous trail polyline into owned territory and
   * flood-fills any enclosed interior pockets in O(TOTAL_CELLS) with zero leaks.
   */
  public captureTrail(slotIndex: number, trail: Vec2[], activeSlots: number[]): CaptureResult {
    const prevCounts: Record<number, number> = {};
    for (const s of activeSlots) {
      prevCounts[s] = this.counts[s];
    }

    const lineCells: Array<{ gx: number; gy: number }> = [];
    for (let i = 0; i < trail.length - 1; i++) {
      traceLineCells(trail[i].x, trail[i].y, trail[i + 1].x, trail[i + 1].y, lineCells);
    }
    if (trail.length === 1) {
      lineCells.push(worldToCell(trail[0].x, trail[0].y));
    }

    let stampedNew = 0;
    for (let i = 0; i < lineCells.length; i++) {
      const { gx, gy } = lineCells[i];
      const idx = gy * GRID_SIZE + gx;
      if (!PLAYABLE_MASK[idx]) continue;
      if (this.cells[idx] !== slotIndex) {
        this.cells[idx] = slotIndex;
        stampedNew++;
      }
    }

    // Flood-fill exterior from grid boundary AND all cells outside the circular rim
    this.visited.fill(0);
    let head = 0;
    let tail = 0;

    for (let i = 0; i < TOTAL_CELLS; i++) {
      if (!PLAYABLE_MASK[i]) {
        this.visited[i] = 1;
        this.queue[tail++] = i;
      }
    }

    for (let x = 0; x < GRID_SIZE; x++) {
      const topIdx = x;
      if (this.cells[topIdx] !== slotIndex && !this.visited[topIdx]) {
        this.visited[topIdx] = 1;
        this.queue[tail++] = topIdx;
      }
      const botIdx = (GRID_SIZE - 1) * GRID_SIZE + x;
      if (this.cells[botIdx] !== slotIndex && !this.visited[botIdx]) {
        this.visited[botIdx] = 1;
        this.queue[tail++] = botIdx;
      }
    }
    for (let y = 1; y < GRID_SIZE - 1; y++) {
      const leftIdx = y * GRID_SIZE;
      if (this.cells[leftIdx] !== slotIndex && !this.visited[leftIdx]) {
        this.visited[leftIdx] = 1;
        this.queue[tail++] = leftIdx;
      }
      const rightIdx = y * GRID_SIZE + (GRID_SIZE - 1);
      if (this.cells[rightIdx] !== slotIndex && !this.visited[rightIdx]) {
        this.visited[rightIdx] = 1;
        this.queue[tail++] = rightIdx;
      }
    }

    while (head < tail) {
      const idx = this.queue[head++];
      const gx = idx % GRID_SIZE;
      const gy = (idx - gx) / GRID_SIZE;

      if (gx > 0) {
        const n = idx - 1;
        if (!this.visited[n] && this.cells[n] !== slotIndex) {
          this.visited[n] = 1;
          this.queue[tail++] = n;
        }
      }
      if (gx < GRID_SIZE - 1) {
        const n = idx + 1;
        if (!this.visited[n] && this.cells[n] !== slotIndex) {
          this.visited[n] = 1;
          this.queue[tail++] = n;
        }
      }
      if (gy > 0) {
        const n = idx - GRID_SIZE;
        if (!this.visited[n] && this.cells[n] !== slotIndex) {
          this.visited[n] = 1;
          this.queue[tail++] = n;
        }
      }
      if (gy < GRID_SIZE - 1) {
        const n = idx + GRID_SIZE;
        if (!this.visited[n] && this.cells[n] !== slotIndex) {
          this.visited[n] = 1;
          this.queue[tail++] = n;
        }
      }
    }

    let enclosedNew = 0;
    for (let i = 0; i < TOTAL_CELLS; i++) {
      if (PLAYABLE_MASK[i] && !this.visited[i] && this.cells[i] !== slotIndex) {
        this.cells[i] = slotIndex;
        enclosedNew++;
      }
    }

    this.recount();
    this.version++;

    const stolenBySlot: Record<number, number> = {};
    const eliminatedSlots: number[] = [];
    for (const s of activeSlots) {
      if (s === slotIndex) continue;
      const lost = Math.max(0, (prevCounts[s] ?? 0) - this.counts[s]);
      if (lost > 0) {
        stolenBySlot[s] = lost;
        if ((prevCounts[s] ?? 0) > 0 && this.counts[s] === 0) {
          eliminatedSlots.push(s);
        }
      }
    }

    return {
      capturedCells: stampedNew + enclosedNew,
      totalOwned: this.counts[slotIndex],
      stolenBySlot,
      eliminatedSlots,
    };
  }

  public expandBorder(slotIndex: number, rings = 1): number {
    let added = 0;
    for (let r = 0; r < rings; r++) {
      const toClaim: number[] = [];
      for (let gy = 1; gy < GRID_SIZE - 1; gy++) {
        for (let gx = 1; gx < GRID_SIZE - 1; gx++) {
          const idx = gy * GRID_SIZE + gx;
          if (!PLAYABLE_MASK[idx] || this.cells[idx] === slotIndex) continue;
          if (
            this.cells[idx - 1] === slotIndex ||
            this.cells[idx + 1] === slotIndex ||
            this.cells[idx - GRID_SIZE] === slotIndex ||
            this.cells[idx + GRID_SIZE] === slotIndex
          ) {
            toClaim.push(idx);
          }
        }
      }
      for (const idx of toClaim) {
        this.cells[idx] = slotIndex;
        added++;
      }
    }
    if (added > 0) {
      this.recount();
      this.version++;
    }
    return added;
  }

  public findSafeSpawnCell(existingPositions: Vec2[], minClearance = 360): { gx: number; gy: number } {
    let bestGx = Math.floor(GRID_SIZE / 2);
    let bestGy = Math.floor(GRID_SIZE / 2);
    let bestScore = -1;

    for (let attempt = 0; attempt < 48; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const r = (0.15 + Math.random() * 0.65) * (GRID_SIZE * 0.42);
      const gx = clamp(Math.floor(GRID_SIZE / 2 + Math.cos(angle) * r), 8, GRID_SIZE - 9);
      const gy = clamp(Math.floor(GRID_SIZE / 2 + Math.sin(angle) * r), 8, GRID_SIZE - 9);
      if (!PLAYABLE_MASK[gy * GRID_SIZE + gx]) continue;
      const pos = cellToWorldCenter(gx, gy);
      let minDist = Infinity;
      for (const p of existingPositions) {
        const d = Math.hypot(p.x - pos.x, p.y - pos.y);
        if (d < minDist) minDist = d;
      }
      const unownedBonus = this.cells[gy * GRID_SIZE + gx] === 0 ? 120 : 0;
      const score = (minDist === Infinity ? 1000 : minDist) + unownedBonus;
      if (minDist >= minClearance && this.cells[gy * GRID_SIZE + gx] === 0) {
        return { gx, gy };
      }
      if (score > bestScore) {
        bestScore = score;
        bestGx = gx;
        bestGy = gy;
      }
    }
    return { gx: bestGx, gy: bestGy };
  }

  public findNearestOwnedCell(slotIndex: number, fromX: number, fromY: number): Vec2 | null {
    const start = worldToCell(fromX, fromY);
    let bestDistSq = Infinity;
    let bestIdx = -1;
    for (let gy = 0; gy < GRID_SIZE; gy++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const idx = gy * GRID_SIZE + gx;
        if (this.cells[idx] !== slotIndex) continue;
        const dx = gx - start.gx;
        const dy = gy - start.gy;
        const d = dx * dx + dy * dy;
        if (d < bestDistSq) {
          bestDistSq = d;
          bestIdx = idx;
        }
      }
    }
    if (bestIdx < 0) return null;
    const gx = bestIdx % GRID_SIZE;
    const gy = (bestIdx - gx) / GRID_SIZE;
    return cellToWorldCenter(gx, gy);
  }

  public isOnTerritoryEdge(slotIndex: number, x: number, y: number): boolean {
    const { gx, gy } = worldToCell(x, y);
    const cur = this.cells[gy * GRID_SIZE + gx];
    if (cur !== slotIndex) return false;
    if (gx > 0 && this.cells[gy * GRID_SIZE + (gx - 1)] !== slotIndex) return true;
    if (gx < GRID_SIZE - 1 && this.cells[gy * GRID_SIZE + (gx + 1)] !== slotIndex) return true;
    if (gy > 0 && this.cells[(gy - 1) * GRID_SIZE + gx] !== slotIndex) return true;
    if (gy < GRID_SIZE - 1 && this.cells[(gy + 1) * GRID_SIZE + gx] !== slotIndex) return true;
    return false;
  }
}

/**
 * Extracts silky-smooth closed organic spline contours for a player's territory
 * using Marching Squares edge chaining + 2-pass Chaikin corner smoothing.
 * Used for vector Path2D territory rendering with zero blocky staircase artifacts.
 */
export function extractSmoothTerritoryLoops(cells: Uint8Array, slotIndex: number): Vec2[][] {
  const isOwned = (gx: number, gy: number): boolean => {
    if (gx < 0 || gx >= GRID_SIZE || gy < 0 || gy >= GRID_SIZE) return false;
    return cells[gy * GRID_SIZE + gx] === slotIndex;
  };

  // Adjacency map keyed by doubled integer coordinates: ky * 512 + kx
  const nextEdge = new Map<number, number[]>();
  const addSeg = (x0: number, y0: number, x1: number, y1: number) => {
    const k0 = Math.round(y0 * 2) * 512 + Math.round(x0 * 2);
    const k1 = Math.round(y1 * 2) * 512 + Math.round(x1 * 2);
    let arr = nextEdge.get(k0);
    if (!arr) {
      arr = [];
      nextEdge.set(k0, arr);
    }
    arr.push(k1);
  };

  for (let cy = -1; cy < GRID_SIZE; cy++) {
    for (let cx = -1; cx < GRID_SIZE; cx++) {
      const tl = isOwned(cx, cy) ? 8 : 0;
      const tr = isOwned(cx + 1, cy) ? 4 : 0;
      const br = isOwned(cx + 1, cy + 1) ? 2 : 0;
      const bl = isOwned(cx, cy + 1) ? 1 : 0;
      const code = tl | tr | br | bl;
      if (code === 0 || code === 15) continue;

      // Dual cell midpoints in grid-space (centered on grid cell centers at +0.5)
      const tx = cx + 1;
      const ty = cy + 0.5;
      const rx = cx + 1.5;
      const ry = cy + 1;
      const bx = cx + 1;
      const by = cy + 1.5;
      const lx = cx + 0.5;
      const ly = cy + 1;

      // Directed counter-clockwise contours around owned regions
      switch (code) {
        case 1:
          addSeg(lx, ly, bx, by);
          break;
        case 2:
          addSeg(bx, by, rx, ry);
          break;
        case 3:
          addSeg(lx, ly, rx, ry);
          break;
        case 4:
          addSeg(rx, ry, tx, ty);
          break;
        case 5:
          addSeg(lx, ly, tx, ty);
          addSeg(rx, ry, bx, by);
          break;
        case 6:
          addSeg(bx, by, tx, ty);
          break;
        case 7:
          addSeg(lx, ly, tx, ty);
          break;
        case 8:
          addSeg(tx, ty, lx, ly);
          break;
        case 9:
          addSeg(tx, ty, bx, by);
          break;
        case 10:
          addSeg(tx, ty, rx, ry);
          addSeg(bx, by, lx, ly);
          break;
        case 11:
          addSeg(tx, ty, rx, ry);
          break;
        case 12:
          addSeg(rx, ry, lx, ly);
          break;
        case 13:
          addSeg(rx, ry, bx, by);
          break;
        case 14:
          addSeg(bx, by, lx, ly);
          break;
      }
    }
  }

  const loops: Vec2[][] = [];
  const decode = (k: number): Vec2 => {
    const ky = Math.floor(k / 512);
    const kx = k - ky * 512;
    return { x: (kx / 2) * CELL_SIZE, y: (ky / 2) * CELL_SIZE };
  };

  for (const [startKey, targets] of nextEdge.entries()) {
    while (targets.length > 0) {
      const poly: Vec2[] = [decode(startKey)];
      let cur = targets.pop()!;
      let guard = 0;
      while (cur !== startKey && guard++ < 8000) {
        poly.push(decode(cur));
        const nxtList = nextEdge.get(cur);
        if (!nxtList || nxtList.length === 0) break;
        cur = nxtList.pop()!;
      }
      if (poly.length >= 3) {
        loops.push(chaikinSmoothClosed(chaikinSmoothClosed(poly)));
      }
    }
  }

  return loops;
}

function chaikinSmoothClosed(pts: Vec2[]): Vec2[] {
  const n = pts.length;
  if (n < 3) return pts;
  const out: Vec2[] = new Array(n * 2);
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    out[i * 2] = { x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 };
    out[i * 2 + 1] = { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 };
  }
  return out;
}
