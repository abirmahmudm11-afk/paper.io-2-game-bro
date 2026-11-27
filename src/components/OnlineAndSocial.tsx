import React, { useEffect, useState } from 'react';
import { Globe, Play, Trophy, UserPlus, Users, Wifi, WifiOff, X } from 'lucide-react';
import { ARENA_THEMES } from '../game/catalog';
import type { ArenaThemeId } from '../game/types';
import type { OnlineLobbyState, UserProfile } from '../types/app';

interface OnlineAndSocialProps {
  profile: UserProfile | null;
  wsConnected: boolean;
  lobby: OnlineLobbyState | null;
  myClientId: string | null;
  selectedArena: ArenaThemeId;
  onlineError: string | null;
  onCreateRoom: (isPrivate: boolean) => void;
  onJoinRoom: (code: string) => void;
  onQuickMatch: () => void;
  onLeaveRoom: () => void;
  onStartOnlineMatch: () => void;
  onAddFriend: (username: string) => Promise<void>;
  onClose: () => void;
}

interface LeaderboardRow {
  id: string;
  username: string;
  level: number;
  rank_rating: number;
  best_territory_pct: number;
  total_kills: number;
  matches_won: number;
  matches_played: number;
}

export const OnlineAndSocial: React.FC<OnlineAndSocialProps> = ({
  profile,
  wsConnected,
  lobby,
  myClientId,
  selectedArena,
  onlineError,
  onCreateRoom,
  onJoinRoom,
  onQuickMatch,
  onLeaveRoom,
  onStartOnlineMatch,
  onAddFriend,
  onClose,
}) => {
  const [tab, setTab] = useState<'rooms' | 'leaderboard' | 'friends'>('rooms');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [friendName, setFriendName] = useState('');
  const [friendMsg, setFriendMsg] = useState<string | null>(null);
  const [lbTab, setLbTab] = useState<'territory' | 'rank'>('territory');
  const [leaderboards, setLeaderboards] = useState<{
    topByTerritory: LeaderboardRow[];
    topByRank: LeaderboardRow[];
  }>({ topByTerritory: [], topByRank: [] });
  const [lbLoading, setLbLoading] = useState(false);

  useEffect(() => {
    if (tab === 'leaderboard') {
      setLbLoading(true);
      fetch('/api/leaderboard')
        .then((r) => r.json())
        .then((data) => {
          setLeaderboards({
            topByTerritory: data.topByTerritory || [],
            topByRank: data.topByRank || [],
          });
        })
        .catch(() => {})
        .finally(() => setLbLoading(false));
    }
  }, [tab]);

  const handleFriendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFriendMsg(null);
    try {
      await onAddFriend(friendName.trim());
      setFriendName('');
      setFriendMsg('Friend added.');
    } catch (err) {
      setFriendMsg(err instanceof Error ? err.message : 'Could not add friend.');
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <Globe className="w-6 h-6 text-emerald-500" />
            <div>
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                Online Multiplayer &amp; Social
              </h2>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                {wsConnected ? (
                  <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                    <Wifi className="w-3.5 h-3.5" /> WebSocket Server Connected
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                    <WifiOff className="w-3.5 h-3.5" /> Not Connected to Multiplayer Server
                  </span>
                )}
                <span aria-hidden="true">·</span>
                <span>Authoritative Server Scoring</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Online"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-3 bg-slate-50 dark:bg-slate-950/50">
          <button
            type="button"
            onClick={() => setTab('rooms')}
            className={`rounded-xl px-4 py-2 text-xs font-bold ${
              tab === 'rooms'
                ? 'bg-sky-500 text-white'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
            }`}
          >
            Private Rooms &amp; Matchmaking
          </button>
          <button
            type="button"
            onClick={() => setTab('leaderboard')}
            className={`rounded-xl px-4 py-2 text-xs font-bold ${
              tab === 'leaderboard'
                ? 'bg-sky-500 text-white'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
            }`}
          >
            Leaderboards
          </button>
          <button
            type="button"
            onClick={() => setTab('friends')}
            className={`rounded-xl px-4 py-2 text-xs font-bold ${
              tab === 'friends'
                ? 'bg-sky-500 text-white'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
            }`}
          >
            Friends ({profile?.friends?.length ?? 0})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'rooms' && (
            <div className="space-y-5">
              {onlineError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
                  {onlineError}
                </div>
              )}

              {!lobby ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Quick Matchmaking &amp; Hosting
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Create an invite-only private room with a 6-character code or join an open online lobby on {ARENA_THEMES[selectedArena].name}.
                    </p>
                    <div className="flex flex-col gap-2 pt-1">
                      <button
                        type="button"
                        disabled={!wsConnected}
                        onClick={onQuickMatch}
                        className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 py-3 text-sm font-bold text-white"
                      >
                        Find Quick Online Match
                      </button>
                      <button
                        type="button"
                        disabled={!wsConnected}
                        onClick={() => onCreateRoom(true)}
                        className="w-full rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-50 py-3 text-sm font-bold text-white"
                      >
                        Create Private Room
                      </button>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Join by Room Code
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Enter a friend’s 6-character room code to join their authoritative match server.
                    </p>
                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        value={roomCodeInput}
                        onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                        maxLength={6}
                        placeholder="e.g. K7M2P9"
                        aria-label="Room Code"
                        className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 font-mono-num text-sm font-bold uppercase text-slate-900 dark:text-white outline-none focus:border-sky-500"
                      />
                      <button
                        type="button"
                        disabled={!wsConnected || roomCodeInput.trim().length < 4}
                        onClick={() => onJoinRoom(roomCodeInput.trim())}
                        className="rounded-xl bg-slate-900 dark:bg-white px-5 py-2.5 text-sm font-bold text-white dark:text-slate-900 disabled:opacity-50"
                      >
                        Join
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-sky-200 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-950/20 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {lobby.isPrivate ? 'Private Room Code' : 'Public Online Lobby'}
                      </div>
                      <div className="font-mono-num text-3xl font-bold tracking-wider text-slate-900 dark:text-white">
                        {lobby.code}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {lobby.hostId === myClientId && (
                        <button
                          type="button"
                          onClick={onStartOnlineMatch}
                          className="flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-600 px-5 py-2.5 text-sm font-bold text-white"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          <span>Start Match</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onLeaveRoom}
                        className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200"
                      >
                        Leave Room
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                      Connected Contenders ({lobby.members.length}/8)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {lobby.members.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
                        >
                          {m.name} {m.isHost ? '(Host)' : ''}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'leaderboard' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLbTab('territory')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    lbTab === 'territory'
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Peak Territory %
                </button>
                <button
                  type="button"
                  onClick={() => setLbTab('rank')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    lbTab === 'rank'
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Ranked Rating (SR)
                </button>
              </div>

              {lbLoading ? (
                <div className="py-10 text-center text-sm text-slate-500">Loading real player standings...</div>
              ) : (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-semibold">#</th>
                        <th className="px-4 py-3 font-semibold">Player</th>
                        <th className="px-4 py-3 font-semibold">Level</th>
                        <th className="px-4 py-3 font-semibold text-right">Best %</th>
                        <th className="px-4 py-3 font-semibold text-right">Wins</th>
                        <th className="px-4 py-3 font-semibold text-right">Rating</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(lbTab === 'territory' ? leaderboards.topByTerritory : leaderboards.topByRank).map(
                        (row, i) => (
                          <tr key={row.id} className="text-slate-800 dark:text-slate-200 tabular-nums">
                            <td className="px-4 py-3 font-mono-num font-bold">{i + 1}</td>
                            <td className="px-4 py-3 font-semibold">{row.username}</td>
                            <td className="px-4 py-3 font-mono-num">Lv.{row.level}</td>
                            <td className="px-4 py-3 text-right font-mono-num font-bold">
                              {Number(row.best_territory_pct).toFixed(1)}%
                            </td>
                            <td className="px-4 py-3 text-right font-mono-num">{row.matches_won}</td>
                            <td className="px-4 py-3 text-right font-mono-num">{row.rank_rating}</td>
                          </tr>
                        ),
                      )}
                      {(lbTab === 'territory' ? leaderboards.topByTerritory : leaderboards.topByRank).length ===
                        0 && (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                            No recorded matches yet. Play a match to post your score!
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'friends' && (
            <div className="space-y-4">
              <form onSubmit={handleFriendSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={friendName}
                  onChange={(e) => setFriendName(e.target.value)}
                  placeholder="Enter exact player username..."
                  aria-label="Friend username"
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-600"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Add Friend</span>
                </button>
              </form>
              {friendMsg && <div className="text-xs font-semibold text-sky-600">{friendMsg}</div>}

              {profile?.friends && profile.friends.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {profile.friends.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 p-4"
                    >
                      <div className="flex items-center gap-3">
                        <Users className="w-5 h-5 text-sky-500" />
                        <div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {f.username}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            Lv.{f.level} · {f.rank_rating} SR
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 text-xs font-bold text-amber-600 tabular-nums">
                        <Trophy className="w-3.5 h-3.5" />
                        <span>{Number(f.best_territory_pct).toFixed(1)}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 py-10 text-center text-sm text-slate-500">
                  No friends added yet. Share your exact username ({profile?.username}) to connect!
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
