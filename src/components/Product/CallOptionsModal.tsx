import React, { useState } from 'react';
import { Product } from '../../types';
import { useAudioCall } from '../../context/AudioCallContext';
import { useMarket } from '../../context/MarketContext';
import { isPhoneVisibleToBuyers, formatPhoneDisplay } from '../../utils/phoneUtils';
import {
  Phone,
  PhoneCall,
  Video,
  MessageSquare,
  Copy,
  Check,
  ShieldAlert,
  CheckCircle2,
  X,
  Lock,
  Sparkles,
  Wifi,
} from 'lucide-react';

interface CallOptionsModalProps {
  product: Product;
  sellerAdCount: number;
  isOpen: boolean;
  onClose: () => void;
  onCallbackSuccess?: () => void;
}

export const CallOptionsModal: React.FC<CallOptionsModalProps> = ({
  product,
  sellerAdCount,
  isOpen,
  onClose,
  onCallbackSuccess,
}) => {
  const { language, openChatForProduct, sendMessage, logUserActivity } = useMarket();
  const { startAudioCall } = useAudioCall();
  const [copiedPhone, setCopiedPhone] = useState(false);

  if (!isOpen) return null;

  const isBn = language === 'bn';
  const phoneVisible = isPhoneVisibleToBuyers(product);
  const rawPhone = String(product.seller?.phone || '').trim();
  const telHref = rawPhone ? `tel:${rawPhone.replace(/[^\d+]/g, '')}` : '';
  const displayPhone = rawPhone ? formatPhoneDisplay(rawPhone) : '';
  const sellerName = product.seller?.name || (isBn ? 'ভেরিফায়েড বিক্রেতা' : 'Verified Seller');
  const memberSince = product.seller?.memberSince || (isBn ? '২০২৫' : '2025');

  const handleCopyPhone = () => {
    if (!rawPhone) return;
    navigator.clipboard.writeText(rawPhone).catch(() => {});
    setCopiedPhone(true);
    window.setTimeout(() => setCopiedPhone(false), 2200);
  };

  const handleVoiceCall = () => {
    logUserActivity('Revealed Phone', `${product.title} (Voice Call)`, product.id);
    onClose();
    startAudioCall({ product, callType: 'audio' });
  };

  const handleVideoCall = () => {
    logUserActivity('Revealed Phone', `${product.title} (Video Call)`, product.id);
    onClose();
    startAudioCall({ product, callType: 'video' });
  };

  const handleDirectMobileCall = () => {
    logUserActivity('Revealed Phone', product.title, product.id);
  };

  const handleRequestCallback = () => {
    const tid = openChatForProduct(product);
    if (!tid) return;
    const msg = isBn
      ? `📞 কল-ব্যাক অনুরোধ: হ্যালো, "${product.titleBn || product.title}" পণ্যটি নিয়ে ফোনে বা ভয়েস কলে কথা বলতে চাই। ফ্রি হলে অনুগ্রহ করে কল বা নম্বর শেয়ার করুন।`
      : `📞 Call Back Request: Hello, I would like to discuss "${product.title}" over phone or voice call. Please call back or share a convenient time.`;
    sendMessage(tid, msg);
    logUserActivity('Started Chat', product.title, product.id);
    onClose();
    if (onCallbackSuccess) onCallbackSuccess();
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="relative w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl overflow-hidden border border-white/55 dark:border-white/15 bg-white/92 dark:bg-slate-900/92 backdrop-blur-2xl shadow-[0_24px_80px_rgba(15,23,42,0.45)] animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        {/* Top colorful rainbow shimmer bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-[#E60000] via-[#FFD000] via-emerald-400 to-violet-500" />

        {/* Mobile drag notch */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-400/50 dark:bg-slate-600" />
        </div>

        <div className="p-4 sm:p-5 space-y-3.5 max-h-[88vh] overflow-y-auto">
          {/* Header: Seller Identity & Tenure + Ads count */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                <img
                  src={product.seller?.avatar || '/logo.jpg'}
                  alt={sellerName}
                  onError={e => {
                    (e.currentTarget as HTMLImageElement).src = '/logo.jpg';
                  }}
                  className="w-12 h-12 rounded-2xl object-cover border-2 border-emerald-400/60 shadow-sm bg-slate-100 dark:bg-slate-800"
                />
                {product.seller?.isVerified && (
                  <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 text-white border-2 border-white dark:border-slate-900 flex items-center justify-center shadow">
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                    {sellerName}
                  </h3>
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-gradient-to-r from-amber-500/20 to-emerald-500/20 border border-emerald-500/30 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300 shrink-0">
                    <Sparkles className="w-2.5 h-2.5" />
                    {isBn ? 'কল হাব' : 'Call Hub'}
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate mt-0.5">
                  {isBn
                    ? `MarketBD সদস্য: ${memberSince} থেকে • ${sellerAdCount}টি বিজ্ঞাপন`
                    : `Member since ${memberSince} • ${sellerAdCount} ads`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
              className="w-9 h-9 rounded-full bg-slate-900/5 dark:bg-white/10 hover:bg-rose-500/15 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 flex items-center justify-center transition shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 1. MarketBD Free Internet Voice Call */}
          <div className="rounded-2xl p-3 bg-gradient-to-r from-emerald-500/14 via-teal-500/10 to-cyan-500/14 border border-emerald-500/35 dark:border-emerald-400/30 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                  {isBn ? 'MarketBD ভয়েস কল' : 'MarketBD Voice Call'}
                </p>
              </div>
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5">
                {isBn ? 'সম্পূর্ণ ফ্রি • ইন্টারনেট কল' : '100% Free • Internet voice call'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleVoiceCall}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 hover:brightness-110 text-white font-extrabold text-xs flex items-center gap-1.5 shadow-[0_6px_18px_rgba(16,185,129,0.35)] transition shrink-0 cursor-pointer"
            >
              <PhoneCall className="w-4 h-4" />
              <span>{isBn ? 'ইন্টারনেট কল' : 'Internet call'}</span>
            </button>
          </div>

          {/* 2. MarketBD HD Video Call (Elevated colorful upgrade!) */}
          <div className="rounded-2xl p-3 bg-gradient-to-r from-violet-500/15 via-fuchsia-500/12 to-cyan-500/15 border border-violet-500/35 dark:border-violet-400/35 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300 shrink-0" />
                <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                  {isBn ? 'MarketBD HD ভিডিও কল' : 'MarketBD HD Video Call'}
                </p>
              </div>
              <p className="text-[11px] font-semibold text-violet-700 dark:text-violet-300 mt-0.5">
                {isBn ? 'লাইভ পণ্য দেখুন • একদম ফ্রি' : 'Live item inspection • Free'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleVideoCall}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-500 hover:brightness-110 text-white font-extrabold text-xs flex items-center gap-1.5 shadow-[0_6px_18px_rgba(139,92,246,0.38)] transition shrink-0 cursor-pointer"
            >
              <Video className="w-4 h-4" />
              <span>{isBn ? 'ভিডিও কল' : 'Video call'}</span>
            </button>
          </div>

          {/* 3. Direct Mobile Number Dialer (Operator rate) */}
          {phoneVisible && telHref ? (
            <div className="rounded-2xl p-3 bg-gradient-to-r from-amber-500/14 via-orange-500/10 to-emerald-500/12 border border-amber-500/35 dark:border-amber-400/30 flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm sm:text-base font-black text-slate-900 dark:text-white tabular-nums truncate">
                    {displayPhone}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyPhone}
                    className="p-1.5 rounded-lg bg-white/75 dark:bg-slate-800/80 border border-slate-300/60 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-300 transition cursor-pointer"
                    title={isBn ? 'নম্বর কপি করুন' : 'Copy number'}
                  >
                    {copiedPhone ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 mt-0.5">
                  {isBn
                    ? 'আপনার সিম অপারেটর রেট প্রযোজ্য'
                    : "Charged at your operator's rate"}
                </p>
              </div>

              <a
                href={telHref}
                onClick={handleDirectMobileCall}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-white font-extrabold text-xs flex items-center gap-1.5 shadow-[0_6px_18px_rgba(245,158,11,0.35)] transition shrink-0"
              >
                <Phone className="w-4 h-4" />
                <span>{isBn ? 'মোবাইল কল' : 'Mobile call'}</span>
              </a>
            </div>
          ) : (
            <div className="rounded-2xl p-3 bg-slate-100/85 dark:bg-slate-800/75 border border-slate-300/60 dark:border-white/15 flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 leading-snug">
                {isBn
                  ? 'বিক্রেতা মোবাইল নম্বর গোপন রেখেছেন। উপরের ফ্রি ভয়েস/ভিডিও কল অথবা নিচের কল-ব্যাক রিকোয়েস্ট ব্যবহার করুন।'
                  : 'Seller kept their mobile number private. Use free voice/video call above or request a callback below.'}
              </p>
            </div>
          )}

          {/* 4. Request Call Back via Chat */}
          <button
            type="button"
            onClick={handleRequestCallback}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-sky-500/14 hover:bg-sky-500/22 border border-sky-500/35 dark:border-sky-400/35 text-sky-800 dark:text-sky-200 font-extrabold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>{isBn ? 'কল-ব্যাক অনুরোধ পাঠান (চ্যাট)' : 'Request Call Back in Chat'}</span>
          </button>

          {/* Bottom Safety Strip */}
          <div className="pt-2 border-t border-slate-900/10 dark:border-white/10 space-y-1.5 text-[11px]">
            <div className="flex items-start gap-2 text-rose-700 dark:text-rose-300 font-bold">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>
                {isBn
                  ? 'কখনোই অগ্রিম টাকা পাঠাবেন না — ডেলিভারি চার্জও নয়!'
                  : 'Never pay in advance! Even for the delivery'}
              </span>
            </div>
            <div className="flex items-start gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                {isBn
                  ? 'বিক্রেতাকে জানান আপনি MarketBD.Net থেকে নম্বর পেয়েছেন'
                  : 'Inform the seller you got their number on MarketBD.Net'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
