import React from 'react';
import officialMarketLogoImg from '../../assets/images/marketbd_official_logo.jpg';
import { GameSlug } from '../types';

export const BrandLogoAvatar: React.FC<{
  src?: string;
  className?: string;
  alt?: string;
}> = ({ src, className = 'w-11 h-11', alt = 'Official Brand Logo' }) => (
  <div
    className={`${className} aspect-square relative flex items-center justify-center shrink-0 overflow-hidden rounded-full border-2 border-white/90 shadow-md bg-black`}
  >
    <img
      src={src || officialMarketLogoImg}
      alt={alt}
      className="w-full h-full object-cover rounded-full"
      loading="eager"
      decoding="async"
      onError={(e) => {
        e.currentTarget.onerror = null;
        e.currentTarget.src = officialMarketLogoImg;
      }}
    />
  </div>
);

export const GamesHubEmblem: React.FC<{ className?: string; logoUrl?: string }> = ({
  className = 'w-12 h-12',
  logoUrl,
}) => <BrandLogoAvatar src={logoUrl} className={className} alt="Games Logo" />;

export const LudoGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect x="4" y="4" width="56" height="56" rx="14" fill="#1C1917" stroke="#DC2626" strokeWidth="2.5" />
    <rect x="11" y="11" width="18" height="18" rx="4" fill="#DC2626" />
    <rect x="35" y="11" width="18" height="18" rx="4" fill="#16A34A" />
    <rect x="11" y="35" width="18" height="18" rx="4" fill="#2563EB" />
    <rect x="35" y="35" width="18" height="18" rx="4" fill="#EAB308" />
    <rect x="23" y="23" width="18" height="18" rx="4" fill="#FFFBEB" stroke="#44403C" strokeWidth="2" />
    <circle cx="28.5" cy="28.5" r="2" fill="#DC2626" />
    <circle cx="35.5" cy="35.5" r="2" fill="#DC2626" />
    <circle cx="32" cy="32" r="2" fill="#1C1917" />
  </svg>
);

export const ChessGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect x="4" y="4" width="56" height="56" rx="14" fill="#171717" stroke="#D97706" strokeWidth="2.5" />
    <rect x="12" y="12" width="20" height="20" rx="2" fill="#292524" />
    <rect x="32" y="32" width="20" height="20" rx="2" fill="#292524" />
    <path d="M32 13V20M28.5 16.5H35.5" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
    <path
      d="M23 25L32 21L41 25L37.5 42H26.5L23 25Z"
      fill="#FAFAF9"
      stroke="#D97706"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <rect x="20" y="43" width="24" height="6" rx="2.5" fill="#B45309" />
  </svg>
);

export const RacingGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect x="4" y="4" width="56" height="56" rx="14" fill="#0F172A" stroke="#2563EB" strokeWidth="2.5" />
    <path d="M16 54L24 10M48 54L40 10" stroke="#475569" strokeWidth="2" strokeDasharray="5 4" />
    <rect x="24" y="16" width="16" height="32" rx="6" fill="#2563EB" stroke="#93C5FD" strokeWidth="2" />
    <rect x="27" y="22" width="10" height="8" rx="2" fill="#0F172A" />
    <rect x="20" y="21" width="4" height="7" rx="1.5" fill="#F8FAFC" />
    <rect x="40" y="21" width="4" height="7" rx="1.5" fill="#F8FAFC" />
    <rect x="20" y="37" width="4" height="7" rx="1.5" fill="#F8FAFC" />
    <rect x="40" y="37" width="4" height="7" rx="1.5" fill="#F8FAFC" />
  </svg>
);

export const SnakeGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect x="4" y="4" width="56" height="56" rx="14" fill="#091510" stroke="#10B981" strokeWidth="2.5" />
    <path
      d="M16 44C16 36 26 36 26 44C26 48 34 48 34 40V26C34 20 40 16 46 16"
      fill="none"
      stroke="#10B981"
      strokeWidth="6.5"
      strokeLinecap="round"
    />
    <circle cx="47" cy="16" r="5" fill="#059669" stroke="#A7F3D0" strokeWidth="1.5" />
    <circle cx="49" cy="14.5" r="1.3" fill="#FFFFFF" />
    <circle cx="20" cy="20" r="5" fill="#EF4444" />
    <circle cx="48" cy="44" r="3.5" fill="#FACC15" />
  </svg>
);

export const PuzzleGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect x="4" y="4" width="56" height="56" rx="14" fill="#18181B" stroke="#F59E0B" strokeWidth="2.5" />
    <rect x="13" y="13" width="17" height="17" rx="4" fill="#F59E0B" />
    <rect x="34" y="13" width="17" height="17" rx="4" fill="#0EA5E9" />
    <rect x="13" y="34" width="17" height="17" rx="4" fill="#10B981" />
    <rect x="34" y="34" width="17" height="17" rx="4" fill="#27272A" stroke="#71717A" strokeWidth="1.5" strokeDasharray="3 2" />
    <text x="21.5" y="25" textAnchor="middle" fill="#18181B" fontSize="11" fontWeight="900">1</text>
    <text x="42.5" y="25" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="900">2</text>
    <text x="21.5" y="46" textAnchor="middle" fill="#091510" fontSize="11" fontWeight="900">3</text>
  </svg>
);

export const GameIconBySlug: React.FC<{
  slug: GameSlug;
  className?: string;
  logoUrl?: string;
  showBrandSeal?: boolean;
}> = ({ slug, className = 'w-14 h-14', logoUrl, showBrandSeal = true }) => {
  const art = (() => {
    switch (slug) {
      case 'ludo':
        return <LudoGameArt className="w-full h-full" />;
      case 'chess':
        return <ChessGameArt className="w-full h-full" />;
      case 'racing':
        return <RacingGameArt className="w-full h-full" />;
      case 'snake':
        return <SnakeGameArt className="w-full h-full" />;
      case 'puzzle':
        return <PuzzleGameArt className="w-full h-full" />;
    }
  })();

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {art}
      {showBrandSeal && (
        <div className="absolute -bottom-1 -right-1 w-[38%] h-[38%] min-w-[16px] min-h-[16px] rounded-full overflow-hidden border-[1.5px] border-white bg-black shadow-md">
          <img
            src={logoUrl || officialMarketLogoImg}
            alt="Logo"
            className="w-full h-full object-cover rounded-full"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = officialMarketLogoImg;
            }}
          />
        </div>
      )}
    </div>
  );
};
