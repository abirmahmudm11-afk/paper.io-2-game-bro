import React, { useState } from 'react';
import {
  Award,
  Coins,
  Download,
  Globe,
  HelpCircle,
  Palette,
  Play,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  User,
} from 'lucide-react';
import { ARENA_THEMES, GAME_MODES } from '../game/catalog';
import type { ArenaThemeId, GameModeId } from '../game/types';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { ActiveModal, UserProfile } from '../types/app';

interface TitleScreenProps {
  profile: UserProfile | null;
  modeId: GameModeId;
  arenaId: ArenaThemeId;
  announcement: string;
  onStartPlay: () => void;
  onOpenModal: (modal: ActiveModal) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  profile,
  modeId,
  arenaId,
  announcement,
  onStartPlay,
  onOpenModal,
}) => {
  const mode = GAME_MODES[modeId];
  const arena = ARENA_THEMES[arenaId];
  const isDarkArena = arena.ambientMood === 'deep' || arena.ambientMood === 'intense';
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-8">
      {/* Top Status & Profile Strip */}
      <div className="flex items-center justify-between gap-3">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenModal('profile')}
            className="flex items-center gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3.5 py-2 text-left shadow-sm hover:border-sky-400 transition-colors"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500 text-white font-display font-bold text-sm">
              {profile ? profile.username.slice(0, 2).toUpperCase() : 'LB'}
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight">
                {profile?.username ?? 'Guest Runner'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Lv.{profile?.level ?? 1} · {profile?.rank_rating ?? 1000} SR
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenModal('shop')}
            className="flex items-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 shadow-sm hover:border-amber-400 transition-colors tabular-nums"
            aria-label="Coins and Shop"
          >
            <Coins className="w-4 h-4 text-amber-500" />
            <span>{profile?.coins ?? 350}</span>
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-700 shadow-sm hover:bg-sky-100 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">Install App</span>
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>Install</span>
            </button>
          )}
          <button
            type="button"
            aria-label="Help and Support"
            onClick={() => onOpenModal('help')}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-200 shadow-sm hover:border-sky-400 transition-colors"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Settings"
            onClick={() => onOpenModal('settings')}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-200 shadow-sm hover:border-sky-400 transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center-Left Stage Focal Lockup over 35-40% Calm Space */}
      <div className="pointer-events-auto my-auto flex flex-col items-start max-w-md rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-900/90 p-5 sm:p-7 shadow-lg">
        {announcement && (
          <div className="mb-3 w-full rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900">
            {announcement}
          </div>
        )}

        {/* Bespoke Inline SVG Title Emblem */}
        <div className="mb-4 select-none">
          <svg
            viewBox="0 0 420 96"
            className="w-64 sm:w-88 h-auto"
            role="img"
            aria-label="LOOPBOUND"
          >
            <rect x="4" y="10" width="72" height="72" rx="18" fill="#0F172A" />
            <rect
              x="14"
              y="20"
              width="52"
              height="52"
              rx="12"
              fill={arena.uiAccent}
              fillOpacity="0.28"
              stroke={arena.uiAccent}
              strokeWidth="4"
            />
            <rect x="40" y="24" width="22" height="22" rx="6" fill="#FDE047" stroke="#0F172A" strokeWidth="3" />
            <text
              x="92"
              y="62"
              fontFamily="Fredoka, system-ui, sans-serif"
              fontWeight="700"
              fontSize="48"
              letterSpacing="1"
              fill="currentColor"
              className="text-slate-900 dark:text-white"
            >
              LOOPBOUND
            </text>
          </svg>
          <p className="mt-1 text-sm sm:text-base font-medium text-slate-600 dark:text-slate-300">
            Draw daring trails, enclose territory, and sever rival loops.
          </p>
        </div>

        {/* Mode & Arena Active Selection Row */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenModal('modes')}
            className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-400 transition-colors"
          >
            <Sliders className="w-4 h-4 text-sky-500" />
            <span>Mode: {mode.name}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenModal('arenas')}
            className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-400 transition-colors"
          >
            <span
              className="inline-block w-3.5 h-3.5 rounded-full border border-black/15"
              style={{ backgroundColor: arena.uiAccent }}
            />
            <span>Arena: {arena.name}</span>
          </button>
        </div>

        {/* Primary Start CTA */}
        <div className="flex flex-wrap items-center gap-3 w-full">
          <button
            type="button"
            data-start="true"
            onClick={onStartPlay}
            className="flex items-center justify-center gap-2.5 rounded-2xl bg-sky-500 hover:bg-sky-600 active:scale-95 px-7 py-3.5 font-display text-xl font-bold text-white shadow-md transition-all cursor-pointer"
          >
            <Play className="w-6 h-6 fill-current" />
            <span>Play Now</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenModal('online')}
            className="flex items-center justify-center gap-2 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-sky-400 active:scale-95 px-5 py-3.5 text-sm font-bold text-slate-800 dark:text-slate-100 transition-all cursor-pointer"
          >
            <Globe className="w-4 h-4 text-emerald-500" />
            <span>Online &amp; Rooms</span>
          </button>
        </div>
      </div>

      {/* Bottom Navigation Dock & Single Flat Control Hint */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenModal('shop')}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 shadow-sm hover:border-sky-400 transition-colors"
          >
            <Palette className="w-4 h-4 text-rose-500" />
            <span>Skins &amp; Shop</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenModal('missions')}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 shadow-sm hover:border-sky-400 transition-colors"
          >
            <Award className="w-4 h-4 text-amber-500" />
            <span>Missions &amp; Rewards</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenModal('profile')}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 shadow-sm hover:border-sky-400 transition-colors"
          >
            <User className="w-4 h-4 text-sky-500" />
            <span>Profile</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenModal('admin')}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 shadow-sm hover:border-slate-400 transition-colors"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Admin</span>
          </button>
        </div>

        <p
          className={`text-xs font-medium tracking-wide ${
            isDarkArena ? 'text-slate-300' : 'text-slate-700'
          }`}
        >
          WASD / Arrows / Touch to Steer · Space Power-Up · Esc Pause
        </p>
      </div>

      {showIOSGuide && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-6 shadow-xl border border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white">
              <Sparkles className="w-5 h-5 text-sky-500" />
              <span>Install LOOPBOUND on iOS</span>
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              1. Tap the Share button in Safari.<br />
              2. Choose Add to Home Screen for full-screen mobile play.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full rounded-xl bg-sky-500 py-2.5 text-sm font-bold text-white"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
