import React, { useState, useRef, useEffect } from 'react';
import { useMarket } from '../../context/MarketContext';
import { useAudioCall } from '../../context/AudioCallContext';
import { isPhoneVisibleToBuyers, validateBangladeshiPhone } from '../../utils/phoneUtils';
import { formatChatTimestamp, isOwnChatMessage } from '../../utils/chatUtils';
import { isEffectiveLoggedIn, isEffectiveAdmin, getApiAuthHeaders } from '../../utils/authOwnership';
import {
  Send,
  Lock,
  Unlock,
  LogIn,
  Image as ImageIcon,
  Film,
  Smile,
  DollarSign,
  Phone,
  PhoneCall,
  Video,
  Check,
  CheckCheck,
  X,
  Trash2,
  ArrowLeft,
  Maximize2,
  Download,
  Search,
  MessageSquare,
  ExternalLink,
  Loader2,
  ShieldAlert,
} from 'lucide-react';

type EmojiTabKey = 'smileys' | 'love' | 'deals' | 'greetings';

const EMOJI_GROUPS: Record<EmojiTabKey, { labelBn: string; labelEn: string; emojis: string[] }> = {
  smileys: {
    labelBn: 'স্মাইলি',
    labelEn: 'Smileys',
    emojis: ['😀', '😃', '😄', '😁', '😊', '😉', '😍', '🤩', '🥳', '😎', '😇', '🙏', '👍', '👌', '🤝', '👏'],
  },
  love: {
    labelBn: 'রিয়েক্ট',
    labelEn: 'Reactions',
    emojis: ['❤️', '🧡', '💛', '💚', '💙', '💖', '💯', '🔥', '✨', '⭐', '🌟', '🎉', '💐', '✅', '🏆', '💎'],
  },
  deals: {
    labelBn: 'ডিল ও কল',
    labelEn: 'Deals',
    emojis: ['💰', '💵', '💳', '🛒', '🛍️', '📦', '🚚', '📞', '📹', '💬', '📍', '🕒', '🔔', '🎁', '🏷️', '⚡'],
  },
  greetings: {
    labelBn: 'শুভেচ্ছা',
    labelEn: 'Everyday',
    emojis: ['👋', '🤲', '🕌', '🌙', '🌺', '☕', '🏡', '🚗', '🏍️', '📱', '💻', '⌚', '📷', '🎧', '👔', '🫶'],
  },
};

const MAX_RAW_MEDIA_BYTES = 11 * 1024 * 1024; // ~11MB file -> fits 12MB decoded server limit comfortably

export const ChatDrawer: React.FC = () => {
  const {
    language,
    chatThreads,
    activeChat,
    setActiveChat,
    sendMessage,
    toggleChatReplyLock,
    markChatThreadRead,
    deleteChatThread,
    products,
    setSelectedProduct,
    setActiveTab,
    isLoggedIn,
    openAuthModal,
    userRole,
    currentUser,
  } = useMarket();
  const { startAudioCall } = useAudioCall();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'unread'>('all');
  const [messageInput, setMessageInput] = useState('');
  const [offerInput, setOfferInput] = useState('');
  const [showOfferBox, setShowOfferBox] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Rich Media (Photo + Video) & Emoji Picker
  const [attachedImage, setAttachedImage] = useState<string>('');
  const [attachedVideo, setAttachedVideo] = useState<string>('');
  const [isUploadingMedia, setIsUploadingMedia] = useState<boolean>(false);
  const [mediaError, setMediaError] = useState<string>('');
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState<boolean>(false);
  const [emojiTab, setEmojiTab] = useState<EmojiTabKey>('smileys');

  const chatFileInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const userScrolledUpRef = useRef<boolean>(false);

  const isAdminViewer = isEffectiveAdmin(isLoggedIn, currentUser, userRole);
  const isReplyLocked = Boolean(activeChat?.replyDisabled) && !isAdminViewer;

  const handleViewAd = () => {
    if (!activeChat) return;
    const product = products.find(p => p.id === activeChat.productId);
    if (product) {
      setSelectedProduct(product);
      setActiveTab('product-details');
    }
  };

  const handleContainerScroll = () => {
    if (!messagesContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
    userScrolledUpRef.current = scrollHeight - scrollTop - clientHeight >= 80;
  };

  const activeMessages = Array.isArray(activeChat?.messages) ? activeChat.messages : [];

  useEffect(() => {
    if (messagesContainerRef.current && !userScrolledUpRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [activeMessages.length]);

  useEffect(() => {
    userScrolledUpRef.current = false;
    setConfirmDeleteId(null);
    setShowOfferBox(false);
    setShowEmojiPicker(false);
    setAttachedImage('');
    setAttachedVideo('');
    setMediaError('');
    if (activeChat?.id && Number(activeChat.unreadCount || 0) > 0) {
      markChatThreadRead(activeChat.id);
    }
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [activeChat?.id]);

  const isCurrentUserSeller = (thread: (typeof chatThreads)[number]) => {
    return (
      Boolean(currentUser?.id && thread.seller?.id === currentUser.id) ||
      Boolean(isAdminViewer && (thread.isCustomerCare || thread.seller?.id === 'admin-master')) ||
      Boolean(
        currentUser?.phone &&
          thread.seller?.phone &&
          currentUser.phone.replace(/\D/g, '') === thread.seller.phone.replace(/\D/g, '')
      )
    );
  };

  const getCounterpartName = (thread: (typeof chatThreads)[number]) => {
    if (isCurrentUserSeller(thread)) {
      return thread.buyerName || thread.buyerPhone || (language === 'bn' ? 'ক্রেতা' : 'Buyer');
    }
    return thread.seller?.name || (language === 'bn' ? 'বিক্রেতা' : 'Seller');
  };

  const getActiveCallTarget = () => {
    if (!activeChat) return { canCall: false, telLink: '', waLink: '', displayPhone: '' };
    const viewerIsSeller = isCurrentUserSeller(activeChat);
    const linkedProduct = products.find(p => p.id === activeChat.productId);
    const rawPhone = viewerIsSeller
      ? activeChat.buyerPhone || ''
      : isPhoneVisibleToBuyers(linkedProduct || activeChat.seller)
      ? activeChat.seller?.phone || ''
      : '';

    if (!rawPhone.trim()) {
      return { canCall: false, telLink: '', waLink: '', displayPhone: '' };
    }

    const parsed = validateBangladeshiPhone(rawPhone, language);
    if (parsed.isValid) {
      const waText = encodeURIComponent(
        language === 'bn'
          ? `আসসালামু আলাইকুম, MarketBD.Net-এ "${activeChat.productTitle || 'বিজ্ঞাপন'}" নিয়ে কথা বলতে চাচ্ছি।`
          : `Hi, calling regarding "${activeChat.productTitle || 'listing'}" on MarketBD.Net.`
      );
      return {
        canCall: true,
        telLink: parsed.telLink,
        waLink: `https://wa.me/88${parsed.normalized}?text=${waText}`,
        displayPhone: parsed.formatted,
      };
    }

    const cleanDigits = rawPhone.replace(/[^\d+]/g, '');
    return cleanDigits.length >= 8
      ? { canCall: true, telLink: `tel:${cleanDigits}`, waLink: '', displayPhone: rawPhone }
      : { canCall: false, telLink: '', waLink: '', displayPhone: '' };
  };

  const callTarget = getActiveCallTarget();

  const handleStartCall = (callType: 'audio' | 'video') => {
    if (!activeChat || isReplyLocked) return;
    userScrolledUpRef.current = false;
    startAudioCall({
      callType,
      thread: activeChat,
      telLink: callTarget.telLink,
      waLink: callTarget.waLink,
      displayPhone: callTarget.displayPhone,
    });
  };

  const visibleThreads = chatThreads.filter(thread => {
    if (filterTab === 'unread' && (!thread.unreadCount || thread.unreadCount <= 0)) {
      return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const counterpart = getCounterpartName(thread).toLowerCase();
    return (
      counterpart.includes(q) ||
      (thread.productTitle || '').toLowerCase().includes(q) ||
      (thread.lastMessage || '').toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    if (!activeChat && visibleThreads.length > 0) {
      if (typeof window !== 'undefined' && window.innerWidth >= 768) {
        setActiveChat(visibleThreads[0]);
      }
    }
  }, [activeChat, visibleThreads.length]);

  const unreadTotal = chatThreads.filter(t => Number(t.unreadCount || 0) > 0).length;

  const processMediaFile = (file: File) => {
    if (isReplyLocked || !file) return;
    const isImg = file.type.startsWith('image/');
    const isVid = file.type.startsWith('video/');

    if (!isImg && !isVid) {
      setMediaError(
        language === 'bn'
          ? 'শুধুমাত্র ছবি বা ভিডিও ফাইল সিলেক্ট করুন।'
          : 'Only image or video files are supported.'
      );
      return;
    }

    if (file.size > MAX_RAW_MEDIA_BYTES) {
      setMediaError(
        language === 'bn'
          ? 'ফাইলের আকার ১১ মেগাবাইটের বেশি হওয়া যাবে না।'
          : 'File size must be under 11MB.'
      );
      return;
    }

    setMediaError('');
    setIsUploadingMedia(true);

    const reader = new FileReader();
    reader.onerror = () => {
      setIsUploadingMedia(false);
      setMediaError(
        language === 'bn' ? 'ফাইল পড়া যায়নি, আবার চেষ্টা করুন।' : 'Failed to read file.'
      );
    };
    reader.onload = async evt => {
      const dataUrl = typeof evt.target?.result === 'string' ? evt.target.result : '';
      if (!dataUrl) {
        setIsUploadingMedia(false);
        return;
      }
      try {
        const res = await fetch('/api/chats/media', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getApiAuthHeaders(currentUser),
          },
          body: JSON.stringify({
            dataUrl,
            filename: file.name,
            mimeType: file.type,
          }),
        });

        if (res.ok) {
          const data = await res.json();
          if (data?.url) {
            if (isVid) {
              setAttachedImage('');
              setAttachedVideo(data.url);
            } else {
              setAttachedVideo('');
              setAttachedImage(data.url);
            }
            setIsUploadingMedia(false);
            return;
          }
        }

        // Inline fallback ONLY for compact images (< 550KB)
        if (isImg && file.size < 550 * 1024) {
          setAttachedVideo('');
          setAttachedImage(dataUrl);
        } else {
          setMediaError(
            language === 'bn'
              ? 'মিডিয়া আপলোড ব্যর্থ হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
              : 'Media upload failed. Please try again.'
          );
        }
      } catch {
        if (isImg && file.size < 550 * 1024) {
          setAttachedVideo('');
          setAttachedImage(dataUrl);
        } else {
          setMediaError(
            language === 'bn'
              ? 'সার্ভারের সাথে সংযোগ পাওয়া যায়নি।'
              : 'Could not reach upload server.'
          );
        }
      } finally {
        setIsUploadingMedia(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleMediaSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processMediaFile(file);
    }
    e.target.value = '';
  };

  const insertEmoji = (emoji: string) => {
    if (isReplyLocked) return;
    setMessageInput(prev => `${prev}${emoji}`);
    textInputRef.current?.focus();
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReplyLocked || isUploadingMedia) return;
    if ((!messageInput.trim() && !attachedImage && !attachedVideo) || !activeChat) return;

    sendMessage(
      activeChat.id,
      messageInput.trim(),
      undefined,
      attachedImage || undefined,
      attachedVideo || undefined
    );
    setMessageInput('');
    setAttachedImage('');
    setAttachedVideo('');
    setShowEmojiPicker(false);
    setMediaError('');
    userScrolledUpRef.current = false;
  };

  const handleSendOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReplyLocked) return;
    const amount = Number(offerInput);
    if (!amount || amount <= 0 || !activeChat) return;

    sendMessage(
      activeChat.id,
      `${language === 'bn' ? 'দাম অফার:' : 'Price Offer:'} ৳${amount.toLocaleString()}`,
      amount
    );
    setOfferInput('');
    setShowOfferBox(false);
    userScrolledUpRef.current = false;
  };

  const quickChips = [
    { bn: 'এটি কি এখনো আছে?', en: 'Is this still available?' },
    { bn: 'শেষ দাম কত?', en: 'What is the last price?' },
    { bn: 'লোকেশন কোথায়?', en: 'Where is the location?' },
    { bn: 'কুরিয়ার করা যাবে?', en: 'Can you deliver via courier?' },
  ];

  if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
    return (
      <div className="mbd-glass-canvas max-w-xl mx-auto py-12 px-4 text-center rounded-3xl animate-in fade-in duration-300">
        <div className="mbd-glass-card rounded-3xl p-8 space-y-5">
          <div className="w-16 h-16 bg-[#E60000]/12 dark:bg-[#E60000]/25 text-[#E60000] dark:text-[#FFD000] rounded-full flex items-center justify-center mx-auto border border-[#E60000]/25 dark:border-[#FFD000]/30 shadow-sm">
            <Lock className="w-8 h-8" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-[#1A1A1A] dark:text-white">
              {language === 'bn' ? 'চ্যাট ও ইনবক্স দেখতে লগইন করুন' : 'Log in to access your Inbox'}
            </h1>
            <p className="text-xs text-[#1A1A1A]/70 dark:text-slate-300 mt-2 max-w-md mx-auto leading-relaxed">
              {language === 'bn'
                ? 'ক্রেতা ও বিক্রেতার সাথে সরাসরি মেসেজ আদান-প্রদান ও অফার দেখতে অনুগ্রহ করে লগইন করুন।'
                : 'Please sign in to send messages, negotiate offers, and manage your conversations.'}
            </p>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => openAuthModal('chat')}
              className="mbd-btn-crimson w-full sm:w-auto px-8 py-3 font-extrabold rounded-xl transition flex items-center justify-center gap-2 text-sm cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{language === 'bn' ? 'লগইন / সাইনআপ করুন' : 'Log In / Register'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="mbd-glass-subcard w-full sm:w-auto px-6 py-3 hover:border-[#E60000]/45 text-[#1A1A1A] dark:text-slate-100 font-bold rounded-xl transition text-sm cursor-pointer"
            >
              {language === 'bn' ? 'হোমে ফিরে যান' : 'Back to Home'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mbd-glass-canvas max-w-5xl mx-auto py-3 sm:py-5 px-2 sm:px-4 rounded-3xl">
      <div className="mbd-glass-card rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-3 h-[80vh] max-h-[760px] min-h-[480px]">
        {/* Left Pane: Inbox */}
        <div
          className={`border-r border-slate-900/10 dark:border-white/10 flex flex-col min-h-0 bg-white/45 dark:bg-slate-950/55 backdrop-blur-[14px] ${
            activeChat ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="p-3.5 bg-white/60 dark:bg-slate-900/70 backdrop-blur-[14px] border-b border-slate-900/10 dark:border-white/10 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-black text-[#1A1A1A] dark:text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#E60000] dark:text-[#FFD000]" />
                <span>{language === 'bn' ? 'আমার চ্যাট' : 'My Chats'}</span>
              </h2>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setFilterTab('all')}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                    filterTab === 'all'
                      ? 'mbd-btn-crimson'
                      : 'mbd-glass-subcard text-[#1A1A1A] dark:text-slate-200'
                  }`}
                >
                  {language === 'bn' ? `সব (${chatThreads.length})` : `All (${chatThreads.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterTab('unread')}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                    filterTab === 'unread'
                      ? 'mbd-btn-crimson'
                      : 'mbd-glass-subcard text-[#1A1A1A] dark:text-slate-200'
                  }`}
                >
                  {language === 'bn' ? `অপঠিত (${unreadTotal})` : `Unread (${unreadTotal})`}
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={language === 'bn' ? 'নাম বা বিজ্ঞাপন খুঁজুন...' : 'Search by name or ad...'}
                className="mbd-glass-subcard w-full pl-8 pr-3 py-1.5 rounded-xl text-xs text-[#1A1A1A] dark:text-slate-100 focus:outline-none focus:border-[#E60000] dark:focus:border-[#FFD000]"
              />
            </div>
          </div>

          <div className="overflow-y-auto flex-1 divide-y divide-slate-900/8 dark:divide-white/8">
            {visibleThreads.length > 0 ? (
              visibleThreads.map(thread => {
                const isActive = activeChat?.id === thread.id;
                const counterpartName = getCounterpartName(thread);
                const isUnread = thread.unreadCount > 0;

                return (
                  <div
                    key={thread.id}
                    onClick={() => setActiveChat(thread)}
                    className={`p-3 cursor-pointer transition flex items-center gap-3 ${
                      isActive
                        ? 'bg-[#E60000]/10 dark:bg-[#E60000]/20 border-l-4 border-[#E60000] dark:border-[#FFD000]'
                        : 'bg-white/30 dark:bg-transparent hover:bg-white/65 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <img
                        src={thread.productImage || '/logo.jpg'}
                        alt={thread.productTitle || 'Chat'}
                        onError={e => {
                          (e.currentTarget as HTMLImageElement).src = '/logo.jpg';
                        }}
                        className="w-12 h-12 rounded-xl object-cover border border-white/70 dark:border-white/15 bg-white/60"
                      />
                      {isUnread && (
                        <span className="absolute -top-1 -right-1 w-4 h-4 bg-[#E60000] text-white text-[9px] font-black rounded-full flex items-center justify-center shadow-xs">
                          {thread.unreadCount}
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-baseline gap-1">
                        <h4
                          className={`text-xs truncate flex items-center gap-1 ${
                            isUnread
                              ? 'font-black text-slate-950 dark:text-white'
                              : 'font-bold text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <span className="truncate">{counterpartName}</span>
                          {thread.replyDisabled && (
                            <Lock
                              className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0"
                              aria-label={language === 'bn' ? 'রিপ্লাই বন্ধ' : 'One-way'}
                            />
                          )}
                        </h4>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatChatTimestamp(thread.lastMessageTime, language)}
                        </span>
                      </div>

                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {thread.productTitle} • ৳{(thread.productPrice || 0).toLocaleString()}
                      </p>

                      <p
                        className={`text-xs truncate mt-0.5 ${
                          isUnread
                            ? 'font-bold text-[#E60000] dark:text-[#FFD000]'
                            : 'text-[#1A1A1A]/75 dark:text-slate-300'
                        }`}
                      >
                        {thread.lastMessage ||
                          (language === 'bn' ? 'নতুন চ্যাট — মেসেজ পাঠান' : 'New chat — say hello')}
                      </p>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="p-8 text-center space-y-3">
                <div className="mbd-glass-subcard w-12 h-12 mx-auto rounded-full flex items-center justify-center text-[#E60000] dark:text-[#FFD000]">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <p className="text-xs font-bold text-[#1A1A1A] dark:text-slate-200">
                  {language === 'bn' ? 'এখনো কোনো মেসেজ নেই' : 'No conversations yet'}
                </p>
                <p className="text-[11px] text-[#1A1A1A]/65 dark:text-slate-400">
                  {isAdminViewer
                    ? language === 'bn'
                      ? 'এডমিন প্যানেলের "কাস্টমার ম্যানেজমেন্ট" থেকে যেকোনো কাস্টমারের পাশে চ্যাট বাটনে ক্লিক করে সরাসরি মেসেজ শুরু করুন।'
                      : 'Open Admin Customer Management and tap Chat next to any customer to message them directly.'
                    : language === 'bn'
                    ? 'যেকোনো বিজ্ঞাপনে গিয়ে "সরাসরি চ্যাট করুন" বাটনে ক্লিক করলে এখানে কথোপকথন শুরু হবে।'
                    : 'Open any ad and tap Chat to message the seller directly.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {isAdminViewer && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('admin')}
                      className="mbd-btn-crimson px-3.5 py-1.5 text-xs font-bold rounded-xl transition cursor-pointer"
                    >
                      {language === 'bn' ? 'কাস্টমার তালিকা দেখুন' : 'View Customers'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('home')}
                    className="mbd-btn-amber px-3.5 py-1.5 text-xs font-bold rounded-xl transition cursor-pointer"
                  >
                    {language === 'bn' ? 'বিজ্ঞাপন দেখুন' : 'Browse Ads'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Active Conversation */}
        <div
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault();
            if (isReplyLocked) return;
            const file = e.dataTransfer.files?.[0];
            if (file) processMediaFile(file);
          }}
          className={`md:col-span-2 flex flex-col h-full min-h-0 bg-white/30 dark:bg-slate-900/45 backdrop-blur-[14px] ${
            !activeChat ? 'hidden md:flex' : 'flex'
          }`}
        >
          {activeChat ? (
            <>
              {/* Conversation Header */}
              <div className="p-2.5 sm:p-3 bg-white/65 dark:bg-slate-950/70 backdrop-blur-[14px] border-b border-slate-900/10 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveChat(null)}
                    className="mbd-glass-subcard md:hidden p-1.5 rounded-lg text-[#1A1A1A] dark:text-slate-200 shrink-0 cursor-pointer"
                    title={language === 'bn' ? 'ইনবক্স' : 'Back to Inbox'}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <img
                    src={activeChat.productImage || '/logo.jpg'}
                    alt=""
                    onClick={handleViewAd}
                    onError={e => {
                      (e.currentTarget as HTMLImageElement).src = '/logo.jpg';
                    }}
                    className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/70 dark:border-white/15 cursor-pointer shadow-xs"
                  />

                  <div className="min-w-0">
                    <h4
                      onClick={handleViewAd}
                      className="font-bold text-xs sm:text-sm text-[#1A1A1A] dark:text-white truncate cursor-pointer hover:text-[#E60000] dark:hover:text-[#FFD000] flex items-center gap-1"
                    >
                      <span className="truncate">{activeChat.productTitle}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                    </h4>
                    <div className="flex items-center gap-1.5 text-[11px] mt-0.5">
                      <span className="font-black text-[#E60000] dark:text-[#FFD000]">
                        ৳{(activeChat.productPrice || 0).toLocaleString()}
                      </span>
                      <span className="text-slate-400">•</span>
                      <span className="font-semibold text-[#1A1A1A]/75 dark:text-slate-300 truncate">
                        {getCounterpartName(activeChat)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Admin One-Way Lock Toggle */}
                  {isAdminViewer && (
                    <button
                      type="button"
                      onClick={() => toggleChatReplyLock(activeChat.id, !activeChat.replyDisabled)}
                      className={`text-[11px] font-bold px-2.5 py-1.5 rounded-xl border transition cursor-pointer flex items-center gap-1 ${
                        activeChat.replyDisabled
                          ? 'bg-amber-500/20 border-amber-500/45 text-amber-800 dark:text-amber-300'
                          : 'bg-slate-900/5 dark:bg-white/10 border-slate-300/60 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:border-amber-500/50'
                      }`}
                      title={
                        activeChat.replyDisabled
                          ? language === 'bn'
                            ? 'গ্রাহকের রিপ্লাই অপশন চালু করুন'
                            : 'Unlock customer replies'
                          : language === 'bn'
                          ? 'গ্রাহকের রিপ্লাই অপশন বন্ধ রাখুন'
                          : 'Lock customer replies (one-way)'
                      }
                    >
                      {activeChat.replyDisabled ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        <Unlock className="w-3.5 h-3.5" />
                      )}
                      <span className="hidden lg:inline">
                        {activeChat.replyDisabled
                          ? language === 'bn'
                            ? 'রিপ্লাই বন্ধ'
                            : 'Locked'
                          : language === 'bn'
                          ? 'রিপ্লাই খোলা'
                          : 'Unlocked'}
                      </span>
                    </button>
                  )}

                  {!isReplyLocked && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowOfferBox(!showOfferBox)}
                        className="mbd-btn-amber text-[11px] font-bold px-2.5 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1"
                      >
                        <DollarSign className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">
                          {language === 'bn' ? 'দাম অফার' : 'Offer'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartCall('video')}
                        className="text-[11px] font-extrabold px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-500 hover:brightness-110 text-white shadow-sm transition flex items-center gap-1 cursor-pointer"
                        title={
                          language === 'bn' ? 'সরাসরি HD ভিডিও কল করুন' : 'Start live HD video call'
                        }
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span className="hidden lg:inline">
                          {language === 'bn' ? 'ভিডিও কল' : 'Video'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartCall('audio')}
                        className="mbd-btn-call-mint text-[11px] font-extrabold px-2.5 py-1.5 rounded-xl transition flex items-center gap-1 cursor-pointer"
                        title={
                          language === 'bn'
                            ? 'সরাসরি ইন-অ্যাপ অডিও কল করুন'
                            : 'Start live in-app audio call'
                        }
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">
                          {language === 'bn' ? 'অডিও কল' : 'Audio Call'}
                        </span>
                      </button>
                    </>
                  )}

                  {callTarget.canCall && (
                    <a
                      href={callTarget.telLink}
                      className="mbd-glass-badge border-emerald-500/45 text-emerald-700 dark:text-[#2EE59D] text-[11px] font-bold px-2.5 py-1.5 rounded-xl transition flex items-center gap-1 hover:scale-[1.03]"
                      title={
                        language === 'bn'
                          ? `সরাসরি ফোন কল (${callTarget.displayPhone})`
                          : `Direct Call (${callTarget.displayPhone})`
                      }
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">
                        {language === 'bn' ? 'ফোন' : 'Phone'}
                      </span>
                    </a>
                  )}

                  {isAdminViewer &&
                    (confirmDeleteId === activeChat.id ? (
                      <div className="mbd-glass-badge flex items-center gap-1 px-2 py-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => {
                            deleteChatThread(activeChat.id);
                            setConfirmDeleteId(null);
                          }}
                          className="text-[10px] font-black text-[#E60000] dark:text-red-400 hover:underline cursor-pointer"
                        >
                          {language === 'bn' ? 'হ্যাঁ, মুছুন' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:text-[#1A1A1A] cursor-pointer ml-1"
                        >
                          {language === 'bn' ? 'না' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(activeChat.id)}
                        className="p-1.5 text-slate-500 dark:text-slate-300 hover:text-[#E60000] hover:bg-[#E60000]/10 rounded-lg transition cursor-pointer"
                        title={language === 'bn' ? 'চ্যাট মুছুন (শুধু এডমিন)' : 'Delete conversation (Admin only)'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ))}
                </div>
              </div>

              {/* Price Offer Inline Bar */}
              {showOfferBox && !isReplyLocked && (
                <form
                  onSubmit={handleSendOffer}
                  className="p-2.5 bg-[#FFD000]/18 dark:bg-[#FFD000]/12 backdrop-blur-[14px] border-b border-[#FFD000]/40 dark:border-[#FFD000]/25 flex items-center gap-2 shrink-0"
                >
                  <span className="text-xs font-bold text-[#1A1A1A] dark:text-[#FFD000] shrink-0">
                    {language === 'bn' ? 'আপনার দাম (৳):' : 'Your Offer (৳):'}
                  </span>
                  <input
                    type="number"
                    min="1"
                    value={offerInput}
                    onChange={e => setOfferInput(e.target.value)}
                    placeholder="e.g. 12000"
                    className="mbd-glass-subcard px-2.5 py-1.5 rounded-lg text-xs font-bold w-32 text-[#1A1A1A] dark:text-slate-100"
                    required
                  />
                  <button
                    type="submit"
                    className="mbd-btn-crimson text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                  >
                    {language === 'bn' ? 'অফার পাঠান' : 'Send Offer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowOfferBox(false)}
                    className="ml-auto text-slate-600 dark:text-slate-300 hover:text-[#E60000] p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </form>
              )}

              {/* Messages Feed */}
              <div
                ref={messagesContainerRef}
                onScroll={handleContainerScroll}
                className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-2.5 bg-transparent"
              >
                {activeMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
                    <p className="text-xs font-bold text-[#1A1A1A] dark:text-slate-200">
                      {language === 'bn'
                        ? `"${activeChat.productTitle || 'চ্যাট'}" নিয়ে আলোচনা শুরু করুন`
                        : `Start chatting about "${activeChat.productTitle || 'Chat'}"`}
                    </p>
                    <p className="text-[11px] text-[#1A1A1A]/65 dark:text-slate-400">
                      {isReplyLocked
                        ? language === 'bn'
                          ? 'এই বার্তাটি মার্কেটবিডি এডমিনের পক্ষ থেকে পাঠানো হয়েছে।'
                          : 'This conversation contains official notices from MarketBD Admin.'
                        : language === 'bn'
                        ? 'নিচের যেকোনো প্রশ্ন ট্যাপ করুন অথবা ছবি, ভিডিও ও ইমোজি সহ মেসেজ পাঠান।'
                        : 'Tap a quick question below or send messages with photos, videos, and emojis.'}
                    </p>
                  </div>
                ) : (
                  activeMessages.map(msg => {
                    const isMe = isOwnChatMessage(msg, activeChat, currentUser);
                    const hideAutoCaption =
                      (msg.image && (msg.text === '📷 [ছবি]' || msg.text === '📷 [Photo]')) ||
                      (msg.video && (msg.text === '🎬 [ভিডিও]' || msg.text === '🎬 [Video]'));

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] sm:max-w-md px-3.5 py-2.5 rounded-2xl text-xs ${
                            isMe
                              ? 'mbd-btn-crimson rounded-br-none'
                              : 'mbd-glass-subcard text-[#1A1A1A] dark:text-slate-100 rounded-bl-none'
                          }`}
                        >
                          {msg.isOffer && msg.offerAmount && (
                            <div
                              className={`mb-1 pb-1 border-b font-bold text-[11px] ${
                                isMe
                                  ? 'border-white/25 text-[#FFD000]'
                                  : 'border-slate-900/10 dark:border-white/15 text-[#E60000] dark:text-[#FFD000]'
                              }`}
                            >
                              {language === 'bn' ? 'দাম অফার:' : 'Price Offer:'} ৳
                              {msg.offerAmount.toLocaleString()}
                            </div>
                          )}

                          {msg.image && (
                            <div className="mb-1.5 overflow-hidden rounded-xl max-w-xs relative group">
                              <img
                                src={msg.image}
                                alt="Attachment"
                                className="w-full max-h-56 object-cover cursor-pointer"
                                onClick={() => setEnlargedImage(msg.image!)}
                              />
                              <div className="absolute top-1.5 right-1.5 bg-black/60 text-white p-1 rounded-md opacity-0 group-hover:opacity-100 transition pointer-events-none">
                                <Maximize2 className="w-3 h-3" />
                              </div>
                            </div>
                          )}

                          {msg.video && (
                            <div className="mb-1.5 overflow-hidden rounded-xl max-w-xs border border-white/25 bg-black">
                              <video
                                src={msg.video}
                                controls
                                playsInline
                                preload="metadata"
                                className="w-full max-h-60 object-contain"
                              />
                            </div>
                          )}

                          {!hideAutoCaption && msg.text && (
                            <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                          )}

                          <div
                            className={`text-[9.5px] mt-1 flex items-center justify-end gap-1 ${
                              isMe ? 'text-white/80' : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            <span>{formatChatTimestamp(msg.timestamp, language)}</span>
                            {isMe &&
                              (msg.status === 'seen' ? (
                                <CheckCheck className="w-3.5 h-3.5 text-[#FFD000]" />
                              ) : msg.status === 'delivered' ? (
                                <CheckCheck className="w-3.5 h-3.5 text-white/90" />
                              ) : (
                                <Check className="w-3.5 h-3.5 text-white/80" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {isReplyLocked ? (
                /* ===================== ONE-WAY NO-REPLY LOCKED FOOTER ===================== */
                <div className="p-3.5 bg-gradient-to-r from-amber-500/18 via-rose-500/12 to-amber-500/18 dark:from-amber-950/60 dark:via-slate-900/80 dark:to-rose-950/50 backdrop-blur-[14px] border-t border-amber-500/35 shrink-0">
                  <div className="flex items-center justify-center gap-2 text-center">
                    <div className="w-7 h-7 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                      <ShieldAlert className="w-4 h-4" />
                    </div>
                    <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200 leading-snug">
                      {language === 'bn'
                        ? activeChat.replyDisabledNoticeBn ||
                          'এটি মার্কেটবিডি এডমিনের পক্ষ থেকে একমুখী বার্তা — এই চ্যাটে রিপ্লাই অপশন বন্ধ রয়েছে।'
                        : activeChat.replyDisabledNoticeEn ||
                          'This is a one-way message from MarketBD Admin — replies are disabled for this chat.'}
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Compact 4 Quick Questions */}
                  <div className="bg-white/55 dark:bg-slate-950/65 backdrop-blur-[14px] px-3 py-1.5 border-t border-slate-900/10 dark:border-white/10 flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0">
                    {quickChips.map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => sendMessage(activeChat.id, language === 'bn' ? q.bn : q.en)}
                        className="mbd-glass-badge px-2.5 py-1 hover:border-[#E60000]/50 hover:bg-[#FFD000]/22 dark:hover:bg-[#E60000]/25 text-[#1A1A1A] dark:text-slate-100 text-[11px] font-semibold rounded-full transition shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        {language === 'bn' ? q.bn : q.en}
                      </button>
                    ))}
                  </div>

                  {/* Message Input Footer + Rich Media + Emoji Picker */}
                  <div className="relative bg-white/65 dark:bg-slate-900/75 backdrop-blur-[14px] border-t border-slate-900/10 dark:border-white/10 shrink-0">
                    {/* Floating Categorized Emoji Picker Popover */}
                    {showEmojiPicker && (
                      <div className="absolute bottom-full left-2 right-2 sm:left-3 sm:right-auto sm:w-80 mb-2 rounded-2xl border border-white/60 dark:border-white/15 bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl shadow-2xl p-2.5 z-30 animate-in fade-in slide-in-from-bottom-2 duration-150">
                        <div className="flex items-center justify-between gap-1 pb-2 border-b border-slate-200/80 dark:border-white/10">
                          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                            {(Object.keys(EMOJI_GROUPS) as EmojiTabKey[]).map(tabKey => (
                              <button
                                key={tabKey}
                                type="button"
                                onClick={() => setEmojiTab(tabKey)}
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold transition whitespace-nowrap cursor-pointer ${
                                  emojiTab === tabKey
                                    ? 'bg-gradient-to-r from-[#E60000] to-amber-500 text-white'
                                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
                                }`}
                              >
                                {language === 'bn'
                                  ? EMOJI_GROUPS[tabKey].labelBn
                                  : EMOJI_GROUPS[tabKey].labelEn}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowEmojiPicker(false)}
                            className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-8 gap-1 pt-2">
                          {EMOJI_GROUPS[emojiTab].emojis.map(em => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => insertEmoji(em)}
                              className="h-9 rounded-lg hover:bg-amber-500/15 dark:hover:bg-white/10 flex items-center justify-center text-lg transition active:scale-125 cursor-pointer"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Error or Upload Progress Banner */}
                    {mediaError && (
                      <div className="px-3 py-1.5 bg-rose-500/15 border-b border-rose-500/25 flex items-center justify-between text-[11px] font-bold text-rose-700 dark:text-rose-300">
                        <span>{mediaError}</span>
                        <button
                          type="button"
                          onClick={() => setMediaError('')}
                          className="p-0.5 hover:opacity-75 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {isUploadingMedia && (
                      <div className="px-3 py-2 bg-sky-500/15 border-b border-sky-500/25 flex items-center gap-2 text-xs font-bold text-sky-700 dark:text-sky-300">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>
                          {language === 'bn'
                            ? 'ছবি / ভিডিও আপলোড হচ্ছে...'
                            : 'Uploading photo / video...'}
                        </span>
                      </div>
                    )}

                    {/* Image Attachment Preview */}
                    {attachedImage && (
                      <div className="px-3 py-2 bg-white/50 dark:bg-slate-800/60 border-b border-slate-900/10 dark:border-white/10 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <img
                            src={attachedImage}
                            alt="Preview"
                            className="w-10 h-10 object-cover rounded-lg border border-white/70 dark:border-white/20"
                          />
                          <span className="text-xs font-semibold text-[#1A1A1A] dark:text-slate-200">
                            {language === 'bn' ? 'ছবি পাঠানোর জন্য প্রস্তুত' : 'Photo ready to send'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAttachedImage('')}
                          className="p-1 text-[#E60000] hover:bg-[#E60000]/10 rounded-full cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {/* Video Attachment Preview */}
                    {attachedVideo && (
                      <div className="px-3 py-2 bg-white/50 dark:bg-slate-800/60 border-b border-slate-900/10 dark:border-white/10 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <video
                            src={attachedVideo}
                            className="w-14 h-10 object-cover rounded-lg border border-violet-400/50 bg-black"
                            muted
                            playsInline
                          />
                          <span className="text-xs font-bold text-violet-700 dark:text-violet-300 flex items-center gap-1">
                            <Film className="w-3.5 h-3.5" />
                            {language === 'bn'
                              ? 'ভিডিও পাঠানোর জন্য প্রস্তুত'
                              : 'Video ready to send'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAttachedVideo('')}
                          className="p-1 text-[#E60000] hover:bg-[#E60000]/10 rounded-full cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <form onSubmit={handleSend} className="p-2 sm:p-2.5 flex items-center gap-1.5 sm:gap-2">
                      <input
                        type="file"
                        ref={chatFileInputRef}
                        onChange={handleMediaSelect}
                        accept="image/*,video/*"
                        className="hidden"
                      />

                      <button
                        type="button"
                        disabled={isUploadingMedia}
                        onClick={() => chatFileInputRef.current?.click()}
                        className="mbd-glass-subcard p-2 text-[#1A1A1A] dark:text-slate-200 hover:text-[#E60000] dark:hover:text-[#FFD000] rounded-xl transition cursor-pointer shrink-0 flex items-center gap-1"
                        title={
                          language === 'bn' ? 'ছবি বা ভিডিও পাঠান' : 'Attach photo or video'
                        }
                      >
                        <ImageIcon className="w-4 h-4" />
                        <Film className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300 hidden sm:inline" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowEmojiPicker(prev => !prev)}
                        className={`p-2 rounded-xl border transition cursor-pointer shrink-0 ${
                          showEmojiPicker
                            ? 'bg-amber-500/20 border-amber-500 text-amber-600 dark:text-amber-300'
                            : 'mbd-glass-subcard text-[#1A1A1A] dark:text-slate-200 hover:text-amber-500'
                        }`}
                        title={language === 'bn' ? 'ইমোজি' : 'Emojis'}
                      >
                        <Smile className="w-4 h-4" />
                      </button>

                      <input
                        ref={textInputRef}
                        type="text"
                        value={messageInput}
                        onChange={e => setMessageInput(e.target.value)}
                        placeholder={
                          language === 'bn'
                            ? 'মেসেজ বা ইমোজি লিখুন...'
                            : 'Write a message or emoji...'
                        }
                        className="mbd-glass-subcard flex-1 min-w-0 px-3.5 py-2 rounded-xl text-xs text-[#1A1A1A] dark:text-slate-100 focus:outline-none focus:border-[#E60000] dark:focus:border-[#FFD000]"
                      />

                      <button
                        type="submit"
                        disabled={
                          isUploadingMedia ||
                          (!messageInput.trim() && !attachedImage && !attachedVideo)
                        }
                        className="mbd-btn-crimson px-3.5 py-2 disabled:opacity-40 font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5 shrink-0 text-xs"
                      >
                        <span className="hidden sm:inline">
                          {language === 'bn' ? 'পাঠান' : 'Send'}
                        </span>
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[#1A1A1A]/65 dark:text-slate-400">
              <MessageSquare className="w-8 h-8 mb-2 opacity-40 text-[#E60000] dark:text-[#FFD000]" />
              <p className="text-xs font-semibold">
                {language === 'bn'
                  ? 'কথোপকথন দেখতে বামপাশ থেকে একটি চ্যাট বেছে নিন'
                  : 'Select a chat from the left to view messages'}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Image Lightbox Modal */}
      {enlargedImage && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setEnlargedImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center"
            onClick={e => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setEnlargedImage(null)}
              className="absolute -top-10 right-0 p-1.5 text-white bg-white/20 hover:bg-white/40 rounded-full cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={enlargedImage}
              alt="Enlarged"
              className="max-w-full max-h-[80vh] object-contain rounded-xl"
            />
            <a
              href={enlargedImage}
              download="chat-image.jpg"
              target="_blank"
              rel="noreferrer"
              className="mt-3 px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>{language === 'bn' ? 'ডাউনলোড' : 'Download'}</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
