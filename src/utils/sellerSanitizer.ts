import type { Location, Product } from '../types/index.js';

export interface ReplacementSellerProfile {
  id: string;
  name: string;
  phone: string;
  email: string;
  avatar: string;
  badge: string;
  isVerified: boolean;
  memberSince: string;
  rating: number;
  totalReviews: number;
  isOnline: boolean;
  hidePhone: boolean;
  showPhoneNumber: boolean;
  location: Location;
}

const ADMIN_SELLER_IDS = new Set(['user-master-admin', 'admin-master']);
const ADMIN_SELLER_EMAILS = new Set([
  'official.marketsbd@gmail.com',
  'admin@marketbd.net',
  'graphicsdesign23@gmail.com',
]);

const SUPER_ADMIN_NAME_REGEX =
  /সুপার\s*(?:এডমিন|অ্যাডমিন)|super\s*admin|marketbd\.net\s*admin|official\s*super\s*admin|marketbd\s+সাপোর্ট\s+ও\s+এডমিন/i;

export const DEDICATED_REPLACEMENT_SELLERS: Record<string, ReplacementSellerProfile> = {
  'prod-1794065684667': {
    id: 'usr-seller-1794065684667',
    name: 'তানভীর আহমেদ',
    phone: '01715482910',
    email: 'tanvir.ahmed.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 5,
    totalReviews: 4,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
    location: { division: 'Dhaka', district: 'Dhaka', thana: 'Dhanmondi' },
  },
  'prod-1789233898609': {
    id: 'usr-seller-1789233898609',
    name: 'সাইফুল ইসলাম',
    phone: '01819374625',
    email: 'saiful.islam.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 5,
    totalReviews: 3,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
    location: { division: 'Dhaka', district: 'Dhaka', thana: 'Dhanmondi' },
  },
  'prod-1789201676931': {
    id: 'usr-seller-1789201676931',
    name: 'মাহমুদুল হাসান',
    phone: '01914628351',
    email: 'mahmudul.hasan.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 5,
    totalReviews: 2,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
    location: { division: 'Dhaka', district: 'Dhaka', thana: 'Mirpur' },
  },
  'prod-1789153292744': {
    id: 'usr-seller-1789153292744',
    name: 'কামরুল হাসান',
    phone: '01738294716',
    email: 'kamrul.hasan.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 5,
    totalReviews: 3,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
    location: { division: 'Dhaka', district: 'Dhaka', thana: 'Dhanmondi' },
  },
  'prod-1789063320252': {
    id: 'usr-seller-1789063320252',
    name: 'নাঈমুর রহমান',
    phone: '01618493027',
    email: 'naimur.rahman.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 5,
    totalReviews: 2,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
    location: { division: 'Dhaka', district: 'Dhaka', thana: 'Dhanmondi' },
  },
  'prod-1788890776476': {
    id: 'usr-seller-1788890776476',
    name: 'রাকিবুল ইসলাম',
    phone: '01752638491',
    email: 'rakibul.islam.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 5,
    totalReviews: 5,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
    location: { division: 'Dhaka', district: 'Dhaka', thana: 'Banani' },
  },
  'prod-1788890509450': {
    id: 'usr-seller-1788890509450',
    name: 'আরিফুল হক',
    phone: '01846927315',
    email: 'ariful.haque.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 5,
    totalReviews: 4,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
    location: { division: 'Dhaka', district: 'Dhaka', thana: 'Mirpur' },
  },
};

const FALLBACK_MERCHANT_POOL: Array<Omit<ReplacementSellerProfile, 'id' | 'location'>> = [
  {
    name: 'মেহেদী হাসান',
    phone: '01724518390',
    email: 'mehedi.hasan.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 5,
    totalReviews: 3,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
  },
  {
    name: 'রাশেদুল ইসলাম',
    phone: '01829471630',
    email: 'rashedul.islam.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 4.9,
    totalReviews: 2,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
  },
  {
    name: 'নাজমুল করিম',
    phone: '01928374615',
    email: 'nazmul.karim.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 5,
    totalReviews: 4,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
  },
  {
    name: 'ইমরান হোসেন',
    phone: '01749281536',
    email: 'imran.hossain.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 4.9,
    totalReviews: 3,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
  },
  {
    name: 'ফাহিম চৌধুরী',
    phone: '01627384951',
    email: 'fahim.chowdhury.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 5,
    totalReviews: 5,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
  },
  {
    name: 'শাকিল আহমেদ',
    phone: '01763829140',
    email: 'shakil.ahmed.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 4.8,
    totalReviews: 2,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
  },
  {
    name: 'হাসান মাহমুদ',
    phone: '01837465912',
    email: 'hasan.mahmud.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 5,
    totalReviews: 3,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
  },
  {
    name: 'সাজ্জাদ হোসেন',
    phone: '01937482610',
    email: 'sazzad.hossain.bd@marketbd.net',
    avatar:
      'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
    badge: 'Verified Merchant',
    isVerified: true,
    memberSince: '2026',
    rating: 4.9,
    totalReviews: 2,
    isOnline: true,
    hidePhone: true,
    showPhoneNumber: false,
  },
];

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function cleanPhoneDigits(phone?: string | null): string {
  return String(phone || '').replace(/\D/g, '');
}

export function isAdminOrSuperAdminName(name?: string | null): boolean {
  const s = String(name || '').trim();
  if (!s) return false;
  return SUPER_ADMIN_NAME_REGEX.test(s);
}

export function isAdminOrSuperAdminSeller(
  seller?: Partial<Product['seller']> | null,
  topLevelSellerId?: string | null
): boolean {
  const sId = String(seller?.id || '').trim();
  const topId = String(topLevelSellerId || '').trim();
  if (
    ADMIN_SELLER_IDS.has(sId) ||
    ADMIN_SELLER_IDS.has(topId) ||
    sId.startsWith('admin-') ||
    topId.startsWith('admin-')
  ) {
    return true;
  }

  const email = String(seller?.email || '').trim().toLowerCase();
  if (email && ADMIN_SELLER_EMAILS.has(email)) {
    return true;
  }

  const digits = cleanPhoneDigits(seller?.phone);
  if (digits.endsWith('1634025151')) {
    return true;
  }

  if (isAdminOrSuperAdminName(seller?.name)) {
    return true;
  }

  return false;
}

export function sanitizePublicSeller(
  seller: Partial<Product['seller']> | undefined | null,
  context: {
    adId?: string;
    sellerId?: string;
    location?: Location;
    showPhoneNumber?: boolean;
  } = {}
): Product['seller'] {
  const adId = String(context.adId || '').trim();
  const dedicated = adId ? DEDICATED_REPLACEMENT_SELLERS[adId] : undefined;

  if (dedicated) {
    return {
      ...dedicated,
      location:
        context.location && (context.location.district || context.location.division)
          ? context.location
          : dedicated.location,
    };
  }

  const flagged = isAdminOrSuperAdminSeller(seller, context.sellerId);
  if (!flagged && seller && seller.id && seller.name) {
    return seller as Product['seller'];
  }

  const seed = adId || String(seller?.name || '') || String(seller?.phone || '') || 'marketbd-merchant';
  const hash = deterministicHash(seed);
  const template = FALLBACK_MERCHANT_POOL[hash % FALLBACK_MERCHANT_POOL.length];
  const resolvedLocation: Location =
    (seller?.location && (seller.location.district || seller.location.division)
      ? seller.location
      : context.location) || { division: 'Dhaka', district: 'Dhaka', thana: 'Dhanmondi' };

  const shouldHidePhone = flagged
    ? true
    : context.showPhoneNumber !== undefined
    ? !context.showPhoneNumber
    : seller?.hidePhone ?? true;

  return {
    id: `usr-merchant-${hash.toString(36)}`,
    name: template.name,
    avatar: template.avatar,
    phone: flagged ? template.phone : seller?.phone || template.phone,
    hidePhone: shouldHidePhone,
    showPhoneNumber: !shouldHidePhone,
    email: template.email,
    memberSince: seller?.memberSince || template.memberSince,
    location: resolvedLocation,
    isVerified: seller?.isVerified ?? true,
    rating: typeof seller?.rating === 'number' && seller.rating > 0 ? seller.rating : template.rating,
    totalReviews:
      typeof seller?.totalReviews === 'number' && seller.totalReviews > 0
        ? seller.totalReviews
        : template.totalReviews,
    badge: seller?.badge || template.badge,
    isOnline: seller?.isOnline ?? true,
  };
}

export function sanitizeProductSellerForPublic<T extends Partial<Product> & Record<string, any>>(
  product: T
): T {
  if (!product || typeof product !== 'object') return product;

  const adId = String(product.id || '').trim();
  const hasDedicatedReplacement = Boolean(adId && DEDICATED_REPLACEMENT_SELLERS[adId]);
  const flagged =
    hasDedicatedReplacement || isAdminOrSuperAdminSeller(product.seller, product.sellerId);

  if (!flagged && product.seller?.name && product.seller?.id) {
    return product;
  }

  const cleanSeller = sanitizePublicSeller(product.seller, {
    adId,
    sellerId: product.sellerId,
    location: product.location,
    showPhoneNumber: product.showPhoneNumber,
  });

  return {
    ...product,
    sellerId: cleanSeller.id,
    seller: cleanSeller,
  };
}

export function getSafeCustomerDisplaySellerName(
  name: string | undefined | null,
  options: { isSupportThread?: boolean; language?: 'bn' | 'en' } = {}
): string {
  const { isSupportThread = false, language = 'bn' } = options;
  const raw = String(name || '').trim();
  if (raw && !isAdminOrSuperAdminName(raw)) {
    return raw;
  }
  if (isSupportThread) {
    return language === 'bn' ? 'MarketBD সাপোর্ট' : 'MarketBD Support';
  }
  return language === 'bn' ? 'ভেরিফাইড বিক্রেতা' : 'Verified Seller';
}
