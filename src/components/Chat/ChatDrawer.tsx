import React, { useState, useRef, useEffect } from 'react';
import { useMarket } from '../../context/MarketContext';
import { useAudioCall } from '../../context/AudioCallContext';
import { isPhoneVisibleToBuyers, validateBangladeshiPhone } from '../../utils/phoneUtils';
import { formatChatTimestamp, isOwnChatMessage } from '../../utils/chatUtils';
import { isEffectiveLoggedIn, isEffectiveAdmin, getApiAuthHeaders } from '../../utils/authOwnership';
import { getSafeCustomerDisplaySellerName } from '../../utils/sellerSanitizer';
import { storage } from '../../utils/storage';
import { registerBackHandler } from '../../utils/backNavigationRegistry';
import {
  WHATSAPP_CHAT_THEMES,
  DEFAULT_CHAT_THEME_ID,
  getWhatsAppThemeById,
  type WhatsAppThemeId,
} from '../../utils/chatThemes';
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
  ShieldCheck,
  Palette,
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
  const [isPrivacyVeiled, setIsPrivacyVeiled] = useState<boolean>(false);
  const [captureWarningVisible, setCaptureWarningVisible] = useState<boolean>(false);
  const [showThemePicker, setShowThemePicker] = useState<boolean>(false);
  const [chatThemeId, setChatThemeId] = useState<WhatsAppThemeId>(DEFAULT_CHAT_THEME_ID);
  const [showDoodlePattern, setShowDoodlePattern] = useState<boolean>(true);

  const chatFileInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const userScrolledUpRef = useRef<boolean>(false);
  const captureWarnTimerRef = useRef<number | null>(null);

  const isAdminViewer = isEffectiveAdmin(isLoggedIn, currentUser, userRole);
  const chatProtectionActive = !isAdminViewer;
  const isReplyLocked = Boolean(activeChat?.replyDisabled) && !isAdminViewer;
  const activeTheme = getWhatsAppThemeById(chatThemeId);

  useEffect(() => {
    if (!activeChat) return;
    return registerBackHandler(() => {
      setActiveChat(null);
      return true;
    });
  }, [activeChat, setActiveChat]);

  const themeStorageKey = `marketbd_chat_theme_${currentUser?.id || 'guest'}`;

  useEffect(() => {
    try {
      const raw =
        storage.getItem(themeStorageKey) ||
        storage.getItem('marketbd_chat_theme_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.themeId) {
          setChatThemeId(getWhatsAppThemeById(parsed.themeId).id);
        }
        if (typeof parsed?.doodle === 'boolean') {
          setShowDoodlePattern(parsed.doodle);
        }
      }
    } catch {
      setChatThemeId(DEFAULT_CHAT_THEME_ID);
      setShowDoodlePattern(true);
    }
  }, [themeStorageKey]);

  const handleSelectChatTheme = (nextId: WhatsAppThemeId) => {
    setChatThemeId(nextId);
    try {
      const payload = JSON.stringify({ themeId: nextId, doodle: showDoodlePattern });
      storage.setItem(themeStorageKey, payload);
      storage.setItem('marketbd_chat_theme_v1', payload);
    } catch {}
  };

  const handleToggleDoodlePattern = () => {
    const nextDoodle = !showDoodlePattern;
    setShowDoodlePattern(nextDoodle);
    try {
      const payload = JSON.stringify({ themeId: chatThemeId, doodle: nextDoodle });
      storage.setItem(themeStorageKey, payload);
      storage.setItem('marketbd_chat_theme_v1', payload);
    } catch {}
  };

  const triggerCaptureWarning = () => {
    setCaptureWarningVisible(true);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText('').catch(() => {});
      }
    } catch {}
    if (captureWarnTimerRef.current) {
      window.clearTimeout(captureWarnTimerRef.current);
    }
    captureWarnTimerRef.current = window.setTimeout(() => {
      setCaptureWarningVisible(false);
    }, 4000);
  };

  // Android Native OS FLAG_SECURE + Web Screenshot / Capture / Focus-Blur Deterrents (Customers only)
  useEffect(() => {
    const mediaBridge = (window as any)?.MarketBDMedia;
    try {
      mediaBridge?.setChatScreenProtection?.(chatProtectionActive);
    } catch {}

    if (!chatProtectionActive) {
      setIsPrivacyVeiled(false);
      setCaptureWarningVisible(false);
      return () => {
        try {
          mediaBridge?.setChatScreenProtection?.(false);
        } catch {}
      };
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = String(e.key || '').toLowerCase();
      const isPrintScreen = key === 'printscreen' || e.code === 'PrintScreen';
      const isPrintOrSave = (e.ctrlKey || e.metaKey) && (key === 'p' || key === 's');
      const isWinSnip = (e.metaKey || e.ctrlKey) && e.shiftKey && (key === 's' || key === '3' || key === '4' || key === '5');
      const isMacSnip = e.metaKey && e.shiftKey && (key === '3' || key === '4' || key === '5');

      if (isPrintScreen || isPrintOrSave || isWinSnip || isMacSnip) {
        e.preventDefault();
        e.stopPropagation();
        triggerCaptureWarning();
      }
    };

    const handleVisibilityChange = () => {
      setIsPrivacyVeiled(document.visibilityState === 'hidden');
    };

    const handleWindowBlur = () => {
      setIsPrivacyVeiled(true);
    };

    const handleWindowFocus = () => {
      setIsPrivacyVeiled(false);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (captureWarnTimerRef.current) {
        window.clearTimeout(captureWarnTimerRef.current);
      }
      try {
        mediaBridge?.setChatScreenProtection?.(false);
      } catch {}
    };
  }, [chatProtectionActive]);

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
    return getSafeCustomerDisplaySellerName(thread.seller?.name, {
      isSupportThread: Boolean(thread.isCustomerCare || thread.productId === 'customer-support'),
      language,
    });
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
          <div className="w-16 h-16 bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 rounded-full flex items-center justify-center mx-auto border border-emerald-500/30 shadow-sm">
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
              className="bg-[#00A884] hover:bg-[#008F70] text-white w-full sm:w-auto px-8 py-3 font-extrabold rounded-xl transition flex items-center justify-center gap-2 text-sm cursor-pointer shadow-sm"
            >
              <LogIn className="w-4 h-4" />
              <span>{language === 'bn' ? 'লগইন / সাইনআপ করুন' : 'Log In / Register'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="mbd-glass-subcard w-full sm:w-auto px-6 py-3 hover:border-emerald-500/45 text-[#1A1A1A] dark:text-slate-100 font-bold rounded-xl transition text-sm cursor-pointer"
            >
              {language === 'bn' ? 'হোমে ফিরে যান' : 'Back to Home'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleProtectedContextMenu = (e: React.MouseEvent) => {
    if (!chatProtectionActive) return;
    const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    e.preventDefault();
    triggerCaptureWarning();
  };

  const handleProtectedCopyCut = (e: React.ClipboardEvent) => {
    if (!chatProtectionActive) return;
    const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    e.preventDefault();
    triggerCaptureWarning();
  };

  const handleProtectedDrag = (e: React.DragEvent) => {
    if (!chatProtectionActive) return;
    e.preventDefault();
  };

  const viewerWatermarkText =
    currentUser?.phone || currentUser?.name || currentUser?.id || 'MarketBD User';

  return (
    <div
      data-chat-theme={chatThemeId}
      onContextMenu={handleProtectedContextMenu}
      onCopy={handleProtectedCopyCut}
      onCut={handleProtectedCopyCut}
      onDragStart={handleProtectedDrag}
      className={`mbd-chat-themed-root max-w-5xl mx-auto py-3 sm:py-5 px-2 sm:px-4 rounded-3xl ${
        chatProtectionActive ? 'mbd-chat-no-capture' : ''
      }`}
    >
      <div className="mbd-chat-themed-shell rounded-2xl overflow-hidden shadow-xl grid grid-cols-1 md:grid-cols-3 h-[80vh] max-h-[760px] min-h-[480px]">
        {/* Left Pane: Inbox */}
        <div
          className={`mbd-chat-sidebar border-r flex flex-col min-h-0 ${
            activeChat ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="mbd-chat-sidebar-header p-3.5 border-b space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-black flex items-center gap-2">
                <MessageSquare className="w-4 h-4 mbd-chat-accent-text" />
                <span>{language === 'bn' ? 'আমার চ্যাট' : 'My Chats'}</span>
              </h2>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setFilterTab('all')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    filterTab === 'all'
                      ? 'mbd-chat-accent-btn shadow-xs'
                      : 'mbd-chat-soft-btn opacity-85 hover:opacity-100'
                  }`}
                >
                  {language === 'bn' ? `সব (${chatThreads.length})` : `All (${chatThreads.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterTab('unread')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    filterTab === 'unread'
                      ? 'mbd-chat-accent-btn shadow-xs'
                      : 'mbd-chat-soft-btn opacity-85 hover:opacity-100'
                  }`}
                >
                  {language === 'bn' ? `অপঠিত (${unreadTotal})` : `Unread (${unreadTotal})`}
                </button>
                <button
                  type="button"
                  onClick={() => setShowThemePicker(true)}
                  className="mbd-chat-soft-btn p-1.5 rounded-lg transition cursor-pointer flex items-center gap-1 hover:brightness-95"
                  title={
                    language === 'bn'
                      ? `চ্যাট থিম: ${activeTheme.nameBn}`
                      : `Chat Theme: ${activeTheme.nameEn}`
                  }
                >
                  <Palette className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 mbd-chat-thread-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={language === 'bn' ? 'নাম বা বিজ্ঞাপন খুঁজুন...' : 'Search by name or ad...'}
                className="mbd-chat-input w-full pl-8 pr-3 py-1.5 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
          </div>

          <div className="overflow-y-auto flex-1 divide-y divide-black/5 dark:divide-white/10">
            {visibleThreads.length > 0 ? (
              visibleThreads.map(thread => {
                const isActive = activeChat?.id === thread.id;
                const counterpartName = getCounterpartName(thread);
                const isUnread = thread.unreadCount > 0;

                return (
                  <div
                    key={thread.id}
                    onClick={() => setActiveChat(thread)}
                    className={`mbd-chat-thread-row p-3 cursor-pointer transition flex items-center gap-3 ${
                      isActive ? 'mbd-chat-thread-row-active' : ''
                    }`}
                  >
                    <div className="relative shrink-0">
                      <img
                        src={thread.productImage || '/logo.jpg'}
                        alt={thread.productTitle || 'Chat'}
                        onError={e => {
                          (e.currentTarget as HTMLImageElement).src = '/logo.jpg';
                        }}
                        className="w-12 h-12 rounded-xl object-cover border border-black/10 dark:border-white/15 bg-white/80"
                      />
                      {isUnread && (
                        <span className="mbd-chat-accent-btn absolute -top-1 -right-1 w-4 h-4 text-[9px] font-black rounded-full flex items-center justify-center shadow-xs">
                          {thread.unreadCount}
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-baseline gap-1">
                        <h4
                          className={`text-xs truncate flex items-center gap-1 ${
                            isUnread ? 'font-black' : 'font-bold'
                          }`}
                        >
                          <span className="truncate">{counterpartName}</span>
                          {thread.replyDisabled && (
                            <Lock
                              className="w-3 h-3 text-amber-500 shrink-0"
                              aria-label={language === 'bn' ? 'রিপ্লাই বন্ধ' : 'One-way'}
                            />
                          )}
                        </h4>
                        <span className="mbd-chat-thread-muted text-[10px] shrink-0">
                          {formatChatTimestamp(thread.lastMessageTime, language)}
                        </span>
                      </div>

                      <p className="mbd-chat-thread-muted text-[11px] font-medium truncate mt-0.5">
                        {thread.productTitle} · ৳{(thread.productPrice || 0).toLocaleString()}
                      </p>

                      <p
                        className={`text-xs truncate mt-0.5 ${
                          isUnread ? 'font-bold mbd-chat-accent-text' : 'mbd-chat-thread-muted'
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
                <div className="mbd-chat-soft-btn w-12 h-12 mx-auto rounded-full flex items-center justify-center">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <p className="text-xs font-bold">
                  {language === 'bn' ? 'এখনো কোনো মেসেজ নেই' : 'No conversations yet'}
                </p>
                <p className="mbd-chat-thread-muted text-[11px]">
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
                      className="mbd-chat-accent-btn px-3.5 py-1.5 text-xs font-bold rounded-xl transition cursor-pointer"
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
          className={`md:col-span-2 flex flex-col h-full min-h-0 ${
            showDoodlePattern ? 'mbd-chat-wallpaper-doodle' : 'mbd-chat-wallpaper'
          } ${!activeChat ? 'hidden md:flex' : 'flex'}`}
        >
          {activeChat ? (
            <>
              {/* Conversation Header (WhatsApp Theme Bar) */}
              <div className="mbd-chat-header p-2.5 sm:p-3 border-b flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveChat(null)}
                    className="bg-white/15 hover:bg-white/25 md:hidden p-1.5 rounded-lg shrink-0 cursor-pointer transition"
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
                    className="w-10 h-10 rounded-full object-cover shrink-0 border-2 border-white/40 cursor-pointer shadow-xs"
                  />

                  <div className="min-w-0">
                    <h4
                      onClick={handleViewAd}
                      className="font-bold text-xs sm:text-sm truncate cursor-pointer hover:underline flex items-center gap-1"
                    >
                      <span className="truncate">{activeChat.productTitle}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 opacity-75" />
                    </h4>
                    <div className="mbd-chat-header-sub flex items-center gap-1.5 text-[11px] mt-0.5">
                      <span className="font-black">
                        ৳{(activeChat.productPrice || 0).toLocaleString()}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold truncate">
                        {getCounterpartName(activeChat)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                  {/* WhatsApp Theme Selector Trigger */}
                  <button
                    type="button"
                    onClick={() => setShowThemePicker(true)}
                    className="bg-white/15 hover:bg-white/25 text-[11px] font-bold px-2.5 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1"
                    title={language === 'bn' ? 'চ্যাট থিম পরিবর্তন করুন' : 'Change Chat Theme'}
                  >
                    <Palette className="w-3.5 h-3.5" />
                    <span className="hidden xl:inline">
                      {language === 'bn' ? 'থিম' : 'Theme'}
                    </span>
                  </button>

                  {/* Admin One-Way Lock Toggle */}
                  {isAdminViewer && (
                    <button
                      type="button"
                      onClick={() => toggleChatReplyLock(activeChat.id, !activeChat.replyDisabled)}
                      className={`text-[11px] font-bold px-2.5 py-1.5 rounded-xl border transition cursor-pointer flex items-center gap-1 ${
                        activeChat.replyDisabled
                          ? 'bg-amber-400/25 border-amber-300/60 text-amber-100'
                          : 'bg-white/15 border-white/25 text-white hover:bg-white/25'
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
                        className="bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold px-2.5 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1"
                      >
                        <DollarSign className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">
                          {language === 'bn' ? 'দাম অফার' : 'Offer'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartCall('video')}
                        className="text-[11px] font-extrabold px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition flex items-center gap-1 cursor-pointer"
                        title={
                          language === 'bn' ? 'সরাসরি HD ভিডিও কল করুন' : 'Start live HD video call'
                        }
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span className="hidden lg:inline">
                          {language === 'bn' ? 'ভিডিও' : 'Video'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartCall('audio')}
                        className="bg-[#25D366] hover:bg-[#1EC65B] text-white text-[11px] font-extrabold px-2.5 py-1.5 rounded-xl transition flex items-center gap-1 cursor-pointer shadow-xs"
                        title={
                          language === 'bn'
                            ? 'সরাসরি ইন-অ্যাপ অডিও কল করুন'
                            : 'Start live in-app audio call'
                        }
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">
                          {language === 'bn' ? 'অডিও কল' : 'Audio'}
                        </span>
                      </button>
                    </>
                  )}

                  {callTarget.canCall && (
                    <a
                      href={callTarget.telLink}
                      className="bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-xl transition flex items-center gap-1"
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
                      <div className="bg-black/35 flex items-center gap-1 px-2 py-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => {
                            deleteChatThread(activeChat.id);
                            setConfirmDeleteId(null);
                          }}
                          className="text-[10px] font-black text-amber-300 hover:underline cursor-pointer"
                        >
                          {language === 'bn' ? 'হ্যাঁ, মুছুন' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-[10px] font-bold text-white/80 hover:text-white cursor-pointer ml-1"
                        >
                          {language === 'bn' ? 'না' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(activeChat.id)}
                        className="p-1.5 text-white/80 hover:text-white hover:bg-white/15 rounded-lg transition cursor-pointer"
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
                  className="mbd-chat-inputbar p-2.5 border-b flex items-center gap-2 shrink-0"
                >
                  <span className="text-xs font-bold mbd-chat-accent-text shrink-0">
                    {language === 'bn' ? 'আপনার দাম (৳):' : 'Your Offer (৳):'}
                  </span>
                  <input
                    type="number"
                    min="1"
                    value={offerInput}
                    onChange={e => setOfferInput(e.target.value)}
                    placeholder="e.g. 12000"
                    className="mbd-chat-input px-2.5 py-1.5 rounded-lg text-xs font-bold w-32 focus:outline-none"
                    required
                  />
                  <button
                    type="submit"
                    className="mbd-chat-accent-btn text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                  >
                    {language === 'bn' ? 'অফার পাঠান' : 'Send Offer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowOfferBox(false)}
                    className="ml-auto mbd-chat-thread-muted hover:opacity-80 p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </form>
              )}

              {/* Screenshot/Copy Blocked Warning Banner */}
              {chatProtectionActive && captureWarningVisible && (
                <div className="px-3 py-1.5 bg-amber-600 text-white text-[11px] font-extrabold flex items-center justify-center gap-2 shrink-0 animate-in fade-in duration-150">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {language === 'bn'
                      ? 'নিরাপত্তার স্বার্থে চ্যাট কথোপকথনের স্ক্রিনশট নেওয়া বা কপি করা নিষিদ্ধ।'
                      : 'Screenshots and copying chat conversations are blocked for security.'}
                  </span>
                </div>
              )}

              {/* Customer Privacy Badge */}
              {chatProtectionActive && (
                <div className="px-3 py-1 bg-black/5 dark:bg-white/5 border-b border-black/5 dark:border-white/10 flex items-center justify-center gap-1.5 text-[10px] font-bold mbd-chat-thread-muted shrink-0">
                  <ShieldCheck className="w-3 h-3 mbd-chat-accent-text shrink-0" />
                  <span>
                    {language === 'bn'
                      ? 'সুরক্ষিত চ্যাট · স্ক্রিনশট, কপি ও মিডিয়া সেভ করা বন্ধ রয়েছে'
                      : 'Protected Chat · Screenshots, copying & media saving disabled'}
                  </span>
                </div>
              )}

              {/* Messages Feed */}
              <div
                ref={messagesContainerRef}
                onScroll={handleContainerScroll}
                className="relative flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-2.5 bg-transparent"
              >
                {/* Faint Anti-Capture Diagonal Watermark */}
                {chatProtectionActive && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0 flex flex-wrap items-center justify-around gap-8 opacity-[0.055] dark:opacity-[0.07]"
                  >
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <span
                        key={idx}
                        className="-rotate-12 text-[11px] font-black tracking-wider text-slate-900 dark:text-white whitespace-nowrap"
                      >
                        MarketBD Protected • {viewerWatermarkText}
                      </span>
                    ))}
                  </div>
                )}

                {/* Focus-Lost / App-Switcher Privacy Curtain */}
                {chatProtectionActive && isPrivacyVeiled && (
                  <div
                    onClick={() => setIsPrivacyVeiled(false)}
                    className="absolute inset-0 z-30 backdrop-blur-xl bg-slate-950/75 flex flex-col items-center justify-center text-center p-6 text-white cursor-pointer"
                  >
                    <ShieldCheck className="w-10 h-10 text-emerald-400 mb-2" />
                    <p className="text-sm font-black">
                      {language === 'bn'
                        ? 'গোপনীয়তার জন্য চ্যাট আড়াল করা হয়েছে'
                        : 'Chat hidden for screenshot privacy'}
                    </p>
                    <p className="text-[11px] text-slate-300 mt-1">
                      {language === 'bn' ? 'চ্যাটে ফিরতে এখানে ট্যাপ করুন' : 'Tap here to resume chat'}
                    </p>
                  </div>
                )}

                {activeMessages.length === 0 ? (
                  <div className="relative z-10 h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
                    <div className="mbd-chat-bubble-in px-5 py-4 rounded-2xl max-w-sm shadow-sm">
                      <p className="text-xs font-bold">
                        {language === 'bn'
                          ? `"${activeChat.productTitle || 'চ্যাট'}" নিয়ে আলোচনা শুরু করুন`
                          : `Start chatting about "${activeChat.productTitle || 'Chat'}"`}
                      </p>
                      <p className="mbd-chat-bubble-in-meta text-[11px] mt-1">
                        {isReplyLocked
                          ? language === 'bn'
                            ? 'এই বার্তাটি মার্কেটবিডি এডমিনের পক্ষ থেকে পাঠানো হয়েছে।'
                            : 'This conversation contains official notices from MarketBD Admin.'
                          : language === 'bn'
                          ? 'নিচের যেকোনো প্রশ্ন ট্যাপ করুন অথবা ছবি, ভিডিও ও ইমোজি সহ মেসেজ পাঠান।'
                          : 'Tap a quick question below or send messages with photos, videos, and emojis.'}
                      </p>
                    </div>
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
                        className={`relative z-10 flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] sm:max-w-md px-3.5 py-2.5 rounded-2xl text-xs ${
                            isMe
                              ? 'mbd-chat-bubble-out rounded-tr-sm'
                              : 'mbd-chat-bubble-in rounded-tl-sm'
                          }`}
                        >
                          {msg.isOffer && msg.offerAmount && (
                            <div
                              className={`mb-1 pb-1 border-b font-bold text-[11px] ${
                                isMe
                                  ? 'border-black/15 dark:border-white/20 mbd-chat-accent-text'
                                  : 'border-black/10 dark:border-white/15 mbd-chat-accent-text'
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
                                draggable={!chatProtectionActive}
                                className="w-full max-h-56 object-cover cursor-pointer"
                                onClick={() => setEnlargedImage(msg.image!)}
                              />
                              <div className="absolute top-1.5 right-1.5 bg-black/60 text-white p-1 rounded-md opacity-0 group-hover:opacity-100 transition pointer-events-none">
                                <Maximize2 className="w-3 h-3" />
                              </div>
                            </div>
                          )}

                          {msg.video && (
                            <div className="mb-1.5 overflow-hidden rounded-xl max-w-xs border border-black/15 dark:border-white/20 bg-black">
                              <video
                                src={msg.video}
                                controls
                                controlsList={chatProtectionActive ? 'nodownload noremoteplayback' : undefined}
                                disablePictureInPicture={chatProtectionActive}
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
                              isMe ? 'mbd-chat-bubble-out-meta' : 'mbd-chat-bubble-in-meta'
                            }`}
                          >
                            <span>{formatChatTimestamp(msg.timestamp, language)}</span>
                            {isMe &&
                              (msg.status === 'seen' ? (
                                <CheckCheck className="w-3.5 h-3.5 mbd-chat-seen-tick" />
                              ) : msg.status === 'delivered' ? (
                                <CheckCheck className="w-3.5 h-3.5 opacity-80" />
                              ) : (
                                <Check className="w-3.5 h-3.5 opacity-75" />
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
                <div className="px-4 py-3.5 bg-zinc-900 text-zinc-200 border-t border-white/10 shrink-0">
                  <div className="flex items-center justify-center gap-2.5 text-center">
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                    <p className="text-xs font-semibold text-zinc-100 leading-snug">
                      {language === 'bn'
                        ? activeChat.replyDisabledNoticeBn ||
                          'প্রেরক উত্তর গ্রহণ করেন না। এই বার্তায় রিপ্লাই দেওয়ার কোনো অপশন নেই।'
                        : activeChat.replyDisabledNoticeEn ||
                          "Sender can't accept replies. Replies are disabled for this message."}
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Compact 4 Quick Questions */}
                  <div className="mbd-chat-inputbar px-3 py-1.5 border-t flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0">
                    {quickChips.map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => sendMessage(activeChat.id, language === 'bn' ? q.bn : q.en)}
                        className="mbd-chat-soft-btn px-2.5 py-1 hover:brightness-95 text-[11px] font-semibold rounded-lg transition shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        {language === 'bn' ? q.bn : q.en}
                      </button>
                    ))}
                  </div>

                  {/* Message Input Footer + Rich Media + Emoji Picker */}
                  <div className="relative mbd-chat-inputbar border-t shrink-0">
                    {/* Floating Categorized Emoji Picker Popover */}
                    {showEmojiPicker && (
                      <div className="absolute bottom-full left-2 right-2 sm:left-3 sm:right-auto sm:w-80 mb-2 rounded-2xl border border-black/10 dark:border-white/15 bg-white dark:bg-slate-900 shadow-2xl p-2.5 z-30 animate-in fade-in slide-in-from-bottom-2 duration-150">
                        <div className="flex items-center justify-between gap-1 pb-2 border-b border-slate-200/80 dark:border-white/10">
                          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                            {(Object.keys(EMOJI_GROUPS) as EmojiTabKey[]).map(tabKey => (
                              <button
                                key={tabKey}
                                type="button"
                                onClick={() => setEmojiTab(tabKey)}
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold transition whitespace-nowrap cursor-pointer ${
                                  emojiTab === tabKey
                                    ? 'mbd-chat-accent-btn'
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
                            className="p-1 text-slate-400 hover:text-emerald-600 cursor-pointer"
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
                              className="h-9 rounded-lg hover:bg-emerald-500/15 dark:hover:bg-white/10 flex items-center justify-center text-lg transition active:scale-125 cursor-pointer"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Error or Upload Progress Banner */}
                    {mediaError && (
                      <div className="px-3 py-1.5 bg-amber-500/15 border-b border-amber-500/30 flex items-center justify-between text-[11px] font-bold text-amber-800 dark:text-amber-300">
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
                      <div className="px-3 py-2 bg-black/5 dark:bg-white/5 border-b border-black/10 dark:border-white/10 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <img
                            src={attachedImage}
                            alt="Preview"
                            className="w-10 h-10 object-cover rounded-lg border border-black/10 dark:border-white/20"
                          />
                          <span className="text-xs font-semibold">
                            {language === 'bn' ? 'ছবি পাঠানোর জন্য প্রস্তুত' : 'Photo ready to send'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAttachedImage('')}
                          className="p-1 text-slate-600 dark:text-slate-300 hover:bg-black/10 rounded-full cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {/* Video Attachment Preview */}
                    {attachedVideo && (
                      <div className="px-3 py-2 bg-black/5 dark:bg-white/5 border-b border-black/10 dark:border-white/10 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <video
                            src={attachedVideo}
                            className="w-14 h-10 object-cover rounded-lg border border-emerald-400/50 bg-black"
                            muted
                            playsInline
                          />
                          <span className="text-xs font-bold mbd-chat-accent-text flex items-center gap-1">
                            <Film className="w-3.5 h-3.5" />
                            {language === 'bn'
                              ? 'ভিডিও পাঠানোর জন্য প্রস্তুত'
                              : 'Video ready to send'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAttachedVideo('')}
                          className="p-1 text-slate-600 dark:text-slate-300 hover:bg-black/10 rounded-full cursor-pointer"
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
                        className="mbd-chat-input p-2 hover:opacity-80 rounded-xl transition cursor-pointer shrink-0 flex items-center gap-1"
                        title={
                          language === 'bn' ? 'ছবি বা ভিডিও পাঠান' : 'Attach photo or video'
                        }
                      >
                        <ImageIcon className="w-4 h-4 mbd-chat-accent-text" />
                        <Film className="w-3.5 h-3.5 mbd-chat-accent-text hidden sm:inline" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowEmojiPicker(prev => !prev)}
                        className={`p-2 rounded-xl border transition cursor-pointer shrink-0 ${
                          showEmojiPicker
                            ? 'mbd-chat-accent-btn border-transparent'
                            : 'mbd-chat-input hover:opacity-80'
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
                        className="mbd-chat-input flex-1 min-w-0 px-3.5 py-2 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                      />

                      <button
                        type="submit"
                        disabled={
                          isUploadingMedia ||
                          (!messageInput.trim() && !attachedImage && !attachedVideo)
                        }
                        className="mbd-chat-accent-btn px-3.5 py-2 disabled:opacity-40 font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5 shrink-0 text-xs shadow-xs"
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
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
              <div className="mbd-chat-bubble-in px-6 py-6 rounded-2xl max-w-sm shadow-sm space-y-3">
                <MessageSquare className="w-9 h-9 mx-auto mbd-chat-accent-text opacity-85" />
                <p className="text-xs font-bold">
                  {language === 'bn'
                    ? 'কথোপকথন দেখতে বামপাশ থেকে একটি চ্যাট বেছে নিন'
                    : 'Select a chat from the left to view messages'}
                </p>
                <button
                  type="button"
                  onClick={() => setShowThemePicker(true)}
                  className="mbd-chat-soft-btn px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-95 transition"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>
                    {language === 'bn'
                      ? `থিম পরিবর্তন করুন (${activeTheme.nameBn})`
                      : `Change Theme (${activeTheme.nameEn})`}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* WhatsApp Chat Theme Selector Modal */}
      {showThemePicker && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
          onClick={() => setShowThemePicker(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl shadow-2xl border border-slate-200 dark:border-white/15 w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <h3 className="text-sm font-black">
                    {language === 'bn' ? 'চ্যাটিং থিম বেছে নিন' : 'Choose Chat Theme'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {language === 'bn'
                      ? 'হোয়াটসঅ্যাপের সব থিম থেকে আপনার পছন্দের কালার সেট করুন'
                      : 'Customize your WhatsApp-style conversation colors and wallpaper'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowThemePicker(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              {/* Doodle Pattern Toggle */}
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-white/10">
                <div>
                  <p className="text-xs font-bold">
                    {language === 'bn' ? 'হোয়াটসঅ্যাপ ডুডল ওয়ালপেপার' : 'WhatsApp Doodle Wallpaper'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {language === 'bn'
                      ? 'চ্যাটের ব্যাকগ্রাউন্ডে ক্লাসিক ডুডল প্যাটার্ন চালু/বন্ধ করুন'
                      : 'Show subtle WhatsApp background pattern behind messages'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleDoodlePattern}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    showDoodlePattern
                      ? 'bg-[#00A884] text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {showDoodlePattern
                    ? language === 'bn'
                      ? 'চালু'
                      : 'On'
                    : language === 'bn'
                    ? 'বন্ধ'
                    : 'Off'}
                </button>
              </div>

              {/* All WhatsApp Theme Cards Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-2 gap-2.5">
                {WHATSAPP_CHAT_THEMES.map(theme => {
                  const selected = chatThemeId === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      data-chat-theme={theme.id}
                      onClick={() => handleSelectChatTheme(theme.id)}
                      className={`text-left rounded-xl overflow-hidden border transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                        selected
                          ? 'border-emerald-500 ring-2 ring-emerald-500/40 shadow-md'
                          : 'border-slate-200 dark:border-white/15 hover:border-emerald-400'
                      }`}
                    >
                      {/* Mini WhatsApp Chat Preview Swatch */}
                      <div className="mbd-chat-swatch-header px-2.5 py-1.5 flex items-center justify-between text-white">
                        <span className="text-[10px] font-bold truncate">
                          {language === 'bn' ? theme.nameBn : theme.nameEn}
                        </span>
                        {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </div>
                      <div className="mbd-chat-swatch-bg p-2 space-y-1.5">
                        <div className="w-3/4 h-3 rounded-md bg-white/90 dark:bg-slate-700/80 shadow-2xs" />
                        <div className="ml-auto w-3/4 h-3.5 rounded-md mbd-chat-swatch-bubble shadow-2xs" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900/80">
              <span className="text-[11px] text-slate-600 dark:text-slate-300 font-semibold">
                {language === 'bn'
                  ? `নির্বাচিত: ${activeTheme.nameBn}`
                  : `Selected: ${activeTheme.nameEn}`}
              </span>
              <button
                type="button"
                onClick={() => setShowThemePicker(false)}
                className="px-4 py-2 rounded-xl bg-[#00A884] hover:bg-[#008F70] text-white text-xs font-bold cursor-pointer transition"
              >
                {language === 'bn' ? 'সম্পন্ন' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      {enlargedImage && (
        <div
          onContextMenu={handleProtectedContextMenu}
          className={`fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4 ${
            chatProtectionActive ? 'mbd-chat-no-capture' : ''
          }`}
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
              draggable={!chatProtectionActive}
              className="max-w-full max-h-[80vh] object-contain rounded-xl"
            />
            {isAdminViewer && (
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
            )}
          </div>
        </div>
      )}
    </div>
  );
};
