import React, { useEffect, useState } from 'react';
import { useMarket } from '../context/MarketContext';
import { getRemainingAutoApproveTime } from '../utils/autoApprovalTimer';
import { ProductCard } from '../components/Product/ProductCard';
import { isProductPublicActive, isProductPending, isProductRejected, isProductSold, isProductExpired } from '../utils/productStatus';
import { isEffectiveLoggedIn, isEffectiveAdmin, isAdOwner } from '../utils/authOwnership';
import { isFirebaseAdminUser } from '../lib/firebase';
import {
  isAndroidPushBridgeAvailable,
  registerAndSyncDeviceToken,
  requestWebPushPermission
} from '../services/pushNotificationService';
import {
  Package,
  Heart,
  Bell,
  BellRing,
  ShieldCheck,
  CheckCircle2,
  Clock,
  PlusCircle,
  Trash2,
  AlertCircle,
  Lock,
  Edit3,
  Check,
  LogOut,
  LogIn,
  MessageSquare,
  ExternalLink
} from 'lucide-react';

export const DashboardPage: React.FC = () => {
  const {
    language,
    isLoggedIn,
    currentUser,
    userRole,
    openAuthModal,
    logout,
    products,
    wishlist,
    notifications,
    markNotificationRead,
    setActiveTab,
    updateProductStatus,
    openDeleteModal,
    setEditingAd,
    renewAd,
    chatThreads,
    navigateByNotificationUrl
  } = useMarket();

  const [dashboardTab, setDashboardTab] = useState<'my-ads' | 'wishlist' | 'notifs' | 'verification'>('my-ads');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending' | 'rejected' | 'sold' | 'expired'>('all');
  const [renewFeedback, setRenewFeedback] = useState('');
  const [pushEnabling, setPushEnabling] = useState(false);
  const [pushEnableFeedback, setPushEnableFeedback] = useState('');
  const [pushPermStatus, setPushPermStatus] = useState<'granted' | 'denied' | 'default' | 'android' | 'unsupported'>(() => {
    if (typeof window === 'undefined') return 'default';
    if (isAndroidPushBridgeAvailable()) return 'android';
    if (!('Notification' in window)) return 'unsupported';
    return Notification.permission as 'granted' | 'denied' | 'default';
  });

  useEffect(() => {
    const applySubTab = (raw?: string | null) => {
      if (!raw) return;
      if (raw === 'ads') setDashboardTab('my-ads');
      else if (raw === 'payments' || raw === 'notifications' || raw === 'notifs') setDashboardTab('notifs');
      else if (raw === 'profile' || raw === 'verification') setDashboardTab('verification');
      try {
        window.sessionStorage?.removeItem('marketbd_dashboard_subtab');
      } catch {}
    };

    try {
      applySubTab(window.sessionStorage?.getItem('marketbd_dashboard_subtab'));
    } catch {}

    const onSubTab = (evt: Event) => {
      const detail = (evt as CustomEvent<{ subTab?: string }>)?.detail;
      applySubTab(detail?.subTab);
    };
    window.addEventListener('marketbd:dashboard_subtab', onSubTab as EventListener);
    return () => window.removeEventListener('marketbd:dashboard_subtab', onSubTab as EventListener);
  }, []);

  const handleEnablePush = async () => {
    setPushEnabling(true);
    setPushEnableFeedback('');
    try {
      const granted = await requestWebPushPermission();
      if (isAndroidPushBridgeAvailable()) {
        setPushPermStatus('android');
      } else if (typeof window !== 'undefined' && 'Notification' in window) {
        setPushPermStatus(Notification.permission as 'granted' | 'denied' | 'default');
      }
      if (granted && currentUser?.id) {
        await registerAndSyncDeviceToken({
          id: currentUser.id,
          phone: currentUser.phone,
          email: currentUser.email,
          role: currentUser.role
        });
        setPushEnableFeedback(
          language === 'bn'
            ? '✓ ফ্রি FCM Push Notification সফলভাবে চালু ও সিঙ্ক হয়েছে!'
            : '✓ Free FCM Push Notifications enabled & synced!'
        );
      } else {
        setPushEnableFeedback(
          language === 'bn'
            ? '⚠️ ব্রাউজারে নোটিফিকেশন পারমিশন ব্লক করা আছে। ব্রাউজার সেটিংস থেকে Allow করুন।'
            : '⚠️ Browser notification permission is blocked. Please allow it from browser settings.'
        );
      }
    } finally {
      setPushEnabling(false);
    }
  };

  const isAuthenticated = isEffectiveLoggedIn(isLoggedIn, currentUser);

  if (!isAuthenticated) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4 text-center animate-in fade-in duration-300">
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-8 border border-slate-200 dark:border-slate-800 shadow-xl space-y-5">
          <div className="w-16 h-16 bg-pink-50 dark:bg-pink-950/80 text-pink-600 dark:text-pink-400 rounded-full flex items-center justify-center mx-auto border border-pink-100 dark:border-pink-800 shadow-sm">
            <Lock className="w-8 h-8" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">
              {language === 'bn' ? 'ড্যাশবোর্ড ও পছন্দের তালিকা দেখতে লগইন করুন' : 'Log in to access your dashboard'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 max-w-md mx-auto leading-relaxed">
              {language === 'bn'
                ? 'আপনার পোস্ট করা বিজ্ঞাপন নিয়ন্ত্রণ, সেভ করা পছন্দ তালিকা ও নোটিফিকেশন দেখতে অনুগ্রহ করে অ্যাকাউন্টে সাইন ইন করুন।'
                : 'Please sign in to manage your posted listings, view your saved wishlist, and check account notifications.'}
            </p>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => openAuthModal('general')}
              className="w-full sm:w-auto px-8 py-3 bg-pink-600 hover:bg-pink-700 text-white font-extrabold rounded-xl shadow-md transition flex items-center justify-center gap-2 text-sm cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{language === 'bn' ? 'লগইন / সাইনআপ করুন' : 'Log In / Register'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="w-full sm:w-auto px-6 py-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-xl transition text-sm cursor-pointer"
            >
              {language === 'bn' ? 'হোমে ফিরে যান' : 'Back to Home'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const unreadChatCount = (chatThreads || []).reduce((sum, t) => sum + Number(t?.unreadCount || 0), 0);

  // Strict user-owned products filter
  const myAds = (products || []).filter(p => isAdOwner(p, currentUser, isLoggedIn));

  const filteredMyAds = myAds.filter(ad => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'active') return isProductPublicActive(ad);
    if (statusFilter === 'pending') return isProductPending(ad);
    if (statusFilter === 'rejected') return isProductRejected(ad);
    if (statusFilter === 'sold') return isProductSold(ad);
    if (statusFilter === 'expired') return isProductExpired(ad);
    return ad.status === statusFilter;
  });

  const wishlistProducts = (products || []).filter(p => p && (wishlist || []).includes(p.id));
  const showAdminShortcut = isEffectiveAdmin(isLoggedIn, currentUser, userRole) || isFirebaseAdminUser();

  return (
    <div className="py-6 space-y-6">
      {showAdminShortcut && (
        <div className="bg-[#0B1739] border border-red-500/40 rounded-2xl p-4 sm:p-5 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-[11px] font-black uppercase tracking-wider text-red-400">
              {language === 'bn' ? 'এন্টারপ্রাইজ এডমিন অ্যাক্সেস' : 'Enterprise Admin Access'}
            </div>
            <h2 className="text-base sm:text-lg font-black">
              {language === 'bn'
                ? 'MarketBD.Net নতুন এন্টারপ্রাইজ এডমিন ড্যাশবোর্ড'
                : 'Open MarketBD.Net Enterprise Admin Dashboard'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black transition cursor-pointer whitespace-nowrap shadow-xs"
          >
            {language === 'bn' ? 'এডমিন ড্যাশবোর্ডে প্রবেশ করুন ➔' : 'Open Enterprise Admin ➔'}
          </button>
        </div>
      )}
      {/* Profile Header Banner */}
      <div className="bg-gradient-to-r from-pink-800 via-rose-700 to-pink-900 text-white rounded-3xl p-6 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-6 relative">
        <div className="flex items-center gap-4 w-full sm:w-auto">
          <img
            src={currentUser.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80'}
            alt={currentUser.name || 'User'}
            className="w-16 h-16 rounded-2xl object-cover border-2 border-yellow-400 shadow shrink-0"
          />
          <div>
            <h2 className="text-xl font-bold flex items-center gap-1.5">
              <span>{currentUser.name || currentUser.email || 'MarketBD User'}</span>
              {currentUser.isVerified && <CheckCircle2 className="w-5 h-5 text-yellow-300" />}
            </h2>
            <p className="text-xs text-emerald-200">
              📱 {currentUser.phone || currentUser.email || ''} • 📍 {currentUser.location?.district ? `${currentUser.location.district}, ${currentUser.location.division}` : 'Bangladesh'}
            </p>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[10px] bg-yellow-400 text-emerald-950 font-extrabold px-2 py-0.5 rounded">
                {currentUser.isVerified ? 'Verified Seller' : 'Member'}
              </span>
              <span className="text-xs text-emerald-100 font-semibold">★ 5.0</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className="bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-black px-4 py-3 rounded-2xl shadow transition text-xs flex items-center gap-1.5 cursor-pointer border border-emerald-400/50 relative"
          >
            <MessageSquare className="w-4 h-4" />
            <span>{language === 'bn' ? 'কাস্টমার চ্যাট' : 'Customer Chat'}</span>
            {unreadChatCount > 0 && (
              <span className="ml-0.5 bg-yellow-400 text-emerald-950 font-black text-[10px] px-1.5 py-0.5 rounded-full">
                {unreadChatCount}
              </span>
            )}
          </button>

          {/* Prominent LogOut Button */}
          <button
            onClick={logout}
            className="bg-red-600/90 hover:bg-red-600 active:scale-95 text-white font-black px-4 py-3 rounded-2xl shadow transition text-xs flex items-center gap-1.5 cursor-pointer border border-red-400/50"
            title={language === 'bn' ? 'অ্যাকাউন্ট থেকে লগআউট করুন' : 'Log Out of Account'}
          >
            <LogOut className="w-4 h-4" />
            <span>{language === 'bn' ? 'লগআউট' : 'Log Out'}</span>
          </button>

          <button
            onClick={() => setActiveTab('post-ad')}
            className="bg-yellow-400 hover:bg-yellow-300 active:scale-95 text-emerald-950 font-black px-5 py-3 rounded-2xl shadow transition text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{language === 'bn' ? 'নতুন বিজ্ঞাপন পোস্ট করুন' : 'Post New Ad'}</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200 overflow-x-auto pb-2 text-xs font-bold">
        <button
          onClick={() => setDashboardTab('my-ads')}
          className={`px-4 py-2 rounded-xl transition shrink-0 flex items-center gap-1.5 ${
            dashboardTab === 'my-ads' ? 'bg-emerald-700 text-white shadow' : 'bg-white text-gray-700 border border-gray-200'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>{language === 'bn' ? 'আমার বিজ্ঞাপনসমূহ' : 'My Listings'} ({myAds.length})</span>
        </button>

        <button
          onClick={() => setDashboardTab('wishlist')}
          className={`px-4 py-2 rounded-xl transition shrink-0 flex items-center gap-1.5 ${
            dashboardTab === 'wishlist' ? 'bg-emerald-700 text-white shadow' : 'bg-white text-gray-700 border border-gray-200'
          }`}
        >
          <Heart className="w-4 h-4" />
          <span>{language === 'bn' ? 'সেভ করা উইশলিস্ট' : 'Saved Wishlist'} ({wishlistProducts.length})</span>
        </button>

        <button
          onClick={() => setDashboardTab('notifs')}
          className={`px-4 py-2 rounded-xl transition shrink-0 flex items-center gap-1.5 ${
            dashboardTab === 'notifs' ? 'bg-emerald-700 text-white shadow' : 'bg-white text-gray-700 border border-gray-200'
          }`}
        >
          <Bell className="w-4 h-4" />
          <span>{language === 'bn' ? 'নোটিফিকেশনস' : 'Notifications'} ({notifications.length})</span>
        </button>

        <button
          onClick={() => setDashboardTab('verification')}
          className={`px-4 py-2 rounded-xl transition shrink-0 flex items-center gap-1.5 ${
            dashboardTab === 'verification' ? 'bg-emerald-700 text-white shadow' : 'bg-white text-gray-700 border border-gray-200'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>{language === 'bn' ? 'সেলার ভেরিফিকেশন' : 'Seller Verification'}</span>
        </button>
      </div>

      {/* Tab Content */}
      {dashboardTab === 'my-ads' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div>
              <h3 className="font-extrabold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <Package className="w-5 h-5 text-pink-600 dark:text-pink-400" />
                <span>{language === 'bn' ? 'আপনার পোস্ট করা বিজ্ঞাপনসমূহ' : 'Your Posted Ads'}</span>
                <span className="text-xs bg-pink-100 dark:bg-pink-950 text-pink-700 dark:text-pink-300 px-2.5 py-0.5 rounded-full font-bold">
                  {myAds.length} {language === 'bn' ? 'টি' : 'total'}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {language === 'bn' ? 'এখানে আপনার সকল বিজ্ঞাপনের তথ্য দেখতে, এডিট করতে এবং রিমুভ করতে পারবেন।' : 'Manage, edit and remove your classified ads directly.'}
              </p>
            </div>

            {/* Status Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto text-[11px] font-bold">
              {[
                { id: 'all', labelBn: 'সকল', labelEn: 'All' },
                { id: 'active', labelBn: 'অনুমোদিত / লাইভ', labelEn: 'Active' },
                { id: 'pending', labelBn: 'অপেক্ষমাণ', labelEn: 'Pending' },
                { id: 'rejected', labelBn: 'রিজেক্টেড', labelEn: 'Rejected' },
                { id: 'sold', labelBn: 'সোলেড', labelEn: 'Sold' },
                { id: 'expired', labelBn: 'মেয়াদোত্তীর্ণ', labelEn: 'Expired' }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setStatusFilter(f.id as any)}
                  className={`px-3 py-1.5 rounded-xl transition shrink-0 cursor-pointer ${
                    statusFilter === f.id
                      ? 'bg-pink-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                  }`}
                >
                  {language === 'bn' ? f.labelBn : f.labelEn}
                </button>
              ))}
            </div>
          </div>

          {renewFeedback && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center justify-between gap-2">
              <span>{renewFeedback}</span>
              <button
                type="button"
                onClick={() => setRenewFeedback('')}
                className="text-emerald-600 hover:underline font-black cursor-pointer shrink-0"
              >
                {language === 'bn' ? 'বন্ধ' : 'Dismiss'}
              </button>
            </div>
          )}

          {filteredMyAds.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-3xl p-10 text-center border border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 space-y-3">
              <Package className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'এই ক্যাটাগরিতে আপনার কোনো বিজ্ঞাপন পাওয়া যায়নি।' : 'No ads found in this status category.'}
              </p>
              <button
                onClick={() => {
                  setEditingAd(null);
                  setActiveTab('post-ad');
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-pink-600 hover:bg-pink-700 text-white font-bold text-xs rounded-xl shadow transition cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>{language === 'bn' ? 'নতুন বিজ্ঞাপন পোস্ট করুন' : 'Post New Ad'}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredMyAds.map(ad => (
                <div key={ad.id} className="relative bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3 flex flex-col justify-between">
                  <div>
                    {/* Status Banner Badge */}
                    <div className="flex items-center justify-between text-xs font-black pb-2 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {language === 'bn' ? 'স্ট্যাটাস:' : 'Status:'}
                      </span>
                      {ad.status === 'pending' && (() => {
                        const timer = getRemainingAutoApproveTime(ad.postedAt, 30);
                        return (
                          <div className="flex flex-col items-end gap-1">
                            <span className="bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 rounded-full text-[10px] font-bold border border-amber-300 dark:border-amber-800 flex items-center gap-1 animate-pulse">
                              <Clock className="w-3 h-3" />
                              <span>{language === 'bn' ? 'অপেক্ষমাণ (Under Review)' : 'Under Review'}</span>
                            </span>
                            <span className="text-[10px] font-extrabold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/80 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800">
                              ⏱️ {language === 'bn' ? `অটো-এপ্রুভ বাকি: ${timer.formattedBn}` : `Auto: ${timer.formatted}`}
                            </span>
                          </div>
                        );
                      })()}
                      {ad.status === 'rejected' && (
                        <span className="bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-300 px-2.5 py-0.5 rounded-full text-[10px] font-bold border border-red-300 dark:border-red-800 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 text-red-600" />
                          <span>{language === 'bn' ? 'প্রত্যাখ্যাত (Rejected)' : 'Rejected'}</span>
                        </span>
                      )}
                      {ad.status === 'active' && (
                        <span className="bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 px-2.5 py-0.5 rounded-full text-[10px] font-bold border border-emerald-300 dark:border-emerald-800 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>{language === 'bn' ? 'অনুমোদিত (Live Active)' : 'Active Live'}</span>
                        </span>
                      )}
                      {ad.status === 'expired' && (
                        <span className="bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 rounded-full text-[10px] font-bold border border-amber-300 dark:border-amber-800 flex items-center gap-1">
                          <Clock className="w-3 h-3 text-amber-600" />
                          <span>{language === 'bn' ? 'মেয়াদোত্তীর্ণ (Expired)' : 'Expired'}</span>
                        </span>
                      )}
                      {ad.status === 'sold' && (
                        <span className="bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2.5 py-0.5 rounded-full text-[10px] font-bold">
                          {language === 'bn' ? 'সোলেড (Sold)' : 'Sold Out'}
                        </span>
                      )}
                    </div>

                    {ad.status === 'rejected' && ad.rejectionReason && (
                      <div className="mt-2 p-2.5 bg-red-50 dark:bg-red-950/80 border border-red-200 dark:border-red-800 rounded-xl text-xs text-red-900 dark:text-red-200 space-y-1">
                        <span className={`font-extrabold text-[11px] block text-red-700 dark:text-red-400 ${language === 'bn' ? '' : 'uppercase tracking-wider'}`}>
                          {language === 'bn' ? '⚠️ সংশোধন প্রয়োজন (এডমিন নোটিশ):' : '⚠️ Action Required (Admin Note):'}
                        </span>
                        <p className="font-semibold leading-snug">{ad.rejectionReason}</p>
                      </div>
                    )}

                    <div className="mt-2">
                      <ProductCard product={ad} loading="eager" />
                    </div>
                  </div>

                  {/* Actions Section: Edit, Mark Sold, Delete, Renew */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    {/* Primary Row: Edit & Status Toggle */}
                    <div className="flex items-center gap-2">
                      {/* ✏️ Edit Ad Button */}
                      <button
                        onClick={() => {
                          setEditingAd(ad);
                          setActiveTab('post-ad');
                        }}
                        className="flex-1 py-2 px-3 bg-pink-50 dark:bg-pink-950/60 hover:bg-pink-100 dark:hover:bg-pink-900/80 text-pink-700 dark:text-pink-300 border border-pink-300 dark:border-pink-800 rounded-xl text-xs font-black transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                        title={language === 'bn' ? 'বিজ্ঞাপনের তথ্য পরিবর্তন/ইডিট করুন' : 'Edit Ad Details'}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? 'ইডিট করুন' : 'Edit Ad'}</span>
                      </button>

                      {/* Status / Sold Toggle */}
                      {ad.status !== 'expired' && (
                        <button
                          onClick={() => updateProductStatus(ad.id, ad.status === 'sold' ? 'active' : 'sold')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1 shrink-0 ${
                            ad.status === 'sold'
                              ? 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-300'
                              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 hover:bg-amber-100'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{ad.status === 'sold' ? (language === 'bn' ? 'সক্রিয় করুন' : 'Activate') : (language === 'bn' ? 'সোলেড' : 'Sold')}</span>
                        </button>
                      )}

                      {/* 🗑️ Remove / Delete Ad Button */}
                      <button
                        onClick={() => openDeleteModal(ad)}
                        className="py-2 px-3 bg-red-50 dark:bg-red-950/80 hover:bg-red-100 dark:hover:bg-red-900 text-red-600 dark:text-red-400 font-bold rounded-xl text-xs transition border border-red-200 dark:border-red-800 flex items-center justify-center gap-1 cursor-pointer shrink-0"
                        title={language === 'bn' ? 'বিজ্ঞাপনটি রিমুভ / মুছে ফেলুন' : 'Remove this ad'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? 'মুছুন' : 'Delete'}</span>
                      </button>
                    </div>

                    {/* Secondary Row if expired */}
                    {ad.status === 'expired' && (
                      <button
                        onClick={() => {
                          renewAd(ad.id);
                          setRenewFeedback(
                            language === 'bn'
                              ? '✓ বিজ্ঞাপনটি ১-ক্লিকে আবার ৩০ দিনের জন্য রিনিউ সম্পন্ন হয়েছে!'
                              : '✓ Ad successfully renewed for 30 days!'
                          );
                        }}
                        className="w-full py-2 bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-700 hover:to-rose-700 text-white rounded-xl text-xs font-black transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? 'বিজ্ঞাপন নবায়ন করুন (Renew 30 Days)' : 'Renew Ad (30 Days)'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {dashboardTab === 'wishlist' && (
        <div className="space-y-4">
          <h3 className="font-bold text-gray-900 text-base">
            {language === 'bn' ? 'পছন্দের সেভ করা আইটেমসমূহ' : 'Your Saved Items'}
          </h3>
          {wishlistProducts.length === 0 ? (
            <div className="bg-white rounded-3xl p-8 text-center border border-gray-200 text-gray-400">
              <p className="text-xs">
                {language === 'bn' ? 'উইশলিস্টে কোনো আইটেম যোগ করা হয়নি।' : 'Your wishlist is empty.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {wishlistProducts.map(prod => (
                <ProductCard key={prod.id} product={prod} loading="eager" />
              ))}
            </div>
          )}
        </div>
      )}

      {dashboardTab === 'notifs' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <BellRing className="w-5 h-5 text-red-600" />
                <span>{language === 'bn' ? 'সিস্টেম ও পুশ নোটিফিকেশনস' : 'System & Push Notifications'}</span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {pushPermStatus === 'android'
                  ? language === 'bn'
                    ? 'Android অ্যাপ পুশ নোটিফিকেশন সক্রিয় আছে'
                    : 'Android Native Push Notifications active'
                  : pushPermStatus === 'granted'
                  ? language === 'bn'
                    ? 'ব্রাউজার ফ্রি পুশ নোটিফিকেশন সক্রিয় আছে'
                    : 'Browser Free Push Notifications enabled'
                  : language === 'bn'
                  ? 'বিজ্ঞাপন লাইভ, চ্যাট মেসেজ, পেমেন্ট ও নিরাপত্তার তাৎক্ষণিক ফ্রি আপডেট পেতে পুশ চালু করুন'
                  : 'Enable free push alerts for ad status, chats, payments & security'}
              </p>
            </div>

            {pushPermStatus !== 'granted' && pushPermStatus !== 'android' && pushPermStatus !== 'unsupported' && (
              <button
                type="button"
                onClick={handleEnablePush}
                disabled={pushEnabling}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>
                  {pushEnabling
                    ? language === 'bn' ? 'চালু হচ্ছে...' : 'Enabling...'
                    : language === 'bn' ? 'পুশ নোটিফিকেশন চালু করুন' : 'Enable Push Notifications'}
                </span>
              </button>
            )}
          </div>

          {pushEnableFeedback && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">
              {pushEnableFeedback}
            </div>
          )}

          {notifications.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs space-y-2">
              <Bell className="w-8 h-8 mx-auto opacity-40" />
              <p>{language === 'bn' ? 'এখনও কোনো নোটিফিকেশন আসেনি।' : 'No notifications yet.'}</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.map(n => (
                <div
                  key={n.id}
                  onClick={() => {
                    markNotificationRead(n.id);
                    if (n.link) {
                      navigateByNotificationUrl(n.link);
                    }
                  }}
                  className={`py-3 px-3 flex items-start justify-between gap-3 cursor-pointer rounded-xl transition hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                    !n.isRead ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <h4 className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>{n.title}</span>
                      {n.link && <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">{n.message}</p>
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0 whitespace-nowrap">{n.time}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {dashboardTab === 'verification' && (
        <div className="bg-white rounded-3xl p-6 border border-gray-200 shadow-xs space-y-4 max-w-2xl">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-8 h-8 text-emerald-600" />
            <div>
              <h3 className="font-bold text-gray-900 text-base">
                {language === 'bn' ? 'জাতীয় পরিচয়পত্র (NID) ভেরিফাইড বিক্রেতা' : 'NID Verified Badge'}
              </h3>
              <p className="text-xs text-gray-500">
                {language === 'bn' ? 'এনআইডি বা ট্রেড লাইসেন্স জমা দিয়ে ভেরিফাইড ট্রাস্ট ব্যাজ অর্জন করুন' : 'Submit NID or Trade License to boost buyer trust by 10x'}
              </p>
            </div>
          </div>

          <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-100 text-xs text-emerald-900">
            <strong>✅ {language === 'bn' ? 'স্ট্যাটাস: ভেরিফাইড (Verified Gold Seller)' : 'Status: Verified Gold Seller'}</strong>
            <p className="mt-1 text-emerald-800">
              আপনার NID কার্ড ও ফোন নম্বর সফলভাবে ডাবল-চেক ভেরিফাই করা হয়েছে।
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
