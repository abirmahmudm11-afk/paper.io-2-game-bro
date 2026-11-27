import React, { useEffect, useState } from 'react';
import { Shield, X } from 'lucide-react';

interface AdminDashboardProps {
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  onConfigChanged: () => void;
  onClose: () => void;
}

interface AdminOverview {
  totals: {
    totalUsers: number;
    registeredUsers: number;
    totalCoinsInCirculation: number;
    totalMatchesRecorded: number;
  };
  players: Array<{
    id: string;
    username: string;
    email: string | null;
    is_guest: number;
    coins: number;
    level: number;
    matches_played: number;
    banned: number;
  }>;
  recentMatches: Array<{
    id: string;
    username: string | null;
    mode_id: string;
    arena_id: string;
    territory_pct: number;
    duration_sec: number;
    coins_earned: number;
    created_at: string;
  }>;
  reports: Array<{
    id: string;
    reporter_id: string;
    category: string;
    description: string;
    status: string;
    created_at: string;
  }>;
  auditLogs: Array<{
    id: string;
    actor_id: string;
    action: string;
    target_id: string | null;
    details: string;
    created_at: string;
  }>;
  txStats: {
    coinsEarned: number;
    coinsSpent: number;
    rewardedAdPreviewCount: number;
    verifiedRealUsdCents: number;
  };
  multiplayer: {
    connectedClients: number;
    activeRooms: number;
    activeMatches: number;
  };
  config: {
    maintenanceMode: boolean;
    announcement: string;
  };
  billingHonestyNote: string;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminToken,
  onSetAdminToken,
  onConfigChanged,
  onClose,
}) => {
  const [claimed, setClaimed] = useState<boolean | null>(null);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [tab, setTab] = useState<'overview' | 'players' | 'reports' | 'revenue' | 'audit'>('overview');
  const [announcement, setAnnouncement] = useState('');
  const [maintenanceMode, setMaintenanceMode] = useState(false);

  const loadStatus = async () => {
    const res = await fetch('/api/admin/status');
    const data = await res.json();
    setClaimed(Boolean(data.claimed));
  };

  const loadOverview = async (tok: string) => {
    const res = await fetch('/api/admin/overview', {
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (!res.ok) {
      onSetAdminToken(null);
      return;
    }
    const data = (await res.json()) as AdminOverview;
    setOverview(data);
    setAnnouncement(data.config.announcement);
    setMaintenanceMode(data.config.maintenanceMode);
  };

  useEffect(() => {
    loadStatus();
    if (adminToken) {
      loadOverview(adminToken);
    }
  }, [adminToken]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const endpoint = claimed ? '/api/admin/login' : '/api/admin/claim';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data.error || 'Authentication failed');
      return;
    }
    setPasscode('');
    onSetAdminToken(data.token);
  };

  const saveConfig = async () => {
    if (!adminToken) return;
    await fetch('/api/admin/config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ maintenanceMode, announcement }),
    });
    await loadOverview(adminToken);
    onConfigChanged();
  };

  const toggleBan = async (id: string, banned: boolean) => {
    if (!adminToken) return;
    await fetch(`/api/admin/users/${id}/ban`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ banned }),
    });
    await loadOverview(adminToken);
  };

  const resolveReport = async (id: string) => {
    if (!adminToken) return;
    await fetch(`/api/admin/reports/${id}/resolve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    await loadOverview(adminToken);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Shield className="w-6 h-6 text-sky-500" />
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Owner Administration Console
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Server-authorized operations, economy ledger, moderation, and audit logs
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {adminToken && (
              <button
                type="button"
                onClick={() => onSetAdminToken(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Lock Admin
              </button>
            )}
            <button
              type="button"
              aria-label="Close Admin"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {!adminToken || !overview ? (
          <div className="p-8 max-w-md mx-auto w-full my-auto">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {claimed === false ? 'First-Run Owner Setup' : 'Owner Sign-In'}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {claimed === false
                ? 'No owner passcode has been set yet. Create your owner passcode (min 6 chars) to claim /admin.'
                : 'Enter the server owner passcode to unlock administrative tools.'}
            </p>
            <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3">
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={claimed === false ? 'Create owner passcode...' : 'Enter owner passcode...'}
                aria-label="Owner Passcode"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white outline-none focus:border-sky-500"
              />
              {authError && <div className="text-xs font-semibold text-rose-600">{authError}</div>}
              <button
                type="submit"
                className="w-full rounded-xl bg-sky-500 hover:bg-sky-600 py-3 text-sm font-bold text-white"
              >
                {claimed === false ? 'Claim Owner Access' : 'Sign In as Owner'}
              </button>
            </form>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-3 bg-slate-50 dark:bg-slate-950/50 overflow-x-auto">
              {(['overview', 'players', 'reports', 'revenue', 'audit'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold capitalize ${
                    tab === t
                      ? 'bg-sky-500 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {tab === 'overview' && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs text-slate-500">Total Players</div>
                      <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                        {overview.totals.totalUsers ?? 0}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs text-slate-500">Matches Recorded</div>
                      <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                        {overview.totals.totalMatchesRecorded ?? 0}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs text-slate-500">WS Online Clients</div>
                      <div className="font-mono-num text-2xl font-bold text-emerald-600">
                        {overview.multiplayer.connectedClients}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs text-slate-500">Active Rooms</div>
                      <div className="font-mono-num text-2xl font-bold text-sky-600">
                        {overview.multiplayer.activeRooms}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Maintenance &amp; Global Announcement
                    </h3>
                    <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={maintenanceMode}
                        onChange={(e) => setMaintenanceMode(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>Enable Maintenance Mode Banner</span>
                    </label>
                    <input
                      type="text"
                      value={announcement}
                      onChange={(e) => setAnnouncement(e.target.value)}
                      placeholder="Global announcement message..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={saveConfig}
                      className="rounded-xl bg-slate-900 dark:bg-white px-4 py-2 text-xs font-bold text-white dark:text-slate-900"
                    >
                      Save Server Config
                    </button>
                  </div>
                </>
              )}

              {tab === 'players' && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Username</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3 text-right">Coins</th>
                        <th className="px-4 py-3 text-right">Matches</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {overview.players.map((p) => (
                        <tr key={p.id} className="text-slate-800 dark:text-slate-200 tabular-nums">
                          <td className="px-4 py-3 font-semibold">{p.username}</td>
                          <td className="px-4 py-3">{p.is_guest ? 'Guest' : 'Registered'}</td>
                          <td className="px-4 py-3 text-right font-mono-num">{p.coins}</td>
                          <td className="px-4 py-3 text-right font-mono-num">{p.matches_played}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => toggleBan(p.id, !p.banned)}
                              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                                p.banned
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {p.banned ? 'Unban' : 'Ban'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {tab === 'reports' && (
                <div className="space-y-3">
                  {overview.reports.length === 0 ? (
                    <div className="py-8 text-center text-sm text-slate-500">No player reports submitted.</div>
                  ) : (
                    overview.reports.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 p-4"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {r.category} · {r.status}
                          </div>
                          <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                            {r.description}
                          </div>
                        </div>
                        {r.status !== 'resolved' && (
                          <button
                            type="button"
                            onClick={() => resolveReport(r.id)}
                            className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'revenue' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-medium text-amber-900">
                    {overview.billingHonestyNote}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs text-slate-500">Verified Real Revenue</div>
                      <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                        ${((overview.txStats.verifiedRealUsdCents ?? 0) / 100).toFixed(2)}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs text-slate-500">Virtual Coins Earned</div>
                      <div className="font-mono-num text-2xl font-bold text-amber-600">
                        {overview.txStats.coinsEarned ?? 0}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs text-slate-500">Virtual Coins Spent</div>
                      <div className="font-mono-num text-2xl font-bold text-sky-600">
                        {overview.txStats.coinsSpent ?? 0}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs text-slate-500">Preview Ad Views</div>
                      <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                        {overview.txStats.rewardedAdPreviewCount ?? 0}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'audit' && (
                <div className="space-y-2">
                  {overview.auditLogs.map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white">{a.action}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span className="text-slate-600 dark:text-slate-300">{a.details}</span>
                      </div>
                      <span className="font-mono-num text-slate-400">{a.created_at.slice(0, 19)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
