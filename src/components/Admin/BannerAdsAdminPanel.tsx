import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Calendar,
  CheckCircle2,
  Cloud,
  Edit3,
  Eye,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Monitor,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import {
  BannerAdItem,
  BannerDailyStat,
  BannerRotationSettings,
  DEFAULT_BANNER_ROTATION_SETTINGS,
} from '../../types/bannerAd';
import {
  computeBannerStatus,
  deleteBannerAd,
  fetchAllBannerAnalytics,
  saveBannerAd,
  saveBannerRotationSettings,
  subscribePublicBanners,
} from '../../services/bannerAdService';
import { HomepageBannerAdSlot } from '../Home/HomepageBannerAdSlot';
import { compressImageFileToDataUrl, estimateDataUrlBytes } from '../../utils/imageUtils';
import {
  auth,
  GoogleAuthProvider,
  isFirebaseAdminUser,
  onAuthStateChanged,
  signInWithPopup,
  uploadMediaToFirebaseStorage,
} from '../../lib/firebase';

const EMPTY_FORM: Partial<BannerAdItem> = {
  title: '',
  subtitle: '',
  mediaType: 'image',
  mediaUrl: '',
  posterUrl: '',
  mobileMediaUrl: '',
  linkUrl: '#/all-ads',
  openInNewTab: false,
  ctaLabelBn: '',
  ctaLabelEn: '',
  badgeTextBn: 'স্পনসর্ড',
  badgeTextEn: 'Sponsored',
  backgroundColor: '#0f172a',
  placement: 'homepage_above_welcome',
  isActive: true,
  priorityOrder: 1,
  startAt: '',
  endAt: '',
  autoplay: true,
  muted: true,
  loop: true,
  durationSeconds: 7,
};

export const BannerAdsAdminPanel: React.FC = () => {
  const { language } = useMarket();
  const bn = language === 'bn';

  const [banners, setBanners] = useState<BannerAdItem[]>([]);
  const [rotationSettings, setRotationSettings] = useState<BannerRotationSettings>(
    DEFAULT_BANNER_ROTATION_SETTINGS
  );
  const [analytics, setAnalytics] = useState<BannerDailyStat[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'scheduled' | 'paused' | 'expired'>('all');

  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<BannerAdItem>>(EMPTY_FORM);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingRotation, setIsSavingRotation] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [fbAdminReady, setFbAdminReady] = useState(() => isFirebaseAdminUser(auth.currentUser));

  const mediaInputRef = useRef<HTMLInputElement>(null);
  const posterInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, u => {
      setFbAdminReady(isFirebaseAdminUser(u));
    });
    const unsubBanners = subscribePublicBanners(payload => {
      setBanners(payload.banners || []);
      setRotationSettings(payload.rotationSettings || DEFAULT_BANNER_ROTATION_SETTINGS);
    });
    loadAnalytics();
    return () => {
      unsubAuth();
      unsubBanners();
    };
  }, []);

  const loadAnalytics = async () => {
    const list = await fetchAllBannerAnalytics();
    setAnalytics(list);
  };

  const handleGoogleVerify = async () => {
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      setFbAdminReady(isFirebaseAdminUser(cred.user));
    } catch (e: any) {
      setStatusMsg({ type: 'err', text: e?.message || 'Google verification failed.' });
    }
  };

  const handleFileUpload = async (file: File, field: 'mediaUrl' | 'posterUrl') => {
    if (!file) return;
    setStatusMsg(null);

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');

    if (field === 'mediaUrl' && form.mediaType === 'video') {
      if (!isVideo && !['video/mp4', 'video/webm'].includes(file.type)) {
        setStatusMsg({
          type: 'err',
          text: bn
            ? 'অনুগ্রহ করে MP4 বা WebM ভিডিও ফাইল নির্বাচন করুন।'
            : 'Please select a valid MP4 or WebM video file.',
        });
        return;
      }
      if (file.size > 25 * 1024 * 1024) {
        setStatusMsg({
          type: 'err',
          text: bn
            ? 'ভিডিও সাইজ ২৫ MB-এর নিচে হতে হবে।'
            : 'Video file must be under 25 MB.',
        });
        return;
      }

      try {
        setUploadProgress(5);
        const url = await uploadMediaToFirebaseStorage(file, 'banners', pct =>
          setUploadProgress(pct)
        );
        setForm(prev => ({ ...prev, mediaUrl: url }));
        setUploadProgress(null);
        setStatusMsg({
          type: 'ok',
          text: bn ? 'ভিডিও Firebase Storage-এ সফলভাবে আপলোড হয়েছে।' : 'Video uploaded to Firebase Storage.',
        });
      } catch (err: any) {
        setUploadProgress(null);
        setStatusMsg({
          type: 'err',
          text: bn
            ? `ভিডিও স্টোরেজ আপলোড ব্যর্থ হয়েছে (${err?.code || 'Storage Not Enabled'})। অনুগ্রহ করে Firebase Storage চালু করুন অথবা সরাসরি MP4/WebM CDN লিংক পেস্ট করুন।`
            : `Video Storage upload failed (${err?.code || 'check rules/bucket'}). Enable Firebase Storage or paste a direct HTTPS MP4/WebM URL.`,
        });
      }
      return;
    }

    if (!isImage) {
      setStatusMsg({
        type: 'err',
        text: bn
          ? 'অনুগ্রহ করে সঠিক ছবি (PNG, JPG, WebP, SVG) দিন।'
          : 'Please choose a valid image file (PNG, JPG, WebP, SVG).',
      });
      return;
    }

    try {
      setUploadProgress(15);
      // Try Firebase Storage first if verified Firebase Admin, fall back seamlessly to compressed Data URL
      if (fbAdminReady) {
        try {
          const storageUrl = await uploadMediaToFirebaseStorage(file, 'banners', pct =>
            setUploadProgress(pct)
          );
          setForm(prev => ({ ...prev, [field]: storageUrl }));
          setUploadProgress(null);
          return;
        } catch {
          // Seamless fallback to ultra-compressed WebP/JPEG data URL
        }
      }

      const compressed = await compressImageFileToDataUrl(file, {
        maxWidth: 1600,
        maxHeight: 320,
        maxDataUrlLength: 260_000,
      });
      const kb = Math.round(estimateDataUrlBytes(compressed) / 1024);
      setForm(prev => ({ ...prev, [field]: compressed }));
      setUploadProgress(null);
      setStatusMsg({
        type: 'ok',
        text: bn
          ? `ছবি অপ্টিমাইজ করে প্রিভিউতে যুক্ত হয়েছে (${kb} KB)।`
          : `Image optimized and staged for preview (${kb} KB).`,
      });
    } catch (err: any) {
      setUploadProgress(null);
      setStatusMsg({
        type: 'err',
        text: err?.message || (bn ? 'ছবি প্রসেস করা যায়নি।' : 'Failed to process image.'),
      });
    }
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title?.trim() || !form.mediaUrl?.trim()) {
      setStatusMsg({
        type: 'err',
        text: bn ? 'ব্যানার শিরোনাম ও মিডিয়া (ছবি/ভিডিও) অবশ্যই দিতে হবে।' : 'Banner title and media URL/file are required.',
      });
      return;
    }
    setIsSaving(true);
    setStatusMsg(null);
    const res = await saveBannerAd({
      ...(form as any),
      id: editingBannerId || undefined,
      priorityOrder: Number(form.priorityOrder) || banners.length + 1,
    });
    setIsSaving(false);

    if (res.success) {
      setStatusMsg({
        type: 'ok',
        text:
          res.error ||
          (bn ? 'ব্যানার অ্যাড সফলভাবে সংরক্ষণ ও পাবলিশ হয়েছে!' : 'Banner ad saved and synced successfully!'),
      });
      setEditingBannerId(null);
      setForm({ ...EMPTY_FORM, priorityOrder: banners.length + 2 });
    } else {
      setStatusMsg({ type: 'err', text: res.error || 'Failed to save banner.' });
    }
  };

  const handleEdit = (banner: BannerAdItem) => {
    setEditingBannerId(banner.id);
    setForm({ ...banner });
    setStatusMsg(null);
  };

  const handleToggleActive = async (banner: BannerAdItem) => {
    await saveBannerAd({ ...banner, isActive: !banner.isActive });
  };

  const handleMovePriority = async (banner: BannerAdItem, dir: -1 | 1) => {
    const nextOrder = Math.max(1, (Number(banner.priorityOrder) || 1) + dir);
    await saveBannerAd({ ...banner, priorityOrder: nextOrder });
  };

  const handleDelete = async (bannerId: string) => {
    await deleteBannerAd(bannerId);
    if (editingBannerId === bannerId) {
      setEditingBannerId(null);
      setForm(EMPTY_FORM);
    }
  };

  const handleSaveRotation = async () => {
    setIsSavingRotation(true);
    await saveBannerRotationSettings(rotationSettings);
    setIsSavingRotation(false);
    setStatusMsg({
      type: 'ok',
      text: bn ? 'রোটেশন ও স্লট সেটিংস আপডেট হয়েছে।' : 'Banner rotation settings updated.',
    });
  };

  const bannerTotalsMap = useMemo(() => {
    const map = new Map<string, { views: number; uniqueViews: number; clicks: number; webViews: number; androidViews: number }>();
    for (const s of analytics) {
      const cur = map.get(s.bannerId) || { views: 0, uniqueViews: 0, clicks: 0, webViews: 0, androidViews: 0 };
      cur.views += s.views || 0;
      cur.uniqueViews += s.uniqueViews || 0;
      cur.clicks += s.clicks || 0;
      cur.webViews += s.webViews || 0;
      cur.androidViews += s.androidViews || 0;
      map.set(s.bannerId, cur);
    }
    return map;
  }, [analytics]);

  const filteredBanners = useMemo(() => {
    return banners.filter(b => {
      if (statusFilter === 'all') return true;
      return computeBannerStatus(b) === statusFilter;
    });
  }, [banners, statusFilter]);

  const previewBannerObj: BannerAdItem[] = form.mediaUrl?.trim()
    ? [
        {
          ...(EMPTY_FORM as BannerAdItem),
          ...(form as BannerAdItem),
          id: editingBannerId || 'preview_draft',
          title: form.title || (bn ? 'প্রিভিউ ব্যানার' : 'Preview Banner'),
          mediaUrl: form.mediaUrl,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header & Auth Cloud Badge */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="bg-red-100 dark:bg-red-950 text-[#FF0000] dark:text-red-400 text-[11px] font-black px-2.5 py-0.5 rounded-full border border-red-200 dark:border-red-800">
              1600 × 160 Slim Banner Slot
            </span>
            <span className="text-[11px] font-bold text-slate-400">
              {bn ? 'নোটিশ বারের নিচে • ওয়েলকাম বারের উপরে' : 'Below Notice Bar • Above Welcome Bar'}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-1">
            {bn ? 'হোমপেজ ব্যানার অ্যাড ও রোটেশন ম্যানেজার' : 'Homepage Banner Ad & Rotation Manager'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {bn
              ? 'ছবি ও ভিডিও প্রমোশনাল ব্যানার আপলোড, শিডিউল, প্রায়োরিটি রোটেশন ও ক্লিক-ভিউ অ্যানালিটিক্স নিয়ন্ত্রণ করুন।'
              : 'Manage responsive image & video banner ads, date scheduling, rotation cadence, and live CTR analytics.'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {fbAdminReady ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold">
              <Cloud className="w-3.5 h-3.5" />
              <span>{bn ? 'Firebase Cloud সিঙ্ক সক্রিয়' : 'Firebase Sync Active'}</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={handleGoogleVerify}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-black transition cursor-pointer border border-amber-300"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>{bn ? 'Google Admin সিঙ্ক চালু করুন' : 'Connect Firebase Admin Sync'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadAnalytics}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{bn ? 'অ্যানালিটিক্স রিফ্রেশ' : 'Refresh Stats'}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bold border flex items-center gap-2 ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800'
              : 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-300 dark:border-red-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Editor + Live Responsive Preview */}
      <form
        onSubmit={handleSaveBanner}
        className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-5"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            {editingBannerId ? <Edit3 className="w-4 h-4 text-amber-500" /> : <Plus className="w-4 h-4 text-[#FF0000]" />}
            <span>
              {editingBannerId
                ? bn
                  ? 'ব্যানার এডিট করুন'
                  : 'Edit Banner Ad'
                : bn
                ? 'নতুন ব্যানার অ্যাড যুক্ত করুন'
                : 'Create New Banner Ad'}
            </span>
          </h3>
          {editingBannerId && (
            <button
              type="button"
              onClick={() => {
                setEditingBannerId(null);
                setForm(EMPTY_FORM);
              }}
              className="text-xs font-bold text-slate-500 hover:text-red-600 cursor-pointer"
            >
              {bn ? 'নতুন তৈরি করুন ✕' : 'Cancel Edit ✕'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Form Fields */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {bn ? 'ব্যানার শিরোনাম *' : 'Banner Title *'}
                </label>
                <input
                  type="text"
                  required
                  value={form.title || ''}
                  onChange={e => setForm(prev => ({ ...prev, title: e.target.value }))}
                  placeholder={bn ? 'যেমন: মেগা মোবাইল মেলা অফার' : 'e.g. Mega Summer Electronics Deal'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {bn ? 'সংক্ষিপ্ত উপ-শিরোনাম (ঐচ্ছিক)' : 'Subtitle Overlay (Optional)'}
                </label>
                <input
                  type="text"
                  value={form.subtitle || ''}
                  onChange={e => setForm(prev => ({ ...prev, subtitle: e.target.value }))}
                  placeholder={bn ? 'ছবির উপর টেক্সট না চাইলে ফাঁকা রাখুন' : 'Leave blank for clean artwork only'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
            </div>

            {/* Media Type + Upload */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  {bn ? 'মিডিয়া ফরম্যাট (1600×160 রেকমেন্ডেড)' : 'Banner Creative (1600×160 Recommended)'}
                </span>
                <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5">
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, mediaType: 'image' }))}
                    className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      form.mediaType !== 'video'
                        ? 'bg-[#FF0000] text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{bn ? 'ইমেজ ব্যানার' : 'Image'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, mediaType: 'video' }))}
                    className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      form.mediaType === 'video'
                        ? 'bg-[#FF0000] text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5" />
                    <span>{bn ? 'ভিডিও ব্যানার' : 'Video (MP4/WebM)'}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  required
                  value={form.mediaUrl || ''}
                  onChange={e => setForm(prev => ({ ...prev, mediaUrl: e.target.value }))}
                  placeholder={
                    form.mediaType === 'video'
                      ? 'https://.../banner.mp4'
                      : bn
                      ? 'ছবি আপলোড করুন অথবা HTTPS URL দিন...'
                      : 'Upload image or paste HTTPS image URL...'
                  }
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
                <input
                  ref={mediaInputRef}
                  type="file"
                  accept={form.mediaType === 'video' ? 'video/mp4,video/webm' : 'image/*'}
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f, 'mediaUrl');
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => mediaInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{bn ? 'ফাইল আপলোড' : 'Upload File'}</span>
                </button>
              </div>

              {uploadProgress !== null && (
                <div className="space-y-1">
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  <p className="text-[11px] font-bold text-emerald-600">Uploading {uploadProgress}%...</p>
                </div>
              )}

              {form.mediaType === 'video' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.posterUrl || ''}
                      onChange={e => setForm(prev => ({ ...prev, posterUrl: e.target.value }))}
                      placeholder={bn ? 'ভিডিও পোস্টার ইমেজ URL (ঐচ্ছিক)' : 'Poster Fallback Image URL'}
                      className="flex-1 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <input
                      ref={posterInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) handleFileUpload(f, 'posterUrl');
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => posterInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-xs font-bold cursor-pointer"
                    >
                      Poster
                    </button>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.autoplay !== false}
                        onChange={e => setForm(prev => ({ ...prev, autoplay: e.target.checked }))}
                      />
                      <span>Autoplay</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.muted !== false}
                        onChange={e => setForm(prev => ({ ...prev, muted: e.target.checked }))}
                      />
                      <span>Muted</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.loop !== false}
                        onChange={e => setForm(prev => ({ ...prev, loop: e.target.checked }))}
                      />
                      <span>Loop</span>
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Link, CTA, Badge */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {bn ? 'ক্লিক লিংক (Target URL)' : 'Destination Link'}
                </label>
                <input
                  type="text"
                  value={form.linkUrl || ''}
                  onChange={e => setForm(prev => ({ ...prev, linkUrl: e.target.value }))}
                  placeholder="#/all-ads or https://..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {bn ? 'CTA বাটন টেক্সট (ঐচ্ছিক)' : 'CTA Button Label'}
                </label>
                <input
                  type="text"
                  value={bn ? form.ctaLabelBn || '' : form.ctaLabelEn || ''}
                  onChange={e =>
                    setForm(prev => ({
                      ...prev,
                      ...(bn ? { ctaLabelBn: e.target.value } : { ctaLabelEn: e.target.value }),
                    }))
                  }
                  placeholder={bn ? 'যেমন: এখনই দেখুন' : 'e.g. Shop Now'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {bn ? 'ব্যাজ লেবেল' : 'Badge Label'}
                </label>
                <input
                  type="text"
                  value={bn ? form.badgeTextBn || '' : form.badgeTextEn || ''}
                  onChange={e =>
                    setForm(prev => ({
                      ...prev,
                      ...(bn ? { badgeTextBn: e.target.value } : { badgeTextEn: e.target.value }),
                    }))
                  }
                  placeholder="Sponsored"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
            </div>

            {/* Schedule, Order & Status */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {bn ? 'শুরুর সময়' : 'Start Date/Time'}
                </label>
                <input
                  type="datetime-local"
                  value={form.startAt ? form.startAt.slice(0, 16) : ''}
                  onChange={e =>
                    setForm(prev => ({
                      ...prev,
                      startAt: e.target.value ? new Date(e.target.value).toISOString() : '',
                    }))
                  }
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {bn ? 'শেষের সময়' : 'End Date/Time'}
                </label>
                <input
                  type="datetime-local"
                  value={form.endAt ? form.endAt.slice(0, 16) : ''}
                  onChange={e =>
                    setForm(prev => ({
                      ...prev,
                      endAt: e.target.value ? new Date(e.target.value).toISOString() : '',
                    }))
                  }
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {bn ? 'অর্ডার (Priority)' : 'Order'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={form.priorityOrder ?? 1}
                  onChange={e => setForm(prev => ({ ...prev, priorityOrder: Number(e.target.value) || 1 }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {bn ? 'স্লাইড সময় (সেকেন্ড)' : 'Slide Duration (s)'}
                </label>
                <input
                  type="number"
                  min={3}
                  max={60}
                  value={form.durationSeconds ?? 7}
                  onChange={e => setForm(prev => ({ ...prev, durationSeconds: Number(e.target.value) || 7 }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-4 text-xs font-bold text-slate-700 dark:text-slate-200">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.isActive)}
                    onChange={e => setForm(prev => ({ ...prev, isActive: e.target.checked }))}
                  />
                  <span>{bn ? 'সাথে সাথে সক্রিয় (Active) রাখুন' : 'Active / Published'}</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.openInNewTab)}
                    onChange={e => setForm(prev => ({ ...prev, openInNewTab: e.target.checked }))}
                  />
                  <span>{bn ? 'নতুন ট্যাবে খুলুন' : 'Open External in New Tab'}</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2.5 rounded-xl bg-[#FF0000] hover:bg-[#CC0000] disabled:opacity-60 text-white font-black text-xs shadow-sm transition inline-flex items-center gap-2 cursor-pointer"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>
                  {editingBannerId
                    ? bn
                      ? 'পরিবর্তন সেভ করুন'
                      : 'Update Banner'
                    : bn
                    ? 'ব্যানার সেভ ও পাবলিশ করুন'
                    : 'Save & Publish Banner'}
                </span>
              </button>
            </div>
          </div>

          {/* Live Responsive Preview Frame */}
          <div className="lg:col-span-5 bg-slate-950 text-white rounded-2xl p-4 border border-slate-800 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-400">
                {bn ? 'লাইভ প্রিভিউ (সেভ করার আগে)' : 'Live Pre-Publish Preview'}
              </span>
              <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-0.5">
                {([
                  { id: 'desktop', icon: Monitor, label: 'Desktop' },
                  { id: 'tablet', icon: Tablet, label: 'Tablet' },
                  { id: 'mobile', icon: Smartphone, label: 'Mobile' },
                ] as const).map(d => {
                  const Icon = d.icon;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setPreviewDevice(d.id)}
                      className={`px-2 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                        previewDevice === d.id ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{d.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className={`mx-auto transition-all duration-200 bg-slate-900 p-2 rounded-xl border border-slate-800 ${
                previewDevice === 'mobile'
                  ? 'w-[280px]'
                  : previewDevice === 'tablet'
                  ? 'w-[380px] max-w-full'
                  : 'w-full'
              }`}
            >
              {previewBannerObj.length > 0 ? (
                <HomepageBannerAdSlot
                  previewBanners={previewBannerObj}
                  previewRotationSettings={rotationSettings}
                  isPreviewMode
                  previewDevice={previewDevice}
                />
              ) : (
                <div className="h-[110px] rounded-lg border border-dashed border-slate-700 flex flex-col items-center justify-center text-slate-400 text-xs text-center px-3">
                  <ImageIcon className="w-6 h-6 mb-1.5 text-slate-500" />
                  <span>
                    {bn
                      ? 'ছবি বা ভিডিও যুক্ত করলে এখানে ডেস্কটপ/মোবাইল প্রিভিউ দেখাবে'
                      : 'Upload or paste a banner image/video to inspect live preview'}
                  </span>
                </div>
              )}

              {/* Context Reference Showing Placement Right Above Welcome Bar */}
              <div className="mt-2 rounded-lg bg-[#FF0000] px-3 py-1.5 text-white flex items-center justify-between text-[10px] font-black opacity-85">
                <span className="truncate">Buy Sell &amp; Exchange — MarketBD.Net</span>
                <span className="bg-[#FFC800] text-slate-950 px-1.5 py-0.5 rounded shrink-0">
                  Post Ad
                </span>
              </div>
            </div>

            <p className="text-[11px] text-slate-400">
              {bn
                ? 'এই প্রিভিউ অনুযায়ী ব্যানারটি Notice Bar-এর নিচে এবং লাল Welcome Bar-এর ঠিক উপরে দেখাবে।'
                : 'Positioned strictly below Notice Bar and immediately above the original Red Welcome Bar.'}
            </p>
          </div>
        </div>
      </form>

      {/* Rotation & Slot Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-slate-700 dark:text-slate-200">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#FF0000]" />
            <span>{bn ? 'ডিফল্ট রোটেশন:' : 'Rotation Interval (s):'}</span>
            <input
              type="number"
              min={3}
              max={30}
              value={rotationSettings.rotationIntervalSec}
              onChange={e =>
                setRotationSettings(prev => ({
                  ...prev,
                  rotationIntervalSec: Number(e.target.value) || 6,
                }))
              }
              className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-black"
            />
          </div>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={rotationSettings.pauseOnHover}
              onChange={e => setRotationSettings(prev => ({ ...prev, pauseOnHover: e.target.checked }))}
            />
            <span>{bn ? 'হোভার করলে পজ' : 'Pause on Hover'}</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={rotationSettings.showSponsoredLabel}
              onChange={e =>
                setRotationSettings(prev => ({ ...prev, showSponsoredLabel: e.target.checked }))
              }
            />
            <span>{bn ? 'Sponsored লেবেল' : 'Show Sponsored'}</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={rotationSettings.showArrows}
              onChange={e => setRotationSettings(prev => ({ ...prev, showArrows: e.target.checked }))}
            />
            <span>{bn ? 'তীর বাটন' : 'Arrows'}</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={rotationSettings.showDots}
              onChange={e => setRotationSettings(prev => ({ ...prev, showDots: e.target.checked }))}
            />
            <span>{bn ? 'ডট ইনডিকেটর' : 'Dots'}</span>
          </label>
        </div>

        <button
          type="button"
          onClick={handleSaveRotation}
          disabled={isSavingRotation}
          className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer self-start lg:self-auto"
        >
          {isSavingRotation ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>{bn ? 'রোটেশন সেভ করুন' : 'Save Rotation Settings'}</span>
        </button>
      </div>

      {/* Banner Inventory & Performance Table */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-emerald-600" />
            <span>
              {bn
                ? `সকল ব্যানার ও অ্যানালিটিক্স (${banners.length})`
                : `Banners & Performance (${banners.length})`}
            </span>
          </h3>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(['all', 'active', 'scheduled', 'paused', 'expired'] as const).map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#FF0000] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {filteredBanners.length === 0 ? (
          <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400">
            {bn
              ? 'এই ফিল্টারে কোনো ব্যানার পাওয়া যায়নি। নতুন ব্যানার যুক্ত করুন।'
              : 'No banners found in this filter. Create a banner above to publish.'}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredBanners.map(banner => {
              const st = computeBannerStatus(banner);
              const stats = bannerTotalsMap.get(banner.id) || {
                views: 0,
                uniqueViews: 0,
                clicks: 0,
                webViews: 0,
                androidViews: 0,
              };
              const ctr = stats.views > 0 ? ((stats.clicks / stats.views) * 100).toFixed(2) : '0.00';

              return (
                <div
                  key={banner.id}
                  className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-36 h-14 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-950 shrink-0 flex items-center justify-center">
                      {banner.mediaType === 'video' ? (
                        <video
                          src={banner.mediaUrl}
                          poster={banner.posterUrl}
                          muted
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img
                          src={banner.mediaUrl}
                          alt={banner.title}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                          {banner.title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            st === 'active'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              : st === 'scheduled'
                              ? 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
                              : st === 'paused'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {st}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                          #{banner.priorityOrder} • {banner.mediaType.toUpperCase()}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200">
                          <Eye className="w-3.5 h-3.5 text-sky-500" />
                          {stats.views.toLocaleString()} views ({stats.uniqueViews.toLocaleString()} unique)
                        </span>
                        <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200">
                          <MousePointerClick className="w-3.5 h-3.5 text-emerald-500" />
                          {stats.clicks.toLocaleString()} clicks • CTR {ctr}%
                        </span>
                        {(banner.startAt || banner.endAt) && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {banner.startAt ? banner.startAt.slice(0, 10) : 'Now'} →{' '}
                            {banner.endAt ? banner.endAt.slice(0, 10) : '∞'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleMovePriority(banner, -1)}
                      title="Move up"
                      className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMovePriority(banner, 1)}
                      title="Move down"
                      className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(banner)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                        banner.isActive
                          ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      {banner.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{banner.isActive ? (bn ? 'পজ' : 'Pause') : bn ? 'চালু' : 'Activate'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEdit(banner)}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-amber-500 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{bn ? 'এডিট' : 'Edit'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(banner.id)}
                      className="p-2 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 hover:bg-red-100 border border-red-200 dark:border-red-800 cursor-pointer"
                      title={bn ? 'ডিলিট' : 'Delete'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
