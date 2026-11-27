import type { ArenaThemeId, GameModeId, PlayerSettings } from '../game/types';

export interface UserProfile {
  id: string;
  username: string;
  email: string | null;
  role: 'player' | 'owner';
  is_guest: boolean;
  coins: number;
  xp: number;
  level: number;
  rank_rating: number;
  login_streak: number;
  last_login_date: string;
  last_daily_claim: string;
  last_weekly_claim: string;
  matches_played: number;
  matches_won: number;
  total_kills: number;
  total_captures: number;
  best_territory_pct: number;
  equipped_skin: string;
  equipped_trail: string;
  equipped_pattern: string;
  equipped_victory: string;
  equipped_elim: string;
  equipped_marker: string;
  equipped_nameplate: string;
  equipped_frame: string;
  ad_free: boolean;
  inventory: string[];
  missions: Array<{
    mission_id: string;
    progress: number;
    claimed: number;
    period_key: string;
  }>;
  matchHistory: Array<{
    id: string;
    mode_id: string;
    arena_id: string;
    victory: number;
    territory_pct: number;
    peak_pct: number;
    kills: number;
    deaths: number;
    captures: number;
    duration_sec: number;
    coins_earned: number;
    xp_earned: number;
    is_online: number;
    created_at: string;
  }>;
  friends: Array<{
    id: string;
    username: string;
    level: number;
    rank_rating: number;
    best_territory_pct: number;
  }>;
  created_at: string;
}

export interface HudSnapshot {
  territoryPct: number;
  peakPct: number;
  kills: number;
  livesLeft: number;
  timeLeftSec: number;
  elapsedSec: number;
  heldPowerUp: string | null;
  activePowerUp: string | null;
  powerUpTimer: number;
  edgeBoostActive: boolean;
  leaderboard: Array<{
    id: string;
    name: string;
    pct: number;
    color: string;
    isHuman: boolean;
  }>;
  isAlive: boolean;
  respawnTimer: number;
}

export interface OnlineLobbyState {
  code: string;
  hostId: string;
  modeId: GameModeId;
  arenaId: ArenaThemeId;
  isPrivate: boolean;
  status: 'lobby' | 'playing' | 'finished';
  members: Array<{
    id: string;
    name: string;
    isHost: boolean;
    skinId: string;
  }>;
}

export interface OnlineRoomSnapshot {
  timeLeftSec: number;
  rleGrid: number[];
  players: Array<{
    id: string;
    slotIndex: number;
    name: string;
    isHuman: boolean;
    x: number;
    y: number;
    angle: number;
    alive: boolean;
    livesLeft: number;
    kills: number;
    territoryPct: number;
    fillColor: string;
    borderColor: string;
    trailColor: string;
    trail: Array<{ x: number; y: number }>;
  }>;
}

export type ActiveModal =
  | null
  | 'modes'
  | 'arenas'
  | 'shop'
  | 'missions'
  | 'online'
  | 'profile'
  | 'settings'
  | 'help'
  | 'admin';

export const DEFAULT_SETTINGS: PlayerSettings = {
  controlScheme: 'joystick',
  sensitivity: 1.0,
  handedness: 'right',
  vibrationEnabled: true,
  edgeBoostEnabled: true,
  showMinimap: true,
  cameraZoom: 1.0,
  masterVolume: 0.75,
  musicVolume: 0.45,
  sfxVolume: 0.75,
  muted: false,
  musicEnabled: true,
  theme: 'light',
};
