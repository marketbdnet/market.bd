import React, { useState } from 'react';
import { AdComment } from '../../types';
import { useMarket } from '../../context/MarketContext';
import {
  DEFAULT_FALLBACK_IMAGE,
  getOptimizedImageUrl,
  getProductThumbnailCandidates,
  getRenderableProductImages,
} from '../../utils/imageUtils';
import { formatPostedAt, formatPostDateTime } from '../../utils/dateUtils';
import { EMPTY_REACTION } from '../../utils/reactionUtils';
import { ShareModal } from './ShareModal';
import { CallOptionsModal } from './CallOptionsModal';
import { WatermarkedImage } from './WatermarkedImage';
import { ImageLightboxModal } from './ImageLightboxModal';
import { Tilt3DImageStage } from './Tilt3DImageStage';
import { SEOHelmet } from '../SEO/SEOHelmet';
import { isPhoneVisibleToBuyers, formatPhoneDisplay, maskPhoneNumber } from '../../utils/phoneUtils';
import { isEffectiveLoggedIn, isEffectiveAdmin, isAdOwner } from '../../utils/authOwnership';
import { getSimilarProducts } from '../../utils/similarProducts';
import { sanitizeProductSellerForPublic } from '../../utils/sellerSanitizer';
import {
  Phone,
  PhoneCall,
  MessageSquare,
  ShieldCheck,
  MapPin,
  Heart,
  GitCompare,
  Share2,
  AlertTriangle,
  Star,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  QrCode,
  Eye,
  EyeOff,
  Lock,
  Send,
  X,
  Copy,
  Check,
  ShieldAlert,
  Trash2,
  Edit3,
  Image as ImageIcon,
  Truck,
  TrendingDown,
  Bike,
  Smartphone,
  Laptop,
  Car,
  Home,
  Wrench,
  Briefcase,
  Package,
  ZoomIn
} from 'lucide-react';

function formatConditionLabel(condition: string | undefined, language: 'bn' | 'en'): string {
  switch (condition) {
    case 'brand_new':
      return language === 'bn' ? 'নতুন' : 'Brand New';
    case 'used_like_new':
      return language === 'bn' ? 'নতুনের মতো' : 'Like New';
    case 'used_good':
      return language === 'bn' ? 'ব্যবহৃত' : 'Used';
    case 'refurbished':
      return language === 'bn' ? 'রিফার্বিশড' : 'Refurbished';
    default:
      return condition || (language === 'bn' ? 'ব্যবহৃত' : 'Used');
  }
}

function toBengaliDigits(value: number | string): string {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(value).replace(/\d/g, d => digits[Number(d)] ?? d);
}

function formatNumberLocale(value: number, language: 'bn' | 'en'): string {
  const formatted = value.toLocaleString();
  return language === 'bn' ? toBengaliDigits(formatted) : formatted;
}

function getCategoryGlyph(category: string | undefined, subCategory: string | undefined) {
  const cat = `${category || ''} ${subCategory || ''}`.toLowerCase();
  if (cat.includes('cycle') || cat.includes('bicycle') || cat.includes('bike')) return Bike;
  if (cat.includes('mobile') || cat.includes('phone')) return Smartphone;
  if (cat.includes('laptop') || cat.includes('computer') || cat.includes('electronic')) return Laptop;
  if (cat.includes('vehicle') || cat.includes('car') || cat.includes('motor')) return Car;
  if (cat.includes('property') || cat.includes('house') || cat.includes('apartment') || cat.includes('home')) return Home;
  if (cat.includes('service') || cat.includes('repair')) return Wrench;
  if (cat.includes('job') || cat.includes('work')) return Briefcase;
  return Package;
}

export const ProductDetailModal: React.FC = () => {
  const {
    language,
    products,
    selectedProduct: rawSelectedProduct,
    setSelectedProduct,
    setActiveTab,
    wishlist,
    toggleWishlist,
    compareList,
    toggleCompare,
    openChatForProduct,
    sendMessage,
    reactions,
    toggleReaction,
    followedSellers,
    toggleFollowSeller,
    addSellerReview,
    logUserActivity,
    reportAbusiveChat,
    currentUser,
    userRole,
    isLoggedIn,
    openAuthModal,
    openDeleteModal,
    setEditingAd,
    updateProductStatus,
    submitAdComment,
    fetchAdminAdComments,
    deleteAdminAdComment
  } = useMarket();

  const selectedProduct = React.useMemo(
    () => (rawSelectedProduct ? sanitizeProductSellerForPublic(rawSelectedProduct) : null),
    [rawSelectedProduct]
  );

  const isOwner = isAdOwner(selectedProduct, currentUser, isLoggedIn);
  const isAdmin = isEffectiveAdmin(isLoggedIn, currentUser, userRole);

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [showPhone, setShowPhone] = useState(false);
  const [showPriceHistory, setShowPriceHistory] = useState(false);
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showCallOptionsModal, setShowCallOptionsModal] = useState(false);
  const [showFullSafetyModal, setShowFullSafetyModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [inlineChatDraft, setInlineChatDraft] = useState('');
  const [offerPriceInput, setOfferPriceInput] = useState('');
  const [commentDraft, setCommentDraft] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [adminOnlyAdComments, setAdminOnlyAdComments] = useState<AdComment[]>([]);
  const [reportReason, setReportReason] = useState('Offensive Language or Behavior');
  const [reportNotes, setReportNotes] = useState('');
  const [newRating, setNewRating] = useState(5);
  const [newReviewComment, setNewReviewComment] = useState('');
  const [inlineFeedback, setInlineFeedback] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);

  const similarProducts = React.useMemo(
    () => getSimilarProducts(selectedProduct, products || [], 8),
    [selectedProduct, products]
  );

  const sellerAdCount = React.useMemo(() => {
    if (!selectedProduct || !Array.isArray(products)) return 1;
    const sid = selectedProduct.seller?.id;
    const sphone = selectedProduct.seller?.phone;
    const count = products.filter(
      p => (sid && p.seller?.id === sid) || (sphone && p.seller?.phone === sphone)
    ).length;
    return Math.max(1, count);
  }, [selectedProduct, products]);

  React.useEffect(() => {
    setActiveImageIdx(0);
    setIsLightboxOpen(false);
    setShowPhone(false);
    setShowCallOptionsModal(false);
    setShowPriceHistory(false);
    setShowMoreDetails(false);
    setInlineChatDraft('');
    setCommentDraft('');
    setAdminOnlyAdComments([]);
    setInlineFeedback(null);
  }, [selectedProduct?.id]);

  React.useEffect(() => {
    if (!isAdmin || !selectedProduct?.id) {
      setAdminOnlyAdComments([]);
      return;
    }
    let cancelled = false;
    fetchAdminAdComments(selectedProduct.id).then(list => {
      if (!cancelled) {
        setAdminOnlyAdComments(list);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, selectedProduct?.id]);

  React.useEffect(() => {
    if (!inlineFeedback) return;
    const timer = setTimeout(() => setInlineFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [inlineFeedback]);

  if (!selectedProduct) return null;

  const isBn = language === 'bn';

  const validImgs = getRenderableProductImages(selectedProduct);

  const productImages = validImgs.length > 0
    ? validImgs
    : [DEFAULT_FALLBACK_IMAGE];

  const heroFallbacks = productImages.filter((img, idx) => idx !== activeImageIdx);
  const currentImage = productImages[activeImageIdx] || productImages[0] || DEFAULT_FALLBACK_IMAGE;

  const isWishlisted = wishlist.includes(selectedProduct.id);
  const isCompared = compareList.some(p => p.id === selectedProduct.id);
  const isFollowingSeller = followedSellers.includes(selectedProduct.seller?.id || '');
  const productReaction = reactions[selectedProduct.id] || EMPTY_REACTION;
  const phoneVisible = isPhoneVisibleToBuyers(selectedProduct);

  const hasDiscount =
    typeof selectedProduct.originalPrice === 'number' &&
    selectedProduct.originalPrice > selectedProduct.price;
  const discountPercent = hasDiscount
    ? Math.round(((selectedProduct.originalPrice! - selectedProduct.price) / selectedProduct.originalPrice!) * 100)
    : 0;

  const allSpecEntries = Object.entries(selectedProduct.specifications || {});
  const brandSectionKeys = new Set([
    'brand', 'ব্র্যান্ড',
    'model', 'মডেল',
    'type', 'টাইপ',
    'condition', 'কন্ডিশন', 'অবস্থা'
  ]);
  const otherSpecEntries = allSpecEntries.filter(
    ([key]) => !brandSectionKeys.has(key.trim().toLowerCase())
  );

  const modelValue =
    selectedProduct.model ||
    selectedProduct.specifications?.Model ||
    selectedProduct.specifications?.['মডেল'] ||
    '';

  const typeLabel =
    selectedProduct.specifications?.Type ||
    selectedProduct.secondLevelCategory ||
    selectedProduct.subCategory ||
    selectedProduct.category?.replace(/_/g, ' ') ||
    '';

  const compactSpecs: Array<{ label: string; value: string }> = [
    ...(selectedProduct.brand
      ? [{ label: isBn ? 'ব্র্যান্ড' : 'Brand', value: selectedProduct.brand }]
      : []),
    ...(modelValue
      ? [{ label: isBn ? 'মডেল' : 'Model', value: modelValue }]
      : []),
    ...(typeLabel
      ? [{ label: isBn ? 'টাইপ' : 'Type', value: typeLabel }]
      : []),
    {
      label: isBn ? 'অবস্থা' : 'Condition',
      value: formatConditionLabel(selectedProduct.condition, language)
    }
  ];

  const CategoryIcon = getCategoryGlyph(selectedProduct.category, selectedProduct.subCategory);

  const locationSummary = [
    selectedProduct.location?.district || selectedProduct.location?.division,
    selectedProduct.location?.thana
  ]
    .filter(Boolean)
    .join(', ');

  const sellerReviewsCount =
    typeof selectedProduct.seller?.totalReviews === 'number' && selectedProduct.seller.totalReviews > 0
      ? selectedProduct.seller.totalReviews
      : (Array.isArray(selectedProduct.reviews) ? selectedProduct.reviews.length : 0);

  const isFeaturedOrDeal = Boolean(
    selectedProduct.isFeatured || selectedProduct.isFlashSale || selectedProduct.isUrgent
  );

  const quickChatChips: Array<{ id: string; label: string; action?: 'offer'; message?: string }> = [
    {
      id: 'offer',
      label: isBn ? 'একটি অফার দিন' : 'Make an offer',
      action: 'offer'
    },
    {
      id: 'avail',
      label: isBn ? 'এটি কি বিক্রি হবে?' : 'Still available?',
      message: isBn ? 'হ্যালো, এই পণ্যটি কি এখনো বিক্রি হবে?' : 'Hi, is this item still available?'
    },
    {
      id: 'last',
      label: isBn ? 'সর্বশেষ মূল্য কত?' : 'Last price?',
      message: isBn ? 'দয়া করে আপনার সর্বশেষ দাম কত জানাবেন?' : 'What is your best final price?'
    },
    {
      id: 'loc',
      label: isBn ? 'কোথায় দেখতে পারবো?' : 'Where to inspect?',
      message: isBn ? 'পণ্যটি সরাসরি কোথায় এসে দেখতে পারবো?' : 'Where can I come and inspect the item?'
    }
  ];

  const handleRevealOrCall = () => {
    setShowCallOptionsModal(true);
    if (phoneVisible && !showPhone) {
      setShowPhone(true);
    }
    logUserActivity('Revealed Phone', selectedProduct.title, selectedProduct.id);
  };

  const handleStartChat = (overrideMessage?: string) => {
    const tid = openChatForProduct(selectedProduct);
    if (!tid) return;
    const textToSend = (overrideMessage ?? inlineChatDraft).trim();
    if (textToSend) {
      sendMessage(tid, textToSend);
      setInlineChatDraft('');
    }
    setSelectedProduct(null);
    logUserActivity('Started Chat', selectedProduct.title, selectedProduct.id);
  };

  const handleOpenOffer = () => {
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      openAuthModal('chat');
      return;
    }
    setShowOfferModal(true);
  };

  const handleReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      openAuthModal('general');
      return;
    }
    reportAbusiveChat('ad-' + selectedProduct.id, selectedProduct.seller?.name || 'Seller', `${reportReason}: ${reportNotes}`);
    logUserActivity('Reported Ad', selectedProduct.title, selectedProduct.id);
    setShowReportModal(false);
    setInlineFeedback({
      type: 'success',
      text: isBn
        ? 'আপনার রিপোর্টটি এডমিন টেবিলে জমা দেওয়া হয়েছে। প্রয়োজনীয় ব্যবস্থা নেওয়া হবে।'
        : 'Your abuse report has been submitted to Admin for review.'
    });
  };

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      openAuthModal('general');
      return;
    }
    if (!newReviewComment.trim()) return;
    if (selectedProduct.seller?.id) {
      addSellerReview(selectedProduct.seller.id, newRating, newReviewComment);
    }
    setShowRatingModal(false);
    setNewReviewComment('');
    setInlineFeedback({
      type: 'success',
      text: isBn ? 'আপনার লেনদেনের রিভিউ সফলভাবে জমা হয়েছে!' : 'Thank you for rating this seller!'
    });
  };

  const handleSendOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      setShowOfferModal(false);
      openAuthModal('chat');
      return;
    }
    const amount = Number(offerPriceInput);
    if (!amount || amount <= 0) return;

    const threadId = openChatForProduct(selectedProduct);
    if (!threadId) {
      setShowOfferModal(false);
      return;
    }
    sendMessage(
      threadId,
      `${isBn ? 'অফার পাঠানো হয়েছে:' : 'Offer sent:'} ৳${amount.toLocaleString()}`,
      amount
    );
    setShowOfferModal(false);
    setSelectedProduct(null);
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      openAuthModal('general');
      return;
    }
    const cleanComment = commentDraft.trim();
    if (!cleanComment) return;
    setIsSubmittingComment(true);
    const result = await submitAdComment(selectedProduct.id, cleanComment);
    setIsSubmittingComment(false);
    if (result.ok) {
      setCommentDraft('');
      setInlineFeedback({
        type: 'success',
        text: isBn
          ? 'আপনার মন্তব্যটি সফলভাবে এডমিনের কাছে গোপনে পাঠানো হয়েছে।'
          : 'Your private comment has been sent securely to Admin!'
      });
      if (isAdmin) {
        fetchAdminAdComments(selectedProduct.id).then(setAdminOnlyAdComments).catch(() => {});
      }
    } else {
      setInlineFeedback({
        type: 'error',
        text: result.error || (isBn ? 'মন্তব্য পাঠানো যায়নি।' : 'Failed to submit comment.')
      });
    }
  };

  return (
    <div className="mbd-glass-canvas min-h-screen py-3 sm:py-6 px-3 sm:px-4 pb-24 lg:pb-10 rounded-2xl transition-colors">
      {/* Ambient Prism Glow Orbs for Glossy Glass Refraction */}
      <div aria-hidden="true" className="pointer-events-none absolute -top-20 -left-16 w-72 h-72 rounded-full bg-cyan-400/35 dark:bg-cyan-400/25 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute top-56 -right-16 w-80 h-80 rounded-full bg-fuchsia-400/25 dark:bg-purple-500/25 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute top-[520px] left-1/4 w-80 h-72 rounded-full bg-emerald-400/22 dark:bg-emerald-400/18 blur-3xl" />
      <SEOHelmet product={selectedProduct} />
      <div className="relative z-10 max-w-5xl mx-auto space-y-3.5 sm:space-y-4">
        {inlineFeedback && (
          <div
            role="status"
            className={`px-4 py-3 rounded-2xl backdrop-blur-[14px] border text-xs font-semibold flex items-center justify-between gap-3 shadow-sm ${
              inlineFeedback.type === 'error'
                ? 'bg-[#E60000]/12 dark:bg-[#E60000]/25 border-[#E60000]/35 text-[#B30000] dark:text-red-200'
                : 'bg-[#FFD000]/20 dark:bg-sky-500/15 border-[#FFD000]/45 dark:border-sky-400/35 text-[#1A1A1A] dark:text-sky-100'
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#E60000] dark:text-[#2EE59D]" />
              <span>{inlineFeedback.text}</span>
            </span>
            <button
              type="button"
              onClick={() => setInlineFeedback(null)}
              className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Close notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Owner or Admin Management Bar (Only visible to Owner / Admin) */}
        {(isOwner || isAdmin) && (
          <div className="mbd-glass-card p-3 sm:p-3.5 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              {isAdmin ? (
                <ShieldAlert className="w-4 h-4 text-[#E60000] dark:text-[#FFD000] shrink-0" />
              ) : (
                <Edit3 className="w-4 h-4 text-[#E60000] dark:text-[#FFD000] shrink-0" />
              )}
              <span className="font-semibold text-[#1A1A1A] dark:text-slate-100">
                {isAdmin
                  ? (isBn ? 'এডমিন নিয়ন্ত্রণ প্যানেল' : 'Admin Controls')
                  : (isBn ? 'আপনার বিজ্ঞাপন' : 'Your Advertisement')}
              </span>
              {selectedProduct.status === 'sold' && (
                <span className="text-[#E60000] dark:text-[#FFD000] font-semibold">
                  · {isBn ? 'বিক্রি হয়েছে' : 'Sold'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setEditingAd(selectedProduct);
                  setSelectedProduct(null);
                  setActiveTab('post-ad');
                }}
                className="mbd-btn-amber px-3 py-1.5 font-semibold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{isBn ? 'ইডিট' : 'Edit'}</span>
              </button>

              <button
                type="button"
                onClick={() => updateProductStatus(selectedProduct.id, selectedProduct.status === 'sold' ? 'active' : 'sold')}
                className="mbd-glass-subcard px-3 py-1.5 hover:border-[#E60000]/45 text-[#1A1A1A] dark:text-slate-100 font-semibold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5 text-[#E60000] dark:text-[#2EE59D]" />
                <span>
                  {selectedProduct.status === 'sold'
                    ? (isBn ? 'সক্রিয় করুন' : 'Reactivate')
                    : (isBn ? 'সোল্ড মার্ক' : 'Mark Sold')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => openDeleteModal(selectedProduct)}
                className="mbd-btn-crimson px-3 py-1.5 font-semibold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isBn ? 'মুছে ফেলুন' : 'Delete'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Main Sequential Layout (Exact 1–6 Order) */}
        <div className="max-w-4xl mx-auto space-y-3.5 sm:space-y-4">
          {/* ১। পণ্যের ছবিসমূহ (Product Photos) */}
          <section className="mbd-glass-card rounded-3xl p-1.5 sm:p-2 overflow-hidden space-y-2">
            <div className="px-2 pt-1.5 flex items-center justify-between gap-2">
              <h2 className="text-xs sm:text-sm font-extrabold text-[#1A1A1A] dark:text-white flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#E60000] text-white text-[10px] font-black flex items-center justify-center shrink-0">
                  {isBn ? '১' : '1'}
                </span>
                <span>{isBn ? 'পণ্যের ছবিসমূহ' : 'Product Photos'}</span>
              </h2>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-[#1A1A1A]/70 dark:text-slate-300 tabular-nums">
                  {isBn
                    ? `মোট ${toBengaliDigits(productImages.length)}টি ছবি`
                    : `${productImages.length} photo${productImages.length > 1 ? 's' : ''}`}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  aria-label={isBn ? 'পেছনে যান' : 'Back'}
                  className="mbd-glass-subcard px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#1A1A1A] dark:text-slate-100 hover:border-sky-400/50 transition flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{isBn ? 'ফিরে যান' : 'Back'}</span>
                </button>
              </div>
            </div>

            <div
              role="button"
              tabIndex={0}
              onClick={() => setIsLightboxOpen(true)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsLightboxOpen(true);
                }
              }}
              aria-label={isBn ? 'ছবি বড় করে দেখুন' : 'View full-size photo'}
              className="mbd-glass-stage relative w-full h-[270px] sm:h-[390px] rounded-[20px] overflow-hidden cursor-zoom-in group"
            >
              <Tilt3DImageStage className="w-full h-full" maxTiltDeg={12}>
                <WatermarkedImage
                  src={getOptimizedImageUrl(currentImage, 960)}
                  fallbackSrc={getOptimizedImageUrl(heroFallbacks[0] || DEFAULT_FALLBACK_IMAGE, 960)}
                  fallbackSrcs={heroFallbacks.map(u => getOptimizedImageUrl(u, 960))}
                  alt={selectedProduct.title || 'Product'}
                  loading="eager"
                  watermarkSize="lg"
                  imgClassName="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                  className="w-full h-full pointer-events-none select-none"
                />
              </Tilt3DImageStage>

              {/* Top Floating Glass Controls */}
              <div
                className="absolute top-3 right-3 z-20 flex items-center gap-2"
                onClick={e => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  aria-label={isBn ? 'শেয়ার' : 'Share'}
                  className="w-10 h-10 rounded-full backdrop-blur-[14px] bg-white/75 dark:bg-slate-900/55 border border-white/70 dark:border-white/25 text-[#1A1A1A] dark:text-white hover:scale-105 transition flex items-center justify-center shadow-lg cursor-pointer"
                >
                  <Share2 className="w-4.5 h-4.5" />
                </button>

                <button
                  type="button"
                  onClick={() => toggleWishlist(selectedProduct.id)}
                  aria-label={isBn ? 'সেভ' : 'Save'}
                  className={`w-10 h-10 rounded-full backdrop-blur-[14px] border transition flex items-center justify-center shadow-lg cursor-pointer hover:scale-105 ${
                    isWishlisted
                      ? 'bg-[#E60000]/90 border-[#FFD000]/70 text-white'
                      : 'bg-white/75 dark:bg-slate-900/55 border-white/70 dark:border-white/25 text-[#1A1A1A] dark:text-white'
                  }`}
                >
                  <Heart className={`w-4.5 h-4.5 ${isWishlisted ? 'fill-white text-white' : ''}`} />
                </button>
              </div>

              {/* Carousel Left/Right Arrows */}
              {productImages.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      setActiveImageIdx(prev => (prev === 0 ? productImages.length - 1 : prev - 1));
                    }}
                    aria-label="Previous image"
                    className="absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full backdrop-blur-[14px] bg-slate-950/55 border border-white/25 text-white hover:bg-[#E60000]/85 transition cursor-pointer shadow-md"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      setActiveImageIdx(prev => (prev === productImages.length - 1 ? 0 : prev + 1));
                    }}
                    aria-label="Next image"
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full backdrop-blur-[14px] bg-slate-950/55 border border-white/25 text-white hover:bg-[#E60000]/85 transition cursor-pointer shadow-md"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}

              {/* Bottom-Center Frosted Photo Count Pill */}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full backdrop-blur-[14px] bg-slate-950/65 border border-white/25 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md tabular-nums">
                <ImageIcon className="w-3.5 h-3.5 text-sky-300" />
                <span>
                  {productImages.length > 1
                    ? (isBn
                        ? `${toBengaliDigits(productImages.length)}টি ছবি (${toBengaliDigits(activeImageIdx + 1)}/${toBengaliDigits(productImages.length)})`
                        : `${productImages.length} Photos (${activeImageIdx + 1}/${productImages.length})`)
                    : (isBn ? '১টি ছবি' : '1 Photo')}
                </span>
              </div>

              {/* Bottom-Right Expand / Zoom Hint Button */}
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  setIsLightboxOpen(true);
                }}
                aria-label={isBn ? 'ছবি বড় করে দেখুন' : 'Zoom photo'}
                className="absolute bottom-3 right-3 z-20 px-2.5 py-1.5 rounded-full backdrop-blur-[14px] bg-slate-950/75 hover:bg-[#E60000]/90 border border-white/25 text-white text-[11px] font-bold flex items-center gap-1 shadow-md cursor-pointer transition"
              >
                <ZoomIn className="w-3.5 h-3.5 text-[#FFD000]" />
                <span className="hidden sm:inline">{isBn ? 'বড় করে দেখুন' : 'Zoom'}</span>
              </button>
            </div>

            {isLightboxOpen && (
              <ImageLightboxModal
                images={productImages}
                initialIndex={activeImageIdx}
                title={selectedProduct.title}
                isBn={isBn}
                onClose={() => setIsLightboxOpen(false)}
                onIndexChange={idx => setActiveImageIdx(idx)}
              />
            )}

            {productImages.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pt-1 px-1 pb-0.5">
                {productImages.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    className={`w-16 h-14 rounded-xl overflow-hidden border-2 transition shrink-0 cursor-pointer ${
                      activeImageIdx === idx
                        ? 'border-sky-400 dark:border-sky-400 ring-2 ring-[#E60000]/45 shadow-sm'
                        : 'border-white/60 dark:border-white/15 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <WatermarkedImage
                      src={getOptimizedImageUrl(img, 200)}
                      fallbackSrc={getOptimizedImageUrl(DEFAULT_FALLBACK_IMAGE, 200)}
                      alt=""
                      loading="lazy"
                      watermarkSize="sm"
                      imgClassName="w-full h-full object-cover"
                      className="w-full h-full"
                    />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* ২। গ্রাহকের প্রদেয় নাম ও মূল্য (Listing Title & Price) */}
          <section
            className="mbd-glass-card-glow rounded-3xl p-4 sm:p-5 space-y-2.5"
            data-testid="product-name-and-price"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs sm:text-sm font-extrabold text-[#1A1A1A] dark:text-white flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#E60000] text-white text-[10px] font-black flex items-center justify-center shrink-0">
                  {isBn ? '২' : '2'}
                </span>
                <span>{isBn ? 'গ্রাহকের প্রদেয় নাম ও মূল্য' : 'Listing Title & Price'}</span>
              </h2>

              {isFeaturedOrDeal ? (
                <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-gradient-to-r from-[#FFD000]/90 via-amber-400/90 to-amber-500/85 text-[#1A1A1A] shadow-sm border border-white/40 whitespace-nowrap">
                  {isBn ? 'বিশেষ বিজ্ঞাপন • সুপার ডিল' : 'Featured • Super Deal'}
                </span>
              ) : (
                <span className="mbd-glass-badge px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize">
                  {typeLabel}
                </span>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-extrabold text-[#1A1A1A] dark:text-white leading-snug text-balance">
              {isBn && selectedProduct.titleBn ? selectedProduct.titleBn : selectedProduct.title}
            </h1>

            <div
              className="flex flex-wrap items-center gap-1.5 text-xs text-[#1A1A1A]/75 dark:text-slate-300 font-medium"
              data-testid="product-location-and-date"
            >
              {locationSummary && <span>{locationSummary}</span>}
              {locationSummary && <span aria-hidden="true">•</span>}
              <span>{formatPostedAt(selectedProduct.postedAt, language)}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              <span className="text-2xl sm:text-[28px] font-black text-[#059669] dark:text-[#2EE59D] tabular-nums tracking-tight">
                ৳ {formatNumberLocale(selectedProduct.price, language)}
              </span>

              {hasDiscount && discountPercent > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-[#E60000]/15 dark:bg-[#E60000]/35 border border-[#E60000]/35 text-[#B30000] dark:text-rose-200 text-xs font-bold tabular-nums">
                  -{formatNumberLocale(discountPercent, language)}% {isBn ? 'ছাড়' : 'OFF'}
                </span>
              )}

              {hasDiscount && (
                <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 line-through tabular-nums">
                  ({isBn ? 'পূর্বমূল্য' : 'Was'} ৳ {formatNumberLocale(selectedProduct.originalPrice!, language)})
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm font-semibold text-[#1A1A1A]/85 dark:text-slate-200">
                  {selectedProduct.isNegotiable
                    ? (isBn ? 'দরদাম করা যাবে' : 'Negotiable')
                    : (isBn ? 'স্থির মূল্য' : 'Fixed price')}
                </span>

                <span
                  data-testid="product-views-badge"
                  className="mbd-glass-subcard inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold text-pink-700 dark:text-pink-300 tabular-nums"
                >
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {formatNumberLocale(selectedProduct.views || 0, language)}{' '}
                    {isBn ? 'জন দেখেছেন' : 'views'}
                  </span>
                </span>

                <span
                  data-testid="product-comments-count-badge"
                  className="mbd-glass-subcard inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold text-sky-700 dark:text-sky-300 tabular-nums"
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {formatNumberLocale(selectedProduct.commentsCount || 0, language)}
                    {isBn ? 'টি মন্তব্য' : ' comments'}
                  </span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => setShowPriceHistory(prev => !prev)}
                className="mbd-glass-subcard px-3 py-1 rounded-full text-xs font-semibold text-[#1A1A1A] dark:text-slate-100 hover:border-sky-400/55 transition flex items-center gap-1 cursor-pointer"
              >
                <span>{isBn ? 'মূল্যের ইতিহাস' : 'Price History'}</span>
                <ChevronRight className={`w-3.5 h-3.5 transition-transform ${showPriceHistory ? 'rotate-90' : ''}`} />
              </button>
            </div>

            {showPriceHistory && (
              <div className="mbd-glass-subcard mt-2 p-3 rounded-2xl text-xs space-y-1.5 animate-in fade-in duration-150">
                <div className="flex items-center justify-between font-semibold text-[#1A1A1A] dark:text-slate-100">
                  <span className="flex items-center gap-1.5">
                    <TrendingDown className="w-4 h-4 text-[#059669] dark:text-[#2EE59D]" />
                    {isBn ? 'মূল্য বিশ্লেষণ' : 'Price Breakdown'}
                  </span>
                  <span className="tabular-nums text-[#059669] dark:text-[#2EE59D]">
                    ৳ {formatNumberLocale(selectedProduct.price, language)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#1A1A1A]/75 dark:text-slate-300">
                  <span>
                    {hasDiscount
                      ? (isBn
                          ? `ছাড়ের পরিমাণ: ৳ ${formatNumberLocale(selectedProduct.originalPrice! - selectedProduct.price, language)} (${formatNumberLocale(discountPercent, language)}%)`
                          : `Savings: ৳ ${selectedProduct.originalPrice! - selectedProduct.price} (${discountPercent}%)`)
                      : (isBn ? 'তালিকাভুক্ত প্রাথমিক মূল্য' : 'Initial listed price')}
                  </span>
                  <span className="tabular-nums">
                    {formatPostDateTime(selectedProduct.postedAt, language)} · {selectedProduct.views || 0} {isBn ? 'ভিউ' : 'views'}
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* ৩। বিজ্ঞাপনদাতার ইনফরমেশন ও যোগাযোগ (Seller Info including Contact Info) */}
          <section
            className="mbd-glass-card rounded-3xl p-4 space-y-3"
            data-testid="seller-info-section"
          >
            <h2 className="text-xs sm:text-sm font-extrabold text-[#1A1A1A] dark:text-white flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[#E60000] text-white text-[10px] font-black flex items-center justify-center shrink-0">
                {isBn ? '৩' : '3'}
              </span>
              <span>{isBn ? 'বিজ্ঞাপনদাতার ইনফরমেশন ও যোগাযোগ' : 'Seller & Contact Information'}</span>
            </h2>

            <div className="flex items-start gap-3">
              <img
                src={selectedProduct.seller.avatar}
                alt={selectedProduct.seller.name}
                className="w-12 h-12 rounded-full object-cover border-2 border-sky-400/70 dark:border-sky-400/65 shrink-0 shadow-sm"
                referrerPolicy="no-referrer"
              />
              <div className="flex-1 min-w-0 flex flex-col divide-y divide-slate-900/10 dark:divide-white/10">
                <div className="flex items-baseline justify-between gap-3 py-1 first:pt-0 text-xs sm:text-[13px]">
                  <span className="flex items-center gap-2 text-[#1A1A1A]/75 dark:text-slate-300 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E60000] dark:bg-sky-400 shrink-0" />
                    <span>{isBn ? 'বিক্রেতা:' : 'Seller:'}</span>
                  </span>
                  <span className="font-bold text-[#1A1A1A] dark:text-white text-right inline-flex items-center gap-1 truncate">
                    <span className="truncate">{selectedProduct.seller.name}</span>
                    {selectedProduct.seller.isVerified && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 shrink-0" aria-label="Verified Seller" />
                    )}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-3 py-1 text-xs sm:text-[13px]">
                  <span className="flex items-center gap-2 text-[#1A1A1A]/75 dark:text-slate-300 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E60000] dark:bg-sky-400 shrink-0" />
                    <span>{isBn ? 'ধরন:' : 'Badge:'}</span>
                  </span>
                  <span className="font-bold text-[#1A1A1A] dark:text-white text-right">
                    {selectedProduct.seller.badge || (isBn ? 'সাধারণ বিক্রেতা' : 'Seller')}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-3 py-1 text-xs sm:text-[13px]">
                  <span className="flex items-center gap-2 text-[#1A1A1A]/75 dark:text-slate-300 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E60000] dark:bg-sky-400 shrink-0" />
                    <span>{isBn ? 'বিজ্ঞাপন সংখ্যা:' : 'Total Ads:'}</span>
                  </span>
                  <span className="font-bold text-[#1A1A1A] dark:text-white text-right tabular-nums">
                    {isBn ? `${toBengaliDigits(sellerAdCount)}টি` : sellerAdCount}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-3 py-1 text-xs sm:text-[13px]">
                  <span className="flex items-center gap-2 text-[#1A1A1A]/75 dark:text-slate-300 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E60000] dark:bg-sky-400 shrink-0" />
                    <span>{isBn ? 'রেটিং:' : 'Rating:'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
                        openAuthModal('general');
                        return;
                      }
                      setShowRatingModal(true);
                    }}
                    className="font-bold text-[#1A1A1A] dark:text-white text-right inline-flex items-center gap-1 hover:underline cursor-pointer tabular-nums"
                  >
                    {sellerReviewsCount > 0 && selectedProduct.seller.rating > 0 ? (
                      <>
                        <span>{isBn ? toBengaliDigits(selectedProduct.seller.rating) : selectedProduct.seller.rating}</span>
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                        <span className="text-[#1A1A1A]/70 dark:text-slate-300">
                          ({isBn ? `${toBengaliDigits(sellerReviewsCount)} রিভিউ` : `${sellerReviewsCount} reviews`})
                        </span>
                      </>
                    ) : (
                      <span className="text-[#1A1A1A]/60 dark:text-slate-400 font-semibold">
                        {isBn ? 'কোনো রিভিউ নেই' : 'No reviews yet'}
                      </span>
                    )}
                  </button>
                </div>

                <div className="flex items-baseline justify-between gap-3 py-1 last:pb-0 text-xs sm:text-[13px]">
                  <span className="flex items-center gap-2 text-[#1A1A1A]/75 dark:text-slate-300 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E60000] dark:bg-sky-400 shrink-0" />
                    <span>{isBn ? 'অবস্থান:' : 'Location:'}</span>
                  </span>
                  <span className="font-bold text-[#1A1A1A] dark:text-white text-right">
                    {locationSummary || (isBn ? 'বাংলাদেশ' : 'Bangladesh')}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#1A1A1A]/75 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-[#2EE59D] shrink-0" />
                  <span>
                    {selectedProduct.seller.isOnline
                      ? (isBn ? 'এখন অনলাইনে আছেন' : 'Online now')
                      : selectedProduct.seller.lastSeen
                        ? `${isBn ? 'অনলাইনে ছিলেন:' : 'Last seen:'} ${selectedProduct.seller.lastSeen}`
                        : (isBn ? 'সম্প্রতি অনলাইনে ছিলেন' : 'Active recently')}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-[#2EE59D] shrink-0" />
                  <span>
                    {selectedProduct.seller.responseTime
                      ? (isBn ? `উত্তর: ${selectedProduct.seller.responseTime}` : `Replies: ${selectedProduct.seller.responseTime}`)
                      : (isBn ? 'দ্রুত উত্তর দেন' : 'Quick replies')}
                  </span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => toggleFollowSeller(selectedProduct.seller.id)}
                className={`mbd-glass-badge px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition cursor-pointer shrink-0 ${
                  isFollowingSeller
                    ? 'text-[#059669] dark:text-[#2EE59D] border-emerald-500/45'
                    : 'text-[#1A1A1A] dark:text-slate-200 hover:border-sky-400/50'
                }`}
              >
                {isFollowingSeller
                  ? (isBn ? '✓ ফলো করা হচ্ছে' : '✓ Following')
                  : (isBn ? '+ ফলো' : '+ Follow')}
              </button>
            </div>

            {/* Embedded Contact Information inside Seller Info */}
            <div
              className="pt-3 border-t border-slate-900/10 dark:border-white/10 space-y-3"
              data-testid="contact-options-section"
            >
              <h3 className="text-xs font-extrabold text-[#1A1A1A] dark:text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E60000] dark:bg-sky-400 shrink-0" />
                <span>{isBn ? 'যোগাযোগের ইনফরমেশন' : 'Contact Information'}</span>
              </h3>

            {/* Horizontal Scrollable Quick-Reply Chips */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              {quickChatChips.map(chip => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    if (chip.action === 'offer') {
                      handleOpenOffer();
                    } else if (chip.message) {
                      setInlineChatDraft(chip.message);
                    }
                  }}
                  className="mbd-glass-chip px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 hover:scale-[1.02] transition cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Inline Message Input */}
            <input
              type="text"
              value={inlineChatDraft}
              onChange={e => setInlineChatDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleStartChat();
                }
              }}
              placeholder={isBn ? 'এখানে আপনার বার্তা লিখুন...' : 'Write your message here...'}
              className="mbd-glass-subcard w-full px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-[#1A1A1A] dark:text-white focus:outline-none focus:border-sky-400 placeholder-slate-500 dark:placeholder-slate-400"
            />

            {/* Side-by-Side Primary Actions: Start Chat (Left) + Call / Video (Right) */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleStartChat()}
                className="mbd-btn-chat-cyan min-h-[44px] font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 text-xs sm:text-sm cursor-pointer"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span className="truncate">{isBn ? 'চ্যাট শুরু করুন' : 'Start Chat'}</span>
              </button>

              <button
                type="button"
                onClick={handleRevealOrCall}
                className="min-h-[44px] py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:brightness-110 text-white font-extrabold shadow-[0_6px_18px_rgba(16,185,129,0.32)] transition flex items-center justify-center gap-1.5 text-xs sm:text-sm cursor-pointer"
              >
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {isBn ? 'কল / ভিডিও কল' : 'Call / Video'}
                </span>
              </button>
            </div>

            {/* Separate Full-Width Make an Offer Button */}
            <button
              type="button"
              onClick={handleOpenOffer}
              className="mbd-glass-subcard w-full min-h-[44px] hover:border-sky-400/50 text-[#1A1A1A] dark:text-white font-bold py-2.5 px-4 rounded-xl transition flex items-center justify-center gap-1.5 text-xs sm:text-sm cursor-pointer"
            >
              <span>{isBn ? 'অনুরোধ পাঠান' : 'Make an Offer'}</span>
            </button>

            {/* Direct Seller Contact Details (shown when seller opted in to share contact info) */}
            {phoneVisible && (selectedProduct.seller?.phone || selectedProduct.seller?.email) && (
              <div className="space-y-2">
                {selectedProduct.seller?.phone && (
                  <div className="mbd-glass-subcard px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs">
                    <a
                      href={`tel:${selectedProduct.seller.phone.replace(/[^\d+]/g, '')}`}
                      className="font-mono font-bold text-[#059669] dark:text-[#2EE59D] hover:underline tabular-nums truncate"
                    >
                      {formatPhoneDisplay(selectedProduct.seller.phone)}
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(selectedProduct.seller.phone);
                        setInlineFeedback({
                          type: 'success',
                          text: isBn ? 'ফোন নম্বর কপি করা হয়েছে' : 'Phone number copied!'
                        });
                      }}
                      className="flex items-center gap-1 text-[11px] font-semibold text-[#1A1A1A]/75 dark:text-slate-300 hover:text-sky-400 cursor-pointer shrink-0"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{isBn ? 'কপি' : 'Copy'}</span>
                    </button>
                  </div>
                )}

                {selectedProduct.seller?.email && (
                  <div className="mbd-glass-subcard px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs">
                    <a
                      href={`mailto:${selectedProduct.seller.email}`}
                      className="font-semibold text-sky-700 dark:text-sky-300 hover:underline truncate"
                    >
                      {selectedProduct.seller.email}
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(selectedProduct.seller.email || '');
                        setInlineFeedback({
                          type: 'success',
                          text: isBn ? 'ইমেইল কপি করা হয়েছে' : 'Email copied!'
                        });
                      }}
                      className="flex items-center gap-1 text-[11px] font-semibold text-[#1A1A1A]/75 dark:text-slate-300 hover:text-sky-400 cursor-pointer shrink-0"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{isBn ? 'কপি' : 'Copy'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {!phoneVisible && (isOwner || isAdmin) && selectedProduct.seller?.phone && (
              <div className="mbd-glass-subcard p-2.5 border-dashed border-[#E60000]/35 dark:border-[#FFD000]/35 rounded-xl flex items-center justify-between text-xs">
                <span className="font-mono text-[#1A1A1A] dark:text-slate-200">
                  {formatPhoneDisplay(selectedProduct.seller.phone)} ({maskPhoneNumber(selectedProduct.seller.phone)})
                </span>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingAd(selectedProduct);
                      setSelectedProduct(null);
                      setActiveTab('post-ad');
                    }}
                    className="text-xs font-semibold text-[#E60000] dark:text-[#FFD000] hover:underline cursor-pointer"
                  >
                    {isBn ? 'নম্বর চালু করুন' : 'Show'}
                  </button>
                )}
              </div>
            )}

            {/* Quiet Safety & Report Footer Links */}
            <div className="pt-2 border-t border-slate-900/10 dark:border-white/10 flex items-center justify-between gap-2 text-[11px] font-medium text-[#1A1A1A]/70 dark:text-slate-300">
              <button
                type="button"
                onClick={() => setShowFullSafetyModal(true)}
                className="inline-flex items-center gap-1 hover:text-[#E60000] dark:hover:text-sky-300 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#059669] dark:text-[#2EE59D]" />
                <span>{isBn ? 'নিরাপত্তা নির্দেশিকা' : 'Safety tips'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
                    openAuthModal('general');
                    return;
                  }
                  setShowRatingModal(true);
                }}
                className="hover:text-[#E60000] dark:hover:text-[#FFD000] cursor-pointer"
              >
                {isBn ? 'রিভিউ দিন' : 'Rate seller'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
                    openAuthModal('general');
                    return;
                  }
                  setShowReportModal(true);
                }}
                className="hover:text-[#E60000] dark:hover:text-rose-400 cursor-pointer"
              >
                {isBn ? 'রিপোর্ট' : 'Report ad'}
              </button>
            </div>
            </div>
          </section>

          {/* ৪। বিস্তারিত বিবরণ (Description) */}
          <section className="mbd-glass-card rounded-3xl p-4 sm:p-5 space-y-2.5">
            <h2 className="text-xs sm:text-sm font-extrabold text-[#1A1A1A] dark:text-white flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[#E60000] text-white text-[10px] font-black flex items-center justify-center shrink-0">
                {isBn ? '৪' : '4'}
              </span>
              <span>{isBn ? 'বিস্তারিত বিবরণ' : 'Detailed Description'}</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#1A1A1A]/90 dark:text-slate-200 leading-relaxed whitespace-pre-line">
              {isBn && selectedProduct.descriptionBn
                ? selectedProduct.descriptionBn
                : selectedProduct.description}
            </p>
          </section>

          {/* ৫। ব্র্যান্ড ইনফরমেশন (Brand Info) */}
          <section
            data-testid="brand-info-section"
            className="mbd-glass-card rounded-3xl p-3.5 sm:p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className="text-xs sm:text-sm font-extrabold text-[#1A1A1A] dark:text-white flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#E60000] text-white text-[10px] font-black flex items-center justify-center shrink-0">
                  {isBn ? '৫' : '5'}
                </span>
                <span>{isBn ? 'ব্র্যান্ড ইনফরমেশন' : 'Brand Information'}</span>
              </h2>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full mbd-glass-subcard border-sky-400/45 dark:border-sky-400/40 flex items-center justify-center shrink-0 shadow-sm mt-0.5">
                <CategoryIcon className="w-5 h-5 sm:w-6 sm:h-6 text-[#E60000] dark:text-sky-300" />
              </div>

              <div className="flex-1 min-w-0 flex flex-col divide-y divide-slate-900/10 dark:divide-white/10">
                {compactSpecs.slice(0, 6).map((spec, i) => (
                  <div
                    key={i}
                    className="flex items-baseline justify-between gap-3 py-1.5 first:pt-0.5 last:pb-0.5 text-xs sm:text-[13px]"
                  >
                    <span className="flex items-center gap-2 text-[#1A1A1A]/75 dark:text-slate-300 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#E60000] dark:bg-sky-400 shrink-0" />
                      <span>{spec.label}:</span>
                    </span>
                    <span className="font-bold text-[#1A1A1A] dark:text-white text-right break-words">
                      {spec.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ৬। অন্যান্য বিবরণ (Other Details: Full Specs, Features & Criteria) */}
          <section className="mbd-glass-card rounded-3xl p-4 sm:p-5 space-y-3">
            <h2 className="text-xs sm:text-sm font-extrabold text-[#1A1A1A] dark:text-white flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[#E60000] text-white text-[10px] font-black flex items-center justify-center shrink-0">
                {isBn ? '৬' : '6'}
              </span>
              <span>{isBn ? 'অন্যান্য বিবরণ' : 'Other Details'}</span>
            </h2>

            {otherSpecEntries.length > 0 && (
              <div className="flex flex-col divide-y divide-slate-900/10 dark:divide-white/10">
                {otherSpecEntries.map(([key, val], idx) => (
                  <div
                    key={idx}
                    className="flex items-baseline justify-between gap-3 py-1.5 first:pt-0 last:pb-0 text-xs sm:text-[13px]"
                  >
                    <span className="flex items-center gap-2 text-[#1A1A1A]/75 dark:text-slate-300 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#E60000] dark:bg-sky-400 shrink-0" />
                      <span>{key}:</span>
                    </span>
                    <span className="font-bold text-[#1A1A1A] dark:text-white text-right break-words">
                      {String(val)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {selectedProduct.features && selectedProduct.features.length > 0 && (
              <div className="pt-2 border-t border-slate-900/10 dark:border-white/10 space-y-2">
                <h3 className="text-xs font-bold text-[#1A1A1A]/75 dark:text-slate-300">
                  {isBn ? 'বিশেষ সুবিধাসমূহ' : 'Highlights & Features'}
                </h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#1A1A1A]/90 dark:text-slate-200">
                  {selectedProduct.features.map((feat, idx) => (
                    <li key={idx} className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] dark:text-[#2EE59D] shrink-0" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-col divide-y divide-slate-900/10 dark:divide-white/10 pt-2 border-t border-slate-900/10 dark:border-white/10">
              <div className="flex items-baseline justify-between gap-3 py-1.5 first:pt-0 text-xs sm:text-[13px]">
                <span className="flex items-center gap-2 text-[#1A1A1A]/75 dark:text-slate-300 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E60000] dark:bg-sky-400 shrink-0" />
                  <span>{isBn ? 'ডেলিভারি:' : 'Delivery:'}</span>
                </span>
                <span className="font-bold text-[#1A1A1A] dark:text-white text-right">
                  {selectedProduct.isDeliveryAvailable
                    ? (isBn ? 'ডেলিভারি ও কুরিয়ার সুবিধা আছে' : 'Delivery & courier available')
                    : (isBn ? 'সরাসরি দেখে নেওয়ার সুবিধা' : 'In-person pickup available')}
                </span>
              </div>

              {selectedProduct.warranty && (
                <div className="flex items-baseline justify-between gap-3 py-1.5 text-xs sm:text-[13px]">
                  <span className="flex items-center gap-2 text-[#1A1A1A]/75 dark:text-slate-300 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E60000] dark:bg-sky-400 shrink-0" />
                    <span>{isBn ? 'ওয়ারেন্টি:' : 'Warranty:'}</span>
                  </span>
                  <span className="font-bold text-[#E60000] dark:text-[#FFD000] text-right">
                    {selectedProduct.warranty}
                  </span>
                </div>
              )}

              <div className="flex items-baseline justify-between gap-3 py-1.5 text-xs sm:text-[13px]">
                <span className="flex items-center gap-2 text-[#1A1A1A]/75 dark:text-slate-300 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E60000] dark:bg-sky-400 shrink-0" />
                  <span>{isBn ? 'মূল্য ধরন:' : 'Pricing:'}</span>
                </span>
                <span className="font-bold text-[#1A1A1A] dark:text-white text-right">
                  {selectedProduct.isNegotiable
                    ? (isBn ? 'দরদাম করা যাবে' : 'Negotiable')
                    : (isBn ? 'স্থির মূল্য' : 'Fixed price')}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-3 py-1.5 last:pb-0 text-xs sm:text-[13px]">
                <span className="flex items-center gap-2 text-[#1A1A1A]/75 dark:text-slate-300 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E60000] dark:bg-sky-400 shrink-0" />
                  <span>{isBn ? 'পোস্টের তারিখ ও সময়:' : 'Posted:'}</span>
                </span>
                <span className="font-bold text-[#1A1A1A] dark:text-white text-right tabular-nums">
                  {formatPostDateTime(selectedProduct.postedAt, language)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-900/10 dark:border-white/10 text-xs text-[#1A1A1A]/70 dark:text-slate-300">
              <span className="tabular-nums">
                {formatNumberLocale(selectedProduct.views || 0, language)} {isBn ? 'বার দেখা হয়েছে' : 'views'}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleReaction(selectedProduct.id, 'like')}
                  className={`px-2.5 py-1 rounded-xl border text-xs font-medium flex items-center gap-1 cursor-pointer transition ${
                    productReaction.userReaction === 'like'
                      ? 'mbd-btn-crimson'
                      : 'mbd-glass-badge text-[#1A1A1A] dark:text-slate-100'
                  }`}
                >
                  <span>👍</span>
                  <span className="tabular-nums">{productReaction.likes}</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleCompare(selectedProduct)}
                  className={`px-2.5 py-1 rounded-xl border text-xs font-medium flex items-center gap-1 cursor-pointer transition ${
                    isCompared
                      ? 'mbd-btn-amber'
                      : 'mbd-glass-badge text-[#1A1A1A] dark:text-slate-100'
                  }`}
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  <span>{isBn ? 'তুলনা' : 'Compare'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowQRModal(true)}
                  className="mbd-glass-badge px-2.5 py-1 rounded-xl text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5 text-[#E60000] dark:text-[#FFD000]" />
                  <span>QR</span>
                </button>
              </div>
            </div>
          </section>

          {/* PRIVATE CUSTOMER COMMENTS CARD (Customers post comments & see count only; ONLY Admin can read comments) */}
          <div
            className="mbd-glass-card rounded-3xl p-4 sm:p-5 space-y-3.5"
            data-testid="ad-private-comments-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#E60000] dark:text-sky-300 shrink-0" />
                <h2 className="text-sm sm:text-base font-extrabold text-[#1A1A1A] dark:text-white">
                  {isBn ? 'গ্রাহকের মন্তব্য' : 'Customer Comments'}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <span className="mbd-glass-badge inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold text-pink-700 dark:text-pink-300 tabular-nums">
                  <Eye className="w-3 h-3" />
                  <span>
                    {formatNumberLocale(selectedProduct.views || 0, language)} {isBn ? 'ভিউ' : 'views'}
                  </span>
                </span>
                <span className="mbd-glass-badge inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold text-sky-700 dark:text-sky-300 tabular-nums">
                  <MessageSquare className="w-3 h-3" />
                  <span>
                    {isBn
                      ? `মোট মন্তব্য: ${toBengaliDigits(selectedProduct.commentsCount || 0)}টি`
                      : `Comments: ${selectedProduct.commentsCount || 0}`}
                  </span>
                </span>
              </div>
            </div>

            <div className="mbd-glass-subcard px-3 py-2.5 rounded-2xl flex items-start gap-2 text-[11px] sm:text-xs text-[#1A1A1A]/80 dark:text-slate-200 leading-relaxed">
              <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                {isBn
                  ? 'গোপনীয়তা সুরক্ষিত: আপনি এই বিজ্ঞাপনে মন্তব্য করলে তা শুধুমাত্র এডমিন দেখতে পাবেন। একজনের মন্তব্য অন্য কোনো গ্রাহক দেখতে পাবেন না — সবাই শুধুমাত্র মোট মন্তব্যের সংখ্যা দেখতে পাবেন।'
                  : 'Privacy protected: Comments submitted here are visible ONLY to Admin. Other customers cannot read your comments — only the total comment count is displayed publicly.'}
              </span>
            </div>

            <form onSubmit={handleCommentSubmit} className="space-y-2.5">
              <textarea
                rows={2}
                maxLength={1000}
                value={commentDraft}
                onChange={e => setCommentDraft(e.target.value)}
                placeholder={
                  isBn
                    ? 'এই বিজ্ঞাপন সম্পর্কে আপনার মন্তব্য লিখুন (শুধুমাত্র এডমিন দেখবেন)...'
                    : 'Write a private comment about this ad (visible only to Admin)...'
                }
                className="mbd-glass-subcard w-full px-3.5 py-2.5 text-[#1A1A1A] dark:text-slate-100 rounded-2xl text-xs sm:text-sm focus:outline-none focus:border-sky-400 placeholder-slate-500 dark:placeholder-slate-400 resize-none"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#1A1A1A]/60 dark:text-slate-400 tabular-nums">
                  {isBn
                    ? `${toBengaliDigits(commentDraft.length)} / ১০০০ অক্ষর`
                    : `${commentDraft.length} / 1000 characters`}
                </span>
                <button
                  type="submit"
                  disabled={isSubmittingComment || !commentDraft.trim()}
                  className="mbd-btn-crimson disabled:opacity-50 font-bold text-xs px-4 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {isSubmittingComment
                      ? (isBn ? 'পাঠানো হচ্ছে...' : 'Sending...')
                      : (isBn ? 'মন্তব্য পাঠান' : 'Submit Comment')}
                  </span>
                </button>
              </div>
            </form>

            {/* Strictly Admin-Only Comments Reader (never rendered for regular buyers/sellers/guests) */}
            {isAdmin && (
              <div className="pt-3 border-t border-slate-900/10 dark:border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-[#E60000] dark:text-amber-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {isBn
                      ? `শুধু এডমিনের জন্য দৃশ্যমান (${toBengaliDigits(adminOnlyAdComments.length)}টি মন্তব্য)`
                      : `Admin-Only Comments View (${adminOnlyAdComments.length})`}
                  </span>
                </div>

                {adminOnlyAdComments.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isBn ? 'এই বিজ্ঞাপনে এখনো কোনো মন্তব্য আসেনি।' : 'No comments submitted for this ad yet.'}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {adminOnlyAdComments.map(c => (
                      <div key={c.id} className="mbd-glass-subcard p-3 rounded-2xl text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-bold text-[#1A1A1A] dark:text-white">{c.authorName}</span>
                            {(c.authorPhone || c.authorEmail) && (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-2">
                                {c.authorPhone || c.authorEmail}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await deleteAdminAdComment(c.id);
                              if (ok) {
                                setAdminOnlyAdComments(prev => prev.filter(item => item.id !== c.id));
                              }
                            }}
                            className="p-1 text-red-600 hover:bg-red-500/10 rounded-lg cursor-pointer"
                            title={isBn ? 'মন্তব্য মুছুন' : 'Delete comment'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-[#1A1A1A]/90 dark:text-slate-200 whitespace-pre-line">{c.text}</p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          {new Date(c.createdAt).toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 7. SIMILAR PRODUCTS SECTION */}
        {similarProducts.length > 0 && (
          <section
            data-testid="similar-products-section"
            className="pt-4"
          >
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="text-base sm:text-lg font-bold text-[#1A1A1A] dark:text-white">
                {isBn ? 'অনুরূপ বিজ্ঞাপনসমূহ' : 'Similar Ads'}
              </h2>
              <span className="mbd-glass-badge px-2.5 py-0.5 rounded-full text-xs tabular-nums">
                {isBn ? `${toBengaliDigits(similarProducts.length)}টি` : `${similarProducts.length} items`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {similarProducts.map((item) => {
                const itemCandidates = getProductThumbnailCandidates(item);
                const itemImg = itemCandidates[0];
                const itemFallbacks = itemCandidates.slice(1);
                const itemTitle = isBn && item.titleBn ? item.titleBn : item.title;
                const itemLoc = [item.location?.thana, item.location?.district].filter(Boolean).join(', ') || item.location?.division || '';

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedProduct(item);
                      setActiveTab('product-details');
                      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    className="mbd-glass-card group text-left rounded-2xl overflow-hidden hover:border-sky-400/55 transition flex flex-col cursor-pointer"
                  >
                    <div className="relative aspect-[4/3] w-full bg-white/40 dark:bg-slate-800/60 overflow-hidden">
                      <WatermarkedImage
                        src={getOptimizedImageUrl(itemImg, 400)}
                        fallbackSrc={getOptimizedImageUrl(itemFallbacks[0] || DEFAULT_FALLBACK_IMAGE, 400)}
                        fallbackSrcs={itemFallbacks.map(u => getOptimizedImageUrl(u, 400))}
                        alt={itemTitle}
                        loading="eager"
                        watermarkSize="sm"
                        imgClassName="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        className="w-full h-full"
                      />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md backdrop-blur-md bg-slate-950/65 text-[#2EE59D] text-[10px] font-bold tabular-nums">
                        BDT {Number(item.price || 0).toLocaleString()}
                      </span>
                    </div>

                    <div className="p-2.5 sm:p-3 flex flex-col flex-1 justify-between gap-1.5">
                      <h3 className="text-xs sm:text-sm font-semibold text-[#1A1A1A] dark:text-slate-100 line-clamp-2 group-hover:text-[#E60000] dark:group-hover:text-sky-300 transition">
                        {itemTitle}
                      </h3>
                      {itemLoc && (
                        <p className="text-[11px] text-[#1A1A1A]/65 dark:text-slate-400 truncate">
                          {itemLoc}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* 8. STICKY MOBILE BOTTOM ACTION BAR (< 64px compact dock, matching reference screenshot) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 px-3 py-2 backdrop-blur-[18px] bg-white/85 dark:bg-slate-950/85 border-t border-slate-900/10 dark:border-white/15">
        <div className="max-w-lg mx-auto grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleOpenOffer}
            className="mbd-glass-subcard min-h-[42px] text-[#1A1A1A] dark:text-white font-bold px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs cursor-pointer"
          >
            <span>{isBn ? 'অনুরোধ পাঠান' : 'Make an Offer'}</span>
          </button>

          <button
            type="button"
            onClick={handleRevealOrCall}
            className="min-h-[44px] px-3 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:brightness-110 text-white font-extrabold shadow-md flex items-center justify-center gap-1.5 text-xs cursor-pointer"
          >
            <PhoneCall className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {isBn ? 'কল / ভিডিও কল' : 'Call / Video'}
            </span>
          </button>
        </div>
      </div>

      {/* Share Modal Component */}
      {selectedProduct && (
        <ShareModal
          product={selectedProduct}
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          language={language}
        />
      )}

      {/* Colorful Call Options Hub Modal */}
      {selectedProduct && (
        <CallOptionsModal
          product={selectedProduct}
          sellerAdCount={sellerAdCount}
          isOpen={showCallOptionsModal}
          onClose={() => setShowCallOptionsModal(false)}
          onCallbackSuccess={() => setSelectedProduct(null)}
        />
      )}

      {/* Full Safety & Transaction Instruction Modal */}
      {showFullSafetyModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
          <div className="mbd-glass-card rounded-3xl p-6 sm:p-8 w-full max-w-xl max-h-[90vh] overflow-y-auto relative animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setShowFullSafetyModal(false)}
              className="mbd-glass-subcard absolute top-5 right-5 p-2 text-slate-500 dark:text-slate-300 hover:text-[#E60000] dark:hover:text-[#FFD000] rounded-full transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <div className="p-3.5 bg-[#FFD000]/22 dark:bg-[#FFD000]/18 text-[#B30000] dark:text-[#FFD000] border border-[#FFD000]/45 rounded-2xl">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-xl font-black text-[#1A1A1A] dark:text-white">
                  {isBn ? 'গ্রাহক লেনদেনে বিশেষ সতর্কতা ও নির্দেশিকা' : 'Special Customer Transaction Safety Guidelines'}
                </h2>
                <p className="text-xs text-[#E60000] dark:text-[#FFD000] font-semibold">
                  {isBn ? 'নিরাপদ ক্রয়-বিক্রয় নিশ্চিত করতে অনুগ্রহ করে নির্দেশনাবলী মেনে চলুন' : 'Follow these essential rules to prevent fraud'}
                </p>
              </div>
            </div>

            <div className="space-y-4 text-xs sm:text-sm text-[#1A1A1A] dark:text-slate-200">
              <div className="mbd-glass-subcard p-4 rounded-2xl border-[#E60000]/25 dark:border-[#E60000]/35 font-medium">
                <h4 className="font-bold text-[#E60000] dark:text-red-400 mb-1 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {isBn ? '১. অগ্রিম অর্থ প্রদান সম্পূর্ণ নিষিদ্ধ' : '1. No Advance Payments'}
                </h4>
                <p>
                  {isBn
                    ? 'কোনো অবস্থাতেই পণ্য হাতে পাওয়ার এবং পরীক্ষা করার আগে বিকাশ, নগদ, রকেট বা ব্যাংক অ্যাকাউন্টে ডেলিভারি চার্জ বা বুকিং মানি হিসেবে অগ্রিম টাকা পাঠাবেন না।'
                    : 'Do not transfer any booking money or delivery fee via Mobile Financial Services (bKash/Nagad) before physically inspecting the product.'}
                </p>
              </div>

              <div className="mbd-glass-subcard p-4 rounded-2xl border-[#FFD000]/40 dark:border-[#FFD000]/30 font-medium">
                <h4 className="font-bold text-amber-800 dark:text-[#FFD000] mb-1 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 shrink-0" />
                  {isBn ? '২. নিরাপদ জনবহুল স্থানে দেখা করা' : '2. Meet in Safe Public Locations'}
                </h4>
                <p>
                  {isBn
                    ? 'বিক্রেতা বা ক্রেতার সাথে নির্জন স্থান বা অচেনা বাসায় দেখা করবেন না। বড় শপিংমল, কফি শপ বা ব্যাংক এলাকার মতো পাবলিক প্লেসে দেখা করে লেনদেন করুন।'
                    : 'Always choose public places like shopping malls or bank centers. Avoid secluded areas.'}
                </p>
              </div>

              <div className="mbd-glass-subcard p-4 rounded-2xl border-[#E60000]/30 dark:border-[#E60000]/40 font-medium">
                <h4 className="font-bold text-[#E60000] dark:text-red-300 mb-1 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  {isBn ? '৩. শারীরিক পরিদর্শন ও টেকনিক্যাল চেকিং' : '3. Physical & Technical Verification'}
                </h4>
                <p>
                  {isBn
                    ? 'মোবাইল/ইলেকট্রনিক্স ক্রয়ের সময় IMEI ভেরিফাই করুন, ওয়াইফাই, সিম স্লট ও ক্যামেরা চেক করুন। বাইক/গাড়ির ক্ষেত্রে বিআরটিএ কাগজ ও মেমো যাচাই করুন।'
                    : 'Verify IMEI, camera, display, battery health for gadgets. Check BRTA registration papers for vehicles.'}
                </p>
              </div>

              <div className="mbd-glass-subcard p-4 rounded-2xl font-medium">
                <h4 className="font-bold text-[#1A1A1A] dark:text-[#FFD000] mb-1 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#E60000] dark:text-[#FFD000] shrink-0" />
                  {isBn ? '৪. ভুয়া এসএমএস ও ডিজিটাল ক্যাশ-ইন প্রতারণা সতর্কতা' : '4. Fake SMS & Fake Payment Receipt Warning'}
                </h4>
                <p>
                  {isBn
                    ? 'শুধুমাত্র মোবাইল নম্বরে আসা "You have received Tk..." মেসেজ দেখে পণ্য হস্তান্তর করবেন না। নিজস্ব বিকাশ/নগদ অ্যাপ বা *247# Dial করে ব্যালেন্স কনফার্ম করুন।'
                    : 'Never rely on incoming SMS. Always check your actual bKash/Nagad wallet balance via app or USSD code.'}
                </p>
              </div>

              <div className="mbd-glass-subcard p-4 rounded-2xl border-2 border-[#E60000]/35 dark:border-[#E60000]/45 font-medium">
                <h4 className="font-black text-[#E60000] dark:text-red-300 mb-1 flex items-center gap-1.5 text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {isBn ? '৫. প্ল্যাটফর্মের দায়ভার নিষ্কৃতি (MarketBD.Net Disclaimer)' : '5. Platform Liability Disclaimer'}
                </h4>
                <p className="font-bold text-[#1A1A1A] dark:text-slate-100">
                  {isBn
                    ? 'MarketBD.Net একটি উন্মুক্ত ক্লাসিফাইড বিজ্ঞাপন প্ল্যাটফর্ম। ক্রেতা ও বিক্রেতার মধ্যকার যেকোনো ধরনের লেনদেন, অর্থ প্রদান, প্রতারণা বা পণ্যের কোনো ত্রুটির জন্য MarketBD.Net কর্তৃপক্ষ কোনোভাবেই দায়ী থাকবে না।'
                    : 'MarketBD.Net is a classified advertising platform. MarketBD.Net shall hold no liability or responsibility for any financial transactions, payments, disputes, fraud, or product quality issues between buyers and sellers.'}
                </p>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-900/10 dark:border-white/10 flex justify-end">
              <button
                onClick={() => setShowFullSafetyModal(false)}
                className="mbd-btn-crimson px-6 py-2.5 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                {isBn ? 'আমি বুঝেছি ও সম্মত' : 'I Understand'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offer Modal */}
      {showOfferModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
          <div className="mbd-glass-card rounded-3xl p-6 w-full max-w-md">
            <h3 className="text-lg font-bold text-[#1A1A1A] dark:text-white mb-2">
              {isBn ? 'বিক্রেতাকে প্রাইস অফার করুন' : 'Make a Price Offer'}
            </h3>
            <p className="text-xs text-[#1A1A1A]/70 dark:text-slate-300 mb-4">
              {isBn ? 'আস্কিং প্রাইস:' : 'Asking price:'}{' '}
              <strong className="text-[#059669] dark:text-[#2EE59D]">৳{selectedProduct.price.toLocaleString()}</strong>
            </p>
            <form onSubmit={handleSendOffer} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#1A1A1A] dark:text-slate-200 mb-1">
                  {isBn ? 'আপনার অফার প্রাইস (টাকায়)' : 'Your Offer Amount (BDT)'}
                </label>
                <input
                  type="number"
                  value={offerPriceInput}
                  onChange={e => setOfferPriceInput(e.target.value)}
                  placeholder="e.g. 6500"
                  className="mbd-glass-subcard w-full px-4 py-3 rounded-xl text-lg font-bold text-[#E60000] dark:text-[#FFD000] focus:outline-none focus:border-sky-400"
                  required
                />
              </div>
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowOfferModal(false)}
                  className="mbd-glass-subcard px-4 py-2 text-[#1A1A1A] dark:text-slate-200 rounded-xl text-xs font-bold hover:border-[#E60000]/40 cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="mbd-btn-chat-cyan px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isBn ? 'অফার পাঠান' : 'Send Offer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Report Abuse Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
          <div className="mbd-glass-card rounded-3xl p-6 w-full max-w-md relative">
            <button
              onClick={() => setShowReportModal(false)}
              className="mbd-glass-subcard absolute top-4 right-4 p-2 text-slate-500 dark:text-slate-300 hover:text-[#E60000] dark:hover:text-[#FFD000] rounded-full transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 mb-4">
              <div className="p-2.5 bg-[#E60000]/12 dark:bg-[#E60000]/25 text-[#E60000] dark:text-[#FFD000] border border-[#E60000]/30 rounded-2xl">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-extrabold text-[#1A1A1A] dark:text-white text-base">
                  {isBn ? 'বিজ্ঞাপন বা ব্যবহারকারী রিপোর্ট করুন' : 'Report Abuse / Scam'}
                </h3>
                <p className="text-xs text-[#1A1A1A]/70 dark:text-slate-300">
                  {isBn ? 'আপত্তিকর আচরণ বা ভুয়া বিজ্ঞাপনের জন্য এডমিনকে রিপোর্ট করুন' : 'Report inappropriate behavior or fraudulent ad to admin'}
                </p>
              </div>
            </div>

            <form onSubmit={handleReportSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#1A1A1A] dark:text-slate-200 mb-1">
                  {isBn ? 'রিপোর্টের বিষয় নির্বাচন করুন:' : 'Select Report Category:'}
                </label>
                <select
                  value={reportReason}
                  onChange={e => setReportReason(e.target.value)}
                  className="mbd-glass-subcard w-full p-2.5 rounded-xl text-xs font-semibold text-[#1A1A1A] dark:text-slate-100 focus:outline-none focus:border-sky-400"
                >
                  <option value="Offensive Language or Behavior">
                    {isBn ? 'আপত্তিকর ভাষা / খারাপ আচরণ' : 'Offensive Language / Bad Behavior'}
                  </option>
                  <option value="Fake / Scam Ad">
                    {isBn ? 'ভুয়া বা প্রতারণামূলক বিজ্ঞাপন' : 'Fake / Scam Product'}
                  </option>
                  <option value="Misleading Price">
                    {isBn ? 'ভুল বা বিভ্রান্তিকর দাম' : 'Misleading Price'}
                  </option>
                  <option value="Prohibited Item">
                    {isBn ? 'নিষিদ্ধ বা অবৈধ পণ্য' : 'Prohibited / Illegal Item'}
                  </option>
                  <option value="Duplicate Ad">
                    {isBn ? 'একই বিজ্ঞাপনের পুনরাবৃত্তি' : 'Duplicate Ad'}
                  </option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-[#1A1A1A] dark:text-slate-200 mb-1">
                  {isBn ? 'বিস্তারিত তথ্য (ঐচ্ছিক):' : 'Additional Details (Optional):'}
                </label>
                <textarea
                  value={reportNotes}
                  onChange={e => setReportNotes(e.target.value)}
                  rows={3}
                  placeholder={
                    isBn
                      ? 'যেমন: ফোন বা চ্যাটে বাজে কথা বলেছে, অথবা পণ্যের ছবি ভুয়া...'
                      : 'e.g. Rude behavior on call/chat or misleading photos...'
                  }
                  className="mbd-glass-subcard w-full p-2.5 rounded-xl text-xs text-[#1A1A1A] dark:text-slate-100 focus:outline-none focus:border-sky-400 placeholder-slate-500 dark:placeholder-slate-400"
                ></textarea>
              </div>

              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowReportModal(false)}
                  className="mbd-glass-subcard px-4 py-2 text-[#1A1A1A] dark:text-slate-200 rounded-xl font-bold cursor-pointer hover:border-[#E60000]/40"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="mbd-btn-crimson px-5 py-2 rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'এডমিনকে পাঠান' : 'Submit Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Seller Rating & Review Modal */}
      {showRatingModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
          <div className="mbd-glass-card rounded-3xl p-6 w-full max-w-md relative">
            <button
              onClick={() => setShowRatingModal(false)}
              className="mbd-glass-subcard absolute top-4 right-4 p-2 text-slate-500 dark:text-slate-300 hover:text-[#E60000] dark:hover:text-[#FFD000] rounded-full transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 mb-4">
              <div className="p-2.5 bg-[#FFD000]/25 dark:bg-[#FFD000]/18 text-amber-700 dark:text-[#FFD000] border border-[#FFD000]/45 rounded-2xl">
                <Star className="w-6 h-6 fill-[#FFD000]" />
              </div>
              <div>
                <h3 className="font-extrabold text-[#1A1A1A] dark:text-white text-base">
                  {isBn ? 'বিক্রেতার সাথে লেনদেন রেটিং দিন' : 'Rate Seller Transaction'}
                </h3>
                <p className="text-xs text-[#1A1A1A]/70 dark:text-slate-300">
                  {selectedProduct.seller.name}
                </p>
              </div>
            </div>

            <form onSubmit={handleReviewSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#1A1A1A] dark:text-slate-200 mb-1.5">
                  {isBn ? 'রেটিং দিন (১ থেকে ৫ স্টার):' : 'Select Rating:'}
                </label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map(star => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setNewRating(star)}
                      className="p-1 cursor-pointer"
                    >
                      <Star
                        className={`w-7 h-7 ${
                          star <= newRating
                            ? 'text-amber-500 fill-[#FFD000] scale-110'
                            : 'text-slate-300 dark:text-slate-600'
                        } transition`}
                      />
                    </button>
                  ))}
                  <span className="font-bold text-amber-700 dark:text-[#FFD000] text-sm ml-2">{newRating}.0 / 5.0</span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#1A1A1A] dark:text-slate-200 mb-1">
                  {isBn ? 'আপনার মন্তব্য বা অভিজ্ঞতা:' : 'Your Feedback:'}
                </label>
                <textarea
                  value={newReviewComment}
                  onChange={e => setNewReviewComment(e.target.value)}
                  rows={3}
                  required
                  placeholder={
                    isBn
                      ? 'যেমন: পন্য ভালো ছিল, সময়মতো পেয়েছি...'
                      : 'e.g. Item matched description, smooth transaction...'
                  }
                  className="mbd-glass-subcard w-full p-2.5 rounded-xl text-xs text-[#1A1A1A] dark:text-slate-100 focus:outline-none focus:border-sky-400 placeholder-slate-500 dark:placeholder-slate-400"
                ></textarea>
              </div>

              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowRatingModal(false)}
                  className="mbd-glass-subcard px-4 py-2 text-[#1A1A1A] dark:text-slate-200 rounded-xl font-bold cursor-pointer hover:border-[#E60000]/40"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="mbd-btn-crimson px-5 py-2 rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'রিভিউ জমা দিন' : 'Submit Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      {showQRModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
          <div className="mbd-glass-card rounded-3xl p-6 w-full max-w-sm text-center relative">
            <button
              onClick={() => setShowQRModal(false)}
              className="mbd-glass-subcard absolute top-4 right-4 p-1.5 text-slate-500 dark:text-slate-300 hover:text-[#E60000] dark:hover:text-[#FFD000] rounded-full cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <QrCode className="w-16 h-16 text-[#E60000] dark:text-sky-300 mx-auto mb-3" />
            <h3 className="font-bold text-[#1A1A1A] dark:text-white text-base mb-1">
              {isBn ? 'শেয়ার করতে কিউআর কোড স্ক্যান করুন' : 'Scan to View Product'}
            </h3>
            <p className="text-xs text-[#1A1A1A]/70 dark:text-slate-300 mb-4">
              {isBn
                ? 'মোবাইল ক্যামেরা দিয়ে স্ক্যান করে সরাসরি শেয়ার করুন।'
                : 'Scan with your mobile camera to view or share directly.'}
            </p>
            <div className="mbd-glass-subcard p-4 rounded-xl font-mono text-xs break-all text-[#1A1A1A] dark:text-slate-200">
              https://marketbd.net/ad/{selectedProduct.slug}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
