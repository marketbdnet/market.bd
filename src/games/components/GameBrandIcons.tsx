import React from 'react';
import officialMarketLogoImg from '../../assets/images/marketbd_official_logo.jpg';
import { GameSlug } from '../types';

interface ShieldLogoProps {
  logoUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const MarketBdGamesShieldLogo: React.FC<ShieldLogoProps> = ({ logoUrl, size = 'md' }) => {
  const dimClass =
    size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-16 h-16' : 'w-12 h-12';
  const imgDimClass =
    size === 'sm' ? 'w-6 h-6' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';

  return (
    <div className={`relative ${dimClass} flex items-center justify-center shrink-0`}>
      <svg
        viewBox="0 0 64 64"
        className="w-full h-full drop-shadow-[0_4px_12px_rgba(230,0,0,0.45)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="mbdShieldRim" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFD000" />
            <stop offset="50%" stopColor="#E60000" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
          <linearGradient id="mbdShieldFill" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#18181B" />
            <stop offset="100%" stopColor="#090D16" />
          </linearGradient>
        </defs>
        <path
          d="M32 3L56 12V31C56 46 45 56 32 61C19 56 8 46 8 31V12L32 3Z"
          fill="url(#mbdShieldFill)"
          stroke="url(#mbdShieldRim)"
          strokeWidth="3"
        />
        <circle cx="15" cy="30" r="2.2" fill="#FFD000" />
        <circle cx="49" cy="30" r="2.2" fill="#10B981" />
      </svg>
      <img
        src={logoUrl || officialMarketLogoImg}
        alt="MarketBD Games Official Logo"
        className={`${imgDimClass} rounded-full object-cover absolute border border-amber-300/80 shadow-sm`}
      />
    </div>
  );
};

export const SnakeGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect x="4" y="4" width="56" height="56" rx="14" fill="#0B1622" stroke="#10B981" strokeWidth="2.5" />
    <path
      d="M16 44C16 36 26 36 26 44C26 48 34 48 34 40V26C34 20 40 16 46 16"
      fill="none"
      stroke="#10B981"
      strokeWidth="6.5"
      strokeLinecap="round"
    />
    <path
      d="M16 44C16 36 26 36 26 44C26 48 34 48 34 40V26"
      fill="none"
      stroke="#34D399"
      strokeWidth="2.5"
      strokeDasharray="4 5"
      strokeLinecap="round"
    />
    <circle cx="47" cy="16" r="5.5" fill="#E60000" stroke="#FFD000" strokeWidth="1.5" />
    <circle cx="49" cy="14.5" r="1.3" fill="#FFFFFF" />
    <circle cx="20" cy="20" r="5" fill="#EF4444" />
    <path d="M20 15C21 12 24 12 24 14" stroke="#10B981" strokeWidth="2" strokeLinecap="round" fill="none" />
    <circle cx="48" cy="44" r="4" fill="#FFD000" />
  </svg>
);

export const PuzzleGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect x="4" y="4" width="56" height="56" rx="14" fill="#18121E" stroke="#F59E0B" strokeWidth="2.5" />
    <rect x="13" y="13" width="17" height="17" rx="4" fill="#E60000" />
    <rect x="34" y="13" width="17" height="17" rx="4" fill="#FFD000" />
    <rect x="13" y="34" width="17" height="17" rx="4" fill="#10B981" />
    <rect x="34" y="34" width="17" height="17" rx="4" fill="#334155" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="3 2" />
    <circle cx="21.5" cy="21.5" r="3" fill="#FFFFFF" fillOpacity="0.85" />
    <path d="M40 21.5H45M42.5 19V24" stroke="#18181B" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export const LudoGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect x="4" y="4" width="56" height="56" rx="14" fill="#0F172A" stroke="#EF4444" strokeWidth="2.5" />
    <rect x="12" y="12" width="18" height="18" rx="4" fill="#E60000" />
    <rect x="34" y="12" width="18" height="18" rx="4" fill="#10B981" />
    <rect x="12" y="34" width="18" height="18" rx="4" fill="#38BDF8" />
    <rect x="34" y="34" width="18" height="18" rx="4" fill="#FFD000" />
    <rect x="24" y="24" width="16" height="16" rx="4" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2" />
    <circle cx="29" cy="29" r="1.8" fill="#E60000" />
    <circle cx="35" cy="35" r="1.8" fill="#E60000" />
    <circle cx="32" cy="32" r="1.8" fill="#0F172A" />
  </svg>
);

export const ChessGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect x="4" y="4" width="56" height="56" rx="14" fill="#0C1426" stroke="#38BDF8" strokeWidth="2.5" />
    <rect x="13" y="13" width="19" height="19" rx="2" fill="#1E293B" />
    <rect x="32" y="32" width="19" height="19" rx="2" fill="#1E293B" />
    <path d="M32 14V21M28.5 17.5H35.5" stroke="#FFD000" strokeWidth="2.5" strokeLinecap="round" />
    <path
      d="M24 25L32 21L40 25L37 42H27L24 25Z"
      fill="#F8FAFC"
      stroke="#38BDF8"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <rect x="21" y="43" width="22" height="6" rx="2.5" fill="#E60000" />
  </svg>
);

export const RacingGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect x="4" y="4" width="56" height="56" rx="14" fill="#160F24" stroke="#A855F7" strokeWidth="2.5" />
    <path d="M16 52L24 12M48 52L40 12" stroke="#475569" strokeWidth="2" strokeDasharray="5 4" />
    <rect x="24" y="17" width="16" height="30" rx="6" fill="#E60000" stroke="#FFD000" strokeWidth="2" />
    <rect x="27" y="23" width="10" height="7" rx="2" fill="#0F172A" />
    <rect x="20" y="21" width="4" height="7" rx="1.5" fill="#F8FAFC" />
    <rect x="40" y="21" width="4" height="7" rx="1.5" fill="#F8FAFC" />
    <rect x="20" y="37" width="4" height="7" rx="1.5" fill="#F8FAFC" />
    <rect x="40" y="37" width="4" height="7" rx="1.5" fill="#F8FAFC" />
  </svg>
);

export const GameIconBySlug: React.FC<{ slug: GameSlug; className?: string }> = ({
  slug,
  className,
}) => {
  switch (slug) {
    case 'snake':
      return <SnakeGameArt className={className} />;
    case 'puzzle':
      return <PuzzleGameArt className={className} />;
    case 'ludo':
      return <LudoGameArt className={className} />;
    case 'chess':
      return <ChessGameArt className={className} />;
    case 'racing':
      return <RacingGameArt className={className} />;
  }
};
