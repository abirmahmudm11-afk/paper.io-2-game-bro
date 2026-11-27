import React, { useCallback, useEffect, useRef, useState } from 'react';
import { WifiOff, Wrench } from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { AdminDashboard } from './components/AdminDashboard';
import { GameCanvas } from './components/GameCanvas';
import { GameShellHUD } from './components/GameShellHUD';
import {
  ArenasModal,
  HelpModal,
  MissionsModal,
  ModesModal,
  PauseModal,
  ProfileModal,
  ResultsModal,
  SettingsModal,
} from './components/ModalsAndHubs';
import { OnlineAndSocial } from './components/OnlineAndSocial';
import { ShopAndCustomization } from './components/ShopAndCustomization';
import { TitleScreen } from './components/TitleScreen';
import { GAME_MODES } from './game/catalog';
import type {
  ArenaThemeId,
  GameModeId,
  GameStatePhase,
  MatchResultSummary,
  PlayerSettings,
} from './game/types';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  type ActiveModal,
  DEFAULT_SETTINGS,
  type HudSnapshot,
  type OnlineLobbyState,
  type OnlineRoomSnapshot,
  type UserProfile,
} from './types/app';

const INITIAL_HUD: HudSnapshot = {
  territoryPct: 2.5,
  peakPct: 2.5,
  kills: 0,
  livesLeft: 1,
  timeLeftSec: 120,
  elapsedSec: 0,
  heldPowerUp: null,
  activePowerUp: null,
  powerUpTimer: 0,
  edgeBoostActive: false,
  leaderboard: [],
  isAlive: true,
  respawnTimer: 0,
};

function loadSavedSettings(): PlayerSettings {
  try {
    const raw = localStorage.getItem('loopbound_settings');
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [phase, setPhase] = useState<GameStatePhase>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'playing' : 'title';
  });
  const [modeId, setModeId] = useState<GameModeId>('classic');
  const [arenaId, setArenaId] = useState<ArenaThemeId>('ocean');
  const [matchSeed, setMatchSeed] = useState(1);
  const [activeModal, setActiveModal] = useState<ActiveModal>(() =>
    window.location.pathname === '/admin' ? 'admin' : null,
  );
  const [settings, setSettings] = useState<PlayerSettings>(loadSavedSettings);

  // Auth tokens kept strictly in JS memory (never localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [matchResult, setMatchResult] = useState<MatchResultSummary | null>(null);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  // WebSocket Multiplayer State
  const isBrowserOnline = useOnlineStatus();
  const [wsConnected, setWsConnected] = useState(false);
  const [myClientId, setMyClientId] = useState<string | null>(null);
  const [onlineLobby, setOnlineLobby] = useState<OnlineLobbyState | null>(null);
  const [isOnlineMatch, setIsOnlineMatch] = useState(false);
  const [isBonusCoinRush, setIsBonusCoinRush] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const onlineSnapshotRef = useRef<OnlineRoomSnapshot | null>(null);
  const powerUpTriggerRef = useRef<(() => void) | null>(null);

  // Sync body[data-state] and theme class
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    try {
      localStorage.setItem('loopbound_settings', JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
    soundEngine.updateSettings(settings);
  }, [settings]);

  // Sync music track with current phase/modal
  useEffect(() => {
    if (phase === 'title') {
      if (activeModal === 'shop') {
        soundEngine.setMusicTrack('shop');
      } else {
        soundEngine.setMusicTrack('menu');
      }
    } else if (phase === 'playing') {
      soundEngine.setMusicTrack(GAME_MODES[modeId].musicTrack);
    } else if (phase === 'paused') {
      soundEngine.stopMusic();
    } else if (phase === 'gameover') {
      soundEngine.setMusicTrack('results');
    }
  }, [phase, activeModal, modeId]);

  const fetchServerStatus = useCallback(() => {
    fetch('/api/status')
      .then((r) => r.json())
      .then((d) => {
        setMaintenanceMode(Boolean(d.maintenanceMode));
        setAnnouncement(String(d.announcement || ''));
      })
      .catch(() => {});
  }, []);

  // Bootstrap Guest session + Server Status on load
  useEffect(() => {
    fetchServerStatus();
    fetch('/api/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.token && d.user) {
          setAuthToken(d.token);
          setProfile(d.user);
        }
      })
      .catch(() => {});
  }, [fetchServerStatus]);

  // WebSocket Multiplayer Connection
  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closedByCleanup) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setOnlineError(null);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'welcome') {
            setMyClientId(msg.clientId);
          } else if (msg.type === 'room_lobby') {
            setOnlineLobby({
              code: msg.code,
              hostId: msg.hostId,
              modeId: msg.modeId,
              arenaId: msg.arenaId,
              isPrivate: msg.isPrivate,
              status: msg.status,
              members: msg.members,
            });
            setOnlineError(null);
          } else if (msg.type === 'match_started') {
            setModeId(msg.modeId || 'private_room');
            setArenaId(msg.arenaId || 'ocean');
            setIsOnlineMatch(true);
            setActiveModal(null);
            setMatchResult(null);
            setPhase('playing');
            soundEngine.playSfx('match_start');
          } else if (msg.type === 'room_state') {
            onlineSnapshotRef.current = {
              timeLeftSec: msg.timeLeftSec,
              rleGrid: msg.rleGrid,
              players: msg.players,
            };
          } else if (msg.type === 'match_finished') {
            const standings = (msg.standings || []) as Array<{
              rank: number;
              id: string;
              name: string;
              territoryPct: number;
              kills: number;
            }>;
            const me = standings.find((s) => s.id === msg.winnerId) || standings[0];
            const myStanding = standings.find((s) => s.id === myClientId) || me;
            const summary: MatchResultSummary = {
              modeId: 'private_room',
              arenaId,
              victory: msg.winnerId === myClientId,
              reason: `Online Match Finished — Winner: ${msg.winnerName}`,
              territoryPct: myStanding?.territoryPct ?? 0,
              peakPct: myStanding?.territoryPct ?? 0,
              kills: myStanding?.kills ?? 0,
              deaths: 0,
              capturesCount: 0,
              durationSec: 120,
              rankPosition: myStanding?.rank ?? 1,
              totalPlayers: standings.length || 1,
              coinsEarned: msg.winnerId === myClientId ? 140 : 60,
              xpEarned: 90,
              isAIOnly: false,
              isOnlineMatch: true,
            };
            setIsOnlineMatch(false);
            setMatchResult(summary);
            setPhase('gameover');
          } else if (msg.type === 'error') {
            setOnlineError(msg.message || 'Multiplayer error');
            soundEngine.playSfx('error');
          }
        } catch {
          // ignore malformed packet
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [arenaId, myClientId]);

  const sendWs = (payload: unknown) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  const startSinglePlayerMatch = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playSfx('match_start');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setIsOnlineMatch(false);
    setIsBonusCoinRush(false);
    setActiveModal(null);
    setMatchResult(null);
    setHud(INITIAL_HUD);
    setMatchSeed((s) => s + 1);
    setPhase('playing');
  }, []);

  const startBonusCoinRush = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playSfx('match_start');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setIsOnlineMatch(false);
    setIsBonusCoinRush(true);
    setActiveModal(null);
    setMatchResult(null);
    setHud({ ...INITIAL_HUD, territoryPct: 0, timeLeftSec: 12 });
    setMatchSeed((s) => s + 1);
    setPhase('playing');
  }, []);

  const handleRestart = useCallback(() => {
    if (isOnlineMatch) return;
    if (isBonusCoinRush) startBonusCoinRush();
    else startSinglePlayerMatch();
  }, [isOnlineMatch, isBonusCoinRush, startSinglePlayerMatch, startBonusCoinRush]);

  const handleMatchFinish = useCallback(
    async (summary: MatchResultSummary) => {
      setMatchResult(summary);
      setPhase('gameover');
      if (!authToken) return;
      try {
        const res = await fetch('/api/match/submit', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            ...summary,
            isBonusRush: isBonusCoinRush,
            bonusCoins: isBonusCoinRush ? summary.coinsEarned : 0,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.user) setProfile(data.user);
          if (data.coinsEarned !== undefined) {
            setMatchResult((prev) =>
              prev ? { ...prev, coinsEarned: data.coinsEarned, xpEarned: data.xpEarned } : prev,
            );
          }
        }
      } catch {
        // offline fallback preserves local match result summary
      }
    },
    [authToken, isBonusCoinRush],
  );

  // Global Keyboard Shortcuts (Title Enter/Space, Pause Esc/P, Mute M, Restart R)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if (phase === 'title' && !activeModal && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startSinglePlayerMatch();
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (activeModal) {
          setActiveModal(null);
        } else if (phase === 'playing') {
          setPhase('paused');
        } else if (phase === 'paused') {
          setPhase('playing');
        }
      } else if (e.code === 'KeyM' && !e.repeat) {
        setSettings((s) => ({ ...s, muted: !s.muted }));
      } else if (e.code === 'KeyR' && !e.repeat && phase === 'playing' && !isOnlineMatch) {
        handleRestart();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, activeModal, isOnlineMatch, startSinglePlayerMatch, handleRestart]);

  const updateSettings = (patch: Partial<PlayerSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  // Authenticated API helper
  const authedPost = async (url: string, body: unknown) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    if (data.user) setProfile(data.user);
    if (data.token) setAuthToken(data.token);
    return data;
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-50 dark:bg-slate-950 select-none">
      {/* Isolated 60fps Game Canvas */}
      <GameCanvas
        phase={phase}
        modeId={modeId}
        arenaId={arenaId}
        matchSeed={matchSeed}
        playerName={profile?.username ?? 'Player'}
        skinId={profile?.equipped_skin ?? 'skin_0'}
        trailSkinId={profile?.equipped_trail ?? 'trail_0'}
        patternId={profile?.equipped_pattern ?? 'pat_0'}
        markerId={profile?.equipped_marker ?? 'mark_0'}
        settings={settings}
        isOnlineMatch={isOnlineMatch}
        isBonusCoinRush={isBonusCoinRush}
        onlineClientId={myClientId}
        onlineSnapshotRef={onlineSnapshotRef}
        onSendOnlineSteer={(angle) => sendWs({ type: 'steer', angle })}
        onHudUpdate={setHud}
        onMatchFinish={handleMatchFinish}
        powerUpTriggerRef={powerUpTriggerRef}
      />

      {/* Maintenance Screen Overlay (only when enabled by Admin) */}
      {maintenanceMode && activeModal !== 'admin' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-6">
          <div className="max-w-md rounded-3xl bg-white dark:bg-slate-900 p-8 text-center shadow-2xl border border-slate-200 dark:border-slate-700">
            <Wrench className="w-12 h-12 text-amber-500 mx-auto mb-3" />
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Scheduled Maintenance
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              {announcement || 'LOOPBOUND servers are currently undergoing maintenance. Offline play will resume shortly.'}
            </p>
            <button
              type="button"
              onClick={() => setActiveModal('admin')}
              className="mt-5 text-xs font-semibold text-sky-600 hover:underline"
            >
              Owner Admin Console
            </button>
          </div>
        </div>
      )}

      {/* Offline PWA Banner */}
      {!isBrowserOnline && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-md">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Offline Mode — Local AI gameplay available</span>
        </div>
      )}

      {/* Title Screen */}
      {phase === 'title' && (
        <TitleScreen
          profile={profile}
          modeId={modeId}
          arenaId={arenaId}
          announcement={announcement}
          onStartPlay={startSinglePlayerMatch}
          onOpenModal={(m) => {
            soundEngine.unlock();
            soundEngine.playSfx('menu_nav');
            setActiveModal(m);
          }}
        />
      )}

      {/* Active Gameplay HUD */}
      {phase === 'playing' && (
        <GameShellHUD
          hud={hud}
          modeId={modeId}
          arenaId={arenaId}
          settings={settings}
          isOnlineMatch={isOnlineMatch}
          isBonusCoinRush={isBonusCoinRush}
          roomCode={onlineLobby?.code ?? null}
          onToggleMute={() => updateSettings({ muted: !settings.muted })}
          onPause={() => setPhase('paused')}
          onRestart={handleRestart}
          onTriggerPowerUp={() => powerUpTriggerRef.current?.()}
        />
      )}

      {/* Pause Modal */}
      {phase === 'paused' && (
        <PauseModal
          modeId={modeId}
          arenaId={arenaId}
          settings={settings}
          onResume={() => setPhase('playing')}
          onRestart={handleRestart}
          onUpdateSettings={updateSettings}
          onExitToTitle={() => {
            setIsOnlineMatch(false);
            setIsBonusCoinRush(false);
            setPhase('title');
          }}
        />
      )}

      {/* Match Results Modal */}
      {phase === 'gameover' && matchResult && (
        <ResultsModal
          result={matchResult}
          onPlayAgain={startSinglePlayerMatch}
          onStartBonusRush={startBonusCoinRush}
          onExitToTitle={() => {
            setIsBonusCoinRush(false);
            setPhase('title');
          }}
        />
      )}

      {/* Hub Modals */}
      {activeModal === 'modes' && (
        <ModesModal
          selectedMode={modeId}
          onSelectMode={(id) => {
            soundEngine.playSfx('button_tap');
            setModeId(id);
          }}
          onOpenOnline={() => setActiveModal('online')}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'arenas' && (
        <ArenasModal
          selectedArena={arenaId}
          onSelectArena={(id) => {
            soundEngine.playSfx('button_tap');
            setArenaId(id);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'shop' && (
        <ShopAndCustomization
          profile={profile}
          onClose={() => setActiveModal(null)}
          onPurchase={async (cosmeticId) => {
            await authedPost('/api/shop/purchase', { cosmeticId });
            soundEngine.playSfx('purchase_confirm');
          }}
          onEquip={async (cosmeticId) => {
            await authedPost('/api/profile/equip', { cosmeticId });
            soundEngine.playSfx('skin_select');
          }}
          onWatchRewardedAdPreview={async () => {
            await authedPost('/api/monetization/rewarded-ad', {});
            soundEngine.playSfx('reward_collect');
          }}
        />
      )}

      {activeModal === 'missions' && (
        <MissionsModal
          profile={profile}
          onClaimMission={async (missionId) => {
            await authedPost('/api/missions/claim', { missionId });
            soundEngine.playSfx('reward_collect');
          }}
          onClaimDaily={async () => {
            await authedPost('/api/rewards/daily', {});
            soundEngine.playSfx('reward_collect');
          }}
          onClaimWeekly={async () => {
            await authedPost('/api/rewards/weekly', {});
            soundEngine.playSfx('level_up');
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'online' && (
        <OnlineAndSocial
          profile={profile}
          wsConnected={wsConnected}
          lobby={onlineLobby}
          myClientId={myClientId}
          selectedArena={arenaId}
          onlineError={onlineError}
          onCreateRoom={(isPrivate) =>
            sendWs({
              type: 'create_room',
              name: profile?.username ?? 'Player',
              skinId: profile?.equipped_skin ?? 'skin_0',
              arenaId,
              modeId: 'private_room',
              isPrivate,
            })
          }
          onJoinRoom={(code) =>
            sendWs({
              type: 'join_room',
              code,
              name: profile?.username ?? 'Player',
              skinId: profile?.equipped_skin ?? 'skin_0',
            })
          }
          onQuickMatch={() =>
            sendWs({
              type: 'quick_match',
              name: profile?.username ?? 'Player',
              skinId: profile?.equipped_skin ?? 'skin_0',
              arenaId,
            })
          }
          onLeaveRoom={() => {
            sendWs({ type: 'leave_room' });
            setOnlineLobby(null);
          }}
          onStartOnlineMatch={() => sendWs({ type: 'start_match' })}
          onAddFriend={async (username) => {
            await authedPost('/api/friends', { username });
            soundEngine.playSfx('button_tap');
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'profile' && (
        <ProfileModal
          profile={profile}
          onUpgradeAccount={async (username, email, password) => {
            await authedPost('/api/auth/upgrade', { username, email, password });
          }}
          onLogin={async (identifier, password) => {
            await authedPost('/api/auth/login', { identifier, password });
          }}
          onRegister={async (username, email, password) => {
            await authedPost('/api/auth/register', { username, email, password });
          }}
          onLogout={async () => {
            await fetch('/api/auth/logout', {
              method: 'POST',
              headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
            });
            const guest = await fetch('/api/auth/guest', { method: 'POST' }).then((r) => r.json());
            setAuthToken(guest.token);
            setProfile(guest.user);
          }}
          onExportData={async () => {
            if (!authToken) return;
            const res = await fetch('/api/auth/export', {
              headers: { Authorization: `Bearer ${authToken}` },
            });
            const blob = new Blob([await res.text()], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `loopbound-account-${profile?.username || 'export'}.json`;
            a.click();
            URL.revokeObjectURL(url);
          }}
          onDeleteAccount={async () => {
            if (!authToken) return;
            await fetch('/api/auth/account', {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${authToken}` },
            });
            const guest = await fetch('/api/auth/guest', { method: 'POST' }).then((r) => r.json());
            setAuthToken(guest.token);
            setProfile(guest.user);
            setActiveModal(null);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'settings' && (
        <SettingsModal
          settings={settings}
          onUpdate={updateSettings}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'help' && (
        <HelpModal
          onSubmitReport={async (category, description) => {
            await authedPost('/api/reports', { category, description });
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'admin' && (
        <AdminDashboard
          adminToken={adminToken}
          onSetAdminToken={setAdminToken}
          onConfigChanged={fetchServerStatus}
          onClose={() => {
            setActiveModal(null);
            if (window.location.pathname === '/admin') {
              window.history.replaceState({}, '', '/');
            }
          }}
        />
      )}
    </div>
  );
}
