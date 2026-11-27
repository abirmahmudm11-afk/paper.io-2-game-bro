import React, { useEffect, useRef } from 'react';
import { soundEngine } from '../audio/soundEngine';
import { ARENA_THEMES, COSMETICS_CATALOG, POWER_UPS } from '../game/catalog';
import { MatchSimulation } from '../game/simulation';
import {
  ARENA_CENTER,
  ARENA_RADIUS,
  ARENA_SIZE,
  CELL_SIZE,
  GRID_SIZE,
  extractSmoothTerritoryLoops,
} from '../game/territory';
import type {
  ArenaThemeId,
  BonusPickup,
  GameModeId,
  GameStatePhase,
  MatchResultSummary,
  PlayerSettings,
  ShockwaveEvent,
  SimPlayer,
} from '../game/types';
import type { HudSnapshot, OnlineRoomSnapshot } from '../types/app';

interface GameCanvasProps {
  phase: GameStatePhase;
  modeId: GameModeId;
  arenaId: ArenaThemeId;
  matchSeed: number;
  playerName: string;
  skinId: string;
  trailSkinId: string;
  patternId: string;
  markerId: string;
  settings: PlayerSettings;
  isOnlineMatch: boolean;
  isBonusCoinRush: boolean;
  onlineClientId: string | null;
  onlineSnapshotRef: React.MutableRefObject<OnlineRoomSnapshot | null>;
  onSendOnlineSteer: (angle: number) => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  onMatchFinish: (summary: MatchResultSummary) => void;
  powerUpTriggerRef: React.MutableRefObject<(() => void) | null>;
}

function buildMotifPatterns(ctx: CanvasRenderingContext2D): CanvasPattern[] {
  const patterns: CanvasPattern[] = [];
  for (let kind = 0; kind < 8; kind++) {
    const tile = document.createElement('canvas');
    tile.width = 72;
    tile.height = 72;
    const tctx = tile.getContext('2d');
    if (!tctx) continue;

    tctx.clearRect(0, 0, 72, 72);
    tctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    tctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    tctx.lineWidth = 2;

    const drawStamp = (cx: number, cy: number) => {
      tctx.save();
      tctx.translate(cx, cy);
      if (kind === 0) {
        // 4-leaf clover
        for (let a = 0; a < 4; a++) {
          tctx.rotate(Math.PI / 2);
          tctx.beginPath();
          tctx.arc(0, -6, 5, 0, Math.PI * 2);
          tctx.fill();
        }
      } else if (kind === 1) {
        // Crown / gem icon
        tctx.beginPath();
        tctx.moveTo(-9, 6);
        tctx.lineTo(-9, -4);
        tctx.lineTo(-3, 1);
        tctx.lineTo(0, -6);
        tctx.lineTo(3, 1);
        tctx.lineTo(9, -4);
        tctx.lineTo(9, 6);
        tctx.closePath();
        tctx.fill();
      } else if (kind === 2) {
        // Sparkle stars
        tctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? 9 : 4;
          const a = (i * Math.PI) / 4;
          if (i === 0) tctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else tctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        tctx.closePath();
        tctx.fill();
      } else if (kind === 3) {
        // Music notes
        tctx.beginPath();
        tctx.arc(-4, 5, 3.5, 0, Math.PI * 2);
        tctx.arc(4, 3, 3.5, 0, Math.PI * 2);
        tctx.fill();
        tctx.beginPath();
        tctx.moveTo(-1, 5);
        tctx.lineTo(-1, -6);
        tctx.lineTo(7, -8);
        tctx.lineTo(7, 3);
        tctx.stroke();
      } else if (kind === 4) {
        // Bubble dots
        tctx.beginPath();
        tctx.arc(-5, -4, 4, 0, Math.PI * 2);
        tctx.arc(6, 4, 5.5, 0, Math.PI * 2);
        tctx.fill();
      } else if (kind === 5) {
        // Geometric diamond frame
        tctx.beginPath();
        tctx.moveTo(0, -9);
        tctx.lineTo(9, 0);
        tctx.lineTo(0, 9);
        tctx.lineTo(-9, 0);
        tctx.closePath();
        tctx.stroke();
      } else if (kind === 6) {
        // Hex / brick cell
        tctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          const px = Math.cos(a) * 8;
          const py = Math.sin(a) * 8;
          if (i === 0) tctx.moveTo(px, py);
          else tctx.lineTo(px, py);
        }
        tctx.closePath();
        tctx.stroke();
      } else {
        // Diagonal ribbon stripes
        tctx.beginPath();
        tctx.moveTo(-10, 8);
        tctx.lineTo(8, -10);
        tctx.stroke();
      }
      tctx.restore();
    };

    drawStamp(18, 18);
    drawStamp(54, 54);
    const pat = ctx.createPattern(tile, 'repeat');
    if (pat) patterns.push(pat);
  }
  return patterns;
}

const OFF_SCALE = 0.5;
const OFF_SIZE = Math.round(ARENA_SIZE * OFF_SCALE);

function redrawTerritoryOffscreen(
  offCanvas: HTMLCanvasElement,
  offPatterns: CanvasPattern[],
  players: SimPlayer[],
  paths: Map<number, Path2D>,
) {
  const octx = offCanvas.getContext('2d');
  if (!octx) return;
  octx.setTransform(1, 0, 0, 1, 0, 0);
  octx.clearRect(0, 0, OFF_SIZE, OFF_SIZE);

  octx.save();
  octx.scale(OFF_SCALE, OFF_SCALE);

  for (const p of players) {
    const path = paths.get(p.slotIndex);
    if (!path) continue;

    // 3D bottom extruded bevel
    octx.save();
    octx.translate(0, 11);
    octx.fillStyle = p.borderColor;
    octx.fill(path);
    octx.restore();

    // Base territory fill
    octx.fillStyle = p.fillColor;
    octx.fill(path);

    // Clipped interior motif pattern
    const pat = offPatterns.length > 0 ? offPatterns[p.slotIndex % offPatterns.length] : null;
    if (pat) {
      octx.save();
      octx.clip(path);
      octx.fillStyle = pat;
      octx.fillRect(0, 0, ARENA_SIZE, ARENA_SIZE);
      octx.restore();
    }

    // Smooth glossy border edge
    octx.lineWidth = 2.5;
    octx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    octx.stroke(path);
  }

  octx.restore();
}

function buildPlayerTerritoryPaths(
  cells: Uint8Array,
  players: SimPlayer[],
): Map<number, Path2D> {
  const map = new Map<number, Path2D>();
  for (const p of players) {
    if (!p.alive && p.territoryCells === 0) continue;
    const loops = extractSmoothTerritoryLoops(cells, p.slotIndex);
    if (loops.length === 0) continue;
    const path = new Path2D();
    for (const poly of loops) {
      if (poly.length < 3) continue;
      path.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        path.lineTo(poly[i].x, poly[i].y);
      }
      path.closePath();
    }
    map.set(p.slotIndex, path);
  }
  return map;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  phase,
  modeId,
  arenaId,
  matchSeed,
  playerName,
  skinId,
  trailSkinId,
  patternId,
  markerId,
  settings,
  isOnlineMatch,
  isBonusCoinRush,
  onlineClientId,
  onlineSnapshotRef,
  onSendOnlineSteer,
  onHudUpdate,
  onMatchFinish,
  powerUpTriggerRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offPatternsRef = useRef<CanvasPattern[]>([]);
  const territoryOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const territoryPathsRef = useRef<Map<number, Path2D>>(new Map());
  const cachedGridVersionRef = useRef<number>(-1);

  const propsRef = useRef({
    phase,
    modeId,
    arenaId,
    settings,
    isOnlineMatch,
    isBonusCoinRush,
    onlineClientId,
    onSendOnlineSteer,
    onHudUpdate,
    onMatchFinish,
  });
  propsRef.current = {
    phase,
    modeId,
    arenaId,
    settings,
    isOnlineMatch,
    isBonusCoinRush,
    onlineClientId,
    onSendOnlineSteer,
    onHudUpdate,
    onMatchFinish,
  };

  const simRef = useRef<MatchSimulation | null>(null);
  const camRef = useRef({ x: ARENA_CENTER, y: ARENA_CENTER, zoom: 1 });
  const keysHeldRef = useRef<Set<string>>(new Set());
  const joystickRef = useRef<{
    active: boolean;
    originX: number;
    originY: number;
    curX: number;
    curY: number;
  }>({ active: false, originX: 0, originY: 0, curX: 0, curY: 0 });
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastOnlineSteerSentRef = useRef(0);
  const rleDecodedRef = useRef<Uint8Array>(new Uint8Array(GRID_SIZE * GRID_SIZE));

  // Rebuild simulation whenever matchSeed changes or switching to title attract mode
  useEffect(() => {
    const isAttract = phase === 'title';
    simRef.current = new MatchSimulation({
      modeId: isAttract ? 'classic' : modeId,
      arenaId,
      humanName: playerName,
      humanSkinId: skinId,
      humanTrailSkinId: trailSkinId,
      humanPatternId: patternId,
      humanMarkerId: markerId,
      edgeBoostEnabled: settings.edgeBoostEnabled,
      isDemoAttract: isAttract,
      isBonusCoinRush: !isAttract && isBonusCoinRush,
    });
    const human = simRef.current.getHumanPlayer();
    camRef.current = { x: human.x, y: human.y, zoom: settings.cameraZoom };
    cachedGridVersionRef.current = -1;
  }, [matchSeed, phase === 'title', modeId, arenaId, playerName, skinId, trailSkinId, patternId, markerId, isBonusCoinRush]);

  useEffect(() => {
    if (simRef.current) {
      simRef.current.edgeBoostEnabled = settings.edgeBoostEnabled;
    }
  }, [settings.edgeBoostEnabled]);

  useEffect(() => {
    powerUpTriggerRef.current = () => {
      const sim = simRef.current;
      if (sim && propsRef.current.phase === 'playing' && !propsRef.current.isOnlineMatch) {
        sim.triggerHumanPowerUp();
      }
    };
  }, [powerUpTriggerRef]);

  // Keyboard & window focus hygiene
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (propsRef.current.phase !== 'playing') return;
      const code = e.code;
      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD'
      ) {
        keysHeldRef.current.add(code);
      } else if (code === 'Space' && !e.repeat) {
        e.preventDefault();
        powerUpTriggerRef.current?.();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const clearHeld = () => {
      keysHeldRef.current.clear();
      joystickRef.current.active = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeld);
    document.addEventListener('visibilitychange', clearHeld);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeld);
      document.removeEventListener('visibilitychange', clearHeld);
    };
  }, [powerUpTriggerRef]);

  // Main isolated 60fps Canvas Loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    if (!territoryOffscreenRef.current) {
      const off = document.createElement('canvas');
      off.width = OFF_SIZE;
      off.height = OFF_SIZE;
      territoryOffscreenRef.current = off;
      const octx = off.getContext('2d');
      if (octx && offPatternsRef.current.length === 0) {
        offPatternsRef.current = buildMotifPatterns(octx);
      }
    }

    let width = container.clientWidth || 1280;
    let height = container.clientHeight || 720;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = Math.max(300, container.clientWidth);
      height = Math.max(300, container.clientHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;
    let finishedReported = false;
    let onlinePathTimer = 0;

    const submitSteerAngle = (angle: number) => {
      if (propsRef.current.isOnlineMatch) {
        const now = performance.now();
        if (now - lastOnlineSteerSentRef.current > 45) {
          lastOnlineSteerSentRef.current = now;
          propsRef.current.onSendOnlineSteer(angle);
        }
      } else if (simRef.current) {
        simRef.current.setHumanTargetAngle(angle);
      }
    };

    const applyDirectionInput = () => {
      const held = keysHeldRef.current;
      let dx = 0;
      let dy = 0;
      if (held.has('ArrowLeft') || held.has('KeyA')) dx -= 1;
      if (held.has('ArrowRight') || held.has('KeyD')) dx += 1;
      if (held.has('ArrowUp') || held.has('KeyW')) dy -= 1;
      if (held.has('ArrowDown') || held.has('KeyS')) dy += 1;

      if (dx !== 0 || dy !== 0) {
        submitSteerAngle(Math.atan2(dy, dx));
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      soundEngine.unlock();
      if (propsRef.current.phase !== 'playing') return;
      const scheme = propsRef.current.settings.controlScheme;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      if (scheme === 'joystick') {
        joystickRef.current = {
          active: true,
          originX: px,
          originY: py,
          curX: px,
          curY: py,
        };
      } else if (scheme === 'swipe') {
        swipeStartRef.current = { x: px, y: py };
      } else if (scheme === 'tap') {
        submitSteerAngle(Math.atan2(py - height / 2, px - width / 2));
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (propsRef.current.phase !== 'playing') return;
      const scheme = propsRef.current.settings.controlScheme;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      if (scheme === 'joystick' && joystickRef.current.active) {
        joystickRef.current.curX = px;
        joystickRef.current.curY = py;
        const dx = px - joystickRef.current.originX;
        const dy = py - joystickRef.current.originY;
        const deadzone = 10 / propsRef.current.settings.sensitivity;
        if (dx * dx + dy * dy > deadzone * deadzone) {
          submitSteerAngle(Math.atan2(dy, dx));
        }
      } else if (scheme === 'swipe' && swipeStartRef.current) {
        const dx = px - swipeStartRef.current.x;
        const dy = py - swipeStartRef.current.y;
        const threshold = 18 / propsRef.current.settings.sensitivity;
        if (dx * dx + dy * dy > threshold * threshold) {
          submitSteerAngle(Math.atan2(dy, dx));
          swipeStartRef.current = { x: px, y: py };
        }
      }
    };

    const onPointerUp = () => {
      joystickRef.current.active = false;
      swipeStartRef.current = null;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      const {
        phase: curPhase,
        arenaId: curArena,
        settings: curSettings,
        isOnlineMatch: curOnline,
        onlineClientId: curClientId,
      } = propsRef.current;

      const theme = ARENA_THEMES[curArena];

      if (curPhase === 'playing') {
        applyDirectionInput();
      }

      if (!curOnline) {
        const sim = simRef.current;
        if (!sim) return;

        if (curPhase === 'playing' || curPhase === 'title') {
          sim.step(dt);
        }

        while (sim.pendingSounds.length > 0) {
          const ev = sim.pendingSounds.shift()!;
          if (curPhase === 'playing') {
            soundEngine.playSfx(ev.sfx, ev.intensity);
            if (
              curSettings.vibrationEnabled &&
              typeof navigator !== 'undefined' &&
              navigator.vibrate &&
              (ev.sfx === 'elimination' || ev.sfx === 'collision' || ev.sfx === 'capture_big')
            ) {
              navigator.vibrate(ev.sfx === 'collision' ? [40, 30, 60] : 25);
            }
          }
        }

        if (sim.finished && sim.result && curPhase === 'playing' && !finishedReported) {
          finishedReported = true;
          propsRef.current.onMatchFinish({
            ...sim.result,
            capturesCount: sim.capturesCount,
          });
        }
        if (!sim.finished) finishedReported = false;

        if (cachedGridVersionRef.current !== sim.grid.version) {
          cachedGridVersionRef.current = sim.grid.version;
          territoryPathsRef.current = buildPlayerTerritoryPaths(sim.grid.cells, sim.players);
          if (territoryOffscreenRef.current) {
            redrawTerritoryOffscreen(
              territoryOffscreenRef.current,
              offPatternsRef.current,
              sim.players,
              territoryPathsRef.current,
            );
          }
        }

        const human = sim.getHumanPlayer();
        const targetZoom =
          curPhase === 'title'
            ? 0.78
            : (human.activePowerUp === 'scanner' ? 0.85 : 1.0) * curSettings.cameraZoom;

        if (curPhase === 'title') {
          const t = now * 0.00022;
          const panX = ARENA_CENTER + Math.cos(t) * 260 - 140;
          const panY = ARENA_CENTER + Math.sin(t * 0.85) * 210;
          camRef.current.x += (panX - camRef.current.x) * Math.min(1, dt * 2.5);
          camRef.current.y += (panY - camRef.current.y) * Math.min(1, dt * 2.5);
        } else {
          camRef.current.x += (human.x - camRef.current.x) * Math.min(1, dt * 9);
          camRef.current.y += (human.y - camRef.current.y) * Math.min(1, dt * 9);
        }
        camRef.current.zoom += (targetZoom - camRef.current.zoom) * Math.min(1, dt * 5);

        const shakePx = sim.screenShake * sim.screenShake * 14;
        const shakeX = shakePx > 0.2 ? (Math.random() - 0.5) * shakePx : 0;
        const shakeY = shakePx > 0.2 ? (Math.random() - 0.5) * shakePx : 0;

        renderScene(
          ctx,
          width,
          height,
          dpr,
          now,
          theme,
          sim.players,
          territoryPathsRef.current,
          territoryOffscreenRef.current,
          sim.powerUps,
          sim.bonusPickups,
          sim.shockwaves,
          sim.particles,
          sim.floatingTexts,
          camRef.current.x + shakeX,
          camRef.current.y + shakeY,
          camRef.current.zoom,
          curPhase === 'playing' && curSettings.showMinimap && !sim.isBonusCoinRush,
          human.activePowerUp === 'scanner',
        );

        if (curPhase === 'playing' && curSettings.controlScheme === 'joystick' && joystickRef.current.active) {
          drawJoystickOverlay(ctx, dpr, joystickRef.current);
        }

        hudTimer += dt;
        if (hudTimer >= 0.1 && curPhase === 'playing') {
          hudTimer = 0;
          const sorted = [...sim.players]
            .sort((a, b) => b.territoryPct - a.territoryPct)
            .slice(0, 5)
            .map((p) => ({
              id: p.id,
              name: p.name,
              pct: Number(p.territoryPct.toFixed(1)),
              color: p.fillColor,
              isHuman: p.isHuman,
            }));
          propsRef.current.onHudUpdate({
            territoryPct: sim.isBonusCoinRush ? sim.bonusCoinsCollected : Number(human.territoryPct.toFixed(1)),
            peakPct: Number(human.peakTerritoryPct.toFixed(1)),
            kills: human.kills,
            livesLeft: human.livesLeft,
            timeLeftSec: Math.ceil(sim.timeLeftSec),
            elapsedSec: Math.floor(sim.elapsedSec),
            heldPowerUp: human.heldPowerUp ? POWER_UPS[human.heldPowerUp].name : null,
            activePowerUp: human.activePowerUp ? POWER_UPS[human.activePowerUp].name : null,
            powerUpTimer: Number(human.powerUpTimer.toFixed(1)),
            edgeBoostActive: human.edgeBoostActive,
            leaderboard: sorted,
            isAlive: human.alive,
            respawnTimer: Number(human.respawnTimer.toFixed(1)),
          });
        }
      } else {
        const snap = onlineSnapshotRef.current;
        if (snap) {
          const decoded = rleDecodedRef.current;
          let idx = 0;
          for (let i = 0; i < snap.rleGrid.length; i += 2) {
            const val = snap.rleGrid[i];
            const cnt = snap.rleGrid[i + 1];
            decoded.fill(val, idx, idx + cnt);
            idx += cnt;
          }

          const me = snap.players.find((p) => p.id === curClientId) || snap.players[0];
          if (me) {
            camRef.current.x += (me.x - camRef.current.x) * Math.min(1, dt * 8);
            camRef.current.y += (me.y - camRef.current.y) * Math.min(1, dt * 8);
          }

          const mappedPlayers: SimPlayer[] = snap.players.map((p) => ({
            ...p,
            isHuman: p.id === curClientId,
            isRemote: true,
            personality: 'competitive',
            targetAngle: p.angle,
            speed: 245,
            baseSpeed: 245,
            radius: 15,
            respawnTimer: 0,
            deaths: 0,
            territoryCells: 1,
            peakTerritoryPct: p.territoryPct,
            isOutside: p.trail.length > 0,
            lastCellX: 0,
            lastCellY: 0,
            skinId: 'skin_0',
            trailSkinId: 'trail_0',
            patternId: 'pat_0',
            markerId: 'mark_0',
            activePowerUp: null,
            powerUpTimer: 0,
            heldPowerUp: null,
            invulnerableTimer: 0,
            hitFlashTimer: 0,
            captureFlashTimer: 0,
            edgeBoostActive: false,
            aiStateTimer: 0,
            aiGoalAngle: 0,
            aiExcursionTarget: 20,
          }));

          onlinePathTimer -= dt;
          if (onlinePathTimer <= 0) {
            onlinePathTimer = 0.14;
            territoryPathsRef.current = buildPlayerTerritoryPaths(decoded, mappedPlayers);
            if (territoryOffscreenRef.current) {
              redrawTerritoryOffscreen(
                territoryOffscreenRef.current,
                offPatternsRef.current,
                mappedPlayers,
                territoryPathsRef.current,
              );
            }
          }

          renderScene(
            ctx,
            width,
            height,
            dpr,
            now,
            theme,
            mappedPlayers,
            territoryPathsRef.current,
            territoryOffscreenRef.current,
            [],
            [],
            [],
            [],
            [],
            camRef.current.x,
            camRef.current.y,
            curSettings.cameraZoom,
            curSettings.showMinimap,
            false,
          );

          if (curPhase === 'playing' && curSettings.controlScheme === 'joystick' && joystickRef.current.active) {
            drawJoystickOverlay(ctx, dpr, joystickRef.current);
          }

          hudTimer += dt;
          if (hudTimer >= 0.1 && me) {
            hudTimer = 0;
            const sorted = [...snap.players]
              .sort((a, b) => b.territoryPct - a.territoryPct)
              .slice(0, 5)
              .map((p) => ({
                id: p.id,
                name: p.name,
                pct: p.territoryPct,
                color: p.fillColor,
                isHuman: p.id === curClientId,
              }));
            propsRef.current.onHudUpdate({
              territoryPct: me.territoryPct,
              peakPct: me.territoryPct,
              kills: me.kills,
              livesLeft: me.livesLeft,
              timeLeftSec: snap.timeLeftSec,
              elapsedSec: 120 - snap.timeLeftSec,
              heldPowerUp: null,
              activePowerUp: null,
              powerUpTimer: 0,
              edgeBoostActive: false,
              leaderboard: sorted,
              isAlive: me.alive,
              respawnTimer: 0,
            });
          }
        } else {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = theme.bgColor;
          ctx.fillRect(0, 0, width, height);
        }
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const sendDPad = (angle: number) => {
    soundEngine.unlock();
    if (isOnlineMatch) {
      onSendOnlineSteer(angle);
    } else if (simRef.current) {
      simRef.current.setHumanTargetAngle(angle);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden touch-none-canvas">
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        aria-label="LOOPBOUND Arena"
        className="block w-full h-full touch-none-canvas"
      />
      {phase === 'playing' && settings.controlScheme === 'dpad' && (
        <div
          className={`pointer-events-auto absolute bottom-6 z-20 grid grid-cols-3 gap-1.5 ${
            settings.handedness === 'left' ? 'right-6' : 'left-6'
          }`}
        >
          <div />
          <button
            type="button"
            aria-label="Steer Up"
            onPointerDown={() => sendDPad(-Math.PI / 2)}
            className="w-12 h-12 rounded-xl bg-white/85 text-slate-900 shadow-md border border-slate-300 font-bold active:scale-95"
          >
            ▲
          </button>
          <div />
          <button
            type="button"
            aria-label="Steer Left"
            onPointerDown={() => sendDPad(Math.PI)}
            className="w-12 h-12 rounded-xl bg-white/85 text-slate-900 shadow-md border border-slate-300 font-bold active:scale-95"
          >
            ◀
          </button>
          <div className="w-12 h-12" />
          <button
            type="button"
            aria-label="Steer Right"
            onPointerDown={() => sendDPad(0)}
            className="w-12 h-12 rounded-xl bg-white/85 text-slate-900 shadow-md border border-slate-300 font-bold active:scale-95"
          >
            ▶
          </button>
          <div />
          <button
            type="button"
            aria-label="Steer Down"
            onPointerDown={() => sendDPad(Math.PI / 2)}
            className="w-12 h-12 rounded-xl bg-white/85 text-slate-900 shadow-md border border-slate-300 font-bold active:scale-95"
          >
            ▼
          </button>
          <div />
        </div>
      )}
    </div>
  );
};

function renderScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dpr: number,
  nowMs: number,
  theme: (typeof ARENA_THEMES)[ArenaThemeId],
  players: SimPlayer[],
  territoryPaths: Map<number, Path2D>,
  territoryOffscreen: HTMLCanvasElement | null,
  powerUps: MatchSimulation['powerUps'],
  bonusPickups: BonusPickup[],
  shockwaves: ShockwaveEvent[],
  particles: MatchSimulation['particles'],
  floatingTexts: MatchSimulation['floatingTexts'],
  camX: number,
  camY: number,
  zoom: number,
  showMinimap: boolean,
  scannerActive: boolean,
) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Outer ocean / cosmic sky backdrop
  ctx.fillStyle = theme.outerVoidColor;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  // Soft drop shadow beneath the circular arena disc
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.beginPath();
  ctx.arc(ARENA_CENTER, ARENA_CENTER + 16, ARENA_RADIUS + 8, 0, Math.PI * 2);
  ctx.fill();

  // Viewport-culled arena floor & grid lines (masked cleanly at rim via even-odd ocean ring below)
  const stepPx = CELL_SIZE * 2;
  const halfW = (width / zoom) * 0.5 + stepPx;
  const halfH = (height / zoom) * 0.5 + stepPx;
  const minX = Math.max(0, Math.floor((camX - halfW) / stepPx) * stepPx);
  const maxX = Math.min(ARENA_SIZE, Math.ceil((camX + halfW) / stepPx) * stepPx);
  const minY = Math.max(0, Math.floor((camY - halfH) / stepPx) * stepPx);
  const maxY = Math.min(ARENA_SIZE, Math.ceil((camY + halfH) / stepPx) * stepPx);

  ctx.fillStyle = theme.bgColor;
  ctx.beginPath();
  ctx.arc(ARENA_CENTER, ARENA_CENTER, ARENA_RADIUS, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = theme.gridColor;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const rSq = ARENA_RADIUS * ARENA_RADIUS;
  for (let x = minX; x <= maxX; x += stepPx) {
    const dx = x - ARENA_CENTER;
    if (dx * dx >= rSq) continue;
    const chordY = Math.sqrt(rSq - dx * dx);
    const y0 = Math.max(minY, ARENA_CENTER - chordY);
    const y1 = Math.min(maxY, ARENA_CENTER + chordY);
    if (y1 > y0) {
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y1);
    }
  }
  for (let y = minY; y <= maxY; y += stepPx) {
    const dy = y - ARENA_CENTER;
    if (dy * dy >= rSq) continue;
    const chordX = Math.sqrt(rSq - dy * dy);
    const x0 = Math.max(minX, ARENA_CENTER - chordX);
    const x1 = Math.min(maxX, ARENA_CENTER + chordX);
    if (x1 > x0) {
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
    }
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Blit ONLY the visible viewport slice of cached vector territories
  const vw = Math.max(0, maxX - minX);
  const vh = Math.max(0, maxY - minY);
  if (territoryOffscreen && vw > 0 && vh > 0) {
    ctx.drawImage(
      territoryOffscreen,
      minX * OFF_SCALE,
      minY * OFF_SCALE,
      vw * OFF_SCALE,
      vh * OFF_SCALE,
      minX,
      minY,
      vw,
      vh,
    );
  }

  // Lightweight white capture flash overlay only for players actively flashing
  for (const p of players) {
    if (p.captureFlashTimer <= 0) continue;
    const path = territoryPaths.get(p.slotIndex);
    if (!path) continue;
    const flashAlpha = Math.min(0.65, p.captureFlashTimer * 1.15);
    ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
    ctx.fill(path);
  }

  // Bonus Coin Rush pickups (coins + gems)
  for (const bp of bonusPickups) {
    if (bp.collected) continue;
    const bob = Math.sin(bp.pulsePhase) * 2.5;
    ctx.save();
    ctx.translate(bp.x, bp.y + bob);
    if (bp.kind === 'coin') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
      ctx.beginPath();
      ctx.ellipse(0, 11 - bob * 0.5, 11, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(0, 2, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FEF9C3';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#D97706';
      ctx.fillRect(-2, -5, 4, 10);
    } else {
      ctx.fillStyle = '#DB2777';
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(11, 0);
      ctx.lineTo(0, 13);
      ctx.lineTo(-11, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#F472B6';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(7, -1);
      ctx.lineTo(0, 9);
      ctx.lineTo(-7, -1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Power-ups on arena
  for (const pu of powerUps) {
    const def = POWER_UPS[pu.type];
    const pulse = 1 + Math.sin(pu.pulsePhase) * 0.12;
    ctx.save();
    ctx.translate(pu.x, pu.y);
    ctx.scale(pulse, pulse);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(0, 0, pu.radius + 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.arc(0, 0, pu.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.name[0], 0, 0.5);
    ctx.restore();
  }

  // Expanding shockwave rings
  for (const sw of shockwaves) {
    const alpha = Math.max(0, sw.life / sw.maxLife);
    ctx.save();
    ctx.strokeStyle = sw.color;
    ctx.globalAlpha = alpha * 0.65;
    ctx.lineWidth = 8 * alpha + 2;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = alpha * 0.8;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // Folded paper ribbon trails (smooth quadratic curve + crisp outer edge + translucent center)
  for (const p of players) {
    if (!p.alive || !p.isOutside || p.trail.length === 0) continue;
    const pts = [...p.trail, { x: p.x, y: p.y }];
    if (pts.length < 2) continue;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) * 0.5;
      const my = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);

    // Outer darker ribbon edge
    ctx.strokeStyle =
      p.activePowerUp === 'trail_shield'
        ? '#059669'
        : scannerActive && !p.isHuman
        ? '#CA8A04'
        : p.borderColor;
    ctx.lineWidth = p.radius * 1.32;
    ctx.globalAlpha = 0.72;
    ctx.stroke();

    // Inner bright translucent paper ribbon
    ctx.strokeStyle = p.activePowerUp === 'trail_shield' ? '#6EE7B7' : p.trailColor;
    ctx.lineWidth = p.radius * 0.86;
    ctx.globalAlpha = 0.85;
    ctx.stroke();

    // Center white glossy highlight line
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = p.radius * 0.34;
    ctx.globalAlpha = 0.55;
    ctx.stroke();
    ctx.restore();
  }

  // Player avatars (cute layered 3D markers with turn tilt & rainbow rim boost)
  for (const p of players) {
    if (!p.alive) continue;
    const skin = COSMETICS_CATALOG.find((c) => c.id === p.skinId);
    ctx.save();
    ctx.translate(p.x, p.y);

    if (p.edgeBoostActive) {
      const hue = Math.round((nowMs * 0.25) % 360);
      ctx.strokeStyle = `hsl(${hue}, 95%, 62%)`;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (p.invulnerableTimer > 0) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Drop shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.arc(0, 5, p.radius + 1, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(p.angle);
    const shapeIdx = p.slotIndex % 3;
    ctx.fillStyle = p.hitFlashTimer > 0 ? '#ffffff' : p.fillColor;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;

    if (shapeIdx === 1) {
      // Smooth candy disc avatar
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Rounded 3D cube avatar
      ctx.beginPath();
      ctx.roundRect(-p.radius, -p.radius, p.radius * 2, p.radius * 2, 9);
      ctx.fill();
      ctx.stroke();
    }

    if (skin) {
      ctx.fillStyle = skin.secondaryColor;
      ctx.beginPath();
      ctx.arc(-p.radius * 0.15, 0, p.radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    // Expressive eyes facing forward
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.radius * 0.42, -p.radius * 0.34, 3.6, 0, Math.PI * 2);
    ctx.arc(p.radius * 0.42, p.radius * 0.34, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(p.radius * 0.48, -p.radius * 0.34, 1.8, 0, Math.PI * 2);
    ctx.arc(p.radius * 0.48, p.radius * 0.34, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = theme.ambientMood === 'deep' || theme.ambientMood === 'intense' ? '#F8FAFC' : '#0F172A';
    ctx.font = '700 12px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.name, 0, -p.radius - 11);

    ctx.restore();
  }

  // Particles
  for (let i = 0; i < particles.length; i++) {
    const pt = particles[i];
    if (!pt.active) continue;
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Floating popups
  for (const ft of floatingTexts) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
    ctx.font = '700 17px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3.5;
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }

  // Glossy white + theme circular rim border
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(ARENA_CENTER, ARENA_CENTER, ARENA_RADIUS, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = theme.borderColor;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(ARENA_CENTER, ARENA_CENTER, ARENA_RADIUS + 9, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore(); // end world transform

  // Circular radar minimap in bottom-right corner
  if (showMinimap) {
    const mapSize = width < 640 ? 84 : 104;
    const radius = mapSize / 2;
    const pad = 16;
    const cx = width - radius - pad;
    const cy = height - radius - pad;

    ctx.save();
    ctx.fillStyle =
      theme.ambientMood === 'deep' || theme.ambientMood === 'intense'
        ? 'rgba(15, 23, 42, 0.85)'
        : 'rgba(255, 255, 255, 0.9)';
    ctx.strokeStyle = theme.borderColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
    ctx.clip();
    const scale = mapSize / (ARENA_RADIUS * 2);
    ctx.translate(cx - ARENA_CENTER * scale, cy - ARENA_CENTER * scale);
    ctx.scale(scale, scale);
    if (territoryOffscreen) {
      ctx.drawImage(territoryOffscreen, 0, 0, ARENA_SIZE, ARENA_SIZE);
    }
    ctx.restore();

    for (const p of players) {
      if (!p.alive) continue;
      const px = cx + ((p.x - ARENA_CENTER) / ARENA_RADIUS) * (radius - 4);
      const py = cy + ((p.y - ARENA_CENTER) / ARENA_RADIUS) * (radius - 4);
      ctx.fillStyle = p.isHuman ? '#FFFFFF' : p.fillColor;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, p.isHuman ? 3.5 : 2.2, 0, Math.PI * 2);
      ctx.fill();
      if (p.isHuman) ctx.stroke();
    }
    ctx.restore();
  }
}

function drawJoystickOverlay(
  ctx: CanvasRenderingContext2D,
  dpr: number,
  joy: { originX: number; originY: number; curX: number; curY: number },
) {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(joy.originX, joy.originY, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const dx = joy.curX - joy.originX;
  const dy = joy.curY - joy.originY;
  const dist = Math.hypot(dx, dy);
  const maxR = 34;
  const kx = dist > maxR ? joy.originX + (dx / dist) * maxR : joy.curX;
  const ky = dist > maxR ? joy.originY + (dy / dist) * maxR : joy.curY;

  ctx.fillStyle = 'rgba(14, 165, 233, 0.85)';
  ctx.beginPath();
  ctx.arc(kx, ky, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
