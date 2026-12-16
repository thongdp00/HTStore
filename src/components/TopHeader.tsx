import React from 'react';
import {
  Film,
  Globe,
  LayoutGrid,
  RefreshCw,
  ShoppingBag,
  Tv,
  Wrench,
  Youtube,
} from 'lucide-react';
import { STORE_CATEGORIES, type AppCategoryId } from '../types/store';

interface TopHeaderProps {
  activeCategory: AppCategoryId;
  onSelectCategory: (cat: AppCategoryId) => void;
  pendingUpdatesCount: number;
  isUpdatingAll: boolean;
  onUpdateAll: () => void;
}

function getCategoryIcon(id: AppCategoryId) {
  switch (id) {
    case 'all':
      return <LayoutGrid className="w-3.5 h-3.5 shrink-0" />;
    case 'vip':
      return <Wrench className="w-3.5 h-3.5 shrink-0 text-amber-400" />;
    case 'youtube':
      return <Youtube className="w-3.5 h-3.5 shrink-0 text-rose-400" />;
    case 'tv':
      return <Tv className="w-3.5 h-3.5 shrink-0 text-sky-400" />;
    case 'sports':
      return <Globe className="w-3.5 h-3.5 shrink-0 text-emerald-400" />;
    case 'movies':
      return <Film className="w-3.5 h-3.5 shrink-0 text-indigo-300" />;
    case 'utilities':
      return <ShoppingBag className="w-3.5 h-3.5 shrink-0 text-cyan-300" />;
  }
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  activeCategory,
  onSelectCategory,
  pendingUpdatesCount,
  isUpdatingAll,
  onUpdateAll,
}) => {
  return (
    <header className="md:sticky md:top-0 z-30 border-b border-white/10 bg-[#07112e]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 xl:flex-nowrap">
        {/* Brand Zone */}
        <div className="flex items-center gap-2.5 shrink-0">
          <img
            src="/assets/aistudio/HT_STORE_5ba4a69a.webp"
            alt="HT Store Logo"
            className="h-9 w-9 rounded-xl object-cover shadow-md ring-1 ring-cyan-400/50"
          />
          <h1 className="font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap">
            HT<span className="text-cyan-400">STORE</span>
          </h1>
        </div>

        {/* Category Filter Bar */}
        <nav
          aria-label="Danh mục ứng dụng"
          className="flex items-center gap-1 overflow-x-auto py-0.5 max-w-full"
        >
          {STORE_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  active
                    ? 'bg-cyan-400/20 text-cyan-200 ring-1 ring-cyan-400/80 shadow-[0_0_14px_rgba(34,211,238,0.22)]'
                    : 'bg-[#0e1d44]/70 text-slate-300 ring-1 ring-white/10 hover:bg-[#142758] hover:text-white'
                }`}
              >
                {getCategoryIcon(cat.id)}
                <span>{cat.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Primary Action */}
        <div className="flex items-center gap-2 shrink-0 justify-end">
          <button
            type="button"
            onClick={onUpdateAll}
            disabled={isUpdatingAll}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-bold transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              pendingUpdatesCount > 0
                ? 'border-amber-400/80 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25 shadow-[0_0_16px_rgba(251,191,36,0.18)]'
                : 'border-amber-400/40 bg-amber-400/10 text-amber-200/80 hover:bg-amber-400/20'
            }`}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isUpdatingAll ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              Cập Nhật Tất Cả
              {pendingUpdatesCount > 0 ? ` (${pendingUpdatesCount})` : ''}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
