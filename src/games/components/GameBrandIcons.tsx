import React from 'react';
import officialMarketLogoImg from '../../assets/images/marketbd_official_logo.jpg';
import { GameSlug } from '../types';

export const BrandLogoAvatar: React.FC<{
  src?: string;
  className?: string;
  alt?: string;
}> = ({ src, className = 'w-11 h-11', alt = 'Official Brand Logo' }) => (
  <div
    className={`${className} aspect-square relative flex items-center justify-center shrink-0 overflow-hidden rounded-full border-2 border-amber-300 shadow-[0_4px_14px_rgba(245,158,11,0.45)] bg-white`}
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
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/30 via-transparent to-transparent"
    />
  </div>
);

export const ViewportBrandSeal: React.FC<{
  src?: string;
  label?: string;
}> = ({ src, label = 'MarketBD' }) => (
  <div
    aria-label="MarketBD Brand Seal"
    className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5 pr-2.5 pl-1 py-1 rounded-full bg-slate-900/90 border border-amber-300/80 shadow-[0_4px_14px_rgba(0,0,0,0.45)]"
  >
    <BrandLogoAvatar src={src} className="w-7 h-7" alt="MarketBD Official Logo" />
    <span className="text-[11px] font-black tracking-tight text-white">
      <span className="text-red-400">M</span>arketBD
    </span>
    {label !== 'MarketBD' && (
      <span className="text-[10px] font-bold text-amber-300">· {label}</span>
    )}
  </div>
);

export const GamesHubEmblem: React.FC<{ className?: string; logoUrl?: string }> = ({
  className = 'w-12 h-12',
  logoUrl,
}) => <BrandLogoAvatar src={logoUrl} className={className} alt="Games Logo" />;

/** Ludo Boss inspired glossy 4-color board + 3D gold dice icon */
export const LudoGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="ludoGoldDie" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#FFF176" />
        <stop offset="45%" stopColor="#FFD600" />
        <stop offset="100%" stopColor="#B45309" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="14" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2.5" />
    {/* 4 Bright Primary Quadrants */}
    <rect x="5" y="5" width="24" height="24" rx="8" fill="#EF1A1A" />
    <rect x="35" y="5" width="24" height="24" rx="8" fill="#009E1B" />
    <rect x="5" y="35" width="24" height="24" rx="8" fill="#126DE0" />
    <rect x="35" y="35" width="24" height="24" rx="8" fill="#F5A600" />
    {/* Crisp White Yard Boxes */}
    <rect x="9" y="9" width="16" height="16" rx="4" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
    <rect x="39" y="9" width="16" height="16" rx="4" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
    <rect x="9" y="39" width="16" height="16" rx="4" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
    <rect x="39" y="39" width="16" height="16" rx="4" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
    {/* Corner Dots */}
    <circle cx="13.5" cy="13.5" r="2.1" fill="#EF1A1A" />
    <circle cx="20.5" cy="20.5" r="2.1" fill="#EF1A1A" />
    <circle cx="50.5" cy="13.5" r="2.1" fill="#009E1B" />
    <circle cx="43.5" cy="20.5" r="2.1" fill="#009E1B" />
    <circle cx="13.5" cy="50.5" r="2.1" fill="#126DE0" />
    <circle cx="50.5" cy="50.5" r="2.1" fill="#F5A600" />
    {/* Center 3D Golden Dice */}
    <rect x="21" y="21" width="22" height="22" rx="6" fill="url(#ludoGoldDie)" stroke="#78350F" strokeWidth="1.6" />
    <ellipse cx="28" cy="25" rx="5.5" ry="2.2" fill="#FFFFFF" opacity="0.55" />
    <circle cx="27" cy="27" r="2" fill="#111827" />
    <circle cx="37" cy="27" r="2" fill="#111827" />
    <circle cx="32" cy="32" r="2" fill="#111827" />
    <circle cx="27" cy="37" r="2" fill="#111827" />
    <circle cx="37" cy="37" r="2" fill="#111827" />
  </svg>
);

export const ChessGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="chessCrown" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#FFF7ED" />
        <stop offset="100%" stopColor="#F59E0B" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="14" fill="#FFF7E6" stroke="#B45309" strokeWidth="2.5" />
    <rect x="10" y="10" width="22" height="22" rx="3" fill="#B45309" />
    <rect x="32" y="32" width="22" height="22" rx="3" fill="#B45309" />
    <path d="M32 12V19M28.5 15.5H35.5" stroke="#D97706" strokeWidth="2.8" strokeLinecap="round" />
    <path
      d="M23 24L32 20L41 24L37.5 42H26.5L23 24Z"
      fill="url(#chessCrown)"
      stroke="#78350F"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <rect x="19" y="43" width="26" height="6.5" rx="3" fill="#D97706" stroke="#78350F" strokeWidth="1.4" />
  </svg>
);

export const RacingGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="raceSky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#0EA5E9" />
        <stop offset="100%" stopColor="#1D4ED8" />
      </linearGradient>
      <linearGradient id="raceCar" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#FF5252" />
        <stop offset="100%" stopColor="#D50000" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#raceSky)" stroke="#FBBF24" strokeWidth="2.5" />
    <path d="M14 56L23 12M50 56L41 12" stroke="#FDE047" strokeWidth="2.5" strokeDasharray="5 4" />
    <rect x="23" y="15" width="18" height="34" rx="7" fill="url(#raceCar)" stroke="#FFFFFF" strokeWidth="2" />
    <rect x="27" y="22" width="10" height="9" rx="2.5" fill="#0F172A" />
    <rect x="19" y="20" width="4" height="8" rx="1.5" fill="#FFE119" />
    <rect x="41" y="20" width="4" height="8" rx="1.5" fill="#FFE119" />
    <rect x="19" y="38" width="4" height="8" rx="1.5" fill="#0F172A" />
    <rect x="41" y="38" width="4" height="8" rx="1.5" fill="#0F172A" />
  </svg>
);

export const SnakeGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="snakeArena" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#34D399" />
        <stop offset="100%" stopColor="#059669" />
      </linearGradient>
      <linearGradient id="cartoonSnakeBody" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#8AF000" />
        <stop offset="60%" stopColor="#3BB800" />
        <stop offset="100%" stopColor="#1B8200" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#snakeArena)" stroke="#FBBF24" strokeWidth="2.5" />
    {/* Glossy curved spotted body */}
    <path
      d="M14 44C14 34 25 34 25 43C25 49 34 49 34 39V26C34 20 39 17 44 17"
      fill="none"
      stroke="#145304"
      strokeWidth="9.5"
      strokeLinecap="round"
    />
    <path
      d="M14 44C14 34 25 34 25 43C25 49 34 49 34 39V26C34 20 39 17 44 17"
      fill="none"
      stroke="url(#cartoonSnakeBody)"
      strokeWidth="7"
      strokeLinecap="round"
    />
    {/* Cute dark green spots along body */}
    <circle cx="19" cy="36" r="1.8" fill="#154D06" />
    <circle cx="29" cy="46" r="1.9" fill="#154D06" />
    <circle cx="34" cy="33" r="1.8" fill="#154D06" />
    {/* Cute rounded cartoon snake head + lime snout */}
    <ellipse cx="46.5" cy="18" rx="8" ry="6.5" fill="#58CF00" stroke="#154D06" strokeWidth="1.2" />
    <ellipse cx="50" cy="19.8" rx="5.5" ry="3.8" fill="#BEF235" />
    {/* Expressive big white eyes & brown irises */}
    <ellipse cx="45" cy="12.5" rx="2.6" ry="3.2" fill="#FFFFFF" stroke="#154D06" strokeWidth="1" />
    <ellipse cx="49" cy="12.5" rx="2.6" ry="3.2" fill="#FFFFFF" stroke="#154D06" strokeWidth="1" />
    <circle cx="45.3" cy="13" r="1.3" fill="#9A3412" />
    <circle cx="49.3" cy="13" r="1.3" fill="#9A3412" />
    {/* Red apple treat */}
    <circle cx="18" cy="18" r="5" fill="#FF1744" stroke="#FFFFFF" strokeWidth="1.2" />
    <ellipse cx="16.5" cy="16.5" rx="1.5" ry="0.9" fill="#FFFFFF" opacity="0.75" />
  </svg>
);

/** Candy Match-3 inspired glossy gem/candy quartet icon */
export const PuzzleGameArt: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="candySky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#7DD3FC" />
        <stop offset="100%" stopColor="#2563EB" />
      </linearGradient>
      <radialGradient id="candyBlue" cx="35%" cy="30%" r="65%">
        <stop offset="0%" stopColor="#93C5FD" />
        <stop offset="45%" stopColor="#0EA5E9" />
        <stop offset="100%" stopColor="#0369A1" />
      </radialGradient>
      <radialGradient id="candyRed" cx="35%" cy="30%" r="65%">
        <stop offset="0%" stopColor="#FCA5A5" />
        <stop offset="45%" stopColor="#EF4444" />
        <stop offset="100%" stopColor="#B91C1C" />
      </radialGradient>
      <radialGradient id="candyYellow" cx="35%" cy="30%" r="65%">
        <stop offset="0%" stopColor="#FEF08A" />
        <stop offset="45%" stopColor="#FACC15" />
        <stop offset="100%" stopColor="#D97706" />
      </radialGradient>
      <radialGradient id="candyGreen" cx="35%" cy="30%" r="65%">
        <stop offset="0%" stopColor="#86EFAC" />
        <stop offset="45%" stopColor="#22C55E" />
        <stop offset="100%" stopColor="#15803D" />
      </radialGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#candySky)" stroke="#F472B6" strokeWidth="2.5" />
    {/* Blue Sphere Bonbon */}
    <circle cx="20" cy="20" r="9.5" fill="url(#candyBlue)" stroke="#FFFFFF" strokeWidth="1.2" />
    <ellipse cx="17" cy="16" rx="3.2" ry="1.8" fill="#FFFFFF" opacity="0.8" />
    {/* Red Jelly Bean */}
    <rect x="35" y="12" width="18" height="14" rx="7" transform="rotate(-14 44 19)" fill="url(#candyRed)" stroke="#FFFFFF" strokeWidth="1.2" />
    <ellipse cx="41" cy="16" rx="4" ry="1.6" transform="rotate(-14 41 16)" fill="#FFFFFF" opacity="0.8" />
    {/* Yellow Teardrop */}
    <path d="M20 34 C25 39 29 44 29 48 C29 53 25 56 20 56 C15 56 11 53 11 48 C11 44 15 39 20 34 Z" fill="url(#candyYellow)" stroke="#FFFFFF" strokeWidth="1.2" />
    <ellipse cx="17.5" cy="44" rx="2.4" ry="1.4" fill="#FFFFFF" opacity="0.85" />
    {/* Green Cushion Jelly */}
    <rect x="35" y="36" width="18" height="18" rx="5.5" fill="url(#candyGreen)" stroke="#FFFFFF" strokeWidth="1.2" />
    <ellipse cx="41" cy="40" rx="4.5" ry="1.7" fill="#FFFFFF" opacity="0.8" />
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
        <div className="absolute -bottom-1 -right-1 w-[40%] h-[40%] min-w-[18px] min-h-[18px] rounded-full overflow-hidden border-[1.5px] border-amber-300 bg-white shadow-md">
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
