export type Language = 'bn' | 'en';

export interface Location {
  division: string;
  district?: string;
  thana?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  phone: string;
  email: string;
  role: 'buyer' | 'seller' | 'admin';
  staffRole?: import('./adminAuth.js').AdminRole;
  customPermissions?: import('./adminAuth.js').AdminPermission[];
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

export type AdType = 'regular' | 'featured' | 'urgent' | 'top_ad';

export type Condition = 'brand_new' | 'used_like_new' | 'used_good' | 'refurbished';

export interface Seller {
  id: string;
  name: string;
  avatar: string;
  phone: string;
  hidePhone?: boolean;
  showPhoneNumber?: boolean;
  email: string;
  memberSince: string;
  location: Location;
  isVerified: boolean;
  rating: number;
  totalReviews: number;
  badge?: 'Gold Seller' | 'Platinum Seller' | 'Verified Merchant' | 'Top Rated' | 'Verified Employer' | string;
  responseRate?: string;
  responseTime?: string;
  isOnline?: boolean;
  lastSeen?: string;
}

export interface Review {
  id: string;
  userName: string;
  userAvatar: string;
  rating: number;
  comment: string;
  date: string;
}

export interface QuestionAnswer {
  id: string;
  question: string;
  askedBy: string;
  askedDate: string;
  answer?: string;
  answeredDate?: string;
}

export interface AdComment {
  id: string;
  productId: string;
  productTitle?: string;
  authorId: string;
  authorName: string;
  authorPhone?: string;
  authorEmail?: string;
  text: string;
  createdAt: string;
}

export interface Product {
  id: string;
  title: string;
  titleBn?: string;
  slug: string;
  category: string; // e.g. 'mobiles', 'electronics', 'vehicles', 'property', 'living', 'fashion', 'books', 'jobs', 'services'
  subCategory?: string;
  secondLevelCategory?: string;
  brand?: string;
  model?: string;
  price: number;
  originalPrice?: number;
  isNegotiable: boolean;
  condition: Condition;
  images: string[];
  description: string;
  descriptionBn?: string;
  location: Location;
  seller: Seller;
  sellerId?: string;
  showPhoneNumber?: boolean;
  postedAt: string;
  views: number;
  commentsCount?: number;
  likes: number;
  adType: AdType;
  isFeatured?: boolean;
  isUrgent?: boolean;
  isFlashSale?: boolean;
  isDeliveryAvailable: boolean;
  warranty?: string;
  features?: string[];
  paymentInfo?: {
    method: 'bkash' | 'nagad' | 'rocket' | 'upay' | 'card' | 'bank' | string;
    senderNumber: string;
    trxId: string;
    amount: number;
  };
  specifications: Record<string, string>;
  status: 'active' | 'approved' | 'pending' | 'sold' | 'rejected' | 'expired';
  isApproved?: boolean;
  isActive?: boolean;
  moderationStatus?: 'pending' | 'approved' | 'rejected';
  publishedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  expiresAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  expiryDate?: string;
  rejectionReason?: string;
  liveNotificationSent?: boolean;
  reviews?: Review[];
  questions?: QuestionAnswer[];
}

export interface SecondLevelCategory {
  id: string;
  nameEn: string;
  nameBn: string;
  image?: string;
  icon?: string;
  count?: number;
  models?: { en: string; bn: string }[];
}

export interface SubCategory {
  id: string;
  nameEn: string;
  nameBn: string;
  image?: string;
  icon?: string;
  count?: number;
  secondLevelCategories?: SecondLevelCategory[];
}

export interface Category {
  id: string;
  name?: string;
  nameEn: string;
  nameBn: string;
  icon: string; // lucide icon name
  image?: string; // primary item photo URL for category visual
  secondaryImage?: string; // second distinct item photo URL for category visual
  images?: string[]; // minimum 2 distinct item photos for the category
  catVersion?: number;
  count?: number;
  subcategories: SubCategory[];
  popularBrands?: string[];
}

export interface AppReleaseInfo {
  version: string;
  buildNumber: number;
  releaseDate: string;
  titleBn: string;
  titleEn: string;
  notesBn: string;
  notesEn: string;
  isMandatory: boolean;
  apkDownloadUrl: string;
  playStoreUrl?: string;
  iosDownloadUrl?: string;
  iosAppStoreUrl?: string;
  publishedAt: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  receiverId: string;
  productId: string;
  text: string;
  timestamp: string;
  isOffer?: boolean;
  offerAmount?: number;
  offerStatus?: 'pending' | 'accepted' | 'declined';
  image?: string;
  video?: string;
  mediaType?: 'image' | 'video';
  status?: 'sent' | 'delivered' | 'seen';
}

export interface ChatThread {
  id: string;
  productId: string;
  productTitle: string;
  productImage: string;
  productPrice: number;
  seller: Seller;
  buyerId: string;
  buyerName: string;
  buyerPhone?: string;
  buyerEmail?: string;
  isCustomerCare?: boolean;
  replyDisabled?: boolean;
  replyDisabledNoticeBn?: string;
  replyDisabledNoticeEn?: string;
  lastMessage: string;
  lastMessageTime: string;
  unreadCount: number;
  messages: ChatMessage[];
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  time: string;
  isRead: boolean;
  type: 'message' | 'offer' | 'approval' | 'promotion' | 'system';
  link?: string;
}

export interface PaymentPartnerItem {
  id: string;
  name: string;
  logoUrl?: string;
  category: 'mfs' | 'card' | 'bank' | 'other';
  isEnabled: boolean;
}

export interface BankAccountInfo {
  bankName: string;
  accountName: string;
  accountNumber: string;
  branchName: string;
  routingNumber: string;
  bankLogoUrl?: string;
  isEnabled: boolean;
}

export interface PaymentAccountsConfig {
  bkashNumber: string;
  bkashLogoUrl?: string;
  bkashEnabled?: boolean;
  nagadNumber: string;
  nagadLogoUrl?: string;
  nagadEnabled?: boolean;
  rocketNumber: string;
  rocketLogoUrl?: string;
  rocketEnabled?: boolean;
  upayNumber: string;
  upayLogoUrl?: string;
  upayEnabled?: boolean;
  bankAccount: BankAccountInfo;
}

export interface ClockSettings {
  fontSize: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | 'custom';
  customFontSizePx?: number;
  fontFamily: 'vt323' | 'orbitron' | 'sharetech' | 'firacode' | 'pressstart' | 'siliguri' | 'sans' | 'serif' | 'custom';
  customFontFamily?: string;
  textColor: string;
  dateTextColor: string;
  bgColor: string;
  borderColor: string;
  showPulseIcon: boolean;
  fontWeight: 'normal' | 'medium' | 'semibold' | 'bold' | 'black';
  showSeconds: boolean;
  isWidgetEnabled: boolean;
  glowEffect?: boolean;
  clockVersion?: number;
}

export interface SystemNoticeConfig {
  isEnabled: boolean;
  showAppPromo?: boolean;
  showAdPromo?: boolean;
  showFraudWarning?: boolean;
  showCustomNotice?: boolean;
  noticeBn: string;
  noticeEn: string;
  appPromoBn?: string;
  appPromoEn?: string;
  adPromoBn?: string;
  adPromoEn?: string;
  fraudWarningBn?: string;
  fraudWarningEn?: string;
  customNoticeBn?: string;
  customNoticeEn?: string;
  scrollSpeed?: 'slow' | 'medium' | 'fast';
  contactPhone: string;
  contactEmail: string;
}

export interface FilterState {
  category: string;
  subCategory: string;
  secondLevelCategory?: string;
  division: string;
  district: string;
  thana: string;
  minPrice: number | '';
  maxPrice: number | '';
  condition: string[];
  brand: string[];
  isVerifiedOnly: boolean;
  isNegotiableOnly: boolean;
  isDeliveryOnly: boolean;
  adType: string;
  searchQuery: string;
  sortBy: 'latest' | 'price_low' | 'price_high' | 'popular';
}

export interface AdminActiveSession {
  sessionToken: string;
  userEmail: string;
  deviceName: string;
  ip: string;
  loginTime: string;
}

export interface ActivityLog {
  id: string;
  user?: string;
  userName?: string;
  userPhone?: string;
  action: string;
  target?: string;
  adTitle?: string;
  adId?: string;
  location?: string;
  timestamp: string;
  ip?: string;
  type?: string;
}

export type AdminActionType =
  | 'ad_moderation'
  | 'site_maintenance'
  | 'user_management'
  | 'system_settings'
  | 'security';

export interface AdminActivityLog {
  id: string;
  adminId?: string;
  adminName: string;
  adminEmail: string;
  action: string;
  actionType: AdminActionType;
  targetId?: string;
  targetTitle?: string;
  details?: string;
  timestamp: string;
  createdAt?: string;
  ip?: string;
  device?: string;
  metadata?: Record<string, any>;
}

export interface FestivalGreetingConfig {
  enabled: boolean;
  presetId: 'eid_ul_fitr' | 'eid_ul_adha' | 'durga_puja' | 'christmas' | 'pohela_boishakh' | 'victory_day' | 'independence_day' | 'custom';
  titleBn: string;
  titleEn: string;
  messageBn: string;
  messageEn: string;
  navbarGreetingEnabled: boolean;
  navbarGreetingText: string;
  bannerEnabled: boolean;
  bannerImageUrl?: string;
  accentColor?: string;
  startAt?: string;
  endAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type SupportTier = 'simple' | 'complex' | 'critical';
export type SupportTicketStatus = 'auto_replied' | 'pending_admin_approval' | 'admin_approved' | 'escalated_human' | 'resolved';

export interface HelpSupportMessage {
  id: string;
  senderRole: 'customer' | 'ai' | 'admin' | 'human_desk' | 'system';
  senderName: string;
  text: string;
  timestamp: string;
  isDraft?: boolean;
}

export interface HelpSupportTicket {
  id: string;
  userId?: string;
  userName: string;
  userPhone?: string;
  userEmail?: string;
  question: string;
  tier: SupportTier;
  status: SupportTicketStatus;
  aiDraftReply?: string;
  finalReply?: string;
  assignedAgent?: string;
  messages: HelpSupportMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface NotificationDeliveryLog {
  id: string;
  adId?: string;
  purpose: 'ad_live' | 'otp' | 'support';
  channel: 'sms' | 'email';
  recipient: string;
  status: 'sent' | 'failed' | 'skipped';
  provider?: string;
  balanceChecked?: boolean;
  smsBalance?: number | null;
  error?: string;
  createdAt: string;
}

export * from './payment.js';
export * from './adminAuth.js';


