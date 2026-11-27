import { ARENA_CENTER, ARENA_RADIUS, TerritoryGrid, normalizeAngle } from './territory.ts';
import type { AIPersonality, SimPlayer, WorldPowerUp } from './types.ts';

interface PersonalityParams {
  maxTrailPoints: number;
  huntRange: number;
  threatRetreatRange: number;
  turnNoise: number;
  decisionInterval: number;
  huntWeight: number;
}

const AI_PROFILES: Record<AIPersonality, PersonalityParams> = {
  beginner: {
    maxTrailPoints: 18,
    huntRange: 140,
    threatRetreatRange: 180,
    turnNoise: 0.45,
    decisionInterval: 0.55,
    huntWeight: 0.15,
  },
  casual: {
    maxTrailPoints: 26,
    huntRange: 210,
    threatRetreatRange: 220,
    turnNoise: 0.3,
    decisionInterval: 0.42,
    huntWeight: 0.35,
  },
  defensive: {
    maxTrailPoints: 16,
    huntRange: 190,
    threatRetreatRange: 340,
    turnNoise: 0.16,
    decisionInterval: 0.28,
    huntWeight: 0.3,
  },
  aggressive: {
    maxTrailPoints: 34,
    huntRange: 380,
    threatRetreatRange: 180,
    turnNoise: 0.15,
    decisionInterval: 0.22,
    huntWeight: 0.85,
  },
  strategic: {
    maxTrailPoints: 28,
    huntRange: 320,
    threatRetreatRange: 280,
    turnNoise: 0.12,
    decisionInterval: 0.22,
    huntWeight: 0.65,
  },
  competitive: {
    maxTrailPoints: 30,
    huntRange: 360,
    threatRetreatRange: 290,
    turnNoise: 0.08,
    decisionInterval: 0.16,
    huntWeight: 0.78,
  },
  advanced: {
    maxTrailPoints: 32,
    huntRange: 420,
    threatRetreatRange: 310,
    turnNoise: 0.05,
    decisionInterval: 0.14,
    huntWeight: 0.88,
  },
  boss_titan: {
    maxTrailPoints: 40,
    huntRange: 520,
    threatRetreatRange: 240,
    turnNoise: 0.04,
    decisionInterval: 0.12,
    huntWeight: 0.95,
  },
};

export function computeAISteering(
  bot: SimPlayer,
  allPlayers: SimPlayer[],
  grid: TerritoryGrid,
  powerUps: WorldPowerUp[],
  dt: number,
  difficultyScale = 1.0,
): number {
  const profile = AI_PROFILES[bot.personality];
  bot.aiStateTimer -= dt;

  // Circular arena rim avoidance so bots curve cleanly inward near the outer ring
  const distFromCenter = Math.hypot(bot.x - ARENA_CENTER, bot.y - ARENA_CENTER);
  if (distFromCenter > ARENA_RADIUS - 145) {
    const centerAngle = Math.atan2(ARENA_CENTER - bot.y, ARENA_CENTER - bot.x);
    bot.aiGoalAngle = centerAngle;
    return centerAngle;
  }

  // Avoid self-intersection when outside with a long trail
  if (bot.isOutside && bot.trail.length > 16) {
    const lookX = bot.x + Math.cos(bot.angle) * 52;
    const lookY = bot.y + Math.sin(bot.angle) * 52;
    for (let i = 0; i < bot.trail.length - 12; i++) {
      const dx = lookX - bot.trail[i].x;
      const dy = lookY - bot.trail[i].y;
      if (dx * dx + dy * dy < 38 * 38) {
        const home = grid.findNearestOwnedCell(bot.slotIndex, bot.x, bot.y);
        if (home) {
          bot.aiGoalAngle = Math.atan2(home.y - bot.y, home.x - bot.x);
          return bot.aiGoalAngle;
        }
      }
    }
  }

  if (bot.aiStateTimer > 0) {
    return bot.aiGoalAngle;
  }
  bot.aiStateTimer = Math.max(0.08, profile.decisionInterval / difficultyScale);

  // 1. Threat check: if bot is outside and any enemy is dangerously close to bot's trail or head, retreat home
  if (bot.isOutside) {
    let threatened = false;
    const retreatDistSq = (profile.threatRetreatRange * difficultyScale) ** 2;
    for (const other of allPlayers) {
      if (!other.alive || other.id === bot.id) continue;
      // Distance to bot head
      const dhSq = (other.x - bot.x) ** 2 + (other.y - bot.y) ** 2;
      if (dhSq < retreatDistSq) {
        threatened = true;
        break;
      }
      // Distance to any mid-point on bot's exposed trail
      for (let i = 0; i < bot.trail.length; i += 3) {
        const tp = bot.trail[i];
        const dtSq = (other.x - tp.x) ** 2 + (other.y - tp.y) ** 2;
        if (dtSq < retreatDistSq * 0.75) {
          threatened = true;
          break;
        }
      }
      if (threatened) break;
    }

    if (threatened || bot.trail.length >= bot.aiExcursionTarget) {
      const home = grid.findNearestOwnedCell(bot.slotIndex, bot.x, bot.y);
      if (home) {
        bot.aiGoalAngle = Math.atan2(home.y - bot.y, home.x - bot.x);
        return bot.aiGoalAngle;
      }
    }
  }

  // 2. Opportunistic trail hunt: look for nearby exposed enemy trail points
  let bestTargetAngle: number | null = null;
  let bestDistSq = (profile.huntRange * difficultyScale) ** 2;
  if (Math.random() < profile.huntWeight * difficultyScale) {
    for (const other of allPlayers) {
      if (!other.alive || other.id === bot.id || !other.isOutside || other.trail.length === 0) continue;
      if (other.activePowerUp === 'trail_shield') continue;
      for (let i = 0; i < other.trail.length; i += 2) {
        const tp = other.trail[i];
        const dSq = (tp.x - bot.x) ** 2 + (tp.y - bot.y) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestTargetAngle = Math.atan2(tp.y - bot.y, tp.x - bot.x);
        }
      }
    }
  }

  if (bestTargetAngle !== null) {
    bot.aiGoalAngle = bestTargetAngle;
    return bestTargetAngle;
  }

  // 3. Nearby power-up attraction
  for (const pu of powerUps) {
    const dSq = (pu.x - bot.x) ** 2 + (pu.y - bot.y) ** 2;
    if (dSq < 220 * 220) {
      bot.aiGoalAngle = Math.atan2(pu.y - bot.y, pu.x - bot.x);
      return bot.aiGoalAngle;
    }
  }

  // 4. Loop expansion steering: smoothly arc outward and then back inward
  if (!bot.isOutside) {
    bot.aiExcursionTarget = Math.max(
      10,
      Math.round(profile.maxTrailPoints * (0.55 + Math.random() * 0.5)),
    );
    // Pick an outward direction away from nearest border
    const jitter = (Math.random() - 0.5) * 1.4;
    bot.aiGoalAngle = normalizeAngle(bot.angle + jitter);
  } else {
    // Curve gently into a loop
    const curveDir = bot.slotIndex % 2 === 0 ? 1 : -1;
    const curveStep = 0.38 + (Math.random() - 0.5) * profile.turnNoise;
    bot.aiGoalAngle = normalizeAngle(bot.angle + curveDir * curveStep);
  }

  return bot.aiGoalAngle;
}
