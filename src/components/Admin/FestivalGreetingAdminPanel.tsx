import React, { useState, useEffect } from 'react';
import {
  Calendar,
  Upload,
  Save,
  Power,
  CheckCircle2,
  Eye,
  Trash2,
  AlertTriangle,
  Cloud,
  Loader2,
  Rocket,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { FestivalGreetingConfig } from '../../types';
import { FestivalGreetingDisplay, isFestivalScheduleActive } from '../Navbar/FestivalGreetingDisplay';
import { compressImageFileToDataUrl, estimateDataUrlBytes } from '../../utils/imageUtils';
import {
  auth,
  db,
  doc,
  safeFirestoreSetDoc,
  isFirebaseAdminUser,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
} from '../../lib/firebase';

interface FestivalPreset {
  id: FestivalGreetingConfig['presetId'];
  labelBn: string;
  labelEn: string;
  emoji: string;
  titleBn: string;
  titleEn: string;
  messageBn: string;
  messageEn: string;
  navbarGreetingText: string;
  accentColor: string;
}

export const FESTIVAL_PRESETS: FestivalPreset[] = [
  {
    id: 'eid_ul_fitr',
    labelBn: 'ঈদ-উল-ফিতর',
    labelEn: 'Eid-ul-Fitr',
    emoji: '🌙',
    titleBn: 'ঈদ মোবারক! MarketBD.Net-এর পক্ষ থেকে ঈদ-উল-ফিতরের শুভেচ্ছা',
    titleEn: 'Eid Mubarak! Warm Eid-ul-Fitr Wishes from MarketBD.Net',
    messageBn: 'পবিত্র ঈদ-উল-ফিতর আপনার পরিবার ও প্রিয়জনদের জীবনে বয়ে আনুক আনন্দ, শান্তি ও সমৃদ্ধি।',
    messageEn: 'May this blessed Eid-ul-Fitr bring joy, peace, and prosperity to you and your loved ones.',
    navbarGreetingText: '🌙 ঈদ মোবারক • MarketBD.Net',
    accentColor: '#065f46',
  },
  {
    id: 'eid_ul_adha',
    labelBn: 'ঈদ-উল-আযহা',
    labelEn: 'Eid-ul-Adha',
    emoji: '🕋',
    titleBn: 'ঈদ-উল-আযহার আন্তরিক শুভেচ্ছা • ঈদ মোবারক!',
    titleEn: 'Eid-ul-Adha Mubarak from MarketBD.Net',
    messageBn: 'ত্যাগ ও ভালোবাসার মহিমায় ভরে উঠুক সবার জীবন। নিরাপদ কেনাবেচা করুন MarketBD.Net-এ।',
    messageEn: 'Wishing everyone a joyful and blessed Eid-ul-Adha filled with unity and peace.',
    navbarGreetingText: '🕋 ঈদ-উল-আযহা মোবারক',
    accentColor: '#0f766e',
  },
  {
    id: 'durga_puja',
    labelBn: 'দুর্গাপূজা',
    labelEn: 'Durga Puja',
    emoji: '🪔',
    titleBn: 'শুভ শারদীয়া দুর্গাপূজার আন্তরিক প্রীতি ও শুভেচ্ছা!',
    titleEn: 'Shubho Sharodiya Durga Puja Wishes from MarketBD.Net',
    messageBn: 'শারদীয় উৎসবের আনন্দ ছড়িয়ে পড়ুক সবার ঘরে ঘরে। শুভ বিজয়া ও শারদীয় শুভেচ্ছা।',
    messageEn: 'May the auspicious occasion of Durga Puja illuminate your life with happiness and harmony.',
    navbarGreetingText: '🪔 শুভ দুর্গাপূজা • MarketBD',
    accentColor: '#9a3412',
  },
  {
    id: 'christmas',
    labelBn: 'শুভ বড়দিন',
    labelEn: 'Christmas',
    emoji: '🎄',
    titleBn: 'শুভ বড়দিন (Merry Christmas) • MarketBD.Net',
    titleEn: 'Merry Christmas! Warm Holiday Greetings from MarketBD.Net',
    messageBn: 'বড়দিনের আনন্দ ও শান্তি সবার জীবনে নতুন আশা ও ভালোবাসা বয়ে আনুক।',
    messageEn: 'Wishing you a joyful Christmas and peaceful holiday season with family and friends.',
    navbarGreetingText: '🎄 শুভ বড়দিন • Merry Christmas',
    accentColor: '#b91c1c',
  },
  {
    id: 'pohela_boishakh',
    labelBn: 'পহেলা বৈশাখ (বাংলা নববর্ষ)',
    labelEn: 'Pohela Boishakh (Bangla New Year)',
    emoji: '🌸',
    titleBn: 'শুভ বাংলা নববর্ষ! পহেলা বৈশাখের আন্তরিক শুভেচ্ছা',
    titleEn: 'Shubho Noboborsho! Happy Bangla New Year from MarketBD.Net',
    messageBn: 'নতুন বছর বয়ে আনুক সুস্থতা, আনন্দ এবং সফল কেনাবেচার নতুন সূচনা।',
    messageEn: 'Celebrating Pohela Boishakh with renewed hope, prosperity, and joy across Bangladesh.',
    navbarGreetingText: '🌸 শুভ নববর্ষ • MarketBD',
    accentColor: '#be123c',
  },
  {
    id: 'victory_day',
    labelBn: 'মহান বিজয় দিবস',
    labelEn: 'Victory Day',
    emoji: '🇧🇩',
    titleBn: 'মহান বিজয় দিবসের বিনম্র শ্রদ্ধা ও শুভেচ্ছা',
    titleEn: 'Happy Victory Day of Bangladesh • 16th December',
    messageBn: 'লাখো শহীদের আত্মত্যাগের বিনিময়ে অর্জিত স্বাধীনতার চেতনায় এগিয়ে যাক আমাদের বাংলাদেশ।',
    messageEn: 'Honoring the heroes of our Liberation War on this proud Victory Day of Bangladesh.',
    navbarGreetingText: '🇧🇩 মহান বিজয় দিবস',
    accentColor: '#047857',
  },
  {
    id: 'independence_day',
    labelBn: 'স্বাধীনতা দিবস',
    labelEn: 'Independence Day',
    emoji: '🇧🇩',
    titleBn: 'মহান স্বাধীনতা ও জাতীয় দিবসের শুভেচ্ছা',
    titleEn: 'Happy Independence & National Day of Bangladesh',
    messageBn: '২৬শে মার্চ মহান স্বাধীনতা দিবসে সকল নাগরিককে MarketBD.Net-এর পক্ষ থেকে আন্তরিক শুভেচ্ছা।',
    messageEn: 'Celebrating the spirit of 26th March Independence Day with pride across Bangladesh.',
    navbarGreetingText: '🇧🇩 মহান স্বাধীনতা দিবস',
    accentColor: '#047857',
  },
  {
    id: 'custom',
    labelBn: 'কাস্টম উৎসব / বার্তা',
    labelEn: 'Custom Greeting',
    emoji: '🎉',
    titleBn: 'বিশেষ উৎসবের শুভেচ্ছা! MarketBD.Net',
    titleEn: 'Special Festive Wishes from MarketBD.Net',
    messageBn: 'সবাইকে MarketBD.Net-এর পক্ষ থেকে আন্তরিক শুভেচ্ছা ও অভিনন্দন।',
    messageEn: 'Warm greetings and best wishes from the entire MarketBD.Net team.',
    navbarGreetingText: '🎉 শুভেচ্ছা • MarketBD.Net',
    accentColor: '#4338ca',
  },
];

export const FestivalGreetingAdminPanel: React.FC = () => {
  const { language, festivalGreeting, updateFestivalGreeting } = useMarket();
  const bn = language === 'bn';

  const [draft, setDraft] = useState<FestivalGreetingConfig>(festivalGreeting);
  const [savedBanner, setSavedBanner] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [isCompressingImage, setIsCompressingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [needsGoogleSync, setNeedsGoogleSync] = useState(() => !isFirebaseAdminUser(auth.currentUser));

  useEffect(() => {
    setDraft(festivalGreeting);
  }, [festivalGreeting]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setNeedsGoogleSync(!isFirebaseAdminUser(fbUser));
    });
    return () => unsub();
  }, []);

  const applyPreset = (preset: FestivalPreset) => {
    setDraft(prev => ({
      ...prev,
      presetId: preset.id,
      titleBn: preset.titleBn,
      titleEn: preset.titleEn,
      messageBn: preset.messageBn,
      messageEn: preset.messageEn,
      navbarGreetingText: preset.navbarGreetingText,
      accentColor: preset.accentColor,
    }));
  };

  const handleBannerImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setSavedBanner({
        type: 'error',
        text: bn ? '❌ অনুগ্রহ করে একটি সঠিক ইমেজ ফাইল (JPG/PNG/WebP) নির্বাচন করুন।' : '❌ Please select a valid image file.',
      });
      return;
    }

    setIsCompressingImage(true);
    setSavedBanner(null);
    try {
      const compressedDataUrl = await compressImageFileToDataUrl(file, {
        maxWidth: 1200,
        maxHeight: 600,
        maxDataUrlLength: 240_000,
      });
      const sizeKb = Math.max(1, Math.round(estimateDataUrlBytes(compressedDataUrl) / 1024));
      setDraft(prev => ({
        ...prev,
        bannerImageUrl: compressedDataUrl,
        enabled: true,
        bannerEnabled: true,
      }));
      setSavedBanner({
        type: 'success',
        text: bn
          ? `✅ ছবিটি অপ্টিমাইজড হয়েছে (${sizeKb} KB) এবং শুভেচ্ছা চালু করা হয়েছে! ওয়েবসাইটে লাইভ করতে নিচের পাবলিশ বাটনে ক্লিক করুন।`
          : `✅ Image optimized (${sizeKb} KB) and greeting enabled! Click Publish below to sync live.`,
      });
    } catch (err: any) {
      setSavedBanner({
        type: 'error',
        text: err?.message || (bn ? '❌ ছবিটি আপলোড করা যায়নি।' : '❌ Failed to process image.'),
      });
    } finally {
      setIsCompressingImage(false);
    }
  };

  const persistFestivalConfig = async (cfgToSave: FestivalGreetingConfig) => {
    const serializedLen = JSON.stringify(cfgToSave).length;
    if (serializedLen > 880_000) {
      setSavedBanner({
        type: 'error',
        text: bn
          ? '❌ ছবির সাইজ অনেক বড়। অনুগ্রহ করে ছবিটি পুনরায় আপলোড করুন অথবা ছোট ছবি ব্যবহার করুন।'
          : '❌ Image payload too large for cloud sync. Please re-upload a smaller image.',
      });
      return;
    }

    setIsSaving(true);
    setSavedBanner(null);

    // 1. Update local state + LocalStorage + /api/sync/state
    updateFestivalGreeting(cfgToSave);

    // 2. Directly persist to Firebase Firestore if Google Admin is authenticated
    const isAdminCloud = isFirebaseAdminUser(auth.currentUser);
    const firestoreSaved = isAdminCloud
      ? await safeFirestoreSetDoc(
          doc(db, 'settings', 'festival_greeting'),
          { value: cfgToSave, updatedAt: cfgToSave.updatedAt },
          { merge: true }
        )
      : false;

    setNeedsGoogleSync(!firestoreSaved);
    setIsSaving(false);

    if (!firestoreSaved) {
      setSavedBanner({
        type: 'warning',
        text: bn
          ? '⚠️ আপনার বর্তমান ব্রাউজারে সেভ হয়েছে, কিন্তু স্থায়ী Firestore ক্লাউড সিঙ্ক হয়নি (Google Admin দিয়ে সাইন-ইন না থাকায়)। ওয়েবসাইটের সব ভিজিটর ও Android App-এ দেখাতে নিচের "Google Admin দিয়ে স্থায়ী ক্লাউড সিঙ্ক করুন" বাটনে ক্লিক করুন!'
          : '⚠️ Saved locally only. Sign in with Google Admin below so all visitors on Website & Android App see this permanently.',
      });
      return;
    }

    setSavedBanner({
      type: 'success',
      text: cfgToSave.enabled
        ? bn
          ? '✅ গ্রিটিংস ছবি ও শুভেচ্ছা স্থায়ীভাবে Firestore-এ পাবলিশ হয়েছে এবং এখন Website ও Android App-এ লাইভ প্রদর্শিত হচ্ছে!'
          : '✅ Greeting picture published permanently to Firestore and live on Website & Android App!'
        : bn
        ? '✅ উৎসব শুভেচ্ছা সফলভাবে বন্ধ (OFF) করা হয়েছে এবং ক্লাউডে আপডেট হয়েছে।'
        : '✅ Festival greeting turned OFF and synced to cloud.',
    });
  };

  const handleSave = async (e: React.FormEvent, forceEnable?: boolean) => {
    e.preventDefault();
    const nextEnabled = forceEnable !== undefined ? forceEnable : draft.enabled;
    const nextCfg: FestivalGreetingConfig = {
      ...draft,
      enabled: nextEnabled,
      bannerEnabled: forceEnable ? true : draft.bannerEnabled,
      updatedAt: new Date().toISOString(),
    };
    setDraft(nextCfg);
    await persistFestivalConfig(nextCfg);
  };

  const handleGoogleAdminCloudSync = async () => {
    try {
      setIsSaving(true);
      await signInWithPopup(auth, new GoogleAuthProvider());
      if (!isFirebaseAdminUser(auth.currentUser)) {
        setIsSaving(false);
        setSavedBanner({
          type: 'error',
          text: bn
            ? '❌ এই Google একাউন্টটি Admin নয়। অনুগ্রহ করে অনুমোদিত Admin Gmail দিয়ে সাইন-ইন করুন।'
            : '❌ Signed-in Google account is not an authorized Admin.',
        });
        return;
      }

      const nextCfg: FestivalGreetingConfig = {
        ...draft,
        enabled: draft.bannerImageUrl ? true : draft.enabled,
        bannerEnabled: draft.bannerImageUrl ? true : draft.bannerEnabled,
        updatedAt: new Date().toISOString(),
      };
      setDraft(nextCfg);
      updateFestivalGreeting(nextCfg);

      const ok = await safeFirestoreSetDoc(
        doc(db, 'settings', 'festival_greeting'),
        { value: nextCfg, updatedAt: nextCfg.updatedAt },
        { merge: true }
      );
      setIsSaving(false);

      if (ok) {
        setNeedsGoogleSync(false);
        setSavedBanner({
          type: 'success',
          text: bn
            ? '✅ Google Admin ভেরিফাইড! আপনার গ্রিটিংস ছবি ও শুভেচ্ছা স্থায়ীভাবে Firestore-এ পাবলিশ হয়েছে — এখন Website-এ সবাই দেখতে পাবে!'
            : '✅ Google Admin verified! Your festival greeting picture is now permanently live on Website & Android App.',
        });
      } else {
        setSavedBanner({
          type: 'error',
          text: bn
            ? '❌ Firestore-এ সেভ করতে সমস্যা হয়েছে। দয়া করে আবার চেষ্টা করুন।'
            : '❌ Failed to save to Firestore. Please try again.',
        });
      }
    } catch (err: any) {
      setIsSaving(false);
      setSavedBanner({
        type: 'error',
        text: err?.message || (bn ? '❌ Google Sign-In বাতিল হয়েছে বা ব্যর্থ হয়েছে।' : '❌ Google Sign-In failed.'),
      });
    }
  };

  const isCurrentlyLive = isFestivalScheduleActive(draft);
  const imageSizeKb = draft.bannerImageUrl?.startsWith('data:image')
    ? Math.max(1, Math.round(estimateDataUrlBytes(draft.bannerImageUrl) / 1024))
    : null;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header Banner */}
      <div className="p-6 bg-gradient-to-r from-rose-900 via-purple-900 to-indigo-900 text-white rounded-3xl shadow-xl flex flex-col md:flex-row items-center justify-between gap-4 border border-purple-700/50">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="bg-amber-400 text-slate-950 text-[10px] font-black px-2.5 py-0.5 rounded uppercase tracking-wider">
              Web + Android Sync
            </span>
            <h2 className="text-xl font-black">
              {bn ? '🎉 উৎসব ও জাতীয় দিবস শুভেচ্ছা ম্যানেজমেন্ট' : '🎉 Festival & National Day Greeting Manager'}
            </h2>
          </div>
          <p className="text-xs text-rose-100 max-w-2xl">
            {bn
              ? 'ঈদ, পূজা, বড়দিন, বাংলা নববর্ষ ও জাতীয় দিবসের শুভেচ্ছা বার্তা, ব্যানার, ছবি ও Navbar Greeting সময়সূচীসহ চালু বা বন্ধ করুন।'
              : 'Configure scheduled greeting messages, banners, images, and Navbar greetings for Eid, Puja, Christmas, Pohela Boishakh & national days.'}
          </p>
        </div>

        <button
          type="button"
          disabled={isSaving}
          onClick={async () => {
            const nextEnabled = !draft.enabled;
            const nextCfg: FestivalGreetingConfig = {
              ...draft,
              enabled: nextEnabled,
              updatedAt: new Date().toISOString(),
            };
            setDraft(nextCfg);
            await persistFestivalConfig(nextCfg);
          }}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black flex items-center gap-2 shadow-md transition cursor-pointer shrink-0 ${
            draft.enabled
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-600'
          }`}
        >
          <Power className="w-4 h-4" />
          <span>{draft.enabled ? (bn ? 'শুভেচ্ছা চালু আছে (ON)' : 'Greeting ON') : bn ? 'শুভেচ্ছা বন্ধ আছে (OFF)' : 'Greeting OFF'}</span>
        </button>
      </div>

      {/* Google Cloud Sync Alert if not connected to Firebase Admin */}
      {needsGoogleSync && (
        <div className="p-4 bg-amber-50 dark:bg-amber-950/60 border-2 border-amber-400 dark:border-amber-600 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950 dark:text-amber-100 space-y-0.5">
              <p className="font-black">
                {bn ? 'ক্লাউড সিঙ্ক যুক্ত নেই (অন্যান্য ডিভাইসে দেখাবে না)' : 'Google Cloud Admin Sync Not Connected'}
              </p>
              <p className="font-medium text-amber-800 dark:text-amber-200">
                {bn
                  ? 'আপনার আপলোড করা গ্রিটিংস ছবি ওয়েবসাইটের সকল ভিজিটরের কাছে স্থায়ীভাবে দেখাতে Google Admin দিয়ে একবার সিঙ্ক করুন।'
                  : 'Connect your authorized Google Admin account once so visitors across all devices see your published greeting.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleGoogleAdminCloudSync}
            className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition cursor-pointer shrink-0"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cloud className="w-4 h-4" />}
            <span>{bn ? 'Google Admin দিয়ে স্থায়ী ক্লাউড সিঙ্ক করুন' : 'Sync Permanently with Google Admin'}</span>
          </button>
        </div>
      )}

      {/* Live Preview Panel */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3 shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="text-xs font-black text-slate-800 dark:text-white flex items-center gap-1.5">
            <Eye className="w-4 h-4 text-purple-600" />
            <span>{bn ? 'লাইভ প্রিভিউ (Website ও Android WebView)' : 'Live Preview (Website & Android App)'}</span>
          </span>
          <span
            className={`text-[11px] font-black px-2.5 py-0.5 rounded-full ${
              isCurrentlyLive && draft.bannerEnabled
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
            }`}
          >
            {!draft.enabled
              ? bn
                ? '🔴 শুভেচ্ছা বন্ধ (OFF) — ওয়েবসাইটে দেখাতে চালু করুন'
                : '🔴 Turned Off — Enable to display on website'
              : !draft.bannerEnabled
              ? bn
                ? '⚠️ ব্যানার ও ছবি প্রদর্শন বন্ধ (OFF)'
                : '⚠️ Banner display unchecked'
              : isCurrentlyLive
              ? bn
                ? '🟢 সময়সূচী অনুযায়ী এখন ওয়েবসাইটে প্রদর্শনের জন্য সক্রিয়'
                : '🟢 Active & Visible on Website'
              : bn
              ? '⏳ নির্ধারিত তারিখের অপেক্ষায় বা মেয়াদ শেষ'
              : '⏳ Outside Scheduled Window'}
          </span>
        </div>

        {(!draft.enabled || !draft.bannerEnabled) && (
          <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-[11px] font-bold text-rose-800 dark:text-rose-200">
            {!draft.enabled
              ? bn
                ? '⚠️ নিচের ডিজাইনটি কেবল প্রিভিউ — "শুভেচ্ছা চালু" বন্ধ থাকায় এটি এখনো ওয়েবসাইটে দেখা যাচ্ছে না। পাবলিশ করতে নিচের "চালু করে পাবলিশ করুন" বাটনে ক্লিক করুন।'
                : '⚠️ Preview only — greeting is currently OFF. Click "Publish Live Now" below to make it visible on the website.'
              : bn
              ? '⚠️ "ব্যানার ও ছবি প্রদর্শন" বক্সে টিক দেওয়া নেই, তাই ছবিটি ওয়েবসাইটে প্রদর্শিত হবে না।'
              : '⚠️ "Show Greeting Banner" is unchecked, so the banner image will not appear on the website.'}
          </div>
        )}

        <div className="p-3 bg-red-600 rounded-2xl flex items-center justify-between gap-2 overflow-hidden">
          <span className="text-xs font-black text-white">MarketBD.Net Navbar:</span>
          <FestivalGreetingDisplay variant="navbar" previewConfig={{ ...draft, enabled: true }} />
        </div>

        <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
          <FestivalGreetingDisplay variant="banner" previewConfig={{ ...draft, enabled: true, bannerEnabled: true }} />
        </div>
      </div>

      {/* Configuration Form */}
      <form
        onSubmit={(e) => handleSave(e, !draft.enabled ? true : undefined)}
        className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 shadow-xl"
      >
        {/* Presets */}
        <div className="space-y-2">
          <label className="block text-xs font-black text-slate-800 dark:text-white">
            {bn ? '১. উৎসব বা জাতীয় দিবস নির্বাচন করুন (Quick Preset)' : '1. Choose Festival or National Day Preset'}
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {FESTIVAL_PRESETS.map(preset => {
              const selected = draft.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`p-2.5 rounded-xl border text-left text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
                    selected
                      ? 'bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-600 text-rose-700 dark:text-rose-300'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-rose-300'
                  }`}
                >
                  <span className="text-base">{preset.emoji}</span>
                  <span className="truncate">{bn ? preset.labelBn : preset.labelEn}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Display Toggles */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 cursor-pointer">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {bn ? 'মাস্টার উৎসব শুভেচ্ছা চালু' : 'Enable Festival Greeting'}
            </span>
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={e => setDraft(prev => ({ ...prev, enabled: e.target.checked }))}
              className="w-4 h-4 accent-rose-600 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 cursor-pointer">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {bn ? 'Navbar Greeting প্রদর্শন' : 'Show Navbar Greeting'}
            </span>
            <input
              type="checkbox"
              checked={draft.navbarGreetingEnabled}
              onChange={e => setDraft(prev => ({ ...prev, navbarGreetingEnabled: e.target.checked }))}
              className="w-4 h-4 accent-rose-600 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 cursor-pointer">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {bn ? 'ব্যানার ও ছবি প্রদর্শন' : 'Show Greeting Banner'}
            </span>
            <input
              type="checkbox"
              checked={draft.bannerEnabled}
              onChange={e => setDraft(prev => ({ ...prev, bannerEnabled: e.target.checked }))}
              className="w-4 h-4 accent-rose-600 cursor-pointer"
            />
          </label>
        </div>

        {/* Navbar Greeting Text + Accent Color */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {bn ? 'Navbar Greeting টেক্সট' : 'Navbar Greeting Text'}
            </label>
            <input
              type="text"
              value={draft.navbarGreetingText}
              onChange={e => setDraft(prev => ({ ...prev, navbarGreetingText: e.target.value }))}
              placeholder="🌙 ঈদ মোবারক • MarketBD.Net"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {bn ? 'ব্যানার থিম কালার' : 'Banner Accent Color'}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={draft.accentColor || '#b91c1c'}
                onChange={e => setDraft(prev => ({ ...prev, accentColor: e.target.value }))}
                className="h-10 w-14 rounded-lg border border-slate-300 cursor-pointer"
              />
              <input
                type="text"
                value={draft.accentColor || '#b91c1c'}
                onChange={e => setDraft(prev => ({ ...prev, accentColor: e.target.value }))}
                className="flex-1 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </div>

        {/* Titles & Messages */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {bn ? 'শিরোনাম (বাংলা)' : 'Greeting Title (Bengali)'}
            </label>
            <input
              type="text"
              value={draft.titleBn}
              onChange={e => setDraft(prev => ({ ...prev, titleBn: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {bn ? 'শিরোনাম (ইংরেজি)' : 'Greeting Title (English)'}
            </label>
            <input
              type="text"
              value={draft.titleEn}
              onChange={e => setDraft(prev => ({ ...prev, titleEn: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {bn ? 'শুভেচ্ছা বার্তা (বাংলা)' : 'Greeting Message (Bengali)'}
            </label>
            <textarea
              rows={2}
              value={draft.messageBn}
              onChange={e => setDraft(prev => ({ ...prev, messageBn: e.target.value }))}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {bn ? 'শুভেচ্ছা বার্তা (ইংরেজি)' : 'Greeting Message (English)'}
            </label>
            <textarea
              rows={2}
              value={draft.messageEn}
              onChange={e => setDraft(prev => ({ ...prev, messageEn: e.target.value }))}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {/* Banner Image Upload / URL */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              {bn ? 'গ্রিটিংস / ব্যানার ছবি URL অথবা ডিভাইস থেকে আপলোড করুন' : 'Greetings Picture URL or Upload from Device'}
            </label>
            {imageSizeKb !== null && (
              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                {bn ? `✓ ছবি প্রস্তুত (${imageSizeKb} KB)` : `✓ Image ready (${imageSizeKb} KB)`}
              </span>
            )}
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={draft.bannerImageUrl || ''}
              onChange={e => setDraft(prev => ({ ...prev, bannerImageUrl: e.target.value }))}
              placeholder="https://... or upload an image"
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            />
            <label className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
              {isCompressingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{isCompressingImage ? (bn ? 'প্রসেস হচ্ছে...' : 'Processing...') : bn ? 'ছবি আপলোড' : 'Upload Image'}</span>
              <input type="file" accept="image/*" onChange={handleBannerImageUpload} className="hidden" disabled={isCompressingImage} />
            </label>
            {draft.bannerImageUrl && (
              <button
                type="button"
                onClick={() => setDraft(prev => ({ ...prev, bannerImageUrl: '' }))}
                className="px-3 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{bn ? 'মুছুন' : 'Clear'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Date & Time Scheduling */}
        <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-black text-slate-800 dark:text-white flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-rose-600" />
              <span>{bn ? 'প্রদর্শনের তারিখ ও সময় নির্ধারণ (Schedule Start & End)' : 'Schedule Display Date & Time'}</span>
            </span>
            {(draft.startAt || draft.endAt) && (
              <button
                type="button"
                onClick={() => setDraft(prev => ({ ...prev, startAt: '', endAt: '' }))}
                className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
              >
                {bn ? 'সময়সীমা রিসেট করুন' : 'Clear Schedule'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {bn ? 'শুরুর তারিখ ও সময় (Start Date & Time)' : 'Start Date & Time'}
              </label>
              <input
                type="datetime-local"
                value={draft.startAt || ''}
                onChange={e => setDraft(prev => ({ ...prev, startAt: e.target.value }))}
                className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {bn ? 'শেষের তারিখ ও সময় (End Date & Time)' : 'End Date & Time'}
              </label>
              <input
                type="datetime-local"
                value={draft.endAt || ''}
                onChange={e => setDraft(prev => ({ ...prev, endAt: e.target.value }))}
                className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {bn
              ? 'তারিখ ফাঁকা রাখলে শুভেচ্ছাটি বন্ধ না করা পর্যন্ত Website ও Android App-এ প্রদর্শিত হবে।'
              : 'Leave dates empty to display immediately until manually turned off.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="submit"
            disabled={isSaving || isCompressingImage}
            className="flex-1 py-3.5 bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-700 hover:to-purple-700 text-white font-black text-sm rounded-2xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : !draft.enabled ? (
              <Rocket className="w-4 h-4" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>
              {!draft.enabled
                ? bn
                  ? 'চালু করে ওয়েবসাইটে লাইভ পাবলিশ করুন'
                  : 'Turn ON & Publish Live'
                : bn
                ? 'উৎসব শুভেচ্ছা সেভ ও লাইভ সিঙ্ক করুন'
                : 'Save & Sync Festival Greeting'}
            </span>
          </button>

          {!draft.enabled && (
            <button
              type="button"
              disabled={isSaving || isCompressingImage}
              onClick={(e) => handleSave(e, false)}
              className="px-4 py-3.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs rounded-2xl transition cursor-pointer shrink-0"
            >
              {bn ? 'বন্ধ অবস্থায়ই ড্রাফট সেভ' : 'Save as Draft (OFF)'}
            </button>
          )}
        </div>

        {savedBanner && (
          <div
            className={`p-3.5 rounded-xl text-xs font-black flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 border ${
              savedBanner.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-400 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
                : savedBanner.type === 'warning'
                ? 'bg-amber-50 dark:bg-amber-950/70 border-amber-400 dark:border-amber-700 text-amber-900 dark:text-amber-100'
                : 'bg-rose-50 dark:bg-rose-950/70 border-rose-400 dark:border-rose-700 text-rose-800 dark:text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {savedBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{savedBanner.text}</span>
            </div>
            {needsGoogleSync && savedBanner.type === 'warning' && (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleGoogleAdminCloudSync}
                className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{bn ? 'Google Admin দিয়ে স্থায়ী সিঙ্ক' : 'Sync with Google Admin'}</span>
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  );
};

