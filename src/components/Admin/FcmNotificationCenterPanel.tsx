import React, { useEffect, useState } from 'react';
import {
  BellRing,
  Send,
  Smartphone,
  Globe,
  ShieldCheck,
  RefreshCw,
  KeyRound,
  Save,
  CheckCircle2,
  AlertTriangle,
  Users,
  Filter,
  Lock
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { auth, db, doc, safeFirestoreSetDoc, isFirebaseAdminUser, isValidFirestoreDocId } from '../../lib/firebase';
import { PushEventCategory } from '../../services/pushNotificationService';
import { getAdminAuthToken, verifyAdminPassword } from '../../utils/adminAuth';

interface PushTokenRow {
  tokenPreview: string;
  userId?: string;
  platform: 'web' | 'android';
  deviceName?: string;
  appVersion?: string;
  isActive?: boolean;
  registeredAt?: string;
  lastSeenAt?: string;
}

interface PushHistoryRow {
  id: string;
  category: PushEventCategory;
  targetUserId?: string | null;
  broadcast: boolean;
  title: string;
  body: string;
  route: string;
  deliveryStatus: string;
  deliveryMode?: string;
  fcmSuccessCount?: number;
  smsSpent?: number;
  createdAt?: string;
}

const ROUTE_PRESETS = [
  { value: '#/home', labelBn: 'হোম পেজ (Home)', labelEn: 'Home Page (#/home)' },
  { value: '#/dashboard/ads', labelBn: 'আমার বিজ্ঞাপন (My Ads)', labelEn: 'My Ads (#/dashboard/ads)' },
  { value: '#/dashboard/payments', labelBn: 'পেমেন্ট স্ট্যাটাস (Payments)', labelEn: 'Payments (#/dashboard/payments)' },
  { value: '#/dashboard/notifications', labelBn: 'নোটিফিকেশনস (Notifications)', labelEn: 'Notifications (#/dashboard/notifications)' },
  { value: '#/chat', labelBn: 'চ্যাট ইনবক্স (Chat Inbox)', labelEn: 'Chat Inbox (#/chat)' }
];

const CATEGORY_FILTER_OPTIONS: { id: 'all' | PushEventCategory; label: string }[] = [
  { id: 'all', label: 'All Events' },
  { id: 'ad_live', label: 'ad_live' },
  { id: 'ad_rejected', label: 'ad_rejected' },
  { id: 'new_message', label: 'new_message' },
  { id: 'payment_status', label: 'payment_status' },
  { id: 'ad_sold', label: 'ad_sold' },
  { id: 'ad_expired', label: 'ad_expired' },
  { id: 'account_security', label: 'account_security' },
  { id: 'admin_announcement', label: 'admin_announcement' }
];

export const FcmNotificationCenterPanel: React.FC = () => {
  const { language, currentUser } = useMarket();
  const bn = language === 'bn';

  const [loading, setLoading] = useState(true);
  const [configState, setConfigState] = useState<{
    vapidPublicKey: string;
    hasServiceAccount: boolean;
    hasLegacyServerKey: boolean;
    transportMode: string;
    webTokenCount: number;
    androidTokenCount: number;
    historyCount: number;
  }>({
    vapidPublicKey: '',
    hasServiceAccount: false,
    hasLegacyServerKey: false,
    transportMode: 'realtime_sse_and_job',
    webTokenCount: 0,
    androidTokenCount: 0,
    historyCount: 0
  });

  const [tokens, setTokens] = useState<PushTokenRow[]>([]);
  const [history, setHistory] = useState<PushHistoryRow[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'all' | PushEventCategory>('all');

  // Admin auth prompt state if session token was cleared after refresh
  const [needsAdminPass, setNeedsAdminPass] = useState(false);
  const [adminPassInput, setAdminPassInput] = useState('');
  const [adminPassError, setAdminPassError] = useState('');

  // Announcement / Targeted Push Form
  const [targetMode, setTargetMode] = useState<'broadcast' | 'targeted'>('broadcast');
  const [targetUserInput, setTargetUserInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [bodyInput, setBodyInput] = useState('');
  const [routeInput, setRouteInput] = useState('#/home');
  const [sendingPush, setSendingPush] = useState(false);
  const [pushResultMsg, setPushResultMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Free FCM Credentials Form (never prefills secrets)
  const [vapidInput, setVapidInput] = useState('');
  const [serviceAccountInput, setServiceAccountInput] = useState('');
  const [legacyKeyInput, setLegacyKeyInput] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const buildHeaders = (withJson = false): Record<string, string> => {
    const h: Record<string, string> = {};
    if (withJson) h['Content-Type'] = 'application/json';
    const token = getAdminAuthToken();
    if (token) h['Authorization'] = `Bearer ${token}`;
    if (currentUser?.id) h['x-user-id'] = currentUser.id;
    return h;
  };

  const loadPushCenterData = async () => {
    setLoading(true);
    try {
      const [cfgRes, histRes] = await Promise.all([
        fetch('/api/push?action=get_config', { cache: 'no-store' }),
        fetch('/api/push?action=history', { cache: 'no-store', headers: buildHeaders() })
      ]);
      if (cfgRes.ok) {
        const cfg = await cfgRes.json();
        setConfigState({
          vapidPublicKey: String(cfg?.vapidPublicKey || ''),
          hasServiceAccount: Boolean(cfg?.hasServiceAccount),
          hasLegacyServerKey: Boolean(cfg?.hasLegacyServerKey),
          transportMode: String(cfg?.transportMode || 'realtime_sse_and_job'),
          webTokenCount: Number(cfg?.webTokenCount || 0),
          androidTokenCount: Number(cfg?.androidTokenCount || 0),
          historyCount: Number(cfg?.historyCount || 0)
        });
        if (cfg?.vapidPublicKey) setVapidInput(String(cfg.vapidPublicKey));
      }
      if (histRes.status === 401) {
        setNeedsAdminPass(true);
      } else if (histRes.ok) {
        setNeedsAdminPass(false);
        const h = await histRes.json();
        setTokens(Array.isArray(h?.tokens) ? h.tokens : []);
        setHistory(Array.isArray(h?.history) ? h.history : []);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPushCenterData();
    const onUnlocked = () => {
      setNeedsAdminPass(false);
      loadPushCenterData();
    };
    window.addEventListener('marketbd:admin_session_unlocked', onUnlocked);
    return () => window.removeEventListener('marketbd:admin_session_unlocked', onUnlocked);
  }, []);

  const handleUnlockSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminPassError('');
    const ok = await verifyAdminPassword(adminPassInput.trim());
    if (!ok) {
      setAdminPassError(bn ? 'অ্যাডমিন পাসকোড সঠিক নয়।' : 'Invalid admin passcode.');
      return;
    }
    setAdminPassInput('');
    setNeedsAdminPass(false);
    await loadPushCenterData();
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = titleInput.trim();
    const cleanBody = bodyInput.trim();
    if (!cleanTitle || !cleanBody) {
      setPushResultMsg({
        ok: false,
        text: bn ? 'শিরোনাম ও বার্তা দুটিই লিখুন।' : 'Please enter both notification title and body.'
      });
      return;
    }

    const cleanTarget = targetUserInput.trim();
    if (targetMode === 'targeted' && !cleanTarget) {
      setPushResultMsg({
        ok: false,
        text: bn ? 'নির্দিষ্ট কাস্টমারের User ID, ফোন বা ইমেইল দিন।' : 'Enter target customer User ID, phone, or email.'
      });
      return;
    }

    setSendingPush(true);
    setPushResultMsg(null);
    const isBroadcast = targetMode === 'broadcast';
    const dedupKey = `admin_ann_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    try {
      const res = await fetch('/api/push', {
        method: 'POST',
        headers: buildHeaders(true),
        body: JSON.stringify({
          action: 'send',
          category: 'admin_announcement',
          broadcast: isBroadcast,
          targetUserId: !isBroadcast ? cleanTarget : undefined,
          targetPhone: !isBroadcast && /^[\d+]{6,}$/.test(cleanTarget) ? cleanTarget : undefined,
          targetEmail: !isBroadcast && cleanTarget.includes('@') ? cleanTarget : undefined,
          title: cleanTitle,
          body: cleanBody,
          route: routeInput || '#/home',
          entityId: dedupKey,
          dedupKey
        })
      });
      if (res.status === 401) {
        setNeedsAdminPass(true);
        setPushResultMsg({
          ok: false,
          text: bn ? 'ব্রডকাস্ট পাঠাতে এডমিন পাসকোড আনলক করুন।' : 'Unlock admin session passcode to send broadcasts.'
        });
        return;
      }
      const json = await res.json().catch(() => ({}));

      // Sync to Firestore user_notifications when Firebase Auth Admin session is active
      if (isFirebaseAdminUser(auth.currentUser) && isValidFirestoreDocId(dedupKey)) {
        const targetIdForRule = (isBroadcast ? 'all' : cleanTarget).slice(0, 128);
        if (targetIdForRule && cleanTitle && cleanBody) {
          await safeFirestoreSetDoc(
            doc(db, 'user_notifications', dedupKey),
            {
              id: dedupKey,
              userId: targetIdForRule,
              type: 'admin_announcement',
              title: cleanTitle.slice(0, 200),
              message: cleanBody.slice(0, 1000),
              link: String(routeInput || '#/home').slice(0, 300),
              isRead: false,
              createdBy: String(currentUser?.email || 'admin').slice(0, 150),
              createdAt: new Date().toISOString()
            },
            { merge: true }
          ).catch(() => {});
        }
      }

      if (json?.ok) {
        setPushResultMsg({
          ok: true,
          text: bn
            ? `✓ ফ্রি পুশ নোটিফিকেশন পাঠানো হয়েছে! (স্ট্যাটাস: ${json.deliveryStatus || 'queued'}, SMS খরচ: ৳0)`
            : `✓ Free push notification dispatched! (Status: ${json.deliveryStatus || 'queued'}, SMS spent: ৳0)`
        });
        setTitleInput('');
        setBodyInput('');
        await loadPushCenterData();
      } else {
        setPushResultMsg({
          ok: false,
          text: json?.error || (bn ? 'পুশ পাঠানো যায়নি।' : 'Failed to send push notification.')
        });
      }
    } catch {
      setPushResultMsg({
        ok: false,
        text: bn ? 'সার্ভারে সংযোগ করা যায়নি।' : 'Could not reach /api/push.'
      });
    } finally {
      setSendingPush(false);
    }
  };

  const handleSaveFcmConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigMsg(null);
    try {
      const payload: Record<string, any> = {
        action: 'save_config',
        vapidPublicKey: vapidInput.trim()
      };
      if (serviceAccountInput.trim()) {
        payload.serviceAccountJson = serviceAccountInput.trim();
      }
      if (legacyKeyInput.trim()) {
        payload.legacyServerKey = legacyKeyInput.trim();
      }

      const res = await fetch('/api/push', {
        method: 'POST',
        headers: buildHeaders(true),
        body: JSON.stringify(payload)
      });
      if (res.status === 401) {
        setNeedsAdminPass(true);
        setConfigMsg({
          ok: false,
          text: bn ? 'কনফিগারেশন সেভ করতে এডমিন পাসকোড আনলক করুন।' : 'Unlock admin session passcode to save config.'
        });
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (json?.ok) {
        setServiceAccountInput('');
        setLegacyKeyInput('');
        setConfigMsg({
          ok: true,
          text: bn
            ? '✓ FCM কী সফলভাবে সেভ হয়েছে (গোপন কী নিরাপদে এনক্রিপ্টেড)।'
            : '✓ FCM credentials saved safely.'
        });
        await loadPushCenterData();
      } else {
        setConfigMsg({
          ok: false,
          text: json?.error || (bn ? 'সেভ করতে সমস্যা হয়েছে।' : 'Failed to save config.')
        });
      }
    } catch {
      setConfigMsg({
        ok: false,
        text: bn ? 'সার্ভারে সংযোগ ব্যর্থ হয়েছে।' : 'Network error saving config.'
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const filteredHistory = history.filter(item =>
    categoryFilter === 'all' ? true : item.category === categoryFilter
  );

  const webTokenCount = tokens.length > 0 ? tokens.filter(t => t.platform === 'web').length : configState.webTokenCount;
  const androidTokenCount = tokens.length > 0 ? tokens.filter(t => t.platform === 'android').length : configState.androidTokenCount;
  const totalHistoryCount = history.length > 0 ? history.length : configState.historyCount;
  const isFcmServerReady = configState.hasServiceAccount || configState.hasLegacyServerKey;

  return (
    <div
      id="admin-fcm-push-center"
      className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="p-3 bg-red-50 dark:bg-red-950/60 text-red-600 rounded-2xl border border-red-200 dark:border-red-900 shrink-0">
            <BellRing className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                {bn
                  ? '৬. ফ্রি Firebase Cloud Messaging (FCM) পুশ নোটিফিকেশন সেন্টার'
                  : '6. Free Firebase Cloud Messaging (FCM) Push Center'}
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                  isFcmServerReady
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {isFcmServerReady ? 'FCM Server Ready' : 'SSE + Android Sync Active'}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                SMS Cost: ৳0 (100% Free)
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {bn
                ? 'বিজ্ঞাপন লাইভ/রিজেক্ট, নতুন চ্যাট মেসেজ, পেমেন্ট স্ট্যাটাস, মেয়াদ/সোল্ড, অ্যাকাউন্ট নিরাপত্তা ও এডমিন ঘোষণা — শুধুমাত্র প্রাসঙ্গিক কাস্টমারের Web ও Android ডিভাইসে তাৎক্ষণিক ফ্রি পুশ পাঠান।'
                : 'Zero-SMS free targeted & broadcast push notifications across Website & Android App with delivery logs and device token registry.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadPushCenterData}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-[#0B1739] hover:bg-red-600 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0 transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{bn ? 'রিফ্রেশ ডেটা' : 'Refresh'}</span>
        </button>
      </div>

      {/* Inline Admin Passcode Unlock if needed after page refresh */}
      {needsAdminPass && (
        <form
          onSubmit={handleUnlockSession}
          className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center gap-3"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
            <Lock className="w-4 h-4 shrink-0" />
            <span>{bn ? 'এডমিন সেশন আনলক করুন:' : 'Verify admin passcode to proceed:'}</span>
          </div>
          <input
            type="password"
            value={adminPassInput}
            onChange={e => setAdminPassInput(e.target.value)}
            placeholder="Admin passcode"
            className="flex-1 px-3 py-1.5 rounded-xl border border-amber-300 bg-white dark:bg-slate-900 text-xs"
            required
          />
          <button
            type="submit"
            className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black cursor-pointer shrink-0"
          >
            {bn ? 'আনলক করুন' : 'Unlock'}
          </button>
          {adminPassError && <span className="text-xs font-bold text-red-600">{adminPassError}</span>}
        </form>
      )}

      {/* Live Token & Delivery Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-red-600" />
            <span>{bn ? 'ওয়েব ডিভাইস টোকেন' : 'Web Push Tokens'}</span>
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
            {webTokenCount}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
            <span>{bn ? 'অ্যান্ড্রয়েড অ্যাপ টোকেন' : 'Android App Tokens'}</span>
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
            {androidTokenCount}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <BellRing className="w-3.5 h-3.5 text-sky-600" />
            <span>{bn ? 'মোট পাঠানো পুশ' : 'Logged Push Events'}</span>
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
            {totalHistoryCount}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>{bn ? 'Web VAPID স্ট্যাটাস' : 'Web VAPID Key'}</span>
          </div>
          <div className="text-xs font-black text-slate-900 dark:text-white mt-1.5">
            {configState.vapidPublicKey ? 'Configured ✓' : 'Not Set'}
          </div>
        </div>
      </div>

      {/* Two-column Workspace: Send Announcement + Configure FCM Keys */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Admin Announcement Composer */}
        <form
          onSubmit={handleSendAnnouncement}
          className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h4 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-red-600" />
              <span>{bn ? 'এডমিন পুশ ঘোষণা পাঠান' : 'Send Push Announcement'}</span>
            </h4>
            <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setTargetMode('broadcast')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                  targetMode === 'broadcast'
                    ? 'bg-red-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {bn ? 'সব গ্রাহক' : 'Broadcast'}
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('targeted')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                  targetMode === 'targeted'
                    ? 'bg-[#0B1739] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {bn ? 'নির্দিষ্ট গ্রাহক' : 'Single Customer'}
              </button>
            </div>
          </div>

          {targetMode === 'targeted' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {bn ? 'গ্রাহকের User ID / ফোন / ইমেইল' : 'Customer User ID / Phone / Email'}
              </label>
              <input
                type="text"
                value={targetUserInput}
                onChange={e => setTargetUserInput(e.target.value)}
                placeholder="e.g. usr_123 or 017xxxxxxxx"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-900 dark:text-white"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              {bn ? 'নোটিফিকেশন শিরোনাম' : 'Notification Title'}
            </label>
            <input
              type="text"
              value={titleInput}
              onChange={e => setTitleInput(e.target.value)}
              placeholder={bn ? 'যেমন: ঈদ স্পেশাল ফ্রি টপ অ্যাড অফার!' : 'e.g. Weekend Free Featured Ad Promotion!'}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-900 dark:text-white"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              {bn ? 'বিস্তারিত বার্তা' : 'Message Body'}
            </label>
            <textarea
              rows={3}
              value={bodyInput}
              onChange={e => setBodyInput(e.target.value)}
              placeholder={bn ? 'কাস্টমারের কাছে পৌঁছানোর জন্য স্পষ্ট বার্তা লিখুন...' : 'Write clear notification message...'}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-900 dark:text-white"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              {bn ? 'ক্লিক করলে যে পেজ ওপেন হবে (Deep Link)' : 'Open Destination Route'}
            </label>
            <select
              value={routeInput}
              onChange={e => setRouteInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
            >
              {ROUTE_PRESETS.map(r => (
                <option key={r.value} value={r.value}>
                  {bn ? r.labelBn : r.labelEn}
                </option>
              ))}
            </select>
          </div>

          {pushResultMsg && (
            <div
              className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 border ${
                pushResultMsg.ok
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200'
                  : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-200'
              }`}
            >
              {pushResultMsg.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{pushResultMsg.text}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={sendingPush}
            className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer shadow-xs transition"
          >
            <Send className="w-4 h-4" />
            <span>
              {sendingPush
                ? bn ? 'পুশ পাঠানো হচ্ছে...' : 'Sending Push...'
                : bn ? 'ফ্রি পুশ নোটিফিকেশন পাঠান (৳0)' : 'Send Free Push Notification (৳0)'}
            </span>
          </button>
        </form>

        {/* FCM Keys Setup Form */}
        <form
          onSubmit={handleSaveFcmConfig}
          className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h4 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0B1739] dark:text-sky-400" />
              <span>{bn ? 'Firebase Cloud Messaging (FCM) সেটআপ' : 'Firebase Cloud Messaging (FCM) Setup'}</span>
            </h4>
            <span className="text-[10px] font-mono text-slate-500">{configState.transportMode}</span>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Web Push Public VAPID Key (Firebase Console ➔ Cloud Messaging)
            </label>
            <input
              type="text"
              value={vapidInput}
              onChange={e => setVapidInput(e.target.value)}
              placeholder="B..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Firebase Service Account JSON {configState.hasServiceAccount ? '(Configured ✓ — leave blank to keep)' : '(FCM HTTP v1 API)'}
            </label>
            <textarea
              rows={3}
              value={serviceAccountInput}
              onChange={e => setServiceAccountInput(e.target.value)}
              placeholder='{"type":"service_account","project_id":"...","private_key":"...","client_email":"..."}'
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Legacy Server Key Optional {configState.hasLegacyServerKey ? '(Configured ✓)' : ''}
            </label>
            <input
              type="password"
              value={legacyKeyInput}
              onChange={e => setLegacyKeyInput(e.target.value)}
              placeholder="Optional fallback key"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>

          {configMsg && (
            <div
              className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 border ${
                configMsg.ok
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200'
                  : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-200'
              }`}
            >
              {configMsg.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{configMsg.text}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={savingConfig}
            className="w-full py-2.5 px-4 rounded-xl bg-[#0B1739] hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer shadow-xs transition"
          >
            <Save className="w-4 h-4" />
            <span>
              {savingConfig
                ? bn ? 'সেভ হচ্ছে...' : 'Saving...'
                : bn ? 'FCM কনফিগারেশন সেভ করুন' : 'Save FCM Configuration'}
            </span>
          </button>
        </form>
      </div>

      {/* Registered Device Tokens + Push History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Registered Tokens Table */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <h4 className="font-black text-xs uppercase tracking-wider text-slate-600 dark:text-slate-300">
            {bn ? `নিবন্ধিত ডিভাইস টোকেন (${tokens.length})` : `Registered Device Tokens (${tokens.length})`}
          </h4>
          {tokens.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              {bn ? 'এখনও কোনো ডিভাইস টোকেন পাওয়া যায়নি বা এডমিন সেশন প্রয়োজন।' : 'No device tokens shown yet.'}
            </p>
          ) : (
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <th className="py-1.5 pr-2">Platform</th>
                    <th className="py-1.5 pr-2">User</th>
                    <th className="py-1.5 pr-2">Token</th>
                    <th className="py-1.5">Last Seen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {tokens.slice(0, 25).map((tok, idx) => (
                    <tr key={`${tok.tokenPreview}-${idx}`}>
                      <td className="py-2 pr-2 font-black uppercase text-[10px]">
                        <span
                          className={`px-2 py-0.5 rounded-full ${
                            tok.platform === 'android'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                          }`}
                        >
                          {tok.platform}
                        </span>
                      </td>
                      <td className="py-2 pr-2 font-mono text-[11px] truncate max-w-[110px]">
                        {tok.userId || 'guest'}
                      </td>
                      <td className="py-2 pr-2 font-mono text-[10px] text-slate-500">
                        {tok.tokenPreview}
                      </td>
                      <td className="py-2 text-[10px] text-slate-400 whitespace-nowrap">
                        {tok.lastSeenAt ? new Date(tok.lastSeenAt).toLocaleTimeString() : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Delivery History Table */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="font-black text-xs uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" />
              <span>{bn ? `পুশ ডেলিভারি হিস্টোরি (${filteredHistory.length})` : `Push Delivery History (${filteredHistory.length})`}</span>
            </h4>
            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value as any)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-700 dark:text-slate-200"
            >
              {CATEGORY_FILTER_OPTIONS.map(opt => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {filteredHistory.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              {bn ? 'এই ক্যাটাগরিতে কোনো পুশ লগ নেই।' : 'No push history matching filter.'}
            </p>
          ) : (
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <th className="py-1.5 pr-2">Category</th>
                    <th className="py-1.5 pr-2">Title</th>
                    <th className="py-1.5 pr-2">Target</th>
                    <th className="py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredHistory.slice(0, 40).map(item => (
                    <tr key={item.id}>
                      <td className="py-2 pr-2 font-mono text-[10px] font-bold text-red-600 whitespace-nowrap">
                        {item.category}
                      </td>
                      <td className="py-2 pr-2 max-w-[160px] truncate font-semibold text-slate-800 dark:text-slate-200" title={`${item.title}: ${item.body}`}>
                        {item.title}
                      </td>
                      <td className="py-2 pr-2 font-mono text-[10px] text-slate-500 truncate max-w-[90px]">
                        {item.broadcast ? 'ALL' : item.targetUserId || '—'}
                      </td>
                      <td className="py-2">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 whitespace-nowrap">
                          {item.deliveryStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
