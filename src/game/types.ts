export type GameStatePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type ArenaThemeId =
  | 'candy'
  | 'ocean'
  | 'space'
  | 'jungle'
  | 'neon_city'
  | 'ice'
  | 'desert'
  | 'fantasy'
  | 'galaxy'
  | 'autumn';

export type GameModeId =
  | 'classic'
  | 'endless'
  | 'time_attack'
  | 'survival'
  | 'arena_battle'
  | 'territory_challenge'
  | 'boss_challenge'
  | 'daily_challenge'
  | 'weekly_challenge'
  | 'private_room'
  | 'ranked'
  | 'training'
  | 'relaxed';

export type AIPersonality =
  | 'beginner'
  | 'casual'
  | 'defensive'
  | 'aggressive'
  | 'strategic'
  | 'competitive'
  | 'advanced'
  | 'boss_titan';

export type PowerUpType =
  | 'speed_pulse'
  | 'trail_shield'
  | 'territory_surge'
  | 'scanner'
  | 'recovery'
  | 'slow_motion'
  | 'magnet'
  | 'safe_return';

export type ControlScheme = 'joystick' | 'swipe' | 'dpad' | 'tap';

export type CosmeticCategory =
  | 'player_skin'
  | 'trail_skin'
  | 'territory_pattern'
  | 'victory_anim'
  | 'elimination_fx'
  | 'player_marker'
  | 'nameplate'
  | 'profile_frame';

export type CosmeticTheme =
  | 'Fire'
  | 'Water'
  | 'Galaxy'
  | 'Crystal'
  | 'Rainbow'
  | 'Nature'
  | 'Pixel'
  | 'Candy'
  | 'Metallic'
  | 'Seasonal';

export interface CosmeticItem {
  id: string;
  name: string;
  category: CosmeticCategory;
  theme: CosmeticTheme;
  price: number;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  primaryColor: string;
  secondaryColor: string;
  patternKey: string;
  description: string;
}

export interface ArenaTheme {
  id: ArenaThemeId;
  name: string;
  tagline: string;
  bgColor: string;
  gridColor: string;
  borderColor: string;
  outerVoidColor: string;
  uiAccent: string;
  particleColor: string;
  palette: Array<{ fill: string; border: string; trail: string; text: string }>;
  ambientMood: 'bright' | 'deep' | 'chill' | 'intense';
}

export interface GameModeConfig {
  id: GameModeId;
  name: string;
  shortDesc: string;
  rulesSummary: string;
  durationSec: number; // 0 = unlimited / until victory or death
  targetPct: number; // e.g., 100 or 50 for territory challenge
  aiCount: number;
  allowRespawn: boolean;
  playerLives: number;
  powerUpsEnabled: boolean;
  isRanked: boolean;
  isOnline: boolean;
  aiDifficultyScale: number;
  speedMultiplier: number;
  musicTrack: MusicTrackId;
}

export interface PowerUpDefinition {
  type: PowerUpType;
  name: string;
  description: string;
  durationSec: number;
  color: string;
  iconKey: string;
}

export type MusicTrackId =
  | 'menu'
  | 'classic'
  | 'competitive'
  | 'relaxed'
  | 'ranked'
  | 'victory'
  | 'defeat'
  | 'results'
  | 'shop'
  | 'special_event'
  | 'seasonal_event'
  | 'boss';

export type SoundEffectId =
  | 'move_tick'
  | 'trail_start'
  | 'capture_small'
  | 'capture_big'
  | 'collision'
  | 'elimination'
  | 'respawn'
  | 'countdown'
  | 'match_start'
  | 'match_end'
  | 'victory'
  | 'defeat'
  | 'powerup_activate'
  | 'powerup_expire'
  | 'reward_collect'
  | 'level_up'
  | 'achievement_unlock'
  | 'button_tap'
  | 'menu_nav'
  | 'skin_select'
  | 'purchase_confirm'
  | 'error'
  | 'net_connect'
  | 'net_disconnect';

export interface Vec2 {
  x: number;
  y: number;
}

export interface SimPlayer {
  id: string;
  slotIndex: number; // 1..N (0 = unowned in territory grid)
  name: string;
  isHuman: boolean;
  isRemote: boolean;
  personality: AIPersonality;
  x: number;
  y: number;
  angle: number;
  targetAngle: number;
  speed: number;
  baseSpeed: number;
  radius: number;
  alive: boolean;
  respawnTimer: number;
  livesLeft: number;
  kills: number;
  deaths: number;
  territoryCells: number;
  territoryPct: number;
  peakTerritoryPct: number;
  trail: Vec2[];
  isOutside: boolean;
  lastCellX: number;
  lastCellY: number;
  fillColor: string;
  borderColor: string;
  trailColor: string;
  skinId: string;
  trailSkinId: string;
  patternId: string;
  markerId: string;
  activePowerUp: PowerUpType | null;
  powerUpTimer: number;
  heldPowerUp: PowerUpType | null;
  invulnerableTimer: number;
  hitFlashTimer: number;
  captureFlashTimer: number;
  edgeBoostActive: boolean;
  aiStateTimer: number;
  aiGoalAngle: number;
  aiExcursionTarget: number;
}

export interface ShockwaveEvent {
  id: number;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface BonusPickup {
  id: number;
  kind: 'coin' | 'gem';
  x: number;
  y: number;
  value: number;
  collected: boolean;
  pulsePhase: number;
}

export interface ResultStandingEntry {
  id: string;
  name: string;
  pct: number;
  kills: number;
  fillColor: string;
  skinId: string;
  isHuman: boolean;
}

export interface WorldPowerUp {
  id: string;
  type: PowerUpType;
  x: number;
  y: number;
  radius: number;
  pulsePhase: number;
}

export interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface FloatingTextEvent {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface SimSoundEvent {
  sfx: SoundEffectId;
  intensity?: number;
}

export interface MatchResultSummary {
  modeId: GameModeId;
  arenaId: ArenaThemeId;
  victory: boolean;
  reason: string;
  territoryPct: number;
  peakPct: number;
  kills: number;
  deaths: number;
  capturesCount: number;
  durationSec: number;
  rankPosition: number;
  totalPlayers: number;
  coinsEarned: number;
  xpEarned: number;
  isAIOnly: boolean;
  isOnlineMatch: boolean;
  matchId?: string;
  standings?: ResultStandingEntry[];
}

export interface PlayerSettings {
  controlScheme: ControlScheme;
  sensitivity: number; // 0.5 to 2.0
  handedness: 'right' | 'left';
  vibrationEnabled: boolean;
  edgeBoostEnabled: boolean;
  showMinimap: boolean;
  cameraZoom: number; // 0.8 to 1.25
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  musicEnabled: boolean;
  theme: 'light' | 'dark';
}

export interface MissionDef {
  id: string;
  period: 'daily' | 'weekly' | 'event' | 'achievement';
  title: string;
  description: string;
  metric: 'captures' | 'territory_peak' | 'kills' | 'matches' | 'wins' | 'powerups' | 'coins';
  target: number;
  rewardCoins: number;
  rewardXp: number;
}
