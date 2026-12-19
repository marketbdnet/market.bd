import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MessageSquareOff,
  Phone,
  Send,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { UserProfile } from '../../types';
import {
  fetchUnifiedSmsConfig,
  sendBulkOneWayCustomerSms,
  sendUnifiedSmsText,
  UnifiedSmsGatewayConfig,
  UnifiedSmsTextResult,
} from '../../services/smsService';
import { storage } from '../../utils/storage';
import {
  claimAdminPassword,
  getAdminAuthStatus,
  verifyAdminPassword,
} from '../../utils/adminAuth';

export interface OneWayCustomerSmsModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: 'bn' | 'en';
  initialRecipientUser?: UserProfile | null;
  initialPhone?: string;
  availableCustomers?: UserProfile[];
  onOpenSmsGateway?: () => void;
}

type TargetMode = 'single' | 'multiple' | 'customers';

function normalizeBdMobileClient(raw?: string | null): string | null {
  const bnMap: Record<string, string> = {
    '০': '0',
    '১': '1',
    '২': '2',
    '৩': '3',
    '৪': '4',
    '৫': '5',
    '৬': '6',
    '৭': '7',
    '৮': '8',
    '৯': '9',
  };
  const ascii = String(raw || '').replace(/[০-৯]/g, d => bnMap[d] || d);
  let digits = ascii.replace(/\D/g, '');
  if (digits.startsWith('880')) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('1')) digits = '0' + digits;
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null;
}

export const OneWayCustomerSmsModal: React.FC<OneWayCustomerSmsModalProps> = ({
  isOpen,
  onClose,
  language,
  initialRecipientUser = null,
  initialPhone = '',
  availableCustomers = [],
  onOpenSmsGateway,
}) => {
  const bn = language === 'bn';

  const [targetMode, setTargetMode] = useState<TargetMode>('single');
  const [singlePhone, setSinglePhone] = useState('');
  const [multiPhonesText, setMultiPhonesText] = useState('');
  const [messageText, setMessageText] = useState('');
  const [appendNoReplyFooter, setAppendNoReplyFooter] = useState(true);

  const [gatewayConfig, setGatewayConfig] = useState<UnifiedSmsGatewayConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(false);

  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<UnifiedSmsTextResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Admin auth / SMS admin secret recovery if 401 occurs
  const [needsAuthUnlock, setNeedsAuthUnlock] = useState(false);
  const [authMode, setAuthMode] = useState<'verify' | 'claim'>('verify');
  const [adminPassInput, setAdminPassInput] = useState('');
  const [smsAdminSecret, setSmsAdminSecret] = useState(
    () => storage.getItem('marketbd_sms_admin_secret') || ''
  );
  const [showSecret, setShowSecret] = useState(false);

  // Extract unique valid mobile numbers from passed filtered customers
  const validCustomerRecipients = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ name: string; phone: string }> = [];
    for (const u of availableCustomers) {
      if (u.isBlocked || u.status === 'blocked') continue;
      const normalized = normalizeBdMobileClient(u.phone);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      list.push({ name: u.name || normalized, phone: normalized });
    }
    return list;
  }, [availableCustomers]);

  const parsedMultiPhones = useMemo(() => {
    const tokens = multiPhonesText
      .split(/[\s,;|\n]+/)
      .map(s => normalizeBdMobileClient(s))
      .filter((p): p is string => Boolean(p));
    return Array.from(new Set(tokens)).slice(0, 50);
  }, [multiPhonesText]);

  const activeTargetPhones = useMemo(() => {
    if (targetMode === 'single') {
      const n = normalizeBdMobileClient(singlePhone);
      return n ? [n] : [];
    }
    if (targetMode === 'multiple') {
      return parsedMultiPhones;
    }
    return validCustomerRecipients.slice(0, 50).map(c => c.phone);
  }, [targetMode, singlePhone, parsedMultiPhones, validCustomerRecipients]);

  useEffect(() => {
    if (!isOpen) return;
    setResult(null);
    setErrorMsg('');
    setNeedsAuthUnlock(false);
    if (initialRecipientUser) {
      setTargetMode('single');
      setSinglePhone(initialRecipientUser.phone || initialPhone || '');
    } else if (initialPhone) {
      setTargetMode('single');
      setSinglePhone(initialPhone);
    } else {
      setSinglePhone('');
    }
  }, [isOpen, initialRecipientUser, initialPhone]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoadingConfig(true);
    fetchUnifiedSmsConfig()
      .then(res => {
        if (!active) return;
        if (res.ok && res.config) {
          setGatewayConfig(res.config);
        }
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  const templates = useMemo(
    () => [
      {
        label: bn ? 'গুরুত্বপূর্ণ নোটিশ' : 'Account Notice',
        text: bn
          ? 'প্রিয় গ্রাহক, আপনার MarketBD.Net একাউন্ট সংক্রান্ত গুরুত্বপূর্ণ নোটিশ রয়েছে। অনুগ্রহ করে অ্যাপ ওপেন করে বিস্তারিত দেখুন।'
          : 'Dear Customer, you have an important update regarding your MarketBD.Net account. Please open the app for details.',
      },
      {
        label: bn ? 'বিজ্ঞাপন আপডেট' : 'Ad Approval',
        text: bn
          ? 'অভিনন্দন! আপনার বিজ্ঞাপনটি MarketBD.Net-এ সফলভাবে অনুমোদিত ও লাইভ হয়েছে।'
          : 'Congratulations! Your advertisement on MarketBD.Net is now approved and live.',
      },
      {
        label: bn ? 'প্রোমো ও অফার' : 'Promo Offer',
        text: bn
          ? 'MarketBD.Net বিশেষ অফার: আপনার বিজ্ঞাপন দ্রুত বিক্রি করতে আজই অ্যাপ থেকে বুস্ট অপশন দেখুন।'
          : 'MarketBD.Net Special Offer: Boost your listing in the app today to reach 5x more verified buyers.',
      },
      {
        label: bn ? 'নিরাপত্তা সতর্কতা' : 'Safety Alert',
        text: bn
          ? 'সতর্কতা: MarketBD.Net কখনোই ফোন বা SMS-এ আপনার OTP বা বিকাশ/নগদ পিন চায় না। অগ্রিম টাকা পাঠানো থেকে বিরত থাকুন।'
          : 'Safety Alert: MarketBD.Net never asks for your OTP or mobile banking PIN. Do not send money in advance.',
      },
    ],
    [bn]
  );

  const previewFinalMessage = useMemo(() => {
    const clean = messageText.trim();
    if (!clean) return '';
    if (!appendNoReplyFooter) return clean;
    if (/do not reply|no[\s-]*reply|উত্তর দিবেন না|রিপ্লাই/i.test(clean)) return clean;
    const isBengali = /[\u0980-\u09FF]/.test(clean);
    return isBengali
      ? `${clean}\n(রিপ্লাই অপশন বন্ধ — উত্তর দিবেন না)`
      : `${clean}\n(Do not reply to this SMS)`;
  }, [messageText, appendNoReplyFooter]);

  const smsMetrics = useMemo(() => {
    const len = previewFinalMessage.length;
    const isUnicode = /[^\x00-\x7F]/.test(previewFinalMessage);
    const singleCap = isUnicode ? 70 : 160;
    const multiCap = isUnicode ? 67 : 153;
    const parts = len === 0 ? 0 : len <= singleCap ? 1 : Math.ceil(len / multiCap);
    return { len, isUnicode, parts };
  }, [previewFinalMessage]);

  const dispatchSmsNow = async (overrideSecret?: string) => {
    setErrorMsg('');
    setResult(null);

    if (activeTargetPhones.length === 0) {
      setErrorMsg(
        bn
          ? 'অন্তত একটি সঠিক বাংলাদেশের মোবাইল নম্বর (01XXXXXXXXX) দিন।'
          : 'Please enter at least one valid Bangladesh mobile number (01XXXXXXXXX).'
      );
      return;
    }

    if (!messageText.trim()) {
      setErrorMsg(
        bn ? 'কাস্টমারের মোবাইলে পাঠানোর জন্য মেসেজ লিখুন।' : 'Please type an SMS message to send.'
      );
      return;
    }

    setSending(true);
    const activeSecret = overrideSecret !== undefined ? overrideSecret : smsAdminSecret;
    const res =
      targetMode === 'single' && activeTargetPhones.length === 1
        ? await sendUnifiedSmsText({
            phone: activeTargetPhones[0],
            message: messageText.trim(),
            oneWayOnly: true,
            appendNoReplyFooter,
            adminSecret: activeSecret,
          })
        : await sendBulkOneWayCustomerSms({
            phones: activeTargetPhones,
            message: messageText.trim(),
            oneWayOnly: true,
            appendNoReplyFooter,
            adminSecret: activeSecret,
          });
    setSending(false);

    if (res.status === 401) {
      const authStatus = await getAdminAuthStatus();
      setAuthMode(authStatus.canClaim ? 'claim' : 'verify');
      setNeedsAuthUnlock(true);
      setErrorMsg(
        bn
          ? 'সিকিউরিটি যাচাই প্রয়োজন: নিচে আপনার অ্যাডমিন পাসকোড (অথবা SMS অ্যাডমিন সিক্রেট) দিয়ে আনলক করুন।'
          : 'Admin verification required: enter your Admin Passcode (or SMS Admin Secret) below to unlock.'
      );
      return;
    }

    if (res.code === 'NOT_CONFIGURED' || res.status === 422) {
      setErrorMsg(
        bn
          ? 'SMS গেটওয়ে API Key এখনো সেট করা হয়নি। "SMS ও পেমেন্ট গেটওয়ে" ট্যাবে আপনার প্রোভাইডারের API Key যুক্ত করুন।'
          : 'SMS Gateway API Key is not configured yet. Add your provider API key in SMS & Payment Gateways.'
      );
      return;
    }

    setResult(res);
    if (!res.ok) {
      setErrorMsg(res.hint || res.error || (bn ? 'SMS পাঠানো যায়নি।' : 'Failed to send SMS.'));
    }
  };

  const handleUnlockAndSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (smsAdminSecret.trim()) {
      storage.setItem('marketbd_sms_admin_secret', smsAdminSecret.trim());
    }

    if (adminPassInput.trim()) {
      if (authMode === 'claim') {
        const claimRes = await claimAdminPassword(adminPassInput.trim());
        if (!claimRes.ok) {
          setErrorMsg(claimRes.error || (bn ? 'পাসকোড সেট করা যায়নি।' : 'Passcode setup failed.'));
          return;
        }
      } else {
        const ok = await verifyAdminPassword(adminPassInput.trim());
        if (!ok) {
          setErrorMsg(bn ? 'অ্যাডমিন পাসকোড সঠিক নয়।' : 'Invalid admin passcode.');
          return;
        }
      }
      setAdminPassInput('');
      setNeedsAuthUnlock(false);
    }

    await dispatchSmsNow(smsAdminSecret.trim());
  };

  if (!isOpen) return null;

  const isMasking = Boolean(gatewayConfig?.maskingEnabled);
  const currentSenderId = gatewayConfig?.senderId || (isMasking ? 'MarketBD.Net' : '1234');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="oneway-sms-modal-title"
        className="mbd-glass-card rounded-3xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl border border-white/80 dark:border-sky-300/25"
      >
        {/* Top Modal Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 sm:px-6 border-b border-slate-200/70 dark:border-slate-700/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#e60000] to-rose-600 text-white flex items-center justify-center shadow-md shadow-red-600/25 shrink-0">
              <MessageSquareOff className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="oneway-sms-modal-title"
                className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight"
              >
                {bn
                  ? 'কাস্টমারের মোবাইলে SMS পাঠান (রিপ্লাই বন্ধ)'
                  : 'Send One-Way No-Reply Mobile SMS'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                {bn
                  ? 'সরাসরি গ্রাহকের মোবাইল নম্বরে একমুখী SMS যাবে — গ্রাহকের ফোনে রিপ্লাই দেওয়ার কোনো অপশন থাকবে না'
                  : 'Dispatches direct one-way mobile SMS where customers cannot reply back'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={bn ? 'বন্ধ করুন' : 'Close'}
            className="mbd-glass-subcard p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-amber-300 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {/* One-Way Carrier Lock Status Banner */}
          <div className="p-3.5 rounded-2xl bg-emerald-50/85 dark:bg-emerald-950/45 border border-emerald-200/90 dark:border-emerald-700/60 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black text-emerald-900 dark:text-emerald-200">
                <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {bn
                    ? 'একমুখী নো-রিপ্লাই লক সক্রিয় (রিপ্লাই অপশন বন্ধ)'
                    : 'One-Way No-Reply Carrier Policy Active'}
                </span>
              </div>

              <div className="flex items-center gap-2 text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                <span>
                  {loadingConfig
                    ? bn
                      ? 'গেটওয়ে যাচাই হচ্ছে...'
                      : 'Checking gateway...'
                    : `${gatewayConfig?.providerName || 'SMS Gateway'} · Sender: `}
                  {!loadingConfig && (
                    <strong className="font-mono text-emerald-700 dark:text-emerald-300">
                      {currentSenderId}
                    </strong>
                  )}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-emerald-800 dark:text-emerald-300 leading-relaxed">
              {isMasking
                ? bn
                  ? `ব্র্যান্ড মাসকিং Sender ID (${currentSenderId}) সক্রিয় থাকায় গ্রাহকের অ্যান্ড্রয়েড/আইফোন মেসেজ অ্যাপে সরাসরি "Sender can't accept replies" দেখাবে এবং রিপ্লাই লেখার বক্স সম্পূর্ণ বন্ধ থাকবে।`
                  : `Masking Brand Sender ID (${currentSenderId}) triggers "Sender can't accept replies" inside Android/iOS Messages apps with no reply box.`
                : bn
                ? `নন-মাসকিং নম্বর (${currentSenderId}) ব্যবহার হচ্ছে — মোবাইল অপারেটরের নিয়মে শুধু অনুমোদিত Alphanumeric Masking Sender ID (যেমন: "MarketBD.Net") থাকলেই ফোনের মেসেজ অ্যাপ রিপ্লাই বক্স পুরোপুরি লুকিয়ে দেয়। SMS Gateways-এ আপনার অনুমোদিত মাসকিং নাম চালু করুন।`
                : `Using non-masking route (${currentSenderId}). Mobile carriers only hide the reply box ("Sender can't accept replies") when an approved Alphanumeric Masking Sender ID (e.g., "MarketBD.Net") is enabled in SMS Gateways.`}
            </p>

            {gatewayConfig && !gatewayConfig.hasApiKey && (
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/70 dark:border-emerald-800/60">
                <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {bn
                    ? 'সতর্কতা: SMS API Key সেট করা নেই — আগে Gateways ট্যাবে API Key সেভ করুন।'
                    : 'Warning: SMS API Key is not configured yet in Gateways.'}
                </span>
                {onOpenSmsGateway && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSmsGateway();
                    }}
                    className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[11px] cursor-pointer transition"
                  >
                    {bn ? 'SMS Gateways সেটআপ করুন' : 'Open SMS Gateways'}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Recipient Selection Mode Tabs */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70">
              <button
                type="button"
                onClick={() => setTargetMode('single')}
                className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  targetMode === 'single'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{bn ? 'একটি নম্বর' : 'Single No.'}</span>
              </button>

              <button
                type="button"
                onClick={() => setTargetMode('multiple')}
                className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  targetMode === 'multiple'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span>{bn ? 'একাধিক নম্বর' : 'Multi Numbers'}</span>
              </button>

              <button
                type="button"
                onClick={() => setTargetMode('customers')}
                className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  targetMode === 'customers'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span>
                  {bn
                    ? `তালিকার গ্রাহক (${Math.min(50, validCustomerRecipients.length)})`
                    : `Customers (${Math.min(50, validCustomerRecipients.length)})`}
                </span>
              </button>
            </div>

            {targetMode === 'single' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                    {bn ? 'গ্রাহকের মোবাইল নম্বর (01XXXXXXXXX)' : 'Customer Mobile Number (01XXXXXXXXX)'}
                  </label>
                  {initialRecipientUser && (
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {initialRecipientUser.name}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="tel"
                    value={singlePhone}
                    onChange={e => setSinglePhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-xl mbd-glass-subcard text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                  {validCustomerRecipients.length > 0 && (
                    <select
                      value={normalizeBdMobileClient(singlePhone) || ''}
                      onChange={e => {
                        if (e.target.value) setSinglePhone(e.target.value);
                      }}
                      aria-label={bn ? 'নিবন্ধিত কাস্টমার বাছাই করুন' : 'Select registered customer'}
                      className="w-full px-3 py-2.5 rounded-xl mbd-glass-subcard text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
                    >
                      <option value="">
                        {bn ? '— তালিকা থেকে গ্রাহক বেছে নিন —' : '— Pick from Customer List —'}
                      </option>
                      {validCustomerRecipients.map(c => (
                        <option key={c.phone} value={c.phone}>
                          {c.name} ({c.phone})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            )}

            {targetMode === 'multiple' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                    {bn
                      ? 'একাধিক মোবাইল নম্বর দিন (কমা বা নতুন লাইনে, সর্বোচ্চ ৫০টি)'
                      : 'Enter Multiple Mobile Numbers (comma or newline separated, max 50)'}
                  </label>
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {parsedMultiPhones.length} {bn ? 'টি সঠিক নম্বর' : 'valid numbers'}
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={multiPhonesText}
                  onChange={e => setMultiPhonesText(e.target.value)}
                  placeholder={'01711000000, 01812000000\n01913000000'}
                  className="w-full p-3 rounded-xl mbd-glass-subcard text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            )}

            {targetMode === 'customers' && (
              <div className="p-3 rounded-xl mbd-glass-subcard space-y-1.5">
                <div className="flex items-center justify-between text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  <span>
                    {bn
                      ? 'ফিল্টারকৃত সক্রিয় গ্রাহকদের মোবাইল নম্বরে পাঠানো হবে'
                      : 'Sending to active filtered customers'}
                  </span>
                  <span className="tabular-nums text-emerald-700 dark:text-emerald-300">
                    {Math.min(50, validCustomerRecipients.length)} / {validCustomerRecipients.length}
                  </span>
                </div>
                {validCustomerRecipients.length === 0 ? (
                  <p className="text-[11px] text-rose-600 dark:text-rose-300">
                    {bn
                      ? 'এই তালিকায় কোনো বৈধ সক্রিয় মোবাইল নম্বর পাওয়া যায়নি।'
                      : 'No valid active customer mobile numbers in this filter.'}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono truncate">
                    {validCustomerRecipients
                      .slice(0, 5)
                      .map(c => `${c.name} (${c.phone})`)
                      .join(' · ')}
                    {validCustomerRecipients.length > 5
                      ? ` · +${validCustomerRecipients.length - 5} ${bn ? 'আরও' : 'more'}`
                      : ''}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Quick Message Templates */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 block">
              {bn ? 'দ্রুত টেমপ্লেট (ক্লিক করে বসান):' : 'Quick Message Templates:'}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {templates.map((tpl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setMessageText(tpl.text)}
                  className="mbd-glass-subcard px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-800 dark:text-slate-100 hover:border-rose-400/60 transition cursor-pointer whitespace-nowrap"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* SMS Message Textarea */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                {bn ? 'গ্রাহকের মোবাইলের SMS বার্তা' : 'Mobile SMS Message'}
              </label>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                {smsMetrics.len} {bn ? 'অক্ষর' : 'chars'} · {smsMetrics.parts} SMS (
                {smsMetrics.isUnicode ? 'Unicode/বাংলা' : 'GSM-7'})
              </span>
            </div>
            <textarea
              rows={3}
              value={messageText}
              onChange={e => setMessageText(e.target.value)}
              placeholder={
                bn
                  ? 'এখানে গ্রাহকের মোবাইল নম্বরে পাঠানোর বার্তা লিখুন (বাংলা বা ইংরেজি)...'
                  : 'Write the one-way SMS message to send to the customer mobile...'
              }
              className="w-full p-3.5 rounded-2xl mbd-glass-subcard text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
            />

            <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 text-[11px] cursor-pointer select-none">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {bn
                  ? 'বার্তার নিচে "(রিপ্লাই অপশন বন্ধ — উত্তর দিবেন না)" যুক্ত করুন'
                  : 'Append "(Do not reply to this SMS)" notice at bottom'}
              </span>
              <input
                type="checkbox"
                checked={appendNoReplyFooter}
                onChange={e => setAppendNoReplyFooter(e.target.checked)}
                className="w-4 h-4 accent-rose-600 cursor-pointer"
              />
            </label>

            {previewFinalMessage && (
              <div className="p-3 rounded-xl bg-slate-100/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-[11px] space-y-1">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 font-bold">
                  <span>{bn ? 'গ্রাহকের ফোনে যেমন দেখাবে:' : 'Customer Handset Preview:'}</span>
                  <span className="font-mono">{currentSenderId}</span>
                </div>
                <p className="font-semibold text-slate-900 dark:text-slate-100 whitespace-pre-line break-words">
                  {previewFinalMessage}
                </p>
              </div>
            )}
          </div>

          {/* Inline Admin Auth Unlock Form when 401 */}
          {needsAuthUnlock && (
            <form
              onSubmit={handleUnlockAndSend}
              className="p-3.5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 space-y-2.5"
            >
              <div className="flex items-center gap-2 text-xs font-black text-amber-900 dark:text-amber-200">
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>
                  {authMode === 'claim'
                    ? bn
                      ? 'প্রথমবার অ্যাডমিন পাসকোড সেট করে SMS আনলক করুন'
                      : 'Set Admin Passcode to Unlock SMS'
                    : bn
                    ? 'অ্যাডমিন পাসকোড বা SMS সিক্রেট দিয়ে আনলক করুন'
                    : 'Unlock with Admin Passcode or SMS Secret'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="password"
                  value={adminPassInput}
                  onChange={e => setAdminPassInput(e.target.value)}
                  placeholder={bn ? 'অ্যাডমিন পাসকোড লিখুন...' : 'Enter Admin Passcode...'}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-bold"
                />
                <div className="relative">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    value={smsAdminSecret}
                    onChange={e => setSmsAdminSecret(e.target.value)}
                    placeholder={bn ? 'SMS Secret (যদি সেট করা থাকে)' : 'SMS_ADMIN_SECRET (optional)'}
                    className="w-full px-3 py-2 pr-8 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret(v => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                  >
                    {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={sending}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs cursor-pointer transition"
              >
                {bn ? 'আনলক করে এখনই পাঠান' : 'Unlock & Send SMS'}
              </button>
            </form>
          )}

          {/* Error Feedback */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 text-xs font-bold text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Live Delivery Results */}
          {result && result.ok && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 space-y-2">
              <div className="flex items-center gap-2 text-xs font-black text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {typeof result.sentCount === 'number'
                    ? bn
                      ? `সফলভাবে ${result.sentCount}/${result.total} টি মোবাইল নম্বরে একমুখী SMS পাঠানো হয়েছে!`
                      : `Sent one-way SMS to ${result.sentCount}/${result.total} mobile numbers!`
                    : bn
                    ? `মোবাইল নম্বরে একমুখী SMS সফলভাবে পাঠানো হয়েছে!`
                    : `One-way SMS dispatched successfully!`}
                </span>
              </div>
              <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex flex-wrap gap-x-3 gap-y-1">
                <span>
                  {bn ? 'প্রোভাইডার:' : 'Provider:'} {result.providerName || gatewayConfig?.providerName}
                </span>
                <span>
                  Sender ID: <span className="font-mono">{result.usedCaller || currentSenderId}</span>
                </span>
                <span>
                  {result.isMaskingSender
                    ? bn
                      ? 'রুট: Brand Masking (রিপ্লাই বক্স সম্পূর্ণ বন্ধ)'
                      : 'Route: Brand Masking (Reply disabled)'
                    : bn
                    ? 'রুট: One-Way Shortcode (ব্যক্তিগত নম্বর ব্লক)'
                    : 'Route: One-Way Shortcode'}
                </span>
              </div>

              {Array.isArray(result.results) && result.results.length > 0 && (
                <div className="max-h-32 overflow-y-auto divide-y divide-emerald-200/70 dark:divide-emerald-800/60 bg-white/70 dark:bg-slate-900/50 rounded-xl px-2.5 py-1 text-[11px]">
                  {result.results.map(item => (
                    <div key={item.phone} className="py-1 flex items-center justify-between gap-2 tabular-nums">
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                        {item.phone}
                      </span>
                      <span
                        className={
                          item.ok
                            ? 'font-bold text-emerald-700 dark:text-emerald-300'
                            : 'font-bold text-rose-600 dark:text-rose-300'
                        }
                      >
                        {item.ok
                          ? bn
                            ? `পাঠানো হয়েছে (${item.usedCaller || currentSenderId})`
                            : `Sent (${item.usedCaller || currentSenderId})`
                          : item.hint || (bn ? 'ব্যর্থ' : 'Failed')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
            <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {activeTargetPhones.length > 0
                  ? bn
                    ? `প্রাপক: ${activeTargetPhones.length} টি মোবাইল নম্বর`
                    : `Recipients: ${activeTargetPhones.length} mobile number(s)`
                  : bn
                  ? 'সঠিক ০১XXXXXXXXX নম্বর দিন'
                  : 'Enter valid 01XXXXXXXXX number'}
              </span>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl mbd-glass-subcard text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                {bn ? 'বন্ধ করুন' : 'Close'}
              </button>
              <button
                type="button"
                disabled={sending || activeTargetPhones.length === 0 || !messageText.trim()}
                onClick={() => dispatchSmsNow()}
                className="mbd-btn-crimson px-5 py-2.5 rounded-xl text-xs font-black inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {sending
                    ? bn
                      ? 'SMS পাঠানো হচ্ছে...'
                      : 'Sending SMS...'
                    : bn
                    ? 'মোবাইলে SMS পাঠান (রিপ্লাই বন্ধ)'
                    : 'Send One-Way SMS'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
