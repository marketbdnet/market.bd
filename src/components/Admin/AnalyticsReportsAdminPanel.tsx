import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  Printer,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { useAdminEnterpriseTelemetry } from '../../hooks/useAdminEnterpriseTelemetry';
import { PaymentRecord } from '../../types/payment';
import { fetchAllPayments } from '../../services/paymentService';
import { fetchNotificationDeliveryLogs } from '../../services/smsService';
import { getAdminAuthToken } from '../../utils/adminAuth';
import {
  fetchAllBannerAnalytics,
  subscribePublicBanners,
} from '../../services/bannerAdService';
import { BannerAdItem, BannerDailyStat } from '../../types/bannerAd';
import {
  generateDhakaReport,
  getDhakaNowParts,
  NotificationDeliveryRecord,
  ReportFilterCriteria,
  ReportPeriodMode,
  SupportTicketSummaryRecord,
} from '../../utils/dhakaReportsEngine';
import {
  exportReportToCsv,
  exportReportToExcel,
  triggerPrintOrPdfReport,
} from '../../utils/reportExportUtils';
import { CATEGORIES } from '../../data/categoriesData';
import { BANGLADESH_DIVISIONS } from '../../data/bangladeshData';

export const AnalyticsReportsAdminPanel: React.FC = () => {
  const {
    language,
    products,
    registeredUsers,
    activityLogs,
    chatReports,
    dailyAnalytics,
    refreshSiteTrafficSummary,
    onlineSessionTelemetry,
    siteMaintenance,
  } = useMarket();
  const bn = language === 'bn';
  const telemetry = useAdminEnterpriseTelemetry(true);

  const initialDhaka = useMemo(() => getDhakaNowParts(), []);
  const [filter, setFilter] = useState<ReportFilterCriteria>({
    period: 'monthly',
    dailyDate: initialDhaka.date,
    monthlyMonth: initialDhaka.month,
    yearlyYear: initialDhaka.year,
    customStartDate: `${initialDhaka.month}-01`,
    customEndDate: initialDhaka.date,
    categoryFilter: 'all',
    divisionFilter: 'all',
    statusFilter: 'all',
  });

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [notificationLogs, setNotificationLogs] = useState<NotificationDeliveryRecord[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicketSummaryRecord[]>([]);
  const [banners, setBanners] = useState<BannerAdItem[]>([]);
  const [bannerStats, setBannerStats] = useState<BannerDailyStat[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadAllLiveSources = async () => {
    setIsLoading(true);
    try {
      const token = getAdminAuthToken();
      const [payRes, logRes, ticketRes, banStatRes] = await Promise.all([
        fetchAllPayments().catch(() => [] as PaymentRecord[]),
        fetchNotificationDeliveryLogs(200).catch(() => ({ ok: false, logs: [] })),
        fetch('/api/support-tickets', {
          cache: 'no-store',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
          .then(r => r.json())
          .catch(() => ({ tickets: [] })),
        fetchAllBannerAnalytics().catch(() => [] as BannerDailyStat[]),
        refreshSiteTrafficSummary().catch(() => {}),
      ]);

      setPayments(Array.isArray(payRes) ? payRes : []);
      setNotificationLogs(Array.isArray(logRes?.logs) ? logRes.logs : []);
      setSupportTickets(Array.isArray(ticketRes?.tickets) ? ticketRes.tickets : []);
      setBannerStats(Array.isArray(banStatRes) ? banStatRes : []);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const unsubBanners = subscribePublicBanners(payload => {
      setBanners(payload.banners || []);
    });
    loadAllLiveSources();
    return () => unsubBanners();
  }, []);

  const report = useMemo(
    () =>
      generateDhakaReport({
        filter,
        products,
        registeredUsers,
        payments,
        activityLogs,
        chatReports,
        dailyAnalytics,
        notificationLogs,
        supportTickets,
        banners,
        bannerStats,
        telemetry,
        onlineSessionTelemetry,
        siteMaintenance,
      }),
    [
      filter,
      products,
      registeredUsers,
      payments,
      activityLogs,
      chatReports,
      dailyAnalytics,
      notificationLogs,
      supportTickets,
      banners,
      bannerStats,
      telemetry,
      onlineSessionTelemetry,
      siteMaintenance,
    ]
  );

  const naBadge = (
    <span className="inline-block px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[11px] font-bold">
      Data Not Available
    </span>
  );

  return (
    <div className="space-y-6">
      {/* Control & Export Header (Hidden in @media print) */}
      <div className="print:hidden bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[11px] font-black px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                Asia/Dhaka Timezone • 100% Real Data
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-1">
              {bn ? 'সম্পূর্ণ রিপোর্ট ও অ্যানালিটিক্স সেন্টার' : 'Enterprise Reports & Analytics Center'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {bn
                ? 'দৈনিক, মাসিক, বাৎসরিক ও কাস্টম তারিখের বাস্তব ডাটা বিশ্লেষণ এবং Print / PDF / Excel (.xlsx) / CSV এক্সপোর্ট।'
                : 'Real production metrics across Daily, Monthly, Yearly & Custom periods with Print, PDF, Excel (.xlsx) & CSV exports.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadAllLiveSources}
              disabled={isLoading}
              className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>{bn ? 'ডাটা রিফ্রেশ' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={triggerPrintOrPdfReport}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{bn ? 'প্রিন্ট / PDF সেভ' : 'Print / Save PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => exportReportToExcel(report, language)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{bn ? 'Excel (.xlsx)' : 'Export Excel (.xlsx)'}</span>
            </button>
            <button
              type="button"
              onClick={() => exportReportToCsv(report)}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* Period & Filter Controls */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              {bn ? 'রিপোর্ট পিরিয়ড (Asia/Dhaka)' : 'Report Period (Asia/Dhaka)'}
            </label>
            <div className="grid grid-cols-4 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {([
                { id: 'daily', bn: 'দৈনিক', en: 'Daily' },
                { id: 'monthly', bn: 'মাসিক', en: 'Monthly' },
                { id: 'yearly', bn: 'বাৎসরিক', en: 'Yearly' },
                { id: 'custom', bn: 'কাস্টম', en: 'Custom' },
              ] as { id: ReportPeriodMode; bn: string; en: string }[]).map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setFilter(prev => ({ ...prev, period: p.id }))}
                  className={`py-1.5 rounded-lg text-xs font-black cursor-pointer transition ${
                    filter.period === p.id
                      ? 'bg-[#FF0000] text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {bn ? p.bn : p.en}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-3">
            {filter.period === 'daily' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  {bn ? 'তারিখ নির্বাচন করুন' : 'Select Date'}
                </label>
                <input
                  type="date"
                  value={filter.dailyDate}
                  onChange={e => setFilter(prev => ({ ...prev, dailyDate: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                />
              </div>
            )}
            {filter.period === 'monthly' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  {bn ? 'মাস নির্বাচন করুন' : 'Select Month'}
                </label>
                <input
                  type="month"
                  value={filter.monthlyMonth}
                  onChange={e => setFilter(prev => ({ ...prev, monthlyMonth: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                />
              </div>
            )}
            {filter.period === 'yearly' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  {bn ? 'বছর নির্বাচন করুন' : 'Select Year'}
                </label>
                <select
                  value={filter.yearlyYear}
                  onChange={e => setFilter(prev => ({ ...prev, yearlyYear: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  {[2024, 2025, 2026, 2027].map(y => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {filter.period === 'custom' && (
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">From</label>
                  <input
                    type="date"
                    value={filter.customStartDate}
                    onChange={e => setFilter(prev => ({ ...prev, customStartDate: e.target.value }))}
                    className="w-full px-2 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">To</label>
                  <input
                    type="date"
                    value={filter.customEndDate}
                    onChange={e => setFilter(prev => ({ ...prev, customEndDate: e.target.value }))}
                    className="w-full px-2 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              {bn ? 'ক্যাটাগরি ফিল্টার' : 'Category'}
            </label>
            <select
              value={filter.categoryFilter}
              onChange={e => setFilter(prev => ({ ...prev, categoryFilter: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
            >
              <option value="all">{bn ? 'সকল ক্যাটাগরি' : 'All Categories'}</option>
              {CATEGORIES.map(c => (
                <option key={c.id} value={c.id}>
                  {bn ? c.nameBn : (c.nameEn || c.name || c.id)}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              {bn ? 'বিভাগ (Division)' : 'Division'}
            </label>
            <select
              value={filter.divisionFilter}
              onChange={e => setFilter(prev => ({ ...prev, divisionFilter: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
            >
              <option value="all">{bn ? 'সারা বাংলাদেশ' : 'All Divisions'}</option>
              {BANGLADESH_DIVISIONS.map(d => (
                <option key={d.id} value={d.nameEn}>
                  {bn ? d.nameBn : d.nameEn}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* PRINTABLE REPORT DOCUMENT */}
      <div id="marketbd-printable-report" className="space-y-6">
        {/* Printable Header Banner */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-black text-slate-900 dark:text-white">
              <span className="text-[#FF0000]">MarketBD.Net</span> — {report.periodLabel}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {bn ? 'সময়সীমা:' : 'Period Range:'} <strong>{report.rangeStartDate}</strong> →{' '}
              <strong>{report.rangeEndDate}</strong> • {bn ? 'তৈরির সময়:' : 'Generated:'}{' '}
              {report.generatedAtDhakaLabel}
            </p>
          </div>
          <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 self-start sm:self-auto">
            {bn ? 'ভেরিফাইড ডাটাবেস রিপোর্ট' : 'Verified Live Data Only'}
          </span>
        </div>

        {/* 1. Executive Summary KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            {
              label: bn ? 'ওয়েবসাইট ভিজিটর' : 'Website Visitors',
              val: report.trafficReport.totalVisitorsInPeriod.toLocaleString(),
              sub: `${report.trafficReport.webVisitorsInPeriod} Web • ${report.trafficReport.androidAppVisitorsInPeriod} App`,
            },
            {
              label: bn ? 'অ্যাপ ডাউনলোড' : 'App Downloads',
              val: report.trafficReport.totalAppDownloadsInPeriod.toLocaleString(),
              sub: `APK: ${report.trafficReport.apkDownloadsInPeriod} • iOS: ${report.trafficReport.iosDownloadsInPeriod}`,
            },
            {
              label: bn ? 'সময়সীমায় মোট বিজ্ঞাপন' : 'Ads Posted (Period)',
              val: report.executive.totalAdsInPeriod.toLocaleString(),
              sub: `Active: ${report.executive.activeAdsInPeriod} • Sold: ${report.executive.soldAdsInPeriod}`,
            },
            {
              label: bn ? 'ভেরিফাইড রেভিনিউ' : 'Verified Revenue',
              val: `৳${report.executive.verifiedRevenueInPeriod.toLocaleString()}`,
              sub: `${report.executive.paidTransactionsCount} Paid • ${report.executive.pendingPaymentsCount} Pending`,
            },
            {
              label: bn ? 'ব্যানার ভিউ ও ক্লিক' : 'Banner Views & Clicks',
              val: report.executive.bannerViewsInPeriod.toLocaleString(),
              sub: `${report.executive.bannerClicksInPeriod} Clicks • ${report.executive.bannerCtrPercent}% CTR`,
            },
            {
              label: bn ? 'নতুন কাস্টমার ও সাপোর্ট' : 'New Users & Tickets',
              val: report.executive.newUsersInPeriod.toLocaleString(),
              sub: `${report.executive.supportTicketsInPeriod} Tickets • ${report.executive.smsEmailDeliveriesInPeriod} Alerts`,
            },
          ].map((k, idx) => (
            <div
              key={idx}
              className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-2xs"
            >
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{k.label}</p>
              <p className="text-xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                {k.val}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{k.sub}</p>
            </div>
          ))}
        </div>

        {/* 1B. Daily Website Visits & App Downloads Log Table */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-emerald-600" />
              <span>
                {bn
                  ? '১. ওয়েবসাইট ভিজিট ও অ্যাপ ডাউনলোড রিপোর্ট (তারিখ অনুযায়ী)'
                  : '1. Website Visits & App Downloads (By Date)'}
              </span>
            </h4>
            <div className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
              {bn
                ? `মোট পেইজ হিট: ${report.trafficReport.totalPageHitsInPeriod.toLocaleString()}`
                : `Total Page Hits: ${report.trafficReport.totalPageHitsInPeriod.toLocaleString()}`}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase text-[10px]">
                  <th className="py-2 pr-3">Date (Dhaka)</th>
                  <th className="py-2 px-3">Visitors</th>
                  <th className="py-2 px-3">Web / App</th>
                  <th className="py-2 px-3">Page Hits</th>
                  <th className="py-2 px-3">Android APK</th>
                  <th className="py-2 px-3">iPhone / iOS</th>
                  <th className="py-2 pl-3">Ad Views</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.trafficReport.dailyRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-4 text-center text-slate-400">
                      {bn
                        ? 'এই সময়সীমায় এখনো কোনো ভিজিট বা অ্যাপ ডাউনলোড রেকর্ড হয়নি।'
                        : 'No website visits or app downloads recorded in selected period.'}
                    </td>
                  </tr>
                ) : (
                  report.trafficReport.dailyRows.map(row => (
                    <tr key={row.date}>
                      <td className="py-2 pr-3 font-bold text-slate-900 dark:text-white tabular-nums">{row.date}</td>
                      <td className="py-2 px-3 font-black tabular-nums">{row.visitors.toLocaleString()}</td>
                      <td className="py-2 px-3 tabular-nums">
                        {row.webVisitors.toLocaleString()} / {row.androidAppVisitors.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 tabular-nums">{row.pageHits.toLocaleString()}</td>
                      <td className="py-2 px-3 font-bold text-emerald-600 tabular-nums">
                        {row.apkDownloads.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 font-bold text-sky-600 tabular-nums">
                        {row.iosDownloads.toLocaleString()}
                      </td>
                      <td className="py-2 pl-3 tabular-nums">{row.productViews.toLocaleString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 2. Ads & Category Breakdown */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
          <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#FF0000]" />
            <span>
              {bn
                ? `২. বিজ্ঞাপন ও ক্যাটাগরি রিপোর্ট (মোট ম্যাচ: ${report.adsReport.totalInPeriod})`
                : `2. Ads & Category Performance (In Period: ${report.adsReport.totalInPeriod})`}
            </span>
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase text-[10px]">
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 px-3">Total Ads</th>
                  <th className="py-2 px-3">Active</th>
                  <th className="py-2 px-3">Pending</th>
                  <th className="py-2 px-3">Sold</th>
                  <th className="py-2 pl-3">Views</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.adsReport.categories.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-slate-400">
                      {bn ? 'এই সময়সীমায় কোনো বিজ্ঞাপন পাওয়া যায়নি।' : 'No ads found in selected date range.'}
                    </td>
                  </tr>
                ) : (
                  report.adsReport.categories.map(row => (
                    <tr key={row.category}>
                      <td className="py-2 pr-3 font-bold text-slate-900 dark:text-white">{row.category}</td>
                      <td className="py-2 px-3 tabular-nums">{row.totalAds}</td>
                      <td className="py-2 px-3 tabular-nums text-emerald-600 font-bold">{row.activeAds}</td>
                      <td className="py-2 px-3 tabular-nums text-amber-600">{row.pendingAds}</td>
                      <td className="py-2 px-3 tabular-nums">{row.soldAds}</td>
                      <td className="py-2 pl-3 tabular-nums">{row.totalViews.toLocaleString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 3. Verified Revenue & Payment Ledger */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <span>
                {bn ? '৩. ভেরিফাইড রেভিনিউ ও পেমেন্ট রিপোর্ট' : '3. Verified Revenue & Payment Ledger'}
              </span>
            </h4>
            <div className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-3">
              <span>
                Verified Paid: <strong className="text-emerald-600">৳{report.revenueReport.verifiedTotalAmount.toLocaleString()}</strong>
              </span>
              <span>
                Membership Ledger: {naBadge}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase text-[10px]">
                  <th className="py-2 pr-3">Method</th>
                  <th className="py-2 px-3">Paid Count</th>
                  <th className="py-2 px-3">Verified Amount (BDT)</th>
                  <th className="py-2 px-3">Pending</th>
                  <th className="py-2 pl-3">Rejected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.revenueReport.methods.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-slate-400">
                      {bn ? 'এই সময়সীমায় কোনো ভেরিফাইড পেমেন্ট রেকর্ড নেই।' : 'No payment records in selected date range.'}
                    </td>
                  </tr>
                ) : (
                  report.revenueReport.methods.map(m => (
                    <tr key={m.method}>
                      <td className="py-2 pr-3 font-black">{m.method}</td>
                      <td className="py-2 px-3 tabular-nums">{m.paidCount}</td>
                      <td className="py-2 px-3 tabular-nums font-bold text-emerald-600">
                        ৳{m.paidAmount.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 tabular-nums text-amber-600">{m.pendingCount}</td>
                      <td className="py-2 pl-3 tabular-nums text-red-600">{m.rejectedCount}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 4. Homepage Banner Ad Performance */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
          <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-red-600" />
            <span>
              {bn ? '৪. ব্যানার অ্যাড ইমপ্রেশন ও ক্লিক রিপোর্ট' : '4. Homepage Banner Ad Performance Report'}
            </span>
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase text-[10px]">
                  <th className="py-2 pr-3">Banner</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Views</th>
                  <th className="py-2 px-3">Unique</th>
                  <th className="py-2 px-3">Clicks</th>
                  <th className="py-2 px-3">CTR</th>
                  <th className="py-2 pl-3">Web / Android</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.bannerPerformanceReport.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-4 text-center text-slate-400">
                      {bn ? 'এখনো কোনো ব্যানার যুক্ত করা হয়নি।' : 'No banner ads configured yet.'}
                    </td>
                  </tr>
                ) : (
                  report.bannerPerformanceReport.rows.map(b => (
                    <tr key={b.bannerId}>
                      <td className="py-2 pr-3 font-bold text-slate-900 dark:text-white">{b.title}</td>
                      <td className="py-2 px-3 uppercase">{b.mediaType}</td>
                      <td className="py-2 px-3 tabular-nums">{b.views.toLocaleString()}</td>
                      <td className="py-2 px-3 tabular-nums">{b.uniqueViews.toLocaleString()}</td>
                      <td className="py-2 px-3 tabular-nums font-bold text-emerald-600">{b.clicks.toLocaleString()}</td>
                      <td className="py-2 px-3 tabular-nums">{b.ctrPercent}%</td>
                      <td className="py-2 pl-3 tabular-nums">
                        {b.webViews} / {b.androidViews}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 5–9 Grid: Users, Support/AI, SMS/Email Delivery, Security & System Health */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-600" />
              <span>{bn ? '৫. কাস্টমার ও মেম্বারশিপ রিপোর্ট' : '5. Users & Membership Telemetry'}</span>
            </h4>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Total Registered Users</span>
              <strong>{report.usersReport.totalRegisteredAllTime.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>New Users (Selected Period)</span>
              <strong>{report.usersReport.newUsersInPeriod.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Verified / Blocked Accounts</span>
              <strong>
                {report.usersReport.verifiedUsersCount} / {report.usersReport.blockedUsersCount}
              </strong>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Period Web vs Android App Visits</span>
              <strong>{report.usersReport.historicalDailyWebVsAndroidTraffic}</strong>
            </div>
            <div className="flex justify-between py-1">
              <span>Shop Membership Packages Ledger</span>
              {naBadge}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-600" />
              <span>{bn ? '৬. সাপোর্ট, AI ও SMS/Email ডেলিভারি' : '6. Support, AI & SMS/Email Delivery'}</span>
            </h4>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Support Tickets (Period)</span>
              <strong>
                {report.supportAiReport.totalTicketsInPeriod} (Resolved:{' '}
                {report.supportAiReport.byStatus.resolved})
              </strong>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>AI Assistant General Queries</span>
              {naBadge}
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>SMS Delivered / Failed</span>
              <strong>
                {report.deliveryReport.smsSent} / {report.deliveryReport.smsFailed}
              </strong>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Email Delivered / Failed</span>
              <strong>
                {report.deliveryReport.emailSent} / {report.deliveryReport.emailFailed}
              </strong>
            </div>
            <div className="flex justify-between py-1">
              <span>Live SMS Balance ({report.deliveryReport.smsProviderName})</span>
              {report.deliveryReport.liveSmsBalance !== null ? (
                <strong className="text-emerald-600">{report.deliveryReport.liveSmsBalance}</strong>
              ) : (
                naBadge
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              <span>{bn ? '৭. মডারেশন ও সিকিউরিটি অডিট' : '7. Moderation & Security Audit'}</span>
            </h4>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Abuse & Fraud Reports</span>
              <strong>{report.securityAuditReport.abuseReportsTotal}</strong>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Activity Events in Period</span>
              <strong>{report.securityAuditReport.activitiesInPeriod}</strong>
            </div>
            <div className="flex justify-between py-1">
              <span>Site Maintenance / Lockdown</span>
              <strong>
                {report.systemHealthReport.maintenanceMode ? 'MAINTENANCE' : 'LIVE'} /{' '}
                {report.systemHealthReport.masterLockdown ? 'LOCKED' : 'OPEN'}
              </strong>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-600" />
              <span>{bn ? '৮. সিস্টেম হেলথ ও লাইভ সেশন' : '8. System Health & Live Traffic'}</span>
            </h4>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>API Status & Latency</span>
              <strong>
                {report.systemHealthReport.apiStatus.toUpperCase()}
                {report.systemHealthReport.apiLatencyMs
                  ? ` (${report.systemHealthReport.apiLatencyMs} ms)`
                  : ''}
              </strong>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Configured Gateways</span>
              <strong>
                {report.systemHealthReport.configuredGateways.join(', ') || 'None Connected'}
              </strong>
            </div>
            <div className="flex justify-between py-1">
              <span>Live Online Users (Web / Android)</span>
              {report.executive.liveOnlineWebUsers !== null ? (
                <strong className="text-emerald-600">
                  {report.executive.liveOnlineWebUsers} Web • {report.executive.liveOnlineAndroidUsers} Android
                </strong>
              ) : (
                naBadge
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
