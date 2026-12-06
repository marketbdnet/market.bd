import React, { useState, useRef, useEffect } from 'react';
import { useMarket } from '../../context/MarketContext';
import { isPhoneVisibleToBuyers, validateBangladeshiPhone } from '../../utils/phoneUtils';
import { formatChatTimestamp, isOwnChatMessage } from '../../utils/chatUtils';
import { isEffectiveLoggedIn, isEffectiveAdmin } from '../../utils/authOwnership';
import {
  Send,
  Lock,
  LogIn,
  Image as ImageIcon,
  DollarSign,
  Phone,
  PhoneCall,
  Check,
  CheckCheck,
  X,
  Trash2,
  ArrowLeft,
  Maximize2,
  Download,
  Search,
  MessageSquare,
  ExternalLink
} from 'lucide-react';

export const ChatDrawer: React.FC = () => {
  const {
    language,
    chatThreads,
    activeChat,
    setActiveChat,
    sendMessage,
    markChatThreadRead,
    deleteChatThread,
    products,
    setSelectedProduct,
    setActiveTab,
    isLoggedIn,
    openAuthModal,
    userRole,
    currentUser
  } = useMarket();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'unread'>('all');
  const [messageInput, setMessageInput] = useState('');
  const [offerInput, setOfferInput] = useState('');
  const [showOfferBox, setShowOfferBox] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Image attachment & lightbox
  const [attachedImage, setAttachedImage] = useState<string>('');
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null);
  const chatFileInputRef = useRef<HTMLInputElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const userScrolledUpRef = useRef<boolean>(false);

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
    if (activeChat?.id && Number(activeChat.unreadCount || 0) > 0) {
      markChatThreadRead(activeChat.id);
    }
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [activeChat?.id]);

  const isCurrentUserSeller = (thread: typeof chatThreads[number]) => {
    const isAdminViewer = isEffectiveAdmin(isLoggedIn, currentUser, userRole);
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

  const getCounterpartName = (thread: typeof chatThreads[number]) => {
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
        displayPhone: parsed.formatted
      };
    }

    const cleanDigits = rawPhone.replace(/[^\d+]/g, '');
    return cleanDigits.length >= 8
      ? { canCall: true, telLink: `tel:${cleanDigits}`, waLink: '', displayPhone: rawPhone }
      : { canCall: false, telLink: '', waLink: '', displayPhone: '' };
  };

  const callTarget = getActiveCallTarget();

  const handleRequestAudioCall = () => {
    if (!activeChat) return;
    const reqText =
      language === 'bn'
        ? '📞 অডিও কল অনুরোধ: এই পণ্যটি নিয়ে ফোনে বা ভয়েস কলে কথা বলতে চাই — অনুগ্রহ করে কল করার নম্বর বা সুবিধাজনক সময় জানাবেন।'
        : '📞 Audio Call Request: I would like to talk by phone or voice call about this item. Please share a convenient time or contact number.';
    sendMessage(activeChat.id, reqText);
    userScrolledUpRef.current = false;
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

  const processImageFile = (file: File) => {
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = evt => {
        if (evt.target?.result) {
          setAttachedImage(evt.target.result as string);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processImageFile(file);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if ((!messageInput.trim() && !attachedImage) || !activeChat) return;

    sendMessage(activeChat.id, messageInput.trim(), undefined, attachedImage || undefined);
    setMessageInput('');
    setAttachedImage('');
    userScrolledUpRef.current = false;
  };

  const handleSendOffer = (e: React.FormEvent) => {
    e.preventDefault();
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
    { bn: 'কুরিয়ার করা যাবে?', en: 'Can you deliver via courier?' }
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
                          className={`text-xs truncate ${
                            isUnread
                              ? 'font-black text-slate-950 dark:text-white'
                              : 'font-bold text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {counterpartName}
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
                  {currentUser?.role === 'admin' || currentUser?.id === 'admin-master'
                    ? language === 'bn'
                      ? 'এডমিন প্যানেলের "কাস্টমার ম্যানেজমেন্ট" থেকে যেকোনো কাস্টমারের পাশে চ্যাট বাটনে ক্লিক করে সরাসরি মেসেজ শুরু করুন।'
                      : 'Open Admin Customer Management and tap Chat next to any customer to message them directly.'
                    : language === 'bn'
                    ? 'যেকোনো বিজ্ঞাপনে গিয়ে "সরাসরি চ্যাট করুন" বাটনে ক্লিক করলে এখানে কথোপকথন শুরু হবে।'
                    : 'Open any ad and tap Chat to message the seller directly.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {(currentUser?.role === 'admin' || currentUser?.id === 'admin-master') && (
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
            const file = e.dataTransfer.files?.[0];
            if (file) processImageFile(file);
          }}
          className={`md:col-span-2 flex flex-col h-full min-h-0 bg-white/30 dark:bg-slate-900/45 backdrop-blur-[14px] ${
            !activeChat ? 'hidden md:flex' : 'flex'
          }`}
        >
          {activeChat ? (
            <>
              {/* Conversation Header */}
              <div className="p-3 bg-white/65 dark:bg-slate-950/70 backdrop-blur-[14px] border-b border-slate-900/10 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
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
                    <div className="flex items-center gap-2 text-[11px] mt-0.5">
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
                  <button
                    type="button"
                    onClick={() => setShowOfferBox(!showOfferBox)}
                    className="mbd-btn-amber text-[11px] font-bold px-2.5 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    <span>{language === 'bn' ? 'দাম অফার' : 'Offer'}</span>
                  </button>

                  {callTarget.canCall ? (
                    <>
                      <a
                        href={callTarget.telLink}
                        className="mbd-btn-call-mint text-[11px] font-extrabold px-2.5 py-1.5 rounded-xl transition flex items-center gap-1"
                        title={
                          language === 'bn'
                            ? `সরাসরি ফোন কল (${callTarget.displayPhone})`
                            : `Direct Call (${callTarget.displayPhone})`
                        }
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{language === 'bn' ? 'কল' : 'Call'}</span>
                      </a>

                      {callTarget.waLink && (
                        <a
                          href={callTarget.waLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mbd-glass-badge border-emerald-500/45 text-emerald-700 dark:text-[#2EE59D] text-[11px] font-bold px-2.5 py-1.5 rounded-xl transition flex items-center gap-1 hover:scale-[1.03]"
                          title={
                            language === 'bn'
                              ? 'WhatsApp-এ ফ্রি অডিও কল / চ্যাট করুন'
                              : 'Free voice call via WhatsApp'
                          }
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          <span className="hidden md:inline">{language === 'bn' ? 'ভয়েস কল' : 'WhatsApp'}</span>
                        </a>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRequestAudioCall}
                      className="mbd-glass-badge border-sky-400/45 text-[#1A1A1A] dark:text-sky-200 text-[11px] font-bold px-2.5 py-1.5 rounded-xl transition flex items-center gap-1 cursor-pointer hover:border-emerald-400/60"
                      title={
                        language === 'bn'
                          ? 'কথা বলার জন্য অডিও কল অনুরোধ পাঠান'
                          : 'Send audio call / callback request'
                      }
                    >
                      <PhoneCall className="w-3.5 h-3.5 text-emerald-600 dark:text-[#2EE59D]" />
                      <span className="hidden sm:inline">{language === 'bn' ? 'কল অনুরোধ' : 'Call Req'}</span>
                    </button>
                  )}

                  {confirmDeleteId === activeChat.id ? (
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
                      title={language === 'bn' ? 'চ্যাট মুছুন' : 'Delete conversation'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Price Offer Inline Bar */}
              {showOfferBox && (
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
                      {language === 'bn'
                        ? 'নিচের যেকোনো প্রশ্ন ট্যাপ করুন অথবা নিজের মেসেজ লিখে পাঠান।'
                        : 'Tap a quick question below or type your own message.'}
                    </p>
                  </div>
                ) : (
                  activeMessages.map(msg => {
                    const isMe = isOwnChatMessage(msg, activeChat, currentUser);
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

                          <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>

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

              {/* Message Input Footer */}
              <div className="bg-white/65 dark:bg-slate-900/75 backdrop-blur-[14px] border-t border-slate-900/10 dark:border-white/10 shrink-0">
                {attachedImage && (
                  <div className="px-3 py-2 bg-white/50 dark:bg-slate-800/60 border-b border-slate-900/10 dark:border-white/10 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <img
                        src={attachedImage}
                        alt="Preview"
                        className="w-9 h-9 object-cover rounded-lg border border-white/70 dark:border-white/20"
                      />
                      <span className="text-xs font-semibold text-[#1A1A1A] dark:text-slate-200">
                        {language === 'bn' ? 'ছবি সংযুক্ত করা হয়েছে' : 'Photo attached'}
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

                <form onSubmit={handleSend} className="p-2.5 flex items-center gap-2">
                  <input
                    type="file"
                    ref={chatFileInputRef}
                    onChange={handleImageSelect}
                    accept="image/*"
                    className="hidden"
                  />

                  <button
                    type="button"
                    onClick={() => chatFileInputRef.current?.click()}
                    className="mbd-glass-subcard p-2 text-[#1A1A1A] dark:text-slate-200 hover:text-[#E60000] dark:hover:text-[#FFD000] rounded-xl transition cursor-pointer shrink-0"
                    title={language === 'bn' ? 'ছবি পাঠান' : 'Attach photo'}
                  >
                    <ImageIcon className="w-4 h-4" />
                  </button>

                  <input
                    type="text"
                    value={messageInput}
                    onChange={e => setMessageInput(e.target.value)}
                    placeholder={language === 'bn' ? 'মেসেজ লিখুন...' : 'Write a message...'}
                    className="mbd-glass-subcard flex-1 min-w-0 px-3.5 py-2 rounded-xl text-xs text-[#1A1A1A] dark:text-slate-100 focus:outline-none focus:border-[#E60000] dark:focus:border-[#FFD000]"
                  />

                  <button
                    type="submit"
                    disabled={!messageInput.trim() && !attachedImage}
                    className="mbd-btn-crimson px-3.5 py-2 disabled:opacity-40 font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5 shrink-0 text-xs"
                  >
                    <span className="hidden sm:inline">{language === 'bn' ? 'পাঠান' : 'Send'}</span>
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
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
          <div className="relative max-w-4xl max-h-[90vh] flex flex-col items-center" onClick={e => e.stopPropagation()}>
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
