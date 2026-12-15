import React, { createContext, useContext, useState, useEffect } from 'react';
import { Product, AdComment, Language, Location, FilterState, ChatThread, AppNotification, ChatMessage, AppReleaseInfo, PaymentPartnerItem, PaymentAccountsConfig, SystemNoticeConfig, ClockSettings, FestivalGreetingConfig, Category, AdminActiveSession, AdminActivityLog, AdminActionType } from '../types';
import { KNOWN_JUNK_PRODUCT_IDS } from '../utils/knownJunkProductIds';
import { CATEGORIES } from '../data/categoriesData';
import officialMarketLogoImg from '../assets/images/marketbd_official_logo.jpg';
import { storage } from '../utils/storage';
import { validateBangladeshiPhone, isPhoneVisibleToBuyers } from '../utils/phoneUtils';
import { setGlobalCategoryImageOverrides, getSecondLevelImageUrl, getSubcategoryImageUrl, getCategoryImageUrl, getCategoryDualImages } from '../utils/categoryImages';
import { checkAndExpireAds, renewExpiredAd } from '../utils/adExpiryEngine';
import { isProductPublicActive, isProductPending, isProductRejected, isProductSold, isProductExpired, makeApprovedProduct, makePendingProduct, makeRejectedProduct } from '../utils/productStatus';
import { sendLocalBrowserPushNotification, requestWebPushPermission, registerAndSyncDeviceToken, connectPushStream, dispatchFreePushEvent, parseNotificationRoute, PushEventCategory } from '../services/pushNotificationService';
import {
  triggerAdLiveNotification,
  syncRegisteredAccountIndex,
  computePhoneRegistryHash,
  toCanonicalBDPhone
} from '../services/smsService';
import { DEFAULT_FESTIVAL_GREETING } from '../components/Navbar/FestivalGreetingDisplay';
import {
  db,
  auth,
  safeFirestoreSetDoc,
  safeFirestoreUpdateDoc,
  safeFirestoreDeleteDoc,
  isFirebaseAdminUser,
  isAuthorizedAdminEmail,
  isValidFirestoreDocId,
  makeSafeFirestoreId,
  canWriteUserDocToFirestore,
  canWriteProductToFirestore,
  canWriteChatToFirestore,
  canWriteNotificationToFirestore,
  onAuthStateChanged,
  signOut
} from '../lib/firebase';
import { doc, onSnapshot, collection, getDoc, getDocs, query, where } from 'firebase/firestore';
import { INITIAL_ADMIN_LOGS, saveAdminLogToFirestore, subscribeToFirestoreAdminLogs, fetchAllAdminLogsFromFirestore, formatAdminLogTimestamp } from '../services/adminLogService';
import {
  REACTIONS_STORAGE_KEY,
  loadStoredReactions,
  computeNextReactions,
  extractGlobalReactionCounts,
  mergeServerReactionCounts,
  type ProductReaction
} from '../utils/reactionUtils';
import {
  isDummyChatThread,
  filterUserChatThreads,
} from '../utils/chatUtils';
import {
  isEffectiveLoggedIn,
  isEffectiveAdmin,
  isAdOwner,
  sanitizeUserProfileForCloud,
  getApiAuthHeaders
} from '../utils/authOwnership';
import {
  mergeAndDeduplicateProducts
} from '../utils/productSyncCatalog';
import {
  DEFAULT_FALLBACK_IMAGE,
  isRenderableImageSrc,
  normalizeImageSrc
} from '../utils/imageUtils';
import { sanitizeProductImageArray } from '../utils/adImageValidation';
import {
  sanitizeProductSellerForPublic,
  isAdminOrSuperAdminSeller,
  getSafeCustomerDisplaySellerName,
  DEDICATED_REPLACEMENT_SELLERS,
} from '../utils/sellerSanitizer';
import {
  NavHistoryEntry,
  ListingViewSnapshot,
  DEFAULT_LISTING_SNAPSHOT,
  pushNavHistoryEntry,
  popNavHistoryEntry
} from '../utils/navigationState';
import { clearAdminAuthToken } from '../utils/adminAuth';
import {
  isVerifiedStoredAdminProfile,
  resolveFirebaseUserEffectiveRole,
  resolveInitialActiveTab,
  shouldPreserveStoredAdminOverFirebase
} from '../utils/adminSessionPersistence';
import { parseAppRoute } from '../utils/appRouteResolver';
import {
  fetchSiteTrafficSummary,
  mergeSiteTrafficDays,
  SiteTrafficSummary,
  trackServerEngagement,
  trackSiteVisitOncePerDay,
} from '../services/trafficService';
import { getDhakaDateKey } from '../services/bannerAdService';

const CATEGORY_STORAGE_KEY = 'marketbd_categories_v6_signature16';
const CURRENT_CATEGORY_VERSION = 5;

export const isMarketCategoryList = (list: unknown): list is Category[] => {
  if (!Array.isArray(list) || list.length < 15) return false;
  const ids = new Set(list.map((c: any) => c?.id).filter(Boolean));
  const hasLegacyRoot =
    ids.has('computers') ||
    ids.has('education_courses') ||
    ids.has('travel_tours') ||
    ids.has('food_restaurants') ||
    ids.has('events_tickets') ||
    ids.has('others');
  return !hasLegacyRoot && !ids.has('seeking_work') && ids.has('jobs') && ids.has('repair_construction') && ids.has('business_industry');
};

export const normalizeIncomingCategories = (list: unknown): Category[] => {
  if (!isMarketCategoryList(list)) return CATEGORIES;
  const needsReordering = list.some((c: any) => !c?.catVersion || c.catVersion < CURRENT_CATEGORY_VERSION);

  const normalized = list.map((rawCat: Category) => {
    const canonical = CATEGORIES.find(c => c.id === rawCat.id);
    if (canonical && (!rawCat.catVersion || rawCat.catVersion < 4)) {
      return {
        ...rawCat,
        nameEn: canonical.nameEn,
        nameBn: canonical.nameBn,
        image: canonical.image,
        secondaryImage: canonical.secondaryImage,
        images: canonical.images,
        catVersion: CURRENT_CATEGORY_VERSION,
        subcategories: rawCat.id === 'jobs'
          ? canonical.subcategories
          : (Array.isArray(rawCat.subcategories) && rawCat.subcategories.length > 0
              ? rawCat.subcategories.map(sub => {
                  const canonicalSub = canonical.subcategories?.find(cs => cs.id === sub.id);
                  return {
                    ...sub,
                    image: getSubcategoryImageUrl(rawCat.id, sub.id, canonicalSub?.image || sub.image),
                  };
                })
              : canonical.subcategories),
        popularBrands: Array.isArray(rawCat.popularBrands) && rawCat.popularBrands.length > 0
          ? rawCat.popularBrands
          : canonical.popularBrands
      };
    }

    const [img1, img2] = getCategoryDualImages(rawCat.id, rawCat.image, rawCat.secondaryImage, rawCat.images);
    const shouldUpdateElectronicsName =
      rawCat.id === 'electronics' &&
      canonical &&
      (!rawCat.catVersion || rawCat.catVersion < CURRENT_CATEGORY_VERSION) &&
      rawCat.nameEn === 'Computers & Tech';

    return {
      ...rawCat,
      ...(shouldUpdateElectronicsName ? { nameEn: canonical.nameEn, nameBn: canonical.nameBn } : {}),
      image: img1,
      secondaryImage: img2,
      images: Array.isArray(rawCat.images) && rawCat.images.length >= 2 ? rawCat.images : [img1, img2],
      subcategories: Array.isArray(rawCat.subcategories)
        ? rawCat.subcategories.map(sub => ({
            ...sub,
            image: getSubcategoryImageUrl(rawCat.id, sub.id, sub.image),
          }))
        : [],
      catVersion: Math.max(rawCat.catVersion || 0, CURRENT_CATEGORY_VERSION)
    };
  });

  if (needsReordering) {
    const canonicalOrder = new Map(CATEGORIES.map((c, index) => [c.id, index]));
    return [...normalized].sort((a, b) => {
      const idxA = canonicalOrder.has(a.id) ? canonicalOrder.get(a.id)! : Number.MAX_SAFE_INTEGER;
      const idxB = canonicalOrder.has(b.id) ? canonicalOrder.get(b.id)! : Number.MAX_SAFE_INTEGER;
      return idxA - idxB;
    });
  }

  return normalized;
};

export const DEFAULT_PAYMENT_PARTNERS: PaymentPartnerItem[] = [
  { id: 'partner-1', name: 'bKash', category: 'mfs', isEnabled: true },
  { id: 'partner-2', name: 'Nagad (নগদ)', category: 'mfs', isEnabled: true },
  { id: 'partner-3', name: 'Rocket (রকেট)', category: 'mfs', isEnabled: true },
  { id: 'partner-4', name: 'Upay (উপায়)', category: 'mfs', isEnabled: false },
  { id: 'partner-5', name: 'VISA Card', category: 'card', isEnabled: false },
  { id: 'partner-6', name: 'Mastercard', category: 'card', isEnabled: false },
  { id: 'partner-7', name: 'American Express (AMEX)', category: 'card', isEnabled: false },
  { id: 'partner-8', name: 'DBBL NEXUS', category: 'card', isEnabled: false },
  { id: 'partner-9', name: 'UnionPay', category: 'card', isEnabled: false },
  { id: 'partner-10', name: 'Islami Bank Bangladesh PLC', category: 'bank', isEnabled: false },
  { id: 'partner-11', name: 'BRAC Bank', category: 'bank', isEnabled: false },
  { id: 'partner-12', name: 'City Bank (Citytouch)', category: 'bank', isEnabled: false },
  { id: 'partner-13', name: 'Bank Asia', category: 'bank', isEnabled: false },
  { id: 'partner-14', name: 'AB Bank', category: 'bank', isEnabled: false },
  { id: 'partner-15', name: 'Mutual Trust Bank (MTB)', category: 'bank', isEnabled: false },
  { id: 'partner-16', name: 'Southeast Bank', category: 'bank', isEnabled: false },
  { id: 'partner-17', name: 'Ok Wallet', category: 'mfs', isEnabled: false },
  { id: 'partner-18', name: 'SureCash', category: 'mfs', isEnabled: false },
  { id: 'partner-19', name: 'Tap\'n Pay', category: 'mfs', isEnabled: false },
  { id: 'partner-20', name: 'SSLCOMMERZ Gateway', category: 'other', isEnabled: false },
];

export const DEFAULT_PAYMENT_ACCOUNTS: PaymentAccountsConfig = {
  bkashNumber: '01723230230',
  bkashLogoUrl: '',
  bkashEnabled: true,
  nagadNumber: '01723230230',
  nagadLogoUrl: '',
  nagadEnabled: true,
  rocketNumber: '01533830784',
  rocketLogoUrl: '',
  rocketEnabled: true,
  upayNumber: '01723230230',
  upayLogoUrl: '',
  upayEnabled: false,
  bankAccount: {
    bankName: 'Islami Bank Bangladesh PLC',
    accountName: 'MarketBD Net Technologies Ltd',
    accountNumber: '2050 3928 1000 9281',
    branchName: 'Dhanmondi Branch, Dhaka',
    routingNumber: '125263829',
    bankLogoUrl: '',
    isEnabled: false,
  },
};

export const DEFAULT_CLOCK_SETTINGS: ClockSettings = {
  fontSize: 'sm',
  customFontSizePx: 14,
  fontFamily: 'vt323',
  customFontFamily: '',
  textColor: '#00FF66',
  dateTextColor: '#FFFFFF',
  bgColor: '#090d16',
  borderColor: '#ffffff',
  showPulseIcon: true,
  fontWeight: 'black',
  showSeconds: true,
  isWidgetEnabled: true,
  glowEffect: true,
  clockVersion: 2,
};

export const isLegacyStaleClockConfig = (cfg: any): boolean => {
  if (!cfg || typeof cfg !== 'object') return true;
  if (Number(cfg.clockVersion || 0) >= 2) return false;
  // Ignore stub objects from legacy API endpoints (e.g. { timeFormat: '12h', forcedTimeZone: 'Asia/Dhaka' })
  if (!cfg.textColor && !cfg.bgColor && !cfg.fontFamily) return true;
  const text = String(cfg.textColor || '').trim().toLowerCase();
  const dateText = String(cfg.dateTextColor || '').trim().toLowerCase();
  const bg = String(cfg.bgColor || '').trim().toLowerCase();
  const border = String(cfg.borderColor || '').trim().toLowerCase();
  return (
    bg === '#0f172a' ||
    border === '#334155' ||
    text === '#fbbf24' ||
    text === '#22c55e' ||
    text === '#34d399' ||
    dateText === '#fbbf24' ||
    dateText === '#6ee7b7'
  );
};

export const sanitizeIncomingClockSettings = (incoming: any, prev: ClockSettings): ClockSettings => {
  if (isLegacyStaleClockConfig(incoming)) {
    return prev?.clockVersion && prev.clockVersion >= 2 ? prev : DEFAULT_CLOCK_SETTINGS;
  }
  const merged: ClockSettings = { ...DEFAULT_CLOCK_SETTINGS, ...prev, ...incoming };
  if (merged.borderColor === '#334155' || merged.borderColor === '#ef4444') {
    merged.borderColor = '#ffffff';
  }
  return merged;
};

export const DEFAULT_SYSTEM_NOTICE: SystemNoticeConfig = {
  isEnabled: true,
  showAppPromo: true,
  showAdPromo: true,
  showFraudWarning: true,
  showCustomNotice: true,
  noticeBn: 'জরুরী ঘোষণা: MarketBD.Net প্ল্যাটফর্মে নতুন ও ব্যবহৃত পণ্য কেনাবেচা করার পূর্বে সরাসরি দেখা করে পণ্য ও কাগজপত্র যাচাই করুন।',
  noticeEn: 'Important Notice: Always inspect products & documents in person before making any transaction on MarketBD.Net.',
  appPromoBn: '📱 মার্কেটবিডি অফিসিয়াল অ্যান্ড্রয়েড অ্যাপ এখনই ফ্রিতে ডাউনলোড ও ইনস্টল করুন! ১-ক্লিকে পান ৫ গুণ দ্রুত কেনাবেচার অভিজ্ঞতা।',
  appPromoEn: '📱 Download MarketBD Official Android App for Free! 1-Click Install for 5x faster trading.',
  adPromoBn: '🚀 আপনার যেকোনো অব্যবহৃত বা নতুন পণ্য দ্রুত বিক্রি করতে আজই ১০০% ফ্রিতে বিজ্ঞাপন পোস্ট করুন! হাজারো প্রকৃত ক্রেতার কাছে সহজেই পৌঁছান।',
  adPromoEn: '🚀 Sell your new or used items faster! Post your ad for 100% FREE today and reach thousands of verified buyers instantly!',
  fraudWarningBn: '🛡️ প্রতারক হতে সতর্ক থাকুন: পণ্য ও আসল কাগজপত্র সরাসরি না দেখে বা পরীক্ষা না করে কাউকে অগ্রিম কুরিয়ার/বিকাশ/নগদে টাকা পাঠাবেন না!',
  fraudWarningEn: '🛡️ Fraud Alert: Never pay money in advance or send bKash/Nagad without verifying the product & documents in person!',
  customNoticeBn: '🔥 বিশেষ অফার: ভেরিফায়েড বিজনেস শপ একাউন্ট খুললেই পাচ্ছেন ৩টি প্রিমিয়াম ফেভারিট টপ অ্যাড প্রমোশন একদম ফ্রি!',
  customNoticeEn: '🔥 Special Offer: Register a Verified Business Shop today and enjoy 3 FREE Top Ad Promotions!',
  scrollSpeed: 'medium',
  contactPhone: '01533830784',
  contactEmail: 'official.marketbd@gmail.com',
};

export interface SiteMaintenanceConfig {
  isMaintenance: boolean; // Switch 1: Standard Maintenance Mode (true = Off for visitors, full access for admin)
  isMasterLockdown: boolean; // Switch 2: Master Lockdown Mode (true = Complete Shutdown, neither visitors nor admin can view regular site)
  title: string;
  subtitle: string;
  noticeMessage: string;
  masterLockdownTitle?: string;
  masterLockdownMessage?: string;
  masterUnlockPin?: string;
  contactEmail: string;
  emergencyPhone?: string;
  updatedAt?: string;
}

export const DEFAULT_SITE_MAINTENANCE: SiteMaintenanceConfig = {
  isMaintenance: false,
  isMasterLockdown: false,
  title: 'MarketBD.Net is Under Maintenance',
  subtitle: 'We’re making some improvements to give you a better shopping experience.',
  noticeMessage: 'We’ll be back shortly. Thank you for your patience!',
  masterLockdownTitle: '🔒 MarketBD.Net মাস্টার সিস্টেম লকডাউন (Master Lockdown)',
  masterLockdownMessage: 'সার্ভার রক্ষণাবেক্ষণ ও আপগ্রেডের জন্য সম্পূর্ণ ওয়েবসাইট সাময়িকভাবে বন্ধ রাখা হয়েছে। এই মুহূর্তে এডমিন এবং ভিজিটর কারও জন্যই সাইট উন্মুক্ত নয়।',
  masterUnlockPin: '', // SECURITY: no default PIN — admin must set one explicitly in settings
  contactEmail: 'official.marketbd@gmail.com',
  emergencyPhone: '01533830784',
  updatedAt: new Date().toISOString(),
};

export interface UserProfile {
  id: string;
  name: string;
  phone: string;
  email: string;
  role: 'buyer' | 'seller' | 'admin';
  gender?: 'male' | 'female';
  isVerified?: boolean;
  isBlocked?: boolean;
  blockedReason?: string;
  blockedAt?: string;
  status?: 'active' | 'blocked';
  registeredAt?: string;
  memberSince?: string;
  avatar?: string;
  authProvider?: 'phone' | 'email' | 'google' | 'facebook' | 'manual' | string;
  location?: Location;
  tradeLicense?: string;
  nidNumber?: string;
  notes?: string;
  totalAdsCount?: number;
  lastLogin?: string;
  password?: string;
}

export const INITIAL_REGISTERED_USERS: UserProfile[] = [
  {
    id: 'user-master-admin',
    name: 'MarketBD.Net Admin',
    phone: '01634025151',
    email: 'official.marketsbd@gmail.com',
    role: 'admin',
    gender: 'male',
    isVerified: true,
    isBlocked: false,
    status: 'active',
    registeredAt: '2026-01-01T08:00:00.000Z',
    avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=200&q=80',
    authProvider: 'manual',
    location: { division: 'Dhaka', district: 'Dhaka', thana: 'Mirpur' },
    totalAdsCount: 0,
    lastLogin: '2026-08-16T09:00:00.000Z'
  }
];

export type { ProductReaction } from '../utils/reactionUtils';

export interface SellerReview {
  id: string;
  sellerId: string;
  reviewerName: string;
  rating: number;
  comment: string;
  date: string;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  userName?: string;
  user?: string;
  userPhone?: string;
  action: string;
  adTitle?: string;
  target?: string;
  adId?: string;
  location?: string;
  ip?: string;
  type?: string;
}

export interface SavedAlert {
  id: string;
  query: string;
  category?: string;
  createdAt: string;
}

export interface ChatReport {
  id: string;
  threadId: string;
  reportedUser: string;
  reason: string;
  timestamp: string;
}

export interface DailyAnalytics {
  date: string; // e.g., '2026-08-04'
  dateFormattedBn: string;
  dateFormattedEn: string;
  visitors: number;
  productViews: number;
  phoneReveals: number;
  chatsStarted: number;
  pageHits?: number;
  webVisitors?: number;
  androidAppVisitors?: number;
  apkDownloads?: number;
  iosDownloads?: number;
  lastVisitAt?: string | null;
  lastDownloadAt?: string | null;
  lastDownloadPlatform?: 'android' | 'ios' | null;
}

interface MarketContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  selectedLocation: Location;
  setSelectedLocation: (loc: Location) => void;
  products: Product[];
  refreshProducts: () => Promise<void>;
  filters: FilterState;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  resetFilters: () => void;
  wishlist: string[];
  toggleWishlist: (productId: string) => void;
  compareList: Product[];
  toggleCompare: (product: Product) => void;
  clearCompare: () => void;
  chatThreads: ChatThread[];
  activeChat: ChatThread | null;
  setActiveChat: (thread: ChatThread | null) => void;
  sendMessage: (threadId: string, text: string, offerAmount?: number, imageUrl?: string, videoUrl?: string) => void;
  toggleChatReplyLock: (threadId: string, disabled: boolean) => void;
  markChatThreadRead: (threadId: string) => void;
  deleteChatThread: (threadId: string) => void;
  isSellerTyping: boolean;
  notifications: AppNotification[];
  markNotificationRead: (id: string) => void;
  navigateByNotificationUrl: (url?: string) => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  goBack: (fromPopstate?: boolean) => void;
  canGoBack: boolean;
  goForward: () => void;
  canGoForward: boolean;
  selectedProduct: Product | null;
  setSelectedProduct: (product: Product | null) => void;
  listingSnapshot: ListingViewSnapshot;
  updateListingSnapshot: (patch: Partial<ListingViewSnapshot>) => void;
  consumePendingRestoreScroll: () => number | null;
  isLocationModalOpen: boolean;
  setIsLocationModalOpen: (open: boolean) => void;
  isAISearchOpen: boolean;
  setIsAISearchOpen: (open: boolean) => void;
  isInstallAppModalOpen: boolean;
  setIsInstallAppModalOpen: (open: boolean) => void;
  openInstallAppModal: () => void;
  closeInstallAppModal: () => void;
  userRole: 'buyer' | 'seller' | 'admin';
  setUserRole: (role: 'buyer' | 'seller' | 'admin') => void;
  addNewAd: (adData: Partial<Product>) => Product;
  updateProductStatus: (id: string, status: 'active' | 'approved' | 'pending' | 'sold' | 'rejected' | 'expired', reason?: string) => void;
  updateExistingAd: (id: string, adData: Partial<Product>) => void;
  editingAd: Product | null;
  setEditingAd: (ad: Product | null) => void;
  openChatForProduct: (product: Product) => string;
  openChatWithCustomer: (customer: UserProfile, product?: Product) => string;

  // Dark Mode
  isDarkMode: boolean;
  toggleDarkMode: () => void;

  // Customer Care Chat Modal
  isCustomerCareOpen: boolean;
  setIsCustomerCareOpen: (open: boolean) => void;
  openCustomerCare: () => void;

  // Ad Deletion Reason Modal
  adToDelete: Product | null;
  openDeleteModal: (product: Product) => void;
  closeDeleteModal: () => void;
  deleteProductWithReason: (productId: string, reason: string, customNote?: string) => void;

  // Auth State & Registered Customer Management
  isLoggedIn: boolean;
  currentUser: UserProfile | null;
  registeredUsers: UserProfile[];
  toggleBlockUser: (userId: string, reason?: string) => void;
  deleteUserById: (userId: string) => void;
  toggleVerifyUser: (userId: string) => void;
  addManualUser: (userData: Partial<UserProfile>) => void;
  updateRegisteredUser: (userId: string, updates: Partial<UserProfile>) => void;
  isAuthModalOpen: boolean;
  authModalPurpose: 'post-ad' | 'general' | 'chat';
  login: (userData?: Partial<UserProfile>) => void;
  logout: () => void;
  openAuthModal: (purpose?: 'post-ad' | 'general' | 'chat') => void;
  closeAuthModal: () => void;
  handlePostAdClick: () => void;

  // Product Reactions
  reactions: Record<string, ProductReaction>;
  toggleReaction: (productId: string, type: 'like' | 'dislike' | 'love') => void;

  // Private Customer Ad Comments (Admin-only readability)
  adminAdComments: AdComment[];
  submitAdComment: (productId: string, text: string) => Promise<{ ok: boolean; commentsCount?: number; error?: string }>;
  fetchAdminAdComments: (productId?: string) => Promise<AdComment[]>;
  deleteAdminAdComment: (commentId: string) => Promise<boolean>;

  // Seller Follow & Reviews
  followedSellers: string[];
  toggleFollowSeller: (sellerId: string) => void;
  sellerReviews: SellerReview[];
  addSellerReview: (sellerId: string, rating: number, comment: string) => void;

  // Saved Search Alerts
  savedAlerts: SavedAlert[];
  addSavedAlert: (query: string, category?: string) => void;

  // Admin Logs & Chat Moderation
  activityLogs: ActivityLog[];
  logUserActivity: (action: 'Viewed Ad' | 'Revealed Phone' | 'Started Chat' | 'Reported Ad', adTitle: string, adId: string) => void;
  adminActivityLogs: AdminActivityLog[];
  logAdminAction: (entry: {
    action: string;
    actionType: AdminActionType;
    targetId?: string;
    targetTitle?: string;
    details?: string;
    metadata?: Record<string, any>;
  }) => void;
  refreshAdminLogsFromCloud: () => Promise<void>;
  clearAdminLogs: () => void;
  spamThreads: string[];
  toggleSpamThread: (threadId: string) => void;
  chatReports: ChatReport[];
  reportAbusiveChat: (threadId: string, reportedUser: string, reason: string) => void;

  // Live Traffic & Date-wise Analytics
  onlineUsersCount: number;
  onlineSessionTelemetry: {
    status: 'connected' | 'unavailable';
    customerOnlineCount: number;
    totalOnlineCount: number;
    adminOnlineCount: number;
    webOnlineCount: number;
    androidOnlineCount: number;
    trackingSource: string;
    lastSyncedAt: string | null;
  };
  dailyAnalytics: DailyAnalytics[];
  siteTrafficSummary: SiteTrafficSummary | null;
  refreshSiteTrafficSummary: () => Promise<void>;

  // Custom Logo & Watermark Options for Admin
  customLogoUrl: string;
  setCustomLogoUrl: (url: string) => void;
  watermarkText: string;
  setWatermarkText: (text: string) => void;
  watermarkOpacity: number;
  setWatermarkOpacity: (opacity: number) => void;
  isWatermarkEnabled: boolean;
  setIsWatermarkEnabled: (enabled: boolean) => void;

  // App Release & Auto Update State
  appRelease: AppReleaseInfo;
  updateAppRelease: (newRelease: AppReleaseInfo) => void;
  userInstalledVersion: string;
  applyAppUpdate: () => void;
  isUpdateDismissed: boolean;
  setIsUpdateDismissed: (dismissed: boolean) => void;

  // Auto Expiry & Renewal Actions
  renewAd: (productId: string) => void;
  forceAutoApproveAllPending: (productId?: string) => void;

  // Official Payment Partners Logo Management
  paymentPartners: PaymentPartnerItem[];
  addPaymentPartner: (partner: Omit<PaymentPartnerItem, 'id'>) => void;
  updatePaymentPartner: (id: string, updated: Partial<PaymentPartnerItem>) => void;
  deletePaymentPartner: (id: string) => void;
  resetPaymentPartnersToDefault: () => void;

  // Premium Promotion Accounts & Bank Account Settings
  paymentAccounts: PaymentAccountsConfig;
  updatePaymentAccounts: (config: Partial<PaymentAccountsConfig>) => void;

  // System Notice & Official Contact Info
  systemNotice: SystemNoticeConfig;
  updateSystemNotice: (notice: Partial<SystemNoticeConfig>) => void;

  // Master Website Switch & Site Maintenance Mode (Dual Switches: Standard & Master)
  siteMaintenance: SiteMaintenanceConfig;
  updateSiteMaintenance: (config: Partial<SiteMaintenanceConfig>) => void;
  toggleSiteMaintenance: (isMaintenance?: boolean) => void;
  toggleMasterLockdown: (isLocked?: boolean) => void;
  unlockMasterLockdown: (enteredPin: string) => Promise<boolean>;

  // Running Live Clock Customization Settings
  clockSettings: ClockSettings;
  updateClockSettings: (settings: Partial<ClockSettings>) => void;

  // Scheduled Festival & National Day Greeting Config
  festivalGreeting: FestivalGreetingConfig;
  updateFestivalGreeting: (config: Partial<FestivalGreetingConfig>) => void;

  // Browse Categories & Category Management (Add, Rename/Edit, Delete, Realtime Sync)
  categories: Category[];
  addCategory: (newCategory: Omit<Category, 'count'> & { count?: number }) => void;
  updateCategory: (id: string, updatedFields: Partial<Category>) => void;
  deleteCategory: (id: string) => void;
  resetCategoriesToDefault: () => void;

  // Category Image Management & Realtime Custom Overrides
  categoryImageOverrides: Record<string, string>;
  updateCategoryImageOverride: (key: string, url: string) => void;
  removeCategoryImageOverride: (key: string) => void;
  resetAllCategoryImageOverrides: () => void;

  // Super Admin Single-Device Concurrent Session Control
  adminActiveSession: AdminActiveSession | null;
  terminateOtherAdminSessions: () => void;
}

const defaultFilters: FilterState = {
  category: '',
  subCategory: '',
  division: '',
  district: '',
  thana: '',
  minPrice: '',
  maxPrice: '',
  condition: [],
  brand: [],
  isVerifiedOnly: false,
  isNegotiableOnly: false,
  isDeliveryOnly: false,
  adType: '',
  searchQuery: '',
  sortBy: 'latest'
};

const MarketContext = createContext<MarketContextType | undefined>(undefined);

// Persistent per-browser / per-Android-WebView device identifier.
// Stored in localStorage so refreshing, opening new tabs, or relaunching the
// Android app on the same device never alters the device ID and triggers false
// "logged in from another device" logouts.
const getOrCreateDeviceSessionId = (): string => {
  try {
    const existing = storage.getItem('marketbd_device_session_id');
    if (existing && existing.length >= 8) return existing;
    const created =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `dev_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    storage.setItem('marketbd_device_session_id', created);
    return created;
  } catch {
    return `dev_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  }
};

const THIS_DEVICE_SESSION_ID: string = getOrCreateDeviceSessionId();

const compareSemver = (a?: string, b?: string): number => {
  const pa = String(a || '0.0.0').replace(/[^\d.]/g, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/[^\d.]/g, '').split('.').map(n => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
};

export const MarketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguage] = useState<Language>('en');
  const [selectedLocation, setSelectedLocationState] = useState<Location>(() => {
    try {
      const saved = storage.getItem('marketbd_selected_location');
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error('Error reading stored location:', e);
    }
    return {
      division: 'All Bangladesh',
      district: '',
      thana: ''
    };
  });

  const setSelectedLocation = (loc: Location) => {
    setSelectedLocationState(loc);
    try {
      storage.setItem('marketbd_selected_location', JSON.stringify(loc));
    } catch (e) {
      console.error('Error saving selected location:', e);
    }
  };

  const deletedProductIdsRef = React.useRef<Set<string>>((() => {
    const initial = new Set<string>();
    try {
      const compactSaved = storage.getItem('marketbd_custom_products_v5');
      if (compactSaved) {
        const parsed = JSON.parse(compactSaved);
        if (Array.isArray(parsed?.deleted)) {
          parsed.deleted.forEach((id: any) => {
            if (typeof id === 'string' && id.trim()) initial.add(id.trim());
          });
        }
      }
      const deletedSaved = storage.getItem('marketbd_deleted_products_v1');
      if (deletedSaved) {
        const parsedDel = JSON.parse(deletedSaved);
        if (Array.isArray(parsedDel)) {
          parsedDel.forEach((id: any) => {
            if (typeof id === 'string' && id.trim()) initial.add(id.trim());
          });
        }
      }
    } catch {}
    return initial;
  })());

  const recordDeletedIds = (ids: string[]) => {
    if (!Array.isArray(ids) || ids.length === 0) return;
    let changed = false;
    ids.forEach(rawId => {
      const id = typeof rawId === 'string' ? rawId.trim() : '';
      if (id && !deletedProductIdsRef.current.has(id)) {
        deletedProductIdsRef.current.add(id);
        changed = true;
      }
    });
    if (changed) {
      try {
        storage.setItem('marketbd_deleted_products_v1', JSON.stringify(Array.from(deletedProductIdsRef.current)));
      } catch {}
    }
  };

  const normalizeProductsList = (productList: Product[]): Product[] => {
    return productList
      .filter((p) => {
        if (!p || !p.id) return false;
        if (deletedProductIdsRef.current.has(p.id)) return false;
        if ((p as any).isDeleted === true || (p.status as string) === 'deleted') return false;
        return true;
      })
      .map((p) => {
        const isExplicitlyVisible = p.showPhoneNumber === true ||
          p.seller?.showPhoneNumber === true ||
          (p.seller?.hidePhone === false && p.seller?.showPhoneNumber !== false);

        const rawPhone = p.seller?.phone || '';
        const phoneValidation = rawPhone ? validateBangladeshiPhone(rawPhone) : null;
        const cleanPhone = phoneValidation?.isValid ? phoneValidation.normalized : rawPhone;

        let canonicalStatus: 'active' | 'approved' | 'pending' | 'sold' | 'rejected' | 'expired' = 'active';
        if (isProductPending(p)) {
          canonicalStatus = 'pending';
        } else if (isProductRejected(p)) {
          canonicalStatus = 'rejected';
        } else if (isProductSold(p)) {
          canonicalStatus = 'sold';
        } else if (isProductExpired(p)) {
          canonicalStatus = 'expired';
        } else {
          canonicalStatus = 'active';
        }

        const isLiveActive = canonicalStatus === 'active';

        // Preserve only genuine renderable own product photos; never inject another category/subcategory or crate photo
        const cleanedImages = sanitizeProductImageArray(p.images, {
          category: p.category,
          subCategory: p.subCategory,
          adId: p.id,
        });
        const singleFallbackRaw = (p as any).image;
        const singleClean = sanitizeProductImageArray(
          singleFallbackRaw ? [singleFallbackRaw] : [],
          { category: p.category, subCategory: p.subCategory, adId: p.id }
        );
        const prioritizedImages = Array.from(new Set([...cleanedImages, ...singleClean]));
        const guaranteedImages = prioritizedImages.length > 0 ? prioritizedImages : [DEFAULT_FALLBACK_IMAGE];

        return sanitizeProductSellerForPublic({
          ...p,
          images: guaranteedImages,
          postedAt: p.postedAt || '2026-09-01T12:00:00.000Z',
          createdAt: p.createdAt || p.postedAt || '2026-09-01T12:00:00.000Z',
          updatedAt: p.updatedAt || p.createdAt || p.postedAt || '2026-09-01T12:00:00.000Z',
          expiresAt: p.expiresAt || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          status: canonicalStatus,
          isApproved: isLiveActive ? (p.isApproved ?? true) : false,
          isActive: isLiveActive,
          moderationStatus: canonicalStatus === 'pending' ? 'pending' : (canonicalStatus === 'rejected' ? 'rejected' : 'approved'),
          showPhoneNumber: isExplicitlyVisible,
          seller: {
            ...p.seller,
            phone: cleanPhone,
            hidePhone: !isExplicitlyVisible,
            showPhoneNumber: isExplicitlyVisible,
            isOnline: p.seller?.isOnline ?? true,
          }
        });
      });
  };

  const canonicalProductsCacheRef = React.useRef<Product[] | null>(null);
  const mockProductsCacheRef = React.useRef<Product[]>([]);
  const liveSyncedProductsCacheRef = React.useRef<Product[]>([]);
  const canonicalIdMapRef = React.useRef<Map<string, Product>>(new Map());
  const canonicalLoadPromiseRef = React.useRef<Promise<Product[]> | null>(null);

  const apiProductsRef = React.useRef<Product[]>([]);
  const firestoreProductsRef = React.useRef<Product[]>([]);
  const syncProductsRef = React.useRef<Product[]>([]);
  const localCustomProductsRef = React.useRef<Product[]>([]);
  const removedSnapshotIdsRef = React.useRef<Set<string>>(new Set());

  const ensureCanonicalProducts = React.useCallback((): Promise<Product[]> => {
    if (canonicalProductsCacheRef.current) {
      return Promise.resolve(canonicalProductsCacheRef.current);
    }
    if (!canonicalLoadPromiseRef.current) {
      canonicalLoadPromiseRef.current = Promise.all([
        import('../data/mockProducts'),
        import('../data/liveSyncedAds')
      ]).then(([mockMod, liveMod]) => {
        const mockList = Array.isArray(mockMod.INITIAL_PRODUCTS) ? mockMod.INITIAL_PRODUCTS : [];
        const liveList = Array.isArray(liveMod.LIVE_SYNCED_ADS) ? liveMod.LIVE_SYNCED_ADS : [];
        mockProductsCacheRef.current = mockList;
        liveSyncedProductsCacheRef.current = liveList;
        const list = mergeAndDeduplicateProducts({
          canonicalProducts: mockList,
          supplementalProducts: liveList,
          junkIds: KNOWN_JUNK_PRODUCT_IDS,
        });
        canonicalProductsCacheRef.current = list;
        const idMap = new Map<string, Product>();
        list.forEach((p) => {
          if (p && p.id) idMap.set(p.id, p);
        });
        canonicalIdMapRef.current = idMap;
        return list;
      });
    }
    return canonicalLoadPromiseRef.current;
  }, []);

  const persistCompactProductsCache = (list: Product[]) => {
    try {
      storage.removeItem('marketbd_products_v4');

      // Store a tiny 16-item fast-boot snapshot (<15KB) for 0ms repeat launches on Android
      const activeFastSeed = list
        .filter((p) => p && p.id && !deletedProductIdsRef.current.has(p.id) && isProductPublicActive(p))
        .slice(0, 16)
        .map((p) => {
          const valid = Array.isArray(p.images)
            ? p.images.filter((img): img is string => isRenderableImageSrc(img))
            : [];
          const compactCover = valid[0] && valid[0].length < 48000 ? valid[0] : (valid.find(img => img.length < 32768) || '');
          return {
            ...p,
            images: compactCover ? [compactCover] : [],
          };
        });
      if (activeFastSeed.length > 0) {
        storage.setItem('marketbd_fast_seed_v2', JSON.stringify(activeFastSeed));
      } else {
        storage.removeItem('marketbd_fast_seed_v2');
      }
      storage.removeItem('marketbd_fast_seed_v1');

      // If canonical catalog wasn't downloaded, persist local custom edits & deletions cleanly
      if (canonicalIdMapRef.current.size === 0) {
        storage.setItem(
          'marketbd_custom_products_v5',
          JSON.stringify({
            custom: localCustomProductsRef.current.slice(0, 80),
            deleted: Array.from(deletedProductIdsRef.current),
          })
        );
        return;
      }

      const customOrModified: Product[] = [];
      const presentCanonicalIds = new Set<string>();
      for (const p of list) {
        if (!p || !p.id || deletedProductIdsRef.current.has(p.id)) continue;
        const base = canonicalIdMapRef.current.get(p.id);
        const isModified =
          !base || p.status !== 'active' || p.title !== base.title || p.price !== base.price;
        if (isModified) {
          const validImgs = Array.isArray(p.images)
            ? p.images.filter((img): img is string => isRenderableImageSrc(img))
            : [];
          // Preserve cover order starting at images[0]; never drop images[0] behind images[1]
          const compactImages: string[] = [];
          let totalBytes = 0;
          for (const img of validImgs) {
            if (compactImages.length === 0 && img.length <= 260000) {
              compactImages.push(img);
              totalBytes += img.length;
            } else if (totalBytes + img.length <= 260000 && img.length < 65536) {
              compactImages.push(img);
              totalBytes += img.length;
            }
          }
          customOrModified.push({
            ...p,
            images: compactImages.length > 0 ? compactImages : validImgs.slice(0, 1),
          });
        }
        if (base) {
          presentCanonicalIds.add(p.id);
        }
      }
      const deletedSet = new Set<string>(deletedProductIdsRef.current);
      canonicalIdMapRef.current.forEach((_v, id) => {
        if (!presentCanonicalIds.has(id)) deletedSet.add(id);
      });
      storage.setItem(
        'marketbd_custom_products_v5',
        JSON.stringify({ custom: customOrModified.slice(0, 80), deleted: Array.from(deletedSet) })
      );
    } catch {
      // Non-fatal if storage quota restricted
    }
  };

  const areProductListsEquivalent = (a: Product[], b: Product[]) => {
    if (a === b) return true;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (
        a[i].id !== b[i].id ||
        a[i].status !== b[i].status ||
        a[i].updatedAt !== b[i].updatedAt ||
        a[i].price !== b[i].price ||
        (a[i].views || 0) !== (b[i].views || 0) ||
        (a[i].commentsCount || 0) !== (b[i].commentsCount || 0) ||
        (a[i].images?.[0] || '') !== (b[i].images?.[0] || '') ||
        (a[i].images?.length || 0) !== (b[i].images?.length || 0)
      ) {
        return false;
      }
    }
    return true;
  };

  const [products, setProducts] = useState<Product[]>(() => {
    const map = new Map<string, Product>();
    const nowTime = Date.now();
    const oneYearLater = new Date(nowTime + 365 * 24 * 60 * 60 * 1000).toISOString();

    storage.removeItem('marketbd_fast_seed_v1');
    // Instant 0ms boot seed from compact storage (avoids blocking initial render on 977KB catalog chunk)
    const fastSeedSaved = storage.getItem('marketbd_fast_seed_v2');
    if (fastSeedSaved) {
      try {
        const parsedSeed = JSON.parse(fastSeedSaved);
        if (Array.isArray(parsedSeed)) {
          parsedSeed.forEach((p: Product) => {
            if (p && p.id && p.title && !KNOWN_JUNK_PRODUCT_IDS.includes(p.id)) {
              map.set(p.id, p);
            }
          });
        }
      } catch {
        storage.removeItem('marketbd_fast_seed_v2');
      }
    }

    // Load compact custom/modified delta cache immediately
    const compactSaved = storage.getItem('marketbd_custom_products_v5');
    if (compactSaved) {
      try {
        const parsed = JSON.parse(compactSaved);
        if (Array.isArray(parsed?.deleted)) {
          parsed.deleted.forEach((id: string) => map.delete(id));
        }
        if (Array.isArray(parsed?.custom)) {
          parsed.custom.forEach((p: Product) => {
            if (p && p.id && p.title && p.title.trim() !== '' && !KNOWN_JUNK_PRODUCT_IDS.includes(p.id)) {
              const existing = map.get(p.id);
              map.set(p.id, existing ? { ...existing, ...p } : p);
            }
          });
        }
      } catch (e) {
        storage.removeItem('marketbd_custom_products_v5');
      }
    } else {
      const legacySaved = storage.getItem('marketbd_products_v4');
      if (legacySaved) {
        try {
          const parsed = JSON.parse(legacySaved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            parsed.forEach((p: Product) => {
              if (p && p.id && p.title && p.title.trim() !== '' && !KNOWN_JUNK_PRODUCT_IDS.includes(p.id)) {
                const existing = map.get(p.id);
                const isPending = isProductPending(p);
                const isRejected = isProductRejected(p);
                const isSold = isProductSold(p);
                const effectiveStatus = isPending ? 'pending' : isRejected ? 'rejected' : isSold ? 'sold' : (p.status || 'active');
                const updatedP: Product = {
                  ...p,
                  status: effectiveStatus,
                  isApproved: effectiveStatus === 'active' ? (p.isApproved ?? true) : false,
                  isActive: effectiveStatus === 'active',
                  moderationStatus: effectiveStatus === 'pending' ? 'pending' : effectiveStatus === 'rejected' ? 'rejected' : 'approved',
                  postedAt: p.postedAt || existing?.postedAt || '2026-09-01T12:00:00.000Z',
                  createdAt: p.createdAt || p.postedAt || existing?.createdAt || '2026-09-01T12:00:00.000Z',
                  updatedAt: p.updatedAt || existing?.updatedAt || p.createdAt || p.postedAt || '2026-09-01T12:00:00.000Z',
                  expiresAt: p.expiresAt || existing?.expiresAt || oneYearLater,
                  expiryDate: undefined
                };
                map.set(p.id, existing ? { ...existing, ...updatedP } : updatedP);
              }
            });
          }
        } catch (e) {
          console.error('Error migrating legacy stored products:', e);
        }
        storage.removeItem('marketbd_products_v4');
      }
    }
    return normalizeProductsList(Array.from(map.values()));
  });

  const recomputeMergedProducts = React.useCallback(async () => {
    try {
      const hasServerCatalog = apiProductsRef.current.length > 0;
      const combinedDeleted = new Set<string>([
        ...Array.from(deletedProductIdsRef.current),
        ...Array.from(removedSnapshotIdsRef.current),
      ]);
      const rawMerged = mergeAndDeduplicateProducts({
        canonicalProducts: hasServerCatalog ? [] : mockProductsCacheRef.current,
        supplementalProducts: hasServerCatalog ? [] : liveSyncedProductsCacheRef.current,
        apiProducts: apiProductsRef.current,
        syncProducts: syncProductsRef.current,
        firestoreProducts: firestoreProductsRef.current,
        localCustomProducts: localCustomProductsRef.current,
        deletedIds: combinedDeleted,
        junkIds: KNOWN_JUNK_PRODUCT_IDS,
      });
      const normalized = normalizeProductsList(rawMerged);
      setProducts(prev => {
        if (areProductListsEquivalent(prev, normalized)) return prev;
        persistCompactProductsCache(normalized);
        return normalized;
      });
    } catch {}
  }, []);

  // Hydrate compact local delta cache immediately without downloading 4.1MB static catalog bundles
  useEffect(() => {
    const compactSaved = storage.getItem('marketbd_custom_products_v5');
    if (compactSaved) {
      try {
        const parsed = JSON.parse(compactSaved);
        if (Array.isArray(parsed?.deleted)) {
          recordDeletedIds(parsed.deleted);
        }
        if (Array.isArray(parsed?.custom)) {
          localCustomProductsRef.current = parsed.custom.filter(
            (p: Product) =>
              p &&
              p.id &&
              p.title &&
              p.title.trim() !== '' &&
              !KNOWN_JUNK_PRODUCT_IDS.includes(p.id) &&
              !deletedProductIdsRef.current.has(p.id)
          );
        }
      } catch {}
    }
  }, []);

  // Registered Customer Database State (Synced with Firestore & Server)
  const [registeredUsers, setRegisteredUsersState] = useState<UserProfile[]>(() => {
    try {
      const saved = storage.getItem('marketbd_registered_users');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.error('Error reading stored registered users:', e);
    }
    return INITIAL_REGISTERED_USERS;
  });

  // Super Admin Active Session State (Single-Device Concurrency Control)
  const [adminActiveSession, setAdminActiveSession] = useState<AdminActiveSession | null>(() => {
    try {
      const saved = storage.getItem('marketbd_admin_active_session');
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {}
    return null;
  });

  // Auth refs for functions declared prior to auth state hooks
  const isLoggedInRef = React.useRef<boolean>(false);
  const currentUserRef = React.useRef<UserProfile | null>(null);
  const userRoleRef = React.useRef<'buyer' | 'seller' | 'admin'>('buyer');
  const openAuthModalRef = React.useRef<(purpose?: 'post-ad' | 'general' | 'chat') => void>(() => {});

  // Cloud Realtime Synchronization Engine (Firebase Firestore + Server Sync with Debounce & Circuit Breaker)
  const syncTimeoutMapRef = React.useRef<Map<string, NodeJS.Timeout>>(new Map());

  const syncToCloud = (key: string, data: any) => {
    const safeData =
      key === 'registered_users' && Array.isArray(data)
        ? data.map((u: any) => (u && typeof u === 'object' ? sanitizeUserProfileForCloud(u) : u))
        : data;

    // 1. Debounce and safely sync public settings to Firestore ONLY when Firebase Admin auth is active
    const existingTimeout = syncTimeoutMapRef.current.get(key);
    if (existingTimeout) clearTimeout(existingTimeout);

    const timeout = setTimeout(() => {
      if (isFirebaseAdminUser(auth.currentUser)) {
        safeFirestoreSetDoc(doc(db, 'settings', key), { value: safeData, updatedAt: new Date().toISOString() }, { merge: true })
          .catch(() => {});
        if (key === 'site_maintenance') {
          safeFirestoreSetDoc(doc(db, 'settings', 'siteMaintenance'), { value: safeData, updatedAt: new Date().toISOString() }, { merge: true })
            .catch(() => {});
        }
      }
      syncTimeoutMapRef.current.delete(key);
    }, 400);

    syncTimeoutMapRef.current.set(key, timeout);

    // 2. Instant REST API state sync for 100% reliability
    try {
      fetch('/api/sync/state', {
        method: 'POST',
        headers: getApiAuthHeaders(currentUserRef.current),
        body: JSON.stringify({
          [key]: safeData,
          ...(key === 'site_maintenance' ? { siteMaintenance: safeData } : {}),
          ...(key === 'festival_greeting' ? { festivalGreeting: safeData } : {})
        })
      }).catch(() => {});
    } catch (e) {}
  };

  // Realtime Cloud State Synchronization Across Android App and Website
  useEffect(() => {
    const unsubs: (() => void)[] = [];

    // 1. Lightweight hydration + resume/periodic re-sync from server sync API with 4s timeout guard
    const fetchLiteSyncState = () => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const fetchTimer = controller ? setTimeout(() => controller.abort(), 4000) : null;
      fetch('/api/sync/state?lite=1', {
        cache: 'no-store',
        headers: getApiAuthHeaders(currentUserRef.current, false),
        ...(controller ? { signal: controller.signal } : {})
      })
        .then(res => res.json())
        .then(res => {
          if (fetchTimer) clearTimeout(fetchTimer);
        if (res && res.success && res.data) {
          const d = res.data;
          if (d.adminActiveSession) {
            setAdminActiveSession(d.adminActiveSession);
            storage.setItem('marketbd_admin_active_session', JSON.stringify(d.adminActiveSession));
          }
          const maintenanceData = d.siteMaintenance || d.site_maintenance;
          if (maintenanceData) {
            setSiteMaintenanceState(prev => {
              const merged = { ...prev, ...maintenanceData };
              storage.setItem('marketbd_site_maintenance_v1', JSON.stringify(merged));
              return merged;
            });
          }
          if (d.systemNotice && !('noticeTextBn' in d.systemNotice && d.systemNotice.isEnabled === false && !d.systemNotice.noticeBn)) {
            setSystemNoticeState(prev => {
              const merged = { ...prev, ...d.systemNotice };
              storage.setItem('marketbd_system_notice_v1', JSON.stringify(merged));
              return merged;
            });
          }
          if (d.paymentAccounts) {
            const migrated = storage.getItem('marketbd_payment_defaults_v2_only_bnr') === '1';
            setPaymentAccountsState(prev => {
              const incoming = d.paymentAccounts;
              const merged = {
                ...DEFAULT_PAYMENT_ACCOUNTS,
                ...prev,
                ...incoming,
                bankAccount: {
                  ...DEFAULT_PAYMENT_ACCOUNTS.bankAccount,
                  ...(prev.bankAccount || {}),
                  ...(incoming.bankAccount || {}),
                },
              };
              if (!migrated && incoming.upayEnabled === undefined) {
                merged.upayEnabled = false;
                merged.bankAccount.isEnabled = false;
              }
              storage.setItem('marketbd_payment_accounts_v1', JSON.stringify(merged));
              return merged;
            });
          }
          const incomingClock = d.clockSettings || d.clock_settings;
          if (incomingClock && !isLegacyStaleClockConfig(incomingClock)) {
            setClockSettingsState(prev => {
              const merged = sanitizeIncomingClockSettings(incomingClock, prev);
              storage.setItem('marketbd_clock_settings_v1', JSON.stringify(merged));
              return merged;
            });
          }
          const incomingFestival = d.festivalGreeting || d.festival_greeting;
          if (incomingFestival && typeof incomingFestival === 'object') {
            setFestivalGreetingState(prev => {
              const prevTs = prev?.updatedAt ? Date.parse(String(prev.updatedAt)) : 0;
              const incTs = incomingFestival?.updatedAt ? Date.parse(String(incomingFestival.updatedAt)) : 0;
              if (prevTs > 0 && incTs > 0 && prevTs > incTs) {
                return prev;
              }
              const merged = { ...DEFAULT_FESTIVAL_GREETING, ...prev, ...incomingFestival };
              try {
                storage.setItem('marketbd_festival_greeting_v1', JSON.stringify(merged));
              } catch {}
              return merged;
            });
          }
          if (d.paymentPartners && Array.isArray(d.paymentPartners) && d.paymentPartners.length > 0) {
            const migrated = storage.getItem('marketbd_payment_defaults_v2_only_bnr') === '1';
            const listToUse = !migrated && d.paymentPartners.every((p: any) => p.isEnabled !== false)
              ? DEFAULT_PAYMENT_PARTNERS
              : d.paymentPartners;
            setPaymentPartnersState(listToUse);
            storage.setItem('marketbd_payment_partners_v1', JSON.stringify(listToUse));
          }
          if (d.branding) {
            if (d.branding.customLogoUrl !== undefined) {
              const cloudUrl = normalizeOfficialLogoUrl(d.branding.customLogoUrl, d.branding.logoVersion);
              setCustomLogoUrlState(cloudUrl);
              storage.setItem('marketbd_custom_logo', cloudUrl);
            }
            if (d.branding.watermarkText !== undefined) {
              setWatermarkTextState(d.branding.watermarkText);
              storage.setItem('marketbd_watermark_text', d.branding.watermarkText);
            }
            if (d.branding.watermarkOpacity !== undefined) {
              setWatermarkOpacityState(d.branding.watermarkOpacity);
              storage.setItem('marketbd_watermark_opacity', String(d.branding.watermarkOpacity));
            }
            if (d.branding.isWatermarkEnabled !== undefined) {
              setIsWatermarkEnabledState(d.branding.isWatermarkEnabled);
              storage.setItem('marketbd_watermark_enabled', String(d.branding.isWatermarkEnabled));
            }
          }
          const incomingAppRelease = d.appRelease || d.app_release;
          if (incomingAppRelease) {
            setAppReleaseState(prev => {
              const merged = { ...prev, ...incomingAppRelease };
              const rawUrl = String(merged.apkDownloadUrl || '').trim();
              if (!rawUrl || rawUrl.startsWith('blob:') || rawUrl.includes('.run.app') || rawUrl.includes('marketbd-release-v')) {
                merged.apkDownloadUrl = '/MarketBD.apk';
              }
              storage.setItem('marketbd_app_release', JSON.stringify(merged));
              return merged;
            });
          }
          if (isMarketCategoryList(d.categories)) {
            const normalizedCats = normalizeIncomingCategories(d.categories);
            setCategoriesState(normalizedCats);
            storage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(normalizedCats));
          }
          if (isMarketCategoryList(d.categories_config)) {
            const normalizedCats = normalizeIncomingCategories(d.categories_config);
            setCategoriesState(normalizedCats);
            storage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(normalizedCats));
          }
          if (d.category_image_overrides || d.categoryImageOverrides) {
            const overrides = d.category_image_overrides || d.categoryImageOverrides;
            if (overrides && typeof overrides === 'object') {
              setCategoryImageOverridesState(overrides);
              setGlobalCategoryImageOverrides(overrides);
              storage.setItem('marketbd_category_images_overrides_v1', JSON.stringify(overrides));
            }
          }
          if (Array.isArray(d.deletedProductIds) && d.deletedProductIds.length > 0) {
            recordDeletedIds(d.deletedProductIds);
            setProducts(prev => {
              const filtered = prev.filter(p => !deletedProductIdsRef.current.has(p.id));
              if (filtered.length !== prev.length) {
                persistCompactProductsCache(filtered);
                return filtered;
              }
              return prev;
            });
          }
          if (d.marketplace_products && Array.isArray(d.marketplace_products) && d.marketplace_products.length > 0) {
            syncProductsRef.current = d.marketplace_products;
            recomputeMergedProducts();
          }
          if (d.registered_users && Array.isArray(d.registered_users) && d.registered_users.length > 0) {
            setRegisteredUsersState(prev => {
              const map = new Map<string, UserProfile>();
              (Array.isArray(prev) ? prev : []).forEach(u => { if (u && (u.id || u.phone)) map.set(u.id || u.phone, u); });
              d.registered_users.forEach((u: UserProfile) => {
                if (u && (u.id || u.phone)) {
                  const key = u.id || u.phone;
                  const existing = map.get(key);
                  const password = u.password || existing?.password;
                  map.set(key, existing ? { ...existing, ...u, password } : { ...u, password });
                }
              });
              const merged = Array.from(map.values());
              storage.setItem('marketbd_registered_users', JSON.stringify(merged));
              return merged;
            });
          }
          if (d.product_reactions && typeof d.product_reactions === 'object') {
            setReactions(prev => {
              const merged = mergeServerReactionCounts(prev, d.product_reactions);
              storage.setItem(REACTIONS_STORAGE_KEY, JSON.stringify(merged));
              return merged;
            });
          }
        }
      })
      .catch(() => {});
    };

    fetchLiteSyncState();

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const handleVisibilityOrFocus = () => {
        if (document.visibilityState === 'visible') {
          fetchLiteSyncState();
        }
      };
      const handleAndroidAppResume = () => {
        fetchLiteSyncState();
      };
      document.addEventListener('visibilitychange', handleVisibilityOrFocus);
      window.addEventListener('focus', handleAndroidAppResume);
      window.addEventListener('marketbd:app_resumed', handleAndroidAppResume);
      const syncPollTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          fetchLiteSyncState();
        }
      }, 45_000);
      unsubs.push(() => {
        document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
        window.removeEventListener('focus', handleAndroidAppResume);
        window.removeEventListener('marketbd:app_resumed', handleAndroidAppResume);
        window.clearInterval(syncPollTimer);
      });
    }

    // Immediately reconcile compact server REST products catalog on mount so Web & Android open fast
    refreshProducts().catch(() => {});

    // 2. Defer attaching heavy Firestore onSnapshot streams until after initial paint & API hydration
    let cancelledRealtime = false;
    const firestoreAttachTimer = window.setTimeout(() => {
      if (cancelledRealtime) return;
      try {
        const unsubMaintenance = onSnapshot(doc(db, 'settings', 'site_maintenance'), (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.data()?.value || snapshot.data();
          if (val) {
            setSiteMaintenanceState(prev => {
              const merged = { ...prev, ...val };
              storage.setItem('marketbd_site_maintenance_v1', JSON.stringify(merged));
              return merged;
            });
          }
        }
      }, (err) => console.log('Maintenance listener notice:', err));
      unsubs.push(unsubMaintenance);

      const unsubNotice = onSnapshot(doc(db, 'settings', 'system_notice'), (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.data()?.value || snapshot.data();
          if (val) {
            setSystemNoticeState(prev => {
              const merged = { ...prev, ...val };
              storage.setItem('marketbd_system_notice_v1', JSON.stringify(merged));
              return merged;
            });
          }
        }
      }, (err) => console.log('Notice listener notice:', err));
      unsubs.push(unsubNotice);

      const unsubPay = onSnapshot(doc(db, 'settings', 'payment_accounts'), (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.data()?.value || snapshot.data();
          if (val) {
            setPaymentAccountsState(prev => {
              const merged = { ...prev, ...val };
              storage.setItem('marketbd_payment_accounts_v1', JSON.stringify(merged));
              return merged;
            });
          }
        }
      }, (err) => console.log('Payment listener notice:', err));
      unsubs.push(unsubPay);

      const unsubClock = onSnapshot(doc(db, 'settings', 'clock_settings'), (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.data()?.value || snapshot.data();
          if (val && !isLegacyStaleClockConfig(val)) {
            setClockSettingsState(prev => {
              const merged = sanitizeIncomingClockSettings(val, prev);
              storage.setItem('marketbd_clock_settings_v1', JSON.stringify(merged));
              return merged;
            });
          }
        }
      }, (err) => console.log('Clock listener notice:', err));
      unsubs.push(unsubClock);

      const unsubFestival = onSnapshot(doc(db, 'settings', 'festival_greeting'), (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.data()?.value || snapshot.data();
          if (val && typeof val === 'object') {
            setFestivalGreetingState(prev => {
              const prevTs = prev?.updatedAt ? Date.parse(String(prev.updatedAt)) : 0;
              const incTs = val?.updatedAt ? Date.parse(String(val.updatedAt)) : 0;
              if (prevTs > 0 && (Number.isNaN(incTs) || incTs <= 0 || prevTs > incTs)) {
                return prev;
              }
              const merged = { ...DEFAULT_FESTIVAL_GREETING, ...prev, ...val };
              try {
                storage.setItem('marketbd_festival_greeting_v1', JSON.stringify(merged));
              } catch {}
              return merged;
            });
          }
        }
      }, (err) => console.log('Festival greeting listener notice:', err));
      unsubs.push(unsubFestival);

      const unsubPartners = onSnapshot(doc(db, 'settings', 'payment_partners'), (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.data()?.value;
          if (val && Array.isArray(val) && val.length > 0) {
            setPaymentPartnersState(val);
            storage.setItem('marketbd_payment_partners_v1', JSON.stringify(val));
          }
        }
      }, (err) => console.log('Partners listener notice:', err));
      unsubs.push(unsubPartners);

      const unsubBranding = onSnapshot(doc(db, 'settings', 'branding'), (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.data()?.value || snapshot.data();
          if (val) {
            if (val.customLogoUrl !== undefined) {
              const cloudUrl = normalizeOfficialLogoUrl(val.customLogoUrl, val.logoVersion);
              setCustomLogoUrlState(cloudUrl);
              storage.setItem('marketbd_custom_logo', cloudUrl);
            }
            if (val.watermarkText !== undefined) {
              setWatermarkTextState(val.watermarkText);
              storage.setItem('marketbd_watermark_text', val.watermarkText);
            }
            if (val.watermarkOpacity !== undefined) {
              setWatermarkOpacityState(val.watermarkOpacity);
              storage.setItem('marketbd_watermark_opacity', String(val.watermarkOpacity));
            }
            if (val.isWatermarkEnabled !== undefined) {
              setIsWatermarkEnabledState(val.isWatermarkEnabled);
              storage.setItem('marketbd_watermark_enabled', String(val.isWatermarkEnabled));
            }
          }
        }
      }, (err) => console.log('Branding listener notice:', err));
      unsubs.push(unsubBranding);

      const unsubApp = onSnapshot(doc(db, 'settings', 'app_release'), (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.data()?.value || snapshot.data();
          if (val) {
            setAppReleaseState(prev => {
              const merged = { ...prev, ...val };
              const rawUrl = String(merged.apkDownloadUrl || '').trim();
              if (!rawUrl || rawUrl.startsWith('blob:') || rawUrl.includes('.run.app') || rawUrl.includes('marketbd-release-v')) {
                merged.apkDownloadUrl = '/MarketBD.apk';
              }
              storage.setItem('marketbd_app_release', JSON.stringify(merged));
              return merged;
            });
          }
        }
      }, (err) => console.log('App release listener notice:', err));
      unsubs.push(unsubApp);

      // One-time-per-session legacy migration check (Firebase Admin only)
      if (
        isFirebaseAdminUser(auth.currentUser) &&
        (typeof sessionStorage === 'undefined' || !sessionStorage.getItem('marketbd_legacy_products_checked'))
      ) {
        if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('marketbd_legacy_products_checked', '1');
        getDoc(doc(db, 'settings', 'marketplace_products')).then(snap => {
          if (snap.exists() && isFirebaseAdminUser(auth.currentUser)) {
            const legacyArr = snap.data()?.value;
            if (Array.isArray(legacyArr) && legacyArr.length > 0 && legacyArr.length <= 30) {
              legacyArr.forEach((legacyItem: Product) => {
                if (legacyItem && isValidFirestoreDocId(legacyItem.id) && legacyItem.title) {
                  safeFirestoreSetDoc(
                    doc(db, 'products', legacyItem.id),
                    { ...legacyItem, title: String(legacyItem.title).slice(0, 200) },
                    { merge: true }
                  ).catch(() => {});
                }
              });
            }
          }
        }).catch(() => {});
      }

      // Shared tombstone listener: ensures deletions made on Android or Web propagate to all devices immediately
      const unsubDeletedProducts = onSnapshot(doc(db, 'settings', 'deleted_products'), (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          const ids = Array.isArray(data?.ids) ? data.ids : (Array.isArray(data?.value) ? data.value : []);
          if (Array.isArray(ids) && ids.length > 0) {
            recordDeletedIds(ids);
            setProducts(prev => {
              const filtered = prev.filter(p => !deletedProductIdsRef.current.has(p.id));
              if (filtered.length !== prev.length) {
                persistCompactProductsCache(filtered);
                return filtered;
              }
              return prev;
            });
          }
        }
      }, () => {});
      unsubs.push(unsubDeletedProducts);

      // Authoritative Realtime listener for individual documents in 'products' Firestore collection (Direct Android & Web sync)
      const unsubProductsCol = onSnapshot(collection(db, 'products'), (snapshot) => {
        const cloudAds: Product[] = [];
        const softDeletedInCloud: string[] = [];
        const docsNeedingSellerRepair: Product[] = [];
        snapshot.forEach(docSnap => {
          const data = docSnap.data() as Product & { isDeleted?: boolean };
          if (data && docSnap.id) {
            if (data.isDeleted === true || (data.status as string) === 'deleted') {
              softDeletedInCloud.push(docSnap.id);
            } else {
              const rawDoc: Product = { ...data, id: docSnap.id };
              const cleanedDoc = sanitizeProductSellerForPublic(rawDoc);
              if (
                isAdminOrSuperAdminSeller(rawDoc.seller, rawDoc.sellerId) ||
                Boolean(DEDICATED_REPLACEMENT_SELLERS[docSnap.id] && rawDoc.seller?.id !== cleanedDoc.seller?.id)
              ) {
                docsNeedingSellerRepair.push(cleanedDoc);
              }
              cloudAds.push(cleanedDoc);
            }
          }
        });
        if (
          docsNeedingSellerRepair.length > 0 &&
          isFirebaseAdminUser(auth.currentUser) &&
          !(window as any).__marketbdSuperAdminAdsRepaired
        ) {
          (window as any).__marketbdSuperAdminAdsRepaired = true;
          docsNeedingSellerRepair.slice(0, 25).forEach((repaired) => {
            safeFirestoreSetDoc(
              doc(db, 'products', repaired.id),
              {
                seller: repaired.seller,
                sellerId: repaired.seller.id,
                updatedAt: new Date().toISOString(),
              },
              { merge: true }
            ).catch(() => {});
          });
        }
        if (softDeletedInCloud.length > 0) {
          recordDeletedIds(softDeletedInCloud);
        }
        const docChanges = snapshot.docChanges();
        const removedInSnapshot = new Set<string>();
        docChanges.forEach(change => {
          if (change.type === 'removed') {
            removedInSnapshot.add(change.doc.id);
          }
        });

        // Cross-Device Realtime Live Notification Trigger:
        // Detects when any ad posted from this device/account transitions to active/approved
        try {
          const myPostedAdsRaw = storage.getItem('marketbd_my_posted_ads');
          const myPostedAds: string[] = myPostedAdsRaw ? JSON.parse(myPostedAdsRaw) : [];
          
          cloudAds.forEach(ca => {
            const isMine = (
              myPostedAds.includes(ca.id) ||
              (currentUser?.email && ca.seller?.email === currentUser.email) ||
              (currentUser?.phone && ca.seller?.phone === currentUser.phone)
            );

            if (isMine && (ca.status === 'active' || ca.isApproved) && !storage.getItem('marketbd_notified_live_' + ca.id)) {
              storage.setItem('marketbd_notified_live_' + ca.id, 'true');
              const liveTitle = language === 'bn' ? '🎉 বিজ্ঞাপন এখন লাইভ!' : '🎉 Your advertisement is now live!';
              const liveMsg = language === 'bn' 
                ? `আপনার "${ca.title}" বিজ্ঞাপনটি সফলভাবে অনুমোদিত হয়েছে এবং ক্রেতাদের জন্য লাইভ প্রদর্শিত হচ্ছে।`
                : `Your advertisement "${ca.title}" has been approved and is now live.`;

              const notifId = 'notif-live-' + ca.id;
              setNotifications(prev => {
                if (prev.some(n => n.id === notifId)) return prev;
                return [
                  {
                    id: notifId,
                    title: liveTitle,
                    message: liveMsg,
                    time: 'Just now',
                    isRead: false,
                    type: 'approval'
                  },
                  ...prev
                ];
              });

              sendLocalBrowserPushNotification({
                title: liveTitle,
                body: liveMsg,
                url: `#/product/${ca.id}`
              });
            }
          });
        } catch (e) {
          console.warn('Realtime live notification check note:', e);
        }

        firestoreProductsRef.current = cloudAds;
        removedInSnapshot.forEach(id => removedSnapshotIdsRef.current.add(id));
        cloudAds.forEach(ca => {
          if (ca?.id) removedSnapshotIdsRef.current.delete(ca.id);
        });
        recomputeMergedProducts();
      }, (err) => {
        console.log('Products collection listener notice:', err);
        // Fallback to REST endpoint when Firestore listener hits quota or offline limits
        refreshProducts().catch(() => {});
      });
      unsubs.push(unsubProductsCol);

      const unsubCategories = onSnapshot(doc(db, 'settings', 'categories_config'), (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.data()?.value;
          if (isMarketCategoryList(val)) {
            const normalizedCats = normalizeIncomingCategories(val);
            setCategoriesState(normalizedCats);
            storage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(normalizedCats));
          }
        }
      }, (err) => console.log('Categories listener notice:', err));
      unsubs.push(unsubCategories);

      const unsubImageOverrides = onSnapshot(doc(db, 'settings', 'category_image_overrides'), (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.data()?.value || snapshot.data();
          if (val && typeof val === 'object') {
            setCategoryImageOverridesState(val);
            setGlobalCategoryImageOverrides(val);
            storage.setItem('marketbd_category_images_overrides_v1', JSON.stringify(val));
          }
        }
      }, (err) => console.log('Image overrides listener notice:', err));
      unsubs.push(unsubImageOverrides);

      const unsubUsers = onSnapshot(doc(db, 'settings', 'registered_users'), (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.data()?.value;
          if (Array.isArray(val) && val.length > 0) {
            setRegisteredUsersState(prev => {
              const map = new Map<string, UserProfile>();
              (Array.isArray(prev) ? prev : []).forEach(u => { if (u && (u.id || u.phone)) map.set(u.id || u.phone, u); });
              val.forEach((u: UserProfile) => {
                if (u && (u.id || u.phone)) {
                  const key = u.id || u.phone;
                  const existing = map.get(key);
                  const password = u.password || existing?.password;
                  map.set(key, existing ? { ...existing, ...u, password } : { ...u, password });
                }
              });
              const merged = Array.from(map.values());
              storage.setItem('marketbd_registered_users', JSON.stringify(merged));
              return merged;
            });
          }
        }
      }, () => {});
      unsubs.push(unsubUsers);

      // Note: user_notifications listener is attached inside Firebase Auth listener when signed in to conserve Firestore read quota

      // Explicit Super Admin Remote Session Revocation Listener (triggers ONLY when
      // an admin explicitly presses "Terminate Other Sessions", never on normal web/Android login).
      const unsubAdminSession = onSnapshot(doc(db, 'settings', 'admin_active_session'), (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.data()?.value as (AdminActiveSession & { revokedBeforeMs?: number }) | undefined;
          if (val && val.sessionToken) {
            setAdminActiveSession(val);
            storage.setItem('marketbd_admin_active_session', JSON.stringify(val));

            const localAdminToken = storage.getItem('marketbd_admin_session_token');
            const localUserRole = storage.getItem('marketbd_user_role');
            const localLoginAtMs = Number(storage.getItem('marketbd_admin_login_at_ms') || 0);
            const revokedBeforeMs = Number(val.revokedBeforeMs || 0);
            if (
              localUserRole === 'admin' &&
              localAdminToken &&
              val.sessionToken !== localAdminToken &&
              revokedBeforeMs > 0 &&
              localLoginAtMs > 0 &&
              localLoginAtMs < revokedBeforeMs
            ) {
              console.warn('[Admin Security] Admin session revoked remotely via Terminate Other Sessions.');
              storage.removeItem('marketbd_is_logged_in');
              storage.removeItem('marketbd_user_role');
              storage.removeItem('marketbd_auth_user');
              storage.removeItem('marketbd_admin_session_token');
              storage.removeItem('marketbd_admin_login_at_ms');
              setIsLoggedIn(false);
              setUserRole('buyer');
              setCurrentUser(null);
              setActiveTab('home');
            }
          }
        }
      }, () => {});
      unsubs.push(unsubAdminSession);
      } catch (e) {
        console.log('Error initializing realtime listeners:', e);
      }
    }, 900);

    return () => {
      cancelledRealtime = true;
      window.clearTimeout(firestoreAttachTimer);
      unsubs.forEach(u => {
        try { u(); } catch (e) {}
      });
    };
  }, []);

  // 3. Dedicated Firebase Auth State Persistence & Profile Synchronization Listener
  useEffect(() => {
    let isMounted = true;
    let unsubUserDoc: (() => void) | null = null;
    let unsubScopedNotifications: (() => void) | null = null;
    let unsubBroadcastNotifications: (() => void) | null = null;

    // Clear any stale 2FA lock left behind by a mid-OTP page refresh
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage?.removeItem('marketbd_2fa_pending');
      } catch {}
    }

    const readStoredAdminCandidate = (): {
      parsed: UserProfile | null;
      adminToken: string | null;
    } => {
      const adminToken = storage.getItem('marketbd_admin_session_token');
      if (storage.getItem('marketbd_is_logged_in') !== 'true') {
        return { parsed: null, adminToken };
      }
      const savedAuth = storage.getItem('marketbd_auth_user');
      if (!savedAuth) return { parsed: null, adminToken };
      try {
        const parsed = JSON.parse(savedAuth) as UserProfile;
        if (parsed && typeof parsed.id === 'string' && parsed.id.trim() && !parsed.isBlocked && parsed.status !== 'blocked') {
          return { parsed, adminToken };
        }
      } catch {}
      return { parsed: null, adminToken };
    };

    const handleIncomingFirestoreNotif = (docId: string, data: any) => {
      if (!data) return;
      const resolvedLink = data.link || (data.targetProductId ? `#/product/${data.targetProductId}` : '#/home');
      setNotifications(prev => {
        if (prev.some(n => n.id === docId)) return prev;
        return [
          {
            id: docId,
            title: data.title || 'বিজ্ঞাপন আপডেট',
            message: data.message || '',
            time: 'Just now',
            isRead: Boolean(data.isRead),
            type: data.type || 'approval',
            link: resolvedLink
          },
          ...prev
        ];
      });
      if (!data.isRead && !storage.getItem('marketbd_notif_seen_' + docId)) {
        storage.setItem('marketbd_notif_seen_' + docId, 'true');
        sendLocalBrowserPushNotification({
          title: data.title || 'বিজ্ঞাপন আপডেট',
          body: data.message || '',
          url: resolvedLink,
          category: data.category,
          dedupKey: data.dedupKey || docId
        });
      }
    };

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (!isMounted) return;

      const { parsed: storedProfile, adminToken } = readStoredAdminCandidate();

      if (fbUser && shouldPreserveStoredAdminOverFirebase(storedProfile, adminToken, fbUser)) {
        // An active verified Admin Portal ('admin-master') session exists while Firebase Auth
        // holds a separate/unverified cached session; do NOT downgrade or overwrite Admin access.
        setCurrentUser(storedProfile!);
        setIsLoggedIn(true);
        setUserRole('admin');
        return;
      }

      if (fbUser) {
        // User is authenticated via Firebase Auth (Google, Phone, Email/Password)
        try {
          if (unsubUserDoc) {
            unsubUserDoc();
            unsubUserDoc = null;
          }
          if (unsubScopedNotifications) {
            unsubScopedNotifications();
            unsubScopedNotifications = null;
          }
          if (unsubBroadcastNotifications) {
            unsubBroadcastNotifications();
            unsubBroadcastNotifications = null;
          }

          unsubScopedNotifications = onSnapshot(
            query(collection(db, 'user_notifications'), where('userId', '==', fbUser.uid)),
            (snapshot) => {
              if (!isMounted) return;
              try {
                snapshot.docChanges().forEach(change => {
                  if (change.type === 'added' || change.type === 'modified') {
                    handleIncomingFirestoreNotif(change.doc.id, change.doc.data());
                  }
                });
              } catch {}
            },
            () => {}
          );

          unsubBroadcastNotifications = onSnapshot(
            query(collection(db, 'user_notifications'), where('userId', '==', 'all')),
            (snapshot) => {
              if (!isMounted) return;
              try {
                snapshot.docChanges().forEach(change => {
                  if (change.type === 'added') {
                    handleIncomingFirestoreNotif(change.doc.id, change.doc.data());
                  }
                });
              } catch {}
            },
            () => {}
          );

          unsubUserDoc = onSnapshot(doc(db, 'users', fbUser.uid), (docSnap) => {
            if (!isMounted) return;

            const latestStored = readStoredAdminCandidate();
            if (shouldPreserveStoredAdminOverFirebase(latestStored.parsed, latestStored.adminToken, fbUser)) {
              setCurrentUser(latestStored.parsed!);
              setIsLoggedIn(true);
              setUserRole('admin');
              return;
            }

            let profile: UserProfile;
            if (docSnap.exists()) {
              const data = docSnap.data() as UserProfile;
              const effectiveRole = resolveFirebaseUserEffectiveRole(
                fbUser,
                data,
                latestStored.parsed,
                latestStored.adminToken
              );
              profile = {
                id: fbUser.uid,
                name: data.name || fbUser.displayName || fbUser.email?.split('@')[0] || 'MarketBD User',
                phone: data.phone || fbUser.phoneNumber || '',
                email: data.email || fbUser.email || '',
                role: effectiveRole,
                gender: data.gender || 'male',
                isVerified: data.isVerified ?? true,
                isBlocked: data.isBlocked ?? false,
                status: data.status || 'active',
                registeredAt: data.registeredAt || fbUser.metadata.creationTime || new Date().toISOString(),
                avatar: data.avatar || fbUser.photoURL || undefined,
                authProvider: data.authProvider || fbUser.providerData?.[0]?.providerId || 'firebase',
                location: data.location,
                tradeLicense: data.tradeLicense,
                nidNumber: data.nidNumber,
                notes: data.notes
              };
            } else {
              const effectiveRole = resolveFirebaseUserEffectiveRole(
                fbUser,
                null,
                latestStored.parsed,
                latestStored.adminToken
              );
              // Create default profile for this Firebase Auth user
              profile = {
                id: fbUser.uid,
                name: String(fbUser.displayName || (fbUser.email ? fbUser.email.split('@')[0] : 'MarketBD User')).slice(0, 100),
                phone: fbUser.phoneNumber || '',
                email: fbUser.email || '',
                role: effectiveRole,
                gender: 'male',
                isVerified: true,
                isBlocked: false,
                status: 'active',
                registeredAt: fbUser.metadata.creationTime || new Date().toISOString(),
                avatar: fbUser.photoURL || undefined,
                authProvider: fbUser.providerData?.[0]?.providerId || 'firebase'
              };
              if (canWriteUserDocToFirestore(fbUser.uid, fbUser)) {
                safeFirestoreSetDoc(doc(db, 'users', fbUser.uid), sanitizeUserProfileForCloud(profile), { merge: true }).catch(() => {});
              }
            }

            if (profile.isBlocked || profile.status === 'blocked') {
              signOut(auth).catch(() => {});
              setIsLoggedIn(false);
              setUserRole('buyer');
              setCurrentUser(null);
              storage.removeItem('marketbd_is_logged_in');
              storage.removeItem('marketbd_user_role');
              storage.removeItem('marketbd_auth_user');
              return;
            }

            if (typeof window !== 'undefined' && window.sessionStorage?.getItem('marketbd_2fa_pending') === 'true') {
              return;
            }

            setCurrentUser(profile);
            setIsLoggedIn(true);
            setUserRole(profile.role || 'seller');

            // Sync session to localStorage
            storage.setItem('marketbd_is_logged_in', 'true');
            storage.setItem('marketbd_user_role', profile.role || 'seller');
            storage.setItem('marketbd_auth_user', JSON.stringify(sanitizeUserProfileForCloud(profile)));

            // Once per session: Admin backfills Firestore /users into settings/registered_users, phone_registry & server index
            if (isFirebaseAdminUser(fbUser) && !(window as any).__marketbdAdminDirSynced) {
              (window as any).__marketbdAdminDirSynced = true;
              getDocs(collection(db, 'users'))
                .then(async (usersSnap) => {
                  const firestoreUsers = usersSnap.docs.map(d => ({
                    id: d.id,
                    ...(d.data() as any),
                  }));
                  if (firestoreUsers.length === 0) return;

                  setRegisteredUsersState(prev => {
                    const map = new Map<string, UserProfile>();
                    (Array.isArray(prev) ? prev : []).forEach(u => {
                      if (u && (u.id || u.phone)) map.set(u.id || u.phone, u);
                    });
                    firestoreUsers.forEach((u: any) => {
                      const key = u.id || u.phone;
                      if (!key) return;
                      const existing = map.get(key);
                      const pw = u.password || existing?.password;
                      map.set(key, existing ? { ...existing, ...u, ...(pw ? { password: pw } : {}) } : u);
                    });
                    const merged = Array.from(map.values());
                    storage.setItem('marketbd_registered_users', JSON.stringify(merged));
                    syncToCloud('registered_users', merged);
                    syncRegisteredAccountIndex({
                      entries: merged.slice(0, 500).map(u => ({
                        phone: toCanonicalBDPhone(u.phone) || u.phone || undefined,
                        email: u.email || undefined,
                        authEmailHint: u.email || undefined,
                        uid: u.id,
                        name: u.name,
                        authProvider: u.authProvider,
                        isBlocked: Boolean(u.isBlocked || u.status === 'blocked'),
                        blockedReason: u.blockedReason,
                      })),
                    }).catch(() => {});
                    return merged;
                  });

                  for (const u of firestoreUsers.slice(0, 40)) {
                    const cPhone = toCanonicalBDPhone(u.phone);
                    if (!cPhone) continue;
                    const hash = await computePhoneRegistryHash(cPhone);
                    if (!hash) continue;
                    await safeFirestoreSetDoc(
                      doc(db, 'phone_registry', hash),
                      {
                        registered: true,
                        uid: String(u.id || '').slice(0, 128),
                        ...(u.email ? { authEmailHint: String(u.email).trim().toLowerCase().slice(0, 160) } : {}),
                        hasEmail: Boolean(u.email && !String(u.email).toLowerCase().endsWith('@marketbd.net')),
                        authProvider: String(u.authProvider || 'firebase').slice(0, 40),
                        isBlocked: Boolean(u.isBlocked || u.status === 'blocked'),
                        ...(u.blockedReason ? { blockedReason: String(u.blockedReason).slice(0, 240) } : {}),
                        updatedAt: new Date().toISOString(),
                      },
                      { merge: true }
                    ).catch(() => {});
                  }
                })
                .catch(() => {});
            }
          }, (err) => {
            if (err?.code !== 'cancelled') {
              console.warn('[Firebase Auth] Firestore user profile sync notice:', err?.message || err);
            }
          });
        } catch (e) {
          console.warn('[Firebase Auth] State restoration error:', e);
        }
      } else {
        // fbUser is null (Firebase Auth is either initializing async from IndexedDB or user logged in via phone/OTP/saved session)
        if (unsubUserDoc) {
          unsubUserDoc();
          unsubUserDoc = null;
        }
        if (unsubScopedNotifications) {
          unsubScopedNotifications();
          unsubScopedNotifications = null;
        }
        if (unsubBroadcastNotifications) {
          unsubBroadcastNotifications();
          unsubBroadcastNotifications = null;
        }

        // Maintain persistent login session across page refreshes only if both login flag and valid user record exist
        const savedAuth = storage.getItem('marketbd_auth_user');
        const isLoggedInFlag = storage.getItem('marketbd_is_logged_in') === 'true';
        const savedAdminToken = storage.getItem('marketbd_admin_session_token');

        if (savedAuth && isLoggedInFlag) {
          try {
            const parsed: UserProfile = JSON.parse(savedAuth);
            if (parsed && typeof parsed.id === 'string' && parsed.id.trim() && !parsed.isBlocked && parsed.status !== 'blocked') {
              if (parsed.role === 'admin' && !isVerifiedStoredAdminProfile(parsed, savedAdminToken)) {
                parsed.role = 'seller';
              }
              setCurrentUser(parsed);
              setIsLoggedIn(true);
              setUserRole(parsed.role || 'seller');
              return;
            }
          } catch (e) {
            console.warn('[Session Persistence] Failed to restore local user session:', e);
          }
        }

        // Clear partial/stale auth state when no valid session exists
        setCurrentUser(null);
        setIsLoggedIn(false);
        setUserRole('buyer');
        storage.removeItem('marketbd_is_logged_in');
        storage.removeItem('marketbd_user_role');
        storage.removeItem('marketbd_auth_user');
      }
    });

    return () => {
      isMounted = false;
      unsubAuth();
      if (unsubUserDoc) unsubUserDoc();
      if (unsubScopedNotifications) unsubScopedNotifications();
      if (unsubBroadcastNotifications) unsubBroadcastNotifications();
    };
  }, []);

  // Manual / Pull-to-Refresh listings updater (uses slim ?compact=1 payload & falls back offline)
  const refreshProducts = async (): Promise<void> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
    try {
      const res = await fetch('/api/products?compact=1', {
        cache: 'no-store',
        headers: getApiAuthHeaders(currentUserRef.current, false),
        ...(controller ? { signal: controller.signal } : {})
      });
      if (timer) clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.deletedIds) && data.deletedIds.length > 0) {
          recordDeletedIds(data.deletedIds);
        }
        const productArray = Array.isArray(data.data) ? data.data : (Array.isArray(data.products) ? data.products : (Array.isArray(data) ? data : null));
        if (productArray && productArray.length > 0) {
          apiProductsRef.current = productArray;
          await recomputeMergedProducts();
          return;
        }
      }
    } catch (e) {
      if (timer) clearTimeout(timer);
      console.warn('Error manual refreshing products:', e);
    }

    if (apiProductsRef.current.length === 0) {
      await ensureCanonicalProducts();
      await recomputeMergedProducts();
    }
  };

  // Persist compact custom-products delta cleanly without flooding /api/products/sync on mount
  useEffect(() => {
    const t = setTimeout(() => {
      persistCompactProductsCache(products);
    }, 400);
    return () => clearTimeout(t);
  }, [products]);

  // Defer Web Push Notification permission prompt so first paint on Android WebView is unblocked
  useEffect(() => {
    const t = setTimeout(() => {
      requestWebPushPermission().then(granted => {
        if (granted && isLoggedInRef.current && currentUserRef.current?.id) {
          registerAndSyncDeviceToken({
            id: currentUserRef.current.id,
            phone: currentUserRef.current.phone,
            email: currentUserRef.current.email,
            role: currentUserRef.current.role
          }).catch(() => {});
        }
      });
    }, 4000);
    return () => clearTimeout(t);
  }, []);

  // Automated Ad Expiry Check (Cron Job Simulation)
  useEffect(() => {
    const { updatedProducts, expiredCount, newNotifications } = checkAndExpireAds(products);
    if (expiredCount > 0) {
      setProducts(updatedProducts);
      if (newNotifications.length > 0) {
        setNotifications(prev => [...newNotifications, ...prev]);
        newNotifications.forEach(n => {
          sendLocalBrowserPushNotification({
            title: n.title,
            body: n.message
          });
        });
      }
    }
  }, []);

  // Automated 30-Minute Ad Auto-Approval Engine (Admin Review Timeout)
  useEffect(() => {
    const AUTO_APPROVE_MS = 30 * 60 * 1000; // 30 minutes limit

    const interval = setInterval(() => {
      const now = Date.now();

      setProducts(prevProducts => {
        let hasChanges = false;
        const autoApprovedNotifs: AppNotification[] = [];
        const newlyApprovedProducts: Product[] = [];

        const updated = prevProducts.map(product => {
          if (product.status === 'pending') {
            const postedTime = new Date(product.postedAt).getTime();
            const elapsed = now - (isNaN(postedTime) ? now : postedTime);

            if (elapsed >= AUTO_APPROVE_MS) {
              hasChanges = true;
              const notifId = 'notif-live-' + product.id;
              const notifTitle = language === 'bn' ? 'বিজ্ঞাপন এখন লাইভ' : 'Your advertisement is now live.';
              const notifMsg = language === 'bn'
                ? `আপনার "${product.title}" বিজ্ঞাপনটি এখন লাইভ হয়েছে।`
                : `Your advertisement "${product.title}" is now live.`;

              autoApprovedNotifs.push({
                id: notifId,
                title: notifTitle,
                message: notifMsg,
                time: 'Just now',
                isRead: false,
                type: 'approval',
                link: `#/product/${product.id}`
              });

              const approvedItem: Product = makeApprovedProduct(product, 'system.auto_approve@marketbd.net');
              newlyApprovedProducts.push(approvedItem);
              return approvedItem;
            }
          }
          return product;
        });

        if (hasChanges) {
          if (autoApprovedNotifs.length > 0) {
            const meId = currentUserRef.current?.id;
            const myNotifs = autoApprovedNotifs.filter((n, idx) => {
              const p = newlyApprovedProducts[idx];
              const sellerId = p?.sellerId || p?.seller?.id;
              return meId && sellerId === meId;
            });
            if (myNotifs.length > 0) {
              setNotifications(prev => {
                const freshNotifs = myNotifs.filter(n => !prev.some(p => p.id === n.id));
                if (freshNotifs.length === 0) return prev;
                return [...freshNotifs, ...prev];
              });
              myNotifs.forEach(n => {
                sendLocalBrowserPushNotification({
                  title: n.title,
                  body: n.message,
                  url: n.link,
                  category: 'ad_live',
                  dedupKey: n.id
                });
              });
            }
          }
          try {
            persistCompactProductsCache(updated);
            // Safely sync ONLY newly approved ads to Firestore (Firebase Admin only) and REST API + dispatch seller push
            newlyApprovedProducts.forEach(p => {
              const sellerId = p.sellerId || p.seller?.id;
              const notifId = makeSafeFirestoreId(`notif_live_${p.id}`, 'notif_live');
              const title = language === 'bn' ? '🎉 বিজ্ঞাপন এখন লাইভ!' : '🎉 Your advertisement is now live!';
              const message = language === 'bn'
                ? `আপনার "${p.title}" বিজ্ঞাপনটি এখন লাইভ হয়েছে।`
                : `Your advertisement "${p.title}" is now live.`;

              if (isFirebaseAdminUser(auth.currentUser) && isValidFirestoreDocId(p.id)) {
                safeFirestoreSetDoc(
                  doc(db, 'products', p.id),
                  { ...p, title: String(p.title || 'MarketBD Ad').slice(0, 200) },
                  { merge: true }
                ).catch(() => {});
              }
              fetch('/api/products/' + p.id, {
                method: 'PUT',
                headers: getApiAuthHeaders(currentUserRef.current),
                body: JSON.stringify(p)
              }).catch(() => {});

              if (sellerId) {
                dispatchFreePushEvent({
                  category: 'ad_live',
                  targetUserId: sellerId,
                  targetPhone: p.seller?.phone,
                  targetEmail: p.seller?.email,
                  title,
                  body: message,
                  route: `#/product/${p.id}`,
                  entityId: p.id,
                  dedupKey: `ad_live_${p.id}`
                }).catch(() => {});

                if (canWriteNotificationToFirestore(notifId, sellerId, 'approval')) {
                  safeFirestoreSetDoc(
                    doc(db, 'user_notifications', notifId),
                    {
                      id: notifId,
                      userId: String(sellerId).slice(0, 128),
                      category: 'ad_live',
                      type: 'approval',
                      title: title.slice(0, 200),
                      message: message.slice(0, 1000),
                      link: `#/product/${p.id}`.slice(0, 300),
                      targetProductId: p.id,
                      dedupKey: `ad_live_${p.id}`,
                      isRead: false,
                      time: new Date().toISOString()
                    },
                    { merge: true }
                  ).catch(() => {});
                }
              }
            });
          } catch (e) {
            console.error('Error saving auto-approved products:', e);
          }
          return updated;
        }

        return prevProducts;
      });
    }, 15000); // Check every 15 seconds

    return () => clearInterval(interval);
  }, [language]);

  const forceAutoApproveAllPending = (productId?: string) => {
    if (!isEffectiveAdmin(isLoggedInRef.current, currentUserRef.current, userRoleRef.current)) return;
    setProducts(prevProducts => {
      const liveNotifs: AppNotification[] = [];
      const newlyApproved: Product[] = [];

      const updated = prevProducts.map(product => {
        if (product.status === 'pending' && (!productId || product.id === productId)) {
          const notifId = 'notif-live-' + product.id;
          const notifTitle = language === 'bn' ? 'বিজ্ঞাপন এখন লাইভ' : 'Your advertisement is now live.';
          const notifMsg = language === 'bn'
            ? `আপনার "${product.title}" বিজ্ঞাপনটি এখন লাইভ হয়েছে।`
            : `Your advertisement "${product.title}" is now live.`;

          liveNotifs.push({
            id: notifId,
            title: notifTitle,
            message: notifMsg,
            time: 'Just now',
            isRead: false,
            type: 'approval',
            link: `#/product/${product.id}`
          });

          const approved = { ...makeApprovedProduct(product, 'system.auto_approve@marketbd.net'), liveNotificationSent: true };
          newlyApproved.push(approved);
          return approved;
        }
        return product;
      });

      if (liveNotifs.length > 0) {
        try {
          persistCompactProductsCache(updated);
          newlyApproved.forEach(p => {
            const sellerId = p.sellerId || p.seller?.id;
            const notifId = makeSafeFirestoreId(`notif_live_${p.id}`, 'notif_live');
            const title = language === 'bn' ? '🎉 বিজ্ঞাপন এখন লাইভ!' : '🎉 Your advertisement is now live!';
            const message = language === 'bn'
              ? `আপনার "${p.title}" বিজ্ঞাপনটি এখন লাইভ হয়েছে।`
              : `Your advertisement "${p.title}" is now live.`;

            if (isFirebaseAdminUser(auth.currentUser) && isValidFirestoreDocId(p.id)) {
              safeFirestoreSetDoc(
                doc(db, 'products', p.id),
                { ...p, title: String(p.title || 'MarketBD Ad').slice(0, 200) },
                { merge: true }
              ).catch(() => {});
            }
            fetch('/api/products/' + p.id, {
              method: 'PUT',
              headers: getApiAuthHeaders(currentUserRef.current),
              body: JSON.stringify(p)
            }).catch(() => {});

            if (sellerId) {
              dispatchFreePushEvent({
                category: 'ad_live',
                targetUserId: sellerId,
                targetPhone: p.seller?.phone,
                targetEmail: p.seller?.email,
                title,
                body: message,
                route: `#/product/${p.id}`,
                entityId: p.id,
                dedupKey: `ad_live_${p.id}`
              }).catch(() => {});

              if (canWriteNotificationToFirestore(notifId, sellerId, 'approval')) {
                safeFirestoreSetDoc(
                  doc(db, 'user_notifications', notifId),
                  {
                    id: notifId,
                    userId: String(sellerId).slice(0, 128),
                    category: 'ad_live',
                    type: 'approval',
                    title: title.slice(0, 200),
                    message: message.slice(0, 1000),
                    link: `#/product/${p.id}`.slice(0, 300),
                    targetProductId: p.id,
                    dedupKey: `ad_live_${p.id}`,
                    isRead: false,
                    time: new Date().toISOString()
                  },
                  { merge: true }
                ).catch(() => {});
              }
            }

            triggerAdLiveNotification({
              adId: p.id,
              phone: p.seller?.phone || '',
              email: p.seller?.email || '',
              userId: sellerId || currentUserRef.current?.id || 'admin-master',
            }).catch(() => {});
          });
        } catch (e) {
          console.error('Error saving forced auto-approved products:', e);
        }
      }

      return updated;
    });
  };

  const renewAd = (productId: string) => {
    if (!isEffectiveLoggedIn(isLoggedInRef.current, currentUserRef.current)) {
      openAuthModalRef.current('general');
      return;
    }
    const adminOk = isEffectiveAdmin(isLoggedInRef.current, currentUserRef.current, userRoleRef.current);
    const targetAd = products.find(p => p.id === productId);
    if (!targetAd || (!adminOk && !isAdOwner(targetAd, currentUserRef.current, isLoggedInRef.current))) {
      return;
    }

    let renewedTitle = targetAd.title || 'বিজ্ঞাপন';
    setProducts(prev => prev.map(p => {
      if (p.id === productId) {
        renewedTitle = p.title;
        return renewExpiredAd(p);
      }
      return p;
    }));

    const renewTitle = language === 'bn' ? 'বিজ্ঞাপন পুনর্নবীকরণ সম্পন্ন 🔄' : 'Ad Renewed Successfully 🔄';
    const renewMsg = language === 'bn'
      ? `আপনার "${renewedTitle}" বিজ্ঞাপনটি সফলভাবে রিনিউ করা হয়েছে এবং পরবর্তী ৬০ দিনের জন্য সচল করা হলো!`
      : `Your ad "${renewedTitle}" has been renewed successfully for another 60 days!`;
    const sellerId = targetAd.sellerId || targetAd.seller?.id || currentUserRef.current?.id || '';
    const renewLink = `#/product/${productId}`;
    const dedupKey = `ad_renew_${productId}_${Math.floor(Date.now() / 60000)}`;

    if (sellerId === currentUserRef.current?.id) {
      setNotifications(prev => [
        {
          id: 'notif-renew-' + Date.now(),
          title: renewTitle,
          message: renewMsg,
          time: 'Just now',
          isRead: false,
          type: 'system',
          link: renewLink
        },
        ...prev
      ]);
      sendLocalBrowserPushNotification({
        title: renewTitle,
        body: renewMsg,
        url: renewLink,
        category: 'ad_live',
        dedupKey
      });
    }

    if (sellerId) {
      dispatchFreePushEvent({
        category: 'ad_live',
        targetUserId: sellerId,
        targetPhone: targetAd.seller?.phone,
        targetEmail: targetAd.seller?.email,
        title: renewTitle,
        body: renewMsg,
        route: renewLink,
        entityId: productId,
        dedupKey
      }).catch(() => {});
    }
  };
  const initialParsedRoute = React.useMemo(() => {
    if (typeof window === 'undefined') return { tab: 'home' as const };
    return parseAppRoute(
      window.location.pathname,
      window.location.search,
      window.location.hash
    );
  }, []);

  const [filters, setFilters] = useState<FilterState>(() => {
    if (
      initialParsedRoute.tab === 'search' &&
      (initialParsedRoute.category !== undefined ||
        initialParsedRoute.subCategory !== undefined ||
        initialParsedRoute.query !== undefined)
    ) {
      return {
        ...defaultFilters,
        ...(initialParsedRoute.category !== undefined ? { category: initialParsedRoute.category } : {}),
        ...(initialParsedRoute.subCategory !== undefined ? { subCategory: initialParsedRoute.subCategory } : {}),
        ...(initialParsedRoute.query !== undefined ? { query: initialParsedRoute.query } : {}),
      };
    }
    return defaultFilters;
  });
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [compareList, setCompareList] = useState<Product[]>([]);
  const [listingSnapshot, setListingSnapshot] = useState<ListingViewSnapshot>(DEFAULT_LISTING_SNAPSHOT);
  const updateListingSnapshot = React.useCallback((patch: Partial<ListingViewSnapshot>) => {
    setListingSnapshot(prev => ({ ...prev, ...patch }));
  }, []);

  // Auth State with strict localStorage session validation (never treat missing user as logged in)
  const initialStoredUser = React.useMemo<UserProfile | null>(() => {
    if (storage.getItem('marketbd_is_logged_in') !== 'true') return null;
    const saved = storage.getItem('marketbd_auth_user');
    const savedAdminToken = storage.getItem('marketbd_admin_session_token');
    if (!saved) return null;
    try {
      const parsed = JSON.parse(saved) as UserProfile;
      if (!parsed || typeof parsed.id !== 'string' || !parsed.id.trim() || parsed.isBlocked || parsed.status === 'blocked') {
        return null;
      }
      if (parsed.role === 'admin' && !isVerifiedStoredAdminProfile(parsed, savedAdminToken)) {
        parsed.role = 'seller';
        storage.setItem('marketbd_auth_user', JSON.stringify(parsed));
        storage.setItem('marketbd_user_role', 'seller');
      }
      return parsed;
    } catch {
      return null;
    }
  }, []);

  const initialTab = React.useMemo<string>(() => {
    if (typeof window === 'undefined') return 'home';
    let savedTab: string | null = null;
    try {
      savedTab = window.sessionStorage?.getItem('marketbd_active_tab') ?? null;
    } catch {}
    return resolveInitialActiveTab(
      initialStoredUser,
      savedTab,
      window.location.pathname,
      window.location.hash,
      window.location.search
    );
  }, [initialStoredUser]);

  const [activeTab, setActiveTabState] = useState<string>(() => initialTab);
  const activeTabRef = React.useRef<string>(initialTab);
  const navHistoryRef = React.useRef<NavHistoryEntry[]>(
    initialTab === 'admin'
      ? [{ tab: 'home', scrollY: 0 }, { tab: 'admin', scrollY: 0 }]
      : [{ tab: 'home', scrollY: 0 }]
  );
  const [tabHistory, setTabHistory] = useState<string[]>(() =>
    initialTab === 'admin' ? ['home', 'admin'] : ['home']
  );
  const [forwardHistory, setForwardHistory] = useState<string[]>([]);
  const [selectedProduct, setSelectedProductState] = useState<Product | null>(null);
  const selectedProductRef = React.useRef<Product | null>(null);
  const pendingRestoreScrollRef = React.useRef<number | null>(null);
  const skipPopstateCountRef = React.useRef<number>(0);

  const syncPersistedActiveTab = (tab: string) => {
    if (typeof window === 'undefined') return;
    try {
      if (tab === 'admin') {
        window.sessionStorage?.setItem('marketbd_active_tab', 'admin');
      } else {
        window.sessionStorage?.removeItem('marketbd_active_tab');
      }
    } catch {}
  };

  const consumePendingRestoreScroll = React.useCallback((): number | null => {
    const val = pendingRestoreScrollRef.current;
    pendingRestoreScrollRef.current = null;
    return val;
  }, []);

  const setActiveTab = (tab: string) => {
    if (tab === 'home') {
      pendingDeepLinkProductRef.current = null;
      navHistoryRef.current = [{ tab: 'home', scrollY: 0 }];
      pendingRestoreScrollRef.current = null;
      setTabHistory(['home']);
      setForwardHistory([]);
      activeTabRef.current = 'home';
      selectedProductRef.current = null;
      setActiveTabState('home');
      setSelectedProductState(null);
      syncPersistedActiveTab('home');
      if (
        typeof window !== 'undefined' &&
        (window.location.pathname !== '/' || window.location.hash.startsWith('#/'))
      ) {
        try {
          window.history.replaceState({ marketbdNav: true, tab: 'home' }, '', '/');
        } catch {}
      }
      return;
    }

    // Prevent double-pushing when setSelectedProduct(p) already navigated to product-details
    if (tab === 'product-details' && activeTabRef.current === 'product-details' && selectedProductRef.current) {
      return;
    }

    if (tab !== 'product-details') {
      selectedProductRef.current = null;
      setSelectedProductState(null);
    }

    const currentScrollY = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
    const nextStack = pushNavHistoryEntry(
      navHistoryRef.current,
      { tab, productId: tab === 'product-details' ? (selectedProductRef.current?.id || null) : null },
      currentScrollY
    );
    if (nextStack !== navHistoryRef.current) {
      navHistoryRef.current = nextStack;
      if (typeof window !== 'undefined' && window.history?.pushState) {
        try {
          window.history.pushState({ marketbdNav: true, tab }, '');
        } catch {}
      }
    }

    pendingRestoreScrollRef.current = null;
    setTabHistory(nextStack.map(entry => entry.tab));
    setForwardHistory([]);
    activeTabRef.current = tab;
    setActiveTabState(tab);
    syncPersistedActiveTab(tab);
  };

  const goBack = (fromPopstate: boolean = false) => {
    if (navHistoryRef.current.length > 1) {
      const { nextStack, popped, target } = popNavHistoryEntry(navHistoryRef.current);
      navHistoryRef.current = nextStack;

      if (popped) {
        const forwardToken = popped.productId ? `product:${popped.productId}` : popped.tab;
        setForwardHistory(prev => [...prev, forwardToken]);
      }

      pendingRestoreScrollRef.current = Math.max(0, target.scrollY || 0);
      setTabHistory(nextStack.map(entry => entry.tab));

      if (target.productId) {
        const targetProd = productsRefForNav.current.find(p => p.id === target.productId) || null;
        selectedProductRef.current = targetProd;
        setSelectedProductState(targetProd);
      } else {
        selectedProductRef.current = null;
        setSelectedProductState(null);
      }

      const resolvedTargetTab = target.tab || 'home';
      activeTabRef.current = resolvedTargetTab;
      setActiveTabState(resolvedTargetTab);
      syncPersistedActiveTab(resolvedTargetTab);

      if (fromPopstate !== true && typeof window !== 'undefined' && window.history?.state?.marketbdNav) {
        try {
          skipPopstateCountRef.current += 1;
          window.history.back();
        } catch {
          skipPopstateCountRef.current = Math.max(0, skipPopstateCountRef.current - 1);
        }
      }
      return;
    }

    if (selectedProductRef.current) {
      setForwardHistory(prev => [...prev, `product:${selectedProductRef.current!.id}`]);
      selectedProductRef.current = null;
      setSelectedProductState(null);
      activeTabRef.current = 'home';
      setActiveTabState('home');
      syncPersistedActiveTab('home');
      return;
    }
    activeTabRef.current = 'home';
    setActiveTabState('home');
    syncPersistedActiveTab('home');
  };

  const goForward = () => {
    if (forwardHistory.length === 0) return;
    const updatedForward = [...forwardHistory];
    const nextItem = updatedForward.pop();
    setForwardHistory(updatedForward);

    if (nextItem) {
      const currentScrollY = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
      if (nextItem.startsWith('product:')) {
        const prodId = nextItem.replace('product:', '');
        const targetProd = products.find(p => p.id === prodId);
        if (targetProd) {
          const nextStack = pushNavHistoryEntry(
            navHistoryRef.current,
            { tab: 'product-details', productId: targetProd.id },
            currentScrollY
          );
          navHistoryRef.current = nextStack;
          setTabHistory(nextStack.map(e => e.tab));
          pendingRestoreScrollRef.current = null;
          selectedProductRef.current = targetProd;
          setSelectedProductState(targetProd);
          activeTabRef.current = 'product-details';
          setActiveTabState('product-details');
          syncPersistedActiveTab('product-details');
        }
      } else {
        const nextStack = pushNavHistoryEntry(
          navHistoryRef.current,
          { tab: nextItem, productId: null },
          currentScrollY
        );
        navHistoryRef.current = nextStack;
        setTabHistory(nextStack.map(e => e.tab));
        pendingRestoreScrollRef.current = null;
        selectedProductRef.current = null;
        setSelectedProductState(null);
        activeTabRef.current = nextItem;
        setActiveTabState(nextItem);
        syncPersistedActiveTab(nextItem);
      }
    }
  };

  const canGoBack = activeTab !== 'home' || selectedProduct !== null || tabHistory.length > 1;
  const canGoForward = forwardHistory.length > 0;

  const productsRefForNav = React.useRef<Product[]>(products);
  useEffect(() => {
    productsRefForNav.current = products;
  }, [products]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleBrowserPopState = () => {
      if (skipPopstateCountRef.current > 0) {
        skipPopstateCountRef.current -= 1;
        return;
      }
      if (navHistoryRef.current.length > 1 || selectedProductRef.current !== null || activeTabRef.current !== 'home') {
        goBack(true);
      }
    };
    window.addEventListener('popstate', handleBrowserPopState);
    return () => window.removeEventListener('popstate', handleBrowserPopState);
  }, []);

  const pendingDeepLinkProductRef = React.useRef<string | null>(
    initialParsedRoute.tab === 'product-details' && initialParsedRoute.productIdOrSlug
      ? initialParsedRoute.productIdOrSlug
      : null
  );

  const openDeepLinkedProduct = React.useCallback((productKey: string) => {
    const key = String(productKey || '').trim();
    if (!key) return;
    const keyLower = key.toLowerCase();
    const targetProd = productsRefForNav.current.find(
      p => p.id === key || p.slug === key || String(p.slug || '').toLowerCase() === keyLower
    );
    if (targetProd) {
      pendingDeepLinkProductRef.current = null;
      selectedProductRef.current = targetProd;
      setSelectedProductState(targetProd);
      activeTabRef.current = 'product-details';
      setActiveTabState('product-details');
      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    pendingDeepLinkProductRef.current = key;
    ensureCanonicalProducts()
      .then(() => recomputeMergedProducts())
      .catch(() => {});
    fetch('/api/products?id=' + encodeURIComponent(key), {
      cache: 'no-store',
      headers: getApiAuthHeaders(currentUserRef.current, false),
    })
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        const fetchedProd = json?.data;
        if (fetchedProd && fetchedProd.id && pendingDeepLinkProductRef.current === key) {
          pendingDeepLinkProductRef.current = null;
          selectedProductRef.current = fetchedProd;
          setSelectedProductState(fetchedProd);
          activeTabRef.current = 'product-details';
          setActiveTabState('product-details');
        }
      })
      .catch(() => {});
  }, [ensureCanonicalProducts, recomputeMergedProducts]);

  useEffect(() => {
    const pendingKey = pendingDeepLinkProductRef.current;
    if (!pendingKey || products.length === 0) return;
    const keyLower = pendingKey.toLowerCase();
    const match = products.find(
      p => p.id === pendingKey || p.slug === pendingKey || String(p.slug || '').toLowerCase() === keyLower
    );
    if (match) {
      pendingDeepLinkProductRef.current = null;
      selectedProductRef.current = match;
      setSelectedProductState(match);
      activeTabRef.current = 'product-details';
      setActiveTabState('product-details');
    }
  }, [products]);

  const navigateByNotificationUrl = React.useCallback((rawUrl?: string) => {
    const rawStr = String(rawUrl || '').trim();
    const normalizedInput = rawStr.startsWith('#/') || rawStr.startsWith('/') || /^https?:\/\//i.test(rawStr)
      ? rawStr
      : `/${rawStr}`;
    const appRoute = parseAppRoute(normalizedInput, '', rawStr.startsWith('#/') ? rawStr : '');
    if (appRoute.tab === 'product-details' && appRoute.productIdOrSlug) {
      openDeepLinkedProduct(appRoute.productIdOrSlug);
      return;
    }
    if (appRoute.tab === 'search') {
      setFilters(prev => ({
        ...prev,
        ...(appRoute.category !== undefined ? { category: appRoute.category } : {}),
        subCategory: appRoute.subCategory || '',
        ...(appRoute.query !== undefined ? { query: appRoute.query } : {}),
      }));
      setActiveTab('search');
      return;
    }
    if (appRoute.tab === 'chat') {
      if (appRoute.threadId) {
        storage.setItem('marketbd_target_chat_thread', appRoute.threadId);
        window.dispatchEvent(new CustomEvent('marketbd:open_chat_thread', { detail: { threadId: appRoute.threadId } }));
      }
      setActiveTab('chat');
      return;
    }
    if (appRoute.tab === 'dashboard') {
      const subMap: Record<string, string> = {
        payments: 'my-ads',
        ads: 'my-ads',
        profile: 'verification',
        notifications: 'notifs'
      };
      const targetSub = subMap[appRoute.dashboardSubTab || 'notifications'] || 'notifs';
      try {
        window.sessionStorage?.setItem('marketbd_dashboard_subtab', targetSub);
        window.dispatchEvent(new CustomEvent('marketbd:dashboard_subtab', { detail: { subTab: targetSub } }));
      } catch {}
      setActiveTab('dashboard');
      return;
    }
    if (appRoute.tab !== 'home') {
      setActiveTab(appRoute.tab);
      return;
    }

    const parsed = parseNotificationRoute(rawUrl);
    if (parsed.tab === 'product-details' && parsed.productId) {
      openDeepLinkedProduct(parsed.productId);
      return;
    }
    if (parsed.tab === 'chat') {
      if (parsed.threadId) {
        storage.setItem('marketbd_target_chat_thread', parsed.threadId);
        window.dispatchEvent(new CustomEvent('marketbd:open_chat_thread', { detail: { threadId: parsed.threadId } }));
      }
      setActiveTab('chat');
      return;
    }
    if (parsed.tab === 'dashboard') {
      const subMap: Record<string, string> = {
        payments: 'my-ads',
        ads: 'my-ads',
        profile: 'verification',
        notifications: 'notifs'
      };
      const targetSub = subMap[parsed.dashboardSubTab || 'notifications'] || 'notifs';
      try {
        window.sessionStorage?.setItem('marketbd_dashboard_subtab', targetSub);
        window.dispatchEvent(new CustomEvent('marketbd:dashboard_subtab', { detail: { subTab: targetSub } }));
      } catch {}
      setActiveTab('dashboard');
      return;
    }
    setActiveTab(parsed.tab || 'home');
  }, [openDeepLinkedProduct]);

  // Listen for notification click deep-link events (Banner, ServiceWorker, Android WebView, URL ?notif_url / hash)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleCustomNavigate = (e: Event) => {
      const detail = (e as CustomEvent<{ url?: string }>).detail;
      if (detail?.url) {
        navigateByNotificationUrl(detail.url);
      }
    };

    const handleSwMessage = (event: MessageEvent) => {
      if (event?.data?.type === 'MARKETBD_NAVIGATE' && event.data?.url) {
        navigateByNotificationUrl(event.data.url);
      }
    };

    window.addEventListener('marketbd:navigate_notification', handleCustomNavigate);
    navigator.serviceWorker?.addEventListener?.('message', handleSwMessage);

    // Check URL ?notif_url=..., /ad/:slug, /product/:slug, or #/... on cold start
    const urlParams = new URLSearchParams(window.location.search);
    const notifUrlParam = urlParams.get('notif_url');
    const initialHash = window.location.hash;
    const candidateRoute =
      notifUrlParam ||
      (initialHash && initialHash.startsWith('#/') ? initialHash : '') ||
      (initialParsedRoute.tab === 'product-details' && initialParsedRoute.productIdOrSlug
        ? `/ad/${encodeURIComponent(initialParsedRoute.productIdOrSlug)}`
        : '');
    if (candidateRoute) {
      const timer = setTimeout(() => {
        navigateByNotificationUrl(candidateRoute);
        if (notifUrlParam && window.history?.replaceState) {
          try {
            urlParams.delete('notif_url');
            const qs = urlParams.toString();
            window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
          } catch {}
        }
      }, 60);
      return () => {
        clearTimeout(timer);
        window.removeEventListener('marketbd:navigate_notification', handleCustomNavigate);
        navigator.serviceWorker?.removeEventListener?.('message', handleSwMessage);
      };
    }

    return () => {
      window.removeEventListener('marketbd:navigate_notification', handleCustomNavigate);
      navigator.serviceWorker?.removeEventListener?.('message', handleSwMessage);
    };
  }, [navigateByNotificationUrl, initialParsedRoute]);

  // Product Reactions State (Zero dummy reacts; only real user reactions are stored & synced)
  const [reactions, setReactions] = useState<Record<string, ProductReaction>>(() =>
    loadStoredReactions(storage.getItem(REACTIONS_STORAGE_KEY))
  );

  const toggleReaction = (productId: string, type: 'like' | 'dislike' | 'love') => {
    if (!isEffectiveLoggedIn(isLoggedInRef.current, currentUserRef.current)) {
      openAuthModalRef.current('general');
      return;
    }
    setReactions(prev => {
      const next = computeNextReactions(prev, productId, type);
      try {
        storage.setItem(REACTIONS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      try {
        fetch('/api/sync/state', {
          method: 'POST',
          headers: getApiAuthHeaders(currentUserRef.current),
          body: JSON.stringify({
            product_reactions: extractGlobalReactionCounts(next),
          }),
        }).catch(() => {});
      } catch {}
      return next;
    });
  };

  // Followed Sellers (persisted for logged-in users, cleared on logout)
  const [followedSellers, setFollowedSellers] = useState<string[]>(() => {
    try {
      const hasSession = storage.getItem('marketbd_is_logged_in') === 'true' && Boolean(storage.getItem('marketbd_auth_user'));
      if (!hasSession) return [];
      const saved = storage.getItem('marketbd_followed_sellers');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage parse issues
    }
    return [];
  });

  const toggleFollowSeller = (sellerId: string) => {
    if (!isEffectiveLoggedIn(isLoggedInRef.current, currentUserRef.current)) {
      openAuthModalRef.current('general');
      return;
    }
    setFollowedSellers(prev => {
      const next = prev.includes(sellerId) ? prev.filter(id => id !== sellerId) : [...prev, sellerId];
      storage.setItem('marketbd_followed_sellers', JSON.stringify(next));
      return next;
    });
  };

  // Seller Reviews (persisted, zero dummy reviews)
  const [sellerReviews, setSellerReviews] = useState<SellerReview[]>(() => {
    try {
      const saved = storage.getItem('marketbd_seller_reviews');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage parse issues
    }
    return [];
  });

  const addSellerReview = (sellerId: string, rating: number, comment: string) => {
    if (!isEffectiveLoggedIn(isLoggedInRef.current, currentUserRef.current)) {
      openAuthModalRef.current('general');
      return;
    }
    const newRev: SellerReview = {
      id: 'rev-' + Date.now(),
      sellerId,
      reviewerName: currentUserRef.current?.name || 'Verified Buyer',
      rating,
      comment,
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    };
    setSellerReviews(prev => {
      const next = [newRev, ...prev];
      storage.setItem('marketbd_seller_reviews', JSON.stringify(next));
      return next;
    });
  };

  // Saved Search Alerts (persisted, zero dummy alerts)
  const [savedAlerts, setSavedAlerts] = useState<SavedAlert[]>(() => {
    try {
      const saved = storage.getItem('marketbd_saved_alerts');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage parse issues
    }
    return [];
  });

  const addSavedAlert = (query: string, category?: string) => {
    if (!isEffectiveLoggedIn(isLoggedInRef.current, currentUserRef.current)) {
      openAuthModalRef.current('general');
      return;
    }
    if (!query || !query.trim()) return;
    const qClean = String(query).trim().toLowerCase();
    const exists = (savedAlerts || []).some(a => a && a.query && String(a.query).trim().toLowerCase() === qClean);
    if (exists) return;

    const newAlert: SavedAlert = {
      id: 'alert-' + Date.now(),
      query: query.trim(),
      category,
      createdAt: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    };
    setSavedAlerts(prev => {
      const next = [newAlert, ...prev];
      storage.setItem('marketbd_saved_alerts', JSON.stringify(next));
      return next;
    });
    setNotifications(prev => [
      {
        id: 'notif-' + Date.now(),
        title: 'Search Alert Set 🔔',
        message: `আপনার সার্চ করা "${query}" কিওয়ার্ডটি এলার্ট লিস্টে সেভ রাখা হয়েছে। এই রিলেটেড নতুন কোন বিজ্ঞাপন পোস্ট হলেই আপনাকে জানান দেয়া হবে!`,
        time: 'Just now',
        isRead: false,
        type: 'system'
      },
      ...prev
    ]);
  };

  // Activity Logs for Admin (persisted, zero dummy logs)
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>(() => {
    try {
      const saved = storage.getItem('marketbd_activity_logs');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage parse issues
    }
    return [];
  });

  const logUserActivity = (
    action: 'Viewed Ad' | 'Revealed Phone' | 'Started Chat' | 'Reported Ad',
    adTitle: string,
    adId: string
  ) => {
    const newLog: ActivityLog = {
      id: 'log-' + Date.now(),
      timestamp: new Date().toLocaleString('en-US', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }),
      userName: currentUser?.name || 'Guest User',
      userPhone: currentUser?.phone || '',
      action,
      adTitle,
      adId,
      location: selectedLocation.thana || selectedLocation.district || selectedLocation.division
    };
    setActivityLogs(prev => {
      const next = [newLog, ...prev];
      storage.setItem('marketbd_activity_logs', JSON.stringify(next));
      return next;
    });

    // Automatically update date-wise analytics counters
    if (action === 'Viewed Ad') incrementDailyMetric('productViews');
    if (action === 'Revealed Phone') incrementDailyMetric('phoneReveals');
    if (action === 'Started Chat') incrementDailyMetric('chatsStarted');
  };

  // Admin Activity & Audit Logs (Real-time Firestore persistence & multi-device sync)
  const [adminActivityLogs, setAdminActivityLogs] = useState<AdminActivityLog[]>(() => {
    try {
      const saved = storage.getItem('marketbd_admin_activity_logs');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.filter((l: any) => l && !String(l.timestamp || '').includes('28 Jul 2026') && !String(l.timestamp || '').includes('27 Jul 2026'));
        }
      }
    } catch (e) {
      console.error('Error reading stored admin activity logs:', e);
    }
    return INITIAL_ADMIN_LOGS;
  });

  // Real-time Firestore sync listener for admin_logs collection
  useEffect(() => {
    const unsubscribe = subscribeToFirestoreAdminLogs((remoteLogs) => {
      if (remoteLogs && remoteLogs.length > 0) {
        setAdminActivityLogs(prev => {
          const map = new Map<string, AdminActivityLog>();
          remoteLogs.forEach(l => map.set(l.id, l));
          prev.forEach(l => {
            if (!map.has(l.id)) map.set(l.id, l);
          });
          const merged = Array.from(map.values()).sort((a, b) => {
            const tA = new Date(a.createdAt || a.timestamp).getTime() || 0;
            const tB = new Date(b.createdAt || b.timestamp).getTime() || 0;
            return tB - tA;
          });
          try {
            storage.setItem('marketbd_admin_activity_logs', JSON.stringify(merged));
          } catch (e) {}
          return merged;
        });
      }
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const refreshAdminLogsFromCloud = async () => {
    try {
      const freshLogs = await fetchAllAdminLogsFromFirestore();
      if (freshLogs && freshLogs.length > 0) {
        setAdminActivityLogs(prev => {
          const map = new Map<string, AdminActivityLog>();
          freshLogs.forEach(l => map.set(l.id, l));
          prev.forEach(l => {
            if (!map.has(l.id)) map.set(l.id, l);
          });
          const merged = Array.from(map.values()).sort((a, b) => {
            const tA = new Date(a.createdAt || a.timestamp).getTime() || 0;
            const tB = new Date(b.createdAt || b.timestamp).getTime() || 0;
            return tB - tA;
          });
          try {
            storage.setItem('marketbd_admin_activity_logs', JSON.stringify(merged));
          } catch (e) {}
          return merged;
        });
      }
    } catch (e) {}
  };

  const clearAdminLogs = () => {
    setAdminActivityLogs([]);
    try {
      storage.removeItem('marketbd_admin_activity_logs');
    } catch (e) {}
  };

  const logAdminAction = (entry: {
    action: string;
    actionType: AdminActionType;
    targetId?: string;
    targetTitle?: string;
    details?: string;
    metadata?: Record<string, any>;
  }) => {
    if (!isEffectiveAdmin(isLoggedInRef.current, currentUserRef.current, userRoleRef.current)) {
      return;
    }

    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(userAgent);
    const device = isMobile ? 'Android / Mobile App' : 'Desktop / PC Browser';

    const newLog: AdminActivityLog = {
      id: 'adm-log-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      adminId: currentUserRef.current?.id || 'admin-master',
      adminName: currentUserRef.current?.name || 'Official Super Admin',
      adminEmail: currentUserRef.current?.email || 'official.marketbd@gmail.com',
      action: entry.action,
      actionType: entry.actionType,
      targetId: entry.targetId,
      targetTitle: entry.targetTitle,
      details: entry.details,
      timestamp: formatAdminLogTimestamp(),
      createdAt: new Date().toISOString(),
      device,
      metadata: entry.metadata
    };

    setAdminActivityLogs(prev => {
      const updated = [newLog, ...prev.filter(l => l.id !== newLog.id)];
      try {
        storage.setItem('marketbd_admin_activity_logs', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });

    // Write to Firestore collection 'admin_logs'
    saveAdminLogToFirestore(newLog).catch(() => {});

    // Sync to REST API for multi-platform sync
    try {
      fetch('/api/sync/state', {
        method: 'POST',
        headers: getApiAuthHeaders(currentUserRef.current),
        body: JSON.stringify({ latestAdminLog: newLog })
      }).catch(() => {});
    } catch (e) {}
  };

  // Real-Time Active Customer Session Count via /api/presence heartbeat (zero fake baseline)
  const [onlineUsersCount, setOnlineUsersCount] = useState<number>(0);
  const [onlineSessionTelemetry, setOnlineSessionTelemetry] = useState<{
    status: 'connected' | 'unavailable';
    customerOnlineCount: number;
    totalOnlineCount: number;
    adminOnlineCount: number;
    webOnlineCount: number;
    androidOnlineCount: number;
    trackingSource: string;
    lastSyncedAt: string | null;
  }>({
    status: 'unavailable',
    customerOnlineCount: 0,
    totalOnlineCount: 0,
    adminOnlineCount: 0,
    webOnlineCount: 0,
    androidOnlineCount: 0,
    trackingSource: 'realtime_session_heartbeat',
    lastSyncedAt: null,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    const isAndroidApp =
      typeof navigator !== 'undefined' && /MarketBDAndroidApp|wv/i.test(navigator.userAgent || '');

    const sendHeartbeat = () => {
      const activeRole = userRoleRef.current || 'buyer';
      const activeUserId = currentUserRef.current?.id || '';
      const isCustomerSession = activeRole !== 'admin';

      fetch('/api/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'heartbeat',
          sessionId: THIS_DEVICE_SESSION_ID,
          userId: activeUserId,
          role: activeRole,
          isCustomer: isCustomerSession,
          platform: isAndroidApp ? 'android' : 'web',
        }),
      })
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (cancelled) return;
          if (data && data.ok && typeof data.customerOnlineCount === 'number') {
            setOnlineUsersCount(data.customerOnlineCount);
            setOnlineSessionTelemetry({
              status: 'connected',
              customerOnlineCount: data.customerOnlineCount,
              totalOnlineCount: typeof data.totalOnline === 'number' ? data.totalOnline : data.customerOnlineCount,
              adminOnlineCount: typeof data.adminOnlineCount === 'number' ? data.adminOnlineCount : 0,
              webOnlineCount: typeof data.webOnlineCount === 'number' ? data.webOnlineCount : 0,
              androidOnlineCount: typeof data.androidOnlineCount === 'number' ? data.androidOnlineCount : 0,
              trackingSource: data.trackingSource || 'realtime_session_heartbeat',
              lastSyncedAt: data.updatedAt || new Date().toISOString(),
            });
          } else {
            setOnlineSessionTelemetry(prev => ({ ...prev, status: 'unavailable' }));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setOnlineSessionTelemetry(prev => ({ ...prev, status: 'unavailable' }));
          }
        });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat();
      }
    };

    const handlePageHide = () => {
      try {
        const payload = JSON.stringify({ action: 'leave', sessionId: THIS_DEVICE_SESSION_ID });
        if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          navigator.sendBeacon('/api/presence', new Blob([payload], { type: 'application/json' }));
        }
      } catch {
        // Ignore unload failures
      }
    };

    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 40000);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  // Daily Date-Wise Real Traffic Analytics (Asia/Dhaka, centralized server + Firestore — zero fake visitor numbers)
  const getTodayISO = () => getDhakaDateKey(new Date());

  const formatRealDateLabels = (dateObj = new Date()) => {
    const dateKey = getDhakaDateKey(dateObj);
    const monthsEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthsBn = ['জানু', 'ফেব', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
    const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    const toBn = (s: string | number) => String(s).replace(/\d/g, d => bnDigits[Number(d)]);
    const [yyyy, moStr, dd] = dateKey.split('-');
    const moIdx = Math.max(0, Math.min(11, (Number(moStr) || 1) - 1));
    return {
      dateFormattedEn: `${dd} ${monthsEn[moIdx]} ${yyyy}`,
      dateFormattedBn: `${toBn(dd)} ${monthsBn[moIdx]} ${toBn(yyyy)}`
    };
  };

  const LEGACY_DUMMY_ANALYTICS_DATES = new Set([
    '2026-07-29',
    '2026-07-30',
    '2026-07-31',
    '2026-08-01',
    '2026-08-02',
    '2026-08-03'
  ]);

  const [siteTrafficSummary, setSiteTrafficSummary] = useState<SiteTrafficSummary | null>(null);
  const [dailyAnalytics, setDailyAnalytics] = useState<DailyAnalytics[]>(() => {
    const today = getTodayISO();
    const labels = formatRealDateLabels(new Date());
    const saved = storage.getItem('marketbd_daily_analytics');
    if (saved) {
      try {
        const parsed: DailyAnalytics[] = JSON.parse(saved).filter(
          (d: DailyAnalytics) => d && !LEGACY_DUMMY_ANALYTICS_DATES.has(d.date)
        );
        if (parsed.length > 0) {
          if (!parsed.some(d => d.date === today)) {
            return [
              {
                date: today,
                ...labels,
                visitors: 0,
                productViews: 0,
                phoneReveals: 0,
                chatsStarted: 0,
                apkDownloads: 0,
                iosDownloads: 0,
              },
              ...parsed
            ];
          }
          return parsed;
        }
      } catch {
        // Fallback below
      }
    }
    return [
      {
        date: today,
        ...labels,
        visitors: 0,
        productViews: 0,
        phoneReveals: 0,
        chatsStarted: 0,
        apkDownloads: 0,
        iosDownloads: 0,
      }
    ];
  });

  const refreshSiteTrafficSummary = async () => {
    const summary = await fetchSiteTrafficSummary(90);
    if (!summary) return;
    setSiteTrafficSummary(summary);
    if (summary.dailyAnalytics.length > 0) {
      setDailyAnalytics(prev => {
        const merged = mergeSiteTrafficDays(summary.dailyAnalytics, prev as any);
        return merged.length > 0 ? merged : prev;
      });
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isAndroidApp =
      typeof navigator !== 'undefined' && /MarketBDAndroidApp|wv/i.test(navigator.userAgent || '');

    trackSiteVisitOncePerDay({
      sessionId: THIS_DEVICE_SESSION_ID,
      platform: isAndroidApp ? 'android' : 'web',
      source: window.location.pathname || '/',
    }).then(summary => {
      if (summary) {
        setSiteTrafficSummary(summary);
        if (summary.dailyAnalytics.length > 0) {
          setDailyAnalytics(summary.dailyAnalytics);
        }
      } else {
        void refreshSiteTrafficSummary();
      }
    });

    const onAdminUnlocked = () => {
      void refreshSiteTrafficSummary();
    };
    window.addEventListener('marketbd:admin_session_unlocked', onAdminUnlocked);
    return () => {
      window.removeEventListener('marketbd:admin_session_unlocked', onAdminUnlocked);
    };
  }, []);

  useEffect(() => {
    storage.setItem('marketbd_daily_analytics', JSON.stringify(dailyAnalytics));
  }, [dailyAnalytics]);

  const incrementDailyMetric = (type: 'productViews' | 'phoneReveals' | 'chatsStarted') => {
    const today = getTodayISO();
    trackServerEngagement(type);
    setDailyAnalytics(prev =>
      prev.map(item => {
        if (item.date === today) {
          return { ...item, [type]: item[type] + 1 };
        }
        return item;
      })
    );
  };

  // Spam & Chat Moderation
  const [spamThreads, setSpamThreads] = useState<string[]>([]);
  const toggleSpamThread = (threadId: string) => {
    setSpamThreads(prev =>
      prev.includes(threadId) ? prev.filter(id => id !== threadId) : [...prev, threadId]
    );
  };

  const [chatReports, setChatReports] = useState<ChatReport[]>([]);
  const reportAbusiveChat = (threadId: string, reportedUser: string, reason: string) => {
    const report: ChatReport = {
      id: 'rep-' + Date.now(),
      threadId,
      reportedUser,
      reason,
      timestamp: new Date().toLocaleString('en-US', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      })
    };
    setChatReports(prev => [report, ...prev]);
    setNotifications(prev => [
      {
        id: 'notif-' + Date.now(),
        title: 'Report Received 🛡️',
        message: 'Your chat report has been submitted to Admin. We strictly penalize bad behavior.',
        time: 'Just now',
        isRead: false,
        type: 'system'
      },
      ...prev
    ]);
  };

  const [adminAdComments, setAdminAdComments] = useState<AdComment[]>([]);

  const applyProductStatsPatch = (productId: string, patch: { views?: number; commentsCount?: number }) => {
    if (!productId) return;
    apiProductsRef.current = apiProductsRef.current.map(p =>
      p && p.id === productId ? { ...p, ...patch } : p
    );
    syncProductsRef.current = syncProductsRef.current.map(p =>
      p && p.id === productId ? { ...p, ...patch } : p
    );
    setProducts(prev => {
      const next = prev.map(p => (p.id === productId ? { ...p, ...patch } : p));
      persistCompactProductsCache(next);
      return next;
    });
    if (selectedProductRef.current?.id === productId) {
      const nextSel = { ...selectedProductRef.current, ...patch };
      selectedProductRef.current = nextSel;
      setSelectedProductState(nextSel);
    }
  };

  const submitAdComment = async (
    productId: string,
    text: string
  ): Promise<{ ok: boolean; commentsCount?: number; error?: string }> => {
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      return { ok: false, error: 'Comment text cannot be empty.' };
    }
    if (!isEffectiveLoggedIn(isLoggedInRef.current, currentUserRef.current)) {
      return { ok: false, error: 'Please sign in to post a comment.' };
    }
    try {
      const res = await fetch('/api/products/' + encodeURIComponent(productId) + '/comments', {
        method: 'POST',
        headers: getApiAuthHeaders(currentUserRef.current),
        body: JSON.stringify({
          text: cleanText.slice(0, 1000),
          authorName: currentUserRef.current?.name || 'Verified Customer',
          authorPhone: currentUserRef.current?.phone || '',
          authorEmail: currentUserRef.current?.email || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        return { ok: false, error: data?.message || data?.error || 'Failed to submit comment.' };
      }
      if (typeof data.commentsCount === 'number') {
        applyProductStatsPatch(productId, { commentsCount: data.commentsCount });
      }
      if (isEffectiveAdmin(isLoggedInRef.current, currentUserRef.current, userRoleRef.current)) {
        void fetchAdminAdComments();
      }
      return { ok: true, commentsCount: data.commentsCount };
    } catch {
      return { ok: false, error: 'Network error while submitting comment.' };
    }
  };

  const fetchAdminAdComments = async (productId?: string): Promise<AdComment[]> => {
    if (!isEffectiveAdmin(isLoggedInRef.current, currentUserRef.current, userRoleRef.current)) {
      setAdminAdComments([]);
      return [];
    }
    try {
      const qs = productId ? `?productId=${encodeURIComponent(productId)}` : '';
      const res = await fetch('/api/ad-comments' + qs, {
        cache: 'no-store',
        headers: getApiAuthHeaders(currentUserRef.current, false),
      });
      if (!res.ok) {
        return [];
      }
      const json = await res.json().catch(() => ({}));
      const list: AdComment[] = Array.isArray(json?.data) ? json.data : [];
      if (!productId) {
        setAdminAdComments(list);
      }
      return list;
    } catch {
      return [];
    }
  };

  const deleteAdminAdComment = async (commentId: string): Promise<boolean> => {
    if (!isEffectiveAdmin(isLoggedInRef.current, currentUserRef.current, userRoleRef.current)) {
      return false;
    }
    try {
      const res = await fetch('/api/ad-comments/' + encodeURIComponent(commentId), {
        method: 'DELETE',
        headers: getApiAuthHeaders(currentUserRef.current, false),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) return false;
      setAdminAdComments(prev => prev.filter(c => c.id !== commentId));
      if (data.productId && typeof data.commentsCount === 'number') {
        applyProductStatsPatch(data.productId, { commentsCount: data.commentsCount });
      }
      return true;
    } catch {
      return false;
    }
  };

  const setSelectedProduct = (rawProduct: Product | null) => {
    const product = rawProduct ? sanitizeProductSellerForPublic(rawProduct) : null;
    if (product) {
      const isSameOpenProduct =
        activeTabRef.current === 'product-details' &&
        selectedProductRef.current?.id === product.id;

      const updated = isSameOpenProduct
        ? product
        : { ...product, views: (product.views || 0) + 1 };

      if (!isSameOpenProduct) {
        const currentScrollY = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
        const nextStack = pushNavHistoryEntry(
          navHistoryRef.current,
          { tab: 'product-details', productId: product.id },
          currentScrollY
        );
        if (nextStack !== navHistoryRef.current) {
          navHistoryRef.current = nextStack;
          if (typeof window !== 'undefined' && window.history?.pushState) {
            try {
              window.history.pushState({ marketbdNav: true, tab: 'product-details', productId: product.id }, '');
            } catch {}
          }
        }
        pendingRestoreScrollRef.current = null;
        setTabHistory(nextStack.map(entry => entry.tab));
        setForwardHistory([]);
        activeTabRef.current = 'product-details';
        setActiveTabState('product-details');
        logUserActivity('Viewed Ad', product.title, product.id);

        // Persist view count increment to server & sync exact total
        fetch('/api/products/' + encodeURIComponent(product.id) + '/view', {
          method: 'POST',
        })
          .then(r => (r.ok ? r.json() : null))
          .then(data => {
            if (data?.success && typeof data.views === 'number') {
              applyProductStatsPatch(product.id, {
                views: Math.max(updated.views || 0, data.views),
              });
            }
          })
          .catch(() => {});
      }

      setProducts(prev => prev.map(p => p.id === product.id ? updated : p));
      selectedProductRef.current = updated;
      setSelectedProductState(updated);
    } else {
      selectedProductRef.current = null;
      setSelectedProductState(null);
    }
  };
  const [isLocationModalOpen, setIsLocationModalOpen] = useState<boolean>(false);
  const [isAISearchOpen, setIsAISearchOpen] = useState<boolean>(false);
  const [isInstallAppModalOpen, setIsInstallAppModalOpen] = useState<boolean>(false);

  const openInstallAppModal = () => setIsInstallAppModalOpen(true);
  const closeInstallAppModal = () => setIsInstallAppModalOpen(false);

  // Custom Logo & Watermark Options for Admin
  function isLegacyLogoAssetUrl(url?: string | null): boolean {
    if (!url || !url.trim()) return true;
    const trimmed = url.trim();
    return (
      trimmed === '/logo.jpg' ||
      trimmed === '/logo.jpg?v=2' ||
      trimmed.includes('blob:') ||
      trimmed.includes('1785263882075') ||
      trimmed.includes('market_bd_logo_') ||
      trimmed.includes('marketbd_new_logo') ||
      trimmed.includes('marketbd_tight_logo') ||
      trimmed.includes('partnership_badge_logo')
    );
  }

  function normalizeOfficialLogoUrl(url?: string | null, logoVersion?: number): string {
    if (!logoVersion || logoVersion < 3) {
      return officialMarketLogoImg;
    }
    return isLegacyLogoAssetUrl(url) ? officialMarketLogoImg : (url as string);
  }

  const [customLogoUrl, setCustomLogoUrlState] = useState<string>(() => {
    const migrated = storage.getItem('marketbd_logo_migrated_v3') === '1';
    if (!migrated) {
      storage.setItem('marketbd_logo_migrated_v3', '1');
      storage.setItem('marketbd_custom_logo', officialMarketLogoImg);
      return officialMarketLogoImg;
    }
    const saved = storage.getItem('marketbd_custom_logo');
    if (isLegacyLogoAssetUrl(saved)) {
      storage.setItem('marketbd_custom_logo', officialMarketLogoImg);
      return officialMarketLogoImg;
    }
    return saved || officialMarketLogoImg;
  });

  const setCustomLogoUrl = (url: string) => {
    const safeUrl = !url || !url.trim() || url.trim() === '/logo.jpg' ? officialMarketLogoImg : url.trim();
    setCustomLogoUrlState(safeUrl);
    storage.setItem('marketbd_logo_migrated_v3', '1');
    storage.setItem('marketbd_custom_logo', safeUrl);
    syncToCloud('branding', { customLogoUrl: safeUrl, logoVersion: 3, watermarkText, watermarkOpacity, isWatermarkEnabled });
  };

  const [watermarkText, setWatermarkTextState] = useState<string>(() => {
    return storage.getItem('marketbd_watermark_text') || 'MarketBD.Net';
  });

  const setWatermarkText = (text: string) => {
    setWatermarkTextState(text);
    storage.setItem('marketbd_watermark_text', text);
    syncToCloud('branding', { customLogoUrl, logoVersion: 3, watermarkText: text, watermarkOpacity, isWatermarkEnabled });
  };

  const [watermarkOpacity, setWatermarkOpacityState] = useState<number>(() => {
    const saved = storage.getItem('marketbd_watermark_opacity');
    return saved !== null ? parseFloat(saved) : 0.05;
  });

  const setWatermarkOpacity = (opacity: number) => {
    setWatermarkOpacityState(opacity);
    storage.setItem('marketbd_watermark_opacity', opacity.toString());
    syncToCloud('branding', { customLogoUrl, logoVersion: 3, watermarkText, watermarkOpacity: opacity, isWatermarkEnabled });
  };

  const [isWatermarkEnabled, setIsWatermarkEnabledState] = useState<boolean>(() => {
    return storage.getItem('marketbd_watermark_enabled') !== 'false';
  });

  const setIsWatermarkEnabled = (enabled: boolean) => {
    setIsWatermarkEnabledState(enabled);
    storage.setItem('marketbd_watermark_enabled', enabled ? 'true' : 'false');
    syncToCloud('branding', { customLogoUrl, logoVersion: 3, watermarkText, watermarkOpacity, isWatermarkEnabled: enabled });
  };
  // Dark Mode State
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = storage.getItem('marketbd_theme');
    return saved === 'dark';
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname.toLowerCase();
      const hash = window.location.hash.toLowerCase();
      if (path.includes('adminlogin') || hash.includes('adminlogin')) {
        setActiveTab('admin');
      }
    }
  }, []);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      storage.setItem('marketbd_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      storage.setItem('marketbd_theme', 'light');
    }
  }, [isDarkMode]);

  const toggleDarkMode = () => {
    setIsDarkMode(prev => !prev);
  };

  // Customer Care State
  const [isCustomerCareOpen, setIsCustomerCareOpen] = useState<boolean>(false);
  const openCustomerCare = () => setIsCustomerCareOpen(true);

  // Ad Deletion Reason State
  const [adToDelete, setAdToDelete] = useState<Product | null>(null);

  const openDeleteModal = (product: Product) => {
    if (!isEffectiveLoggedIn(isLoggedInRef.current, currentUserRef.current)) {
      openAuthModalRef.current('general');
      return;
    }
    const adminOk = isEffectiveAdmin(isLoggedInRef.current, currentUserRef.current, userRoleRef.current);
    if (!adminOk && !isAdOwner(product, currentUserRef.current, isLoggedInRef.current)) {
      return;
    }
    if (product.status === 'pending' && !adminOk) {
      alert(
        language === 'bn'
          ? '⚠️ এডমিন এপ্রুভালের পূর্বে আন্ডার রিভিউ থাকা বিজ্ঞাপন রিমুভ করা সম্ভব নয়! এডমিন পোস্টটি অনুমোদন বা বাতিল করার পর সিদ্ধান্ত নেওয়া যাবে।'
          : '⚠️ You cannot delete this ad while it is under review. Please wait for admin approval!'
      );
      return;
    }
    setAdToDelete(product);
  };

  const closeDeleteModal = () => {
    setAdToDelete(null);
  };

  const deleteProductWithReason = (productId: string, reason: string, customNote?: string) => {
    if (!isEffectiveLoggedIn(isLoggedInRef.current, currentUserRef.current)) {
      openAuthModalRef.current('general');
      return;
    }
    const adminOk = isEffectiveAdmin(isLoggedInRef.current, currentUserRef.current, userRoleRef.current);
    const targetProduct = products.find(p => p.id === productId);
    if (!targetProduct) {
      setAdToDelete(null);
      return;
    }
    if (!adminOk && !isAdOwner(targetProduct, currentUserRef.current, isLoggedInRef.current)) {
      setAdToDelete(null);
      return;
    }

    const deletedTitle = targetProduct.title || 'বিজ্ঞাপন';

    // Record local & cloud tombstone immediately so canonical and cached ads never resurrect
    recordDeletedIds([productId]);
    apiProductsRef.current = apiProductsRef.current.filter(p => p.id !== productId);
    firestoreProductsRef.current = firestoreProductsRef.current.filter(p => p.id !== productId);
    syncProductsRef.current = syncProductsRef.current.filter(p => p.id !== productId);
    localCustomProductsRef.current = localCustomProductsRef.current.filter(p => p.id !== productId);

    setProducts(prev => {
      const filtered = prev.filter(p => p.id !== productId);
      try {
        persistCompactProductsCache(filtered);
      } catch (e) {}
      return filtered;
    });
    setAdToDelete(null);

    // Delete from Firestore products collection, record tombstone if Firebase Admin, and notify REST endpoint
    try {
      if (canWriteProductToFirestore(productId, targetProduct.sellerId, targetProduct.seller?.id)) {
        safeFirestoreDeleteDoc(doc(db, 'products', productId)).catch(() => {});
      }
      if (adminOk) {
        if (isFirebaseAdminUser(auth.currentUser)) {
          safeFirestoreSetDoc(
            doc(db, 'settings', 'deleted_products'),
            { ids: Array.from(deletedProductIdsRef.current), updatedAt: new Date().toISOString() },
            { merge: true }
          ).catch(() => {});
        }
        fetch('/api/sync/state', {
          method: 'POST',
          headers: getApiAuthHeaders(currentUserRef.current, true),
          body: JSON.stringify({ deletedProductIds: Array.from(deletedProductIdsRef.current) })
        }).catch(() => {});
      }
      fetch('/api/products/' + encodeURIComponent(productId), {
        method: 'DELETE',
        headers: getApiAuthHeaders(currentUserRef.current, adminOk)
      }).catch(() => {});
    } catch (e) {}

    const titleText = language === 'bn' ? 'বিজ্ঞাপন রিমুভ / মুছে ফেলা হয়েছে 🗑️' : 'Ad Removed 🗑️';
    const messageText = language === 'bn'
      ? `আপনার "${deletedTitle}" বিজ্ঞাপনটি প্ল্যাটফর্ম থেকে মুছে ফেলা হয়েছে। কারণ: ${reason}${customNote ? ` (${customNote})` : ''}`
      : `Your ad "${deletedTitle}" was removed. Reason: ${reason}${customNote ? ` (${customNote})` : ''}`;

    // Send confirmation notification
    setNotifications(prev => [
      {
        id: 'notif-' + Date.now(),
        title: titleText,
        message: messageText,
        time: 'Just now',
        isRead: false,
        type: 'system'
      },
      ...prev
    ]);

    sendLocalBrowserPushNotification({
      title: titleText,
      body: messageText
    });

    if (adminOk) {
      logAdminAction({
        action: 'Deleted Ad',
        actionType: 'ad_moderation',
        targetId: productId,
        targetTitle: deletedTitle,
        details: `Ad permanently removed from marketplace. Reason: ${reason}${customNote ? ` (${customNote})` : ''}`,
        metadata: { productId, reason, customNote }
      });
    }
  };

  // App Release & Auto Update Management
  const defaultRelease: AppReleaseInfo = {
    version: '2.5.0',
    buildNumber: 250,
    releaseDate: '05 Aug 2026',
    titleBn: 'গুগল প্লে স্টোর সিকিউরিটি ও ফিচার আপডেট v2.5.0',
    titleEn: 'Google Play Store Security & Feature Update v2.5.0',
    notesBn: '• গুগল প্লে স্টোরে অফিসিয়াল নতুন ভার্সন অবমুক্ত করা হয়েছে।\n• এডমিন নিরাপত্তার জন্য ৬ ডিজিটের ওটিপি ভেরিফিকেশন সিস্টেম চালু।\n• সাইটে রোবট, হ্যাকার ও ফেইক বট প্রতিরোধে WAF সিকিউরিটি প্রোটোকল একটিভ।\n• অ্যান্ড্রয়েড ইউজারদের জন্য প্লে স্টোর থেকে আপডেট উপলব্ধ।',
    notesEn: '• Official new version released on Google Play Store.\n• 6-Digit OTP Verification added for Admin Login security.\n• Bot, scraper & hacker protection protocol active.\n• Play Store update available for Android users.',
    isMandatory: false,
    apkDownloadUrl: '/MarketBD.apk',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.marketbd.app',
    iosDownloadUrl: '/api/download/ios',
    iosAppStoreUrl: '',
    publishedAt: new Date().toISOString()
  };

  const [appRelease, setAppReleaseState] = useState<AppReleaseInfo>(() => {
    try {
      const saved = storage.getItem('marketbd_app_release');
      if (saved) {
        const parsed = JSON.parse(saved);
        // Fix legacy dead or ephemeral blob URLs
        const rawApk = String(parsed.apkDownloadUrl || '').trim();
        if (!rawApk || rawApk.startsWith('blob:') || rawApk.includes('.run.app') || rawApk.includes('marketbd-release-v')) {
          parsed.apkDownloadUrl = '/MarketBD.apk';
        }
        return { ...defaultRelease, ...parsed };
      }
    } catch (e) {
      console.error('Error loading app release info', e);
    }
    return defaultRelease;
  });

  const [userInstalledVersion, setUserInstalledVersion] = useState<string>(() => {
    const storedVersion = storage.getItem('marketbd_installed_version') || '';
    let uaVersion = '';
    if (typeof window !== 'undefined') {
      const ua = navigator.userAgent || '';
      const match = ua.match(/MarketBDAndroidApp\/([0-9.]+)/i);
      if (match && match[1]) {
        uaVersion = match[1];
      }
    }
    if (storedVersion && uaVersion) {
      return compareSemver(storedVersion, uaVersion) >= 0 ? storedVersion : uaVersion;
    }
    return storedVersion || uaVersion || '2.5.0';
  });

  const [isUpdateDismissed, setIsUpdateDismissed] = useState<boolean>(() => {
    const dismissedVer = storage.getItem('marketbd_dismissed_update_version');
    return Boolean(dismissedVer && compareSemver(dismissedVer, defaultRelease.version) >= 0);
  });

  useEffect(() => {
    const dismissedVer = storage.getItem('marketbd_dismissed_update_version');
    if (dismissedVer) {
      setIsUpdateDismissed(compareSemver(dismissedVer, appRelease.version) >= 0);
    }
  }, [appRelease.version]);

  const updateAppRelease = (newRelease: AppReleaseInfo) => {
    const rawApk = String(newRelease.apkDownloadUrl || '').trim();
    const sanitizedRelease: AppReleaseInfo = {
      ...newRelease,
      apkDownloadUrl: !rawApk || rawApk.startsWith('blob:') ? '/MarketBD.apk' : rawApk
    };
    setAppReleaseState(sanitizedRelease);
    setIsUpdateDismissed(false);
    try {
      storage.setItem('marketbd_app_release', JSON.stringify(sanitizedRelease));
      storage.removeItem('marketbd_dismissed_update_version');
    } catch (e) {
      console.error('Error saving app release info', e);
    }
    syncToCloud('app_release', sanitizedRelease);

    // Add global update notification for all users
    setNotifications(prev => [
      {
        id: 'notif-update-' + Date.now(),
        title: `🚀 নতুন অ্যাপ আপডেট অবমুক্ত হয়েছে: ${newRelease.version}`,
        message: newRelease.titleBn,
        time: 'Just now',
        isRead: false,
        type: 'system'
      },
      ...prev
    ]);
  };

  const applyAppUpdate = () => {
    setUserInstalledVersion(appRelease.version);
    try {
      storage.setItem('marketbd_installed_version', appRelease.version);
      storage.setItem('marketbd_dismissed_update_version', appRelease.version);
    } catch (e) {
      console.error('Error saving installed version', e);
    }
    setIsUpdateDismissed(true);
  };

  // Auth State initialized above via initialStoredUser (including active admin session restoration)

  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => Boolean(initialStoredUser));
  const [userRole, setUserRole] = useState<'buyer' | 'seller' | 'admin'>(() => {
    if (!initialStoredUser) return 'buyer';
    return initialStoredUser.role || 'seller';
  });
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => initialStoredUser);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authModalPurpose, setAuthModalPurpose] = useState<'post-ad' | 'general' | 'chat'>('general');
  const pendingChatProductRef = React.useRef<Product | null>(null);

  const openAuthModal = (purpose: 'post-ad' | 'general' | 'chat' = 'general') => {
    setAuthModalPurpose(purpose);
    setIsAuthModalOpen(true);
  };

  isLoggedInRef.current = isLoggedIn;
  userRoleRef.current = userRole;
  currentUserRef.current = currentUser;
  openAuthModalRef.current = openAuthModal;

  const closeAuthModal = () => {
    setIsAuthModalOpen(false);
  };

  // Sync FCM/Push device token & subscribe to real-time SSE + FCM foreground push stream
  useEffect(() => {
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser) || !currentUser?.id) return;

    registerAndSyncDeviceToken({
      id: currentUser.id,
      phone: currentUser.phone,
      email: currentUser.email,
      role: currentUser.role
    }).catch(() => {});

    const disconnect = connectPushStream(currentUser.id, (incoming) => {
      if (!incoming || !incoming.title) return;
      const mappedType: AppNotification['type'] =
        incoming.category === 'new_message'
          ? 'message'
          : incoming.category === 'ad_live'
          ? 'approval'
          : 'system';

      setNotifications(prev => {
        if (prev.some(n => n.id === incoming.id)) return prev;
        return [
          {
            id: incoming.id,
            title: incoming.title,
            message: incoming.body,
            time: 'Just now',
            isRead: false,
            type: mappedType,
            link: incoming.route || '#/home'
          },
          ...prev
        ];
      });

      sendLocalBrowserPushNotification({
        title: incoming.title,
        body: incoming.body,
        url: incoming.route || '#/home',
        category: incoming.category,
        entityId: incoming.entityId,
        dedupKey: incoming.id
      });
    });

    return () => {
      disconnect();
    };
  }, [isLoggedIn, currentUser?.id, currentUser?.phone, currentUser?.email, currentUser?.role]);

  const toggleBlockUser = (userId: string, reason?: string) => {
    setRegisteredUsersState(prev => {
      const updated = prev.map(u => {
        if (u.id === userId || u.phone === userId || u.email === userId) {
          const newBlocked = !u.isBlocked;
          return {
            ...u,
            isBlocked: newBlocked,
            status: newBlocked ? ('blocked' as const) : ('active' as const),
            blockedReason: newBlocked ? (reason || 'অ্যাডমিন কর্তৃক অ্যাকাউন্ট স্থগিত করা হয়েছে।') : undefined,
            blockedAt: newBlocked ? new Date().toISOString() : undefined
          };
        }
        return u;
      });
      storage.setItem('marketbd_registered_users', JSON.stringify(updated));
      syncToCloud('registered_users', updated);

      // If blocked user is currently logged in, log them out
      if (currentUser && (currentUser.id === userId || currentUser.phone === userId || currentUser.email === userId)) {
        const target = updated.find(u => u.id === userId || u.phone === userId || u.email === userId);
        if (target?.isBlocked) {
          logout();
          alert(language === 'bn' ? '🚫 আপনার অ্যাকাউন্টটি অ্যাডমিন কর্তৃক ব্লক করা হয়েছে।' : '🚫 Your account has been blocked by Admin.');
        }
      }

      // 🛡️ Log Admin Action in Firestore
      const targetUser = updated.find(u => u.id === userId || u.phone === userId || u.email === userId);
      const isNowBlocked = targetUser?.isBlocked;
      logAdminAction({
        action: isNowBlocked ? 'Blocked User' : 'Unblocked User',
        actionType: 'user_management',
        targetId: userId,
        targetTitle: targetUser?.name || userId,
        details: isNowBlocked
          ? `User account suspended and blocked. Reason: ${reason || 'Admin policy suspension'}`
          : 'User account unblocked and restored to active state.'
      });

      if (targetUser?.id) {
        const secNotifId = `notif_sec_block_${targetUser.id}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
        const secTitle = isNowBlocked
          ? (language === 'bn' ? '⚠️ অ্যাকাউন্ট নিরাপত্তা সতর্কতা' : '⚠️ Account Security Alert')
          : (language === 'bn' ? '✅ অ্যাকাউন্ট পুনরায় সচল হয়েছে' : '✅ Account Access Restored');
        const secBody = isNowBlocked
          ? (language === 'bn'
              ? `আপনার MarketBD.Net অ্যাকাউন্ট স্থগিত করা হয়েছে। কারণ: ${reason || 'নীতিমালা লঙ্ঘন'}`
              : `Your MarketBD.Net account has been suspended. Reason: ${reason || 'Policy violation'}`)
          : (language === 'bn'
              ? 'আপনার MarketBD.Net অ্যাকাউন্টটি পুনরায় সচল করা হয়েছে।'
              : 'Your MarketBD.Net account access has been restored.');
        const secDedup = `sec_block_${targetUser.id}_${isNowBlocked ? '1' : '0'}_${Math.floor(Date.now() / 60000)}`;

        dispatchFreePushEvent({
          category: 'account_security',
          targetUserId: targetUser.id,
          targetPhone: targetUser.phone,
          targetEmail: targetUser.email,
          title: secTitle,
          body: secBody,
          route: '#/dashboard/security',
          entityId: targetUser.id,
          dedupKey: secDedup
        }).catch(() => {});

        if (canWriteNotificationToFirestore(secNotifId, targetUser.id, 'system')) {
          safeFirestoreSetDoc(
            doc(db, 'user_notifications', secNotifId),
            {
              id: secNotifId,
              userId: String(targetUser.id).slice(0, 128),
              category: 'account_security',
              type: 'system',
              title: secTitle.slice(0, 200),
              message: secBody.slice(0, 1000),
              link: '#/dashboard/security',
              dedupKey: secDedup,
              isRead: false,
              time: new Date().toISOString()
            },
            { merge: true }
          ).catch(() => {});
        }

        const canonicalTargetPhone = toCanonicalBDPhone(targetUser.phone);
        syncRegisteredAccountIndex({
          phone: canonicalTargetPhone || undefined,
          email: targetUser.email || undefined,
          authEmailHint: targetUser.email || undefined,
          uid: targetUser.id,
          name: targetUser.name,
          isBlocked: Boolean(isNowBlocked),
          blockedReason: isNowBlocked ? (targetUser.blockedReason || 'Admin policy violation') : '',
        }).catch(() => {});
        if (canonicalTargetPhone && auth.currentUser) {
          computePhoneRegistryHash(canonicalTargetPhone).then(hash => {
            if (!hash) return;
            safeFirestoreSetDoc(
              doc(db, 'phone_registry', hash),
              {
                registered: true,
                uid: String(targetUser.id).slice(0, 128),
                isBlocked: Boolean(isNowBlocked),
                blockedReason: isNowBlocked ? String(targetUser.blockedReason || 'Admin policy violation').slice(0, 240) : '',
                updatedAt: new Date().toISOString(),
              },
              { merge: true }
            ).catch(() => {});
          }).catch(() => {});
        }
      }

      return updated;
    });
  };

  const deleteUserById = (userId: string) => {
    setRegisteredUsersState(prev => {
      const targetUser = prev.find(u => u.id === userId || u.phone === userId || u.email === userId);
      const updated = prev.filter(u => u.id !== userId && u.phone !== userId && u.email !== userId);
      storage.setItem('marketbd_registered_users', JSON.stringify(updated));
      syncToCloud('registered_users', updated);

      // If deleted user is currently logged in, log them out
      if (currentUser && (currentUser.id === userId || currentUser.phone === userId || currentUser.email === userId)) {
        logout();
      }

      // 🛡️ Log Admin Action in Firestore
      logAdminAction({
        action: 'Deleted User Account',
        actionType: 'user_management',
        targetId: userId,
        targetTitle: targetUser?.name || userId,
        details: `Customer account (${targetUser?.name || 'N/A'}, Phone: ${targetUser?.phone || 'N/A'}) permanently removed.`
      });

      return updated;
    });
  };

  const toggleVerifyUser = (userId: string) => {
    setRegisteredUsersState(prev => {
      let isVerifiedNow = false;
      let targetName = userId;
      let matchedUser: UserProfile | undefined;
      const updated = prev.map(u => {
        if (u.id === userId || u.phone === userId || u.email === userId) {
          isVerifiedNow = !u.isVerified;
          targetName = u.name;
          matchedUser = { ...u, isVerified: isVerifiedNow };
          return matchedUser;
        }
        return u;
      });
      storage.setItem('marketbd_registered_users', JSON.stringify(updated));
      syncToCloud('registered_users', updated);

      // 🛡️ Log Admin Action in Firestore
      logAdminAction({
        action: isVerifiedNow ? 'Verified Merchant' : 'Revoked Verification',
        actionType: 'user_management',
        targetId: userId,
        targetTitle: targetName,
        details: isVerifiedNow
          ? 'Merchant verification gold badge approved and activated.'
          : 'Merchant verification badge removed.'
      });

      if (matchedUser?.id) {
        const verNotifId = `notif_sec_verify_${matchedUser.id}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
        const verTitle = isVerifiedNow
          ? (language === 'bn' ? '✅ ভেরিফিকেশন ব্যাজ সক্রিয় হয়েছে!' : '✅ Account Verification Approved!')
          : (language === 'bn' ? 'ℹ️ ভেরিফিকেশন স্ট্যাটাস আপডেট' : 'ℹ️ Verification Status Updated');
        const verBody = isVerifiedNow
          ? (language === 'bn'
              ? 'অভিনন্দন! আপনার MarketBD.Net অ্যাকাউন্টে Verified Seller ব্যাজ যুক্ত করা হয়েছে।'
              : 'Congratulations! Your MarketBD.Net Verified Seller badge is now active.')
          : (language === 'bn'
              ? 'আপনার অ্যাকাউন্টের ভেরিফিকেশন ব্যাজ স্থগিত করা হয়েছে।'
              : 'Your account verification badge has been revoked.');
        const verDedup = `sec_verify_${matchedUser.id}_${isVerifiedNow ? '1' : '0'}_${Math.floor(Date.now() / 60000)}`;

        dispatchFreePushEvent({
          category: 'account_security',
          targetUserId: matchedUser.id,
          targetPhone: matchedUser.phone,
          targetEmail: matchedUser.email,
          title: verTitle,
          body: verBody,
          route: '#/dashboard/security',
          entityId: matchedUser.id,
          dedupKey: verDedup
        }).catch(() => {});

        if (canWriteNotificationToFirestore(verNotifId, matchedUser.id, 'system')) {
          safeFirestoreSetDoc(
            doc(db, 'user_notifications', verNotifId),
            {
              id: verNotifId,
              userId: String(matchedUser.id).slice(0, 128),
              category: 'account_security',
              type: 'system',
              title: verTitle.slice(0, 200),
              message: verBody.slice(0, 1000),
              link: '#/dashboard/security',
              dedupKey: verDedup,
              isRead: false,
              time: new Date().toISOString()
            },
            { merge: true }
          ).catch(() => {});
        }
      }

      return updated;
    });
  };

  const addManualUser = (userData: Partial<UserProfile>) => {
    const newUser: UserProfile = {
      id: userData.id || 'usr-' + Date.now().toString().slice(-6),
      name: userData.name || 'নতুন কাস্টমার',
      phone: userData.phone || '01700000000',
      email: userData.email || '',
      role: userData.role || 'seller',
      gender: userData.gender || 'male',
      isVerified: userData.isVerified ?? true,
      isBlocked: false,
      status: 'active',
      registeredAt: new Date().toISOString(),
      avatar: userData.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
      authProvider: userData.authProvider || 'manual',
      location: userData.location || { division: 'Dhaka', district: 'Dhaka' },
      tradeLicense: userData.tradeLicense,
      nidNumber: userData.nidNumber,
      notes: userData.notes,
      totalAdsCount: 0,
      password: userData.password || '123456'
    };

    try {
      const credMapRaw = storage.getItem('marketbd_credentials_store');
      const credMap = credMapRaw ? JSON.parse(credMapRaw) : {};
      const normP = (newUser.phone || '').replace(/\D/g, '').replace(/^880?/, '').replace(/^0/, '');
      const normE = (newUser.email || '').trim().toLowerCase();
      if (normP) credMap[normP] = newUser;
      if (normE) credMap[normE] = newUser;
      storage.setItem('marketbd_credentials_store', JSON.stringify(credMap));
    } catch (e) {}

    setRegisteredUsersState(prev => {
      const updated = [newUser, ...prev];
      storage.setItem('marketbd_registered_users', JSON.stringify(updated));
      syncToCloud('registered_users', updated);
      return updated;
    });

    // 🛡️ Log Admin Action in Firestore
    logAdminAction({
      action: 'Created Customer Account',
      actionType: 'user_management',
      targetId: newUser.id,
      targetTitle: newUser.name,
      details: `New ${newUser.role} user created manually (Phone: ${newUser.phone}, Location: ${newUser.location?.district || 'Dhaka'}).`
    });
  };

  const updateRegisteredUser = (userId: string, updates: Partial<UserProfile>) => {
    try {
      const credMapRaw = storage.getItem('marketbd_credentials_store');
      const credMap = credMapRaw ? JSON.parse(credMapRaw) : {};
      Object.keys(credMap).forEach(k => {
        if (credMap[k]?.id === userId || credMap[k]?.phone === userId || credMap[k]?.email === userId) {
          credMap[k] = { ...credMap[k], ...updates };
        }
      });
      storage.setItem('marketbd_credentials_store', JSON.stringify(credMap));
    } catch (e) {}

    let targetUserName = userId;
    setRegisteredUsersState(prev => {
      const updated = prev.map(u => {
        if (u.id === userId || u.phone === userId) {
          targetUserName = u.name;
          return { ...u, ...updates };
        }
        return u;
      });
      storage.setItem('marketbd_registered_users', JSON.stringify(updated));
      syncToCloud('registered_users', updated);
      return updated;
    });

    // 🛡️ Log Admin Action in Firestore
    logAdminAction({
      action: updates.role ? 'Changed User Role' : 'Updated User Profile',
      actionType: 'user_management',
      targetId: userId,
      targetTitle: targetUserName,
      details: updates.role
        ? `User role updated to "${updates.role.toUpperCase()}".`
        : `Customer account details updated: ${Object.keys(updates).join(', ')}.`
    });
  };

  const login = (userData?: Partial<UserProfile>) => {
    const role = userData?.role || 'seller';
    const profile: UserProfile = {
      id: userData?.id || 'user-' + Date.now(),
      name: userData?.name || (role === 'admin' ? 'MarketBD.Net Admin' : role === 'seller' ? 'তানভীর আহমেদ (Verified Seller)' : 'রহিম উদ্দিন'),
      phone: userData?.phone || '01712345678',
      email: userData?.email !== undefined ? userData.email : (role === 'admin' ? 'official.marketbd@gmail.com' : ''),
      role: role,
      gender: userData?.gender || 'male',
      isVerified: userData?.isVerified ?? true,
      isBlocked: userData?.isBlocked ?? false,
      status: userData?.status || 'active',
      registeredAt: userData?.registeredAt || new Date().toISOString(),
      avatar: userData?.avatar,
      authProvider: userData?.authProvider || 'manual',
      location: userData?.location,
      password: userData?.password
    };

    // Check if user is blocked in registeredUsers
    const cleanPhone = (profile.phone || '').replace(/\D/g, '');
    const cleanEmail = (profile.email || '').trim().toLowerCase();

    const foundUser = registeredUsers.find(u => {
      const uPhone = (u.phone || '').replace(/\D/g, '');
      const uEmail = (u.email || '').trim().toLowerCase();
      return (
        u.id === profile.id ||
        (cleanPhone && uPhone && (uPhone === cleanPhone || uPhone.endsWith(cleanPhone) || cleanPhone.endsWith(uPhone))) ||
        (cleanEmail && uEmail && uEmail === cleanEmail)
      );
    });

    if (foundUser && (foundUser.isBlocked || foundUser.status === 'blocked')) {
      alert(language === 'bn' 
        ? `🚫 আপনার অ্যাকাউন্টটি এডমিন কর্তৃক ব্লক করা হয়েছে!\nকারণ: ${foundUser.blockedReason || 'অ্যাডমিন পলিসি লঙ্ঘন'}` 
        : `🚫 Your account has been blocked by Admin!\nReason: ${foundUser.blockedReason || 'Policy violation'}`);
      return;
    }

    const finalPassword = profile.password || foundUser?.password;
    if (finalPassword) {
      profile.password = finalPassword;
    } else {
      delete profile.password;
    }

    try {
      const credMapRaw = storage.getItem('marketbd_credentials_store');
      const credMap = credMapRaw ? JSON.parse(credMapRaw) : {};
      const normP = (profile.phone || '').replace(/\D/g, '').replace(/^880?/, '').replace(/^0/, '');
      const normE = (profile.email || '').trim().toLowerCase();
      if (normP) credMap[normP] = finalPassword ? { ...profile, password: finalPassword } : { ...profile };
      if (normE) credMap[normE] = finalPassword ? { ...profile, password: finalPassword } : { ...profile };
      storage.setItem('marketbd_credentials_store', JSON.stringify(credMap));
    } catch (e) {}

    // Automatically ensure this user exists in registeredUsers list without synthesizing hardcoded passwords
    setRegisteredUsersState(prev => {
      const idx = prev.findIndex(u => {
        const uPhone = (u.phone || '').replace(/\D/g, '');
        const uEmail = (u.email || '').trim().toLowerCase();
        return (
          u.id === profile.id ||
          (cleanPhone && uPhone && (uPhone === cleanPhone || uPhone.endsWith(cleanPhone) || cleanPhone.endsWith(uPhone))) ||
          (cleanEmail && uEmail && uEmail === cleanEmail)
        );
      });

      let updated: UserProfile[];
      if (idx >= 0) {
        updated = [...prev];
        const existingPw = updated[idx].password;
        const resolvedPw = profile.password || existingPw || foundUser?.password;
        updated[idx] = {
          ...updated[idx],
          ...profile,
          ...(resolvedPw ? { password: resolvedPw } : {}),
          lastLogin: new Date().toISOString()
        };
      } else {
        const resolvedPw = profile.password || foundUser?.password;
        updated = [
          {
            ...profile,
            ...(resolvedPw ? { password: resolvedPw } : {}),
            lastLogin: new Date().toISOString()
          },
          ...prev
        ];
      }
      storage.setItem('marketbd_registered_users', JSON.stringify(updated));
      syncToCloud('registered_users', updated);
      return updated;
    });

    const loginTimeMs = Date.now();
    if (typeof window !== 'undefined') {
      window.sessionStorage?.removeItem('marketbd_2fa_pending');
    }
    const cloudSafeProfile = sanitizeUserProfileForCloud(profile);
    storage.setItem('marketbd_this_device_session_id', THIS_DEVICE_SESSION_ID);
    storage.setItem('marketbd_session_login_at_ms', String(loginTimeMs));
    storage.setItem('marketbd_is_logged_in', 'true');
    storage.setItem('marketbd_user_role', role);
    storage.setItem('marketbd_auth_user', JSON.stringify(cloudSafeProfile));

    setCurrentUser(cloudSafeProfile);
    setIsLoggedIn(true);
    setUserRole(role);
    setIsAuthModalOpen(false);

    // Persist sanitized user profile (without plaintext password) into Firestore /users/{uid} when UID/Admin permits
    if (canWriteUserDocToFirestore(profile.id)) {
      safeFirestoreSetDoc(
        doc(db, 'users', profile.id),
        {
          ...cloudSafeProfile,
          name: String(cloudSafeProfile.name || 'MarketBD User').slice(0, 100),
          activeSessionId: THIS_DEVICE_SESSION_ID,
          activeSessionUpdatedAt: new Date(loginTimeMs).toISOString(),
        },
        { merge: true }
      ).catch(() => {});
    }

    // Keep cross-device server directory & phone_registry up to date for OTP/reset lookup
    const canonicalLoginP = toCanonicalBDPhone(profile.phone);
    syncRegisteredAccountIndex({
      phone: canonicalLoginP || undefined,
      email: profile.email || undefined,
      authEmailHint: profile.email || undefined,
      uid: profile.id,
      name: profile.name,
      authProvider: profile.authProvider,
    }).catch(() => {});
    if (canonicalLoginP && auth.currentUser) {
      computePhoneRegistryHash(canonicalLoginP).then(hash => {
        if (!hash) return;
        safeFirestoreSetDoc(
          doc(db, 'phone_registry', hash),
          {
            registered: true,
            uid: String(profile.id).slice(0, 128),
            ...(profile.email ? { authEmailHint: String(profile.email).trim().toLowerCase().slice(0, 160) } : {}),
            hasEmail: Boolean(profile.email && !String(profile.email).toLowerCase().endsWith('@marketbd.net')),
            authProvider: String(profile.authProvider || 'manual').slice(0, 40),
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        ).catch(() => {});
      }).catch(() => {});
    }

    // Record active Admin session metadata without auto-evicting Web & Android companions
    if (role === 'admin' || (profile.role === 'admin' && profile.id === 'admin-master')) {
      const newSessionToken = 'adm_sess_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
      storage.setItem('marketbd_admin_session_token', newSessionToken);
      storage.setItem('marketbd_admin_login_at_ms', String(loginTimeMs));

      const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(userAgent);
      const deviceName = isMobile ? 'Mobile / Android Device' : 'Desktop / PC Browser';

      const sessionData: AdminActiveSession = {
        sessionToken: newSessionToken,
        userEmail: profile.email || 'official.marketsbd@gmail.com',
        deviceName,
        ip: 'Current Network',
        loginTime: new Date().toISOString()
      };

      setAdminActiveSession(sessionData);
      storage.setItem('marketbd_admin_active_session', JSON.stringify(sessionData));
      syncToCloud('admin_active_session', sessionData);
    }

    // Resume intended flow after login
    if (authModalPurpose === 'post-ad') {
      setSelectedProductState(null);
      setActiveTab('post-ad');
    } else if (authModalPurpose === 'chat' || pendingChatProductRef.current) {
      const pendingProduct = pendingChatProductRef.current;
      pendingChatProductRef.current = null;
      if (pendingProduct && profile.id) {
        const buyerId = profile.id;
        const threadId = makeSafeFirestoreId(`thread-${pendingProduct.id}-${buyerId}`, 'thread');
        const existing = rawChatThreads.find(
          t => !isDummyChatThread(t) && (t.id === threadId || (t.productId === pendingProduct.id && t.buyerId === buyerId))
        );
        if (existing) {
          setActiveChat(existing);
        } else {
          const nowIso = new Date().toISOString();
          const newThread: ChatThread = {
            id: threadId,
            productId: String(pendingProduct.id).slice(0, 128),
            productTitle: language === 'bn' && pendingProduct.titleBn ? pendingProduct.titleBn : pendingProduct.title,
            productImage: pendingProduct.images?.[0] || customLogoUrl || '/logo.jpg',
            productPrice: pendingProduct.price || 0,
            seller: pendingProduct.seller,
            buyerId: String(buyerId).slice(0, 128),
            buyerName: String(profile.name || (language === 'bn' ? 'ক্রেতা' : 'Buyer')).slice(0, 120),
            buyerPhone: profile.phone,
            buyerEmail: profile.email,
            lastMessage: '',
            lastMessageTime: nowIso,
            unreadCount: 0,
            messages: []
          };
          setRawChatThreads(prev => {
            const updated = [newThread, ...prev.filter(t => t.id !== threadId && !isDummyChatThread(t))];
            storage.setItem('marketbd_chat_threads', JSON.stringify(updated));
            return updated;
          });
          setActiveChat(newThread);
          if (typeof fetch !== 'undefined') {
            fetch('/api/chats/thread', {
              method: 'POST',
              headers: getApiAuthHeaders(cloudSafeProfile),
              body: JSON.stringify({ thread: newThread })
            }).catch(() => {});
          }
          if (canWriteChatToFirestore(threadId, buyerId, pendingProduct.seller?.id)) {
            safeFirestoreSetDoc(doc(db, 'chats', threadId), newThread, { merge: true }).catch(() => {});
          }
        }
      }
      setSelectedProductState(null);
      setActiveTab('chat');
    }
  };

  const terminateOtherAdminSessions = () => {
    const newSessionToken = 'adm_sess_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
    const nowMs = Date.now();
    storage.setItem('marketbd_admin_session_token', newSessionToken);
    storage.setItem('marketbd_admin_login_at_ms', String(nowMs));

    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(userAgent);
    const deviceName = (isMobile ? 'Mobile / Android Device' : 'Desktop Browser') + ' (Primary Device Claimed)';

    const sessionData: AdminActiveSession & { revokedBeforeMs?: number } = {
      sessionToken: newSessionToken,
      userEmail: currentUser?.email || 'official.marketsbd@gmail.com',
      deviceName,
      ip: 'Primary Device',
      loginTime: new Date().toISOString(),
      revokedBeforeMs: nowMs,
    };

    setAdminActiveSession(sessionData);
    storage.setItem('marketbd_admin_active_session', JSON.stringify(sessionData));
    syncToCloud('admin_active_session', sessionData);
  };

  const logout = () => {
    signOut(auth).catch(() => {});
    clearAdminAuthToken();
    setIsLoggedIn(false);
    setCurrentUser(null);
    setUserRole('buyer');
    setWishlist([]);
    setFollowedSellers([]);
    setActiveChat(null);
    setRawChatThreads([]);
    setAdToDelete(null);
    setEditingAd(null);
    setNotifications([]);
    setAdminAdComments([]);
    pendingChatProductRef.current = null;

    // Clear persistent login & private user session data
    storage.removeItem('marketbd_is_logged_in');
    storage.removeItem('marketbd_user_role');
    storage.removeItem('marketbd_auth_user');
    storage.removeItem('marketbd_admin_session_token');
    storage.removeItem('marketbd_admin_login_at_ms');
    storage.removeItem('marketbd_session_login_at_ms');
    storage.removeItem('marketbd_this_device_session_id');
    storage.removeItem('marketbd_followed_sellers');
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage?.removeItem('marketbd_active_tab');
        window.sessionStorage?.removeItem('marketbd_admin_subtab');
        window.sessionStorage?.removeItem('marketbd_2fa_pending');
      } catch {}
    }

    if (activeTab === 'post-ad' || activeTab === 'admin' || activeTab === 'dashboard' || activeTab === 'chat') {
      setActiveTab('home');
    }
  };

  // Multi-device friendly account state sync: allows using both Web & Android App
  // smoothly with the same account without false cross-device logout alerts.
  // Only respects explicit remote account blocking (isBlocked / status === 'blocked').
  useEffect(() => {
    if (!currentUser?.id || !isLoggedIn) return;
    if (!canWriteUserDocToFirestore(currentUser.id)) return;

    const unsubscribe = onSnapshot(
      doc(db, 'users', currentUser.id),
      (snap) => {
        const data = snap.data();
        if (data && (data.isBlocked === true || data.status === 'blocked')) {
          logout();
        }
      },
      () => {}
    );

    return () => unsubscribe();
  }, [currentUser?.id, isLoggedIn]);

  const handlePostAdClick = () => {
    if (!isLoggedIn) {
      openAuthModal('post-ad');
    } else {
      setActiveTab('post-ad');
    }
  };

  // Clean real-time chat state (server-authoritative via /api/chats + SSE, dummy threads purged)
  const [rawChatThreads, setRawChatThreads] = useState<ChatThread[]>(() => {
    try {
      const saved = storage.getItem('marketbd_chat_threads');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(t => !isDummyChatThread(t));
          if (cleaned.length !== parsed.length) {
            storage.setItem('marketbd_chat_threads', JSON.stringify(cleaned));
          }
          return cleaned;
        }
      }
    } catch (e) {
      console.error('Error reading stored chat threads:', e);
    }
    return [];
  });

  const chatThreads = React.useMemo(
    () => (isLoggedIn ? filterUserChatThreads(rawChatThreads, currentUser) : []),
    [isLoggedIn, rawChatThreads, currentUser]
  );

  const [activeChat, setActiveChat] = useState<ChatThread | null>(null);
  const isSellerTyping = false;

  // Real notifications only (start clean with no dummy seeded notifications)
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const resetFilters = () => {
    setFilters(defaultFilters);
  };

  const toggleWishlist = (productId: string) => {
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      openAuthModal('general');
      return;
    }
    setWishlist(prev =>
      prev.includes(productId) ? prev.filter(id => id !== productId) : [...prev, productId]
    );
  };

  const toggleCompare = (product: Product) => {
    setCompareList(prev => {
      const exists = prev.find(p => p.id === product.id);
      if (exists) {
        return prev.filter(p => p.id !== product.id);
      } else {
        if (prev.length >= 4) {
          alert(language === 'bn' ? 'সর্বোচ্চ ৪ টি প্রোডাক্ট তুলনা করতে পারবেন।' : 'You can compare up to 4 products at a time.');
          return prev;
        }
        return [...prev, product];
      }
    });
  };

  const clearCompare = () => {
    setCompareList([]);
  };

  // Sync chats from Express/Vercel API + Firestore real-time collection + SSE updates
  useEffect(() => {
    if (typeof window === 'undefined' || !isLoggedIn || !currentUser) return;

    let cancelled = false;
    const mergeIncomingThreads = (incomingList: ChatThread[]) => {
      if (cancelled || incomingList.length === 0) return;
      const validIncoming = incomingList
        .filter(t => t && !isDummyChatThread(t))
        .map(t => ({
          ...t,
          messages: Array.isArray(t.messages) ? t.messages : [],
          unreadCount: typeof t.unreadCount === 'number' ? t.unreadCount : 0,
        }));
      if (validIncoming.length === 0) return;

      setRawChatThreads(prev => {
        const mergedMap = new Map<string, ChatThread>();
        for (const t of prev) {
          if (!isDummyChatThread(t)) {
            mergedMap.set(t.id, {
              ...t,
              messages: Array.isArray(t.messages) ? t.messages : [],
            });
          }
        }
        for (const inc of validIncoming) {
          const cur = mergedMap.get(inc.id);
          if (!cur) {
            mergedMap.set(inc.id, inc);
          } else {
            const curLen = cur.messages?.length || 0;
            const incLen = inc.messages?.length || 0;
            const incNewer =
              incLen > curLen ||
              (incLen === curLen && String(inc.lastMessageTime || '') >= String(cur.lastMessageTime || ''));
            if (incNewer) {
              mergedMap.set(inc.id, inc);
            }
          }
        }
        const next = Array.from(mergedMap.values()).sort((a, b) =>
          String(b.lastMessageTime || '').localeCompare(String(a.lastMessageTime || ''))
        );
        storage.setItem('marketbd_chat_threads', JSON.stringify(next));
        return next;
      });

      setActiveChat(curr => {
        if (!curr) return curr;
        const match = validIncoming.find(t => t.id === curr.id);
        if (!match) return curr;
        const currLen = curr.messages?.length || 0;
        const matchLen = match.messages?.length || 0;
        return matchLen >= currLen ? match : curr;
      });
    };

    const params = new URLSearchParams();
    if (currentUser.id) params.set('userId', currentUser.id);
    if (currentUser.phone) params.set('phone', currentUser.phone);
    if (currentUser.email) params.set('email', currentUser.email);

    fetch(`/api/chats?${params.toString()}`, {
      headers: getApiAuthHeaders(currentUser, false)
    })
      .then(async res => {
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('application/json')) return null;
        return res.json();
      })
      .then(payload => {
        if (!cancelled && payload && Array.isArray(payload.data)) {
          mergeIncomingThreads(payload.data);
        }
      })
      .catch(() => {});

    // Real-time Firestore listener scoped by Firebase Auth permissions (admin sees all; user sees buyer/seller threads)
    let unsubFirestoreChatsAdmin: (() => void) | null = null;
    let unsubFirestoreChatsBuyer: (() => void) | null = null;
    let unsubFirestoreChatsSeller: (() => void) | null = null;
    const handleChatSnapshot = (snapshot: any) => {
      if (cancelled) return;
      const fsThreads: ChatThread[] = [];
      snapshot.forEach((d: any) => {
        const data = d.data() as ChatThread;
        if (data && data.id) {
          fsThreads.push({
            ...data,
            messages: Array.isArray(data.messages) ? data.messages : [],
          });
        }
      });
      mergeIncomingThreads(fsThreads);
    };
    try {
      if (auth.currentUser) {
        if (isFirebaseAdminUser(auth.currentUser)) {
          unsubFirestoreChatsAdmin = onSnapshot(collection(db, 'chats'), handleChatSnapshot, () => {});
        } else {
          unsubFirestoreChatsBuyer = onSnapshot(
            query(collection(db, 'chats'), where('buyerId', '==', auth.currentUser.uid)),
            handleChatSnapshot,
            () => {}
          );
          unsubFirestoreChatsSeller = onSnapshot(
            query(collection(db, 'chats'), where('seller.id', '==', auth.currentUser.uid)),
            handleChatSnapshot,
            () => {}
          );
        }
      }
    } catch {
      // Non-fatal if Firestore listener is unavailable
    }

    let es: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      try {
        es = new EventSource('/api/chats/stream');
        es.onmessage = evt => {
          try {
            const data = JSON.parse(evt.data);
            if (!data || !data.type) return;

            if (data.type === 'chat:updated' && data.thread && !isDummyChatThread(data.thread)) {
              const incoming: ChatThread = {
                ...data.thread,
                messages: Array.isArray(data.thread.messages) ? data.thread.messages : [],
              };
              mergeIncomingThreads([incoming]);
            } else if (data.type === 'chat:deleted' && data.threadId) {
              const deletedId = String(data.threadId);
              setRawChatThreads(prev => {
                const next = prev.filter(t => t.id !== deletedId);
                storage.setItem('marketbd_chat_threads', JSON.stringify(next));
                return next;
              });
              setActiveChat(curr => (curr && curr.id === deletedId ? null : curr));
            }
          } catch {
            // Ignore malformed keepalive/event frames
          }
        };
        es.onerror = () => {
          // Close cleanly on hosts without SSE streaming (e.g. static/serverless)
          try { es?.close(); } catch {}
        };
      } catch {}
    }

    return () => {
      cancelled = true;
      try { es?.close(); } catch {}
      try { unsubFirestoreChatsAdmin?.(); } catch {}
      try { unsubFirestoreChatsBuyer?.(); } catch {}
      try { unsubFirestoreChatsSeller?.(); } catch {}
    };
  }, [isLoggedIn, currentUser?.id, currentUser?.phone, currentUser?.email]);

  const markChatThreadRead = (threadId: string) => {
    if (!threadId || !isEffectiveLoggedIn(isLoggedIn, currentUser)) return;
    const readerId = currentUser.id;

    setRawChatThreads(prev => {
      const updated = prev.map(thread => {
        if (thread.id !== threadId) return thread;
        const updatedMsgs = (thread.messages || []).map(m =>
          m.senderId !== readerId ? { ...m, status: 'seen' as const } : m
        );
        return { ...thread, unreadCount: 0, messages: updatedMsgs };
      });
      storage.setItem('marketbd_chat_threads', JSON.stringify(updated));
      return updated;
    });

    setActiveChat(curr => {
      if (!curr || curr.id !== threadId) return curr;
      const updatedMsgs = (curr.messages || []).map(m =>
        m.senderId !== readerId ? { ...m, status: 'seen' as const } : m
      );
      return { ...curr, unreadCount: 0, messages: updatedMsgs };
    });

    if (typeof fetch !== 'undefined') {
      fetch('/api/chats/read', {
        method: 'POST',
        headers: getApiAuthHeaders(currentUser),
        body: JSON.stringify({ threadId, readerId })
      }).catch(() => {});
    }
    const targetThread =
      rawChatThreads.find(t => t.id === threadId) ||
      (activeChat?.id === threadId ? activeChat : undefined);

    if (targetThread && canWriteChatToFirestore(threadId, targetThread.buyerId, targetThread.seller?.id)) {
      safeFirestoreUpdateDoc(doc(db, 'chats', threadId), {
        unreadCount: 0,
      }).catch(() => {});
    }
  };

  const deleteChatThread = (threadId: string) => {
    if (!threadId || !isEffectiveAdmin(isLoggedIn, currentUser, userRole)) return;
    setRawChatThreads(prev => {
      const updated = prev.filter(t => t.id !== threadId);
      storage.setItem('marketbd_chat_threads', JSON.stringify(updated));
      return updated;
    });
    setActiveChat(curr => (curr && curr.id === threadId ? null : curr));

    if (typeof fetch !== 'undefined') {
      fetch(`/api/chats/${encodeURIComponent(threadId)}`, {
        method: 'DELETE',
        headers: getApiAuthHeaders(currentUser, false)
      }).catch(() => {});
    }
    if (
      auth.currentUser &&
      isValidFirestoreDocId(threadId) &&
      isFirebaseAdminUser(auth.currentUser)
    ) {
      safeFirestoreDeleteDoc(doc(db, 'chats', threadId)).catch(() => {});
    }
  };

  useEffect(() => {
    if (activeChat && activeChat.unreadCount > 0) {
      markChatThreadRead(activeChat.id);
    }
  }, [activeChat?.id]);

  // Real-time messaging (server-authoritative via /api/chats/message + Firestore)
  const sendMessage = (threadId: string, text: string, offerAmount?: number, imageUrl?: string, videoUrl?: string) => {
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      openAuthModal('chat');
      return;
    }
    const isAdminSender = isEffectiveAdmin(isLoggedIn, currentUser, userRole);
    const currentThread =
      rawChatThreads.find(t => t.id === threadId) ||
      (activeChat?.id === threadId ? activeChat : undefined);

    if (currentThread?.replyDisabled && !isAdminSender) {
      return;
    }

    const trimmedText = (text || '').trim();
    const displayMsg =
      trimmedText ||
      (videoUrl
        ? language === 'bn'
          ? '🎬 [ভিডিও]'
          : '🎬 [Video]'
        : imageUrl
        ? language === 'bn'
          ? '📷 [ছবি]'
          : '📷 [Photo]'
        : '');
    if (!threadId || !displayMsg) return;

    const msgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    const senderId = currentUser.id;

    const newMessage: ChatMessage = {
      id: msgId,
      senderId,
      receiverId:
        currentThread?.seller?.id === senderId
          ? currentThread?.buyerId || 'buyer'
          : currentThread?.seller?.id || 'seller',
      productId: currentThread?.productId || '',
      text: displayMsg,
      ...(imageUrl ? { image: imageUrl, mediaType: 'image' as const } : {}),
      ...(videoUrl ? { video: videoUrl, mediaType: 'video' as const } : {}),
      timestamp: nowIso,
      isOffer: Boolean(offerAmount),
      offerAmount,
      offerStatus: offerAmount ? 'pending' : undefined,
      status: 'sent'
    };

    let updatedSnapshot: ChatThread | undefined = currentThread
      ? {
          ...currentThread,
          lastMessage: displayMsg,
          lastMessageTime: nowIso,
          messages: [...(currentThread.messages || []), newMessage]
        }
      : undefined;

    setRawChatThreads(prev => {
      const hasThread = prev.some(t => t.id === threadId);
      const source = hasThread ? prev : updatedSnapshot ? [updatedSnapshot, ...prev] : prev;
      const updated = source.map(thread => {
        if (thread.id !== threadId) return thread;
        const msgs = Array.isArray(thread.messages) ? thread.messages : [];
        const nextMsgs = msgs.some(m => m.id === msgId) ? msgs : [...msgs, newMessage];
        const nextThread: ChatThread = {
          ...thread,
          lastMessage: displayMsg,
          lastMessageTime: nowIso,
          messages: nextMsgs
        };
        updatedSnapshot = nextThread;
        return nextThread;
      });
      storage.setItem('marketbd_chat_threads', JSON.stringify(updated));
      return updated;
    });

    setActiveChat(curr => {
      if (!curr || curr.id !== threadId) return curr;
      const currMsgs = Array.isArray(curr.messages) ? curr.messages : [];
      return {
        ...curr,
        lastMessage: displayMsg,
        lastMessageTime: nowIso,
        messages: [...currMsgs, newMessage]
      };
    });

    if (typeof fetch !== 'undefined') {
      fetch('/api/chats/message', {
        method: 'POST',
        headers: getApiAuthHeaders(currentUser),
        body: JSON.stringify({
          threadId,
          message: newMessage,
          threadSnapshot: currentThread
        })
      })
        .then(async res => {
          if (res.status === 403) {
            setRawChatThreads(prev => {
              const reverted = prev.map(t =>
                t.id === threadId
                  ? {
                      ...t,
                      replyDisabled: true,
                      messages: (t.messages || []).filter(m => m.id !== msgId),
                    }
                  : t
              );
              storage.setItem('marketbd_chat_threads', JSON.stringify(reverted));
              return reverted;
            });
            setActiveChat(curr =>
              curr && curr.id === threadId
                ? {
                    ...curr,
                    replyDisabled: true,
                    messages: (curr.messages || []).filter(m => m.id !== msgId),
                  }
                : curr
            );
            return null;
          }
          const ct = res.headers.get('content-type') || '';
          if (!res.ok || !ct.includes('application/json')) return null;
          return res.json();
        })
        .then(payload => {
          if (!payload || !payload.data) return;
          const serverThread: ChatThread = {
            ...payload.data,
            messages: Array.isArray(payload.data.messages) ? payload.data.messages : [],
            unreadCount: 0,
          };
          setRawChatThreads(prev => {
            const next = prev.map(t => (t.id === threadId ? serverThread : t));
            storage.setItem('marketbd_chat_threads', JSON.stringify(next));
            return next;
          });
          setActiveChat(curr => (curr && curr.id === threadId ? serverThread : curr));
        })
        .catch(() => {});
    }

    if (updatedSnapshot && canWriteChatToFirestore(threadId, updatedSnapshot.buyerId, updatedSnapshot.seller?.id)) {
      const clampedSnapshot: ChatThread = {
        ...updatedSnapshot,
        id: String(updatedSnapshot.id).slice(0, 128),
        productId: String(updatedSnapshot.productId || 'general').slice(0, 128),
        buyerId: String(updatedSnapshot.buyerId || senderId).slice(0, 128),
        buyerName: String(updatedSnapshot.buyerName || 'Buyer').slice(0, 120),
        lastMessage: String(updatedSnapshot.lastMessage || '').slice(0, 2000),
        messages: Array.isArray(updatedSnapshot.messages) ? updatedSnapshot.messages.slice(-500) : [],
      };
      safeFirestoreSetDoc(doc(db, 'chats', threadId), clampedSnapshot, { merge: true }).catch(() => {});
    }

    const receiverId = newMessage.receiverId;
    if (receiverId && receiverId !== senderId && receiverId !== 'buyer' && receiverId !== 'seller') {
      const msgNotifId = makeSafeFirestoreId(`notif_msg_${msgId}`, 'notif_msg');
      const senderLabel = currentUser?.name || (language === 'bn' ? 'নতুন ক্রেতা/বিক্রেতা' : 'MarketBD User');
      const msgTitle = language === 'bn' ? `💬 ${senderLabel} থেকে নতুন মেসেজ` : `💬 New message from ${senderLabel}`;
      const chatRoute = `#/chat/${threadId}`;
      const dedupKey = `chat_msg_${msgId}`;

      if (canWriteNotificationToFirestore(msgNotifId, receiverId, 'message', senderId)) {
        safeFirestoreSetDoc(
          doc(db, 'user_notifications', msgNotifId),
          {
            id: msgNotifId,
            userId: String(receiverId).slice(0, 128),
            senderId: String(senderId).slice(0, 128),
            category: 'new_message',
            type: 'message',
            title: msgTitle.slice(0, 200),
            message: displayMsg.slice(0, 140),
            link: chatRoute.slice(0, 300),
            dedupKey,
            isRead: false,
            time: nowIso
          },
          { merge: true }
        ).catch(() => {});
      }

      dispatchFreePushEvent({
        category: 'new_message',
        targetUserId: receiverId,
        title: msgTitle,
        body: displayMsg.slice(0, 140),
        route: chatRoute,
        entityId: threadId,
        dedupKey
      }).catch(() => {});
    }
  };

  const openChatForProduct = (product: Product): string => {
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      pendingChatProductRef.current = product;
      openAuthModal('chat');
      return '';
    }

    const buyerId = currentUser.id;
    const existing = chatThreads.find(
      t => t.productId === product.id && (t.buyerId === buyerId || t.seller?.id === buyerId)
    );
    if (existing) {
      const normalized = {
        ...existing,
        messages: Array.isArray(existing.messages) ? existing.messages : [],
      };
      setActiveChat(normalized);
      setSelectedProductState(null);
      setActiveTab('chat');
      if (normalized.unreadCount > 0) {
        markChatThreadRead(normalized.id);
      }
      return normalized.id;
    }

    const safeProduct = sanitizeProductSellerForPublic(product);
    const threadId = makeSafeFirestoreId(`thread-${safeProduct.id}-${buyerId}`, 'thread');
    const nowIso = new Date().toISOString();
    const newThread: ChatThread = {
      id: threadId,
      productId: String(safeProduct.id).slice(0, 128),
      productTitle: language === 'bn' && safeProduct.titleBn ? safeProduct.titleBn : safeProduct.title,
      productImage: safeProduct.images?.[0] || customLogoUrl || '/logo.jpg',
      productPrice: safeProduct.price || 0,
      seller: safeProduct.seller,
      buyerId: String(buyerId).slice(0, 128),
      buyerName: String(currentUser.name || (language === 'bn' ? 'ক্রেতা' : 'Buyer')).slice(0, 120),
      buyerPhone: currentUser.phone,
      buyerEmail: currentUser.email,
      lastMessage: '',
      lastMessageTime: nowIso,
      unreadCount: 0,
      messages: []
    };

    setRawChatThreads(prev => {
      const updated = [newThread, ...prev.filter(t => t.id !== threadId && !isDummyChatThread(t))];
      storage.setItem('marketbd_chat_threads', JSON.stringify(updated));
      return updated;
    });

    setActiveChat(newThread);
    setSelectedProductState(null);
    setActiveTab('chat');

    if (typeof fetch !== 'undefined') {
      fetch('/api/chats/thread', {
        method: 'POST',
        headers: getApiAuthHeaders(currentUser),
        body: JSON.stringify({ thread: newThread })
      }).catch(() => {});
    }

    if (canWriteChatToFirestore(threadId, newThread.buyerId, newThread.seller?.id)) {
      safeFirestoreSetDoc(doc(db, 'chats', threadId), newThread, { merge: true }).catch(() => {});
    }

    return threadId;
  };

  const toggleChatReplyLock = (threadId: string, disabled: boolean) => {
    if (!threadId || !isEffectiveAdmin(isLoggedIn, currentUser, userRole)) return;
    setRawChatThreads(prev => {
      const updated = prev.map(t => (t.id === threadId ? { ...t, replyDisabled: disabled } : t));
      storage.setItem('marketbd_chat_threads', JSON.stringify(updated));
      return updated;
    });
    setActiveChat(curr => (curr && curr.id === threadId ? { ...curr, replyDisabled: disabled } : curr));
    if (typeof fetch !== 'undefined') {
      fetch('/api/chats/thread-settings', {
        method: 'POST',
        headers: getApiAuthHeaders(currentUser),
        body: JSON.stringify({ threadId, replyDisabled: disabled }),
      }).catch(() => {});
    }
    const target = rawChatThreads.find(t => t.id === threadId) || (activeChat?.id === threadId ? activeChat : undefined);
    if (target && canWriteChatToFirestore(threadId, target.buyerId, target.seller?.id)) {
      safeFirestoreSetDoc(doc(db, 'chats', threadId), { replyDisabled: disabled }, { merge: true }).catch(() => {});
    }
  };

  const openChatWithCustomer = (customer: UserProfile, product?: Product): string => {
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      openAuthModal('chat');
      return '';
    }

    const safeCustomerId = String(customer.id || customer.phone || 'customer').replace(/[^a-zA-Z0-9_-]/g, '_');
    const threadId = product
      ? `thread-${product.id}-${safeCustomerId}`
      : `thread-customer-${safeCustomerId}`;

    const isAdminInitiator = isEffectiveAdmin(isLoggedIn, currentUser, userRole);
    const isSupportThread = !product;

    const existing = rawChatThreads.find(
      t =>
        !isDummyChatThread(t) &&
        (t.id === threadId ||
          t.buyerId === customer.id ||
          (customer.phone && (t.buyerPhone === customer.phone || t.seller?.phone === customer.phone)))
    );

    if (existing) {
      const shouldDefaultLock = isAdminInitiator && isSupportThread && existing.replyDisabled === undefined;
      const normalized: ChatThread = {
        ...existing,
        ...(shouldDefaultLock ? { replyDisabled: true } : {}),
        messages: Array.isArray(existing.messages) ? existing.messages : [],
      };
      if (shouldDefaultLock) {
        toggleChatReplyLock(existing.id, true);
      }
      setActiveChat(normalized);
      setSelectedProductState(null);
      setActiveTab('chat');
      if (normalized.unreadCount > 0) {
        markChatThreadRead(normalized.id);
      }
      return normalized.id;
    }

    const nowIso = new Date().toISOString();
    const safeSupportName = getSafeCustomerDisplaySellerName(currentUser?.name, {
      isSupportThread: true,
      language,
    });
    const senderSeller = isAdminInitiator
      ? {
          id: currentUser?.id || 'admin-master',
          name: safeSupportName,
          avatar: currentUser?.avatar || customLogoUrl || '/logo.jpg',
          phone: currentUser?.phone || systemNotice.contactPhone || '01533830784',
          hidePhone: false,
          showPhoneNumber: true,
          email: currentUser?.email || systemNotice.contactEmail || 'official.marketsbd@gmail.com',
          memberSince: currentUser?.memberSince || '2024',
          location: currentUser?.location || { division: 'Dhaka', district: 'Dhaka' },
          isVerified: true,
          rating: 5,
          totalReviews: 0,
        }
      : {
          id: 'admin-master',
          name: language === 'bn' ? 'MarketBD সাপোর্ট' : 'MarketBD Support',
          avatar: customLogoUrl || '/logo.jpg',
          phone: systemNotice.contactPhone || '01533830784',
          hidePhone: false,
          showPhoneNumber: true,
          email: systemNotice.contactEmail || 'official.marketsbd@gmail.com',
          memberSince: '2024',
          location: { division: 'Dhaka', district: 'Dhaka' },
          isVerified: true,
          rating: 5,
          totalReviews: 0,
        };

    const newThread: ChatThread = {
      id: threadId,
      productId: product?.id || 'customer-support',
      productTitle: product
        ? (language === 'bn' && product.titleBn ? product.titleBn : product.title)
        : (language === 'bn' ? `কাস্টমার বার্তা: ${customer.name || customer.phone}` : `Customer Notice: ${customer.name || customer.phone}`),
      productImage: product?.images?.[0] || customer.avatar || customLogoUrl || '/logo.jpg',
      productPrice: product?.price || 0,
      seller: senderSeller,
      buyerId: customer.id || safeCustomerId,
      buyerName: customer.name || customer.phone || (language === 'bn' ? 'কাস্টমার' : 'Customer'),
      buyerPhone: customer.phone,
      buyerEmail: customer.email,
      isCustomerCare: isSupportThread,
      replyDisabled: Boolean(isAdminInitiator && isSupportThread),
      lastMessage: '',
      lastMessageTime: nowIso,
      unreadCount: 0,
      messages: [],
    };

    setRawChatThreads(prev => {
      const updated = [newThread, ...prev.filter(t => t.id !== threadId && !isDummyChatThread(t))];
      storage.setItem('marketbd_chat_threads', JSON.stringify(updated));
      return updated;
    });

    setActiveChat(newThread);
    setSelectedProductState(null);
    setActiveTab('chat');

    if (typeof fetch !== 'undefined') {
      fetch('/api/chats/thread', {
        method: 'POST',
        headers: getApiAuthHeaders(currentUser),
        body: JSON.stringify({ thread: newThread })
      }).catch(() => {});
    }
    if (canWriteChatToFirestore(threadId, newThread.buyerId, newThread.seller?.id)) {
      safeFirestoreSetDoc(
        doc(db, 'chats', threadId),
        {
          ...newThread,
          buyerName: String(newThread.buyerName || 'Customer').slice(0, 120),
        },
        { merge: true }
      ).catch(() => {});
    }

    return threadId;
  };

  const markNotificationRead = (id: string) => {
    setNotifications(prev =>
      prev.map(n => (n.id === id ? { ...n, isRead: true } : n))
    );
    try {
      const safeId = isValidFirestoreDocId(id) ? id : '';
      const isBroadcast = safeId.startsWith('ann_');
      if (safeId && auth.currentUser && (!isBroadcast || isFirebaseAdminUser(auth.currentUser))) {
        safeFirestoreUpdateDoc(doc(db, 'user_notifications', safeId), {
          isRead: true,
          readAt: new Date().toISOString()
        }).catch(() => {});
      }
      if (typeof fetch !== 'undefined' && currentUserRef.current?.id) {
        fetch('/api/push', {
          method: 'POST',
          headers: getApiAuthHeaders(currentUserRef.current),
          body: JSON.stringify({
            action: 'mark_read',
            notificationId: id,
            userId: currentUserRef.current.id
          })
        }).catch(() => {});
      }
    } catch {}
  };

  const addNewAd = (adData: Partial<Product>): Product => {
    const isExplicitlyVisible = Boolean(
      adData.showPhoneNumber ??
      adData.seller?.showPhoneNumber ??
      (adData.seller?.hidePhone === false && adData.seller?.showPhoneNumber !== false)
    );
    const rawPhone = adData.seller?.phone || currentUser?.phone || '01712345678';
    const phoneValidation = validateBangladeshiPhone(rawPhone);
    const cleanPhone = phoneValidation.isValid ? phoneValidation.normalized : rawPhone;

    const effectiveSellerId = auth.currentUser?.uid || currentUser?.id || adData.seller?.id || 'user-' + Date.now();
    const rawProduct = sanitizeProductSellerForPublic({
      id: 'prod-' + Date.now(),
      title: adData.title || 'Untitled Ad',
      titleBn: adData.titleBn || adData.title,
      slug: (adData.title || 'ad').toLowerCase().replace(/\s+/g, '-'),
      category: adData.category || 'mobiles',
      subCategory: adData.subCategory || '',
      brand: adData.brand || '',
      model: adData.model || '',
      price: adData.price || 0,
      originalPrice: adData.originalPrice,
      isNegotiable: adData.isNegotiable ?? true,
      condition: adData.condition || 'used_good',
      images: adData.images && adData.images.length > 0 ? adData.images : [DEFAULT_FALLBACK_IMAGE],
      description: adData.description || '',
      descriptionBn: adData.descriptionBn || adData.description,
      location: adData.location || { division: 'dhaka', district: 'dhaka_d', thana: 'dhanmondi' },
      showPhoneNumber: isExplicitlyVisible,
      sellerId: adData.seller?.id || effectiveSellerId,
      seller: {
        id: adData.seller?.id || effectiveSellerId,
        name: adData.seller?.name || currentUser?.name || 'MarketBD Seller',
        avatar: adData.seller?.avatar || currentUser?.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
        phone: cleanPhone,
        hidePhone: !isExplicitlyVisible,
        showPhoneNumber: isExplicitlyVisible,
        email: adData.seller?.email || currentUser?.email || '',
        memberSince: adData.seller?.memberSince || currentUser?.memberSince || '2026',
        location: adData.location || { division: 'dhaka', district: 'dhaka_d', thana: 'dhanmondi' },
        isVerified: true,
        rating: 5.0,
        totalReviews: 1,
        badge: adData.seller?.badge || 'Verified Merchant'
      },
      postedAt: new Date().toISOString(),
      views: 1,
      likes: 0,
      adType: adData.adType || 'regular',
      isDeliveryAvailable: adData.isDeliveryAvailable ?? true,
      warranty: adData.warranty || '',
      features: adData.features || [],
      paymentInfo: adData.paymentInfo,
      specifications: adData.specifications || {},
      status: 'pending' as const,
      isApproved: false,
      isActive: false,
      moderationStatus: 'pending'
    });

    // New ads start in pending status until admin approval or auto-approval timer completes.
    const newProduct: Product = makePendingProduct(rawProduct as Product);
    localCustomProductsRef.current = [
      newProduct,
      ...localCustomProductsRef.current.filter(p => p.id !== newProduct.id),
    ];

    setProducts(prev => {
      const updated = [newProduct, ...prev];
      try {
        persistCompactProductsCache(updated);
      } catch (e) {
        console.error('Error persisting new ad:', e);
      }
      return updated;
    });

    // Save directly to Firestore 'products' collection (when signed in with matching UID or Firebase Admin) & authenticated REST API
    try {
      if (canWriteProductToFirestore(newProduct.id, newProduct.sellerId, newProduct.seller?.id)) {
        safeFirestoreSetDoc(
          doc(db, 'products', newProduct.id),
          { ...newProduct, title: String(newProduct.title || 'Untitled Ad').slice(0, 200) },
          { merge: true }
        ).catch(() => {});
      }
      fetch('/api/products', {
        method: 'POST',
        headers: getApiAuthHeaders(currentUser),
        body: JSON.stringify(newProduct)
      }).catch(() => {});
    } catch (e) {}

    // Trigger Search Notifications for users who previously searched or set alert for matching query
    (savedAlerts || []).forEach(alertItem => {
      if (!alertItem || !alertItem.query) return;
      const q = String(alertItem.query).toLowerCase().trim();
      const t = String(newProduct.title || '').toLowerCase();
      const d = String(newProduct.description || '').toLowerCase();
      if (q && (t.includes(q) || d.includes(q) || (alertItem.category && alertItem.category === newProduct.category))) {
        setNotifications(prev => [
          {
            id: 'notif-alert-' + Date.now() + Math.floor(Math.random() * 1000),
            title: 'সার্চ নোটিফিকেশন এলার্ট 🔔',
            message: `আপনার পূর্বে সার্চ করা "${alertItem.query}" রিলেটেড নতুন একটি প্রোডাক্ট লিস্ট করা হয়েছে: "${newProduct.title}" (মূল্য: ৳${newProduct.price.toLocaleString()})`,
            time: 'Just now',
            isRead: false,
            type: 'system'
          },
          ...prev
        ]);
      }
    });

    // Send under review confirmation notification to seller
    try {
      const myPostedAdsRaw = storage.getItem('marketbd_my_posted_ads');
      const myPostedAds: string[] = myPostedAdsRaw ? JSON.parse(myPostedAdsRaw) : [];
      if (!myPostedAds.includes(newProduct.id)) {
        myPostedAds.push(newProduct.id);
        storage.setItem('marketbd_my_posted_ads', JSON.stringify(myPostedAds));
      }
    } catch (e) {}

    const newAdReviewId = 'notif-review-' + newProduct.id;
    const newAdNotifTitle = language === 'bn' ? 'বিজ্ঞাপন পর্যালোচনায় রয়েছে' : 'Your advertisement is under review.';
    const newAdNotifMsg = language === 'bn'
      ? `আপনার "${newProduct.title}" বিজ্ঞাপনটি পর্যালোচনার জন্য জমা হয়েছে। অ্যাডমিন অনুমোদন করলেই লাইভ হবে।`
      : `Your advertisement "${newProduct.title}" is submitted for review. It will go live once approved.`;

    setNotifications(prev => [
      {
        id: newAdReviewId,
        title: newAdNotifTitle,
        message: newAdNotifMsg,
        time: 'Just now',
        isRead: false,
        type: 'approval',
        link: `#/product/${newProduct.id}`
      },
      ...prev
    ]);

    sendLocalBrowserPushNotification({
      title: newAdNotifTitle,
      body: newAdNotifMsg,
      url: `#/product/${newProduct.id}`,
      category: 'ad_live',
      dedupKey: newAdReviewId
    });

    try {
      if (canWriteNotificationToFirestore(newAdReviewId, effectiveSellerId, 'approval')) {
        const notifDoc = {
          id: newAdReviewId,
          userId: String(effectiveSellerId).slice(0, 128),
          category: 'ad_live',
          title: newAdNotifTitle.slice(0, 200),
          message: newAdNotifMsg.slice(0, 1000),
          time: new Date().toISOString(),
          targetProductId: newProduct.id,
          link: `#/product/${newProduct.id}`.slice(0, 300),
          sellerPhone: newProduct.seller?.phone || '',
          sellerEmail: newProduct.seller?.email || '',
          type: 'approval',
          dedupKey: newAdReviewId,
          isRead: false
        };
        safeFirestoreSetDoc(doc(db, 'user_notifications', newAdReviewId), notifDoc, { merge: true }).catch(() => {});
      }
    } catch (e) {}

    return newProduct;
  };

  const [editingAd, setEditingAd] = useState<Product | null>(null);

  const updateProductStatus = (id: string, status: 'active' | 'approved' | 'pending' | 'sold' | 'rejected' | 'expired', reason?: string) => {
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      openAuthModal('general');
      return;
    }
    const adminOk = isEffectiveAdmin(isLoggedIn, currentUser, userRole);
    const existingTarget = products.find(p => p.id === id);
    if (!existingTarget) return;

    const ownerOk = isAdOwner(existingTarget, currentUser, isLoggedIn);
    if (!adminOk && !ownerOk) return;

    const effectiveStatus: 'active' | 'pending' | 'sold' | 'rejected' | 'expired' = (status === 'approved' ? 'active' : status);
    // Non-admins cannot self-reject or approve pending/rejected ads directly to live
    if (!adminOk) {
      if (effectiveStatus === 'rejected') return;
      if (effectiveStatus === 'active' && existingTarget.status !== 'sold') return;
    }

    let targetTitle = existingTarget.title;
    let updatedTargetProduct: Product | undefined;
    let approvedLiveProduct: Product | undefined;
    let shouldSendLiveNotif = false;

    setProducts(prev => {
      const updated = prev.map(p => {
        if (p.id === id) {
          targetTitle = p.title;
          let updatedItem: Product;
          if (effectiveStatus === 'active') {
            if (!p.isApproved || p.status !== 'active' || !p.liveNotificationSent) {
              shouldSendLiveNotif = true;
            }
            updatedItem = makeApprovedProduct(p, currentUser?.email);
            approvedLiveProduct = updatedItem;
          } else if (effectiveStatus === 'rejected') {
            updatedItem = makeRejectedProduct(p, reason, currentUser?.email);
          } else {
            updatedItem = {
              ...p,
              status: effectiveStatus,
              isActive: false,
              isApproved: false,
              moderationStatus: effectiveStatus === 'pending' ? 'pending' : 'approved',
              updatedAt: new Date().toISOString(),
              rejectionReason: undefined,
              liveNotificationSent: false
            };
          }
          updatedTargetProduct = updatedItem;
          return updatedItem;
        }
        return p;
      });
      if (updatedTargetProduct) {
        localCustomProductsRef.current = [
          updatedTargetProduct,
          ...localCustomProductsRef.current.filter(p => p.id !== updatedTargetProduct!.id),
        ];
      }
      try {
        persistCompactProductsCache(updated);
      } catch (e) {
        console.error('Error persisting products on status update:', e);
      }
      return updated;
    });

    // Realtime sync status to Firestore (guarded by auth/ownership/admin rules) and Server API
    try {
      if (updatedTargetProduct) {
        const canSyncFirestore =
          canWriteProductToFirestore(id, updatedTargetProduct.sellerId, updatedTargetProduct.seller?.id) &&
          (isFirebaseAdminUser(auth.currentUser) || (existingTarget.status === 'active' || updatedTargetProduct.status !== 'active'));
        if (canSyncFirestore) {
          safeFirestoreSetDoc(
            doc(db, 'products', id),
            { ...updatedTargetProduct, title: String(updatedTargetProduct.title || 'MarketBD Ad').slice(0, 200) },
            { merge: true }
          ).catch(() => {});
        }
        fetch('/api/products/' + encodeURIComponent(id), {
          method: 'PUT',
          headers: getApiAuthHeaders(currentUser),
          body: JSON.stringify(updatedTargetProduct)
        }).catch(() => {});
      }
    } catch (e) {}

    if (adminOk) {
      logAdminAction({
        action: effectiveStatus === 'active' ? 'Approved Ad' : effectiveStatus === 'rejected' ? 'Rejected Ad' : effectiveStatus === 'sold' ? 'Marked Ad as Sold' : effectiveStatus === 'expired' ? 'Marked Ad as Expired' : 'Updated Ad Status',
        actionType: 'ad_moderation',
        targetId: id,
        targetTitle: targetTitle || id,
        details: effectiveStatus === 'active'
          ? `Ad approved and published to live marketplace queue.`
          : effectiveStatus === 'rejected'
          ? `Ad rejected. Reason: ${reason || 'Terms violation'}`
          : `Ad status updated to ${effectiveStatus}.`
      });
    }

    const sellerId = existingTarget.sellerId || existingTarget.seller?.id || '';
    const isTargetMe = Boolean(sellerId && currentUser?.id && sellerId === currentUser.id);

    if (effectiveStatus === 'active' && shouldSendLiveNotif && approvedLiveProduct) {
      const notifId = `notif_live_${approvedLiveProduct.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      const title = language === 'bn' ? '🎉 বিজ্ঞাপন এখন লাইভ!' : '🎉 Your advertisement is now live!';
      const message = language === 'bn'
        ? `আপনার "${approvedLiveProduct.title}" বিজ্ঞাপনটি এখন লাইভ হয়েছে।`
        : `Your advertisement "${approvedLiveProduct.title}" is now live.`;
      const productRoute = `#/product/${approvedLiveProduct.id}`;

      if (isTargetMe) {
        setNotifications(prev => {
          if (prev.some(n => n.id === notifId)) return prev;
          return [
            {
              id: notifId,
              title,
              message,
              time: 'Just now',
              isRead: false,
              type: 'approval',
              link: productRoute
            },
            ...prev
          ];
        });
        sendLocalBrowserPushNotification({ title, body: message, url: productRoute, category: 'ad_live', dedupKey: notifId });
      }

      if (sellerId) {
        dispatchFreePushEvent({
          category: 'ad_live',
          targetUserId: sellerId,
          targetPhone: approvedLiveProduct.seller?.phone,
          targetEmail: approvedLiveProduct.seller?.email,
          title,
          body: message,
          route: productRoute,
          entityId: approvedLiveProduct.id,
          dedupKey: `ad_live_${approvedLiveProduct.id}`
        }).catch(() => {});

        if (canWriteNotificationToFirestore(notifId, sellerId, 'approval')) {
          safeFirestoreSetDoc(
            doc(db, 'user_notifications', notifId),
            {
              id: notifId,
              userId: String(sellerId).slice(0, 128),
              category: 'ad_live',
              title: title.slice(0, 200),
              message: message.slice(0, 1000),
              time: new Date().toISOString(),
              targetProductId: approvedLiveProduct.id,
              link: productRoute.slice(0, 300),
              sellerPhone: approvedLiveProduct.seller?.phone || '',
              sellerEmail: approvedLiveProduct.seller?.email || '',
              type: 'approval',
              dedupKey: `ad_live_${approvedLiveProduct.id}`,
              isRead: false
            },
            { merge: true }
          ).catch(() => {});
        }
      }

      // Dispatch exact Ad Live SMS (if balance available) + Email (or Email-only fallback) with Ad ID deduplication
      if (!existingTarget.liveNotificationSent) {
        triggerAdLiveNotification({
          adId: approvedLiveProduct.id,
          phone: approvedLiveProduct.seller?.phone || '',
          email: approvedLiveProduct.seller?.email || '',
          userId: sellerId || currentUser?.id || 'admin-master',
        }).catch(() => {});
      }
    } else if (effectiveStatus === 'rejected') {
      const rejectNotifId = `notif_reject_${id}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      const dedupKey = `ad_rejected_${id}_${Math.floor(Date.now() / 60000)}`;
      const title = language === 'bn' ? 'বিজ্ঞাপন পর্যালোচনায় প্রত্যাখ্যাত হয়েছে' : 'Your advertisement was rejected.';
      const message = language === 'bn'
        ? `আপনার "${targetTitle}" বিজ্ঞাপনটি পর্যালোচনায় প্রত্যাখ্যাত হয়েছে। কারণ: ${reason || 'তথ্য সংশোধন প্রয়োজন'}`
        : `Your ad "${targetTitle}" was rejected. Reason: ${reason || 'Edit required'}.`;
      const route = '#/dashboard/ads';

      if (isTargetMe) {
        setNotifications(prev => [
          {
            id: rejectNotifId,
            title,
            message,
            time: 'Just now',
            isRead: false,
            type: 'system',
            link: route
          },
          ...prev
        ]);
        sendLocalBrowserPushNotification({ title, body: message, url: route, category: 'ad_rejected', dedupKey });
      }

      if (sellerId) {
        dispatchFreePushEvent({
          category: 'ad_rejected',
          targetUserId: sellerId,
          targetPhone: existingTarget.seller?.phone,
          targetEmail: existingTarget.seller?.email,
          title,
          body: message,
          route,
          entityId: id,
          dedupKey
        }).catch(() => {});

        if (canWriteNotificationToFirestore(rejectNotifId, sellerId, 'system')) {
          safeFirestoreSetDoc(
            doc(db, 'user_notifications', rejectNotifId),
            {
              id: rejectNotifId,
              userId: String(sellerId).slice(0, 128),
              category: 'ad_rejected',
              type: 'system',
              title: title.slice(0, 200),
              message: message.slice(0, 1000),
              link: route,
              targetProductId: id,
              dedupKey,
              isRead: false,
              time: new Date().toISOString()
            },
            { merge: true }
          ).catch(() => {});
        }
      }
    } else if (effectiveStatus === 'sold') {
      const soldNotifId = `notif_sold_${id}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      const dedupKey = `ad_sold_${id}_${Math.floor(Date.now() / 60000)}`;
      const title = language === 'bn' ? 'বিজ্ঞাপন বিক্রি সম্পন্ন চিহ্নিত হয়েছে 🏷️' : 'Ad Marked as Sold 🏷️';
      const message = language === 'bn'
        ? `আপনার "${targetTitle}" বিজ্ঞাপনটি 'বিক্রি হয়েছে (Sold Out)' হিসেবে চিহ্নিত করা হয়েছে।`
        : `Your ad "${targetTitle}" was marked as sold.`;
      const route = '#/dashboard/ads';

      if (isTargetMe) {
        setNotifications(prev => [
          {
            id: soldNotifId,
            title,
            message,
            time: 'Just now',
            isRead: false,
            type: 'system',
            link: route
          },
          ...prev
        ]);
        sendLocalBrowserPushNotification({ title, body: message, url: route, category: 'ad_sold', dedupKey });
      }

      if (sellerId) {
        dispatchFreePushEvent({
          category: 'ad_sold',
          targetUserId: sellerId,
          targetPhone: existingTarget.seller?.phone,
          targetEmail: existingTarget.seller?.email,
          title,
          body: message,
          route,
          entityId: id,
          dedupKey
        }).catch(() => {});

        if (canWriteNotificationToFirestore(soldNotifId, sellerId, 'system')) {
          safeFirestoreSetDoc(
            doc(db, 'user_notifications', soldNotifId),
            {
              id: soldNotifId,
              userId: String(sellerId).slice(0, 128),
              category: 'ad_sold',
              type: 'system',
              title: title.slice(0, 200),
              message: message.slice(0, 1000),
              link: route,
              targetProductId: id,
              dedupKey,
              isRead: false,
              time: new Date().toISOString()
            },
            { merge: true }
          ).catch(() => {});
        }
      }
    } else if (effectiveStatus === 'expired') {
      const expNotifId = `notif_exp_${id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      const dedupKey = `ad_expired_${id}`;
      const title = language === 'bn' ? '⏰ বিজ্ঞাপনের মেয়াদ শেষ হয়েছে' : '⏰ Advertisement Expired';
      const message = language === 'bn'
        ? `আপনার "${targetTitle}" বিজ্ঞাপনের মেয়াদ শেষ হয়েছে। ড্যাশবোর্ড থেকে ১-ক্লিকে রিনিউ করুন।`
        : `Your ad "${targetTitle}" has expired. Renew it in 1 click from your dashboard.`;
      const route = '#/dashboard/ads';

      if (isTargetMe) {
        setNotifications(prev => [
          {
            id: expNotifId,
            title,
            message,
            time: 'Just now',
            isRead: false,
            type: 'system',
            link: route
          },
          ...prev
        ]);
        sendLocalBrowserPushNotification({ title, body: message, url: route, category: 'ad_expired', dedupKey });
      }

      if (sellerId) {
        dispatchFreePushEvent({
          category: 'ad_expired',
          targetUserId: sellerId,
          targetPhone: existingTarget.seller?.phone,
          targetEmail: existingTarget.seller?.email,
          title,
          body: message,
          route,
          entityId: id,
          dedupKey
        }).catch(() => {});

        if (canWriteNotificationToFirestore(expNotifId, sellerId, 'system')) {
          safeFirestoreSetDoc(
            doc(db, 'user_notifications', expNotifId),
            {
              id: expNotifId,
              userId: String(sellerId).slice(0, 128),
              category: 'ad_expired',
              type: 'system',
              title: title.slice(0, 200),
              message: message.slice(0, 1000),
              link: route,
              targetProductId: id,
              dedupKey,
              isRead: false,
              time: new Date().toISOString()
            },
            { merge: true }
          ).catch(() => {});
        }
      }
    } else if (effectiveStatus === 'pending') {
      const title = language === 'bn' ? 'বিজ্ঞাপন পর্যালোচনায় রয়েছে' : 'Your advertisement is under review.';
      const message = language === 'bn'
        ? 'আপনার বিজ্ঞাপনটি পর্যালোচনার জন্য জমা দেওয়া হয়েছে।'
        : 'Your advertisement is under review.';
      const route = '#/dashboard/ads';

      if (isTargetMe) {
        setNotifications(prev => [
          {
            id: 'notif-review-q-' + Date.now(),
            title,
            message,
            time: 'Just now',
            isRead: false,
            type: 'approval',
            link: route
          },
          ...prev
        ]);
        sendLocalBrowserPushNotification({ title, body: message, url: route, category: 'ad_live' });
      }
    }
  };

  const updateExistingAd = (id: string, adData: Partial<Product>) => {
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      openAuthModal('general');
      return;
    }
    const adminOk = isEffectiveAdmin(isLoggedIn, currentUser, userRole);
    const existingTarget = products.find(p => p.id === id);
    if (!existingTarget || (!adminOk && !isAdOwner(existingTarget, currentUser, isLoggedIn))) {
      return;
    }

    let mergedTargetAd: Product | undefined;

    setProducts(prev => {
      const updated = prev.map(p => {
        if (p.id === id) {
          const isExplicitlyVisible = adData.showPhoneNumber !== undefined
            ? Boolean(adData.showPhoneNumber)
            : adData.seller?.showPhoneNumber !== undefined
            ? Boolean(adData.seller.showPhoneNumber)
            : adData.seller?.hidePhone !== undefined
            ? !Boolean(adData.seller.hidePhone)
            : (p.showPhoneNumber ?? (p.seller?.hidePhone === false));

          const rawPhone = adData.seller?.phone || p.seller?.phone || '';
          const phoneValidation = rawPhone ? validateBangladeshiPhone(rawPhone) : null;
          const cleanPhone = phoneValidation?.isValid ? phoneValidation.normalized : rawPhone;

          const merged: Product = makePendingProduct(
            sanitizeProductSellerForPublic({
              ...p,
              ...adData,
              showPhoneNumber: isExplicitlyVisible,
              seller: {
                ...p.seller,
                ...(adData.seller || {}),
                id: p.seller?.id || currentUser?.id || '',
                phone: cleanPhone,
                hidePhone: !isExplicitlyVisible,
                showPhoneNumber: isExplicitlyVisible
              }
            })
          );
          mergedTargetAd = merged;
          return merged;
        }
        return p;
      });
      if (mergedTargetAd) {
        localCustomProductsRef.current = [
          mergedTargetAd,
          ...localCustomProductsRef.current.filter(p => p.id !== mergedTargetAd!.id),
        ];
      }
      try {
        persistCompactProductsCache(updated);
      } catch (e) {}
      return updated;
    });

    const editReviewId = 'notif-review-' + id + '-' + Date.now();
    const editTitle = language === 'bn' ? 'বিজ্ঞাপন পর্যালোচনায় রয়েছে' : 'Your advertisement is under review.';
    const editMsg = language === 'bn'
      ? 'আপনার বিজ্ঞাপনটি পর্যালোচনার জন্য জমা দেওয়া হয়েছে।'
      : 'Your advertisement is under review.';

    setNotifications(prev => [
      {
        id: editReviewId,
        title: editTitle,
        message: editMsg,
        time: 'Just now',
        isRead: false,
        type: 'approval'
      },
      ...prev
    ]);

    sendLocalBrowserPushNotification({
      title: editTitle,
      body: editMsg
    });

    setEditingAd(null);

    // Sync edited ad to Firestore (guarded by auth/ownership/admin rules) and authenticated Server API
    try {
      if (mergedTargetAd) {
        if (canWriteProductToFirestore(id, mergedTargetAd.sellerId, mergedTargetAd.seller?.id)) {
          safeFirestoreSetDoc(
            doc(db, 'products', id),
            { ...mergedTargetAd, title: String(mergedTargetAd.title || 'MarketBD Ad').slice(0, 200) },
            { merge: true }
          ).catch(() => {});
        }
        fetch('/api/products/' + encodeURIComponent(id), {
          method: 'PUT',
          headers: getApiAuthHeaders(currentUser),
          body: JSON.stringify(mergedTargetAd)
        }).catch(() => {});
      }
    } catch (e) {}
  };

  // Payment Partners State (One-time migration to bKash, Nagad, Rocket active by default)
  const [paymentPartners, setPaymentPartnersState] = useState<PaymentPartnerItem[]>(() => {
    try {
      const migrated = storage.getItem('marketbd_payment_defaults_v2_only_bnr') === '1';
      const saved = storage.getItem('marketbd_payment_partners_v1');
      if (saved && migrated) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      if (!migrated) {
        storage.setItem('marketbd_payment_partners_v1', JSON.stringify(DEFAULT_PAYMENT_PARTNERS));
        storage.setItem('marketbd_payment_defaults_v2_only_bnr', '1');
      }
    } catch (e) {
      console.error('Error reading stored payment partners:', e);
    }
    return DEFAULT_PAYMENT_PARTNERS;
  });

  const addPaymentPartner = (partner: Omit<PaymentPartnerItem, 'id'>) => {
    const newItem: PaymentPartnerItem = {
      ...partner,
      id: 'partner-' + Date.now(),
    };
    setPaymentPartnersState(prev => {
      const updated = [newItem, ...prev];
      storage.setItem('marketbd_payment_partners_v1', JSON.stringify(updated));
      storage.setItem('marketbd_payment_defaults_v2_only_bnr', '1');
      syncToCloud('payment_partners', updated);
      return updated;
    });
  };

  const updatePaymentPartner = (id: string, updated: Partial<PaymentPartnerItem>) => {
    setPaymentPartnersState(prev => {
      const newList = prev.map(p => (p.id === id ? { ...p, ...updated } : p));
      storage.setItem('marketbd_payment_partners_v1', JSON.stringify(newList));
      storage.setItem('marketbd_payment_defaults_v2_only_bnr', '1');
      syncToCloud('payment_partners', newList);
      return newList;
    });
  };

  const deletePaymentPartner = (id: string) => {
    setPaymentPartnersState(prev => {
      const newList = prev.filter(p => p.id !== id);
      storage.setItem('marketbd_payment_partners_v1', JSON.stringify(newList));
      storage.setItem('marketbd_payment_defaults_v2_only_bnr', '1');
      syncToCloud('payment_partners', newList);
      return newList;
    });
  };

  const resetPaymentPartnersToDefault = () => {
    setPaymentPartnersState(DEFAULT_PAYMENT_PARTNERS);
    storage.setItem('marketbd_payment_partners_v1', JSON.stringify(DEFAULT_PAYMENT_PARTNERS));
    storage.setItem('marketbd_payment_defaults_v2_only_bnr', '1');
    syncToCloud('payment_partners', DEFAULT_PAYMENT_PARTNERS);
  };

  // Payment Accounts State (Default: only bKash, Nagad, Rocket active; Upay & Bank disabled until Admin activates)
  const [paymentAccounts, setPaymentAccountsState] = useState<PaymentAccountsConfig>(() => {
    try {
      const migrated = storage.getItem('marketbd_payment_defaults_v2_accounts') === '1';
      const saved = storage.getItem('marketbd_payment_accounts_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.bkashNumber === '01634025151' || !parsed.bkashNumber) {
          parsed.bkashNumber = '01723230230';
        }
        if (parsed.nagadNumber === '01634025151' || !parsed.nagadNumber) {
          parsed.nagadNumber = '01723230230';
        }
        if (parsed.upayNumber === '01634025151' || !parsed.upayNumber) {
          parsed.upayNumber = '01723230230';
        }
        if (parsed.rocketNumber === '01634025151' || !parsed.rocketNumber) {
          parsed.rocketNumber = '01533830784';
        }
        const merged: PaymentAccountsConfig = {
          ...DEFAULT_PAYMENT_ACCOUNTS,
          ...parsed,
          bankAccount: {
            ...DEFAULT_PAYMENT_ACCOUNTS.bankAccount,
            ...(parsed.bankAccount || {}),
          },
        };
        if (!migrated) {
          merged.bkashEnabled = true;
          merged.nagadEnabled = true;
          merged.rocketEnabled = true;
          merged.upayEnabled = false;
          merged.bankAccount.isEnabled = false;
          storage.setItem('marketbd_payment_accounts_v1', JSON.stringify(merged));
          storage.setItem('marketbd_payment_defaults_v2_accounts', '1');
        }
        return merged;
      }
      storage.setItem('marketbd_payment_defaults_v2_accounts', '1');
    } catch (e) {
      console.error('Error reading stored payment accounts:', e);
    }
    return DEFAULT_PAYMENT_ACCOUNTS;
  });

  const updatePaymentAccounts = (config: Partial<PaymentAccountsConfig>) => {
    setPaymentAccountsState(prev => {
      const updated = {
        ...prev,
        ...config,
        bankAccount: {
          ...prev.bankAccount,
          ...(config.bankAccount || {}),
        },
      };
      storage.setItem('marketbd_payment_accounts_v1', JSON.stringify(updated));
      storage.setItem('marketbd_payment_defaults_v2_accounts', '1');
      syncToCloud('payment_accounts', updated);
      return updated;
    });
  };

  // System Notice State
  const [systemNotice, setSystemNoticeState] = useState<SystemNoticeConfig>(() => {
    try {
      const saved = storage.getItem('marketbd_system_notice_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        // Heal legacy broken placeholder from old /api/sync/state schema
        if ('noticeTextBn' in parsed || 'noticeType' in parsed) {
          delete parsed.noticeTextBn;
          delete parsed.noticeTextEn;
          delete parsed.noticeType;
          parsed.isEnabled = true;
        }
        if (parsed.contactPhone === '01634025151' || parsed.contactPhone === '33830784') {
          parsed.contactPhone = '01533830784';
        }
        return { ...DEFAULT_SYSTEM_NOTICE, ...parsed };
      }
    } catch (e) {
      console.error('Error reading stored system notice:', e);
    }
    return DEFAULT_SYSTEM_NOTICE;
  });

  const updateSystemNotice = (notice: Partial<SystemNoticeConfig>) => {
    setSystemNoticeState(prev => {
      const updated = { ...prev, ...notice };
      storage.setItem('marketbd_system_notice_v1', JSON.stringify(updated));
      syncToCloud('system_notice', updated);

      // 🛡️ Log Admin Action in Firestore
      logAdminAction({
        action: 'Updated System Notice',
        actionType: 'system_settings',
        details: `System notice headline and contact info updated.`
      });

      return updated;
    });
  };

  // Master Website Switch & Site Maintenance State
  const [siteMaintenance, setSiteMaintenanceState] = useState<SiteMaintenanceConfig>(() => {
    try {
      const saved = storage.getItem('marketbd_site_maintenance_v1');
      if (saved) {
        return { ...DEFAULT_SITE_MAINTENANCE, ...JSON.parse(saved) };
      }
    } catch (e) {
      console.error('Error reading stored site maintenance:', e);
    }
    return DEFAULT_SITE_MAINTENANCE;
  });

  const updateSiteMaintenance = (config: Partial<SiteMaintenanceConfig>) => {
    setSiteMaintenanceState(prev => {
      const updated = { ...prev, ...config, updatedAt: new Date().toISOString() };
      storage.setItem('marketbd_site_maintenance_v1', JSON.stringify(updated));
      syncToCloud('site_maintenance', updated);

      // 🛡️ Log Admin Action in Firestore
      logAdminAction({
        action: 'Updated Maintenance Settings',
        actionType: 'site_maintenance',
        details: `Maintenance message & contact details configured (Title: "${config.title || prev.title}").`
      });

      return updated;
    });
  };

  const toggleSiteMaintenance = (override?: boolean) => {
    setSiteMaintenanceState(prev => {
      const newStatus = override !== undefined ? override : !prev.isMaintenance;
      const updated = { ...prev, isMaintenance: newStatus, updatedAt: new Date().toISOString() };
      storage.setItem('marketbd_site_maintenance_v1', JSON.stringify(updated));
      syncToCloud('site_maintenance', updated);

      // 🛡️ Log Admin Action in Firestore
      logAdminAction({
        action: 'Updated Site Status',
        actionType: 'site_maintenance',
        targetTitle: 'Website Production Switch',
        details: newStatus
          ? 'Standard Maintenance Mode ENABLED: Site is offline for general visitors; Admins have exclusive access.'
          : 'Standard Maintenance Mode DISABLED: Website is 100% LIVE and open for all visitors.'
      });

      return updated;
    });
  };

  const toggleMasterLockdown = (override?: boolean) => {
    setSiteMaintenanceState(prev => {
      const newStatus = override !== undefined ? override : !prev.isMasterLockdown;
      const updated = { ...prev, isMasterLockdown: newStatus, updatedAt: new Date().toISOString() };
      storage.setItem('marketbd_site_maintenance_v1', JSON.stringify(updated));
      syncToCloud('site_maintenance', updated);

      // 🛡️ Log Admin Action in Firestore
      logAdminAction({
        action: 'Updated Master Lockdown',
        actionType: 'security',
        targetTitle: 'Master Emergency Lockdown Switch',
        details: newStatus
          ? 'Master Lockdown ACTIVATED: Full platform lockdown enabled with PIN requirement.'
          : 'Master Lockdown DEACTIVATED: Full access restored.'
      });

      return updated;
    });
  };

  const unlockMasterLockdown = async (enteredPin: string): Promise<boolean> => {
    const cleanPin = enteredPin.trim();
    if (!cleanPin) return false;

    try {
      const res = await fetch('/api/admin/unlock-lockdown', {
        method: 'POST',
        headers: getApiAuthHeaders(currentUser),
        body: JSON.stringify({ pin: cleanPin })
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data?.success) {
          setSiteMaintenanceState(prev => {
            const updated = { ...prev, isMasterLockdown: false, updatedAt: new Date().toISOString() };
            storage.setItem('marketbd_site_maintenance_v1', JSON.stringify(updated));
            return updated;
          });
          return true;
        }
      }
    } catch {
      // Fallback only when backend unreachable AND an admin explicitly configured a local PIN
      const expectedPin = siteMaintenance.masterUnlockPin;
      if (Boolean(expectedPin) && cleanPin === expectedPin) {
        setSiteMaintenanceState(prev => {
          const updated = { ...prev, isMasterLockdown: false, updatedAt: new Date().toISOString() };
          storage.setItem('marketbd_site_maintenance_v1', JSON.stringify(updated));
          syncToCloud('site_maintenance', updated);
          return updated;
        });
        return true;
      }
    }
    return false;
  };

  // Clock Settings State
  const [clockSettings, setClockSettingsState] = useState<ClockSettings>(() => {
    try {
      const saved = storage.getItem('marketbd_clock_settings_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (isLegacyStaleClockConfig(parsed)) {
          storage.setItem('marketbd_clock_settings_v1', JSON.stringify(DEFAULT_CLOCK_SETTINGS));
          return DEFAULT_CLOCK_SETTINGS;
        }
        return { ...DEFAULT_CLOCK_SETTINGS, ...parsed };
      }
    } catch (e) {
      console.error('Error reading stored clock settings:', e);
    }
    return DEFAULT_CLOCK_SETTINGS;
  });

  const updateClockSettings = (settings: Partial<ClockSettings>) => {
    setClockSettingsState(prev => {
      const updated = { ...prev, ...settings, clockVersion: 2 };
      storage.setItem('marketbd_clock_settings_v1', JSON.stringify(updated));
      syncToCloud('clock_settings', updated);
      return updated;
    });
  };

  // Festival & National Day Greeting State
  const [festivalGreeting, setFestivalGreetingState] = useState<FestivalGreetingConfig>(() => {
    try {
      const saved = storage.getItem('marketbd_festival_greeting_v1');
      if (saved) {
        return { ...DEFAULT_FESTIVAL_GREETING, ...JSON.parse(saved) };
      }
    } catch (e) {
      console.error('Error reading stored festival greeting:', e);
    }
    return DEFAULT_FESTIVAL_GREETING;
  });

  const updateFestivalGreeting = (config: Partial<FestivalGreetingConfig>) => {
    setFestivalGreetingState(prev => {
      const updated: FestivalGreetingConfig = {
        ...DEFAULT_FESTIVAL_GREETING,
        ...prev,
        ...config,
        updatedAt: config.updatedAt || new Date().toISOString(),
        updatedBy: currentUserRef.current?.email || currentUserRef.current?.name || 'Admin',
      };
      try {
        storage.setItem('marketbd_festival_greeting_v1', JSON.stringify(updated));
      } catch {}
      syncToCloud('festival_greeting', updated);
      return updated;
    });
  };

  // Browse Categories State with LocalStorage & Firestore Sync
  const [categories, setCategoriesState] = useState<Category[]>(() => {
    try {
      const saved = storage.getItem(CATEGORY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (isMarketCategoryList(parsed) && parsed.length >= CATEGORIES.length) {
          return normalizeIncomingCategories(parsed);
        }
      }
    } catch (e) {
      console.error('Error reading stored categories:', e);
    }
    return CATEGORIES;
  });

  const addCategory = (newCat: Omit<Category, 'count'> & { count?: number }) => {
    const id = newCat.id ? newCat.id.trim().toLowerCase().replace(/\s+/g, '_') : `cat_${Date.now()}`;
    const [img1, img2] = getCategoryDualImages(id, newCat.image, newCat.secondaryImage, newCat.images);
    const item: Category = {
      id,
      nameEn: newCat.nameEn.trim(),
      nameBn: newCat.nameBn.trim(),
      icon: newCat.icon || 'Layers',
      image: img1,
      secondaryImage: img2,
      images: Array.isArray(newCat.images) && newCat.images.length >= 2 ? newCat.images : [img1, img2],
      catVersion: CURRENT_CATEGORY_VERSION,
      count: newCat.count ?? 0,
      subcategories: newCat.subcategories || [],
      popularBrands: newCat.popularBrands || []
    };
    setCategoriesState(prev => {
      // Ensure unique ID
      const filtered = prev.filter(c => c.id !== item.id);
      const updated = [item, ...filtered];
      storage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(updated));
      syncToCloud('categories_config', updated);
      return updated;
    });
  };

  const updateCategory = (id: string, updatedFields: Partial<Category>) => {
    setCategoriesState(prev => {
      const updated = prev.map(c => {
        if (c.id === id) {
          const merged = {
            ...c,
            ...updatedFields,
            catVersion: CURRENT_CATEGORY_VERSION,
            subcategories: updatedFields.subcategories ?? c.subcategories,
            popularBrands: updatedFields.popularBrands ?? c.popularBrands
          };
          const [img1, img2] = getCategoryDualImages(id, merged.image, merged.secondaryImage, merged.images);
          return {
            ...merged,
            image: img1,
            secondaryImage: img2,
            images: Array.isArray(merged.images) && merged.images.length >= 2 ? merged.images : [img1, img2]
          };
        }
        return c;
      });
      storage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(updated));
      syncToCloud('categories_config', updated);
      return updated;
    });
  };

  const deleteCategory = (id: string) => {
    setCategoriesState(prev => {
      const updated = prev.filter(c => c.id !== id);
      storage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(updated));
      syncToCloud('categories_config', updated);
      return updated;
    });
  };

  const resetCategoriesToDefault = () => {
    setCategoriesState(CATEGORIES);
    storage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(CATEGORIES));
    syncToCloud('categories_config', CATEGORIES);
  };

  // Dynamic Category Image Overrides State & Cloud Persistence
  const [categoryImageOverrides, setCategoryImageOverridesState] = useState<Record<string, string>>(() => {
    try {
      const saved = storage.getItem('marketbd_category_images_overrides_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          setGlobalCategoryImageOverrides(parsed);
          return parsed;
        }
      }
    } catch (e) {
      console.error('Error reading stored category image overrides:', e);
    }
    return {};
  });

  const updateCategoryImageOverride = (key: string, url: string) => {
    const cleanKey = String(key || '').toLowerCase().trim();
    if (!cleanKey) return;
    setCategoryImageOverridesState(prev => {
      const updated = { ...prev, [cleanKey]: url };
      setGlobalCategoryImageOverrides(updated);
      storage.setItem('marketbd_category_images_overrides_v1', JSON.stringify(updated));
      syncToCloud('category_image_overrides', updated);
      return updated;
    });
  };

  const removeCategoryImageOverride = (key: string) => {
    const cleanKey = String(key || '').toLowerCase().trim();
    if (!cleanKey) return;
    setCategoryImageOverridesState(prev => {
      const updated = { ...prev };
      delete updated[cleanKey];
      setGlobalCategoryImageOverrides(updated);
      storage.setItem('marketbd_category_images_overrides_v1', JSON.stringify(updated));
      syncToCloud('category_image_overrides', updated);
      return updated;
    });
  };

  const resetAllCategoryImageOverrides = () => {
    setCategoryImageOverridesState({});
    setGlobalCategoryImageOverrides({});
    storage.removeItem('marketbd_category_images_overrides_v1');
    syncToCloud('category_image_overrides', {});
  };

  return (
    <MarketContext.Provider
      value={{
        language,
        setLanguage,
        selectedLocation,
        setSelectedLocation,
        products,
        refreshProducts,
        filters,
        setFilters,
        resetFilters,
        wishlist,
        toggleWishlist,
        compareList,
        toggleCompare,
        clearCompare,
        chatThreads,
        activeChat,
        setActiveChat,
        sendMessage,
        toggleChatReplyLock,
        markChatThreadRead,
        deleteChatThread,
        isSellerTyping,
        notifications,
        markNotificationRead,
        navigateByNotificationUrl,
        activeTab,
        setActiveTab,
        goBack,
        canGoBack,
        goForward,
        canGoForward,
        selectedProduct,
        setSelectedProduct,
        listingSnapshot,
        updateListingSnapshot,
        consumePendingRestoreScroll,
        isLocationModalOpen,
        setIsLocationModalOpen,
        isAISearchOpen,
        setIsAISearchOpen,
        isInstallAppModalOpen,
        setIsInstallAppModalOpen,
        openInstallAppModal,
        closeInstallAppModal,
        userRole,
        setUserRole,
        addNewAd,
        updateProductStatus,
        updateExistingAd,
        editingAd,
        setEditingAd,
        openChatForProduct,
        openChatWithCustomer,

        // Dark Mode
        isDarkMode,
        toggleDarkMode,

        // Customer Care
        isCustomerCareOpen,
        setIsCustomerCareOpen,
        openCustomerCare,

        // Delete Reason Modal
        adToDelete,
        openDeleteModal,
        closeDeleteModal,
        deleteProductWithReason,

        // Auth & Registered Customers
        isLoggedIn,
        currentUser,
        registeredUsers,
        toggleBlockUser,
        deleteUserById,
        toggleVerifyUser,
        addManualUser,
        updateRegisteredUser,
        isAuthModalOpen,
        authModalPurpose,
        login,
        logout,
        openAuthModal,
        closeAuthModal,
        handlePostAdClick,

        // Reactions
        reactions,
        toggleReaction,

        // Private Customer Ad Comments (Admin-only readability)
        adminAdComments,
        submitAdComment,
        fetchAdminAdComments,
        deleteAdminAdComment,

        // Follow & Reviews
        followedSellers,
        toggleFollowSeller,
        sellerReviews,
        addSellerReview,

        // Saved Alerts
        savedAlerts,
        addSavedAlert,

        // Admin Activity & Chat Moderation
        activityLogs,
        logUserActivity,
        adminActivityLogs,
        logAdminAction,
        refreshAdminLogsFromCloud,
        clearAdminLogs,
        spamThreads,
        toggleSpamThread,
        chatReports,
        reportAbusiveChat,

        // Live Traffic & Date-wise Analytics
        onlineUsersCount,
        onlineSessionTelemetry,
        dailyAnalytics,
        siteTrafficSummary,
        refreshSiteTrafficSummary,

        // Custom Logo & Watermark Options for Admin
        customLogoUrl,
        setCustomLogoUrl,
        watermarkText,
        setWatermarkText,
        watermarkOpacity,
        setWatermarkOpacity,
        isWatermarkEnabled,
        setIsWatermarkEnabled,

        // App Release & Auto Update
        appRelease,
        updateAppRelease,
        userInstalledVersion,
        applyAppUpdate,
        isUpdateDismissed,
        setIsUpdateDismissed,

        // Auto Expiry & Renewal
        renewAd,
        forceAutoApproveAllPending,

        // Payment Partners
        paymentPartners,
        addPaymentPartner,
        updatePaymentPartner,
        deletePaymentPartner,
        resetPaymentPartnersToDefault,

        // Payment Accounts & Bank Details
        paymentAccounts,
        updatePaymentAccounts,

        // System Notice & Contact Info
        systemNotice,
        updateSystemNotice,

        // Master Website Switch & Site Maintenance Mode (Dual Switches)
        siteMaintenance,
        updateSiteMaintenance,
        toggleSiteMaintenance,
        toggleMasterLockdown,
        unlockMasterLockdown,

        // Running Live Clock Customization
        clockSettings,
        updateClockSettings,

        // Scheduled Festival & National Day Greeting
        festivalGreeting,
        updateFestivalGreeting,

        // Browse Categories Management
        categories,
        addCategory,
        updateCategory,
        deleteCategory,
        resetCategoriesToDefault,

        // Dynamic Category Image Overrides
        categoryImageOverrides,
        updateCategoryImageOverride,
        removeCategoryImageOverride,
        resetAllCategoryImageOverrides,

        // Super Admin Single Device Session Control
        adminActiveSession,
        terminateOtherAdminSessions
      }}
    >
      {children}
    </MarketContext.Provider>
  );
};

export const useMarket = () => {
  const context = useContext(MarketContext);
  if (!context) throw new Error('useMarket must be used within a MarketProvider');
  return context;
};
