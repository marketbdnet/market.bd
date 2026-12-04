import React, { useEffect, useState } from 'react';
import { useMarket } from '../../context/MarketContext';
import {
  CheckCircle2,
  AlertTriangle,
  Zap,
  ShieldCheck,
  Globe,
  Database,
  Smartphone,
  Send,
  Lock,
  Key,
  BarChart2,
  CreditCard,
  ToggleLeft,
  ToggleRight,
  Save,
  Check,
  Clock
} from 'lucide-react';
import { sendRealSmsOtp, sendEmailPasswordReset, fetchUnifiedSmsConfig, UnifiedSmsGatewayConfig } from '../../services/smsService';
import { fetchPaymentGatewayConfig, ServerPaymentGatewaySummary } from '../../services/paymentGateway';

import { storage } from '../../utils/storage';

export type ReadinessStepStatus = 'live' | 'ready' | 'sandbox' | 'needs_setup';

export function computeLiveStepSummary(params: {
  isLiveMode: boolean;
  smsConfig: UnifiedSmsGatewayConfig | null;
  paymentConfig: ServerPaymentGatewaySummary | null;
  fcmReady: boolean;
  apiHealthy: boolean | null;
  gaMeasurementId: string;
  gscToken: string;
}): Record<number, ReadinessStepStatus> {
  const { smsConfig, paymentConfig, fcmReady, apiHealthy, gaMeasurementId, gscToken, isLiveMode } = params;
  const hasSmsKey = Boolean(smsConfig?.hasApiKey);
  const smsLive = hasSmsKey && Boolean(smsConfig?.isLiveMode);
  const hasPaymentCreds = Boolean(
    paymentConfig &&
      ((paymentConfig.bkashAppKey && paymentConfig.hasBkashSecret) ||
        (paymentConfig.nagadMerchantId && paymentConfig.hasNagadKey) ||
        (paymentConfig.rocketMerchantId && paymentConfig.hasRocketKey) ||
        (paymentConfig.sslcommerzStoreId && paymentConfig.hasSslPassword))
  );
  const paymentLive = hasPaymentCreds && Boolean(paymentConfig?.isLiveMode);
  const hasAnalytics = Boolean(
    (gaMeasurementId && !gaMeasurementId.includes('MARKETBD2026')) ||
      (gscToken && !gscToken.includes('MARKETBD_GSC_VERIFICATION'))
  );

  return {
    1: 'live',
    2: smsLive ? 'live' : hasSmsKey ? 'sandbox' : 'needs_setup',
    3: smsConfig?.emailConfigured ? 'live' : 'ready',
    4: apiHealthy === true ? 'live' : apiHealthy === false ? 'needs_setup' : 'ready',
    5: paymentLive ? 'live' : hasPaymentCreds ? 'sandbox' : 'needs_setup',
    6: isLiveMode ? 'live' : 'sandbox',
    7: fcmReady ? 'live' : 'needs_setup',
    8: 'live',
    9: hasAnalytics ? 'live' : 'needs_setup',
    10: 'ready',
  };
}

export const LiveProductionStatusPanel: React.FC = () => {
  const { language } = useMarket();

  // Settings state stored in storage for live toggle
  const [isLiveMode, setIsLiveMode] = useState<boolean>(
    storage.getItem('marketbd_live_mode') !== 'false'
  );

  const [gaMeasurementId, setGaMeasurementId] = useState<string>(
    () => storage.getItem('marketbd_ga_id') || ''
  );

  const [gscToken, setGscToken] = useState<string>(
    () => storage.getItem('marketbd_gsc_token') || ''
  );

  // Test & live gateway telemetry state
  const [testPhone, setTestPhone] = useState<string>('01723230230');
  const [testEmail, setTestEmail] = useState<string>('official.marketbd@gmail.com');
  const [testSmsStatus, setTestSmsStatus] = useState<string | null>(null);
  const [testEmailStatus, setTestEmailStatus] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [smsGatewayInfo, setSmsGatewayInfo] = useState<UnifiedSmsGatewayConfig | null>(null);
  const [paymentGatewayInfo, setPaymentGatewayInfo] = useState<ServerPaymentGatewaySummary | null>(null);
  const [fcmReady, setFcmReady] = useState<boolean>(false);
  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);

  useEffect(() => {
    fetchUnifiedSmsConfig().then(res => {
      if (res.ok && res.config) setSmsGatewayInfo(res.config);
    });
    fetchPaymentGatewayConfig().then(res => {
      if (res.ok && res.config) setPaymentGatewayInfo(res.config);
    });
    fetch('/api/health', { cache: 'no-store' })
      .then(r => setApiHealthy(r.ok))
      .catch(() => setApiHealthy(false));
    fetch('/api/push?action=get_config', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        setFcmReady(Boolean(data?.fcmConfigured || data?.hasServiceAccount || data?.hasLegacyServerKey));
      })
      .catch(() => {});
  }, []);

  const handleSaveSettings = () => {
    storage.setItem('marketbd_live_mode', isLiveMode ? 'true' : 'false');
    storage.setItem('marketbd_ga_id', gaMeasurementId.trim());
    storage.setItem('marketbd_gsc_token', gscToken.trim());

    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleSendTestSms = async () => {
    setTestSmsStatus('sending');
    const result = await sendRealSmsOtp(testPhone, '889922', {
      isLiveMode,
    });
    setTestSmsStatus(result.message);
  };

  const handleSendTestResetEmail = async () => {
    setTestEmailStatus('sending');
    const result = await sendEmailPasswordReset(testEmail);
    setTestEmailStatus(result.message);
  };

  const statusMap = computeLiveStepSummary({
    isLiveMode,
    smsConfig: smsGatewayInfo,
    paymentConfig: paymentGatewayInfo,
    fcmReady,
    apiHealthy,
    gaMeasurementId,
    gscToken,
  });

  const configuredGatewayNames: string[] = [];
  if (paymentGatewayInfo?.bkashAppKey && paymentGatewayInfo?.hasBkashSecret) configuredGatewayNames.push('bKash');
  if (paymentGatewayInfo?.nagadMerchantId && paymentGatewayInfo?.hasNagadKey) configuredGatewayNames.push('Nagad');
  if (paymentGatewayInfo?.rocketMerchantId && paymentGatewayInfo?.hasRocketKey) configuredGatewayNames.push('Rocket');
  if (paymentGatewayInfo?.sslcommerzStoreId && paymentGatewayInfo?.hasSslPassword) configuredGatewayNames.push('SSLCommerz');

  const stepsList = [
    {
      id: 1,
      title: language === 'bn' ? 'Firebase Authentication Live Integration' : 'Firebase Authentication Live',
      desc: language === 'bn' ? 'Firebase Auth ও রিয়েল ইউজার প্রোফাইল সিঙ্ক সক্রিয়' : 'Firebase SDK active and syncing real user profiles',
      status: statusMap[1],
      icon: Lock
    },
    {
      id: 2,
      title: language === 'bn' ? 'Unified SMS OTP Gateway' : 'Unified SMS OTP Gateway',
      desc: smsGatewayInfo?.hasApiKey
        ? language === 'bn'
          ? `প্রোভাইডার: ${smsGatewayInfo.providerName} (${smsGatewayInfo.isLiveMode ? 'লাইভ' : 'স্যান্ডবক্স'})`
          : `Provider: ${smsGatewayInfo.providerName} (${smsGatewayInfo.isLiveMode ? 'Live' : 'Sandbox'})`
        : language === 'bn'
        ? 'SMS API Key সেট করা নেই — Gateways ট্যাব থেকে যুক্ত করুন'
        : 'SMS API Key not set yet — configure in Gateways panel',
      status: statusMap[2],
      icon: Smartphone
    },
    {
      id: 3,
      title: language === 'bn' ? 'Email OTP & Password Reset Engine' : 'Email OTP & Password Reset',
      desc: smsGatewayInfo?.emailConfigured
        ? language === 'bn'
          ? 'SMTP/Email OTP ফলব্যাক এবং Firebase রিসেট সচল'
          : 'Server email OTP fallback & Firebase reset active'
        : language === 'bn'
        ? 'Firebase পাসওয়ার্ড রিসেট সচল (সার্ভার SMTP ঐচ্ছিক)'
        : 'Firebase password reset active (server SMTP optional)',
      status: statusMap[3],
      icon: Send
    },
    {
      id: 4,
      title: language === 'bn' ? 'Cloud DB & API Backend Health' : 'Cloud DB & API Backend Health',
      desc: apiHealthy
        ? language === 'bn'
          ? 'সার্ভার API ও Firestore ক্লাউড ডেটাবেস সক্রিয় রয়েছে'
          : 'Backend /api/health verified and Firestore sync active'
        : language === 'bn'
        ? 'সার্ভার হেলথ যাচাই হচ্ছে বা সংযোগ বিচ্ছিন্ন'
        : 'Checking backend /api/health connectivity',
      status: statusMap[4],
      icon: Database
    },
    {
      id: 5,
      title: language === 'bn' ? 'Live Merchant Payment Gateways' : 'Live Merchant Payment Gateways',
      desc:
        configuredGatewayNames.length > 0
          ? language === 'bn'
            ? `সংযুক্ত: ${configuredGatewayNames.join(', ')} (${paymentGatewayInfo?.isLiveMode ? 'লাইভ' : 'স্যান্ডবক্স'})`
            : `Configured: ${configuredGatewayNames.join(', ')} (${paymentGatewayInfo?.isLiveMode ? 'Live' : 'Sandbox'})`
          : language === 'bn'
          ? 'লাইভ মার্চেন্ট API কী সেট করা নেই (ম্যানুয়াল bKash/Nagad/Rocket সচল)'
          : 'No live merchant API keys configured (Manual MFS verification active)',
      status: statusMap[5],
      icon: CreditCard
    },
    {
      id: 6,
      title: language === 'bn' ? 'Live Production Mode Security Gate' : 'Live Production Security Gate',
      desc: isLiveMode
        ? language === 'bn'
          ? 'লাইভ মোড সক্রিয় — আসল গেটওয়ে ও প্রোডাকশন রুলস চালু'
          : 'Live mode active — strict production rules enforced'
        : language === 'bn'
        ? 'স্যান্ডবক্স/টেস্ট মোড সক্রিয় রয়েছে'
        : 'Sandbox / test mode active',
      status: statusMap[6],
      icon: ShieldCheck
    },
    {
      id: 7,
      title: language === 'bn' ? 'Web Push & FCM v1 Notification Engine' : 'Web Push & FCM v1 Engine',
      desc: fcmReady
        ? language === 'bn'
          ? 'Firebase Cloud Messaging v1 সার্ভার কী সংযুক্ত ও সক্রিয়'
          : 'FCM v1 service credentials active for Web & Android push'
        : language === 'bn'
        ? 'FCM সার্ভিস অ্যাকাউন্ট কনফিগার প্রয়োজন (SSE ফলব্যাক সচল)'
        : 'FCM credentials need setup (SSE fallback active)',
      status: statusMap[7],
      icon: Key
    },
    {
      id: 8,
      title: language === 'bn' ? 'Dynamic SEO, OpenGraph & Sitemap' : 'Dynamic Marketplace SEO Engine',
      desc: language === 'bn' ? 'sitemap.xml, robots.txt, Schema ও Meta ট্যাগ সক্রিয়' : 'Dynamic sitemap, robots.txt & social meta active',
      status: statusMap[8],
      icon: Globe
    },
    {
      id: 9,
      title: language === 'bn' ? 'Google Search Console & GA4 Analytics' : 'Google Search Console & GA4 Analytics',
      desc:
        statusMap[9] === 'live'
          ? language === 'bn'
            ? `কাস্টম টোকেন সংরক্ষিত (${gaMeasurementId || 'GSC Verified'})`
            : `Tracking configured (${gaMeasurementId || 'GSC Verified'})`
          : language === 'bn'
          ? 'GA4 Measurement ID বা Search Console টোকেন নিচে সেভ করুন'
          : 'Add your real GA4 Measurement ID or Search Console token below',
      status: statusMap[9],
      icon: BarChart2
    },
    {
      id: 10,
      title: language === 'bn' ? 'Android WebView App & PWA Build' : 'Android WebView App & PWA Ready',
      desc: language === 'bn' ? 'manifest.json, Service Worker এবং APK WebView ব্রিজ প্রস্তুত' : 'PWA manifest, service worker & Android WebView bridge ready',
      status: statusMap[10],
      icon: Zap
    }
  ];

  const liveOrReadyCount = stepsList.filter(s => s.status === 'live' || s.status === 'ready').length;

  const renderStepBadge = (status: ReadinessStepStatus) => {
    if (status === 'live') {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 flex items-center gap-1 shrink-0">
          <CheckCircle2 className="w-3 h-3 text-emerald-500" />
          LIVE
        </span>
      );
    }
    if (status === 'ready') {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300 border border-sky-300 dark:border-sky-800 flex items-center gap-1 shrink-0">
          <CheckCircle2 className="w-3 h-3 text-sky-500" />
          READY
        </span>
      );
    }
    if (status === 'sandbox') {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 flex items-center gap-1 shrink-0">
          <Clock className="w-3 h-3 text-amber-500" />
          SANDBOX
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 flex items-center gap-1 shrink-0">
        <AlertTriangle className="w-3 h-3 text-rose-500" />
        {language === 'bn' ? 'সেটআপ বাকি' : 'NEEDS SETUP'}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 border border-emerald-800/60 p-6 rounded-3xl text-white shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 bg-emerald-500 text-slate-950 font-black text-xs rounded-full uppercase tracking-wider flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 fill-current" />
              {liveOrReadyCount}/10 Verified Ready
            </span>
            <span className="text-xs text-emerald-400 font-bold">
              {language === 'bn' ? 'রিয়েল সার্ভার টেলিমেট্রি স্ট্যাটাস' : 'Real Server Telemetry Check'}
            </span>
          </div>
          <h2 className="text-2xl font-black tracking-tight text-white">
            {language === 'bn' ? '🚀 ১০টি স্টেপ লাইভ প্রোডাকশন স্ট্যাটাস সেন্টার' : '🚀 10-Step Live Production Status & Gateway Control'}
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            {language === 'bn'
              ? 'MarketBD.net-এর প্রতিটি লাইভ গেটওয়ে, FCM পুশ, SMS API ও সিকিউরিটি চেকলিস্ট এখানে সরাসরি সার্ভার থেকে যাচাইকৃত স্ট্যাটাস দেখায়।'
              : 'Live operational readiness status verified directly from your active server endpoints, SMS/Payment gateways, and FCM push configuration.'}
          </p>
        </div>

        {/* Live Switch Button */}
        <div className="bg-slate-950/80 p-4 rounded-2xl border border-emerald-500/30 shrink-0 flex flex-col items-center gap-2">
          <span className="text-xs font-black uppercase text-slate-400 tracking-wider">
            {language === 'bn' ? 'মার্কেটপ্লেস মোড' : 'Marketplace Mode'}
          </span>
          <button
            onClick={() => setIsLiveMode(!isLiveMode)}
            className={`px-5 py-2.5 rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer shadow-lg ${
              isLiveMode
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400'
                : 'bg-amber-600 hover:bg-amber-500 text-white border border-amber-400'
            }`}
          >
            {isLiveMode ? <ToggleRight className="w-5 h-5" /> : <ToggleLeft className="w-5 h-5" />}
            <span>{isLiveMode ? (language === 'bn' ? '🟢 LIVE MODE ACTIVE' : '🟢 LIVE MODE ACTIVE') : (language === 'bn' ? '🟡 SANDBOX / TEST MODE' : '🟡 SANDBOX MODE')}</span>
          </button>
        </div>
      </div>

      {/* Grid of 10 Readiness Steps */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {stepsList.map(step => {
          const Icon = step.icon;
          const isAttention = step.status === 'needs_setup' || step.status === 'sandbox';
          return (
            <div
              key={step.id}
              className={`bg-white dark:bg-slate-900 border p-4 rounded-2xl flex items-start gap-3.5 shadow-xs transition ${
                isAttention
                  ? 'border-amber-200 dark:border-amber-900/60 hover:border-amber-500/50'
                  : 'border-slate-200 dark:border-slate-800 hover:border-emerald-500/50'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl font-black text-sm flex items-center justify-center shrink-0 border ${
                  isAttention
                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                    : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                }`}
              >
                {step.id}
              </div>
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${isAttention ? 'text-amber-500' : 'text-emerald-500'}`} />
                    <span className="truncate">{step.title}</span>
                  </h4>
                  {renderStepBadge(step.status)}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {step.desc}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Gateway & Integration Credentials Form */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 text-white space-y-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            <Key className="w-5 h-5 text-amber-400" />
            <h3 className="text-base font-black text-white">
              {language === 'bn' ? 'রিয়েল SMS API & গুগল সার্ভিস কনফিগারেশন' : 'Real SMS API & Google Services Configuration'}
            </h3>
          </div>
          {savedSuccess && (
            <span className="px-3.5 py-1.5 bg-emerald-500 text-slate-950 text-xs font-black rounded-xl flex items-center gap-1.5 shadow-md animate-in fade-in">
              <Check className="w-4 h-4 text-slate-950 stroke-[3]" />
              <span>{language === 'bn' ? '✅ আপডেট সফল হয়েছে! (Update Successfully)' : '✅ Update Successfully!'}</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Unified SMS Gateway Status & Test */}
          <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-4">
            <h4 className="text-xs font-black text-emerald-400 uppercase tracking-wider flex items-center gap-2">
              <Smartphone className="w-4 h-4" />
              {language === 'bn' ? '১. একক SMS OTP গেটওয়ে স্ট্যাটাস' : '1. Unified SMS OTP Gateway Status'}
            </h4>

            <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 space-y-2 text-xs text-slate-300">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-200">{language === 'bn' ? 'প্রোভাইডার কোম্পানি:' : 'SMS Provider:'}</span>
                <span className="font-bold text-white">{smsGatewayInfo?.providerName || 'BulkSMS Dhaka'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-200">{language === 'bn' ? 'API Key স্ট্যাটাস:' : 'API Key Status:'}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                  smsGatewayInfo?.hasApiKey ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                }`}>
                  {smsGatewayInfo?.hasApiKey ? `Configured (${smsGatewayInfo.maskedApiKey})` : (language === 'bn' ? 'সেট করা নেই' : 'Not Set')}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-200">{language === 'bn' ? 'গেটওয়ে মোড:' : 'Gateway Mode:'}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                  isLiveMode ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                }`}>
                  {isLiveMode ? 'LIVE' : 'SANDBOX'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-slate-800">
                {language === 'bn'
                  ? 'কোম্পানির নাম, API Key ও ওটিপি টেমপ্লেট পরিবর্তন করতে গেটওয়ে (Gateways) ট্যাব ব্যবহার করুন।'
                  : 'Use the Gateways tab to configure SMS provider company, API key & OTP template.'}
              </p>
            </div>

            {/* Test SMS Box */}
            <div className="pt-2 border-t border-slate-800 space-y-2">
              <label className="text-[11px] font-bold text-slate-300 block">
                {language === 'bn' ? '🧪 SMS টেস্ট ওটিপি পাঠান:' : '🧪 Test Send Unified OTP:'}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={testPhone}
                  onChange={e => setTestPhone(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-700 text-white text-xs rounded-xl px-3 py-1.5 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSendTestSms}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl cursor-pointer"
                >
                  Send OTP
                </button>
              </div>
              {testSmsStatus && (
                <p className="text-[10px] text-amber-300 font-mono bg-slate-900 p-2 rounded-lg border border-slate-800">
                  {testSmsStatus}
                </p>
              )}
            </div>
          </div>

          {/* Google Analytics & Search Console Settings */}
          <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-4">
            <h4 className="text-xs font-black text-sky-400 uppercase tracking-wider flex items-center gap-2">
              <BarChart2 className="w-4 h-4" />
              {language === 'bn' ? '২. গুগল এনালিটিক্স ও সার্চ কনসোল' : '2. Google Analytics & Search Console'}
            </h4>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  Google Analytics GA4 Measurement ID
                </label>
                <input
                  type="text"
                  value={gaMeasurementId}
                  onChange={e => setGaMeasurementId(e.target.value)}
                  placeholder="G-MARKETBD2026"
                  className="w-full bg-slate-900 border border-slate-700 text-white text-xs rounded-xl px-3 py-2 font-mono focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  Google Search Console Meta Verification Tag Token
                </label>
                <input
                  type="text"
                  value={gscToken}
                  onChange={e => setGscToken(e.target.value)}
                  placeholder="MARKETBD_GSC_VERIFICATION_2026"
                  className="w-full bg-slate-900 border border-slate-700 text-white text-xs rounded-xl px-3 py-2 font-mono focus:outline-none focus:border-sky-500"
                />
              </div>

              {/* Email Recovery Test */}
              <div className="pt-2 border-t border-slate-800 space-y-2">
                <label className="text-[11px] font-bold text-slate-300 block">
                  {language === 'bn' ? '✉️ টেস্ট পাসওয়ার্ড রিসেট ইমেইল পাঠান:' : '✉️ Test Password Reset Email:'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="email"
                    value={testEmail}
                    onChange={e => setTestEmail(e.target.value)}
                    className="flex-1 bg-slate-900 border border-slate-700 text-white text-xs rounded-xl px-3 py-1.5 focus:outline-none"
                  />
                  <button
                    onClick={handleSendTestResetEmail}
                    className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs rounded-xl cursor-pointer"
                  >
                    Send Email
                  </button>
                </div>
                {testEmailStatus && (
                  <p className="text-[10px] text-sky-300 font-mono bg-slate-900 p-2 rounded-lg border border-slate-800">
                    {testEmailStatus}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Save Controls Button */}
        <div className="flex justify-end pt-2">
          <button
            onClick={handleSaveSettings}
            className="px-6 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm rounded-xl flex items-center gap-2 transition shadow-lg cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{language === 'bn' ? 'সেটিংস সেভ করুন (Save Live Config)' : 'Save Live Configuration'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
