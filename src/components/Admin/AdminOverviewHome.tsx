import React, { useMemo } from 'react';
import {
  Activity,
  AlertOctagon,
  ArrowUpRight,
  BarChart3,
  CheckCircle,
  Clock,
  CreditCard,
  DollarSign,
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
import { Product, ActivityLog } from '../../types';
import { DailyAnalytics } from '../../context/MarketContext';
import { PaymentRecord } from '../../types/payment';
import { AdminEnterpriseTelemetry } from '../../hooks/useAdminEnterpriseTelemetry';
import { AdminNavItem, AdminTabType, ADMIN_LOGICAL_GROUPS } from './adminNavigationConfig';
import { WatermarkedImage } from '../Product/WatermarkedImage';
import { isProductPublicActive, isProductPending, isProductRejected, isProductSold } from '../../utils/productStatus';

interface AdminOverviewHomeProps {
  language: 'bn' | 'en';
  products: Product[];
  registeredUsersCount: number;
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
}

export const AdminOverviewHome: React.FC<AdminOverviewHomeProps> = ({
  language,
  products,
  registeredUsersCount,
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
}) => {
  const bn = language === 'bn';
  const locale = bn ? 'bn-BD' : 'en-US';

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
      .slice(0, 6);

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

  const chartDays = useMemo(() => {
    // Render real recorded dates chronologically (up to last 7 days)
    return [...dailyAnalytics].slice(0, 7).reverse();
  }, [dailyAnalytics]);

  const maxChartMetric = useMemo(() => {
    let maxVal = 1;
    for (const d of chartDays) {
      maxVal = Math.max(maxVal, d.visitors, d.productViews, d.phoneReveals + d.chatsStarted);
    }
    return maxVal;
  }, [chartDays]);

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
        detail: `${paymentGateway.configuredGateways.join(', ')} • ${
          bn ? 'মার্চেন্ট ওয়ালেট ব্যালেন্স API অনুপলব্ধ' : 'Merchant wallet balance API unsupported'
        }`,
      };
    }
    if (paymentGateway.status === 'sandbox_configured') {
      return {
        statusLabel: bn ? 'স্যান্ডবক্স কনফিগার্ড' : 'Sandbox Configured',
        balanceLabel: 'Unavailable',
        tone: 'amber' as const,
        detail: `${paymentGateway.configuredGateways.join(', ')} • ${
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
      labelBn: 'পেন্ডিং বিজ্ঞাপন দেখুন',
      labelEn: 'Review Pending Ads',
      subBn: `${adStats.pending} টি অপেক্ষমাণ`,
      subEn: `${adStats.pending} awaiting`,
      tab: 'pending',
      icon: Clock,
      accent: 'text-amber-600 bg-amber-50 dark:bg-amber-950/50',
    },
    {
      labelBn: 'পেমেন্ট যাচাই (TrxID)',
      labelEn: 'Verify Payments',
      subBn: `${paymentStats.pendingCount} টি পেন্ডিং`,
      subEn: `${paymentStats.pendingCount} pending`,
      tab: 'payment-verification',
      icon: CreditCard,
      accent: 'text-red-600 bg-red-50 dark:bg-red-950/50',
    },
    {
      labelBn: 'কাস্টমার ম্যানেজমেন্ট',
      labelEn: 'Customer Directory',
      subBn: `${registeredUsersCount} নিবন্ধিত`,
      subEn: `${registeredUsersCount} total`,
      tab: 'users',
      icon: Users,
      accent: 'text-navy-700 text-slate-700 bg-slate-100 dark:bg-slate-800',
    },
    {
      labelBn: 'SMS, পেমেন্ট ও FCM পুশ',
      labelEn: 'SMS, Payment & FCM Push',
      subBn: smsView.primary,
      subEn: smsView.primary,
      tab: 'gateways',
      icon: KeyRound,
      accent: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50',
    },
    {
      labelBn: 'উৎসব ও শুভেচ্ছা ব্যানার',
      labelEn: 'Festival Greetings',
      subBn: 'ইভেন্ট ও ব্যানার শিডিউল',
      subEn: 'Schedule banners',
      tab: 'festival',
      icon: Sparkles,
      accent: 'text-rose-600 bg-rose-50 dark:bg-rose-950/50',
    },
    {
      labelBn: 'মেইনটেন্যান্স সুইচ',
      labelEn: 'Site Switch Control',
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
      accent: 'text-slate-800 bg-slate-100 dark:bg-slate-800',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Overview Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {bn ? 'মার্কেটপ্লেস কমান্ড ওভারভিউ' : 'Marketplace Command Overview'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {bn
              ? '১০০% রিয়েল-টাইম ডেটাবেস ও লাইভ API ভিত্তিক মার্কেটপ্লেস পরিসংখ্যান (কোনো ডামি ডেটা নেই)'
              : 'Live marketplace telemetry sourced strictly from real database records, active sessions & verified gateway APIs'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => telemetry.refreshTelemetry()}
          disabled={telemetry.isRefreshing}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-red-500 text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-red-600 ${telemetry.isRefreshing ? 'animate-spin' : ''}`} />
          <span>{bn ? 'লাইভ API রিফ্রেশ' : 'Refresh Live APIs'}</span>
        </button>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {/* 1. Total / Live / Pending Ads */}
        <div
          onClick={() => onNavigate('all-ads')}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-red-400 transition cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {bn ? 'মোট বিজ্ঞাপন' : 'Total Ads'}
              </span>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                {adStats.total.toLocaleString(locale)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400">
              <Package className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-bold tabular-nums">
            <span className="text-emerald-600 dark:text-emerald-400">
              {bn ? `লাইভ: ${adStats.active}` : `Live: ${adStats.active}`}
            </span>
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

        {/* 2. Total Customers & Real-Time Online Customers */}
        <div
          onClick={() => onNavigate('users')}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-red-400 transition cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {bn ? 'মোট কাস্টমার' : 'Total Customers'}
              </span>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                {registeredUsersCount.toLocaleString(locale)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#0B1739] dark:text-slate-200">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-bold tabular-nums">
            {onlineSessionTelemetry.status === 'connected' ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {bn
                  ? `অনলাইন কাস্টমার: ${onlineSessionTelemetry.customerOnlineCount}`
                  : `Online Customers: ${onlineSessionTelemetry.customerOnlineCount}`}
              </span>
            ) : (
              <span className="text-slate-500 dark:text-slate-400">
                {bn ? 'অনলাইন: Unavailable' : 'Online: Unavailable'}
              </span>
            )}
            <span className="text-slate-400 text-[10px]">
              {onlineSessionTelemetry.status === 'connected'
                ? `${onlineSessionTelemetry.webOnlineCount}W/${onlineSessionTelemetry.androidOnlineCount}A`
                : 'Session'}
            </span>
          </div>
        </div>

        {/* 3. Verified Revenue & Payment Stats */}
        <div
          onClick={() => onNavigate('billing')}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-red-400 transition cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {bn ? 'ভেরিফাইড রেভিনিউ' : 'Verified Revenue'}
              </span>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                ৳{totalPromotionRevenue.toLocaleString(locale)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-bold tabular-nums">
            <span className="text-emerald-600 dark:text-emerald-400">
              {bn ? `পেইড: ${paymentStats.paidCount}` : `Paid: ${paymentStats.paidCount}`}
            </span>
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

        {/* 4. SMS Balance & Gateway */}
        <div
          onClick={() => onNavigate('gateways')}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-red-400 transition cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {bn ? 'SMS ব্যালেন্স (API)' : 'SMS Balance'}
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
            </div>
            <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-500 dark:text-slate-400 truncate font-medium" title={smsView.detail}>
              {smsView.detail}
            </span>
            <span className="font-black text-[10px] text-slate-600 dark:text-slate-300 shrink-0">
              {smsView.badge}
            </span>
          </div>
        </div>

        {/* 5. Payment Gateway Status & Balance */}
        <div
          onClick={() => onNavigate('gateways')}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-red-400 transition cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {bn ? 'পেমেন্ট গেটওয়ে ও ব্যালেন্স' : 'Payment Gateway'}
              </span>
              <div
                className={`text-lg font-black mt-1.5 truncate ${
                  payView.tone === 'emerald'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : payView.tone === 'amber'
                    ? 'text-amber-600 dark:text-amber-400'
                    : payView.tone === 'red'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {payView.statusLabel}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-500 dark:text-slate-400 font-medium truncate">
              {bn ? 'ওয়ালেট ব্যালেন্স:' : 'Wallet Balance:'}{' '}
              <strong className="text-slate-700 dark:text-slate-200">{payView.balanceLabel}</strong>
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
        </div>
      </div>

      {/* Quick Actions Strip */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
            {bn ? 'দ্রুত অ্যাকশন (Quick Actions)' : 'Quick Actions'}
          </h2>
          <span className="text-[11px] font-semibold text-slate-400">
            {bn ? `${ADMIN_LOGICAL_GROUPS.length}টি লজিক্যাল গ্রুপ সক্রিয়` : `${ADMIN_LOGICAL_GROUPS.length} Logical Groups`}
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

      {/* Analytics Charts Row (Strictly Real Data) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Real Date-Wise Traffic Chart + Table */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-red-600" />
                <span>{bn ? 'রিয়েল ট্রাফিক ও এনগেজমেন্ট চার্ট' : 'Real Traffic & Engagement Analytics'}</span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {bn
                  ? 'তারিখ ভিত্তিক প্রকৃত ভিজিটর, পণ্যের ভিউ, কল ও চ্যাট ডাটা'
                  : 'Recorded daily visitors, product impressions, phone reveals & chats'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[10px] font-bold">
              <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0B1739] dark:bg-sky-500" />
                {bn ? 'ভিজিটর' : 'Visitors'}
              </span>
              <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-xs bg-red-600" />
                {bn ? 'পণ্য ভিউ' : 'Views'}
              </span>
            </div>
          </div>

          {chartDays.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 font-semibold">
              {bn ? 'এখনো ট্রাফিক অ্যানালিটিক্স রেকর্ড হয়নি।' : 'No daily traffic recorded yet.'}
            </div>
          ) : (
            <>
              {/* Clean Responsive Bar Chart from Real dailyAnalytics */}
              <div className="h-44 flex items-end gap-3 pt-4 px-2 border-b border-slate-100 dark:border-slate-800">
                {chartDays.map(day => {
                  const visitorHeight = Math.max(8, Math.round((day.visitors / maxChartMetric) * 100));
                  const viewsHeight =
                    day.productViews > 0
                      ? Math.max(8, Math.round((day.productViews / maxChartMetric) * 100))
                      : 4;
                  return (
                    <div
                      key={day.date}
                      className="flex-1 flex flex-col items-center gap-1.5 min-w-0"
                    >
                      <div className="w-full h-32 flex items-end justify-center gap-1.5">
                        <div
                          className="w-4 sm:w-6 rounded-t-md bg-[#0B1739] dark:bg-sky-500 transition-all"
                          style={{ height: `${visitorHeight}%` }}
                          title={`${day.date}: ${day.visitors} visitors`}
                        />
                        <div
                          className="w-4 sm:w-6 rounded-t-md bg-red-600 transition-all"
                          style={{ height: `${viewsHeight}%` }}
                          title={`${day.date}: ${day.productViews} product views`}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate max-w-full tabular-nums">
                        {bn ? day.dateFormattedBn : day.dateFormattedEn}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Compact Tabular Readout */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      <th className="py-2 pr-3">{bn ? 'তারিখ' : 'Date'}</th>
                      <th className="py-2 px-2 text-center">{bn ? 'ভিজিটর' : 'Visitors'}</th>
                      <th className="py-2 px-2 text-center">{bn ? 'ভিউ' : 'Views'}</th>
                      <th className="py-2 px-2 text-center">{bn ? 'ফোন কল' : 'Calls'}</th>
                      <th className="py-2 pl-2 text-right">{bn ? 'চ্যাট' : 'Chats'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {dailyAnalytics.slice(0, 5).map((d, idx) => (
                      <tr key={d.date} className={idx === 0 ? 'font-bold bg-slate-50/70 dark:bg-slate-800/40' : ''}>
                        <td className="py-2 pr-3 text-slate-800 dark:text-slate-200">
                          {bn ? d.dateFormattedBn : d.dateFormattedEn}
                        </td>
                        <td className="py-2 px-2 text-center text-slate-700 dark:text-slate-300">
                          {d.visitors.toLocaleString(locale)}
                        </td>
                        <td className="py-2 px-2 text-center text-red-600 dark:text-red-400 font-bold">
                          {d.productViews.toLocaleString(locale)}
                        </td>
                        <td className="py-2 px-2 text-center text-slate-700 dark:text-slate-300">
                          {d.phoneReveals.toLocaleString(locale)}
                        </td>
                        <td className="py-2 pl-2 text-right text-emerald-600 dark:text-emerald-400 font-bold">
                          {d.chatsStarted.toLocaleString(locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Right: Ad Status & Top Categories Breakdown */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-red-600" />
                <span>{bn ? 'বিজ্ঞাপন ও ক্যাটাগরি পরিসংখ্যান' : 'Listing Status & Category Mix'}</span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {bn ? 'প্রকৃত ক্যাটালগ ডেটা অনুযায়ী বিভাজন' : 'Live distribution from active catalog database'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('all-ads')}
              className="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
            >
              {bn ? 'সব দেখুন ➔' : 'Manage ➔'}
            </button>
          </div>

          {/* Status Ratio Grid */}
          <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50">
              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase">
                {bn ? 'লাইভ বিজ্ঞাপন' : 'Live Ads'}
              </span>
              <div className="text-lg font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                {adStats.active.toLocaleString(locale)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50">
              <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase">
                {bn ? 'পেন্ডিং রিভিউ' : 'Pending Review'}
              </span>
              <div className="text-lg font-black text-amber-700 dark:text-amber-300 mt-0.5">
                {adStats.pending.toLocaleString(locale)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-red-50/70 dark:bg-red-950/30 border border-red-200/70 dark:border-red-900/50">
              <span className="text-[10px] font-bold text-red-700 dark:text-red-300 uppercase">
                {bn ? 'প্রত্যাখ্যাত' : 'Rejected'}
              </span>
              <div className="text-lg font-black text-red-700 dark:text-red-300 mt-0.5">
                {adStats.rejected.toLocaleString(locale)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase">
                {bn ? 'বিক্রি / মেয়াদোত্তীর্ণ' : 'Sold / Expired'}
              </span>
              <div className="text-lg font-black text-slate-800 dark:text-white mt-0.5">
                {adStats.sold.toLocaleString(locale)}
              </div>
            </div>
          </div>

          {/* Top Categories Horizontal Bars */}
          <div className="space-y-2.5 pt-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
              {bn ? 'শীর্ষ ক্যাটাগরি (বিজ্ঞাপন সংখ্যা)' : 'Top Categories by Listings'}
            </span>
            {adStats.topCategories.length === 0 ? (
              <p className="text-xs text-slate-400">{bn ? 'কোনো বিজ্ঞাপন নেই' : 'No listings yet'}</p>
            ) : (
              adStats.topCategories.map(([cat, count]) => {
                const pct = adStats.total > 0 ? Math.max(4, Math.round((count / adStats.total) * 100)) : 0;
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                      <span className="text-slate-700 dark:text-slate-200 truncate pr-2">{cat}</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-red-600"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Pending Ads Quick Queue (only when pending > 0) */}
      {pendingAds.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-300 dark:border-amber-800 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-500" />
              <span>{bn ? `পেন্ডিং বিজ্ঞাপন দ্রুত মডারেশন (${pendingAds.length})` : `Pending Ads Queue (${pendingAds.length})`}</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('pending')}
              className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
            >
              {bn ? 'সম্পূর্ণ কিউ দেখুন ➔' : 'Open Full Queue ➔'}
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingAds.slice(0, 3).map(ad => {
              const adImg =
                Array.isArray(ad.images) && ad.images.length > 0 && ad.images[0]
                  ? ad.images[0]
                  : (ad as any).image || 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?auto=format&fit=crop&w=400&q=80';
              const adPrice = typeof ad.price === 'number' ? ad.price.toLocaleString(locale) : ad.price || '0';
              return (
                <div key={ad.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <WatermarkedImage
                      src={adImg}
                      alt=""
                      watermarkSize="sm"
                      className="w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{ad.title || 'Untitled'}</div>
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        ৳{adPrice} • {ad.seller?.name}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onApproveAd(ad.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>{bn ? 'এপ্রুভ' : 'Approve'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRejectAd(ad)}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>{bn ? 'রিজেক্ট' : 'Reject'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAd(ad)}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{bn ? 'মুছুন' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent Activities & Real System Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Activities */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-red-600" />
              <span>{bn ? 'সাম্প্রতিক কার্যক্রম (Recent Activities)' : 'Recent Activities'}</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('activities')}
              className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
            >
              {bn ? 'সব লগ দেখুন ➔' : 'View All Logs ➔'}
            </button>
          </div>

          {activityLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 font-semibold">
              {bn ? 'এখনো কোনো রিয়েল অ্যাক্টিভিটি রেকর্ড হয়নি।' : 'No user or admin activity recorded yet.'}
            </div>
          ) : (
            <div className="space-y-2">
              {activityLogs.slice(0, 6).map(log => {
                const userDisplay = log.user || log.userName || 'User';
                const targetDisplay = log.target || log.adTitle || 'Item';
                return (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      <div className="truncate">
                        <strong className="text-slate-900 dark:text-white">{userDisplay}:</strong>{' '}
                        <span className="text-slate-600 dark:text-slate-300">{log.action}</span>{' '}
                        <span className="font-bold text-red-600 dark:text-red-400">"{targetDisplay}"</span>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
                      {log.timestamp}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Real System Health & Gateway Diagnostics */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-red-600" />
              <span>{bn ? 'সিস্টেম হেলথ ও সংযোগ (System Health)' : 'System Health & Connections'}</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
            >
              {bn ? 'ডিটেইলস ➔' : 'Diagnostics ➔'}
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            {/* API Server Health */}
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-slate-500" />
                {bn ? 'ব্যাকএন্ড API সার্ভার' : 'Backend API Server'}
              </span>
              <span
                className={`font-black tabular-nums ${
                  telemetry.apiHealth.status === 'ok'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : telemetry.apiHealth.status === 'loading'
                    ? 'text-slate-500'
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

            {/* Real-Time Session Presence */}
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-500" />
                {bn ? 'রিয়েল-টাইম সেশন ট্র্যাকার' : 'Real-Time Session Tracker'}
              </span>
              <span
                className={`font-black tabular-nums ${
                  onlineSessionTelemetry.status === 'connected'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600'
                }`}
              >
                {onlineSessionTelemetry.status === 'connected'
                  ? `${onlineSessionTelemetry.totalOnlineCount} Active (${onlineSessionTelemetry.customerOnlineCount} Customers)`
                  : 'Unavailable'}
              </span>
            </div>

            {/* SMS Gateway Status */}
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-slate-500" />
                {bn ? 'SMS OTP গেটওয়ে' : 'SMS OTP Gateway'}
              </span>
              <span
                className={`font-black ${
                  smsView.tone === 'emerald'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : smsView.tone === 'amber'
                    ? 'text-amber-600'
                    : 'text-red-600'
                }`}
              >
                {smsView.primary}
              </span>
            </div>

            {/* Payment Gateway Status */}
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-slate-500" />
                {bn ? 'পেমেন্ট গেটওয়ে API' : 'Payment Gateway API'}
              </span>
              <span
                className={`font-black ${
                  payView.tone === 'emerald'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : payView.tone === 'amber'
                    ? 'text-amber-600'
                    : 'text-red-600'
                }`}
              >
                {payView.statusLabel}
              </span>
            </div>

            {/* Abuse Reports Alert */}
            <div
              onClick={() => onNavigate('reports')}
              className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                <AlertOctagon className="w-4 h-4 text-slate-500" />
                {bn ? 'অমীমাংসিত এবিউজ রিপোর্ট' : 'Open Abuse Reports'}
              </span>
              <span
                className={`font-black tabular-nums ${
                  chatReportsCount > 0 ? 'text-red-600' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {chatReportsCount}
              </span>
            </div>

            {/* Website Switch Mode */}
            <div
              onClick={() => onNavigate('maintenance')}
              className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                <Power className="w-4 h-4 text-slate-500" />
                {bn ? 'সাইট অপারেশনাল মোড' : 'Site Operational Mode'}
              </span>
              <span
                className={`font-black ${
                  siteMaintenance.isMasterLockdown
                    ? 'text-red-600'
                    : siteMaintenance.isMaintenance
                    ? 'text-amber-600'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {siteMaintenance.isMasterLockdown
                  ? 'Master Lockdown'
                  : siteMaintenance.isMaintenance
                  ? 'Maintenance'
                  : 'Live & Public'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
