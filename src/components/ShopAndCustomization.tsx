import React, { useMemo, useState } from 'react';
import { Check, Coins, PlayCircle, Search, X } from 'lucide-react';
import { COSMETICS_CATALOG } from '../game/catalog';
import type { CosmeticCategory, CosmeticItem, CosmeticTheme } from '../game/types';
import type { UserProfile } from '../types/app';

interface ShopProps {
  profile: UserProfile | null;
  onClose: () => void;
  onPurchase: (cosmeticId: string) => Promise<void>;
  onEquip: (cosmeticId: string) => Promise<void>;
  onWatchRewardedAdPreview: () => Promise<void>;
}

const CATEGORIES: Array<{ id: CosmeticCategory; label: string }> = [
  { id: 'player_skin', label: 'Player Skins' },
  { id: 'trail_skin', label: 'Trails' },
  { id: 'territory_pattern', label: 'Patterns' },
  { id: 'victory_anim', label: 'Victory FX' },
  { id: 'elimination_fx', label: 'Elimination FX' },
  { id: 'player_marker', label: 'Markers' },
  { id: 'nameplate', label: 'Nameplates' },
  { id: 'profile_frame', label: 'Frames' },
];

const THEMES: Array<'All' | CosmeticTheme> = [
  'All',
  'Fire',
  'Water',
  'Galaxy',
  'Crystal',
  'Rainbow',
  'Nature',
  'Pixel',
  'Candy',
  'Metallic',
  'Seasonal',
];

export const ShopAndCustomization: React.FC<ShopProps> = ({
  profile,
  onClose,
  onPurchase,
  onEquip,
  onWatchRewardedAdPreview,
}) => {
  const [category, setCategory] = useState<CosmeticCategory>('player_skin');
  const [themeFilter, setThemeFilter] = useState<'All' | CosmeticTheme>('All');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const ownedSet = useMemo(() => new Set(profile?.inventory ?? []), [profile?.inventory]);

  const equippedMap: Record<CosmeticCategory, string> = {
    player_skin: profile?.equipped_skin ?? 'skin_0',
    trail_skin: profile?.equipped_trail ?? 'trail_0',
    territory_pattern: profile?.equipped_pattern ?? 'pat_0',
    victory_anim: profile?.equipped_victory ?? 'vic_0',
    elimination_fx: profile?.equipped_elim ?? 'elim_0',
    player_marker: profile?.equipped_marker ?? 'mark_0',
    nameplate: profile?.equipped_nameplate ?? 'plate_0',
    profile_frame: profile?.equipped_frame ?? 'frame_0',
  };

  const filtered = useMemo(() => {
    return COSMETICS_CATALOG.filter((item) => {
      if (item.category !== category) return false;
      if (themeFilter !== 'All' && item.theme !== themeFilter) return false;
      if (query.trim() && !item.name.toLowerCase().includes(query.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [category, themeFilter, query]);

  const handleAction = async (item: CosmeticItem) => {
    setBusyId(item.id);
    setStatusMsg(null);
    try {
      if (ownedSet.has(item.id)) {
        await onEquip(item.id);
        setStatusMsg(`Equipped ${item.name}`);
      } else {
        await onPurchase(item.id);
        await onEquip(item.id);
        setStatusMsg(`Unlocked & equipped ${item.name}`);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Cosmetic Shop &amp; Collection
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {COSMETICS_CATALOG.length} original cosmetics · Purely visual, zero pay-to-win advantages
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                setStatusMsg(null);
                await onWatchRewardedAdPreview();
                setStatusMsg('+60 coins added (Preview Rewarded Ad — no live ad network connected)');
              }}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
            >
              <PlayCircle className="w-4 h-4" />
              <span>Optional Ad (+60 Coins)</span>
            </button>

            <div className="flex items-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-3 py-2 text-sm font-bold text-amber-800 dark:text-amber-300 tabular-nums">
              <Coins className="w-4 h-4 text-amber-500" />
              <span>{profile?.coins ?? 0}</span>
            </div>

            <button
              type="button"
              aria-label="Close Shop"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Category Tabs & Filters */}
        <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3 space-y-3 bg-slate-50 dark:bg-slate-950/50">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`whitespace-nowrap shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  category === c.id
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-sky-400'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {THEMES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setThemeFilter(t)}
                  className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium ${
                    themeFilter === t
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search cosmetics..."
                aria-label="Search cosmetics"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {statusMsg && (
            <div className="text-xs font-semibold text-sky-600 dark:text-sky-400">{statusMsg}</div>
          )}
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {filtered.map((item) => {
              const owned = ownedSet.has(item.id);
              const equipped = equippedMap[item.category] === item.id;
              const canAfford = (profile?.coins ?? 0) >= item.price;

              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between rounded-2xl border p-3.5 transition-colors ${
                    equipped
                      ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div>
                    {/* Procedural SVG Cosmetic Preview */}
                    <div className="mb-3 flex h-20 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800">
                      <svg viewBox="0 0 80 56" className="w-20 h-14">
                        <rect
                          x="14"
                          y="10"
                          width="52"
                          height="36"
                          rx="10"
                          fill={item.primaryColor}
                          stroke="#0F172A"
                          strokeWidth="2.5"
                        />
                        <circle cx="40" cy="28" r="10" fill={item.secondaryColor} />
                        <circle cx="46" cy="25" r="2.2" fill="#FFFFFF" />
                        <circle cx="46" cy="31" r="2.2" fill="#FFFFFF" />
                      </svg>
                    </div>

                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {item.name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{item.theme}</span>
                      <span className="mx-1" aria-hidden="true">·</span>
                      <span className="capitalize">{item.rarity}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === item.id || (!owned && !canAfford)}
                    onClick={() => handleAction(item)}
                    className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition-colors ${
                      equipped
                        ? 'bg-sky-500 text-white'
                        : owned
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:opacity-90'
                        : canAfford
                        ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    {equipped ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Equipped</span>
                      </>
                    ) : owned ? (
                      <span>Equip</span>
                    ) : (
                      <>
                        <Coins className="w-3.5 h-3.5" />
                        <span className="tabular-nums">{item.price}</span>
                      </>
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
