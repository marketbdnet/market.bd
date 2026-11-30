import React, { useState, useEffect } from 'react';
import { Bell, CheckCircle2, X, ExternalLink } from 'lucide-react';
import { PushEventCategory } from '../../services/pushNotificationService';

interface InAppNotice {
  id: string;
  title: string;
  body: string;
  icon?: string;
  url?: string;
  category?: PushEventCategory;
}

export const InAppNotificationBanner: React.FC = () => {
  const [notice, setNotice] = useState<InAppNotice | null>(null);

  useEffect(() => {
    const handleNotification = (e: Event) => {
      const customEvent = e as CustomEvent<{
        title: string;
        body: string;
        icon?: string;
        url?: string;
        category?: PushEventCategory;
      }>;
      if (customEvent.detail && customEvent.detail.title) {
        setTimeout(() => {
          setNotice({
            id: 'banner-' + Date.now(),
            title: customEvent.detail.title,
            body: customEvent.detail.body,
            icon: customEvent.detail.icon,
            url: customEvent.detail.url,
            category: customEvent.detail.category
          });
        }, 0);
      }
    };

    window.addEventListener('marketbd:in_app_notification', handleNotification);
    return () => {
      window.removeEventListener('marketbd:in_app_notification', handleNotification);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => {
      setNotice(null);
    }, 6500);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!notice) return null;

  const isLive =
    notice.category === 'ad_live' ||
    notice.title.includes('লাইভ') ||
    notice.title.toLowerCase().includes('live');
  const isRejected =
    notice.category === 'ad_rejected' ||
    notice.category === 'ad_expired' ||
    notice.title.includes('বাতিল') ||
    notice.title.includes('মেয়াদ');

  const handleOpenRoute = () => {
    if (notice.url) {
      window.dispatchEvent(
        new CustomEvent('marketbd:navigate_notification', {
          detail: { url: notice.url }
        })
      );
    }
    setNotice(null);
  };

  return (
    <div
      id="inapp-notification-banner"
      className="fixed top-3 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-md z-9999 animate-in slide-in-from-top-4 duration-300 pointer-events-auto"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={handleOpenRoute}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenRoute();
          }
        }}
        className={`bg-slate-900/95 text-white backdrop-blur-md rounded-2xl shadow-2xl border p-3.5 flex items-start gap-3 transition-all duration-300 cursor-pointer hover:bg-slate-900 ${
          isRejected
            ? 'border-red-500/50 ring-2 ring-red-500/20'
            : isLive
            ? 'border-emerald-500/40 ring-2 ring-emerald-500/20'
            : 'border-pink-500/40 ring-2 ring-pink-500/20'
        }`}
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
            isRejected ? 'bg-red-600 text-white' : isLive ? 'bg-emerald-500 text-white' : 'bg-pink-600 text-white'
          }`}
        >
          {isLive ? <CheckCircle2 className="w-6 h-6" /> : <Bell className="w-5 h-5 animate-bounce" />}
        </div>

        <div className="flex-1 min-w-0 pr-1">
          <div className="flex items-center justify-between gap-1 mb-0.5">
            <h4
              className={`font-black text-xs sm:text-sm truncate ${
                isRejected ? 'text-red-400' : isLive ? 'text-emerald-400' : 'text-pink-300'
              }`}
            >
              {notice.title}
            </h4>
            <span className="text-[10px] text-slate-400 shrink-0 font-medium">Just now</span>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-200 leading-snug line-clamp-2">
            {notice.body}
          </p>
          {notice.url && (
            <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-bold text-emerald-400">
              <span>বিস্তারিত দেখুন</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setNotice(null);
          }}
          className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition shrink-0"
          aria-label="Close notification"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
