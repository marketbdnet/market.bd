import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Calendar,
  CheckCircle,
  Clock,
  CreditCard,
  DollarSign,
  Grid,
  KeyRound,
  MessageSquare,
  Package,
  Power,
  RefreshCw,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { Product, ActivityLog, UserProfile } from '../../types';
import { DailyAnalytics } from '../../context/MarketContext';
import { PaymentRecord } from '../../types/payment';
import { AdminEnterpriseTelemetry } from '../../hooks/useAdminEnterpriseTelemetry';
import { AdminNavItem, AdminTabType, ADMIN_LOGICAL_GROUPS } from './adminNavigationConfig';
import { WatermarkedImage } from '../Product/WatermarkedImage';
import { isProductPublicActive, isProductPending, isProductRejected, isProductSold } from '../../utils/productStatus';
import marketBdLogoImg from '../../assets/images/marketbd_official_logo.jpg';

interface AdminOverviewHomeProps {
  language: 'bn' | 'en';
  adminDisplayName?: string;
  products: Product[];
  registeredUsersCount: number;
  registeredUsers?: UserProfile[];
  verifiedPayments: PaymentRecord[];
  totalPromotionRevenue: number;
  activityLogs: ActivityLog[];
  chatReportsCount: number;
  dailyAnalytics: DailyAnalytics[];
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
  siteMaintenance: {
    isMaintenance?: boolean;
    isMasterLockdown?: boolean;
  };
  telemetry: AdminEnterpriseTelemetry;
  onNavigate: (tab: AdminTabType, navItem?: AdminNavItem) => void;
  onApproveAd: (id: string) => void;
  onRejectAd: (product: Product) => void;
  onDeleteAd: (product: Product) => void;
  onOpenModulesDirectory?: () => void;
}

const MONTH_LABELS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LABELS_BN = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];

export interface MonthlyRevenueBar {
  monthIdx: number;
  label: string;
  amount: number;
  pct: number;
}

/**
 * Computes monthly verified revenue strictly from paid PaymentRecord entries.
 * Never fabricates or estimates missing revenue.
 */
export function computeMonthlyVerifiedRevenue(
  verifiedPayments: PaymentRecord[],
  targetYear: number,
  bn: boolean
): MonthlyRevenueBar[] {
  const totals = new Array<number>(12).fill(0);
  for (const p of verifiedPayments) {
    if (p.status !== 'paid') continue;
    const dateRaw = p.verifiedAt || p.createdAt;
    if (!dateRaw) continue;
    const dt = new Date(dateRaw);
    if (Number.isNaN(dt.getTime()) || dt.getFullYear() !== targetYear) continue;
    const m = dt.getMonth();
    if (m >= 0 && m < 12) {
      totals[m] += Number(p.submittedAmount) || 0;
    }
  }
  const maxVal = Math.max(1, ...totals);
  return totals.map((val, idx) => ({
    monthIdx: idx,
    label: bn ? MONTH_LABELS_BN[idx] : MONTH_LABELS_EN[idx],
    amount: val,
    pct: val > 0 ? Math.max(6, Math.round((val / maxVal) * 100)) : 0,
  }));
}

export const AdminOverviewHome: React.FC<AdminOverviewHomeProps> = ({
  language,
  adminDisplayName,
  products,
  registeredUsersCount,
  registeredUsers = [],
  verifiedPayments,
  totalPromotionRevenue,
  activityLogs,
  chatReportsCount,
  dailyAnalytics,
  onlineSessionTelemetry,
  siteMaintenance,
  telemetry,
  onNavigate,
  onApproveAd,
  onRejectAd,
  onDeleteAd,
  onOpenModulesDirectory,
}) => {
  const bn = language === 'bn';
  const locale = bn ? 'bn-BD' : 'en-US';
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const [centerChartMode, setCenterChartMode] = useState<'revenue' | 'traffic'>('revenue');
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  const [hoveredTrafficIdx, setHoveredTrafficIdx] = useState<number | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNowTick(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const dhakaTimeStr = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dhaka',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(nowTick);
    } catch {
      return nowTick.toTimeString().slice(0, 8);
    }
  }, [nowTick]);

  const dhakaDateRangeStr = useMemo(() => {
    try {
      const dateStr = new Intl.DateTimeFormat(bn ? 'bn-BD' : 'en-GB', {
        timeZone: 'Asia/Dhaka',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(nowTick);
      return `${dateStr} · ${dhakaTimeStr} BDT`;
    } catch {
      return dhakaTimeStr;
    }
  }, [nowTick, bn, dhakaTimeStr]);

  const currentYear = nowTick.getFullYear();

  const adStats = useMemo(() => {
    let active = 0;
    let pending = 0;
    let rejected = 0;
    let sold = 0;
    const categoryCounts = new Map<string, number>();

    for (const p of products) {
      if (isProductPublicActive(p)) active += 1;
      else if (isProductPending(p)) pending += 1;
      else if (isProductRejected(p)) rejected += 1;
      else if (isProductSold(p)) sold += 1;

      const catName = String(p.category || 'Others').trim();
      categoryCounts.set(catName, (categoryCounts.get(catName) || 0) + 1);
    }

    const topCategories = Array.from(categoryCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    return {
      total: products.length,
      active,
      pending,
      rejected,
      sold,
      topCategories,
    };
  }, [products]);

  const pendingAds = useMemo(
    () => products.filter(p => isProductPending(p)),
    [products]
  );

  const paymentStats = useMemo(() => {
    let paidCount = 0;
    let pendingCount = 0;
    let rejectedCount = 0;
    for (const p of verifiedPayments) {
      if (p.status === 'paid') paidCount += 1;
      else if (p.status === 'pending_verification') pendingCount += 1;
      else if (p.status === 'rejected') rejectedCount += 1;
    }
    return {
      totalRecords: verifiedPayments.length,
      paidCount,
      pendingCount,
      rejectedCount,
    };
  }, [verifiedPayments]);

  // Real 7-day chronological analytics for Left Chart Card
  const chartDays = useMemo(() => {
    return [...dailyAnalytics].slice(0, 7).reverse();
  }, [dailyAnalytics]);

  const peakTrafficIdx = useMemo(() => {
    if (chartDays.length === 0) return -1;
    let bestIdx = 0;
    let bestVal = -1;
    chartDays.forEach((d, idx) => {
      const score = d.visitors + d.productViews;
      if (score >= bestVal) {
        bestVal = score;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }, [chartDays]);

  const maxTrafficVisitors = useMemo(() => {
    let maxVal = 1;
    for (const d of chartDays) {
      maxVal = Math.max(maxVal, d.visitors, d.productViews);
    }
    return maxVal;
  }, [chartDays]);

  // Real 12-Month Verified Revenue Series (strictly from real paid PaymentRecords — never fabricated)
  const monthlyRevenueBars = useMemo(
    () => computeMonthlyVerifiedRevenue(verifiedPayments, currentYear, bn),
    [verifiedPayments, currentYear, bn]
  );

  const totalWeeklyVisitors = useMemo(
    () => chartDays.reduce((sum, d) => sum + d.visitors, 0),
    [chartDays]
  );
  const totalWeeklyViews = useMemo(
    () => chartDays.reduce((sum, d) => sum + d.productViews, 0),
    [chartDays]
  );

  const renderSmsBalanceValue = () => {
    const { sms } = telemetry;
    if (sms.status === 'loading') {
      return {
        primary: bn ? 'যাচাই হচ্ছে...' : 'Checking...',
        badge: bn ? 'লোডিং' : 'CHECKING',
        tone: 'slate' as const,
        detail: sms.providerName,
      };
    }
    if (sms.status === 'connected' && sms.balance !== null) {
      return {
        primary: `৳${sms.balance.toLocaleString(locale, { maximumFractionDigits: 2 })}`,
        badge: sms.isLiveMode ? 'LIVE API' : 'SANDBOX',
        tone: 'emerald' as const,
        detail: sms.providerName,
      };
    }
    if (sms.status === 'not_connected') {
      if (sms.needsUnlock) {
        return {
          primary: bn ? 'আনলক প্রয়োজন' : 'Unlock Required',
          badge: bn ? 'লকড' : 'LOCKED',
          tone: 'amber' as const,
          detail: bn ? 'ব্যালেন্স দেখতে পাসকোড দিয়ে আনলক করুন' : sms.reason || 'Admin Passcode Required',
        };
      }
      return {
        primary: 'API Not Connected',
        badge: bn ? 'সংযুক্ত নয়' : 'DISCONNECTED',
        tone: 'amber' as const,
        detail: sms.reason || (bn ? 'SMS API Key সেট করা নেই' : 'SMS API Key not configured'),
      };
    }
    return {
      primary: 'Unavailable',
      badge: bn ? 'অনুপলব্ধ' : 'UNAVAILABLE',
      tone: 'red' as const,
      detail: sms.reason || (bn ? 'প্রোভাইডার ব্যালেন্স API পাওয়া যায়নি' : 'Provider balance unavailable'),
    };
  };

  const renderPaymentGatewayValue = () => {
    const { paymentGateway } = telemetry;
    if (paymentGateway.status === 'loading') {
      return {
        statusLabel: bn ? 'যাচাই হচ্ছে...' : 'Checking...',
        balanceLabel: bn ? 'লোডিং' : 'Checking...',
        tone: 'slate' as const,
        detail: '',
      };
    }
    if (paymentGateway.status === 'live_configured') {
      return {
        statusLabel: bn ? 'লাইভ সংযুক্ত' : 'Live Connected',
        balanceLabel: 'Unavailable',
        tone: 'emerald' as const,
        detail: `${paymentGateway.configuredGateways.join(', ')} · ${
          bn ? 'মার্চেন্ট ওয়ালেট API অনুপলব্ধ' : 'Merchant wallet API unsupported'
        }`,
      };
    }
    if (paymentGateway.status === 'sandbox_configured') {
      return {
        statusLabel: bn ? 'স্যান্ডবক্স চালু' : 'Sandbox Configured',
        balanceLabel: 'Unavailable',
        tone: 'amber' as const,
        detail: `${paymentGateway.configuredGateways.join(', ')} · ${
          bn ? 'লাইভ মোড বন্ধ আছে' : 'Sandbox mode active'
        }`,
      };
    }
    if (paymentGateway.status === 'not_connected') {
      return {
        statusLabel: 'API Not Connected',
        balanceLabel: 'API Not Connected',
        tone: 'amber' as const,
        detail: bn
          ? 'bKash/Nagad/SSLCommerz লাইভ API কী সেট করা নেই'
          : 'No live payment merchant API credentials configured',
      };
    }
    return {
      statusLabel: 'Unavailable',
      balanceLabel: 'Unavailable',
      tone: 'red' as const,
      detail: paymentGateway.walletBalanceReason,
    };
  };

  const smsView = renderSmsBalanceValue();
  const payView = renderPaymentGatewayValue();

  // Donut Ring Calculations (matching thick multi-segment donut in reference screenshot)
  const donutRadius = 38;
  const donutCirc = 2 * Math.PI * donutRadius;
  const donutTotal = Math.max(1, adStats.active + adStats.pending + adStats.rejected + adStats.sold);
  const segActive = (adStats.active / donutTotal) * donutCirc;
  const segPending = (adStats.pending / donutTotal) * donutCirc;
  const segRejected = (adStats.rejected / donutTotal) * donutCirc;
  const segSold = (adStats.sold / donutTotal) * donutCirc;

  const pctActive = adStats.total > 0 ? Math.round((adStats.active / adStats.total) * 100) : 0;
  const pctPending = adStats.total > 0 ? Math.round((adStats.pending / adStats.total) * 100) : 0;
  const pctRejected = adStats.total > 0 ? Math.round((adStats.rejected / adStats.total) * 100) : 0;
  const pctSold = adStats.total > 0 ? Math.round((adStats.sold / adStats.total) * 100) : 0;

  const recentPayments = useMemo(() => {
    return [...verifiedPayments].slice(0, 4);
  }, [verifiedPayments]);

  const recentCustomers = useMemo(() => {
    return [...registeredUsers].slice(0, 4);
  }, [registeredUsers]);

  const quickActions: {
    labelBn: string;
    labelEn: string;
    subBn: string;
    subEn: string;
    tab: AdminTabType;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
  }[] = [
    {
      labelBn: 'পেন্ডিং বিজ্ঞাপন',
      labelEn: 'Pending Ads',
      subBn: `${adStats.pending} অপেক্ষমাণ`,
      subEn: `${adStats.pending} awaiting`,
      tab: 'pending',
      icon: Clock,
      accent: 'text-amber-600 bg-amber-50 dark:bg-amber-950/50',
    },
    {
      labelBn: 'পেমেন্ট যাচাই',
      labelEn: 'Verify TrxID',
      subBn: `${paymentStats.pendingCount} পেন্ডিং`,
      subEn: `${paymentStats.pendingCount} pending`,
      tab: 'payment-verification',
      icon: CreditCard,
      accent: 'text-red-600 bg-red-50 dark:bg-red-950/50',
    },
    {
      labelBn: 'কাস্টমার তালিকা',
      labelEn: 'Customers',
      subBn: `${registeredUsersCount} নিবন্ধিত`,
      subEn: `${registeredUsersCount} total`,
      tab: 'users',
      icon: Users,
      accent: 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800',
    },
    {
      labelBn: 'SMS ও FCM পুশ',
      labelEn: 'SMS & FCM Push',
      subBn: smsView.primary,
      subEn: smsView.primary,
      tab: 'gateways',
      icon: KeyRound,
      accent: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50',
    },
    {
      labelBn: 'উৎসব ব্যানার',
      labelEn: 'Festivals',
      subBn: 'ইভেন্ট শিডিউল',
      subEn: 'Schedule banners',
      tab: 'festival',
      icon: Sparkles,
      accent: 'text-rose-600 bg-rose-50 dark:bg-rose-950/50',
    },
    {
      labelBn: 'সাইট সুইচ',
      labelEn: 'Site Switch',
      subBn: siteMaintenance.isMasterLockdown
        ? 'Master Lock'
        : siteMaintenance.isMaintenance
        ? 'Maintenance'
        : 'Live',
      subEn: siteMaintenance.isMasterLockdown
        ? 'Master Lock'
        : siteMaintenance.isMaintenance
        ? 'Maintenance'
        : 'Live',
      tab: 'maintenance',
      icon: Power,
      accent: 'text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800',
    },
  ];

  const onlineCustomerSummaryText =
    onlineSessionTelemetry.status === 'connected'
      ? bn
        ? `${onlineSessionTelemetry.customerOnlineCount} জন অনলাইন কাস্টমার (${onlineSessionTelemetry.webOnlineCount} ওয়েব / ${onlineSessionTelemetry.androidOnlineCount} অ্যাপ)`
        : `${onlineSessionTelemetry.customerOnlineCount} Online Customers (${onlineSessionTelemetry.webOnlineCount} Web / ${onlineSessionTelemetry.androidOnlineCount} App)`
      : bn
      ? 'অনলাইন সেশন: Unavailable'
      : 'Online Customers: Unavailable';

  return (
    <div className="space-y-5">
      {/* 1. Dashboard Page Title & Real-Time Controls Row (mirrors reference screenshot top row) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {bn ? 'ড্যাশবোর্ড ওভারভিউ' : 'Dashboard'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {bn
              ? 'মার্কেটপ্লেস কমান্ড ওভারভিউ · রিয়েল-টাইম ডেটাবেস ও লাইভ API টেলিমেট্রি'
              : 'MarketBD.Net Command Overview · Real-time database & live API telemetry'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums shadow-2xs">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{dhakaDateRangeStr}</span>
          </div>

          <button
            type="button"
            onClick={() => telemetry.refreshTelemetry()}
            disabled={telemetry.isRefreshing}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-red-500 text-slate-700 dark:text-slate-200 transition cursor-pointer shadow-2xs"
            title={bn ? 'লাইভ API রিফ্রেশ' : 'Refresh Live APIs'}
            aria-label={bn ? 'লাইভ API রিফ্রেশ' : 'Refresh Live APIs'}
          >
            <RefreshCw className={`w-4 h-4 text-red-600 ${telemetry.isRefreshing ? 'animate-spin' : ''}`} />
          </button>

          {onOpenModulesDirectory && (
            <button
              type="button"
              onClick={onOpenModulesDirectory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-red-500 text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer shadow-2xs whitespace-nowrap"
              title={bn ? '৬টি লজিক্যাল গ্রুপ মডিউল' : 'Browse 6 Logical Groups'}
            >
              <Grid className="w-3.5 h-3.5 text-red-600" />
              <span>{bn ? '৬টি গ্রুপ' : '6 Groups'}</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Executive Dark Welcome Banner (mirrors reference screenshot dark banner with Red + White CTAs) */}
      <div className="bg-[#0B0F19] dark:bg-slate-900 border border-slate-800 rounded-2xl px-5 py-4 sm:px-6 sm:py-5 text-white shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="text-lg sm:text-xl font-black tracking-tight text-white truncate">
            {bn
              ? `স্বাগতম, ${adminDisplayName || 'MarketBD.Net Admin'}`
              : `Welcome Back, ${adminDisplayName || 'MarketBD.Net Admin'}`}
          </h2>
          <p className="text-xs sm:text-[13px] text-slate-300 font-medium tabular-nums">
            {bn
              ? `${adStats.pending}টি পেন্ডিং বিজ্ঞাপন রিভিউ অপেক্ষমাণ · ${onlineCustomerSummaryText}`
              : `${adStats.pending} Pending Ads awaiting moderation · ${onlineCustomerSummaryText}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('all-ads')}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap shadow-xs"
          >
            {bn ? 'সকল বিজ্ঞাপন' : 'All Advertisements'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('gateways')}
            className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-900 text-xs font-bold transition cursor-pointer whitespace-nowrap shadow-xs"
          >
            {bn ? 'SMS ও পেমেন্ট API' : 'SMS & Gateways'}
          </button>
        </div>
      </div>

      {/* 3. Primary 4 KPI Stat Cards (mirrors reference screenshot 4-card top grid with subtle corner accent + circular icon) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Total Ads / Live / Pending */}
        <div
          onClick={() => onNavigate('all-ads')}
          className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-red-400 transition cursor-pointer"
        >
          <div aria-hidden="true" className="absolute -top-6 -left-6 w-14 h-14 rounded-full bg-red-500/15 pointer-events-none" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {bn ? 'মোট বিজ্ঞাপন' : 'Total Ads'}
              </span>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                {adStats.total.toLocaleString(locale)}
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] font-bold tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400">
                  {bn ? `লাইভ: ${adStats.active}` : `Live: ${adStats.active}`}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    onNavigate('pending');
                  }}
                  className="text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                >
                  {bn ? `পেন্ডিং: ${adStats.pending}` : `Pending: ${adStats.pending}`}
                </button>
              </div>
            </div>
            <div className="w-10 h-10 rounded-full border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <Package className="w-4 h-4" />
            </div>
          </div>
        </div>

        {/* Card 2: Total Customers & Online Customers */}
        <div
          onClick={() => onNavigate('users')}
          className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-emerald-400 transition cursor-pointer"
        >
          <div aria-hidden="true" className="absolute -top-6 -left-6 w-14 h-14 rounded-full bg-emerald-500/15 pointer-events-none" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {bn ? 'মোট কাস্টমার' : 'Total Customers'}
              </span>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                {registeredUsersCount.toLocaleString(locale)}
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] font-bold tabular-nums">
                <span
                  className={
                    onlineSessionTelemetry.status === 'connected'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {onlineSessionTelemetry.status === 'connected'
                    ? bn
                      ? `অনলাইন: ${onlineSessionTelemetry.customerOnlineCount}`
                      : `Online: ${onlineSessionTelemetry.customerOnlineCount}`
                    : bn
                    ? 'অনলাইন: Unavailable'
                    : 'Online: Unavailable'}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span className="text-slate-500 dark:text-slate-400">
                  {onlineSessionTelemetry.status === 'connected'
                    ? `${onlineSessionTelemetry.webOnlineCount}W / ${onlineSessionTelemetry.androidOnlineCount}A`
                    : 'Real-time'}
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
          </div>
        </div>

        {/* Card 3: Verified Revenue & Payment Stats */}
        <div
          onClick={() => onNavigate('billing')}
          className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-amber-400 transition cursor-pointer"
        >
          <div aria-hidden="true" className="absolute -top-6 -left-6 w-14 h-14 rounded-full bg-amber-500/15 pointer-events-none" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {bn ? 'ভেরিফাইড রেভিনিউ' : 'Verified Revenue'}
              </span>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                ৳{totalPromotionRevenue.toLocaleString(locale)}
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] font-bold tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400">
                  {bn ? `পেইড: ${paymentStats.paidCount}` : `Paid: ${paymentStats.paidCount}`}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    onNavigate('payment-verification');
                  }}
                  className="text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                >
                  {bn ? `পেন্ডিং: ${paymentStats.pendingCount}` : `Pending: ${paymentStats.pendingCount}`}
                </button>
              </div>
            </div>
            <div className="w-10 h-10 rounded-full border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
        </div>

        {/* Card 4: SMS Balance & Payment Gateway Status */}
        <div
          onClick={() => onNavigate('gateways')}
          className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-rose-400 transition cursor-pointer"
        >
          <div aria-hidden="true" className="absolute -top-6 -left-6 w-14 h-14 rounded-full bg-rose-500/15 pointer-events-none" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {bn ? 'SMS ব্যালেন্স (API)' : 'SMS Balance & Gateway'}
              </span>
              <div
                className={`text-lg font-black mt-1.5 truncate tabular-nums ${
                  smsView.tone === 'emerald'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : smsView.tone === 'amber'
                    ? 'text-amber-600 dark:text-amber-400'
                    : smsView.tone === 'red'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {smsView.primary}
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] font-bold truncate">
                <span className="text-slate-500 dark:text-slate-400 truncate">
                  {bn ? 'গেটওয়ে:' : 'Gateway:'}
                </span>
                <span
                  className={
                    payView.tone === 'emerald'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : payView.tone === 'amber'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400'
                  }
                >
                  {payView.statusLabel}
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-full border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
        </div>
      </div>

      {/* 4. Three-Column Visual Analytics Row (mirrors reference screenshot 3+6+3 column row) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Chart Card (3 cols): Daily Traffic Pill Track Bars */}
        <div className="lg:col-span-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {bn ? 'দৈনিক ভিজিটর' : 'Daily Visitors'}
            </h3>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
              {bn ? '৭ দিন' : '7 Days'}
            </span>
          </div>

          {chartDays.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 font-semibold">
              {bn ? 'এখনো দৈনিক ট্রাফিক রেকর্ড হয়নি।' : 'No daily traffic recorded yet.'}
            </div>
          ) : (
            <div className="pt-6 pb-2">
              <div className="h-44 flex items-end justify-between gap-2 px-1">
                {chartDays.map((day, idx) => {
                  const pct = Math.max(8, Math.round((day.visitors / maxTrafficVisitors) * 100));
                  const isPeak = idx === peakTrafficIdx;
                  const isActive = hoveredTrafficIdx !== null ? hoveredTrafficIdx === idx : isPeak;
                  const shortDayLabel = (bn ? day.dateFormattedBn : day.dateFormattedEn).split(' ')[0] || day.date.slice(5);
                  return (
                    <div
                      key={day.date}
                      onMouseEnter={() => setHoveredTrafficIdx(idx)}
                      onMouseLeave={() => setHoveredTrafficIdx(null)}
                      className="flex-1 flex flex-col items-center gap-2 min-w-0 relative cursor-pointer"
                    >
                      {isActive && (
                        <span className="px-1.5 py-0.5 rounded-md bg-slate-950 dark:bg-white text-white dark:text-slate-950 text-[10px] font-black tabular-nums shadow-xs">
                          {day.visitors}
                        </span>
                      )}
                      <div className="w-2.5 sm:w-3 h-32 rounded-full bg-slate-100 dark:bg-slate-800 flex items-end overflow-hidden">
                        <div
                          className={`w-full rounded-full transition-all duration-200 ${
                            isActive ? 'bg-slate-950 dark:bg-white' : 'bg-orange-500'
                          }`}
                          style={{ height: `${pct}%` }}
                          title={`${day.date}: ${day.visitors} visitors, ${day.productViews} views`}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate max-w-full tabular-nums">
                        {shortDayLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{bn ? 'মোট ভিজিটর:' : '7d Visitors:'}</span>
            <span className="text-slate-900 dark:text-white font-black">
              {totalWeeklyVisitors.toLocaleString(locale)}
            </span>
          </div>
        </div>

        {/* Center Chart Card (6 cols): Revenue & Product Views Overview (12-Month Track Bars in MarketBD Red) */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {centerChartMode === 'revenue'
                ? bn
                  ? `ভেরিফাইড রেভিনিউ (${currentYear})`
                  : `Verified Revenue (${currentYear})`
                : bn
                ? 'দৈনিক পণ্য ভিউ ও এনগেজমেন্ট'
                : 'Daily Product Views & Engagement'}
            </h3>

            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setCenterChartMode('revenue')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  centerChartMode === 'revenue'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                {bn ? 'রেভিনিউ' : 'Revenue'}
              </button>
              <button
                type="button"
                onClick={() => setCenterChartMode('traffic')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  centerChartMode === 'traffic'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                {bn ? 'পণ্য ভিউ' : 'Views'}
              </button>
            </div>
          </div>

          {/* Headline Metric + Single Dot Legend */}
          <div className="flex items-center justify-between gap-2 pt-3 pb-2">
            <div>
              <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums">
                {centerChartMode === 'revenue'
                  ? `৳${totalPromotionRevenue.toLocaleString(locale)}`
                  : totalWeeklyViews.toLocaleString(locale)}
              </div>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                {centerChartMode === 'revenue'
                  ? hoveredMonthIdx !== null
                    ? `${monthlyRevenueBars[hoveredMonthIdx].label}: ৳${monthlyRevenueBars[hoveredMonthIdx].amount.toLocaleString(locale)}`
                    : bn
                    ? `${paymentStats.paidCount}টি ভেরিফাইড পেইড ট্রানজেকশন থেকে`
                    : `From ${paymentStats.paidCount} verified paid transactions`
                  : bn
                  ? 'গত ৭ দিনের প্রকৃত পণ্যের ভিউ'
                  : 'Recorded product impressions (last 7 days)'}
              </p>
            </div>

            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
              <span>{centerChartMode === 'revenue' ? (bn ? 'রেভিনিউ' : 'Revenue') : bn ? 'পণ্য ভিউ' : 'Views'}</span>
            </div>
          </div>

          {centerChartMode === 'revenue' ? (
            <div className="h-44 flex items-end gap-1.5 sm:gap-2.5 pt-4">
              {monthlyRevenueBars.map(bar => (
                <div
                  key={bar.label}
                  onMouseEnter={() => setHoveredMonthIdx(bar.monthIdx)}
                  onMouseLeave={() => setHoveredMonthIdx(null)}
                  className="flex-1 flex flex-col items-center gap-2 min-w-0 cursor-pointer"
                  title={`${bar.label} ${currentYear}: ৳${bar.amount.toLocaleString(locale)}`}
                >
                  <div className="w-full max-w-[18px] h-32 rounded-t-md bg-slate-100 dark:bg-slate-800 flex items-end overflow-hidden">
                    <div
                      className="w-full rounded-t-md bg-red-600 transition-all duration-200"
                      style={{ height: `${bar.pct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate max-w-full">
                    {bar.label}
                  </span>
                </div>
              ))}
            </div>
          ) : chartDays.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-slate-400 font-semibold">
              {bn ? 'এখনো দৈনিক ভিউ রেকর্ড হয়নি।' : 'No product views recorded yet.'}
            </div>
          ) : (
            <div className="h-44 flex items-end gap-3 pt-4">
              {chartDays.map(day => {
                const maxV = Math.max(1, ...chartDays.map(d => d.productViews));
                const pct = day.productViews > 0 ? Math.max(8, Math.round((day.productViews / maxV) * 100)) : 4;
                return (
                  <div
                    key={day.date}
                    className="flex-1 flex flex-col items-center gap-2 min-w-0"
                    title={`${day.date}: ${day.productViews} views · ${day.phoneReveals} calls · ${day.chatsStarted} chats`}
                  >
                    <div className="w-full max-w-[24px] h-32 rounded-t-md bg-slate-100 dark:bg-slate-800 flex items-end overflow-hidden">
                      <div
                        className="w-full rounded-t-md bg-red-600 transition-all duration-200"
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate max-w-full tabular-nums">
                      {bn ? day.dateFormattedBn : day.dateFormattedEn}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Chart Card (3 cols): Thick Multi-Color Donut Ring (Catalog Breakdown) */}
        <div className="lg:col-span-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {bn ? 'বিজ্ঞাপন অনুপাত' : 'Ad Status Mix'}
            </h3>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
              {bn ? 'লাইভ' : 'Live'}
            </span>
          </div>

          <div className="flex items-center justify-center py-4">
            <div className="relative w-32 h-32">
              <svg viewBox="0 0 100 100" className="w-32 h-32 -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r={donutRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="16"
                  className="text-slate-100 dark:text-slate-800"
                />
                {adStats.active > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r={donutRadius}
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="16"
                    strokeDasharray={`${segActive} ${donutCirc}`}
                    strokeDashoffset="0"
                  />
                )}
                {adStats.pending > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r={donutRadius}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="16"
                    strokeDasharray={`${segPending} ${donutCirc}`}
                    strokeDashoffset={-segActive}
                  />
                )}
                {adStats.rejected > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r={donutRadius}
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth="16"
                    strokeDasharray={`${segRejected} ${donutCirc}`}
                    strokeDashoffset={-(segActive + segPending)}
                  />
                )}
                {adStats.sold > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r={donutRadius}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="16"
                    strokeDasharray={`${segSold} ${donutCirc}`}
                    strokeDashoffset={-(segActive + segPending + segRejected)}
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
                <span className="text-base font-black text-slate-900 dark:text-white leading-none">
                  {adStats.total.toLocaleString(locale)}
                </span>
                <span className="text-[10px] font-semibold text-slate-400 mt-1">
                  {bn ? 'মোট' : 'Total'}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2 text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-semibold">
                <span className="w-2 h-2 rounded-full bg-blue-600" />
                {bn ? 'লাইভ বিজ্ঞাপন' : 'Live Ads'}
              </span>
              <span className="font-black text-slate-900 dark:text-white">{pctActive}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-semibold">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                {bn ? 'পেন্ডিং রিভিউ' : 'Pending'}
              </span>
              <span className="font-black text-slate-900 dark:text-white">{pctPending}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-semibold">
                <span className="w-2 h-2 rounded-full bg-red-600" />
                {bn ? 'প্রত্যাখ্যাত' : 'Rejected'}
              </span>
              <span className="font-black text-slate-900 dark:text-white">{pctRejected}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-semibold">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                {bn ? 'সোল্ড / মেয়াদোত্তীর্ণ' : 'Sold / Expired'}
              </span>
              <span className="font-black text-slate-900 dark:text-white">{pctSold}%</span>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Three-Column Bottom Ledger Cards (mirrors screenshot bottom row with crisp red View All buttons) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card A: Recent Verified Payments & TrxID */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {bn ? 'সাম্প্রতিক পেমেন্ট' : 'Recently Transactions'}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('payment-verification')}
              className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
            >
              {bn ? 'সব দেখুন' : 'View All'}
            </button>
          </div>

          {recentPayments.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 font-semibold">
              {bn ? 'এখনো কোনো ট্রানজেকশন রেকর্ড জমা হয়নি।' : 'No verified transactions recorded yet.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {recentPayments.map(pay => {
                const displayDate = pay.createdAt
                  ? new Date(pay.createdAt).toLocaleDateString(bn ? 'bn-BD' : 'en-GB', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })
                  : '—';
                return (
                  <div key={pay.paymentId || pay.transactionId} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-black flex items-center justify-center shrink-0">
                        <CreditCard className="w-4 h-4 text-red-600" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {pay.customerName || pay.transactionId || 'Payment'}
                        </div>
                        <div className="text-[10px] text-slate-400 tabular-nums truncate">
                          {displayDate} · {pay.paymentMethod?.toUpperCase() || 'MFS'}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="font-black text-slate-900 dark:text-white">
                        ৳{(Number(pay.submittedAmount) || 0).toLocaleString(locale)}
                      </div>
                      <div
                        className={`text-[10px] font-bold ${
                          pay.status === 'paid'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : pay.status === 'rejected'
                            ? 'text-red-600'
                            : 'text-amber-600'
                        }`}
                      >
                        {pay.status === 'paid'
                          ? bn
                            ? 'পেইড'
                            : 'Paid'
                          : pay.status === 'rejected'
                          ? bn
                            ? 'বাতিল'
                            : 'Rejected'
                          : bn
                          ? 'পেন্ডিং'
                          : 'Pending'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Card B: Pending Ads Moderation OR Recent Customers */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {pendingAds.length > 0
                ? bn
                  ? `পেন্ডিং বিজ্ঞাপন (${pendingAds.length})`
                  : `Pending Ads (${pendingAds.length})`
                : bn
                ? 'সাম্প্রতিক কাস্টমার'
                : 'Recently Registered'}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate(pendingAds.length > 0 ? 'pending' : 'users')}
              className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
            >
              {bn ? 'সব দেখুন' : 'View All'}
            </button>
          </div>

          {pendingAds.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {pendingAds.slice(0, 3).map(ad => {
                const adImg =
                  Array.isArray(ad.images) && ad.images.length > 0 && ad.images[0]
                    ? ad.images[0]
                    : (ad as any).image || marketBdLogoImg;
                const adPrice = typeof ad.price === 'number' ? ad.price.toLocaleString(locale) : ad.price || '0';
                return (
                  <div key={ad.id} className="py-2.5 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <WatermarkedImage
                        src={adImg}
                        alt=""
                        watermarkSize="sm"
                        className="w-9 h-9 rounded-lg overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">{ad.title || 'Untitled'}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                          ৳{adPrice} · {ad.seller?.name}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onApproveAd(ad.id)}
                        className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 cursor-pointer"
                        title={bn ? 'এপ্রুভ' : 'Approve'}
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRejectAd(ad)}
                        className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 cursor-pointer"
                        title={bn ? 'রিজেক্ট' : 'Reject'}
                      >
                        <XCircle className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAd(ad)}
                        className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 cursor-pointer"
                        title={bn ? 'মুছুন' : 'Delete'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : recentCustomers.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 font-semibold">
              {bn ? 'এখনো কোনো নিবন্ধিত কাস্টমার নেই।' : 'No registered customers found yet.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {recentCustomers.map(u => (
                <div key={u.id} className="py-2.5 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#0B1739] text-white font-black flex items-center justify-center shrink-0">
                      {(u.name || 'U').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">{u.name}</div>
                      <div className="text-[10px] text-slate-400 truncate font-mono">
                        {u.email || u.phone || 'Verified User'}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                    {u.isVerified ? (bn ? 'ভেরিফাইড' : 'Verified') : bn ? 'সাধারণ' : 'Member'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Card C: Live System Health & Recent Activity Stream */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {bn ? 'সিস্টেম হেলথ ও কার্যক্রম' : 'System Health & Logs'}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
            >
              {bn ? 'বিস্তারিত' : 'View All'}
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            <div className="py-2 flex items-center justify-between">
              <span className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <Server className="w-3.5 h-3.5 text-slate-400" />
                {bn ? 'API সার্ভার' : 'API Server'}
              </span>
              <span
                className={`font-black tabular-nums ${
                  telemetry.apiHealth.status === 'ok'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : telemetry.apiHealth.status === 'loading'
                    ? 'text-slate-400'
                    : 'text-red-600'
                }`}
              >
                {telemetry.apiHealth.status === 'ok'
                  ? `Healthy (${telemetry.apiHealth.latencyMs}ms)`
                  : telemetry.apiHealth.status === 'loading'
                  ? 'Checking...'
                  : 'Unavailable'}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between">
              <span className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                {bn ? 'SMS গেটওয়ে' : 'SMS Gateway'}
              </span>
              <span
                className={`font-black ${
                  smsView.tone === 'emerald'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : smsView.tone === 'amber'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-red-600'
                }`}
              >
                {smsView.primary}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between">
              <span className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                {bn ? 'পেমেন্ট ব্যালেন্স' : 'Payment Balance'}
              </span>
              <span className="font-black text-slate-600 dark:text-slate-300">
                {payView.balanceLabel}
              </span>
            </div>

            <div
              onClick={() => onNavigate('reports')}
              className="py-2 flex items-center justify-between cursor-pointer hover:text-red-600 transition"
            >
              <span className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <AlertOctagon className="w-3.5 h-3.5 text-slate-400" />
                {bn ? 'এবিউজ রিপোর্ট' : 'Abuse Reports'}
              </span>
              <span
                className={`font-black tabular-nums ${
                  chatReportsCount > 0 ? 'text-red-600' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {chatReportsCount}
              </span>
            </div>

            <div
              onClick={() => onNavigate('activities')}
              className="py-2 flex items-center justify-between cursor-pointer hover:text-red-600 transition"
            >
              <span className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <Activity className="w-3.5 h-3.5 text-slate-400" />
                {bn ? 'সাম্প্রতিক লগ' : 'Activity Logs'}
              </span>
              <span className="font-black text-slate-800 dark:text-slate-200 tabular-nums">
                {activityLogs.length > 0
                  ? `${activityLogs.length} ${bn ? 'টি' : 'events'}`
                  : bn
                  ? '০ টি'
                  : '0 events'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 6. Quick Command Actions Bar (Real 1-click Admin Shortcuts across 6 Logical Groups) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
            {bn ? 'দ্রুত অ্যাকশন (Quick Actions)' : 'Quick Actions'}
          </h3>
          <span className="text-[11px] font-semibold text-slate-400">
            {bn ? `${ADMIN_LOGICAL_GROUPS.length}টি লজিক্যাল গ্রুপ` : `${ADMIN_LOGICAL_GROUPS.length} Logical Groups`}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {quickActions.map(qa => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.tab}
                type="button"
                onClick={() => onNavigate(qa.tab)}
                className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-red-500 hover:bg-red-50/40 dark:hover:bg-red-950/20 text-left transition cursor-pointer group"
              >
                <div className={`p-2 rounded-lg shrink-0 ${qa.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate group-hover:text-red-600">
                    {bn ? qa.labelBn : qa.labelEn}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate tabular-nums">
                    {bn ? qa.subBn : qa.subEn}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
