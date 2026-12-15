import * as XLSX from 'xlsx';
import { GeneratedDhakaReport } from './dhakaReportsEngine';
import { getDhakaDateKey } from '../services/bannerAdService';

function buildSafeFilename(ext: 'xlsx' | 'csv', periodLabel: string): string {
  const cleanLabel = periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  const dhakaDate = getDhakaDateKey();
  return `MarketBD_Report_${cleanLabel}_${dhakaDate}.${ext}`;
}

export function exportReportToExcel(report: GeneratedDhakaReport, language: 'bn' | 'en'): void {
  const wb = XLSX.utils.book_new();
  const na = 'Data Not Available';

  // Sheet 1: Executive Summary
  const execRows = [
    ['MarketBD.Net Enterprise Report', report.periodLabel],
    ['Generated At', report.generatedAtDhakaLabel],
    ['Date Range (Asia/Dhaka)', `${report.rangeStartDate} to ${report.rangeEndDate}`],
    ['Language Mode', language.toUpperCase()],
    [],
    ['Metric', 'Value'],
    ['Total Ads in Period', report.executive.totalAdsInPeriod],
    ['Active Ads in Period', report.executive.activeAdsInPeriod],
    ['Pending Ads in Period', report.executive.pendingAdsInPeriod],
    ['Rejected Ads in Period', report.executive.rejectedAdsInPeriod],
    ['Sold Ads in Period', report.executive.soldAdsInPeriod],
    ['New Registered Users in Period', report.executive.newUsersInPeriod],
    ['Verified Deposits Revenue (BDT)', report.executive.verifiedRevenueInPeriod],
    ['Verified Paid Transactions', report.executive.paidTransactionsCount],
    ['Pending Verification Payments', report.executive.pendingPaymentsCount],
    ['Membership Revenue (BDT)', report.revenueReport.membershipRevenue ?? na],
    ['Banner Views in Period', report.executive.bannerViewsInPeriod],
    ['Banner Unique Views in Period', report.executive.bannerUniqueViewsInPeriod],
    ['Banner Clicks in Period', report.executive.bannerClicksInPeriod],
    ['Banner CTR (%)', report.executive.bannerCtrPercent],
    ['Support Tickets in Period', report.executive.supportTicketsInPeriod],
    ['AI General Search Query Count', report.supportAiReport.aiGeneralSearchQueryCount ?? na],
    ['Customer Satisfaction Score', report.supportAiReport.customerSatisfactionScore ?? na],
    ['SMS/Email Delivery Logs in Period', report.executive.smsEmailDeliveriesInPeriod],
    ['Abuse & Fraud Reports (Total)', report.executive.abuseReportsCount],
    ['Live Web Online Users', report.executive.liveOnlineWebUsers ?? na],
    ['Live Android Online Users', report.executive.liveOnlineAndroidUsers ?? na],
    ['Website Visitors in Period', report.trafficReport.totalVisitorsInPeriod],
    ['Page Hits in Period', report.trafficReport.totalPageHitsInPeriod],
    ['App Downloads in Period (APK + iOS)', report.trafficReport.totalAppDownloadsInPeriod],
    ['Android APK Downloads in Period', report.trafficReport.apkDownloadsInPeriod],
    ['iOS App Downloads in Period', report.trafficReport.iosDownloadsInPeriod],
  ];
  const wsExec = XLSX.utils.aoa_to_sheet(execRows);
  wsExec['!cols'] = [{ wch: 36 }, { wch: 32 }];
  XLSX.utils.book_append_sheet(wb, wsExec, 'Executive Summary');

  // Sheet 2: Ads & Categories
  const catHeader = ['Category', 'Total Ads', 'Active', 'Pending', 'Sold', 'Total Views'];
  const catRows = report.adsReport.categories.map(c => [
    c.category,
    c.totalAds,
    c.activeAds,
    c.pendingAds,
    c.soldAds,
    c.totalViews,
  ]);
  const wsAds = XLSX.utils.aoa_to_sheet([
    ['Ads & Category Breakdown', report.periodLabel],
    [],
    catHeader,
    ...(catRows.length > 0 ? catRows : [['No ads in selected range', 0, 0, 0, 0, 0]]),
  ]);
  wsAds['!cols'] = [{ wch: 24 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, wsAds, 'Ads & Categories');

  // Sheet 3: Verified Payments & Revenue
  const payHeader = ['Payment ID', 'Order ID', 'Method', 'TrxID', 'Amount (BDT)', 'Status', 'Date (Dhaka)'];
  const payRows = report.revenueReport.transactions.map(t => [
    t.paymentId,
    t.orderId,
    t.method,
    t.transactionId,
    t.amount,
    t.status,
    t.dateDhaka,
  ]);
  const wsPay = XLSX.utils.aoa_to_sheet([
    ['Verified Revenue & Payment Ledger', report.periodLabel],
    ['Total Verified Paid (BDT)', report.revenueReport.verifiedTotalAmount],
    [],
    payHeader,
    ...(payRows.length > 0 ? payRows : [['No payment transactions in selected range', '', '', '', 0, '', '']]),
  ]);
  wsPay['!cols'] = [{ wch: 24 }, { wch: 20 }, { wch: 12 }, { wch: 18 }, { wch: 14 }, { wch: 20 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, wsPay, 'Verified Payments');

  // Sheet 4: Banner Performance
  const banHeader = [
    'Banner ID',
    'Title',
    'Media Type',
    'Status',
    'Views',
    'Unique Views',
    'Clicks',
    'CTR (%)',
    'Web Views',
    'Android Views',
  ];
  const banRows = report.bannerPerformanceReport.rows.map(b => [
    b.bannerId,
    b.title,
    b.mediaType,
    b.status,
    b.views,
    b.uniqueViews,
    b.clicks,
    b.ctrPercent,
    b.webViews,
    b.androidViews,
  ]);
  const wsBan = XLSX.utils.aoa_to_sheet([
    ['Homepage Banner Performance', report.periodLabel],
    [],
    banHeader,
    ...(banRows.length > 0 ? banRows : [['No banners configured', '', '', '', 0, 0, 0, 0, 0, 0]]),
  ]);
  wsBan['!cols'] = [
    { wch: 22 },
    { wch: 28 },
    { wch: 12 },
    { wch: 12 },
    { wch: 10 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsBan, 'Banner Performance');

  // Sheet 5: Support, Delivery & System Health
  const sysRows = [
    ['Support & Delivery Telemetry', report.periodLabel],
    [],
    ['Support Tickets in Period', report.supportAiReport.totalTicketsInPeriod],
    ['Auto Replied (AI)', report.supportAiReport.byStatus.auto_replied],
    ['Pending Admin Approval', report.supportAiReport.byStatus.pending_admin_approval],
    ['Admin Approved', report.supportAiReport.byStatus.admin_approved],
    ['Escalated Human', report.supportAiReport.byStatus.escalated_human],
    ['Resolved', report.supportAiReport.byStatus.resolved],
    [],
    ['SMS Sent', report.deliveryReport.smsSent],
    ['SMS Failed', report.deliveryReport.smsFailed],
    ['Email Sent', report.deliveryReport.emailSent],
    ['Email Failed', report.deliveryReport.emailFailed],
    ['SMS Provider', report.deliveryReport.smsProviderName],
    ['Live SMS Balance', report.deliveryReport.liveSmsBalance ?? na],
    [],
    ['API Health Status', report.systemHealthReport.apiStatus],
    ['API Latency (ms)', report.systemHealthReport.apiLatencyMs ?? na],
    ['Payment Gateways Configured', report.systemHealthReport.configuredGateways.join(', ') || 'None'],
    ['Historical Web vs Android Daily Traffic', report.usersReport.historicalDailyWebVsAndroidTraffic],
  ];
  const wsSys = XLSX.utils.aoa_to_sheet(sysRows);
  wsSys['!cols'] = [{ wch: 36 }, { wch: 34 }];
  XLSX.utils.book_append_sheet(wb, wsSys, 'Support & Delivery');

  XLSX.writeFile(wb, buildSafeFilename('xlsx', report.periodLabel));
}

export function exportReportToCsv(report: GeneratedDhakaReport): void {
  const na = 'Data Not Available';
  const rows: (string | number)[][] = [
    ['MarketBD.Net Enterprise Analytics Report', report.periodLabel],
    ['Generated At', report.generatedAtDhakaLabel],
    ['Range', `${report.rangeStartDate} to ${report.rangeEndDate}`],
    [],
    ['Section', 'Metric', 'Value'],
    ['Executive', 'Total Ads in Period', report.executive.totalAdsInPeriod],
    ['Executive', 'Active Ads in Period', report.executive.activeAdsInPeriod],
    ['Executive', 'Pending Ads in Period', report.executive.pendingAdsInPeriod],
    ['Executive', 'Rejected Ads in Period', report.executive.rejectedAdsInPeriod],
    ['Executive', 'Sold Ads in Period', report.executive.soldAdsInPeriod],
    ['Executive', 'New Users in Period', report.executive.newUsersInPeriod],
    ['Finance', 'Verified Deposits Revenue (BDT)', report.executive.verifiedRevenueInPeriod],
    ['Finance', 'Paid Transactions', report.executive.paidTransactionsCount],
    ['Finance', 'Membership Revenue', report.revenueReport.membershipRevenue ?? na],
    ['Banner Ads', 'Banner Views', report.executive.bannerViewsInPeriod],
    ['Banner Ads', 'Banner Unique Views', report.executive.bannerUniqueViewsInPeriod],
    ['Banner Ads', 'Banner Clicks', report.executive.bannerClicksInPeriod],
    ['Banner Ads', 'Banner CTR (%)', report.executive.bannerCtrPercent],
    ['Support & AI', 'Support Tickets', report.supportAiReport.totalTicketsInPeriod],
    ['Support & AI', 'AI General Search Count', report.supportAiReport.aiGeneralSearchQueryCount ?? na],
    ['Delivery', 'SMS Sent', report.deliveryReport.smsSent],
    ['Delivery', 'SMS Failed', report.deliveryReport.smsFailed],
    ['Delivery', 'Email Sent', report.deliveryReport.emailSent],
    ['Delivery', 'Live SMS Balance', report.deliveryReport.liveSmsBalance ?? na],
    ['Users', 'Total Registered Users', report.usersReport.totalRegisteredAllTime],
    ['Users', 'Historical Daily Web vs Android', report.usersReport.historicalDailyWebVsAndroidTraffic],
    ['Traffic', 'Website Visitors in Period', report.trafficReport.totalVisitorsInPeriod],
    ['Traffic', 'Page Hits in Period', report.trafficReport.totalPageHitsInPeriod],
    ['Traffic', 'Android APK Downloads', report.trafficReport.apkDownloadsInPeriod],
    ['Traffic', 'iOS App Downloads', report.trafficReport.iosDownloadsInPeriod],
    ['Traffic', 'Total App Downloads', report.trafficReport.totalAppDownloadsInPeriod],
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvBody = '\uFEFF' + rows.map(r => r.map(escapeCsv).join(',')).join('\r\n');
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = buildSafeFilename('csv', report.periodLabel);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerPrintOrPdfReport(): void {
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print();
  }
}
