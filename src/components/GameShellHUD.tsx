import React from 'react';
import { Coins, Pause, RotateCcw, Volume2, VolumeX, Zap } from 'lucide-react';
import { ARENA_THEMES, GAME_MODES } from '../game/catalog';
import type { ArenaThemeId, GameModeId, PlayerSettings } from '../game/types';
import type { HudSnapshot } from '../types/app';

interface GameShellHUDProps {
  hud: HudSnapshot;
  modeId: GameModeId;
  arenaId: ArenaThemeId;
  settings: PlayerSettings;
  isOnlineMatch: boolean;
  isBonusCoinRush: boolean;
  roomCode: string | null;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
  onTriggerPowerUp: () => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.max(0, sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const GameShellHUD: React.FC<GameShellHUDProps> = ({
  hud,
  modeId,
  arenaId,
  settings,
  isOnlineMatch,
  isBonusCoinRush,
  roomCode,
  onToggleMute,
  onPause,
  onRestart,
  onTriggerPowerUp,
}) => {
  const mode = GAME_MODES[modeId];
  const theme = ARENA_THEMES[arenaId];
  const isDarkArena = theme.ambientMood === 'deep' || theme.ambientMood === 'intense';

  const cardSurface = isDarkArena
    ? 'bg-slate-900/90 text-slate-50 border-slate-700'
    : 'bg-white/92 text-slate-900 border-slate-200';

  const mutedText = isDarkArena ? 'text-slate-300' : 'text-slate-500';
  const targetPct = isBonusCoinRush ? 100 : mode.targetPct;
  const barWidth = isBonusCoinRush
    ? Math.min(100, Math.max(6, (hud.territoryPct / 200) * 100))
    : Math.min(100, Math.max(4, (hud.territoryPct / targetPct) * 100));

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4">
      {/* Top Row: Compact Meta Left + Signature Centered Progress Bar + Controls Right */}
      <div className="relative flex items-start justify-between gap-2">
        {/* Top-Left Compact Info */}
        <div
          className={`pointer-events-auto flex items-center gap-2.5 rounded-2xl border px-3 py-2 shadow-sm text-xs font-medium tabular-nums ${cardSurface}`}
        >
          {(isBonusCoinRush || mode.durationSec > 0) && (
            <div>
              <div className={`text-[10px] uppercase ${mutedText}`}>Time</div>
              <div className="font-mono-num text-sm font-bold">{formatTime(hud.timeLeftSec)}</div>
            </div>
          )}
          {!isBonusCoinRush && (
            <>
              <div>
                <div className={`text-[10px] uppercase ${mutedText}`}>Cuts</div>
                <div className="font-mono-num text-sm font-bold">{hud.kills}</div>
              </div>
              {hud.livesLeft < 50 && (
                <div>
                  <div className={`text-[10px] uppercase ${mutedText}`}>Lives</div>
                  <div className="font-mono-num text-sm font-bold">{hud.livesLeft}</div>
                </div>
              )}
            </>
          )}
          <div className={`hidden sm:block text-xs ${mutedText} border-l border-slate-300/40 pl-2.5`}>
            <span>{isBonusCoinRush ? 'Bonus Coin Rush' : mode.name}</span>
            {isOnlineMatch && roomCode && (
              <>
                <span className="mx-1" aria-hidden="true">·</span>
                <span>{roomCode}</span>
              </>
            )}
            {hud.edgeBoostActive && (
              <>
                <span className="mx-1" aria-hidden="true">·</span>
                <span className="font-bold text-sky-500">Boost</span>
              </>
            )}
          </div>
        </div>

        {/* Centered Signature Progress Bar */}
        <div className="absolute left-1/2 top-0.5 -translate-x-1/2 flex flex-col items-center">
          <div className="flex items-center gap-2 rounded-full border-2 border-indigo-950 bg-indigo-950 p-1 shadow-md w-40 sm:w-64">
            <div className="relative h-5 w-full overflow-hidden rounded-full bg-indigo-900/90">
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{
                  width: `${barWidth}%`,
                  background: isBonusCoinRush
                    ? 'linear-gradient(90deg, #F59E0B, #FDE047)'
                    : 'linear-gradient(90deg, #EC4899, #8B5CF6, #38BDF8)',
                }}
              />
              <span
                data-testid="hud-territory"
                className="absolute inset-0 flex items-center justify-center font-display text-xs font-bold text-white drop-shadow tabular-nums"
              >
                {isBonusCoinRush ? (
                  <span className="inline-flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5 text-amber-300" />
                    +{Math.round(hud.territoryPct)}
                  </span>
                ) : (
                  `${hud.territoryPct.toFixed(1)}%`
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Top-Right Cluster: Compact Standings + Utility Controls */}
        <div className="flex items-start gap-2">
          {!isBonusCoinRush && hud.leaderboard.length > 0 && (
            <div
              className={`hidden md:block rounded-2xl border px-3 py-2 shadow-sm min-w-[152px] ${cardSurface}`}
            >
              <div className={`text-[10px] font-semibold uppercase tracking-wider mb-1 ${mutedText}`}>
                Standings
              </div>
              <div className="space-y-1">
                {hud.leaderboard.slice(0, 4).map((entry, idx) => (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between gap-2 text-xs tabular-nums ${
                      entry.isHuman ? 'font-bold' : 'font-medium opacity-85'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate max-w-[92px]">
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: entry.color }}
                      />
                      <span className="truncate">
                        {idx + 1}. {entry.name}
                      </span>
                    </span>
                    <span className="font-mono-num">{entry.pct.toFixed(1)}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label={settings.muted ? 'Unmute Audio [M]' : 'Mute Audio [M]'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-sm transition-transform active:scale-95 ${cardSurface}`}
            >
              {settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Restart Match [R]"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-sm transition-transform active:scale-95 ${cardSurface}`}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause Game [P]"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-sm transition-transform active:scale-95 ${cardSurface}`}
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Respawn Notice */}
      {!hud.isAlive && hud.respawnTimer > 0 && (
        <div className="self-center rounded-xl bg-slate-900/90 px-4 py-2 text-sm font-semibold text-white shadow-md tabular-nums">
          Respawning in {hud.respawnTimer.toFixed(1)}s...
        </div>
      )}

      {/* Bottom Perimeter Row: Power-Up Trigger */}
      <div className="flex items-end justify-start">
        <div className="pointer-events-auto flex items-center gap-2">
          {hud.heldPowerUp && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerPowerUp();
              }}
              className="flex items-center gap-2 rounded-2xl border-2 border-amber-400 bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 shadow-md transition-transform active:scale-95"
            >
              <Zap className="w-4 h-4" />
              <span>Use {hud.heldPowerUp}</span>
              <span className="text-xs opacity-75">[Space]</span>
            </button>
          )}
          {hud.activePowerUp && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold tabular-nums shadow-sm ${cardSurface}`}
            >
              <Zap className="w-3.5 h-3.5 text-sky-500" />
              <span>{hud.activePowerUp}</span>
              <span className="font-mono-num">{hud.powerUpTimer.toFixed(1)}s</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
