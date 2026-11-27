import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Coins,
  Download,
  Gift,
  HelpCircle,
  Moon,
  Play,
  RotateCcw,
  Sliders,
  Sun,
  Trash2,
  Trophy,
  User,
  Volume2,
  X,
} from 'lucide-react';
import { ARENA_THEMES, GAME_MODES, MISSIONS_CATALOG, POWER_UPS } from '../game/catalog';
import type {
  ArenaThemeId,
  ControlScheme,
  GameModeId,
  MatchResultSummary,
  PlayerSettings,
} from '../game/types';
import type { UserProfile } from '../types/app';

export const PauseModal: React.FC<{
  modeId: GameModeId;
  arenaId: ArenaThemeId;
  settings: PlayerSettings;
  onResume: () => void;
  onRestart: () => void;
  onUpdateSettings: (patch: Partial<PlayerSettings>) => void;
  onExitToTitle: () => void;
}> = ({ modeId, arenaId, settings, onResume, onRestart, onUpdateSettings, onExitToTitle }) => (
  <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4">
    <div className="w-full max-w-sm rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl">
      <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Match Paused</h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {GAME_MODES[modeId].name} · {ARENA_THEMES[arenaId].name}
      </p>

      <div className="mt-4 space-y-2.5">
        <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-sm text-slate-800 dark:text-slate-200">
          <span>Mute All Audio</span>
          <input
            type="checkbox"
            checked={settings.muted}
            onChange={(e) => onUpdateSettings({ muted: e.target.checked })}
          />
        </label>
        <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-sm text-slate-800 dark:text-slate-200">
          <span>Vibration</span>
          <input
            type="checkbox"
            checked={settings.vibrationEnabled}
            onChange={(e) => onUpdateSettings({ vibrationEnabled: e.target.checked })}
          />
        </label>
      </div>

      <div className="mt-5 space-y-2">
        <button
          type="button"
          onClick={onResume}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-500 hover:bg-sky-600 py-3 text-sm font-bold text-white"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Resume Match</span>
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Restart</span>
        </button>
        <button
          type="button"
          onClick={onExitToTitle}
          className="w-full rounded-2xl py-2.5 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
        >
          Exit to Title
        </button>
      </div>
    </div>
  </div>
);

export const ResultsModal: React.FC<{
  result: MatchResultSummary;
  onPlayAgain: () => void;
  onStartBonusRush: () => void;
  onExitToTitle: () => void;
}> = ({ result, onPlayAgain, onStartBonusRush, onExitToTitle }) => {
  const top3 = (result.standings ?? []).slice(0, 3);
  const podiumOrder = [top3[1], top3[0], top3[2]];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <div
              className={`text-xs font-bold uppercase tracking-wider ${
                result.victory ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              {result.victory ? 'Victory' : 'Match Complete'} · {GAME_MODES[result.modeId].name}
            </div>
            <h2 className="font-display text-3xl font-bold text-slate-900 dark:text-white mt-0.5">
              {result.victory ? 'Arena Conquered!' : 'Eliminated'}
            </h2>
          </div>
          <Trophy className={`w-10 h-10 ${result.victory ? 'text-amber-500' : 'text-slate-400'}`} />
        </div>

        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">{result.reason}</p>

        {top3.length > 0 && (
          <div className="mt-4 flex items-end justify-center gap-2 rounded-2xl bg-gradient-to-b from-sky-500/15 to-indigo-500/10 border border-sky-200 dark:border-slate-700 pt-4 px-3 pb-0">
            {podiumOrder.map((entry, slot) => {
              if (!entry) return <div key={slot} className="w-24" />;
              const place = slot === 1 ? 1 : slot === 0 ? 2 : 3;
              const hClass =
                place === 1
                  ? 'h-16 bg-amber-400 text-amber-950'
                  : place === 2
                  ? 'h-11 bg-slate-300 text-slate-900'
                  : 'h-9 bg-amber-700/80 text-white';
              return (
                <div key={entry.id} className="flex flex-col items-center w-24">
                  <div
                    className="w-8 h-8 rounded-xl border-2 border-white shadow-sm mb-1"
                    style={{ backgroundColor: entry.fillColor }}
                  />
                  <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate max-w-full">
                    {entry.name}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mb-1">
                    {entry.pct.toFixed(1)}%
                  </div>
                  <div
                    className={`w-full rounded-t-xl flex items-center justify-center font-display font-bold text-base ${hClass}`}
                  >
                    #{place}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2.5 tabular-nums">
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-2.5 text-center">
            <div className="text-[11px] text-slate-500">Peak Territory</div>
            <div className="font-mono-num text-lg font-bold text-sky-600 dark:text-sky-400">
              {result.peakPct.toFixed(1)}%
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-2.5 text-center">
            <div className="text-[11px] text-slate-500">Trail Cuts</div>
            <div className="font-mono-num text-lg font-bold text-slate-900 dark:text-white">
              {result.kills}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-2.5 text-center">
            <div className="text-[11px] text-slate-500">Rank</div>
            <div className="font-mono-num text-lg font-bold text-slate-900 dark:text-white">
              #{result.rankPosition}/{result.totalPlayers}
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-sm font-bold text-amber-900 dark:text-amber-300 tabular-nums">
          <span className="flex items-center gap-1.5">
            <Coins className="w-4 h-4 text-amber-500" /> +{result.coinsEarned} Coins
          </span>
          <span>+{result.xpEarned} XP</span>
        </div>

        <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
          {result.isOnlineMatch ? 'Online authoritative match' : 'Single-player AI match'} · Duration {result.durationSec}s
        </div>

        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={onStartBonusRush}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 hover:bg-amber-500 py-3 text-sm font-bold text-slate-950 shadow-sm"
          >
            <Coins className="w-4 h-4" />
            <span>Play Bonus Coin Rush (12s)</span>
          </button>
          <div className="flex gap-2.5">
            <button
              type="button"
              data-start="true"
              onClick={onPlayAgain}
              className="flex-1 rounded-2xl bg-sky-500 hover:bg-sky-600 py-3 text-sm font-bold text-white"
            >
              Play Again
            </button>
            <button
              type="button"
              onClick={onExitToTitle}
              className="flex-1 rounded-2xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-bold text-slate-700 dark:text-slate-200"
            >
              Title
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ModesModal: React.FC<{
  selectedMode: GameModeId;
  onSelectMode: (id: GameModeId) => void;
  onOpenOnline: () => void;
  onClose: () => void;
}> = ({ selectedMode, onSelectMode, onOpenOnline, onClose }) => (
  <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6">
    <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Sliders className="w-5 h-5 text-sky-500" />
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Select Game Mode (13 Modes)
          </h2>
        </div>
        <button
          type="button"
          aria-label="Close Modes"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {Object.values(GAME_MODES).map((m) => {
          const active = m.id === selectedMode;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                if (m.id === 'private_room') {
                  onClose();
                  onOpenOnline();
                } else {
                  onSelectMode(m.id);
                  onClose();
                }
              }}
              className={`text-left rounded-2xl border p-4 transition-colors ${
                active
                  ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
                  : 'border-slate-200 dark:border-slate-800 hover:border-sky-400'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {m.name}
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {m.isOnline ? 'WebSocket' : m.isRanked ? 'Ranked AI' : 'AI Arena'}
                </span>
              </div>
              <div className="mt-1 text-xs font-semibold text-sky-600 dark:text-sky-400">
                {m.shortDesc}
              </div>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {m.rulesSummary}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  </div>
);

export const ArenasModal: React.FC<{
  selectedArena: ArenaThemeId;
  onSelectArena: (id: ArenaThemeId) => void;
  onClose: () => void;
}> = ({ selectedArena, onSelectArena, onClose }) => (
  <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6">
    <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Select Arena Theme (10 Worlds)
        </h2>
        <button
          type="button"
          aria-label="Close Arenas"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {Object.values(ARENA_THEMES).map((a) => {
          const active = a.id === selectedArena;
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => {
                onSelectArena(a.id);
                onClose();
              }}
              className={`flex items-center justify-between gap-4 rounded-2xl border p-4 text-left transition-colors ${
                active
                  ? 'border-sky-500 ring-2 ring-sky-500/20'
                  : 'border-slate-200 dark:border-slate-800 hover:border-sky-400'
              }`}
            >
              <div>
                <div className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {a.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{a.tagline}</div>
                <div className="mt-2.5 flex items-center gap-1.5">
                  {a.palette.slice(0, 6).map((p, idx) => (
                    <span
                      key={idx}
                      className="inline-block w-4 h-4 rounded-md border border-black/10"
                      style={{ backgroundColor: p.fill }}
                    />
                  ))}
                </div>
              </div>
              <div
                className="h-14 w-14 shrink-0 rounded-2xl border-2"
                style={{ backgroundColor: a.bgColor, borderColor: a.borderColor }}
              />
            </button>
          );
        })}
      </div>
    </div>
  </div>
);

export const MissionsModal: React.FC<{
  profile: UserProfile | null;
  onClaimMission: (missionId: string) => Promise<void>;
  onClaimDaily: () => Promise<void>;
  onClaimWeekly: () => Promise<void>;
  onClose: () => void;
}> = ({ profile, onClaimMission, onClaimDaily, onClaimWeekly, onClose }) => {
  const [msg, setMsg] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const dailyClaimed = profile?.last_daily_claim === today;

  const progressMap = new Map<string, { progress: number; claimed: number }>();
  for (const m of profile?.missions ?? []) {
    const prev = progressMap.get(m.mission_id);
    if (!prev || m.progress > prev.progress) {
      progressMap.set(m.mission_id, { progress: m.progress, claimed: m.claimed });
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Award className="w-6 h-6 text-amber-500" />
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Missions, Achievements &amp; Rewards
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close Missions"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {msg && (
            <div className="rounded-xl bg-sky-50 dark:bg-sky-950/40 px-4 py-2.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
              {msg}
            </div>
          )}

          {/* Daily & Weekly Login Rewards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex items-center justify-between rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/20 p-4">
              <div>
                <div className="flex items-center gap-1.5 font-display text-base font-bold text-slate-900 dark:text-white">
                  <Gift className="w-4 h-4 text-amber-500" />
                  <span>Daily Login Bonus</span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
                  Streak: {profile?.login_streak ?? 1} day(s) · +{75 + Math.min(7, profile?.login_streak ?? 1) * 15} Coins
                </div>
              </div>
              <button
                type="button"
                disabled={dailyClaimed}
                onClick={async () => {
                  try {
                    await onClaimDaily();
                    setMsg('Daily login reward claimed!');
                  } catch (e) {
                    setMsg(e instanceof Error ? e.message : 'Already claimed');
                  }
                }}
                className="rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 px-4 py-2 text-xs font-bold text-slate-950"
              >
                {dailyClaimed ? 'Claimed' : 'Claim'}
              </button>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/60 dark:bg-sky-950/20 p-4">
              <div>
                <div className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Weekly Loyalty Chest
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
                  +250 Coins · +180 XP
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await onClaimWeekly();
                    setMsg('Weekly reward claimed!');
                  } catch (e) {
                    setMsg(e instanceof Error ? e.message : 'Already claimed this week');
                  }
                }}
                className="rounded-xl bg-sky-500 hover:bg-sky-600 px-4 py-2 text-xs font-bold text-white"
              >
                Claim
              </button>
            </div>
          </div>

          {/* Missions & Achievements List */}
          <div className="space-y-2.5">
            {MISSIONS_CATALOG.map((m) => {
              const st = progressMap.get(m.id) ?? { progress: 0, claimed: 0 };
              const pct = Math.min(100, Math.round((st.progress / m.target) * 100));
              const ready = st.progress >= m.target && !st.claimed;

              return (
                <div
                  key={m.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4"
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="capitalize font-semibold text-sky-600 dark:text-sky-400">
                        {m.period}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        +{m.rewardCoins} Coins · +{m.rewardXp} XP
                      </span>
                    </div>
                    <div className="font-display text-base font-bold text-slate-900 dark:text-white mt-0.5">
                      {m.title}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">{m.description}</div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-2 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-sky-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono-num text-xs font-bold text-slate-700 dark:text-slate-200">
                        {Math.min(st.progress, m.target)}/{m.target}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!ready}
                    onClick={async () => {
                      try {
                        await onClaimMission(m.id);
                        setMsg(`Claimed ${m.title}!`);
                      } catch (e) {
                        setMsg(e instanceof Error ? e.message : 'Cannot claim');
                      }
                    }}
                    className={`shrink-0 rounded-xl px-4 py-2.5 text-xs font-bold ${
                      st.claimed
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : ready
                        ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                    }`}
                  >
                    {st.claimed ? (
                      <span className="flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Claimed
                      </span>
                    ) : ready ? (
                      'Claim Reward'
                    ) : (
                      'In Progress'
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export const ProfileModal: React.FC<{
  profile: UserProfile | null;
  onUpgradeAccount: (username: string, email: string, password: string) => Promise<void>;
  onLogin: (identifier: string, password: string) => Promise<void>;
  onRegister: (username: string, email: string, password: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onExportData: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
  onClose: () => void;
}> = ({
  profile,
  onUpgradeAccount,
  onLogin,
  onRegister,
  onLogout,
  onExportData,
  onDeleteAccount,
  onClose,
}) => {
  const [authTab, setAuthTab] = useState<'upgrade' | 'login' | 'register'>(
    profile?.is_guest ? 'upgrade' : 'login',
  );
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      if (authTab === 'upgrade') {
        await onUpgradeAccount(username, email, password);
        setMsg('Guest account upgraded! All progress preserved.');
      } else if (authTab === 'register') {
        await onRegister(username, email, password);
        setMsg('Account registered and signed in.');
      } else {
        await onLogin(identifier, password);
        setMsg('Signed in successfully.');
      }
      setPassword('');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Account action failed');
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <User className="w-6 h-6 text-sky-500" />
            <div>
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                {profile?.username ?? 'Player Profile'}
              </h2>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                ID: {profile?.id} · {profile?.is_guest ? 'Guest Account' : 'Registered Account'} · Lv.{profile?.level ?? 1}
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Profile"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
            {[
              { label: 'Level', val: profile?.level ?? 1 },
              { label: 'Best %', val: `${Number(profile?.best_territory_pct ?? 0).toFixed(1)}%` },
              { label: 'Matches', val: profile?.matches_played ?? 0 },
              { label: 'Wins', val: profile?.matches_won ?? 0 },
              { label: 'Rank SR', val: profile?.rank_rating ?? 1000 },
            ].map((s) => (
              <div key={s.label} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 text-center">
                <div className="text-[11px] text-slate-500">{s.label}</div>
                <div className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">{s.val}</div>
              </div>
            ))}
          </div>

          {/* Account Security & Upgrade */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                {profile?.is_guest && (
                  <button
                    type="button"
                    onClick={() => setAuthTab('upgrade')}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-bold ${
                      authTab === 'upgrade' ? 'bg-sky-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Upgrade Guest Account
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAuthTab('login')}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold ${
                    authTab === 'login' ? 'bg-sky-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('register')}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold ${
                    authTab === 'register' ? 'bg-sky-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  New Account
                </button>
              </div>

              {!profile?.is_guest && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  Switch to New Guest
                </button>
              )}
            </div>

            <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {authTab === 'login' ? (
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Username or Email"
                  required
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              ) : (
                <>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="New Username (3-20 chars)"
                    required
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email Address"
                    required
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </>
              )}
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 6 chars)"
                required
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="sm:col-span-3 rounded-xl bg-slate-900 dark:bg-white py-2.5 text-sm font-bold text-white dark:text-slate-900"
              >
                {authTab === 'upgrade'
                  ? 'Save & Upgrade Guest Account'
                  : authTab === 'register'
                  ? 'Create Account'
                  : 'Sign In'}
              </button>
            </form>
            {msg && <div className="text-xs font-semibold text-sky-600 dark:text-sky-400">{msg}</div>}
          </div>

          {/* Match History */}
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mb-2">
              Recent Match History
            </h3>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Mode</th>
                    <th className="px-4 py-2.5">Arena</th>
                    <th className="px-4 py-2.5">Outcome</th>
                    <th className="px-4 py-2.5 text-right">Peak %</th>
                    <th className="px-4 py-2.5 text-right">Coins</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(profile?.matchHistory ?? []).slice(0, 8).map((m) => (
                    <tr key={m.id} className="text-slate-800 dark:text-slate-200 tabular-nums">
                      <td className="px-4 py-2.5 font-semibold">{GAME_MODES[m.mode_id as GameModeId]?.name ?? m.mode_id}</td>
                      <td className="px-4 py-2.5">{ARENA_THEMES[m.arena_id as ArenaThemeId]?.name ?? m.arena_id}</td>
                      <td className="px-4 py-2.5 font-semibold">
                        {m.victory ? 'Victory' : 'Finished'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-num">{Number(m.peak_pct).toFixed(1)}%</td>
                      <td className="px-4 py-2.5 text-right font-mono-num">+{m.coins_earned}</td>
                    </tr>
                  ))}
                  {(profile?.matchHistory ?? []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                        Play your first match to record stats here.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Data Export & Account Deletion */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onExportData}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Account JSON</span>
            </button>

            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:underline"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Account</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs text-rose-600 font-semibold">Confirm permanent deletion?</span>
                <button
                  type="button"
                  onClick={onDeleteAccount}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
                >
                  Yes, Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const SettingsModal: React.FC<{
  settings: PlayerSettings;
  onUpdate: (patch: Partial<PlayerSettings>) => void;
  onClose: () => void;
}> = ({ settings, onUpdate, onClose }) => (
  <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6">
    <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Volume2 className="w-5 h-5 text-sky-500" />
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Controls, Audio &amp; Display Settings
          </h2>
        </div>
        <button
          type="button"
          aria-label="Close Settings"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {/* Controls */}
        <div className="space-y-3">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Touch &amp; Movement Controls
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                { id: 'joystick', label: 'Joystick' },
                { id: 'swipe', label: 'Swipe' },
                { id: 'dpad', label: 'D-Pad' },
                { id: 'tap', label: 'Tap Steer' },
              ] as Array<{ id: ControlScheme; label: string }>
            ).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onUpdate({ controlScheme: c.id })}
                className={`rounded-xl border py-2.5 text-xs font-bold ${
                  settings.controlScheme === c.id
                    ? 'border-sky-500 bg-sky-500 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
              <div className="flex justify-between font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                <span>Touch Sensitivity</span>
                <span className="font-mono-num">{settings.sensitivity.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="2.0"
                step="0.1"
                value={settings.sensitivity}
                onChange={(e) => onUpdate({ sensitivity: Number(e.target.value) })}
                className="w-full"
              />
            </label>

            <label className="block rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
              <div className="flex justify-between font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                <span>Camera Zoom</span>
                <span className="font-mono-num">{settings.cameraZoom.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.8"
                max="1.25"
                step="0.05"
                value={settings.cameraZoom}
                onChange={(e) => onUpdate({ cameraZoom: Number(e.target.value) })}
                className="w-full"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <button
              type="button"
              onClick={() =>
                onUpdate({ handedness: settings.handedness === 'right' ? 'left' : 'right' })
              }
              className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5"
            >
              <span>Handedness Layout</span>
              <span className="capitalize text-sky-600">{settings.handedness}</span>
            </button>

            <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <span>Edge Slipstream Boost</span>
              <input
                type="checkbox"
                checked={settings.edgeBoostEnabled}
                onChange={(e) => onUpdate({ edgeBoostEnabled: e.target.checked })}
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <span>Corner Minimap</span>
              <input
                type="checkbox"
                checked={settings.showMinimap}
                onChange={(e) => onUpdate({ showMinimap: e.target.checked })}
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <span>Haptic Vibration</span>
              <input
                type="checkbox"
                checked={settings.vibrationEnabled}
                onChange={(e) => onUpdate({ vibrationEnabled: e.target.checked })}
              />
            </label>
          </div>
        </div>

        {/* Audio */}
        <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Procedural Sound &amp; Music
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
              <div className="flex justify-between font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                <span>Master</span>
                <span className="font-mono-num">{Math.round(settings.masterVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={settings.masterVolume}
                onChange={(e) => onUpdate({ masterVolume: Number(e.target.value) })}
                className="w-full"
              />
            </label>
            <label className="block rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
              <div className="flex justify-between font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                <span>Music</span>
                <span className="font-mono-num">{Math.round(settings.musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={settings.musicVolume}
                onChange={(e) => onUpdate({ musicVolume: Number(e.target.value) })}
                className="w-full"
              />
            </label>
            <label className="block rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
              <div className="flex justify-between font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                <span>SFX</span>
                <span className="font-mono-num">{Math.round(settings.sfxVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={settings.sfxVolume}
                onChange={(e) => onUpdate({ sfxVolume: Number(e.target.value) })}
                className="w-full"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <span>Mute All</span>
              <input
                type="checkbox"
                checked={settings.muted}
                onChange={(e) => onUpdate({ muted: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <span>Background Music</span>
              <input
                type="checkbox"
                checked={settings.musicEnabled}
                onChange={(e) => onUpdate({ musicEnabled: e.target.checked })}
              />
            </label>
          </div>
        </div>

        {/* UI Theme */}
        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 flex items-center justify-between">
          <div>
            <div className="font-display text-base font-bold text-slate-900 dark:text-white">
              Interface Appearance
            </div>
            <div className="text-xs text-slate-500">Light theme by default with optional dark mode</div>
          </div>
          <button
            type="button"
            onClick={() => onUpdate({ theme: settings.theme === 'light' ? 'dark' : 'light' })}
            className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            {settings.theme === 'light' ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-sky-400" />}
            <span>{settings.theme === 'light' ? 'Light Theme' : 'Dark Theme'}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
);

export const HelpModal: React.FC<{
  onSubmitReport: (category: string, description: string) => Promise<void>;
  onClose: () => void;
}> = ({ onSubmitReport, onClose }) => {
  const [category, setCategory] = useState('gameplay');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="w-5 h-5 text-sky-500" />
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              How to Play &amp; Support
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close Help"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-sm text-slate-700 dark:text-slate-300">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Core Territory Loop
            </h3>
            <p className="text-xs leading-relaxed">
              1. Glide outside your colored territory to draw an exposed trail.<br />
              2. Return to your territory to seal the loop and capture everything enclosed.<br />
              3. Intersect any rival’s exposed trail to eliminate them, and guard your own trail from cuts or self-crossing.<br />
              4. Ride along the edge of your territory for a subtle Slipstream Edge Boost.
            </p>
          </div>

          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mb-2">
              Power-Ups (8 Tactical Abilities)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {Object.values(POWER_UPS).map((pu) => (
                <div
                  key={pu.type}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs"
                >
                  <div className="font-bold" style={{ color: pu.color }}>
                    {pu.name}
                  </div>
                  <div className="mt-0.5 text-slate-600 dark:text-slate-400">{pu.description}</div>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setStatus(null);
              try {
                await onSubmitReport(category, description);
                setDescription('');
                setStatus('Report submitted to server moderation queue.');
              } catch (err) {
                setStatus(err instanceof Error ? err.message : 'Failed to submit report');
              }
            }}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
          >
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Submit Support or Bug Report
            </h3>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
            >
              <option value="gameplay">Gameplay / Physics</option>
              <option value="controls">Touch Controls</option>
              <option value="multiplayer">Multiplayer / Connection</option>
              <option value="abuse">Player Conduct</option>
            </select>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the issue..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-xs"
            />
            <button
              type="submit"
              className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-white"
            >
              Send Report
            </button>
            {status && <div className="text-xs font-semibold text-sky-600">{status}</div>}
          </form>
        </div>
      </div>
    </div>
  );
};
