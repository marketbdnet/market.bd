import React, { useState, useRef } from 'react';
import { getAdminAuthToken, verifyAdminPassword, verifyAdminPasswordDetailed } from '../utils/adminAuth';
import { ADMIN_SUPPORT_PHONE, auth, isAuthorizedAdminEmail, signOut } from '../lib/firebase';
import { sendUnifiedSmsOtp, verifyUnifiedSmsOtp } from '../services/smsService';
import { useMarket } from '../context/MarketContext';
import { getRemainingAutoApproveTime } from '../utils/autoApprovalTimer';
import { isProductPublicActive, isProductPending, isProductRejected } from '../utils/productStatus';
import { isEffectiveAdmin } from '../utils/authOwnership';
import { WatermarkedImage } from '../components/Product/WatermarkedImage';
import {
  compressImageFileToDataUrl,
  estimateDataUrlBytes,
  getProductThumbnailCandidates,
} from '../utils/imageUtils';
import marketBdLogoImg from '../assets/images/marketbd_official_logo.jpg';
import samplePhoneImg from '../assets/images/sub_combo_smartphones.jpg';
import catMobileImg from '../assets/images/cat_mobile_isolated_1785510896303.jpg';
import catBriefcaseImg from '../assets/images/cat_briefcase_isolated_1785511054136.jpg';
import catGiftImg from '../assets/images/cat_gift_isolated_1785511065334.jpg';
import {
  ShieldAlert,
  CheckCircle,
  XCircle,
  BarChart3,
  Users,
  Package,
  TrendingUp,
  DollarSign,
  AlertOctagon,
  Activity,
  MessageSquare,
  Clock,
  Eye,
  Star,
  Image,
  Upload,
  RefreshCw,
  Sparkles,
  Check,
  ArrowLeft,
  Search,
  Filter,
  LogOut,
  Lock,
  Globe,
  KeyRound,
  Smartphone,
  ShieldCheck,
  Power,
  Trash2,
  Bell,
  Menu,
  ChevronRight,
  ChevronDown,
  Shield,
  CreditCard,
  Sun,
  Moon,
  LayoutGrid,
  Maximize2,
  Minimize2
} from 'lucide-react';

import { Product } from '../types';
import { SEOAdminPanel } from '../components/SEO/SEOAdminPanel';
import { LiveProductionStatusPanel } from '../components/Admin/LiveProductionStatusPanel';
import { AppUpdateAdminPanel } from '../components/Admin/AppUpdateAdminPanel';
import { GatewaysAdminPanel } from '../components/Admin/GatewaysAdminPanel';
import { PaymentPartnersAdminPanel } from '../components/Admin/PaymentPartnersAdminPanel';
import { PaymentAccountsAdminPanel } from '../components/Admin/PaymentAccountsAdminPanel';
import { SystemNoticeAdminPanel } from '../components/Admin/SystemNoticeAdminPanel';
import { FestivalGreetingAdminPanel } from '../components/Admin/FestivalGreetingAdminPanel';
import { BannerAdsAdminPanel } from '../components/Admin/BannerAdsAdminPanel';
import { AnalyticsReportsAdminPanel } from '../components/Admin/AnalyticsReportsAdminPanel';
import { ClockSettingsAdminPanel } from '../components/Admin/ClockSettingsAdminPanel';
import { CategoryAdminPanel } from '../components/Admin/CategoryAdminPanel';
import { BusinessShopAdminPanel } from '../components/Admin/BusinessShopAdminPanel';
import { LocationAdminPanel } from '../components/Admin/LocationAdminPanel';
import { SupportTicketsAdminPanel } from '../components/Admin/SupportTicketsAdminPanel';
import { ReviewsModerationAdminPanel } from '../components/Admin/ReviewsModerationAdminPanel';
import { AdCommentsAdminPanel } from '../components/Admin/AdCommentsAdminPanel';
import { CmsContentAdminPanel } from '../components/Admin/CmsContentAdminPanel';
import { BillingInvoicesAdminPanel } from '../components/Admin/BillingInvoicesAdminPanel';
import { PaymentVerificationAdminPanel } from '../components/Admin/PaymentVerificationAdminPanel';
import { StaffRolesAdminPanel } from '../components/Admin/StaffRolesAdminPanel';
import { SecurityLogsAdminPanel } from '../components/Admin/SecurityLogsAdminPanel';
import { CustomerManagementAdminPanel } from '../components/Admin/CustomerManagementAdminPanel';
import { SiteMaintenanceAdminPanel } from '../components/Admin/SiteMaintenanceAdminPanel';
import { AllAdsAdminPanel } from '../components/Admin/AllAdsAdminPanel';
import { ActivityLoggingAdminPanel } from '../components/Admin/ActivityLoggingAdminPanel';
import { AdminOptionsListView, AdminTabType } from '../components/Admin/AdminOptionsListView';
import { AdminSidebar } from '../components/Admin/AdminSidebar';
import { AdminOverviewHome } from '../components/Admin/AdminOverviewHome';
import {
  ADMIN_LOGICAL_GROUPS,
  ALL_ADMIN_NAV_ITEMS,
  AdminNavItem,
  findAdminNavItemByTab
} from '../components/Admin/adminNavigationConfig';
import { useAdminEnterpriseTelemetry } from '../hooks/useAdminEnterpriseTelemetry';
import {
  canAccessTab,
  getFirstAccessibleTab,
  resolveEffectiveAdminAccess,
} from '../services/adminRbacService';
import type { AdminRole, StaffAdminAccount } from '../types/adminAuth';
import { OFFICIAL_SLOGAN } from '../constants/branding';
import { PaymentRecord } from '../types/payment';
import { fetchAllPayments } from '../services/paymentService';
import { calculateRealVerifiedRevenue } from '../utils/revenueHelper';

export const AdminPage: React.FC = () => {
  const {
    language,
    setLanguage,
    isDarkMode,
    toggleDarkMode,
    products,
    updateProductStatus,
    openDeleteModal,
    registeredUsers,
    activityLogs,
    chatReports,
    customLogoUrl,
    setCustomLogoUrl,
    watermarkText,
    setWatermarkText,
    watermarkOpacity,
    setWatermarkOpacity,
    isWatermarkEnabled,
    setIsWatermarkEnabled,
    onlineUsersCount,
    onlineSessionTelemetry,
    dailyAnalytics,
    siteTrafficSummary,
    refreshSiteTrafficSummary,
    goBack,
    currentUser,
    userRole,
    isLoggedIn,
    setUserRole,
    login,
    logout,
    setActiveTab,
    forceAutoApproveAllPending,
    siteMaintenance,
    toggleSiteMaintenance,
    logAdminAction,
    toggleBlockUser,
    adminAdComments,
    fetchAdminAdComments
  } = useMarket();

  const staffAccountsForRbac = React.useMemo<StaffAdminAccount[]>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage?.getItem('marketbd_enterprise_staff_accounts') : null;
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  }, [currentUser?.id, currentUser?.email, isLoggedIn]);

  const effectiveAdminAccess = React.useMemo(
    () =>
      resolveEffectiveAdminAccess(currentUser, staffAccountsForRbac, {
        isLoggedIn,
        userRole,
      }),
    [currentUser, staffAccountsForRbac, isLoggedIn, userRole]
  );

  const isAdmin = effectiveAdminAccess.isAdmin;
  const effectiveAdminRole: AdminRole | '' = effectiveAdminAccess.adminRole || '';
  const effectiveCustomPermissions = effectiveAdminAccess.customPermissions;
  const isSuperAdmin = effectiveAdminAccess.isSuperAdmin;

  // Admin Portal Login Form State
  const [adminIdInput, setAdminIdInput] = useState('');
  const [adminPassInput, setAdminPassInput] = useState('');
  const [adminLoginError, setAdminLoginError] = useState('');
  const [resolvedAdminEmail, setResolvedAdminEmail] = useState('official.marketsbd@gmail.com');

  // Inline Admin API Session Unlock (after browser refresh when inMemoryAdminToken is cleared)
  const [adminApiUnlocked, setAdminApiUnlocked] = useState<boolean>(() => Boolean(getAdminAuthToken()));
  const [apiUnlockInput, setApiUnlockInput] = useState('');
  const [apiUnlockError, setApiUnlockError] = useState('');
  const [apiUnlockLoading, setApiUnlockLoading] = useState(false);

  React.useEffect(() => {
    const syncTokenState = () => setAdminApiUnlocked(Boolean(getAdminAuthToken()));
    window.addEventListener('marketbd:admin_session_unlocked', syncTokenState);
    return () => window.removeEventListener('marketbd:admin_session_unlocked', syncTokenState);
  }, []);

  React.useEffect(() => {
    if (isAdmin && adminApiUnlocked) {
      void fetchAdminAdComments();
    }
  }, [isAdmin, adminApiUnlocked]);

  React.useEffect(() => {
    if (isAdmin) {
      void refreshSiteTrafficSummary();
    }
  }, [isAdmin, adminApiUnlocked]);

  // Admin OTP Verification State
  const [showOtpStep, setShowOtpStep] = useState(false);
  const [generatedOtp, setGeneratedOtp] = useState('');
  const [adminSmsToken, setAdminSmsToken] = useState('');
  const [adminSmsExp, setAdminSmsExp] = useState(0);
  const [isSendingAdminOtp, setIsSendingAdminOtp] = useState(false);
  const [adminSmsNotice, setAdminSmsNotice] = useState('');
  const [enteredOtp, setEnteredOtp] = useState('');
  const [otpCountdown, setOtpCountdown] = useState(60);
  const [otpErrorMsg, setOtpErrorMsg] = useState('');

  React.useEffect(() => {
    if (!showOtpStep || otpCountdown <= 0) return;
    const timer = setInterval(() => {
      setOtpCountdown(prev => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [showOtpStep, otpCountdown]);

  React.useEffect(() => {
    if (!showOtpStep) return;
    const applyOtp = (otp: string) => {
      const cleaned = String(otp || '').replace(/\D/g, '').slice(0, 6);
      if (cleaned.length === 6) {
        setEnteredOtp(cleaned);
        setOtpErrorMsg('');
      }
    };
    try {
      const bridge = (window as any).MarketBDSmsRetriever;
      const buffered = bridge?.consumePendingOtp?.();
      if (buffered) {
        applyOtp(buffered);
      } else {
        bridge?.startSmsRetriever?.();
      }
    } catch {}
    const prevHook = (window as any).__onMarketBdAndroidOtp;
    (window as any).__onMarketBdAndroidOtp = (otp: string) => {
      applyOtp(otp);
      if (typeof prevHook === 'function') prevHook(otp);
    };
    return () => {
      if ((window as any).__onMarketBdAndroidOtp) {
        (window as any).__onMarketBdAndroidOtp = prevHook;
      }
    };
  }, [showOtpStep]);

  const dispatchAdminRealOtp = async (targetEmailOverride?: string) => {
    const targetEmail = targetEmailOverride || resolvedAdminEmail || 'official.marketsbd@gmail.com';
    const isAndroidApp =
      typeof window !== 'undefined' &&
      (Boolean((window as any).MarketBDSmsRetriever) ||
        (typeof navigator !== 'undefined' && /MarketBDAndroidApp|wv/i.test(navigator.userAgent || '')));
    if (isAndroidApp) {
      try {
        (window as any).MarketBDSmsRetriever?.startSmsRetriever?.();
      } catch {}
    }
    setIsSendingAdminOtp(true);
    setOtpErrorMsg('');
    let res = await sendUnifiedSmsOtp({
      phone: ADMIN_SUPPORT_PHONE,
      email: targetEmail,
      androidRetriever: isAndroidApp,
    });
    if (
      !res.ok &&
      isAndroidApp &&
      res.code !== 'NOT_CONFIGURED' &&
      res.code !== 'NETWORK_ERROR'
    ) {
      res = await sendUnifiedSmsOtp({
        phone: ADMIN_SUPPORT_PHONE,
        email: targetEmail,
        androidRetriever: false,
      });
    }
    setIsSendingAdminOtp(false);

    if (res.ok && res.token && res.exp) {
      setAdminSmsToken(res.token);
      setAdminSmsExp(res.exp);
      setGeneratedOtp('');
      setAdminSmsNotice(
        res.channel === 'email'
          ? language === 'bn'
            ? `✅ SMS ব্যালেন্স/গেটওয়ে অনুপলব্ধ থাকায় আপনার এডমিন ইমেইল (${res.deliveryTarget || targetEmail})-এ ৬ ডিজিটের ওটিপি পাঠানো হয়েছে।`
            : `✅ SMS unavailable — 6-digit OTP sent to admin email (${res.deliveryTarget || targetEmail}).`
          : language === 'bn'
          ? `✅ আপনার এডমিন মোবাইল নম্বর (${ADMIN_SUPPORT_PHONE})-এ আসল ৬ ডিজিটের SMS OTP পাঠানো হয়েছে (${res.providerName || 'BulkSMS Dhaka'})।`
          : `✅ Live 6-digit SMS OTP sent to admin phone ${ADMIN_SUPPORT_PHONE} (${res.providerName || 'BulkSMS Dhaka'}).`
      );
      return;
    }

    if (res.code !== 'NOT_CONFIGURED' && res.code !== 'OTP_DELIVERY_FAILED' && res.code !== 'NETWORK_ERROR') {
      setAdminSmsToken('');
      setAdminSmsExp(0);
      setGeneratedOtp('');
      setOtpErrorMsg(
        language === 'bn'
          ? `❌ লাইভ OTP পাঠানো যায়নি: ${res.hint || res.error || 'সার্ভার ত্রুটি'}। অনুগ্রহ করে আবার চেষ্টা করুন।`
          : `❌ Live OTP could not be sent: ${res.hint || res.error || 'Server error'}. Please retry.`
      );
      return;
    }

    // Gateway API key not set or upstream SMS server is down -> emergency recovery code after master password verification
    const backupOtp = Math.floor(100000 + Math.random() * 900000).toString();
    setAdminSmsToken('');
    setAdminSmsExp(0);
    setGeneratedOtp(backupOtp);
    setAdminSmsNotice(
      language === 'bn'
        ? `⚠️ লাইভ SMS বা Email OTP গেটওয়ে সাময়িকভাবে অকার্যকর (${res.hint || res.error || res.code || 'NOT_CONFIGURED'})। Gateways প্যানেল থেকে প্রোভাইডার পরিবর্তন বা সেটআপ করতে নিচের জরুরি রিকভারি কোড ব্যবহার করুন।`
        : `⚠️ Live SMS/Email OTP gateway unavailable (${res.hint || res.error || res.code || 'NOT_CONFIGURED'}). Use the emergency recovery code below to enter Gateways settings.`
    );
  };

  const handleAdminLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const idClean = adminIdInput.trim().toLowerCase();
    const idDigits = idClean.replace(/\D/g, '');
    const adminPhoneDigits = ADMIN_SUPPORT_PHONE.replace(/\D/g, '');
    const passClean = adminPassInput.trim();

    const matchesAdminPhone =
      idClean === ADMIN_SUPPORT_PHONE ||
      (idDigits.length >= 10 &&
        (idDigits === adminPhoneDigits ||
          idDigits === `88${adminPhoneDigits}` ||
          idDigits === adminPhoneDigits.slice(-10)));

    const matchedEmail = isAuthorizedAdminEmail(idClean)
      ? idClean
      : matchesAdminPhone
      ? 'official.marketsbd@gmail.com'
      : '';

    if (!matchedEmail) {
      setAdminLoginError(
        language === 'bn'
          ? '❌ অনুমোদিত এডমিন ইমেইল বা মোবাইল নম্বর (01634025151) দিয়ে চেষ্টা করুন।'
          : '❌ Please enter an authorized admin email or phone number (01634025151).'
      );
      return;
    }

    const authResult = await verifyAdminPasswordDetailed(passClean, matchedEmail);
    if (authResult.ok) {
      setResolvedAdminEmail(matchedEmail);
      setAdminLoginError('');
      setEnteredOtp('');
      setOtpCountdown(120);
      setShowOtpStep(true);
      await dispatchAdminRealOtp(matchedEmail);
      return;
    }

    if (authResult.code === 'TOO_MANY') {
      const waitMins = authResult.retryAfterSeconds
        ? Math.max(1, Math.ceil(authResult.retryAfterSeconds / 60))
        : 10;
      setAdminLoginError(
        language === 'bn'
          ? `⏳ অনেকবার ভুল চেষ্টা হয়েছে। নিরাপত্তার কারণে প্রায় ${waitMins} মিনিট অপেক্ষা করে আবার চেষ্টা করুন।`
          : `⏳ Too many failed attempts. For security, please wait about ${waitMins} minute(s) and try again.`
      );
      return;
    }

    if (authResult.code === 'NOT_CONFIGURED') {
      setAdminLoginError(
        language === 'bn'
          ? '⚠️ সার্ভারে ADMIN_PASSWORD সেট করা নেই। হোস্টিং Settings → Secrets থেকে সেট করুন।'
          : '⚠️ ADMIN_PASSWORD is not configured on the server. Set it in Settings → Secrets.'
      );
      return;
    }

    if (authResult.code === 'NETWORK_ERROR' || authResult.code === 'SERVER_ERROR') {
      setAdminLoginError(
        language === 'bn'
          ? '⚠️ সার্ভারের সাথে সংযোগ করা যায়নি। একটু পর আবার চেষ্টা করুন।'
          : '⚠️ Could not reach the auth server. Please try again shortly.'
      );
      return;
    }

    setAdminLoginError(
      language === 'bn'
        ? '❌ ভুল এডমিন পাসকোড! আপনার সংরক্ষিত পাসকোডটি না মিললে Settings → Secrets থেকে নতুন ADMIN_PASSWORD সেট করুন।'
        : '❌ Invalid admin passcode! If none of your saved passcodes match, reset ADMIN_PASSWORD in Settings → Secrets.'
    );
  };

  const handleResendOtp = async () => {
    setOtpCountdown(120);
    setEnteredOtp('');
    await dispatchAdminRealOtp(resolvedAdminEmail);
  };

  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = enteredOtp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setOtpErrorMsg(
        language === 'bn'
          ? '❌ ৬ ডিজিটের ওটিপি কোডটি সঠিকভাবে টাইপ করুন।'
          : '❌ Please enter a valid 6-digit OTP code.'
      );
      return;
    }

    let verified = false;
    if (adminSmsToken && adminSmsExp) {
      const check = await verifyUnifiedSmsOtp({
        phone: ADMIN_SUPPORT_PHONE,
        email: resolvedAdminEmail,
        code: cleanOtp,
        token: adminSmsToken,
        exp: adminSmsExp,
      });
      if (!check.ok) {
        setOtpErrorMsg(`❌ ${check.error || (language === 'bn' ? 'ভুল ওটিপি কোড!' : 'Invalid OTP code!')}`);
        return;
      }
      verified = true;
    } else if (generatedOtp && cleanOtp === generatedOtp) {
      verified = true;
    }

    if (verified) {
      setShowOtpStep(false);
      if (auth.currentUser && !isAuthorizedAdminEmail(auth.currentUser.email)) {
        signOut(auth).catch(() => {});
      }
      login({
        id: 'admin-master',
        name: 'MarketBD.Net Admin',
        email: resolvedAdminEmail,
        phone: ADMIN_SUPPORT_PHONE,
        role: 'admin',
        isVerified: true
      });
      setUserRole('admin');
    } else {
      setOtpErrorMsg(
        language === 'bn'
          ? '❌ ভুল ওটিপি কোড! অনুগ্রহ করে ৬ ডিজিটের সঠিক ওটিপি টাইপ করুন।'
          : '❌ Invalid OTP code! Please enter the correct 6-digit OTP.'
      );
    }
  };

  const [adminTab, setAdminTab] = useState<AdminTabType>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = window.sessionStorage?.getItem('marketbd_admin_subtab') as AdminTabType | null;
        if (saved && ALL_ADMIN_NAV_ITEMS.some(item => item.tab === saved)) {
          return saved;
        }
      } catch {}
    }
    return 'overview';
  });
  const [activeNavKey, setActiveNavKey] = useState<string>(() => findAdminNavItemByTab(adminTab).key);
  const [allAdsPreset, setAllAdsPreset] = useState<'all' | 'sold'>('all');
  const [categoryLevelPreset, setCategoryLevelPreset] = useState<'all' | 'main' | 'sub' | 'second_level'>('all');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [globalSearchQuery, setGlobalSearchQuery] = useState<string>('');
  const [globalSearchFocused, setGlobalSearchFocused] = useState<boolean>(false);
  const [globalSearchUnlocked, setGlobalSearchUnlocked] = useState<boolean>(false);
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [directoryExpandTrigger, setDirectoryExpandTrigger] = useState<number>(0);
  const globalSearchInputRef = useRef<HTMLInputElement>(null);

  const openModulesDirectory = React.useCallback(() => {
    setDirectoryExpandTrigger(c => c + 1);
    setTimeout(() => {
      document.getElementById('admin-modules-directory')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  }, []);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchUnlocked(true);
        globalSearchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleAdminFullscreen = () => {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.();
        setIsFullscreen(true);
      } else {
        document.exitFullscreen?.();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial
    }
  };

  const [logoInput, setLogoInput] = useState<string>(customLogoUrl);
  const [stagedLogoUrl, setStagedLogoUrl] = useState<string | null>(null);
  const [stagedLogoMeta, setStagedLogoMeta] = useState<{
    sizeKb: number;
    width?: number;
    height?: number;
    fileName?: string;
  } | null>(null);
  const [isLogoProcessing, setIsLogoProcessing] = useState<boolean>(false);
  const [logoSuccessMsg, setLogoSuccessMsg] = useState<string>('');
  const [logoErrorMsg, setLogoErrorMsg] = useState<string>('');
  const logoFileInputRef = useRef<HTMLInputElement>(null);

  // Activity filter & search state (prevents page reload)
  const [activitySearch, setActivitySearch] = useState<string>('');
  const [activityFilter, setActivityFilter] = useState<string>('all');

  const stageLogoFileForPreview = async (file: File) => {
    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml'];
    if (!file.type || (!file.type.startsWith('image/') && !allowedTypes.includes(file.type))) {
      setLogoErrorMsg(
        language === 'bn'
          ? 'অনুগ্রহ করে শুধুমাত্র PNG, JPG, WebP বা SVG ফরম্যাটের ছবি নির্বাচন করুন।'
          : 'Please select a valid PNG, JPG, WebP, or SVG image file.'
      );
      setTimeout(() => setLogoErrorMsg(''), 4500);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setLogoErrorMsg(
        language === 'bn'
          ? 'ছবির ফাইল সাইজ ৫ MB-এর কম হতে হবে।'
          : 'Logo file size must be under 5 MB.'
      );
      setTimeout(() => setLogoErrorMsg(''), 4500);
      return;
    }

    setLogoErrorMsg('');
    setLogoSuccessMsg('');
    setIsLogoProcessing(true);

    try {
      const optimizedDataUrl = await compressImageFileToDataUrl(file, {
        maxWidth: 512,
        maxHeight: 512,
        maxDataUrlLength: 200_000,
      });

      const sizeKb = Math.max(1, Math.round(estimateDataUrlBytes(optimizedDataUrl) / 1024));
      let width: number | undefined;
      let height: number | undefined;
      try {
        await new Promise<void>(resolve => {
          const probe = new window.Image();
          probe.onload = () => {
            width = probe.naturalWidth || probe.width;
            height = probe.naturalHeight || probe.height;
            resolve();
          };
          probe.onerror = () => resolve();
          probe.src = optimizedDataUrl;
        });
      } catch {}

      setStagedLogoUrl(optimizedDataUrl);
      setStagedLogoMeta({ sizeKb, width, height, fileName: file.name });
      setLogoInput(optimizedDataUrl);
    } catch (err: any) {
      setLogoErrorMsg(
        err?.message ||
          (language === 'bn'
            ? 'লোগো ছবিটি অপ্টিমাইজ করা যায়নি। অন্য একটি PNG/JPG/WebP ছবি দিন।'
            : 'Unable to optimize logo image. Please try another PNG/JPG/WebP file.')
      );
    } finally {
      setIsLogoProcessing(false);
    }
  };

  // Direct Image File Upload Handler (Stages preview before applying live)
  const handleLogoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stageLogoFileForPreview(file);
  };

  const applyStagedLogoLive = () => {
    if (!stagedLogoUrl) return;
    setCustomLogoUrl(stagedLogoUrl);
    setLogoInput(stagedLogoUrl);
    setStagedLogoUrl(null);
    setStagedLogoMeta(null);
    setLogoErrorMsg('');
    setLogoSuccessMsg(
      language === 'bn'
        ? 'অভিনন্দন! আপনার নতুন লোগো সফলভাবে লাইভ ওয়েবসাইটে অ্যাপ্লাই ও সিঙ্ক হয়েছে।'
        : 'Success! Staged logo has been applied live across MarketBD.Net.'
    );
    setTimeout(() => setLogoSuccessMsg(''), 4000);
  };

  const cancelStagedLogo = () => {
    setStagedLogoUrl(null);
    setStagedLogoMeta(null);
    setLogoInput(customLogoUrl);
    setLogoErrorMsg('');
  };

  // Rejection Modal State
  const [rejectingProduct, setRejectingProduct] = useState<Product | null>(null);
  const [selectedPresetReason, setSelectedPresetReason] = useState<string>('ছবি অস্পষ্ট বা অনুপযুক্ত');
  const [customReasonText, setCustomReasonText] = useState<string>('');

  const [reportFeedback, setReportFeedback] = useState<string>('');
  const [verifiedPayments, setVerifiedPayments] = useState<PaymentRecord[]>([]);

  const telemetry = useAdminEnterpriseTelemetry(isAdmin);

  React.useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    const syncPayments = () => {
      fetchAllPayments()
        .then(list => {
          if (active) setVerifiedPayments(list);
        })
        .catch(() => {});
    };
    syncPayments();
    const handlePaymentsUpdated = () => syncPayments();
    if (typeof window !== 'undefined') {
      window.addEventListener('marketbd:payments_updated', handlePaymentsUpdated);
    }
    return () => {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('marketbd:payments_updated', handlePaymentsUpdated);
      }
    };
  }, [isAdmin, products.length, adminTab]);

  const navigateAdmin = React.useCallback(
    (tab: AdminTabType, navItem?: AdminNavItem) => {
      if (!canAccessTab(effectiveAdminRole, tab, effectiveCustomPermissions)) return;
      const resolvedItem = navItem || findAdminNavItemByTab(tab);
      setAdminTab(tab);
      setActiveNavKey(resolvedItem.key);
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage?.setItem('marketbd_admin_subtab', tab);
        } catch {}
      }
      if (tab === 'all-ads') {
        setAllAdsPreset(resolvedItem.allAdsPreset || 'all');
      }
      if (tab === 'categories') {
        setCategoryLevelPreset(resolvedItem.categoryLevelPreset || 'all');
      }
      setMobileSidebarOpen(false);
      setGlobalSearchFocused(false);
      setNotificationsOpen(false);
      setProfileMenuOpen(false);
    },
    [effectiveAdminRole, effectiveCustomPermissions]
  );

  // Strict RBAC route guard: if current sub-tab is outside the signed-in admin's role, redirect to first permitted tab
  React.useEffect(() => {
    if (!isAdmin || !effectiveAdminRole) return;
    if (!canAccessTab(effectiveAdminRole, adminTab, effectiveCustomPermissions)) {
      const fallback = getFirstAccessibleTab(effectiveAdminRole, effectiveCustomPermissions) as AdminTabType | null;
      if (fallback && fallback !== adminTab) {
        navigateAdmin(fallback);
      }
    }
  }, [isAdmin, effectiveAdminRole, effectiveCustomPermissions, adminTab, navigateAdmin]);

  React.useEffect(() => {
    const onOpenFcmCenter = () => {
      navigateAdmin('gateways');
      setTimeout(() => {
        document.getElementById('admin-fcm-push-center')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    };
    window.addEventListener('marketbd:open_admin_fcm_center', onOpenFcmCenter);
    return () => window.removeEventListener('marketbd:open_admin_fcm_center', onOpenFcmCenter);
  }, [navigateAdmin]);

  const activeAdsCount = products.filter(p => isProductPublicActive(p)).length;
  const pendingAds = products.filter(p => isProductPending(p));
  const rejectedAds = products.filter(p => isProductRejected(p));
  const pendingPaymentsCount = verifiedPayments.filter(p => p.status === 'pending_verification').length;
  const totalNotificationsCount = pendingAds.length + chatReports.length + pendingPaymentsCount;
  const totalPromotionRevenue = calculateRealVerifiedRevenue(products, verifiedPayments);

  if (!isAdmin) {
    if (showOtpStep) {
      return (
        <div className="min-h-[82vh] mbd-admin-canvas flex items-center justify-center px-4 py-10 relative overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute -top-16 -left-16 w-72 h-72 rounded-full bg-cyan-400/25 dark:bg-cyan-400/20 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 -right-16 w-80 h-80 rounded-full bg-emerald-400/25 dark:bg-emerald-500/20 blur-3xl" />
          <div className="relative z-10 max-w-md w-full p-6 sm:p-8 mbd-admin-surface rounded-3xl border-2 border-emerald-400/70 shadow-2xl space-y-6 animate-in zoom-in-95">
            <div className="text-center space-y-2">
              <div className="w-16 h-16 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center mx-auto border border-emerald-400/40 shadow-inner">
                <KeyRound className="w-8 h-8 animate-pulse" />
              </div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white">
                {language === 'bn' ? '🔐 ২-স্টেপ ওটিপি সিকিউরিটি ভেরিফিকেশন' : '🔐 2-Step Admin OTP Verification'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? 'এডমিন একাউন্টের নিরাপত্তার জন্য রেজিস্টার্ড ফোন/ইমেইলে পাঠানো ৬ ডিজিটের ওটিপি প্রবেশ করান।'
                  : 'Enter the 6-digit OTP code sent to registered admin contact for high security login.'}
              </p>
            </div>

            {/* Live SMS OTP Delivery / Fallback Notice */}
            <div
              className={`p-3 rounded-2xl text-xs font-bold space-y-1.5 border ${
                generatedOtp
                  ? 'bg-amber-50/85 dark:bg-amber-950/70 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                  : 'bg-emerald-50/85 dark:bg-emerald-950/70 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
              }`}
            >
              <p className="leading-relaxed">
                {isSendingAdminOtp
                  ? language === 'bn'
                    ? '⏳ আপনার এডমিন নম্বরে লাইভ SMS OTP পাঠানো হচ্ছে...'
                    : '⏳ Dispatching live SMS OTP to admin phone...'
                  : adminSmsNotice}
              </p>
              {generatedOtp && (
                <div className="flex items-center justify-between pt-1">
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="w-4 h-4 text-amber-600" />
                    <span>{language === 'bn' ? 'জরুরি রিকভারি কোড:' : 'Emergency Recovery Code:'}</span>
                  </span>
                  <span className="bg-amber-600 text-white font-mono text-xs px-2.5 py-0.5 rounded-lg font-black tracking-widest">
                    {generatedOtp}
                  </span>
                </div>
              )}
            </div>

            {otpErrorMsg && (
              <div className="p-3 bg-red-50/90 dark:bg-red-950/80 border border-red-300 dark:border-red-800 rounded-xl text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
                <AlertOctagon className="w-4 h-4 flex-shrink-0" />
                <span>{otpErrorMsg}</span>
              </div>
            )}

            <form onSubmit={handleVerifyOtpSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {language === 'bn' ? '৬ ডিজিটের ওটিপি কোড টাইপ করুন' : 'Enter 6-Digit OTP Code'}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={enteredOtp}
                  onChange={e => setEnteredOtp(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  className="w-full px-4 py-3 rounded-xl border-2 border-emerald-500 bg-white/70 dark:bg-slate-800/80 text-slate-900 dark:text-white text-center text-xl font-mono tracking-widest font-black focus:outline-none"
                  required
                  autoFocus
                />
              </div>

              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>
                  {language === 'bn' ? 'ওটিপি মেয়াদ বাকি:' : 'Expires in:'}{' '}
                  <strong className="text-amber-500">{otpCountdown}s</strong>
                </span>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={(otpCountdown > 90 && !otpErrorMsg) || isSendingAdminOtp}
                  className="text-emerald-600 dark:text-emerald-400 hover:underline disabled:opacity-50 cursor-pointer"
                >
                  {language === 'bn' ? 'ওটিপি পুনরায় পাঠান' : 'Resend OTP'}
                </button>
              </div>

              <button
                type="submit"
                className="w-full py-3.5 mbd-btn-call-mint font-extrabold text-sm rounded-xl transition cursor-pointer flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-5 h-5" />
                <span>{language === 'bn' ? 'ওটিপি ভেরিফাই ও সাইন ইন করুন' : 'Verify OTP & Sign In'}</span>
              </button>
            </form>

            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setShowOtpStep(false)}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 font-bold underline cursor-pointer"
              >
                {language === 'bn' ? '➔ আইডি পাসওয়ার্ড পরিবর্তন করুন' : '➔ Change ID / Password'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-[82vh] flex items-center justify-center px-4 py-10 mbd-admin-canvas relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute -top-20 left-1/4 w-72 h-72 rounded-full bg-sky-400/25 dark:bg-cyan-400/20 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 right-1/4 w-72 h-72 rounded-full bg-rose-400/20 dark:bg-purple-500/20 blur-3xl" />
        <div className="relative z-10 max-w-md w-full mbd-admin-surface rounded-2xl shadow-xl overflow-hidden animate-in fade-in">
          <div className="mbd-admin-welcome-glass px-6 py-5 text-white flex items-center gap-3 border-b border-red-500/35">
            <img
              src={customLogoUrl || marketBdLogoImg}
              alt="MarketBD.Net Official Logo"
              className="w-11 h-11 rounded-xl object-cover border border-red-500 bg-white shrink-0"
              onError={e => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = marketBdLogoImg;
              }}
            />
            <div className="min-w-0">
              <h2 className="text-lg font-black tracking-tight truncate">
                {language === 'bn' ? 'MarketBD.Net এন্টারপ্রাইজ এডমিন' : 'MarketBD.Net Enterprise Admin'}
              </h2>
              <p className="text-[11px] text-slate-300 font-medium truncate">
                {language === 'bn'
                  ? 'আইডি ও পাসওয়ার্ড দিয়ে নিরাপদ এডমিন ড্যাশবোর্ডে প্রবেশ করুন'
                  : 'Sign in with administrator credentials + 2FA OTP'}
              </p>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {/* Live Bot & Hacker Guard Badge */}
            <div className="p-3 bg-emerald-500/12 border border-emerald-400/35 rounded-xl text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center gap-2 font-bold">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                {language === 'bn'
                  ? 'WAF Anti-Bot & RBAC Shield সক্রিয়: শুধুমাত্র অনুমোদিত এডমিন অ্যাক্সেস।'
                  : 'WAF Anti-Bot & RBAC Shield Active: Authorized admins only.'}
              </span>
            </div>

            {adminLoginError && (
              <div className="p-3 bg-red-500/12 border border-red-400/40 rounded-xl text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
                <AlertOctagon className="w-4 h-4 flex-shrink-0" />
                <span>{adminLoginError}</span>
              </div>
            )}

            <form onSubmit={handleAdminLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'এডমিন আইডি / ইমেইল' : 'Admin ID / Email'}
                </label>
                <input
                  type="text"
                  value={adminIdInput}
                  onChange={e => setAdminIdInput(e.target.value)}
                  placeholder={language === 'bn' ? 'অনুমোদিত এডমিন ইমেইল বা আইডি লিখুন' : 'Enter authorized admin email or ID'}
                  className="w-full px-4 py-2.5 rounded-xl border border-white/70 dark:border-sky-300/20 bg-white/70 dark:bg-slate-800/70 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-red-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'পাসওয়ার্ড' : 'Password'}
                </label>
                <input
                  type="password"
                  value={adminPassInput}
                  onChange={e => setAdminPassInput(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 rounded-xl border border-white/70 dark:border-sky-300/20 bg-white/70 dark:bg-slate-800/70 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-red-500"
                  required
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 mbd-btn-crimson text-white font-black text-sm rounded-xl transition cursor-pointer flex items-center justify-center gap-2"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>{language === 'bn' ? 'ওটিপি ভেরিফিকেশনে এগিয়ে যান ➔' : 'Proceed to OTP Verification ➔'}</span>
              </button>
            </form>

            <div className="pt-3 border-t border-slate-200/60 dark:border-white/10 text-center">
              <button
                onClick={() => setActiveTab('home')}
                className="text-xs text-slate-500 hover:text-red-600 font-bold underline cursor-pointer"
              >
                {language === 'bn' ? '← মার্কেটপ্লেস হোমে ফিরে যান' : '← Back to Home'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const currentNavItem =
    ALL_ADMIN_NAV_ITEMS.find(i => i.key === activeNavKey) ||
    findAdminNavItemByTab(adminTab, allAdsPreset, categoryLevelPreset);
  const currentGroup = ADMIN_LOGICAL_GROUPS.find(g => g.id === currentNavItem.groupId) || ADMIN_LOGICAL_GROUPS[0];

  const globalSearchResults = React.useMemo(() => {
    const q = globalSearchQuery.trim().toLowerCase();
    if (!q) return { modules: [] as AdminNavItem[], ads: [] as Product[], users: [] as typeof registeredUsers };

    const modules = ALL_ADMIN_NAV_ITEMS.filter(
      item =>
        canAccessTab(effectiveAdminRole, item.tab, effectiveCustomPermissions) &&
        (item.labelBn.toLowerCase().includes(q) ||
          item.labelEn.toLowerCase().includes(q) ||
          item.descBn.toLowerCase().includes(q) ||
          item.descEn.toLowerCase().includes(q) ||
          item.keywords.some(k => k.toLowerCase().includes(q)))
    ).slice(0, 6);

    const ads = products
      .filter(
        p =>
          p.title?.toLowerCase().includes(q) ||
          p.id?.toLowerCase().includes(q) ||
          p.seller?.name?.toLowerCase().includes(q) ||
          p.seller?.phone?.includes(q)
      )
      .slice(0, 4);

    const users = registeredUsers
      .filter(
        u =>
          u.name?.toLowerCase().includes(q) ||
          u.phone?.includes(q) ||
          u.email?.toLowerCase().includes(q)
      )
      .slice(0, 4);

    return { modules, ads, users };
  }, [globalSearchQuery, effectiveAdminRole, effectiveCustomPermissions, products, registeredUsers]);

  const bn = language === 'bn';

  return (
    <div className="min-h-screen w-full mbd-admin-canvas flex relative overflow-x-hidden">
      {/* Ambient Prism Color Reflections */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-24 left-64 w-96 h-96 rounded-full bg-sky-400/20 dark:bg-cyan-400/16 blur-3xl" />
        <div className="absolute top-1/4 -right-24 w-96 h-96 rounded-full bg-rose-400/18 dark:bg-fuchsia-500/16 blur-3xl" />
        <div className="absolute bottom-12 left-1/3 w-96 h-96 rounded-full bg-amber-300/18 dark:bg-emerald-500/14 blur-3xl" />
      </div>

      {/* Navy Collapsible Enterprise Sidebar */}
      <AdminSidebar
        language={language}
        customLogoUrl={customLogoUrl}
        activeTab={adminTab}
        activeNavKey={activeNavKey}
        onSelectNavItem={item => navigateAdmin(item.tab, item)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(prev => !prev)}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        adminRole={effectiveAdminRole}
        customPermissions={effectiveCustomPermissions}
        siteMaintenance={siteMaintenance}
        onLogout={() => {
          logout();
          setActiveTab('home');
        }}
        counts={{
          pendingAds: pendingAds.length,
          rejectedAds: rejectedAds.length,
          activeAds: activeAdsCount,
          totalAds: products.length,
          reports: chatReports.length,
          pendingPayments: pendingPaymentsCount,
          registeredUsers: registeredUsers.length,
          adComments: adminAdComments.length,
        }}
      />

      {/* Right Main Enterprise Workspace */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Glossy Frosted Enterprise Top Header */}
        <header className="mbd-admin-header px-3 sm:px-6 py-3 flex items-center justify-between gap-3 sticky top-0 z-20">
          {/* Left: Hamburger + Official Logo + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl mbd-glass-subcard text-slate-700 dark:text-slate-200 hover:border-red-400/60 cursor-pointer shrink-0"
              aria-label="Open admin sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => navigateAdmin('overview')}
              className="flex items-center gap-2 shrink-0 cursor-pointer"
              title="MarketBD.Net Enterprise Admin"
            >
              <img
                src={customLogoUrl || marketBdLogoImg}
                alt="MarketBD.Net Official Logo"
                className="w-8 h-8 rounded-lg object-cover border border-red-500 shadow-xs"
                onError={e => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = marketBdLogoImg;
                }}
              />
            </button>

            <div className="min-w-0 hidden sm:block">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                <span>Admin</span>
                <ChevronRight className="w-3 h-3" />
                <span className="truncate">{bn ? currentGroup.titleBn : currentGroup.titleEn}</span>
              </div>
              <div className="text-sm font-black text-slate-900 dark:text-white truncate">
                {bn ? currentNavItem.shortLabelBn : currentNavItem.shortLabelEn}
              </div>
            </div>
          </div>

          {/* Center: Global Search (with ⌘K shortcut) */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={globalSearchInputRef}
              type="search"
              name="marketbd_enterprise_global_search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              readOnly={!globalSearchUnlocked}
              onFocus={() => {
                setGlobalSearchUnlocked(true);
                setGlobalSearchFocused(true);
              }}
              onBlur={() => setTimeout(() => setGlobalSearchFocused(false), 180)}
              value={globalSearchQuery}
              onChange={e => setGlobalSearchQuery(e.target.value)}
              placeholder={
                bn
                  ? 'মডিউল, বিজ্ঞাপন বা কাস্টমার খুঁজুন...'
                  : 'Search modules, ads, customers...'
              }
              className="w-full pl-9 pr-10 py-2 rounded-xl border border-white/75 dark:border-sky-300/20 bg-white/60 dark:bg-slate-900/55 backdrop-blur-md text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-red-500 focus:bg-white/85 dark:focus:bg-slate-900/80 transition"
            />
            <span className="hidden sm:inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-500 dark:text-slate-300 text-[10px] font-mono absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
              ⌘K
            </span>

            {globalSearchFocused && globalSearchQuery.trim() !== '' && (
              <div className="absolute left-0 right-0 mt-1.5 mbd-admin-surface rounded-2xl shadow-xl p-2 z-40 max-h-80 overflow-y-auto space-y-2">
                {globalSearchResults.modules.length === 0 &&
                globalSearchResults.ads.length === 0 &&
                globalSearchResults.users.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">
                    {bn ? 'কোনো মিল পাওয়া যায়নি' : 'No matching modules, ads, or customers'}
                  </p>
                ) : (
                  <>
                    {globalSearchResults.modules.length > 0 && (
                      <div>
                        <div className="px-2 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400">
                          {bn ? 'এডমিন মডিউল' : 'Admin Modules'}
                        </div>
                        {globalSearchResults.modules.map(m => {
                          const Icon = m.icon;
                          return (
                            <button
                              key={m.key}
                              type="button"
                              onMouseDown={e => {
                                e.preventDefault();
                                navigateAdmin(m.tab, m);
                                setGlobalSearchQuery('');
                              }}
                              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-red-50 dark:hover:bg-red-950/30 text-left text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
                            >
                              <Icon className="w-4 h-4 text-red-600 shrink-0" />
                              <span className="truncate">{bn ? m.labelBn : m.labelEn}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {globalSearchResults.ads.length > 0 && (
                      <div>
                        <div className="px-2 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400">
                          {bn ? 'বিজ্ঞাপন' : 'Listings'}
                        </div>
                        {globalSearchResults.ads.map(ad => (
                          <button
                            key={ad.id}
                            type="button"
                            onMouseDown={e => {
                              e.preventDefault();
                              navigateAdmin('all-ads');
                              setGlobalSearchQuery('');
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 text-left text-xs cursor-pointer"
                          >
                            <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                              {ad.title}
                            </span>
                            <span className="text-[10px] font-bold text-slate-400 shrink-0">
                              {ad.status}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {globalSearchResults.users.length > 0 && (
                      <div>
                        <div className="px-2 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400">
                          {bn ? 'কাস্টমার' : 'Customers'}
                        </div>
                        {globalSearchResults.users.map(u => (
                          <button
                            key={u.id}
                            type="button"
                            onMouseDown={e => {
                              e.preventDefault();
                              navigateAdmin('users');
                              setGlobalSearchQuery('');
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 text-left text-xs cursor-pointer"
                          >
                            <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                              {u.name}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">
                              {u.phone || u.email}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Right: Site Switch, Quick Controls, Notifications & Admin Profile */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Marketplace Quick Link */}
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl mbd-glass-subcard text-slate-700 dark:text-slate-200 hover:border-red-400/60 text-[11px] font-bold cursor-pointer transition"
              title={bn ? 'মার্কেটপ্লেস সাইটে যান' : 'View Live Marketplace'}
            >
              <Globe className="w-3.5 h-3.5 text-red-600" />
              <span>{bn ? 'মার্কেটপ্লেস' : 'Marketplace'}</span>
            </button>

            {/* Language Switch */}
            <button
              type="button"
              onClick={() => setLanguage(language === 'bn' ? 'en' : 'bn')}
              className="hidden sm:inline-flex items-center px-2.5 py-1.5 rounded-xl mbd-glass-subcard text-slate-700 dark:text-slate-200 hover:border-red-400/60 text-[11px] font-black cursor-pointer transition"
              title="Switch Language"
            >
              {language === 'bn' ? 'EN' : 'বাংলা'}
            </button>

            {/* Fullscreen Toggle */}
            <button
              type="button"
              onClick={toggleAdminFullscreen}
              className="hidden md:inline-flex p-2 rounded-xl mbd-glass-subcard text-slate-700 dark:text-slate-200 hover:border-red-400/60 cursor-pointer transition"
              title={bn ? 'ফুলস্ক্রিন মোড' : 'Toggle Fullscreen'}
              aria-label="Toggle fullscreen"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            {/* Quick Jump to 6 Logical Groups Directory */}
            <button
              type="button"
              onClick={openModulesDirectory}
              className="hidden sm:inline-flex p-2 rounded-xl mbd-glass-subcard text-slate-700 dark:text-slate-200 hover:border-red-400/60 cursor-pointer transition"
              title={bn ? 'সকল ৬টি লজিক্যাল গ্রুপ মডিউল' : 'Jump to 6 Logical Groups Directory'}
              aria-label="Jump to Admin Modules Directory"
            >
              <LayoutGrid className="w-4 h-4 text-red-600" />
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleDarkMode}
              className="p-2 rounded-xl mbd-glass-subcard text-slate-700 dark:text-slate-200 hover:border-red-400/60 cursor-pointer transition"
              aria-label="Toggle theme"
            >
              {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Site Status Chip */}
            <button
              type="button"
              onClick={() => navigateAdmin('maintenance')}
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-black cursor-pointer transition backdrop-blur-md ${
                siteMaintenance.isMasterLockdown
                  ? 'border-red-300/70 dark:border-red-700 bg-red-500/15 text-red-700 dark:text-red-300'
                  : siteMaintenance.isMaintenance
                  ? 'border-amber-300/70 dark:border-amber-700 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  : 'border-emerald-300/70 dark:border-emerald-700 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }`}
              title={bn ? 'সাইট সুইচ কন্ট্রোল' : 'Site Maintenance Control'}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  siteMaintenance.isMasterLockdown
                    ? 'bg-red-600'
                    : siteMaintenance.isMaintenance
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
              />
              <span>
                {siteMaintenance.isMasterLockdown
                  ? 'MASTER LOCK'
                  : siteMaintenance.isMaintenance
                  ? 'MAINT'
                  : 'LIVE'}
              </span>
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen(prev => !prev);
                  setProfileMenuOpen(false);
                }}
                className="relative p-2 rounded-xl mbd-glass-subcard text-slate-700 dark:text-slate-200 hover:border-red-400/60 cursor-pointer transition"
                aria-label="Admin notifications"
              >
                <Bell className="w-4 h-4" />
                {totalNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center tabular-nums">
                    {totalNotificationsCount > 99 ? '99+' : totalNotificationsCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-72 mbd-admin-surface rounded-2xl shadow-xl p-3 z-40 space-y-2">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                    <span className="text-xs font-black text-slate-900 dark:text-white">
                      {bn ? 'অ্যাকশন নোটিফিকেশন' : 'Action Notifications'}
                    </span>
                    <span className="text-[10px] font-bold text-slate-400 tabular-nums">
                      {totalNotificationsCount} {bn ? 'টি' : 'alerts'}
                    </span>
                  </div>

                  {totalNotificationsCount === 0 ? (
                    <p className="text-xs text-slate-400 py-3 text-center">
                      {bn ? 'সবকিছু হালনাগাদ আছে (০ পেন্ডিং)' : 'All caught up — 0 pending alerts'}
                    </p>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      {pendingAds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => navigateAdmin('pending')}
                          className="w-full flex items-center justify-between p-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 font-bold hover:bg-amber-100 cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Clock className="w-3.5 h-3.5" />
                            {bn ? 'পেন্ডিং বিজ্ঞাপন' : 'Pending Ads Queue'}
                          </span>
                          <span className="tabular-nums font-black">{pendingAds.length}</span>
                        </button>
                      )}
                      {pendingPaymentsCount > 0 && (
                        <button
                          type="button"
                          onClick={() => navigateAdmin('payment-verification')}
                          className="w-full flex items-center justify-between p-2 rounded-xl bg-sky-50 dark:bg-sky-950/30 text-sky-800 dark:text-sky-300 font-bold hover:bg-sky-100 cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <CreditCard className="w-3.5 h-3.5" />
                            {bn ? 'পেমেন্ট ভেরিফিকেশন' : 'Payments To Verify'}
                          </span>
                          <span className="tabular-nums font-black">{pendingPaymentsCount}</span>
                        </button>
                      )}
                      {chatReports.length > 0 && (
                        <button
                          type="button"
                          onClick={() => navigateAdmin('reports')}
                          className="w-full flex items-center justify-between p-2 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 font-bold hover:bg-red-100 cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <AlertOctagon className="w-3.5 h-3.5" />
                            {bn ? 'এবিউজ রিপোর্ট' : 'Abuse Reports'}
                          </span>
                          <span className="tabular-nums font-black">{chatReports.length}</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        navigateAdmin('gateways');
                        setTimeout(() => {
                          document.getElementById('admin-fcm-push-center')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 150);
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-red-700 dark:text-red-300 font-black text-[11px] flex items-center justify-between cursor-pointer transition"
                    >
                      <span>{bn ? '📢 FCM পুশ নোটিফিকেশন সেন্টার' : '📢 FCM Push Notification Center'}</span>
                      <span>➔</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Admin Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(prev => !prev);
                  setNotificationsOpen(false);
                }}
                className="flex items-center gap-2 pl-2 pr-2.5 py-1.5 rounded-xl mbd-glass-subcard hover:border-red-400/60 cursor-pointer transition"
              >
                <div className="w-7 h-7 rounded-lg bg-[#0B1739] text-white text-xs font-black flex items-center justify-center shrink-0">
                  {(currentUser?.name || 'M').charAt(0).toUpperCase()}
                </div>
                <div className="hidden md:block text-left leading-tight">
                  <div className="text-xs font-black text-slate-900 dark:text-white max-w-[120px] truncate">
                    {currentUser?.name || 'MarketBD Admin'}
                  </div>
                  <div className="text-[10px] font-bold text-red-600">{effectiveAdminRole}</div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 mbd-admin-surface rounded-2xl shadow-xl p-3 z-40 space-y-2 text-xs">
                  <div className="border-b border-slate-200/60 dark:border-white/10 pb-2">
                    <div className="font-black text-slate-900 dark:text-white truncate">
                      {currentUser?.name || 'MarketBD.Net Admin'}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {currentUser?.email || ''}
                    </div>
                    <div className="text-[10px] font-bold text-red-600 mt-0.5 flex items-center gap-1">
                      <Shield className="w-3 h-3" />
                      {effectiveAdminRole}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setActiveTab('home');
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-white/60 dark:hover:bg-white/10 font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Globe className="w-4 h-4 text-slate-500" />
                    <span>{bn ? 'মার্কেটপ্লেস সাইটে যান' : 'View Live Marketplace'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      logout();
                      setActiveTab('home');
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-700 dark:text-red-300 font-black cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{bn ? 'এডমিন লগআউট' : 'Exit Admin Portal'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Content */}
        <div className="p-4 sm:p-6 space-y-5 flex-1 min-w-0 mbd-admin-workspace">
          {/* Website Maintenance Active Warning Banner */}
          {(siteMaintenance.isMaintenance || siteMaintenance.isMasterLockdown) && (
            <div
              className={`p-4 text-white rounded-2xl shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3 border ${
                siteMaintenance.isMasterLockdown
                  ? 'bg-red-700 border-red-400'
                  : 'bg-amber-600 border-amber-300'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white text-slate-950 rounded-xl font-black shrink-0 text-sm">
                  {siteMaintenance.isMasterLockdown ? 'LOCK' : 'MAINT'}
                </div>
                <div className="text-xs">
                  <strong className="block text-sm font-black">
                    {siteMaintenance.isMasterLockdown
                      ? bn
                        ? 'জরুরি সতর্কতা: ২য় সুইচ (মাস্টার লকডাউন) সক্রিয় রয়েছে!'
                        : 'EMERGENCY: Master Lockdown is Active!'
                      : bn
                      ? 'সতর্কতা: ১ম সুইচ (সাধারণ মেইনটেন্যান্স) সক্রিয় রয়েছে!'
                      : 'NOTICE: Standard Maintenance Mode is Active!'}
                  </strong>
                  <span className="text-white/90">
                    {siteMaintenance.isMasterLockdown
                      ? bn
                        ? 'এডমিন এবং সাধারণ ভিজিটর কারও জন্যই সাইট উন্মুক্ত নয়। মাস্টার পিন দিয়ে চালু করুন।'
                        : 'Site is completely offline for everyone. Restore using Master PIN.'
                      : bn
                      ? 'সাধারণ গ্রাহকদের জন্য সাইট অফ, কিন্তু এডমিন হিসেবে পুরো ওয়েবসাইট উন্মুক্ত রয়েছে।'
                      : 'Site is offline for visitors. Admin has full access.'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleSiteMaintenance(false)}
                  className="px-3.5 py-2 bg-white text-slate-950 hover:bg-slate-100 font-black text-xs rounded-xl transition cursor-pointer"
                >
                  {bn ? 'সাইট লাইভ করুন' : 'Go Live Now'}
                </button>
                <button
                  type="button"
                  onClick={() => navigateAdmin('maintenance')}
                  className="px-3 py-2 bg-black/30 hover:bg-black/50 text-white font-bold text-xs rounded-xl transition cursor-pointer border border-white/30"
                >
                  {bn ? 'সুইচ কন্ট্রোল ➔' : 'Switch Control ➔'}
                </button>
              </div>
            </div>
          )}

          {/* Compact Inline Admin API Session Unlock Strip */}
          {!adminApiUnlocked && (
            <form
              onSubmit={async e => {
                e.preventDefault();
                if (!apiUnlockInput.trim() || apiUnlockLoading) return;
                setApiUnlockLoading(true);
                setApiUnlockError('');
                const ok = await verifyAdminPassword(apiUnlockInput.trim());
                setApiUnlockLoading(false);
                if (ok) {
                  setApiUnlockInput('');
                  setAdminApiUnlocked(true);
                } else {
                  setApiUnlockError(bn ? 'ভুল পাসকোড' : 'Invalid passcode');
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 text-xs text-amber-950 dark:text-amber-200 min-w-0">
                <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="font-bold truncate">
                  {bn
                    ? 'সার্ভার API লক — FCM লগ ও SMS ব্যালেন্স দেখতে পাসকোড দিয়ে আনলক করুন'
                    : 'Protected Admin APIs Locked — Enter passcode to unlock SMS balance & FCM logs'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  type="password"
                  value={apiUnlockInput}
                  onChange={e => setApiUnlockInput(e.target.value)}
                  placeholder={bn ? 'এডমিন পাসকোড...' : 'Admin passcode...'}
                  className="px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs w-40 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <button
                  type="submit"
                  disabled={apiUnlockLoading || !apiUnlockInput.trim()}
                  className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer transition"
                >
                  {apiUnlockLoading ? '...' : bn ? 'আনলক' : 'Unlock'}
                </button>
                {apiUnlockError && (
                  <span className="text-[11px] font-bold text-red-600 dark:text-red-400">{apiUnlockError}</span>
                )}
              </div>
            </form>
          )}

          {/* Contextual Back Bar on Sub-Tabs */}
          {adminTab !== 'overview' && (
            <div className="flex items-center justify-between gap-3 mbd-admin-surface px-4 py-2.5 rounded-xl">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => navigateAdmin('overview')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg mbd-btn-crimson text-white text-xs font-bold transition cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{bn ? 'ড্যাশবোর্ড হোম' : 'Dashboard Home'}</span>
                </button>
                <div className="truncate">
                  <span className="text-xs font-black text-slate-900 dark:text-white truncate block">
                    {bn ? currentNavItem.labelBn : currentNavItem.labelEn}
                  </span>
                </div>
              </div>
              <span className="text-[11px] font-bold text-slate-400 hidden sm:inline">
                {bn ? currentGroup.titleBn : currentGroup.titleEn}
              </span>
            </div>
          )}

          {/* Strict RBAC Denied Fallback when role has no access to active tab */}
          {!canAccessTab(effectiveAdminRole, adminTab, effectiveCustomPermissions) && (
            <div className="p-8 bg-white dark:bg-slate-900 rounded-3xl border border-red-300 dark:border-red-900/60 shadow-lg text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/60 text-red-600 flex items-center justify-center">
                <Lock className="w-6 h-6" />
              </div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {language === 'bn' ? 'এই অংশে আপনার অনুমতি নেই' : 'Restricted Section'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {language === 'bn'
                  ? `আপনার বর্তমান রোল (${effectiveAdminRole || 'Staff'}) শুধুমাত্র নির্ধারিত মডিউল নিয়ন্ত্রণ করতে পারে। এই অংশটি শুধুমাত্র সুপার এডমিনের জন্য সংরক্ষিত।`
                  : `Your current role (${effectiveAdminRole || 'Staff'}) can only control assigned modules. This section is restricted to Super Admin.`}
              </p>
            </div>
          )}

          {/* Dashboard Home (overview) placed immediately at top fold */}
          {adminTab === 'overview' && canAccessTab(effectiveAdminRole, 'overview', effectiveCustomPermissions) && (
            <AdminOverviewHome
              language={language}
              adminDisplayName={currentUser?.name || 'MarketBD.Net Admin'}
              adminRole={effectiveAdminRole}
              customPermissions={effectiveCustomPermissions}
              products={products}
              registeredUsersCount={registeredUsers.length}
              registeredUsers={registeredUsers}
              verifiedPayments={verifiedPayments}
              totalPromotionRevenue={totalPromotionRevenue}
              activityLogs={activityLogs}
              chatReportsCount={chatReports.length}
              dailyAnalytics={dailyAnalytics}
              siteTrafficSummary={siteTrafficSummary}
              adminApiUnlocked={adminApiUnlocked}
              onRefreshTraffic={refreshSiteTrafficSummary}
              onlineSessionTelemetry={onlineSessionTelemetry}
              siteMaintenance={siteMaintenance}
              telemetry={telemetry}
              onNavigate={(tab, navItem) => navigateAdmin(tab, navItem)}
              onApproveAd={id => updateProductStatus(id, 'active')}
              onRejectAd={ad => {
                setRejectingProduct(ad);
                setSelectedPresetReason('ছবি অস্পষ্ট বা অনুপযুক্ত');
                setCustomReasonText('');
              }}
              onDeleteAd={ad => openDeleteModal(ad)}
              onOpenModulesDirectory={openModulesDirectory}
            />
          )}

          {/* 6 Logical Groups Collapsible Module Directory */}
          <div id="admin-modules-directory">
            <AdminOptionsListView
              adminTab={adminTab}
              activeNavKey={activeNavKey}
              setAdminTab={(tab, navItem) => navigateAdmin(tab, navItem)}
              language={language}
              adminRole={effectiveAdminRole}
              customPermissions={effectiveCustomPermissions}
              expandTrigger={directoryExpandTrigger}
              counts={{
                pendingAds: pendingAds.length,
                rejectedAds: rejectedAds.length,
                activeAds: activeAdsCount,
                activities: activityLogs.length,
                reports: chatReports.length,
                registeredUsers: registeredUsers.length,
                adComments: adminAdComments.length,
              }}
            />
          </div>

      {/* User & Admin Activity Logs Full View */}
      {adminTab === 'activities' && (
        <ActivityLoggingAdminPanel />
      )}

      {/* Queue (Pending Approval) */}
      {adminTab === 'pending' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-gray-200 dark:border-slate-800 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-gray-100 dark:border-slate-800 pb-4">
            <div>
              <h3 className="font-bold text-gray-900 dark:text-slate-100 text-base flex items-center gap-2">
                <Clock className="w-5 h-5 text-amber-500 animate-pulse" />
                <span>{language === 'bn' ? 'অনুমোদনের জন্য অপেক্ষমান বিজ্ঞাপনসমূহ (Under Review Queue)' : 'Pending Ads Review Queue'}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {language === 'bn' ? 'এডমিন ৩০ মিনিটের মধ্যে সিদ্ধান্ত না নিলে অটো-এপ্রুভ হয়ে যাবে' : 'Auto-approves in 30 minutes if unreviewed'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {pendingAds.length > 0 && (
                <button
                  type="button"
                  onClick={() => forceAutoApproveAllPending()}
                  className="px-3.5 py-1.5 bg-gradient-to-r from-amber-500 to-yellow-600 hover:from-amber-600 hover:to-yellow-700 text-slate-950 font-black text-xs rounded-xl shadow-md transition flex items-center gap-1.5 cursor-pointer transform active:scale-95"
                  title="30 Minute Auto Approval Force Trigger"
                >
                  <Sparkles className="w-4 h-4 text-slate-950" />
                  <span>{language === 'bn' ? '৩০ মিনিট টেস্ট অটো-এপ্রুভ করুন' : 'Test Auto-Approve All'}</span>
                </button>
              )}
              <span className="text-xs bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 font-bold px-3 py-1 rounded-full border border-amber-200">
                {pendingAds.length} Pending
              </span>
            </div>
          </div>

          {/* 30-Minute Auto Approval System Rule Notice Banner */}
          <div className="p-4 bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 border-2 border-amber-400/60 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-amber-500 text-slate-950 rounded-xl shrink-0 font-black">
                ⏱️ 30M
              </div>
              <div className="text-xs text-slate-800 dark:text-slate-200">
                <strong className="text-amber-600 dark:text-amber-400 font-extrabold block text-sm">
                  {language === 'bn' ? '⚡ ৩০ মিনিট স্বয়ংক্রিয় এপ্রুভাল (30-Min Auto Approval Rule)' : '⚡ 30-Minute Auto Approval System'}
                </strong>
                <span>
                  {language === 'bn'
                    ? 'সেলার বিজ্ঞাপন দেওয়ার পর এডমিন যদি ৩০ মিনিটের মধ্যে সিদ্ধান্ত না নেন, তবে ৩০ মিনিট শেষ হওয়ার সাথে সাথে সিস্টেম থেকে স্বয়ংক্রিয়ভাবে বিজ্ঞাপনটি লাইভ করা হবে।'
                    : 'If an admin does not review a submitted ad within 30 minutes, it will automatically go live on the platform.'}
                </span>
              </div>
            </div>
          </div>

          {pendingAds.length === 0 ? (
            <div className="p-8 text-center text-gray-400 text-xs italic">
              {language === 'bn' ? 'কোনো অপেক্ষমান বিজ্ঞাপন নেই! সব বিজ্ঞাপন পর্যালোচিত।' : 'No pending ads in queue! All ads reviewed.'}
            </div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-slate-800">
              {pendingAds.map(ad => {
                const timer = getRemainingAutoApproveTime(ad.postedAt, 30);
                const adThumbs = getProductThumbnailCandidates(ad);
                const adImg = adThumbs[0];
                const adPrice = typeof ad.price === 'number' ? ad.price.toLocaleString() : (ad.price || '0');

                return (
                  <div key={ad.id} className="py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <WatermarkedImage
                        src={adImg}
                        fallbackSrc={adThumbs[1]}
                        fallbackSrcs={adThumbs.slice(1)}
                        alt=""
                        loading="eager"
                        watermarkSize="sm"
                        className="w-20 h-20 rounded-2xl overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700"
                      />
                      <div className="space-y-1">
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">{ad.title || 'Untitled'}</h4>
                        <p className="text-xs text-emerald-600 dark:text-emerald-400 font-extrabold">৳{adPrice}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Seller: <strong className="text-slate-800 dark:text-slate-200">{ad.seller?.name}</strong> • Phone: {ad.seller?.phone} • Location: {ad.location?.thana || ad.location?.division}
                        </p>

                        {/* 30-Min Countdown Timer Progress Bar */}
                        <div className="pt-1.5 max-w-md">
                          <div className="flex items-center justify-between text-[11px] font-black mb-1">
                            <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 animate-spin-slow" />
                              <span>{language === 'bn' ? `অটো-এপ্রুভ হতে বাকী: ${timer.formattedBn}` : `Auto-Approve in: ${timer.formatted}`}</span>
                            </span>
                            <span className="text-slate-400 font-mono text-[10px]">
                              {Math.round(timer.progressPercent)}% Time
                            </span>
                          </div>
                          <div className="w-full bg-slate-200 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-gradient-to-r from-amber-500 to-emerald-500 h-full transition-all duration-500"
                              style={{ width: `${timer.progressPercent}%` }}
                            />
                          </div>
                        </div>

                        {ad.paymentInfo && (
                          <div className="mt-1.5 p-2 bg-pink-50 dark:bg-pink-950/80 border border-pink-200 dark:border-pink-800 rounded-lg text-[11px] text-pink-900 dark:text-pink-200 font-medium">
                            <strong>{ad.paymentInfo.method.toUpperCase()} Payment:</strong> ৳{ad.paymentInfo.amount} | Sender: <span className="font-mono font-bold">{ad.paymentInfo.senderNumber}</span> | TrxID: <span className="font-mono font-bold text-pink-700 dark:text-pink-400">{ad.paymentInfo.trxId}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      <button
                        onClick={() => updateProductStatus(ad.id, 'active')}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <CheckCircle className="w-4 h-4" />
                        <span>{language === 'bn' ? 'এপ্রুভ করুন' : 'Approve'}</span>
                      </button>

                      <button
                        onClick={() => forceAutoApproveAllPending(ad.id)}
                        className="px-3.5 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-bold text-xs rounded-xl transition flex items-center gap-1 cursor-pointer"
                        title="30 Min Test Auto Approve"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                        <span>{language === 'bn' ? 'অটো-এপ্রুভ টেস্ট' : 'Auto-Approve'}</span>
                      </button>

                      <button
                        onClick={() => {
                          setRejectingProduct(ad);
                          setSelectedPresetReason('ছবি অস্পষ্ট বা অনুপযুক্ত');
                          setCustomReasonText('');
                        }}
                        className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>{language === 'bn' ? 'রিজেক্ট' : 'Reject'}</span>
                      </button>

                      <button
                        onClick={() => openDeleteModal(ad)}
                        className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                        title={language === 'bn' ? 'বিজ্ঞাপনটি স্থায়ীভাবে মুছে ফেলুন' : 'Delete Ad'}
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>{language === 'bn' ? 'মুছুন' : 'Delete'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Rejected Ads List View */}
      {adminTab === 'rejected' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-gray-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-gray-900 dark:text-slate-100 text-base flex items-center gap-2">
              <XCircle className="w-5 h-5 text-red-600" />
              <span>{language === 'bn' ? 'প্রত্যাখ্যাত বিজ্ঞাপনসমূহ (Rejected / Needs Edit)' : 'Rejected Ads List'}</span>
            </h3>
            <span className="text-xs bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 font-bold px-3 py-1 rounded-full border border-red-200">
              {rejectedAds.length} Rejected
            </span>
          </div>

          {rejectedAds.length === 0 ? (
            <div className="p-8 text-center text-gray-400 text-xs italic">
              {language === 'bn' ? 'কোনো প্রত্যাখ্যাত বিজ্ঞাপন নেই।' : 'No rejected ads.'}
            </div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-slate-800">
              {rejectedAds.map(ad => {
                const rejThumbs = getProductThumbnailCandidates(ad);
                const rejImg = rejThumbs[0];
                const rejPrice = typeof ad.price === 'number' ? ad.price.toLocaleString() : (ad.price || '0');

                return (
                  <div key={ad.id} className="py-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <WatermarkedImage
                        src={rejImg}
                        fallbackSrc={rejThumbs[1]}
                        fallbackSrcs={rejThumbs.slice(1)}
                        alt=""
                        loading="eager"
                        watermarkSize="sm"
                        className="w-16 h-16 rounded-xl overflow-hidden shrink-0"
                      />
                      <div>
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white">{ad.title || 'Untitled'}</h4>
                        <p className="text-xs text-emerald-600 dark:text-emerald-400 font-extrabold">৳{rejPrice}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Seller: {ad.seller?.name} • Location: {ad.location?.thana || ad.location?.division}
                      </p>
                      {ad.rejectionReason && (
                        <div className="mt-1.5 p-2 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-800 dark:text-red-200 font-semibold">
                          <strong>{language === 'bn' ? 'রিজেক্টের কারণ:' : 'Rejection Reason:'}</strong> {ad.rejectionReason}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => updateProductStatus(ad.id, 'active')}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle className="w-4 h-4" />
                      <span>{language === 'bn' ? 'পুনরায় এপ্রুভ করুন' : 'Re-Approve Now'}</span>
                    </button>
                    <button
                      onClick={() => openDeleteModal(ad)}
                      className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                      title={language === 'bn' ? 'বিজ্ঞাপনটি স্থায়ীভাবে মুছে ফেলুন' : 'Delete Ad'}
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>{language === 'bn' ? 'মুছে ফেলুন' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
            </div>
          )}
        </div>
      )}

      {/* Admin Rejection Modal */}
      {rejectingProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div className="mbd-admin-surface rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5 text-slate-900 dark:text-slate-100 relative">
            <button
              onClick={() => setRejectingProduct(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full cursor-pointer"
            >
              <XCircle className="w-6 h-6" />
            </button>

            <div>
              <div className="flex items-center gap-2">
                <span className="p-2 bg-red-100 text-red-600 rounded-xl">
                  <ShieldAlert className="w-5 h-5" />
                </span>
                <h3 className="font-black text-lg text-slate-900 dark:text-white">
                  {language === 'bn' ? 'বিজ্ঞাপন প্রত্যাখ্যান ও সংশোধনের নোটিশ' : 'Reject Ad & Request Correction'}
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                সেট করা কারণটি কাস্টমারের মোবাইল নোটিফিকেশনে পাঠানো হবে যাতে সে সঠিক তথ্য দিয়ে ইডিট করতে পারে।
              </p>
            </div>

            {/* Target Item Brief */}
            <div className="p-3 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center gap-3">
              {(() => {
                const rejectThumbs = getProductThumbnailCandidates(rejectingProduct);
                return (
                  <WatermarkedImage
                    src={rejectThumbs[0]}
                    fallbackSrc={rejectThumbs[1]}
                    fallbackSrcs={rejectThumbs.slice(1)}
                    alt=""
                    loading="eager"
                    watermarkSize="sm"
                    className="w-12 h-12 rounded-xl overflow-hidden shrink-0"
                  />
                );
              })()}
              <div className="min-w-0">
                <h4 className="font-bold text-xs text-slate-900 dark:text-white truncate">{rejectingProduct.title}</h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Seller: <span className="font-semibold">{rejectingProduct.seller?.name}</span>
                </p>
              </div>
            </div>

            {/* Preset Reasons */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'প্রত্যাখ্যানের প্রধান কারণ নির্বাচন করুন:' : 'Select Primary Reason:'}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  'ছবি অস্পষ্ট বা অনুপযুক্ত (Blurry Photos)',
                  'ভুল ক্যাটাগরি বেছে নেওয়া হয়েছে (Wrong Category)',
                  'পণ্যের বিবরণ বা তথ্যে ত্রুটি (Incomplete Info)',
                  'অযৌক্তিক দাম বা অসামঞ্জস্যপূর্ণ তথ্য (Unrealistic Price)',
                  'পেমেন্ট TrxID ট্রানজেকশন আইডি মেলেনি (Invalid Payment TrxID)',
                  'অন্যান্য নির্দিষ্ট কারণ (Custom Reason)'
                ].map((reason, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedPresetReason(reason)}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition cursor-pointer ${
                      selectedPresetReason === reason
                        ? 'bg-red-50 dark:bg-red-950/80 text-red-700 dark:text-red-300 border-red-500 shadow-2xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{reason}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Description Text */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'কাস্টমারকে কি ইডিট করতে হবে তার বিস্তারিত মেসেজ:' : 'Additional Guidance / Note for Customer:'}
              </label>
              <textarea
                rows={3}
                value={customReasonText}
                onChange={e => setCustomReasonText(e.target.value)}
                placeholder={
                  language === 'bn'
                    ? 'যেমন: অনুগ্রহ করে স্পষ্ট ছবি যুক্ত করুন এবং সঠিক মডেল নম্বর ও ক্যাটাগরি নির্বাচন করে পুনরায় জমা দিন।'
                    : 'e.g. Please upload clear photos of your product and specify warranty detail before re-submitting.'
                }
                className="w-full p-3 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-red-600"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRejectingProduct(null)}
                className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
              >
                {language === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const finalReason = customReasonText.trim()
                    ? `${selectedPresetReason}: ${customReasonText.trim()}`
                    : selectedPresetReason;
                  updateProductStatus(rejectingProduct.id, 'rejected', finalReason);
                  setRejectingProduct(null);
                }}
                className="px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white font-black text-xs rounded-xl shadow-md transition flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                <span>{language === 'bn' ? 'রিজেক্ট মেসেজ পাঠান' : 'Confirm Rejection'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {adminTab === 'reports' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-gray-200 dark:border-slate-800 shadow-2xs space-y-4">
          <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-base flex items-center gap-2">
            <AlertOctagon className="w-5 h-5 text-red-600" />
            <span>{language === 'bn' ? 'রিপোর্টেড কন্টেন্ট ও আপত্তিকর আচরণ তালিকা' : 'Abuse & Scam Reports List'}</span>
          </h3>

          {reportFeedback && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-xl text-xs font-bold">
              {reportFeedback}
            </div>
          )}

          {chatReports.length === 0 ? (
            <div className="p-10 text-center text-xs font-bold text-slate-500 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
              {language === 'bn' ? 'বর্তমানে কোনো রিপোর্ট পাওয়া যায়নি।' : 'No abuse or scam reports submitted.'}
            </div>
          ) : (
            <div className="space-y-3">
              {chatReports.map(rep => (
                <div key={rep.id} className="p-4 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-2xl text-xs flex justify-between items-center gap-4">
                  <div>
                    <strong className="text-red-900 dark:text-red-200 text-sm block font-black">
                      Thread / Item: {rep.threadId}
                    </strong>
                    <p className="text-slate-700 dark:text-slate-300 font-medium mt-1">
                      Reported Seller: <span className="font-bold text-slate-900 dark:text-slate-100">{rep.reportedUser}</span>
                    </p>
                    <p className="text-red-800 dark:text-red-300 font-semibold mt-0.5">
                      Reason: {rep.reason}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        logAdminAction({
                          action: `Sent warning to ${rep.reportedUser}`,
                          actionType: 'user_management',
                          details: rep.reason,
                        });
                        setReportFeedback(
                          language === 'bn'
                            ? `✓ ${rep.reportedUser}-কে সতর্কবার্তা পাঠানো ও লগ করা হয়েছে।`
                            : `✓ Warning issued & logged for ${rep.reportedUser}.`
                        );
                        setTimeout(() => setReportFeedback(''), 3500);
                      }}
                      className="px-3 py-1.5 bg-amber-600 text-white font-bold text-xs rounded-xl hover:bg-amber-700 cursor-pointer"
                    >
                      Send Warning
                    </button>
                    <button
                      onClick={() => {
                        const matched = registeredUsers.find(
                          u => u.id === rep.reportedUser || u.name === rep.reportedUser || u.phone === rep.reportedUser
                        );
                        if (matched) toggleBlockUser(matched.id);
                        logAdminAction({
                          action: `Restricted / Banned ${rep.reportedUser}`,
                          actionType: 'user_management',
                          details: rep.reason,
                        });
                        setReportFeedback(
                          language === 'bn'
                            ? `✓ ${rep.reportedUser} একাউন্ট রেস্ট্রিক্ট করা হয়েছে।`
                            : `✓ Account restricted for ${rep.reportedUser}.`
                        );
                        setTimeout(() => setReportFeedback(''), 3500);
                      }}
                      className="px-3 py-1.5 bg-red-600 text-white font-bold text-xs rounded-xl hover:bg-red-700 cursor-pointer"
                    >
                      Ban Seller
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {adminTab === 'users' && (
        <CustomerManagementAdminPanel
          onOpenSmsGateway={() => navigateAdmin('gateways')}
        />
      )}

      {adminTab === 'logo' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-gray-200 dark:border-slate-800 shadow-2xs space-y-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-300 text-xs font-black px-2.5 py-1 rounded-full border border-pink-200 dark:border-pink-800">
                Admin Branding • Preview &amp; Apply
              </span>
              <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-lg">
                {language === 'bn' ? 'MarketBD.Net ডাইনামিক লোগো ম্যানেজমেন্ট' : 'MarketBD.Net Dynamic Logo Management'}
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {language === 'bn'
                ? 'ছবি সিলেক্ট করে প্রথমে প্রিভিউ দেখুন। ভালো লাগলে "Apply Logo" বাটনে ক্লিক করলে লাইভ সাইট ও অ্যাপের হেডারে আপডেট হবে—বা যেকোনো সময় অফিসিয়াল লোগোতে রিসেট করুন।'
                : 'Select a logo to preview safely in both light & dark headers before applying live, or reset to the original MarketBD.Net logo anytime.'}
            </p>
          </div>

          {/* Hidden File Input for Direct Upload */}
          <input
            type="file"
            ref={logoFileInputRef}
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={handleLogoFileUpload}
            className="hidden"
          />

          {/* Primary Direct File Upload Zone */}
          <div
            onClick={() => logoFileInputRef.current?.click()}
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file) stageLogoFileForPreview(file);
            }}
            className="p-7 bg-pink-50/40 dark:bg-slate-800/60 border-2 border-dashed border-pink-400 dark:border-pink-600 hover:border-pink-600 dark:hover:border-pink-400 rounded-3xl cursor-pointer text-center transition group flex flex-col items-center justify-center gap-3"
          >
            <div className="w-14 h-14 rounded-2xl bg-pink-100 dark:bg-pink-950/80 text-pink-600 dark:text-pink-300 flex items-center justify-center group-hover:scale-110 transition shadow-inner">
              <Upload className="w-7 h-7" />
            </div>
            <div>
              <h4 className="font-black text-slate-900 dark:text-white text-base">
                {isLogoProcessing
                  ? language === 'bn'
                    ? 'লোগো অপ্টিমাইজ ও প্রিভিউ প্রস্তুত হচ্ছে...'
                    : 'Optimizing & preparing logo preview...'
                  : language === 'bn'
                  ? 'নতুন লোগো সিলেক্ট করুন (প্রথমে প্রিভিউ দেখাবে)'
                  : 'Click or Drop New Logo File (Pre-Apply Preview)'}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {language === 'bn'
                  ? 'PNG, JPG, WebP বা SVG • সর্বোচ্চ ৫ MB • অটো-অপ্টিমাইজড (Max 512×512)'
                  : 'Supports PNG, JPG, WebP or SVG • Auto-optimized under 200KB for fast loading'}
              </p>
            </div>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                logoFileInputRef.current?.click();
              }}
              className="px-6 py-2.5 bg-pink-600 hover:bg-pink-700 text-white font-black text-xs rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer mt-1"
            >
              <Image className="w-4 h-4" />
              <span>{language === 'bn' ? 'ছবি ব্রাউজ করে প্রিভিউ দেখুন' : 'Browse Photo for Preview'}</span>
            </button>
          </div>

          {/* Side-by-Side Live vs Pending Preview & Apply/Cancel/Reset */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Currently Active Live Logo */}
            <div className="p-4 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider">
                    {language === 'bn' ? 'বর্তমান লাইভ হেডার লোগো (Active)' : 'Currently Active Live Logo'}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                    LIVE
                  </span>
                </div>
                <div className="flex items-center gap-2.5 mt-2 p-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
                  <img
                    src={customLogoUrl || marketBdLogoImg}
                    alt="Current Live Logo"
                    className="h-10 w-10 object-cover rounded-xl border border-red-500 bg-black shadow-xs"
                    onError={e => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = marketBdLogoImg;
                    }}
                  />
                  <div className="bg-slate-950 px-3 py-1 rounded-xl border border-slate-800 flex flex-col justify-center">
                    <span className="text-xl font-black flex items-center gap-0">
                      <span className="text-red-500 font-black">M</span>
                      <span className="text-white font-black">arketBD.</span>
                      <span className="text-red-500 font-black">Net</span>
                    </span>
                    <span className="text-[10px] block text-white font-bold">
                      {OFFICIAL_SLOGAN}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setStagedLogoUrl(null);
                    setStagedLogoMeta(null);
                    setCustomLogoUrl(marketBdLogoImg);
                    setLogoInput(marketBdLogoImg);
                    setLogoSuccessMsg(
                      language === 'bn'
                        ? 'অফিসিয়াল মূল MarketBD.Net লোগোতে রিসেট করা হয়েছে।'
                        : 'Restored original official MarketBD.Net logo.'
                    );
                    setTimeout(() => setLogoSuccessMsg(''), 4000);
                  }}
                  className="px-4 py-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 font-bold text-xs rounded-xl transition cursor-pointer flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                  <span>{language === 'bn' ? 'অফিসিয়াল লোগোতে রিসেট করুন' : 'Reset to Original Logo'}</span>
                </button>
              </div>
            </div>

            {/* Pending Draft Preview Card (Requires Explicit Apply) */}
            <div
              className={`p-4 rounded-2xl border flex flex-col justify-between gap-4 ${
                stagedLogoUrl
                  ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-400 dark:border-amber-700'
                  : 'bg-slate-50/60 dark:bg-slate-800/40 border-dashed border-slate-300 dark:border-slate-700'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-400 tracking-wider">
                    {language === 'bn' ? 'নতুন লোগো প্রিভিউ (অ্যাপ্লাই করার আগে)' : 'Pending Logo Preview (Not Live Yet)'}
                  </span>
                  {stagedLogoMeta && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 text-slate-700 dark:text-slate-200">
                      {stagedLogoMeta.width && stagedLogoMeta.height
                        ? `${stagedLogoMeta.width}×${stagedLogoMeta.height}px • `
                        : ''}
                      {stagedLogoMeta.sizeKb} KB
                    </span>
                  )}
                </div>

                {stagedLogoUrl ? (
                  <div className="space-y-2 mt-2">
                    <div className="flex items-center gap-2.5 p-3 bg-white rounded-2xl border border-slate-200 shadow-xs">
                      <img
                        src={stagedLogoUrl}
                        alt="Staged Logo Preview Light"
                        className="h-10 w-10 object-cover rounded-xl border border-red-500 bg-black shadow-xs"
                      />
                      <div className="bg-slate-950 px-3 py-1 rounded-xl border border-slate-800 flex flex-col justify-center">
                        <span className="text-lg font-black flex items-center gap-0">
                          <span className="text-red-500 font-black">M</span>
                          <span className="text-white font-black">arketBD.</span>
                          <span className="text-red-500 font-black">Net</span>
                        </span>
                        <span className="text-[9px] block text-white font-bold">
                          Light Header Preview
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-400">
                    {language === 'bn'
                      ? 'উপর থেকে ছবি সিলেক্ট বা নিচ থেকে প্রি-সেট ক্লিক করলে এখানে অ্যাপ্লাই-পূর্ব প্রিভিউ দেখাবে'
                      : 'Select an image or preset below to preview safely before applying live'}
                  </div>
                )}
              </div>

              {stagedLogoUrl && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={applyStagedLogoLive}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-sm transition cursor-pointer flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    <span>{language === 'bn' ? 'Apply Logo (লাইভ করুন)' : 'Apply Logo Live'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={cancelStagedLogo}
                    className="px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
                  >
                    {language === 'bn' ? 'বাতিল করুন' : 'Cancel'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {logoErrorMsg && (
            <div className="p-3 bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 rounded-xl text-xs font-bold border border-red-200 dark:border-red-800">
              {logoErrorMsg}
            </div>
          )}

          {logoSuccessMsg && (
            <div className="p-3 bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 rounded-xl text-xs font-bold flex items-center gap-2 border border-emerald-300 dark:border-emerald-800">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{logoSuccessMsg}</span>
            </div>
          )}

          {/* Preset Logos Option (Also stages into Preview first) */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              {language === 'bn' ? 'অথবা রেডিমেড প্রি-সেট লোগো প্রিভিউয়ের জন্য সিলেক্ট করুন:' : 'Or Select a Preset Logo to Preview:'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                {
                  title: 'MarketBD.Net Official Emblem',
                  url: marketBdLogoImg
                },
                {
                  title: 'Mobile & Tech Emblem',
                  url: catMobileImg
                },
                {
                  title: 'Commerce & Verified Pro',
                  url: catBriefcaseImg
                },
                {
                  title: 'Festival & Rewards Mark',
                  url: catGiftImg
                }
              ].map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setStagedLogoUrl(preset.url);
                    setStagedLogoMeta({ sizeKb: 18, fileName: preset.title });
                    setLogoInput(preset.url);
                    setLogoErrorMsg('');
                  }}
                  className={`p-3 rounded-2xl border text-left flex items-center gap-3 transition cursor-pointer ${
                    (stagedLogoUrl || customLogoUrl) === preset.url
                      ? 'border-pink-600 bg-pink-50 dark:bg-pink-950/50 ring-2 ring-pink-500/30'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <img src={preset.url} alt="" className="w-10 h-10 object-cover rounded-xl shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100 block truncate">{preset.title}</span>
                    <span className="text-[10px] text-pink-600 font-semibold">{language === 'bn' ? 'প্রিভিউ দেখুন' : 'Preview'}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Watermark Management Settings */}
          <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 space-y-6">
            <div>
              <div className="flex items-center gap-2">
                <span className="bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 text-xs font-black px-2.5 py-1 rounded-full border border-indigo-200 dark:border-indigo-800">
                  Image Protection
                </span>
                <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-lg">
                  {language === 'bn' ? 'প্রোডাক্ট ছবি ওয়াটারমার্ক কাস্টমাইজেশন (Watermark Settings)' : 'Product Image Watermark Settings'}
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {language === 'bn'
                  ? 'সকল প্রোডাক্ট ছবির উপর প্রদর্শিত ওয়াটারমার্কের টেক্সট, অপাসিটি/স্যাড (Shade) ও অন/অফ স্ট্যাটাস নিমিষেই কাস্টমাইজ করুন।'
                  : 'Customize the watermark text, opacity shade, and visibility toggle across all product images in real-time.'}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Controls Column */}
              <div className="lg:col-span-7 space-y-5 bg-slate-50 dark:bg-slate-800/60 p-5 rounded-2xl border border-slate-200 dark:border-slate-700">
                {/* Toggle Enable/Disable */}
                <div className="flex items-center justify-between p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <span className="font-extrabold text-xs text-slate-900 dark:text-slate-100 block">
                      {language === 'bn' ? 'ছবিতে ওয়াটারমার্ক প্রদর্শন অন রাখুন' : 'Enable Watermark on Product Photos'}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isWatermarkEnabled
                        ? (language === 'bn' ? 'সক্রিয় (প্রোডাক্ট ছবিতে কাস্টম ওয়াটারমার্ক দেখাবে)' : 'Active (Watermark rendered on photos)')
                        : (language === 'bn' ? 'নিষ্ক্রিয় (কোনো ওয়াটারমার্ক দেখাবে না)' : 'Disabled (No watermark overlay)')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsWatermarkEnabled(!isWatermarkEnabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                      isWatermarkEnabled ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                        isWatermarkEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Watermark Text Input */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'ওয়াটারমার্কের টেক্সট (Watermark Text):' : 'Watermark Text:'}
                  </label>
                  <input
                    type="text"
                    value={watermarkText}
                    onChange={(e) => setWatermarkText(e.target.value)}
                    placeholder="e.g. MarketBD.Net"
                    className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {['MarketBD.Net', 'VERIFIED SELLER', 'OFFICIAL MARKETBD'].map((presetText) => (
                      <button
                        key={presetText}
                        type="button"
                        onClick={() => setWatermarkText(presetText)}
                        className={`text-[10px] font-bold px-2 py-1 rounded-lg border transition cursor-pointer ${
                          watermarkText === presetText
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        {presetText}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Watermark Opacity Slider (1 to 100) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {language === 'bn' ? 'ওয়াটারমার্ক শেড / দৃশ্যমানতা (১ থেকে ১০০%):' : 'Watermark Opacity / Shade (1 to 100%):'}
                    </label>
                    <span className="text-xs font-black text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/80 px-2.5 py-0.5 rounded-lg border border-indigo-200 dark:border-indigo-800">
                      {Math.round(watermarkOpacity * 100)}% (Opacity: {watermarkOpacity.toFixed(2)})
                    </span>
                  </div>

                  <input
                    type="range"
                    min="1"
                    max="100"
                    step="1"
                    value={Math.round(watermarkOpacity * 100)}
                    onChange={(e) => setWatermarkOpacity(parseInt(e.target.value, 10) / 100)}
                    className="w-full accent-indigo-600 cursor-pointer h-2 bg-slate-200 dark:bg-slate-700 rounded-lg"
                  />

                  {/* Quick Preset Buttons */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-1">
                    {[
                      { label: '5% (ডিফল্ট)', value: 0.05 },
                      { label: '15% (হালকা)', value: 0.15 },
                      { label: '30% (মাঝারি)', value: 0.30 },
                      { label: '60% (স্পষ্ট)', value: 0.60 },
                      { label: '100% (ফুল)', value: 1.00 },
                    ].map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setWatermarkOpacity(preset.value)}
                        className={`text-[10px] font-bold px-2 py-1.5 rounded-lg border text-center transition cursor-pointer ${
                          Math.abs(watermarkOpacity - preset.value) < 0.01
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setWatermarkText('MarketBD.Net');
                      setWatermarkOpacity(0.05);
                      setIsWatermarkEnabled(true);
                    }}
                    className="text-xs font-bold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-300 underline cursor-pointer"
                  >
                    {language === 'bn' ? 'ডিফল্ট রি-সেট করুন (0.05 Opacity + MarketBD.Net)' : 'Reset to Default (0.05 Opacity + MarketBD.Net)'}
                  </button>
                </div>
              </div>

              {/* Real-time Preview Column */}
              <div className="lg:col-span-5 bg-slate-900 p-4 rounded-2xl border border-slate-800 text-white space-y-3">
                <span className="text-[10px] font-black uppercase text-indigo-400 tracking-wider block">
                  {language === 'bn' ? 'লাইভ প্রোডাক্ট ছবি প্রিভিউ (Live Sample Photo)' : 'Live Product Photo Preview'}
                </span>

                <div className="relative aspect-4/3 rounded-xl overflow-hidden border border-slate-700 shadow-md">
                  <WatermarkedImage
                    src={samplePhoneImg}
                    alt="Live Product Preview"
                    className="w-full h-full"
                    watermarkText={watermarkText}
                    watermarkOpacity={watermarkOpacity}
                    showWatermark={isWatermarkEnabled}
                  />
                </div>

                <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800 text-[11px] text-slate-300 space-y-1">
                  <p className="flex justify-between">
                    <span className="text-slate-400">Status:</span>
                    <span className={isWatermarkEnabled ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                      {isWatermarkEnabled ? 'ENABLED' : 'DISABLED'}
                    </span>
                  </p>
                  <p className="flex justify-between">
                    <span className="text-slate-400">Watermark Text:</span>
                    <span className="font-mono font-bold text-white">{watermarkText || 'None'}</span>
                  </p>
                  <p className="flex justify-between">
                    <span className="text-slate-400">Opacity (Shade):</span>
                    <span className="font-mono font-bold text-indigo-300">{(watermarkOpacity * 100).toFixed(0)}% ({watermarkOpacity})</span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hosting & API Key Setup Guide Tab (Super Admin Only) */}
      {adminTab === 'hosting' && isSuperAdmin && <HostingAdminPanel />}

      {/* App Updates & Written Release Notes Tab (Super Admin Only) */}
      {adminTab === 'app-update' && isSuperAdmin && <AppUpdateAdminPanel />}

      {/* SEO & Sitemap Tab */}
      {adminTab === 'seo' && canAccessTab(effectiveAdminRole, 'seo', effectiveCustomPermissions) && <SEOAdminPanel />}

      {/* Live Production Status Center */}
      {adminTab === 'live' && canAccessTab(effectiveAdminRole, 'live', effectiveCustomPermissions) && <LiveProductionStatusPanel />}

      {/* SMS, Payment & Push Gateways Tab (Super Admin Only) */}
      {adminTab === 'gateways' && isSuperAdmin && <GatewaysAdminPanel />}

      {/* Official Payment Partners Logo Manager (Super Admin Only) */}
      {adminTab === 'partners' && isSuperAdmin && <PaymentPartnersAdminPanel />}

      {/* Mobile Payment Numbers & Bank Accounts Manager (Super Admin Only) */}
      {adminTab === 'accounts' && isSuperAdmin && <PaymentAccountsAdminPanel />}

      {/* Website System Notice & Contact Info */}
      {adminTab === 'notice' && canAccessTab(effectiveAdminRole, 'notice', effectiveCustomPermissions) && <SystemNoticeAdminPanel />}

      {/* Scheduled Festival & National Day Greeting Manager */}
      {adminTab === 'festival' && canAccessTab(effectiveAdminRole, 'festival', effectiveCustomPermissions) && <FestivalGreetingAdminPanel />}

      {/* Homepage Banner Ads & Rotation Manager */}
      {adminTab === 'banner-ads' && canAccessTab(effectiveAdminRole, 'banner-ads', effectiveCustomPermissions) && <BannerAdsAdminPanel />}

      {/* Dhaka Reports & Multi-Format Export Center */}
      {adminTab === 'analytics-reports' && canAccessTab(effectiveAdminRole, 'analytics-reports', effectiveCustomPermissions) && <AnalyticsReportsAdminPanel />}

      {/* Live Clock Customization Panel */}
      {adminTab === 'clock' && canAccessTab(effectiveAdminRole, 'clock', effectiveCustomPermissions) && <ClockSettingsAdminPanel />}

      {/* Category, Subcategory, Brands & Models Manager */}
      {adminTab === 'categories' && canAccessTab(effectiveAdminRole, 'categories', effectiveCustomPermissions) && <CategoryAdminPanel initialLevelFilter={categoryLevelPreset} />}

      {/* Business Seller & Shop Accounts Manager */}
      {adminTab === 'business' && canAccessTab(effectiveAdminRole, 'business', effectiveCustomPermissions) && <BusinessShopAdminPanel />}

      {/* Locations, Divisions & Areas Manager */}
      {adminTab === 'locations' && canAccessTab(effectiveAdminRole, 'locations', effectiveCustomPermissions) && <LocationAdminPanel />}

      {/* Helpdesk Support Tickets Manager */}
      {adminTab === 'tickets' && canAccessTab(effectiveAdminRole, 'tickets', effectiveCustomPermissions) && <SupportTicketsAdminPanel />}

      {/* Reviews & Ratings Moderation */}
      {adminTab === 'reviews' && canAccessTab(effectiveAdminRole, 'reviews', effectiveCustomPermissions) && <ReviewsModerationAdminPanel />}

      {/* Private Ad Comments (Admin Only) */}
      {adminTab === 'ad-comments' && canAccessTab(effectiveAdminRole, 'ad-comments', effectiveCustomPermissions) && <AdCommentsAdminPanel />}

      {/* Site CMS Content, FAQ & Blog Editor */}
      {adminTab === 'cms' && canAccessTab(effectiveAdminRole, 'cms', effectiveCustomPermissions) && <CmsContentAdminPanel />}

      {/* Billing, Invoices & Revenue Analytics */}
      {adminTab === 'billing' && canAccessTab(effectiveAdminRole, 'billing', effectiveCustomPermissions) && <BillingInvoicesAdminPanel />}

      {/* Manual Payment Verification Panel */}
      {adminTab === 'payment-verification' && canAccessTab(effectiveAdminRole, 'payment-verification', effectiveCustomPermissions) && <PaymentVerificationAdminPanel />}

      {/* Staff Roles & Access Governance (Super Admin Only) */}
      {adminTab === 'staff' && isSuperAdmin && <StaffRolesAdminPanel adminRole={effectiveAdminRole || 'Analyst / Read Only'} />}

      {/* Security Logs, IP Firewall & 2FA */}
      {adminTab === 'security' && canAccessTab(effectiveAdminRole, 'security', effectiveCustomPermissions) && <SecurityLogsAdminPanel adminRole={effectiveAdminRole || 'Analyst / Read Only'} />}

      {/* Master Website Switch & Site Maintenance Panel (Super Admin Only) */}
      {adminTab === 'maintenance' && isSuperAdmin && <SiteMaintenanceAdminPanel />}

      {/* All Advertisements Inventory & Delete Controls Panel */}
      {adminTab === 'all-ads' && canAccessTab(effectiveAdminRole, 'all-ads', effectiveCustomPermissions) && <AllAdsAdminPanel initialStatusFilter={allAdsPreset} />}
        </div>
      </div>
    </div>
  );
};

// Dedicated Hosting & API Key Instructions Panel
const HostingAdminPanel: React.FC = () => {
  const { language } = useMarket();

  return (
    <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-purple-200 dark:border-purple-900/50 shadow-xl space-y-6">
      <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="p-3 bg-purple-100 dark:bg-purple-950/80 text-purple-600 dark:text-purple-400 rounded-2xl border border-purple-200 dark:border-purple-800">
          <KeyRound className="w-6 h-6 animate-bounce" />
        </div>
        <div>
          <h3 className="text-lg font-black text-slate-900 dark:text-white">
            {language === 'bn' ? '🔑 এপিআই কি ও সাইট হোস্টিং নির্দেশিকা' : '🔑 API Key & Site Hosting Full Setup Guide'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn'
              ? 'MarketBD.Net লাইভ সার্ভারে হোস্ট করা এবং Gemini AI API Key সেটআপ করার সহজ নির্দেশিকা'
              : 'Step-by-step documentation on hosting MarketBD.Net and configuring Gemini API credentials.'}
          </p>
        </div>
      </div>

      {/* Step 1: Gemini API Key Setup */}
      <div className="p-4 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <span className="w-6 h-6 rounded-full bg-purple-600 text-white text-xs flex items-center justify-center font-mono">1</span>
          <span>{language === 'bn' ? 'Gemini AI API Key কীভাবে নিবেন ও কানেক্ট করবেন:' : '1. How to get & connect Gemini AI API Key:'}</span>
        </div>
        <ol className="list-decimal list-inside text-xs text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed pl-2">
          <li>
            {language === 'bn' ? (
              <>গুগল এআই স্টুডিও পোর্টালে যান: <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer" className="text-purple-600 underline font-bold">aistudio.google.com/app/apikey</a> এবং আপনার জিমেইল দিয়ে লগইন করুন।</>
            ) : (
              <>Visit Google AI Studio Portal: <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer" className="text-purple-600 underline font-bold">aistudio.google.com/app/apikey</a> and login with your Google account.</>
            )}
          </li>
          <li>
            {language === 'bn' ? 'Get API Key এ ক্লিক করে নতুন একটি API Key তৈরি করে কপি করে নিন।' : 'Click "Create API Key" and copy your generated key string.'}
          </li>
          <li>
            {language === 'bn'
              ? 'সার্ভারের পরিবেশ ফাইবলে (.env) এই নাম দিয়ে সেট করুন: GEMINI_API_KEY=আপনার_কপিকৃত_কি'
              : 'Add to environment variables (.env): GEMINI_API_KEY=your_copied_api_key'}
          </li>
        </ol>
      </div>

      {/* Step 2: Hosting on Cloud Run / Vercel */}
      <div className="p-4 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs flex items-center justify-center font-mono">2</span>
          <span>{language === 'bn' ? 'Google Cloud Run / AI Studio বা আপনার সার্ভারে হোস্টিং:' : '2. Hosting on Google Cloud Run or Custom VPS:'}</span>
        </div>
        <ul className="list-disc list-inside text-xs text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed pl-2">
          <li>
            {language === 'bn'
              ? '১-ক্লিক ক্লাউড ডিপ্লয়মেন্ট: AI Studio এর "Deploy" বাটনে ক্লিক করে সরাসরি গুগল ক্লাউড রান সার্ভারে লাইভ করতে পারেন।'
              : '1-Click Cloud Deployment: Click "Deploy" in AI Studio top menu to deploy directly to Google Cloud Run.'}
          </li>
          <li>
            {language === 'bn'
              ? 'পাবলিক পোর্ট ৩০০০: সার্ভার এনভায়রনমেন্টে পোর্ট ৩০০০ (Port 3000) অটো-কনফিগার করা আছে যা রিভার্স প্রক্সি দিয়ে রুট হয়।'
              : 'Public Port 3000: The server auto-binds to Port 3000 behind nginx reverse proxy ingress.'}
          </li>
        </ul>
      </div>

      {/* Step 3: Custom Domain MarketBD.Net */}
      <div className="p-4 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs flex items-center justify-center font-mono">3</span>
          <span>{language === 'bn' ? 'কাস্টম ডোমেইন MarketBD.Net কানেক্ট করা:' : '3. Custom Domain (MarketBD.Net) Connection:'}</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pl-2">
          {language === 'bn'
            ? 'আপনার ডোমেইন প্রোভাইডার (Namecheap / Cloudflare / cPanel) এ DNS Settings এ গিয়ে CNAME অথবা A-Record ক্লাউড রান IP Address এ পয়েন্ট করে দিলেই MarketBD.Net ডোমেইনে অ্যাপটি লাইভ চালু হয়ে যাবে।'
            : 'Point your domain DNS A-record or CNAME in Cloudflare / Namecheap to the assigned Cloud Run container IP to activate www.MarketBD.Net.'}
        </p>
      </div>
    </div>
  );
};

