import React from 'react';
import {
  Clapperboard,
  Crown,
  Download,
  Film,
  FolderCog,
  Globe,
  LayoutDashboard,
  Mic,
  PlaySquare,
  ShoppingBag,
  Sparkles,
  Trophy,
  Tv,
  Youtube,
} from 'lucide-react';
import type { AppIconVariant } from '../types/store';

interface AppIconProps {
  variant: AppIconVariant;
  accentColor?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const AppIcon: React.FC<AppIconProps> = ({
  variant,
  accentColor,
  size = 'md',
}) => {
  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 rounded-lg'
      : size === 'lg'
        ? 'w-14 h-14 rounded-2xl'
        : 'w-11 h-11 rounded-xl';

  const iconSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-5 h-5';

  const renderGlyph = () => {
    switch (variant) {
      case 'file-manager':
        return {
          bg: 'from-sky-500 to-blue-600',
          icon: <FolderCog className={iconSize} />,
        };
      case 'launcher':
        return {
          bg: 'from-amber-400 to-orange-600',
          icon: <LayoutDashboard className={iconSize} />,
        };
      case 'cinema':
        return {
          bg: 'from-indigo-500 to-blue-600',
          icon: <Clapperboard className={iconSize} />,
        };
      case 'vip-cinema':
        return {
          bg: 'from-fuchsia-500 to-purple-600',
          icon: <Film className={iconSize} />,
        };
      case 'ht-film':
        return {
          bg: 'from-amber-400 to-yellow-600',
          icon: <Crown className={iconSize} />,
        };
      case 'netflix':
        return {
          bg: 'from-amber-500 to-orange-600',
          icon: <PlaySquare className={iconSize} />,
        };
      case 'hd-film':
        return {
          bg: 'from-violet-500 to-indigo-600',
          icon: <Sparkles className={iconSize} />,
        };
      case 'rophim':
        return {
          bg: 'from-blue-500 to-cyan-600',
          icon: <Tv className={iconSize} />,
        };
      case 'saigon-film':
        return {
          bg: 'from-indigo-600 to-sky-500',
          icon: <Film className={iconSize} />,
        };
      case 'netfly-sports':
        return {
          bg: 'from-emerald-500 to-teal-600',
          icon: <Globe className={iconSize} />,
        };
      case 'sports-plus':
        return {
          bg: 'from-cyan-500 to-teal-600',
          icon: <Trophy className={iconSize} />,
        };
      case 'sportzx':
        return {
          bg: 'from-sky-500 to-blue-700',
          icon: <Trophy className={iconSize} />,
        };
      case 'smarttube':
        return {
          bg: 'from-red-500 to-rose-600',
          icon: <Youtube className={iconSize} />,
        };
      case 'vtvgo':
        return {
          bg: 'from-sky-400 to-indigo-600',
          icon: <Tv className={iconSize} />,
        };
      case 'aptoide':
        return {
          bg: 'from-pink-500 to-rose-600',
          icon: <ShoppingBag className={iconSize} />,
        };
      case 'ht-official':
        return {
          bg: 'from-teal-400 to-emerald-600',
          icon: <ShoppingBag className={iconSize} />,
        };
      case 'karaoke':
        return {
          bg: 'from-purple-500 to-indigo-600',
          icon: <Mic className={iconSize} />,
        };
      case 'downloader':
        return {
          bg: 'from-orange-500 to-amber-600',
          icon: <Download className={iconSize} />,
        };
    }
  };

  const glyph = renderGlyph();

  return (
    <div
      className={`${sizeClass} shrink-0 flex items-center justify-center bg-gradient-to-br ${glyph.bg} text-white shadow-inner ring-1 ring-white/20`}
      style={
        !glyph.bg && accentColor
          ? { backgroundColor: accentColor }
          : undefined
      }
      aria-hidden="true"
    >
      {glyph.icon}
    </div>
  );
};
