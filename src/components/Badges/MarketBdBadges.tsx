import React, { useId } from 'react';
import type { Product, Seller } from '../../types';

export type MarketBdBadgeType = 'elite' | 'spotlight' | 'top_rank' | 'trusted';

export interface MarketBdBadgeDefinition {
  type: MarketBdBadgeType;
  label: string;
  labelBn: string;
  shortDesc: string;
  shortDescBn: string;
  svgAssetPath: string;
  artworkAssetPath: string;
  androidDrawable: string;
  accentColor: string;
  textColorClass: string;
  surfaceTintClass: string;
}

export const BADGE_ORDER: readonly MarketBdBadgeType[] = [
  'elite',
  'spotlight',
  'top_rank',
  'trusted',
] as const;

export const BADGE_DEFINITIONS: Record<MarketBdBadgeType, MarketBdBadgeDefinition> = {
  elite: {
    type: 'elite',
    label: 'ELITE',
    labelBn: 'এলিট',
    shortDesc: 'Luxury gold diamond featured listing',
    shortDescBn: 'গোল্ড ডায়মন্ড প্রিমিয়াম বিজ্ঞাপন',
    svgAssetPath: '/assets/badges/elite.svg',
    artworkAssetPath: '/assets/badges/elite-artwork.jpg',
    androidDrawable: 'badge_elite',
    accentColor: '#C98E23',
    textColorClass: 'text-[#8A5A0A] dark:text-[#F6D678]',
    surfaceTintClass:
      'bg-[#FEF6DF]/90 dark:bg-[#2B1F09]/85 border-[#D7A132]/45 dark:border-[#E5B84B]/40',
  },
  spotlight: {
    type: 'spotlight',
    label: 'SPOTLIGHT',
    labelBn: 'স্পটলাইট',
    shortDesc: 'Royal blue star award medallion',
    shortDescBn: 'রয়্যাল ব্লু স্টার অ্যাওয়ার্ড মেডাল',
    svgAssetPath: '/assets/badges/spotlight.svg',
    artworkAssetPath: '/assets/badges/spotlight-artwork.jpg',
    androidDrawable: 'badge_spotlight',
    accentColor: '#1D4ED8',
    textColorClass: 'text-[#1E3A8A] dark:text-[#93C5FD]',
    surfaceTintClass:
      'bg-[#EFF5FF]/90 dark:bg-[#0D1F4B]/85 border-[#3B82F6]/40 dark:border-[#60A5FA]/35',
  },
  top_rank: {
    type: 'top_rank',
    label: 'TOP RANK',
    labelBn: 'টপ র‍্যাংক',
    shortDesc: 'Emerald ranking arrow medal',
    shortDescBn: 'এমেরাল্ড র‍্যাংকিং অ্যারো মেডাল',
    svgAssetPath: '/assets/badges/top-rank.svg',
    artworkAssetPath: '/assets/badges/top-rank-artwork.jpg',
    androidDrawable: 'badge_top_rank',
    accentColor: '#059669',
    textColorClass: 'text-[#065F46] dark:text-[#6EE7B7]',
    surfaceTintClass:
      'bg-[#ECFDF5]/90 dark:bg-[#062C22]/85 border-[#10B981]/40 dark:border-[#34D399]/35',
  },
  trusted: {
    type: 'trusted',
    label: 'TRUSTED',
    labelBn: 'ট্রাস্টেড',
    shortDesc: 'Royal blue verified security shield',
    shortDescBn: 'রয়্যাল ব্লু ভেরিফায়েড সিকিউরিটি শিল্ড',
    svgAssetPath: '/assets/badges/trusted.svg',
    artworkAssetPath: '/assets/badges/trusted-artwork.jpg',
    androidDrawable: 'badge_trusted',
    accentColor: '#153CA3',
    textColorClass: 'text-[#17337C] dark:text-[#BFDBFE]',
    surfaceTintClass:
      'bg-[#EFF4FF]/90 dark:bg-[#0E1E4A]/85 border-[#2563EB]/38 dark:border-[#60A5FA]/38',
  },
};

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

interface MarketBdBadgeIconProps {
  type: MarketBdBadgeType;
  size?: number;
  className?: string;
  title?: string;
}

/**
 * Custom scalable 3D SVG vector artwork for all four official MarketBD badges.
 * Uses instance-unique SVG gradient/filter IDs so multiple badges render cleanly
 * on the same screen at 24px, 32px, 48px, and larger sizes.
 */
export const MarketBdBadgeIcon: React.FC<MarketBdBadgeIconProps> = ({
  type,
  size = 24,
  className = '',
  title,
}) => {
  const uid = sanitizeId(useId());
  const def = BADGE_DEFINITIONS[type];
  const label = title || `${def.label} badge`;

  if (type === 'elite') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 120 120"
        width={size}
        height={size}
        className={`shrink-0 inline-block ${className}`}
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient id={`eo-${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#FFF2B8" />
            <stop offset="22%" stopColor="#F0C75E" />
            <stop offset="52%" stopColor="#C98E23" />
            <stop offset="78%" stopColor="#F4CF68" />
            <stop offset="100%" stopColor="#8A550A" />
          </linearGradient>
          <linearGradient id={`ebt-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFF7CE" />
            <stop offset="55%" stopColor="#E5B648" />
            <stop offset="100%" stopColor="#A86E14" />
          </linearGradient>
          <linearGradient id={`ebb-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#9A6211" />
            <stop offset="48%" stopColor="#D7A132" />
            <stop offset="100%" stopColor="#F8DC82" />
          </linearGradient>
          <linearGradient id={`ech-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#6E4106" />
            <stop offset="50%" stopColor="#A46B13" />
            <stop offset="100%" stopColor="#4B2B03" />
          </linearGradient>
          <radialGradient id={`egg-${uid}`} cx="48%" cy="46%" r="54%">
            <stop offset="0%" stopColor="#FFFCE4" />
            <stop offset="30%" stopColor="#F8D68D" />
            <stop offset="68%" stopColor="#C97F22" />
            <stop offset="100%" stopColor="#783A06" />
          </radialGradient>
          <linearGradient id={`efb-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="65%" stopColor="#FCE5AD" />
            <stop offset="100%" stopColor="#E6AD4D" />
          </linearGradient>
          <linearGradient id={`efw-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F5CA72" />
            <stop offset="100%" stopColor="#B86B17" />
          </linearGradient>
          <linearGradient id={`efd-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#CF8324" />
            <stop offset="100%" stopColor="#733705" />
          </linearGradient>
          <linearGradient id={`esp-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <filter id={`esh-${uid}`} x="-12%" y="-12%" width="124%" height="128%">
            <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#5B3502" floodOpacity="0.32" />
          </filter>
        </defs>
        <g filter={`url(#esh-${uid})`}>
          <path
            d="M56.2 8.2 Q60 4.5 63.8 8.2 L111.8 56.2 Q115.5 60 111.8 63.8 L63.8 111.8 Q60 115.5 56.2 111.8 L8.2 63.8 Q4.5 60 8.2 56.2 Z"
            fill={`url(#eo-${uid})`}
            stroke="#6D4107"
            strokeWidth="1.6"
          />
          <polygon points="60,8 112,60 95,60 60,25" fill={`url(#ebt-${uid})`} opacity="0.92" />
          <polygon points="60,8 60,25 25,60 8,60" fill="#FFF0AE" opacity="0.65" />
          <polygon points="60,112 8,60 25,60 60,95" fill={`url(#ebb-${uid})`} opacity="0.88" />
          <polygon points="60,112 60,95 95,60 112,60" fill="#A66D13" opacity="0.72" />
          <path
            d="M52 21 L21 52 L14.5 58.5 M68 21 L99 52 L105.5 58.5 M52 99 L21 68 L14.5 61.5 M68 99 L99 68 L105.5 61.5"
            fill="none"
            stroke={`url(#ech-${uid})`}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M52.5 16.5 L16.5 52.5 M67.5 16.5 L103.5 52.5 M52.5 103.5 L16.5 67.5 M67.5 103.5 L103.5 67.5"
            fill="none"
            stroke="#FFF4C2"
            strokeWidth="1.35"
            strokeLinecap="round"
            opacity="0.85"
          />
          <path d="M60 10 L54 17 L54 27 L60 24 L66 27 L66 17 Z" fill={`url(#ebt-${uid})`} stroke="#7A4909" strokeWidth="0.9" />
          <path d="M60 110 L54 103 L54 93 L60 96 L66 93 L66 103 Z" fill={`url(#ebb-${uid})`} stroke="#683D06" strokeWidth="0.9" />
          <path d="M10 60 L17 54 L27 54 L24 60 L27 66 L17 66 Z" fill={`url(#ebt-${uid})`} stroke="#7A4909" strokeWidth="0.9" />
          <path d="M110 60 L103 54 L93 54 L96 60 L93 66 L103 66 Z" fill={`url(#ebb-${uid})`} stroke="#683D06" strokeWidth="0.9" />
          <polygon points="60,24.5 95.5,60 60,95.5 24.5,60" fill="#5E3304" stroke="#F8DA80" strokeWidth="1.2" />
          <polygon points="60,27 93,60 60,93 27,60" fill={`url(#egg-${uid})`} />
          <polygon points="60,27 72,41 60,46" fill={`url(#efb-${uid})`} />
          <polygon points="60,27 60,46 48,41" fill={`url(#efw-${uid})`} />
          <polygon points="60,27 48,41 43,43" fill="#FFF7D4" />
          <polygon points="60,27 72,41 77,43" fill="#D58A28" />
          <polygon points="93,60 79,48 74,60" fill="#FFF3C2" />
          <polygon points="93,60 74,60 79,72" fill={`url(#efd-${uid})`} />
          <polygon points="93,60 77,43 79,48" fill="#E8A944" />
          <polygon points="93,60 79,72 77,77" fill="#A1560F" />
          <polygon points="60,93 72,79 60,74" fill={`url(#efw-${uid})`} />
          <polygon points="60,93 60,74 48,79" fill={`url(#efd-${uid})`} />
          <polygon points="60,93 77,77 72,79" fill="#F2C264" />
          <polygon points="60,93 48,79 43,77" fill="#8D4908" />
          <polygon points="27,60 41,72 46,60" fill={`url(#efw-${uid})`} />
          <polygon points="27,60 46,60 41,48" fill={`url(#efb-${uid})`} />
          <polygon points="27,60 43,77 41,72" fill="#B56A15" />
          <polygon points="27,60 41,48 43,43" fill="#D98E2C" />
          <polygon points="43,43 48,41 46,60 41,48" fill="#FFFCE6" />
          <polygon points="77,43 79,48 74,60 72,41" fill="#E8A741" />
          <polygon points="77,77 72,79 74,60 79,72" fill="#A95F14" />
          <polygon points="43,77 41,72 46,60 48,79" fill="#D89232" />
          <polygon points="60,46 65,55 60,60" fill="#FFF9DA" />
          <polygon points="60,46 60,60 55,55" fill="#D98D2A" />
          <polygon points="74,60 65,55 60,60" fill="#C9791D" />
          <polygon points="74,60 60,60 65,65" fill="#FFF0BA" />
          <polygon points="60,74 65,65 60,60" fill="#B86B15" />
          <polygon points="60,74 60,60 55,65" fill="#FAD988" />
          <polygon points="46,60 55,65 60,60" fill="#FBE6A4" />
          <polygon points="46,60 60,60 55,55" fill="#CE8122" />
          <polygon points="48,41 60,46 55,55" fill="#FFFAE0" />
          <polygon points="72,41 65,55 60,46" fill="#F3C56B" />
          <polygon points="79,48 74,60 65,55" fill="#FFF3C6" />
          <polygon points="79,72 65,65 74,60" fill="#E4A13C" />
          <polygon points="72,79 60,74 65,65" fill="#F8D785" />
          <polygon points="48,79 55,65 60,74" fill="#C67B20" />
          <polygon points="41,72 46,60 55,65" fill="#E49F3B" />
          <polygon points="41,48 55,55 46,60" fill="#F5CB72" />
          <polygon points="60,27 93,60 60,93 27,60" fill="none" stroke="#6F3905" strokeWidth="1" />
          <polygon points="60,27 72,41 60,46 48,41" fill={`url(#esp-${uid})`} opacity="0.55" />
          <circle cx="60" cy="60" r="1.4" fill="#FFFFFF" opacity="0.95" />
          <path d="M60 11 L61 15 L65 16 L61 17 L60 21 L59 17 L55 16 L59 15 Z" fill="#FFFFFF" opacity="0.9" />
        </g>
      </svg>
    );
  }

  if (type === 'spotlight') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 120 120"
        width={size}
        height={size}
        className={`shrink-0 inline-block ${className}`}
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient id={`ssr-${uid}`} x1="12%" y1="8%" x2="88%" y2="92%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="28%" stopColor="#CBD5E1" />
            <stop offset="56%" stopColor="#64748B" />
            <stop offset="80%" stopColor="#E2E8F0" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
          <linearGradient id={`sbr-${uid}`} x1="18%" y1="12%" x2="82%" y2="88%">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="32%" stopColor="#2563EB" />
            <stop offset="68%" stopColor="#1E3A8A" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
          <radialGradient id={`scf-${uid}`} cx="44%" cy="38%" r="60%">
            <stop offset="0%" stopColor="#2557D6" />
            <stop offset="55%" stopColor="#0E2E87" />
            <stop offset="100%" stopColor="#071950" />
          </radialGradient>
          <linearGradient id={`srl-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#0B256B" />
          </linearGradient>
          <linearGradient id={`srr-${uid}`} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1D4ED8" />
            <stop offset="100%" stopColor="#091D54" />
          </linearGradient>
          <linearGradient id={`ssl-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#DBEAFE" />
          </linearGradient>
          <linearGradient id={`sss-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#B8C7DB" />
            <stop offset="100%" stopColor="#6E829E" />
          </linearGradient>
          <linearGradient id={`sla-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#93C5FD" />
            <stop offset="55%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#1E40AF" />
          </linearGradient>
          <filter id={`ssh-${uid}`} x="-12%" y="-10%" width="124%" height="126%">
            <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#06143D" floodOpacity="0.36" />
          </filter>
        </defs>
        <g filter={`url(#ssh-${uid})`}>
          <polygon points="34,76 50,86 38,113 30,101 16,102" fill={`url(#srl-${uid})`} stroke="#061540" strokeWidth="1" />
          <polygon points="38,79 44,82 32,107 28,101" fill="#071847" opacity="0.88" />
          <polygon points="30,78 35,80 23,102 19,102" fill="#071847" opacity="0.72" />
          <polygon points="86,76 70,86 82,113 90,101 104,102" fill={`url(#srr-${uid})`} stroke="#061540" strokeWidth="1" />
          <polygon points="82,79 76,82 88,107 92,101" fill="#071847" opacity="0.88" />
          <polygon points="90,78 85,80 97,102 101,102" fill="#071847" opacity="0.72" />
          <circle cx="60" cy="52" r="46" fill={`url(#ssr-${uid})`} stroke="#334155" strokeWidth="1.3" />
          <circle cx="60" cy="52" r="41" fill={`url(#sbr-${uid})`} stroke="#0C2466" strokeWidth="1.2" />
          <circle cx="60" cy="52" r="36.5" fill={`url(#ssr-${uid})`} stroke="#1E3A8A" strokeWidth="1" />
          <polygon points="60,13.5 64.5,17 60,19.5 55.5,17" fill="#FFFFFF" opacity="0.9" />
          <polygon points="60,90.5 64.5,87 60,84.5 55.5,87" fill="#E2E8F0" opacity="0.8" />
          <polygon points="21.5,52 25,47.5 27.5,52 25,56.5" fill="#F8FAFC" opacity="0.85" />
          <polygon points="98.5,52 95,47.5 92.5,52 95,56.5" fill="#CBD5E1" opacity="0.8" />
          <circle cx="60" cy="52" r="32.5" fill={`url(#scf-${uid})`} stroke="#60A5FA" strokeWidth="0.9" strokeOpacity="0.65" />
          <g fill={`url(#sla-${uid})`} opacity="0.9">
            <path d="M40 72 Q35 66 37 60 Q41 65 40 72 Z" />
            <path d="M36 65 Q30 60 32 53 Q37 59 36 65 Z" />
            <path d="M34 57 Q28 52 30 45 Q36 51 34 57 Z" />
            <path d="M34 48 Q29 42 32 36 Q37 42 34 48 Z" />
            <path d="M38 39 Q34 33 38 28 Q42 34 38 39 Z" />
            <path d="M45 31 Q42 26 48 23 Q50 28 45 31 Z" />
            <path d="M80 72 Q85 66 83 60 Q79 65 80 72 Z" />
            <path d="M84 65 Q90 60 88 53 Q83 59 84 65 Z" />
            <path d="M86 57 Q92 52 90 45 Q84 51 86 57 Z" />
            <path d="M86 48 Q91 42 88 36 Q83 42 86 48 Z" />
            <path d="M82 39 Q86 33 82 28 Q78 34 82 39 Z" />
            <path d="M75 31 Q78 26 72 23 Q70 28 75 31 Z" />
            <path d="M46 74 Q60 79 74 74" fill="none" stroke="#93C5FD" strokeWidth="1.2" strokeLinecap="round" />
          </g>
          <polygon
            points="60,23.5 67.2,42 87,43.2 71.8,56.2 76.7,75.4 60,64.8 43.3,75.4 48.2,56.2 33,43.2 52.8,42"
            fill="#0A236B"
            stroke="#081A52"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <polygon points="60,25.5 60,52 53.5,43.1" fill={`url(#sss-${uid})`} />
          <polygon points="60,25.5 66.5,43.1 60,52" fill={`url(#ssl-${uid})`} />
          <polygon points="85.2,43.8 66.5,43.1 60,52" fill={`url(#sss-${uid})`} />
          <polygon points="85.2,43.8 60,52 70.5,55.4" fill={`url(#ssl-${uid})`} />
          <polygon points="75.6,73.5 70.5,55.4 60,52" fill={`url(#sss-${uid})`} />
          <polygon points="75.6,73.5 60,52 60,63" fill={`url(#ssl-${uid})`} />
          <polygon points="44.4,73.5 60,63 60,52" fill={`url(#sss-${uid})`} />
          <polygon points="44.4,73.5 60,52 49.5,55.4" fill={`url(#ssl-${uid})`} />
          <polygon points="34.8,43.8 49.5,55.4 60,52" fill={`url(#sss-${uid})`} />
          <polygon points="34.8,43.8 60,52 53.5,43.1" fill={`url(#ssl-${uid})`} />
          <polygon
            points="60,25.5 66.5,43.1 85.2,43.8 70.5,55.4 75.6,73.5 60,63 44.4,73.5 49.5,55.4 34.8,43.8 53.5,43.1"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="0.6"
            strokeLinejoin="round"
            opacity="0.85"
          />
          <path d="M26 30 A42 42 0 0 1 94 30" fill="none" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.55" />
        </g>
      </svg>
    );
  }

  if (type === 'top_rank') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 120 120"
        width={size}
        height={size}
        className={`shrink-0 inline-block ${className}`}
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient id={`reo-${uid}`} x1="12%" y1="10%" x2="88%" y2="90%">
            <stop offset="0%" stopColor="#34D399" />
            <stop offset="30%" stopColor="#059669" />
            <stop offset="72%" stopColor="#065F46" />
            <stop offset="100%" stopColor="#022C22" />
          </linearGradient>
          <linearGradient id={`rga-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FEF3C7" />
            <stop offset="48%" stopColor="#D4AF5A" />
            <stop offset="100%" stopColor="#8C6A22" />
          </linearGradient>
          <linearGradient id={`rsr-${uid}`} x1="10%" y1="10%" x2="90%" y2="90%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="45%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
          <radialGradient id={`rco-${uid}`} cx="44%" cy="38%" r="58%">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="52%" stopColor="#047857" />
            <stop offset="100%" stopColor="#023A29" />
          </radialGradient>
          <linearGradient id={`ral-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#E2E8F0" />
          </linearGradient>
          <linearGradient id={`rar-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#D1FAE5" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>
          <filter id={`rsh-${uid}`} x="-12%" y="-12%" width="124%" height="128%">
            <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#022C22" floodOpacity="0.34" />
          </filter>
        </defs>
        <g filter={`url(#rsh-${uid})`}>
          <g fill={`url(#reo-${uid})`} stroke="#022C22" strokeWidth="1">
            <circle cx="60" cy="18" r="10.5" />
            <circle cx="76.1" cy="21.2" r="10.5" />
            <circle cx="89.7" cy="30.3" r="10.5" />
            <circle cx="98.8" cy="43.9" r="10.5" />
            <circle cx="102" cy="60" r="10.5" />
            <circle cx="98.8" cy="76.1" r="10.5" />
            <circle cx="89.7" cy="89.7" r="10.5" />
            <circle cx="76.1" cy="98.8" r="10.5" />
            <circle cx="60" cy="102" r="10.5" />
            <circle cx="43.9" cy="98.8" r="10.5" />
            <circle cx="30.3" cy="89.7" r="10.5" />
            <circle cx="21.2" cy="76.1" r="10.5" />
            <circle cx="18" cy="60" r="10.5" />
            <circle cx="21.2" cy="43.9" r="10.5" />
            <circle cx="30.3" cy="30.3" r="10.5" />
            <circle cx="43.9" cy="21.2" r="10.5" />
          </g>
          <circle cx="60" cy="60" r="46.5" fill={`url(#reo-${uid})`} />
          <g fill={`url(#rga-${uid})`} stroke="#064E3B" strokeWidth="0.6">
            <circle cx="60" cy="16" r="5.4" />
            <circle cx="91.1" cy="28.9" r="5.4" />
            <circle cx="104" cy="60" r="5.4" />
            <circle cx="91.1" cy="91.1" r="5.4" />
            <circle cx="60" cy="104" r="5.4" />
            <circle cx="28.9" cy="91.1" r="5.4" />
            <circle cx="16" cy="60" r="5.4" />
            <circle cx="28.9" cy="28.9" r="5.4" />
            <rect x="57.6" y="9.5" width="4.8" height="9" rx="1" />
            <rect x="57.6" y="101.5" width="4.8" height="9" rx="1" />
            <rect x="9.5" y="57.6" width="9" height="4.8" rx="1" />
            <rect x="101.5" y="57.6" width="9" height="4.8" rx="1" />
          </g>
          <circle cx="60" cy="60" r="39.5" fill={`url(#rsr-${uid})`} stroke="#064E3B" strokeWidth="1.2" />
          <circle cx="60" cy="60" r="36.2" fill="#065F46" />
          <circle cx="60" cy="60" r="34.2" fill={`url(#rsr-${uid})`} opacity="0.9" />
          <circle cx="60" cy="60" r="32" fill={`url(#rco-${uid})`} stroke="#022C22" strokeWidth="0.9" />
          <path
            d="M60 32 L68 38 L82 38 L82 52 L88 60 L82 68 L82 82 L68 82 L60 88 L52 82 L38 82 L38 68 L32 60 L38 52 L38 38 L52 38 Z"
            fill="none"
            stroke="#6EE7B7"
            strokeWidth="0.9"
            strokeOpacity="0.55"
          />
          <polygon points="60,86.2 63,89.2 60,92.2 57,89.2" fill="#A7F3D0" stroke="#064E3B" strokeWidth="0.5" />
          <polygon points="29.5,60 32.5,57 35.5,60 32.5,63" fill="#A7F3D0" stroke="#064E3B" strokeWidth="0.5" />
          <polygon points="84.5,60 87.5,57 90.5,60 87.5,63" fill="#A7F3D0" stroke="#064E3B" strokeWidth="0.5" />
          <path
            d="M60 35.5 L81 60.5 L68.5 60.5 L68.5 84.5 L60 79 L51.5 84.5 L51.5 60.5 L39 60.5 Z"
            fill="#022C22"
            transform="translate(0, 1.5)"
            opacity="0.6"
          />
          <path
            d="M60 35.5 L81 60.5 L68.5 60.5 L68.5 84.5 L60 79 L51.5 84.5 L51.5 60.5 L39 60.5 Z"
            fill="#FFFFFF"
            stroke="#064E3B"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M60 39 L60 75.5 L53.8 79.8 L53.8 58 L44 58 Z" fill={`url(#ral-${uid})`} />
          <path d="M60 39 L76 58 L66.2 58 L66.2 79.8 L60 75.5 Z" fill={`url(#rar-${uid})`} />
          <line x1="60" y1="39" x2="60" y2="75.5" stroke="#FFFFFF" strokeWidth="0.8" opacity="0.9" />
          <path d="M35 39 A34 34 0 0 1 85 39" fill="none" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" opacity="0.45" />
        </g>
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 120 120"
      width={size}
      height={size}
      className={`shrink-0 inline-block ${className}`}
      role="img"
      aria-label={label}
    >
      <defs>
        <linearGradient id={`tmr-${uid}`} x1="12%" y1="6%" x2="88%" y2="94%">
          <stop offset="0%" stopColor="#EBF4FC" />
          <stop offset="24%" stopColor="#A6C4E0" />
          <stop offset="52%" stopColor="#537AA1" />
          <stop offset="78%" stopColor="#B8D2EA" />
          <stop offset="100%" stopColor="#1E3A5C" />
        </linearGradient>
        <linearGradient id={`tmg-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#122B5C" />
          <stop offset="50%" stopColor="#27519E" />
          <stop offset="100%" stopColor="#09183B" />
        </linearGradient>
        <linearGradient id={`tbb-${uid}`} x1="25%" y1="8%" x2="78%" y2="92%">
          <stop offset="0%" stopColor="#2D67E8" />
          <stop offset="46%" stopColor="#153CA3" />
          <stop offset="100%" stopColor="#0A1E5F" />
        </linearGradient>
        <linearGradient id={`tbs-${uid}`} x1="0%" y1="0%" x2="100%" y2="85%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
          <stop offset="48%" stopColor="#93C5FD" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`tcf-${uid}`} x1="18%" y1="15%" x2="82%" y2="88%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#F1F5F9" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </linearGradient>
        <filter id={`tss-${uid}`} x="-12%" y="-10%" width="124%" height="126%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#0A1E52" floodOpacity="0.35" />
        </filter>
        <filter id={`tcs-${uid}`} x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2" floodColor="#06123B" floodOpacity="0.5" />
        </filter>
      </defs>
      <g filter={`url(#tss-${uid})`}>
        <path
          d="M60 7 L102 22 C102 64 90 92 60 113 C30 92 18 64 18 22 Z"
          fill={`url(#tmr-${uid})`}
          stroke="#1B3252"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M60 7 L18 22 C18 64 30 92 60 113 L60 106.5 C34.5 87.8 24.2 61.5 24.2 26.8 L60 14.2 Z"
          fill="#FFFFFF"
          opacity="0.28"
        />
        <path
          d="M60 14 L95.5 26.8 C95.5 61.8 85 87.2 60 105.5 C35 87.2 24.5 61.8 24.5 26.8 Z"
          fill={`url(#tmg-${uid})`}
        />
        <path
          d="M60 16.8 L92.6 28.6 C92.4 61 82.6 85.2 60 102.2 C37.4 85.2 27.6 61 27.4 28.6 Z"
          fill={`url(#tbb-${uid})`}
          stroke="#3B82F6"
          strokeWidth="0.9"
          strokeOpacity="0.55"
        />
        <path
          d="M60 17.8 L28.6 29.2 C28.8 54 34 72 46 86 C42 62 46 38 60 22 Z"
          fill={`url(#tbs-${uid})`}
        />
        <path d="M23 24 L59 11" fill="none" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" opacity="0.72" />
        <path
          d="M38.5 59.5 L53 74.5 L83.5 41"
          fill="none"
          stroke={`url(#tcf-${uid})`}
          strokeWidth="13"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter={`url(#tcs-${uid})`}
        />
        <path
          d="M38.5 58.2 L53 73 L83.5 39.8"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.88"
        />
      </g>
    </svg>
  );
};

interface MarketBdBadgeProps {
  type: MarketBdBadgeType;
  size?: 'sm' | 'md' | 'lg';
  language?: 'bn' | 'en';
  variant?: 'inline' | 'soft';
  className?: string;
}

/**
 * Displays the official 3D SVG icon immediately beside its badge name.
 */
export const MarketBdBadge: React.FC<MarketBdBadgeProps> = ({
  type,
  size = 'md',
  language = 'en',
  variant = 'inline',
  className = '',
}) => {
  const def = BADGE_DEFINITIONS[type];
  const iconSize = size === 'sm' ? 24 : size === 'lg' ? 36 : 28;
  const textClass =
    size === 'sm'
      ? 'text-[11px] tracking-[0.06em]'
      : size === 'lg'
        ? 'text-sm tracking-[0.08em]'
        : 'text-xs tracking-[0.07em]';

  const label = language === 'bn' ? def.labelBn : def.label;

  return (
    <span
      data-testid={`marketbd-badge-${type}`}
      className={`inline-flex items-center gap-1.5 font-extrabold whitespace-nowrap select-none ${
        variant === 'soft'
          ? `pl-1 pr-2.5 py-0.5 rounded-lg border ${def.surfaceTintClass}`
          : ''
      } ${def.textColorClass} ${textClass} ${className}`}
      title={`${def.label} — ${language === 'bn' ? def.shortDescBn : def.shortDesc}`}
    >
      <MarketBdBadgeIcon type={type} size={iconSize} title={label} />
      <span>{label}</span>
    </span>
  );
};

/**
 * Resolves listing-level promotional badges (ELITE, SPOTLIGHT, TOP RANK).
 */
export function resolveListingBadges(product: Partial<Product> | null | undefined): MarketBdBadgeType[] {
  if (!product) return [];
  const badges: MarketBdBadgeType[] = [];
  const sellerBadgeText = String(product.seller?.badge || '').toLowerCase();

  if (
    product.isFeatured === true ||
    product.adType === 'featured' ||
    /\b(gold|platinum|elite|diamond)\b/.test(sellerBadgeText)
  ) {
    badges.push('elite');
  }

  if (
    product.isFlashSale === true ||
    product.isUrgent === true ||
    product.adType === 'urgent' ||
    /\b(spotlight|promoted|boost|super)\b/.test(sellerBadgeText)
  ) {
    badges.push('spotlight');
  }

  if (
    product.adType === 'top_ad' ||
    /\btop\s*(rated|rank)\b/.test(sellerBadgeText)
  ) {
    badges.push('top_rank');
  }

  return badges;
}

/**
 * Resolves seller-level verification badge (TRUSTED).
 */
export function resolveSellerTrusted(seller: Partial<Seller> | null | undefined): boolean {
  if (!seller) return false;
  if (seller.isVerified === true) return true;
  const badgeText = String(seller.badge || '').toLowerCase();
  return /\b(verified|trusted)\b/.test(badgeText);
}

/**
 * Resolves all applicable unique MarketBD badges in canonical display order.
 */
export function resolveAdBadges(product: Partial<Product> | null | undefined): MarketBdBadgeType[] {
  if (!product) return [];
  const list = resolveListingBadges(product);
  if (resolveSellerTrusted(product.seller)) {
    list.push('trusted');
  }
  return BADGE_ORDER.filter(b => list.includes(b));
}
