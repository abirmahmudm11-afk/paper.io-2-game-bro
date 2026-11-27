import { ARENA_THEMES, GAME_MODES, POWER_UPS } from './catalog.ts';
import { computeAISteering } from './ai.ts';
import {
  ARENA_CENTER,
  ARENA_RADIUS,
  CELL_SIZE,
  GRID_SIZE,
  TOTAL_PLAYABLE_CELLS,
  TerritoryGrid,
  clamp,
  clampToArena,
  pointToSegmentDistSq,
  rotateTowards,
} from './territory.ts';
import type {
  AIPersonality,
  ArenaThemeId,
  BonusPickup,
  FloatingTextEvent,
  GameModeId,
  MatchResultSummary,
  PooledParticle,
  PowerUpType,
  ResultStandingEntry,
  ShockwaveEvent,
  SimPlayer,
  SimSoundEvent,
  WorldPowerUp,
} from './types.ts';

const BOT_NAMES = [
  'Nate', 'Chloe', 'Lucas', 'Sofia', 'Max_07', 'Mia', 'Kite', 'Velo', 'Mochi', 'Zeph', 'Cobalt',
];

const PERSONALITY_ROTATION: AIPersonality[] = [
  'casual',
  'defensive',
  'aggressive',
  'strategic',
  'competitive',
  'advanced',
  'beginner',
];

const PARTICLE_POOL_SIZE = 240;

export interface MatchSimulationOptions {
  modeId: GameModeId;
  arenaId: ArenaThemeId;
  humanName: string;
  humanSkinId?: string;
  humanTrailSkinId?: string;
  humanPatternId?: string;
  humanMarkerId?: string;
  edgeBoostEnabled?: boolean;
  isDemoAttract?: boolean;
  isBonusCoinRush?: boolean;
}

export class MatchSimulation {
  public readonly modeId: GameModeId;
  public readonly arenaId: ArenaThemeId;
  public readonly grid: TerritoryGrid;
  public readonly players: SimPlayer[] = [];
  public readonly powerUps: WorldPowerUp[] = [];
  public readonly particles: PooledParticle[];
  public readonly floatingTexts: FloatingTextEvent[] = [];
  public readonly shockwaves: ShockwaveEvent[] = [];
  public readonly bonusPickups: BonusPickup[] = [];
  public readonly pendingSounds: SimSoundEvent[] = [];

  public elapsedSec = 0;
  public timeLeftSec = 0;
  public hitstopTimer = 0;
  public screenShake = 0;
  public capturesCount = 0;
  public powerUpsCollected = 0;
  public bonusCoinsCollected = 0;
  public finished = false;
  public result: MatchResultSummary | null = null;
  public edgeBoostEnabled: boolean;
  public isDemoAttract: boolean;
  public isBonusCoinRush: boolean;

  private particleCursor = 0;
  private nextFloatingId = 1;
  private nextShockwaveId = 1;
  private nextPowerUpId = 1;
  private powerUpSpawnTimer = 4.0;
  private nextBotSpawnSlot = 1;

  constructor(opts: MatchSimulationOptions) {
    this.modeId = opts.modeId;
    this.arenaId = opts.arenaId;
    this.edgeBoostEnabled = opts.edgeBoostEnabled ?? true;
    this.isDemoAttract = opts.isDemoAttract ?? false;
    this.isBonusCoinRush = opts.isBonusCoinRush ?? false;
    this.grid = new TerritoryGrid();
    this.particles = Array.from({ length: PARTICLE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 4,
      color: '#ffffff',
    }));

    const mode = GAME_MODES[opts.modeId];
    const theme = ARENA_THEMES[opts.arenaId];
    this.timeLeftSec = this.isBonusCoinRush ? 12 : mode.durationSec;

    const totalParticipants = this.isBonusCoinRush ? 1 : 1 + mode.aiCount;
    const baseSpeed = (this.isBonusCoinRush ? 285 : 245) * mode.speedMultiplier;

    // Spawn human player near center-left on a smooth circular disk
    const humanSlot = this.nextBotSpawnSlot++;
    const humanColor = theme.palette[0];
    const humanStart = {
      gx: Math.floor(GRID_SIZE * 0.42),
      gy: Math.floor(GRID_SIZE * 0.5),
    };
    this.grid.stampInitialPatch(humanSlot, humanStart.gx, humanStart.gy, 3);
    const humanWorld = {
      x: (humanStart.gx + 0.5) * CELL_SIZE,
      y: (humanStart.gy + 0.5) * CELL_SIZE,
    };

    this.players.push({
      id: 'human',
      slotIndex: humanSlot,
      name: opts.humanName || 'Player',
      isHuman: !this.isDemoAttract,
      isRemote: false,
      personality: 'competitive',
      x: humanWorld.x,
      y: humanWorld.y,
      angle: 0,
      targetAngle: 0,
      speed: baseSpeed,
      baseSpeed,
      radius: 15,
      alive: true,
      respawnTimer: 0,
      livesLeft: mode.playerLives,
      kills: 0,
      deaths: 0,
      territoryCells: this.grid.counts[humanSlot],
      territoryPct: (this.grid.counts[humanSlot] / TOTAL_PLAYABLE_CELLS) * 100,
      peakTerritoryPct: (this.grid.counts[humanSlot] / TOTAL_PLAYABLE_CELLS) * 100,
      trail: [],
      isOutside: false,
      lastCellX: humanStart.gx,
      lastCellY: humanStart.gy,
      fillColor: humanColor.fill,
      borderColor: humanColor.border,
      trailColor: humanColor.trail,
      skinId: opts.humanSkinId ?? 'skin_0',
      trailSkinId: opts.humanTrailSkinId ?? 'trail_0',
      patternId: opts.humanPatternId ?? 'pat_0',
      markerId: opts.humanMarkerId ?? 'mark_0',
      activePowerUp: null,
      powerUpTimer: 0,
      heldPowerUp: null,
      invulnerableTimer: 5.0,
      hitFlashTimer: 0,
      captureFlashTimer: 0,
      edgeBoostActive: false,
      aiStateTimer: 0,
      aiGoalAngle: 0,
      aiExcursionTarget: 20,
    });

    if (this.isBonusCoinRush) {
      // Populate Bonus Coin Rush staggered coin & gem grid inside the circular disk
      let pid = 1;
      const step = 92;
      for (let y = ARENA_CENTER - ARENA_RADIUS + 110; y <= ARENA_CENTER + ARENA_RADIUS - 110; y += step) {
        const rowOffset = Math.round(y / step) % 2 === 0 ? 0 : step * 0.5;
        for (let x = ARENA_CENTER - ARENA_RADIUS + 110 + rowOffset; x <= ARENA_CENTER + ARENA_RADIUS - 110; x += step) {
          if (Math.hypot(x - ARENA_CENTER, y - ARENA_CENTER) > ARENA_RADIUS - 95) continue;
          if (Math.hypot(x - humanWorld.x, y - humanWorld.y) < 110) continue;
          const isGem = (pid % 5) === 0;
          this.bonusPickups.push({
            id: pid++,
            kind: isGem ? 'gem' : 'coin',
            x,
            y,
            value: isGem ? 15 : 5,
            collected: false,
            pulsePhase: (pid * 0.4) % (Math.PI * 2),
          });
        }
      }
      return;
    }

    // Spawn AI bots evenly distributed inside circular arena, keeping player's forward lane open
    for (let i = 1; i < totalParticipants; i++) {
      const slot = this.nextBotSpawnSlot++;
      const t = (i - 1) / Math.max(1, mode.aiCount - 1);
      const angleOffset = 0.65 + t * (Math.PI * 2 - 1.3);
      const distCells = Math.floor(GRID_SIZE * 0.31);
      const gx = clamp(Math.floor(GRID_SIZE / 2 + Math.cos(angleOffset) * distCells), 12, GRID_SIZE - 13);
      const gy = clamp(Math.floor(GRID_SIZE / 2 + Math.sin(angleOffset) * distCells), 12, GRID_SIZE - 13);
      const isBoss = opts.modeId === 'boss_challenge' && i === 1;
      const pal = theme.palette[i % theme.palette.length];

      this.grid.stampInitialPatch(slot, gx, gy, isBoss ? 4 : 3);
      const personality: AIPersonality = isBoss
        ? 'boss_titan'
        : opts.modeId === 'training'
        ? 'beginner'
        : opts.modeId === 'relaxed'
        ? 'casual'
        : PERSONALITY_ROTATION[(i - 1) % PERSONALITY_ROTATION.length];

      const botSpeed = baseSpeed * (isBoss ? 1.14 : 0.94 + (i % 3) * 0.03);
      this.players.push({
        id: `bot_${i}`,
        slotIndex: slot,
        name: isBoss ? 'Titan Core' : BOT_NAMES[(i - 1) % BOT_NAMES.length],
        isHuman: false,
        isRemote: false,
        personality,
        x: (gx + 0.5) * CELL_SIZE,
        y: (gy + 0.5) * CELL_SIZE,
        angle: angleOffset + Math.PI * 0.5,
        targetAngle: angleOffset + Math.PI * 0.5,
        speed: botSpeed,
        baseSpeed: botSpeed,
        radius: isBoss ? 19 : 15,
        alive: true,
        respawnTimer: 0,
        livesLeft: isBoss ? 3 : mode.allowRespawn ? 99 : 1,
        kills: 0,
        deaths: 0,
        territoryCells: this.grid.counts[slot],
        territoryPct: (this.grid.counts[slot] / TOTAL_PLAYABLE_CELLS) * 100,
        peakTerritoryPct: (this.grid.counts[slot] / TOTAL_PLAYABLE_CELLS) * 100,
        trail: [],
        isOutside: false,
        lastCellX: gx,
        lastCellY: gy,
        fillColor: pal.fill,
        borderColor: pal.border,
        trailColor: pal.trail,
        skinId: `skin_${(i * 3) % 18}`,
        trailSkinId: `trail_${(i * 2) % 16}`,
        patternId: `pat_${i % 16}`,
        markerId: `mark_${i % 12}`,
        activePowerUp: null,
        powerUpTimer: 0,
        heldPowerUp: null,
        invulnerableTimer: 2.0,
        hitFlashTimer: 0,
        captureFlashTimer: 0,
        edgeBoostActive: false,
        aiStateTimer: Math.random() * 0.3,
        aiGoalAngle: angleOffset + Math.PI,
        aiExcursionTarget: 22,
      });
    }

    if (mode.powerUpsEnabled) {
      this.spawnPowerUp();
      this.spawnPowerUp();
    }
  }

  public getHumanPlayer(): SimPlayer {
    return this.players[0];
  }

  public setHumanTargetAngle(angle: number): void {
    const human = this.players[0];
    if (human && human.isHuman && human.alive) {
      human.targetAngle = angle;
    }
  }

  public triggerHumanPowerUp(): boolean {
    const human = this.players[0];
    if (!human || !human.alive || !human.heldPowerUp) return false;
    const type = human.heldPowerUp;
    human.heldPowerUp = null;
    this.activatePowerUpOnPlayer(human, type);
    return true;
  }

  private addShockwave(x: number, y: number, color: string, maxRadius = 240): void {
    this.shockwaves.push({
      id: this.nextShockwaveId++,
      x,
      y,
      radius: 16,
      maxRadius,
      color,
      life: 0.55,
      maxLife: 0.55,
    });
  }

  private activatePowerUpOnPlayer(player: SimPlayer, type: PowerUpType): void {
    const def = POWER_UPS[type];
    this.emitSound('powerup_activate', 1);
    this.spawnBurst(player.x, player.y, def.color, 18);
    this.addShockwave(player.x, player.y, def.color, 250);
    this.addFloatingText(player.x, player.y - 24, def.name, def.color);

    if (type === 'territory_surge') {
      const added = this.grid.expandBorder(player.slotIndex, 2);
      if (added > 0) {
        player.captureFlashTimer = 0.5;
        this.syncAllTerritoryStats();
        this.addFloatingText(
          player.x,
          player.y - 44,
          `+${((added / TOTAL_PLAYABLE_CELLS) * 100).toFixed(1)}% Surge`,
          def.color,
        );
      }
      return;
    }

    if (type === 'recovery') {
      player.livesLeft = Math.min(99, player.livesLeft + 1);
      return;
    }

    if (type === 'safe_return') {
      const home = this.grid.findNearestOwnedCell(player.slotIndex, player.x, player.y);
      if (home) {
        if (player.isOutside && player.trail.length > 0) {
          player.trail.push({ x: home.x, y: home.y });
          const activeSlots = this.players.filter((p) => p.alive).map((p) => p.slotIndex);
          const cap = this.grid.captureTrail(player.slotIndex, player.trail, activeSlots);
          player.trail = [];
          player.isOutside = false;
          this.handleCaptureOutcome(player, cap);
        }
        player.x = home.x;
        player.y = home.y;
        player.invulnerableTimer = 1.2;
      }
      return;
    }

    player.activePowerUp = type;
    player.powerUpTimer = def.durationSec;
  }

  private spawnPowerUp(): void {
    if (this.powerUps.length >= 6) return;
    const types = Object.keys(POWER_UPS) as PowerUpType[];
    const type = types[Math.floor(Math.random() * types.length)];
    const angle = Math.random() * Math.PI * 2;
    const r = (0.12 + Math.random() * 0.72) * (ARENA_RADIUS - 120);
    const x = ARENA_CENTER + Math.cos(angle) * r;
    const y = ARENA_CENTER + Math.sin(angle) * r;
    this.powerUps.push({
      id: `pu_${this.nextPowerUpId++}`,
      type,
      x,
      y,
      radius: 19,
      pulsePhase: Math.random() * Math.PI * 2,
    });
  }

  public spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 85 + Math.random() * 230;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd;
      p.maxLife = 0.35 + Math.random() * 0.4;
      p.life = p.maxLife;
      p.size = 3.5 + Math.random() * 5;
      p.color = color;
    }
  }

  private addFloatingText(x: number, y: number, text: string, color: string): void {
    this.floatingTexts.push({
      id: this.nextFloatingId++,
      x,
      y,
      text,
      color,
      life: 1.0,
      maxLife: 1.0,
    });
  }

  private emitSound(sfx: SimSoundEvent['sfx'], intensity = 1): void {
    this.pendingSounds.push({ sfx, intensity });
  }

  public step(rawDt: number): void {
    if (this.finished) return;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    this.screenShake = Math.max(0, this.screenShake - dt * 2.8);
    this.updateVisualTimers(dt);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    const mode = GAME_MODES[this.modeId];
    this.elapsedSec += dt;

    if ((this.isBonusCoinRush || mode.durationSec > 0) && !this.isDemoAttract) {
      this.timeLeftSec = Math.max(0, this.timeLeftSec - dt);
      if (this.timeLeftSec === 0) {
        if (this.isBonusCoinRush) {
          this.endMatch(true, `Bonus Rush complete! Scooped ${this.bonusCoinsCollected} coins!`);
        } else {
          this.finishMatchByTimer();
        }
        return;
      }
    }

    if (mode.powerUpsEnabled && !this.isBonusCoinRush) {
      this.powerUpSpawnTimer -= dt;
      if (this.powerUpSpawnTimer <= 0) {
        this.spawnPowerUp();
        this.powerUpSpawnTimer = 6.0;
      }
      for (const pu of this.powerUps) {
        pu.pulsePhase += dt * 4;
      }
    }

    const survivalScale =
      this.modeId === 'survival' ? 1 + Math.min(0.45, Math.floor(this.elapsedSec / 20) * 0.08) : 1;

    const human = this.players[0];
    const slowActive = human?.alive && human.activePowerUp === 'slow_motion';

    for (const player of this.players) {
      if (!player.alive) {
        if (player.respawnTimer > 0) {
          player.respawnTimer -= dt;
          if (player.respawnTimer <= 0) {
            this.respawnPlayer(player);
          }
        }
        continue;
      }

      if (player.invulnerableTimer > 0) player.invulnerableTimer = Math.max(0, player.invulnerableTimer - dt);
      if (player.hitFlashTimer > 0) player.hitFlashTimer = Math.max(0, player.hitFlashTimer - dt);
      if (player.captureFlashTimer > 0) player.captureFlashTimer = Math.max(0, player.captureFlashTimer - dt);

      if (player.activePowerUp) {
        player.powerUpTimer -= dt;
        if (player.powerUpTimer <= 0) {
          if (player.isHuman) this.emitSound('powerup_expire');
          player.activePowerUp = null;
          player.powerUpTimer = 0;
        }
      }

      if (!player.isHuman && !player.isRemote) {
        player.targetAngle = computeAISteering(
          player,
          this.players,
          this.grid,
          this.powerUps,
          dt,
          mode.aiDifficultyScale * survivalScale,
        );
      }

      const turnRate = 16.0;
      player.angle = rotateTowards(player.angle, player.targetAngle, turnRate * dt);

      const distCenter = Math.hypot(player.x - ARENA_CENTER, player.y - ARENA_CENTER);
      const nearOuterRim = distCenter >= ARENA_RADIUS - player.radius - 18;
      player.edgeBoostActive =
        this.edgeBoostEnabled &&
        (nearOuterRim || (!player.isOutside && this.grid.isOnTerritoryEdge(player.slotIndex, player.x, player.y)));

      let speedMul = 1.0;
      if (player.activePowerUp === 'speed_pulse') speedMul *= 1.4;
      if (player.edgeBoostActive) speedMul *= nearOuterRim ? 1.24 : 1.12;
      if (!player.isHuman && slowActive) speedMul *= 0.7;
      if (!player.isHuman && this.modeId === 'survival') speedMul *= survivalScale;

      player.speed = player.baseSpeed * speedMul;
      let nx = player.x + Math.cos(player.angle) * player.speed * dt;
      let ny = player.y + Math.sin(player.angle) * player.speed * dt;

      // Circular rim slide: gliding against the outer boundary bends smoothly along the rim instead of sudden death
      const boundPad = player.radius + 4;
      const clamped = clampToArena(nx, ny, boundPad);
      if (clamped.hitRim) {
        nx = clamped.x;
        ny = clamped.y;
        const radialAngle = Math.atan2(ny - ARENA_CENTER, nx - ARENA_CENTER);
        const tangentA = radialAngle + Math.PI / 2;
        const tangentB = radialAngle - Math.PI / 2;
        const diffA = Math.abs(Math.atan2(Math.sin(player.angle - tangentA), Math.cos(player.angle - tangentA)));
        const diffB = Math.abs(Math.atan2(Math.sin(player.angle - tangentB), Math.cos(player.angle - tangentB)));
        player.angle = diffA < diffB ? tangentA : tangentB;
      }

      player.x = nx;
      player.y = ny;

      // Bonus Coin Rush coin & gem pickups
      if (this.isBonusCoinRush && player.isHuman) {
        for (const bp of this.bonusPickups) {
          bp.pulsePhase += dt * 4;
          if (bp.collected) continue;
          const dist = Math.hypot(bp.x - player.x, bp.y - player.y);
          if (dist <= player.radius + 24) {
            bp.collected = true;
            this.bonusCoinsCollected += bp.value;
            this.emitSound('reward_collect', 1);
            this.spawnBurst(bp.x, bp.y, bp.kind === 'gem' ? '#F472B6' : '#FACC15', 8);
          }
        }
      }

      // Power-up pickup check
      for (let i = this.powerUps.length - 1; i >= 0; i--) {
        const pu = this.powerUps[i];
        const pullRange = player.activePowerUp === 'magnet' ? 110 : 0;
        const dist = Math.hypot(pu.x - player.x, pu.y - player.y);
        if (pullRange > 0 && dist < pullRange && dist > 1) {
          pu.x += ((player.x - pu.x) / dist) * 280 * dt;
          pu.y += ((player.y - pu.y) / dist) * 280 * dt;
        }
        if (dist <= player.radius + pu.radius) {
          this.powerUps.splice(i, 1);
          if (player.isHuman) {
            this.powerUpsCollected++;
            if (!player.heldPowerUp) {
              player.heldPowerUp = pu.type;
              this.emitSound('reward_collect');
              this.addShockwave(player.x, player.y, POWER_UPS[pu.type].color, 180);
              this.addFloatingText(player.x, player.y - 24, `Got ${POWER_UPS[pu.type].name}`, POWER_UPS[pu.type].color);
            } else {
              this.activatePowerUpOnPlayer(player, pu.type);
            }
          } else {
            this.activatePowerUpOnPlayer(player, pu.type);
          }
        }
      }

      // Territory / Trail state check (skip trail capture during Bonus Coin Rush)
      if (!this.isBonusCoinRush) {
        const ownerAtPos = this.grid.getOwnerAtWorld(player.x, player.y);
        if (ownerAtPos !== player.slotIndex) {
          if (!player.isOutside) {
            player.isOutside = true;
            player.trail = [{ x: player.x, y: player.y }];
            if (player.isHuman) this.emitSound('trail_start');
          } else {
            const last = player.trail[player.trail.length - 1];
            const distSq = (player.x - last.x) ** 2 + (player.y - last.y) ** 2;
            if (distSq >= 9 * 9) {
              player.trail.push({ x: player.x, y: player.y });
            }
          }
        } else if (player.isOutside) {
          player.trail.push({ x: player.x, y: player.y });
          const activeSlots = this.players.filter((p) => p.alive).map((p) => p.slotIndex);
          const cap = this.grid.captureTrail(player.slotIndex, player.trail, activeSlots);
          player.trail = [];
          player.isOutside = false;
          this.handleCaptureOutcome(player, cap);
        }
      }
    }

    if (!this.isBonusCoinRush) {
      this.resolveCollisions();
    }

    if (!this.isDemoAttract && !this.isBonusCoinRush) {
      this.checkModeVictory();
    }
  }

  private handleCaptureOutcome(
    player: SimPlayer,
    cap: ReturnType<TerritoryGrid['captureTrail']>,
  ): void {
    this.syncAllTerritoryStats();
    player.captureFlashTimer = 0.55;
    const pctDelta = (cap.capturedCells / TOTAL_PLAYABLE_CELLS) * 100;
    if (player.isHuman) {
      this.capturesCount++;
      this.emitSound(pctDelta >= 2.0 ? 'capture_big' : 'capture_small', clamp(pctDelta / 3, 0.45, 1.5));
      if (pctDelta >= 0.35) {
        this.addFloatingText(
          player.x,
          player.y - 28,
          `+${pctDelta.toFixed(1)}%`,
          player.fillColor,
        );
      }
      if (pctDelta >= 3.5) {
        this.hitstopTimer = 0.032;
        this.screenShake = Math.min(1, this.screenShake + 0.32);
      }
    }
    this.spawnBurst(player.x, player.y, '#ffffff', pctDelta >= 2 ? 20 : 10);
    this.spawnBurst(player.x, player.y, player.fillColor, pctDelta >= 2 ? 16 : 8);

    for (const elimSlot of cap.eliminatedSlots) {
      const victim = this.players.find((p) => p.slotIndex === elimSlot && p.alive);
      if (victim) {
        this.eliminatePlayer(victim, player, 'conquered');
      }
    }
  }

  private resolveCollisions(): void {
    for (let i = 0; i < this.players.length; i++) {
      const attacker = this.players[i];
      if (!attacker.alive) continue;

      if (
        this.modeId !== 'training' &&
        attacker.personality !== 'boss_titan' &&
        attacker.isOutside &&
        attacker.trail.length > 18
      ) {
        const hitRadiusSq = (attacker.radius * 0.58) ** 2;
        for (let t = 0; t < attacker.trail.length - 15; t++) {
          const a = attacker.trail[t];
          const b = attacker.trail[t + 1];
          if (pointToSegmentDistSq(attacker.x, attacker.y, a.x, a.y, b.x, b.y) <= hitRadiusSq) {
            this.eliminatePlayer(attacker, null, 'self_trail');
            break;
          }
        }
        if (!attacker.alive) continue;
      }

      for (let j = 0; j < this.players.length; j++) {
        if (i === j) continue;
        const victim = this.players[j];
        if (!victim.alive || victim.invulnerableTimer > 0) continue;

        if (victim.isOutside && victim.trail.length >= 2) {
          const cutRadiusSq = (attacker.radius + 7) ** 2;
          let hit = false;
          for (let t = 0; t < victim.trail.length - 1; t++) {
            const a = victim.trail[t];
            const b = victim.trail[t + 1];
            if (pointToSegmentDistSq(attacker.x, attacker.y, a.x, a.y, b.x, b.y) <= cutRadiusSq) {
              hit = true;
              break;
            }
          }
          if (!hit && victim.trail.length > 0) {
            const last = victim.trail[victim.trail.length - 1];
            if (pointToSegmentDistSq(attacker.x, attacker.y, last.x, last.y, victim.x, victim.y) <= cutRadiusSq) {
              hit = true;
            }
          }

          if (hit) {
            if (victim.activePowerUp === 'trail_shield') {
              victim.activePowerUp = null;
              victim.powerUpTimer = 0;
              victim.invulnerableTimer = 1.0;
              this.spawnBurst(attacker.x, attacker.y, '#10B981', 14);
              this.addShockwave(victim.x, victim.y, '#10B981', 160);
              this.addFloatingText(victim.x, victim.y - 24, 'Shield Saved!', '#10B981');
            } else {
              this.eliminatePlayer(victim, attacker, 'trail_cut');
            }
          }
        }
      }
    }

    for (let i = 0; i < this.players.length; i++) {
      const a = this.players[i];
      if (!a.alive || a.invulnerableTimer > 0) continue;
      for (let j = i + 1; j < this.players.length; j++) {
        const b = this.players[j];
        if (!b.alive || b.invulnerableTimer > 0) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        if (dx * dx + dy * dy <= minDist * minDist) {
          const aHome = !a.isOutside;
          const bHome = !b.isOutside;
          if (aHome && !bHome) {
            this.eliminatePlayer(b, a, 'head_on');
          } else if (bHome && !aHome) {
            this.eliminatePlayer(a, b, 'head_on');
          } else if (a.territoryCells > b.territoryCells) {
            this.eliminatePlayer(b, a, 'head_on');
          } else if (b.territoryCells > a.territoryCells) {
            this.eliminatePlayer(a, b, 'head_on');
          } else {
            this.eliminatePlayer(a, b, 'head_on');
            this.eliminatePlayer(b, a, 'head_on');
          }
        }
      }
    }
  }

  private eliminatePlayer(
    victim: SimPlayer,
    killer: SimPlayer | null,
    cause: 'trail_cut' | 'self_trail' | 'boundary' | 'head_on' | 'conquered',
  ): void {
    if (!victim.alive) return;
    victim.alive = false;
    victim.deaths++;
    victim.livesLeft = Math.max(0, victim.livesLeft - 1);
    victim.trail = [];
    victim.isOutside = false;
    victim.hitFlashTimer = 0.2;
    this.grid.clearOwner(victim.slotIndex);
    this.syncAllTerritoryStats();

    this.spawnBurst(victim.x, victim.y, victim.fillColor, 28);
    if (killer && killer.id !== victim.id) {
      killer.kills++;
      if (killer.isHuman) {
        this.hitstopTimer = 0.055;
        this.screenShake = Math.min(1, this.screenShake + 0.5);
        this.emitSound('elimination', 1.2);
        this.addFloatingText(victim.x, victim.y - 26, `Cut ${victim.name}!`, '#F59E0B');
      }
    }

    if (victim.isHuman && !this.isDemoAttract) {
      this.hitstopTimer = 0.065;
      this.screenShake = 0.72;
      this.emitSound('collision', 1.3);
      if (victim.livesLeft > 0 && GAME_MODES[this.modeId].allowRespawn) {
        victim.respawnTimer = 1.4;
        this.addFloatingText(victim.x, victim.y - 20, `Respawning (${victim.livesLeft} left)`, '#EF4444');
      } else {
        this.endMatch(
          false,
          cause === 'boundary'
            ? 'Hit arena boundary'
            : cause === 'self_trail'
            ? 'Crossed your own trail'
            : killer
            ? `Cut by ${killer.name}`
            : 'Eliminated',
        );
      }
    } else if (
      victim.personality === 'boss_titan'
        ? victim.livesLeft > 0
        : GAME_MODES[this.modeId].allowRespawn || this.isDemoAttract
    ) {
      victim.respawnTimer = 2.2;
    }
  }

  private respawnPlayer(player: SimPlayer): void {
    const alivePos = this.players.filter((p) => p.alive).map((p) => ({ x: p.x, y: p.y }));
    const spawn = this.grid.findSafeSpawnCell(alivePos, 320);
    this.grid.stampInitialPatch(player.slotIndex, spawn.gx, spawn.gy, 3);
    this.syncAllTerritoryStats();
    player.x = (spawn.gx + 0.5) * CELL_SIZE;
    player.y = (spawn.gy + 0.5) * CELL_SIZE;
    player.trail = [];
    player.isOutside = false;
    player.alive = true;
    player.invulnerableTimer = 2.2;
    player.angle = Math.atan2(ARENA_CENTER - player.y, ARENA_CENTER - player.x);
    player.targetAngle = player.angle;
    if (player.isHuman) {
      this.emitSound('respawn');
      this.addFloatingText(player.x, player.y - 24, 'Back in Action!', player.fillColor);
    }
  }

  private syncAllTerritoryStats(): void {
    for (const p of this.players) {
      p.territoryCells = this.grid.counts[p.slotIndex] ?? 0;
      p.territoryPct = (p.territoryCells / TOTAL_PLAYABLE_CELLS) * 100;
      if (p.territoryPct > p.peakTerritoryPct) {
        p.peakTerritoryPct = p.territoryPct;
      }
    }
  }

  private checkModeVictory(): void {
    const human = this.players[0];
    if (!human || !human.alive) return;
    const mode = GAME_MODES[this.modeId];

    if (human.territoryPct >= mode.targetPct) {
      this.endMatch(true, `Reached ${mode.targetPct}% territory goal!`);
      return;
    }

    if (this.modeId === 'boss_challenge') {
      const boss = this.players.find((p) => p.personality === 'boss_titan');
      if (boss && !boss.alive && boss.livesLeft <= 0) {
        this.endMatch(true, 'Defeated Titan Core!');
        return;
      }
    }

    if (!mode.allowRespawn) {
      const aliveBots = this.players.filter((p) => !p.isHuman && p.alive);
      if (aliveBots.length === 0) {
        this.endMatch(true, 'Last contender standing!');
      }
    }
  }

  private finishMatchByTimer(): void {
    const human = this.players[0];
    const mode = GAME_MODES[this.modeId];
    const sorted = [...this.players].sort((a, b) => b.territoryPct - a.territoryPct);
    const rank = sorted.findIndex((p) => p.id === 'human') + 1;

    if (
      this.modeId === 'territory_challenge' ||
      this.modeId === 'daily_challenge' ||
      this.modeId === 'weekly_challenge'
    ) {
      const won = human.territoryPct >= mode.targetPct;
      this.endMatch(
        won,
        won ? `Completed ${mode.targetPct}% objective!` : `Reached ${human.territoryPct.toFixed(1)}% (target ${mode.targetPct}%)`,
      );
      return;
    }

    const won = rank === 1;
    this.endMatch(won, won ? 'Time up — #1 Territory Leader!' : `Time up — Ranked #${rank}`);
  }

  private endMatch(victory: boolean, reason: string): void {
    if (this.finished) return;
    this.finished = true;
    const human = this.players[0];
    const sorted = [...this.players].sort((a, b) => b.territoryPct - a.territoryPct);
    const rankPosition = Math.max(1, sorted.findIndex((p) => p.id === 'human') + 1);

    const standings: ResultStandingEntry[] = sorted.map((p) => ({
      id: p.id,
      name: p.name,
      pct: Number(p.territoryPct.toFixed(1)),
      kills: p.kills,
      fillColor: p.fillColor,
      skinId: p.skinId,
      isHuman: p.isHuman,
    }));

    const baseCoins = this.isBonusCoinRush
      ? Math.max(15, this.bonusCoinsCollected)
      : Math.round(human.peakTerritoryPct * 2.2 + human.kills * 18 + (victory ? 75 : 20));
    const modeBonus =
      !this.isBonusCoinRush && this.modeId === 'daily_challenge'
        ? 2
        : !this.isBonusCoinRush && this.modeId === 'weekly_challenge'
        ? 2.5
        : 1;
    const coinsEarned = Math.max(10, Math.round(baseCoins * modeBonus));
    const xpEarned = Math.max(15, Math.round(coinsEarned * 0.85));

    this.emitSound(victory ? 'victory' : 'defeat', 1);
    this.emitSound('match_end', 1);

    this.result = {
      modeId: this.modeId,
      arenaId: this.arenaId,
      victory,
      reason,
      territoryPct: Number(human.territoryPct.toFixed(1)),
      peakPct: Number(human.peakTerritoryPct.toFixed(1)),
      kills: human.kills,
      deaths: human.deaths,
      capturesCount: this.capturesCount,
      durationSec: Math.round(this.elapsedSec),
      rankPosition,
      totalPlayers: this.players.length,
      coinsEarned,
      xpEarned,
      isAIOnly: true,
      isOnlineMatch: false,
      standings,
    };
  }

  private updateVisualTimers(dt: number): void {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y -= 28 * dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
      } else {
        const progress = 1 - sw.life / sw.maxLife;
        sw.radius = 18 + progress * (sw.maxRadius - 18);
      }
    }
  }
}
