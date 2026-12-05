import React, { useState } from 'react';
import { useMarket } from '../../context/MarketContext';
import { getOptimizedImageUrl } from '../../utils/imageUtils';
import { formatPostedAt, formatPostDateTime } from '../../utils/dateUtils';
import { EMPTY_REACTION } from '../../utils/reactionUtils';
import { getSecondLevelImageUrl, getSubcategoryImageUrl, getCategoryImageUrl } from '../../utils/categoryImages';
import { ShareModal } from './ShareModal';
import { WatermarkedImage } from './WatermarkedImage';
import { SEOHelmet } from '../SEO/SEOHelmet';
import { isPhoneVisibleToBuyers, formatPhoneDisplay, maskPhoneNumber } from '../../utils/phoneUtils';
import { isEffectiveLoggedIn, isEffectiveAdmin, isAdOwner } from '../../utils/authOwnership';
import { getSimilarProducts } from '../../utils/similarProducts';
import {
  Phone,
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
  X,
  Copy,
  Check,
  ShieldAlert,
  Trash2,
  Edit3,
  Tag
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

export const ProductDetailModal: React.FC = () => {
  const {
    language,
    products,
    selectedProduct,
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
    updateProductStatus
  } = useMarket();

  const isOwner = isAdOwner(selectedProduct, currentUser, isLoggedIn);
  const isAdmin = isEffectiveAdmin(isLoggedIn, currentUser, userRole);

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [showPhone, setShowPhone] = useState(false);
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showFullSafetyModal, setShowFullSafetyModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [offerPriceInput, setOfferPriceInput] = useState('');
  const [newQuestionInput, setNewQuestionInput] = useState('');
  const [reportReason, setReportReason] = useState('Offensive Language or Behavior');
  const [reportNotes, setReportNotes] = useState('');
  const [newRating, setNewRating] = useState(5);
  const [newReviewComment, setNewReviewComment] = useState('');
  const [inlineFeedback, setInlineFeedback] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);

  const similarProducts = React.useMemo(
    () => getSimilarProducts(selectedProduct, products || [], 8),
    [selectedProduct, products]
  );

  // Reset gallery index, phone reveal, extra details, and feedback whenever a different product is opened
  React.useEffect(() => {
    setActiveImageIdx(0);
    setShowPhone(false);
    setShowMoreDetails(false);
    setInlineFeedback(null);
  }, [selectedProduct?.id]);

  React.useEffect(() => {
    if (!inlineFeedback) return;
    const timer = setTimeout(() => setInlineFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [inlineFeedback]);

  if (!selectedProduct) return null;

  const dynamicFallback1 =
    getSecondLevelImageUrl(selectedProduct.category, selectedProduct.subCategory || '', selectedProduct.secondLevelCategory || '', selectedProduct.model || selectedProduct.title) ||
    getSubcategoryImageUrl(selectedProduct.category, selectedProduct.subCategory || '') ||
    getCategoryImageUrl(selectedProduct.category);
  const dynamicFallback2 = getSubcategoryImageUrl(selectedProduct.category, selectedProduct.subCategory || '') || dynamicFallback1;

  const validImgs = Array.isArray(selectedProduct.images)
    ? selectedProduct.images.filter(img => typeof img === 'string' && img.trim() !== '')
    : [];

  const productImages = validImgs.length > 0
    ? validImgs
    : [dynamicFallback1, dynamicFallback2].filter(Boolean) as string[];

  if (productImages.length === 0) {
    productImages.push(dynamicFallback1 || '');
  }

  const currentImage = productImages[activeImageIdx] || productImages[0];

  const isWishlisted = wishlist.includes(selectedProduct.id);
  const isCompared = compareList.some(p => p.id === selectedProduct.id);
  const isFollowingSeller = followedSellers.includes(selectedProduct.seller?.id || '');
  const productReaction = reactions[selectedProduct.id] || EMPTY_REACTION;

  const extraSpecEntries = Object.entries(selectedProduct.specifications || {}).filter(([key]) => {
    const k = key.toLowerCase();
    return k !== 'brand' && k !== 'ব্র্যান্ড' && k !== 'condition' && k !== 'কন্ডিশন' && k !== 'model' && k !== 'মডেল';
  });

  const modelValue =
    selectedProduct.model ||
    selectedProduct.specifications?.Model ||
    selectedProduct.specifications?.['মডেল'] ||
    '';

  const handleRevealPhone = () => {
    setShowPhone(!showPhone);
    if (!showPhone) {
      logUserActivity('Revealed Phone', selectedProduct.title, selectedProduct.id);
    }
  };

  const handleStartChat = () => {
    const tid = openChatForProduct(selectedProduct);
    if (tid) {
      setSelectedProduct(null);
      logUserActivity('Started Chat', selectedProduct.title, selectedProduct.id);
    }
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
      text: language === 'bn'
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
      text: language === 'bn'
        ? 'আপনার লেনদেনের রিভিউ সফলভাবে জমা হয়েছে!'
        : 'Thank you for rating this seller!'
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
      `${language === 'bn' ? 'অফার পাঠানো হয়েছে:' : 'Offer sent:'} ৳${amount.toLocaleString()}`,
      amount
    );
    setShowOfferModal(false);
    setSelectedProduct(null);
  };

  const handleAskQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      openAuthModal('general');
      return;
    }
    if (!newQuestionInput.trim()) return;

    const nextQuestion = {
      id: 'q-' + Date.now(),
      question: newQuestionInput.trim(),
      askedBy: currentUser.name || (language === 'bn' ? 'ব্যবহারকারী' : 'Verified Buyer'),
      askedDate: 'Just now'
    };

    setSelectedProduct({
      ...selectedProduct,
      questions: [...(selectedProduct.questions || []), nextQuestion]
    });

    setNewQuestionInput('');
    setInlineFeedback({
      type: 'success',
      text: language === 'bn' ? 'আপনার প্রশ্ন পোস্ট করা হয়েছে!' : 'Question submitted successfully!'
    });
  };

  const locationSummary = [
    selectedProduct.location?.thana,
    selectedProduct.location?.district,
    selectedProduct.location?.division
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="mbd-glass-canvas min-h-screen py-5 sm:py-7 px-4 rounded-2xl transition-colors">
      <SEOHelmet product={selectedProduct} />
      <div className="max-w-6xl mx-auto space-y-4">
        {inlineFeedback && (
          <div
            role="status"
            className={`px-4 py-3 rounded-2xl backdrop-blur-[14px] border text-xs font-semibold flex items-center justify-between gap-3 shadow-sm ${
              inlineFeedback.type === 'error'
                ? 'bg-[#E60000]/12 dark:bg-[#E60000]/25 border-[#E60000]/35 text-[#B30000] dark:text-red-200'
                : 'bg-[#FFD000]/20 dark:bg-[#FFD000]/15 border-[#FFD000]/45 text-[#1A1A1A] dark:text-amber-200'
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#E60000] dark:text-[#FFD000]" />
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

        {/* Clean Top Navigation & Actions Bar */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedProduct(null)}
              className="mbd-glass-subcard px-3 py-2 rounded-xl hover:border-[#E60000]/45 text-[#1A1A1A] dark:text-slate-100 transition flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-[#E60000] dark:text-[#FFD000]" />
              <span>{language === 'bn' ? 'পেছনে যান' : 'Back'}</span>
            </button>
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#1A1A1A]/70 dark:text-slate-300 truncate">
              <span className="capitalize font-medium">{selectedProduct.category?.replace(/_/g, ' ')}</span>
              {selectedProduct.location?.district && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{selectedProduct.location.district}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => toggleWishlist(selectedProduct.id)}
              className={`px-3 py-2 rounded-xl transition flex items-center gap-1.5 text-xs font-semibold cursor-pointer backdrop-blur-[14px] border ${
                isWishlisted
                  ? 'text-[#E60000] dark:text-[#FFD000] border-[#E60000]/45 dark:border-[#FFD000]/45 bg-[#E60000]/12 dark:bg-[#E60000]/22 shadow-sm'
                  : 'mbd-glass-subcard text-[#1A1A1A] dark:text-slate-100 hover:border-[#E60000]/40'
              }`}
            >
              <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#E60000] text-[#E60000] dark:fill-[#FFD000] dark:text-[#FFD000]' : 'text-[#E60000] dark:text-[#FFD000]'}`} />
              <span>{isWishlisted ? (language === 'bn' ? 'সেভ করা' : 'Saved') : (language === 'bn' ? 'সেভ' : 'Save')}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              className="mbd-glass-subcard px-3 py-2 rounded-xl text-[#1A1A1A] dark:text-slate-100 hover:border-[#E60000]/40 transition flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[#E60000] dark:text-[#FFD000]" />
              <span>{language === 'bn' ? 'শেয়ার' : 'Share'}</span>
            </button>
          </div>
        </div>

        {/* Owner or Admin Management Bar (Only visible to Owner / Admin) */}
        {(isOwner || isAdmin) && (
          <div className="mbd-glass-card p-3.5 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              {isAdmin ? (
                <ShieldAlert className="w-4 h-4 text-[#E60000] dark:text-[#FFD000] shrink-0" />
              ) : (
                <Edit3 className="w-4 h-4 text-[#E60000] dark:text-[#FFD000] shrink-0" />
              )}
              <span className="font-semibold text-[#1A1A1A] dark:text-slate-100">
                {isAdmin
                  ? (language === 'bn' ? 'এডমিন নিয়ন্ত্রণ প্যানেল' : 'Admin Controls')
                  : (language === 'bn' ? 'আপনার বিজ্ঞাপন' : 'Your Advertisement')}
              </span>
              {selectedProduct.status === 'sold' && (
                <span className="text-[#E60000] dark:text-[#FFD000] font-semibold">
                  · {language === 'bn' ? 'বিক্রি হয়েছে' : 'Sold'}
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
                <span>{language === 'bn' ? 'ইডিট' : 'Edit'}</span>
              </button>

              <button
                type="button"
                onClick={() => updateProductStatus(selectedProduct.id, selectedProduct.status === 'sold' ? 'active' : 'sold')}
                className="mbd-glass-subcard px-3 py-1.5 hover:border-[#E60000]/45 text-[#1A1A1A] dark:text-slate-100 font-semibold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5 text-[#E60000] dark:text-[#FFD000]" />
                <span>
                  {selectedProduct.status === 'sold'
                    ? (language === 'bn' ? 'সক্রিয় করুন' : 'Reactivate')
                    : (language === 'bn' ? 'সোল্ড মার্ক' : 'Mark Sold')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => openDeleteModal(selectedProduct)}
                className="mbd-btn-crimson px-3 py-1.5 font-semibold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'মুছে ফেলুন' : 'Delete'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Main 2-Column Layout: Clean Bikroy Sequence */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Gallery, Core Info, Common Specs, Description & Optional Extras */}
          <div className="lg:col-span-8 space-y-5">
            {/* Gallery Card */}
            <div className="mbd-glass-card rounded-2xl p-3 sm:p-4">
              <div className="mbd-glass-subcard relative w-full h-[300px] sm:h-[420px] rounded-xl overflow-hidden">
                <WatermarkedImage
                  src={getOptimizedImageUrl(currentImage, 900)}
                  alt={selectedProduct.title || 'Product'}
                  loading="eager"
                  watermarkSize="lg"
                  imgClassName="w-full h-full object-contain"
                  className="w-full h-full"
                />

                {productImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveImageIdx(prev => (prev === 0 ? productImages.length - 1 : prev - 1))
                      }
                      aria-label="Previous image"
                      className="absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full backdrop-blur-[14px] bg-slate-950/60 border border-white/25 text-white hover:bg-[#E60000]/85 transition cursor-pointer shadow-md"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveImageIdx(prev => (prev === productImages.length - 1 ? 0 : prev + 1))
                      }
                      aria-label="Next image"
                      className="absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full backdrop-blur-[14px] bg-slate-950/60 border border-white/25 text-white hover:bg-[#E60000]/85 transition cursor-pointer shadow-md"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                    <span className="absolute bottom-3 right-3 z-20 px-2.5 py-1 rounded-lg backdrop-blur-[14px] bg-slate-950/65 border border-[#FFD000]/45 text-white text-[11px] font-semibold tabular-nums shadow-sm">
                      {activeImageIdx + 1} / {productImages.length}
                    </span>
                  </>
                )}
              </div>

              {productImages.length > 1 && (
                <div className="flex items-center gap-2.5 overflow-x-auto pt-3 pb-0.5">
                  {productImages.map((img, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveImageIdx(idx)}
                      className={`w-16 h-14 rounded-xl overflow-hidden border-2 transition shrink-0 cursor-pointer ${
                        activeImageIdx === idx
                          ? 'border-[#E60000] ring-2 ring-[#FFD000]/65 shadow-sm'
                          : 'border-white/60 dark:border-white/15 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <WatermarkedImage
                        src={getOptimizedImageUrl(img, 200)}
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
            </div>

            {/* Core Info Card: Title, Price, Location & Date, Common Specs, Description & Collapsible Modern Info */}
            <div className="mbd-glass-card rounded-2xl p-5 sm:p-7 space-y-6">
              {/* 1. Title & Price */}
              <div className="space-y-2" data-testid="product-name-and-price">
                <h1 className="text-xl sm:text-2xl font-bold text-[#1A1A1A] dark:text-slate-100 leading-snug text-balance">
                  {language === 'bn' && selectedProduct.titleBn ? selectedProduct.titleBn : selectedProduct.title}
                </h1>
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="text-2xl sm:text-3xl font-extrabold text-[#E60000] dark:text-[#FFD000] tabular-nums">
                    ৳{selectedProduct.price.toLocaleString()}
                  </span>
                  {selectedProduct.originalPrice && (
                    <span className="text-sm text-slate-500 dark:text-slate-400 line-through tabular-nums">
                      ৳{selectedProduct.originalPrice.toLocaleString()}
                    </span>
                  )}
                  {selectedProduct.isNegotiable && (
                    <span className="mbd-glass-badge px-2.5 py-0.5 rounded-full text-xs font-semibold text-[#1A1A1A] dark:text-[#FFD000]">
                      · {language === 'bn' ? 'আলোচনা সাপেক্ষ' : 'Negotiable'}
                    </span>
                  )}
                </div>
              </div>

              {/* 2. Clean 1-line Location & Posted Date */}
              <div
                className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-[#1A1A1A]/75 dark:text-slate-300 pb-5 border-b border-slate-900/10 dark:border-white/10"
                data-testid="product-location-and-date"
              >
                <span>
                  {language === 'bn' ? 'পোস্ট করা হয়েছে' : 'Posted'}: {formatPostedAt(selectedProduct.postedAt, language)}
                </span>
                {locationSummary && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-[#1A1A1A] dark:text-slate-100 font-medium">
                      <MapPin className="w-3.5 h-3.5 text-[#E60000] dark:text-[#FFD000] shrink-0" />
                      <span>{locationSummary}</span>
                    </span>
                  </>
                )}
              </div>

              {/* Specifications Table */}
              {/* Common & simple essentials shown upfront */}
              <div className="space-y-3">
                <h2 className="text-sm font-bold text-[#1A1A1A] dark:text-slate-100">
                  {language === 'bn' ? 'মূল তথ্য' : 'Key Details'}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5 text-sm">
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-900/8 dark:border-white/10">
                    <span className="text-[#1A1A1A]/70 dark:text-slate-300">{language === 'bn' ? 'কন্ডিশন' : 'Condition'}</span>
                    <span className="font-semibold text-[#1A1A1A] dark:text-slate-100">
                      {formatConditionLabel(selectedProduct.condition, language)}
                    </span>
                  </div>
                  {selectedProduct.brand && (
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-900/8 dark:border-white/10">
                      <span className="text-[#1A1A1A]/70 dark:text-slate-300">{language === 'bn' ? 'ব্র্যান্ড' : 'Brand'}</span>
                      <span className="font-semibold text-[#1A1A1A] dark:text-slate-100">{selectedProduct.brand}</span>
                    </div>
                  )}
                  {modelValue && (
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-900/8 dark:border-white/10">
                      <span className="text-[#1A1A1A]/70 dark:text-slate-300">{language === 'bn' ? 'মডেল' : 'Model'}</span>
                      <span className="font-semibold text-[#1A1A1A] dark:text-slate-100">{modelValue}</span>
                    </div>
                  )}
                  {selectedProduct.warranty && (
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-900/8 dark:border-white/10">
                      <span className="text-[#1A1A1A]/70 dark:text-slate-300">{language === 'bn' ? 'ওয়ারেন্টি' : 'Warranty'}</span>
                      <span className="font-semibold text-[#E60000] dark:text-[#FFD000]">{selectedProduct.warranty}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Description Text */}
              <div className="pt-2 space-y-2.5">
                <h2 className="text-sm font-bold text-[#1A1A1A] dark:text-slate-100">
                  {language === 'bn' ? 'বিবরণ' : 'Description'}
                </h2>
                <p className="text-sm sm:text-[15px] text-[#1A1A1A]/90 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                  {language === 'bn' && selectedProduct.descriptionBn
                    ? selectedProduct.descriptionBn
                    : selectedProduct.description}
                </p>
              </div>

              {/* Collapsible Optional / Modern Details (Hidden by default; Click to View) */}
              <div className="pt-4 border-t border-slate-900/10 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowMoreDetails(prev => !prev)}
                  className="mbd-glass-subcard w-full py-2.5 px-4 rounded-xl hover:border-[#E60000]/45 text-xs sm:text-sm font-semibold text-[#1A1A1A] dark:text-slate-100 flex items-center justify-between gap-2 transition cursor-pointer"
                >
                  <span>
                    {showMoreDetails
                      ? (language === 'bn' ? 'অতিরিক্ত তথ্য লুকান' : 'Hide extra details & Q&A')
                      : (language === 'bn'
                          ? 'বিস্তারিত স্পেসিফিকেশন, ফিচার ও প্রশ্নোত্তর দেখুন'
                          : 'View full specifications, features & Q&A')}
                  </span>
                  {showMoreDetails ? <ChevronUp className="w-4 h-4 text-[#E60000] dark:text-[#FFD000]" /> : <ChevronDown className="w-4 h-4 text-[#E60000] dark:text-[#FFD000]" />}
                </button>

                {showMoreDetails && (
                  <div className="mt-5 space-y-6 animate-in fade-in duration-200">
                    {/* Additional Technical Specs */}
                    {extraSpecEntries.length > 0 && (
                      <div className="space-y-2.5">
                        <h3 className="text-xs font-bold text-[#1A1A1A]/75 dark:text-slate-300">
                          {language === 'bn' ? 'বিস্তারিত স্পেসিফিকেশন' : 'Technical Specifications'}
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs sm:text-sm">
                          {extraSpecEntries.map(([key, val], i) => (
                            <div key={i} className="flex items-center justify-between py-1.5 border-b border-slate-900/8 dark:border-white/10">
                              <span className="text-[#1A1A1A]/70 dark:text-slate-300">{key}</span>
                              <span className="font-semibold text-[#1A1A1A] dark:text-slate-100">{val}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Features & Highlights */}
                    {selectedProduct.features && selectedProduct.features.length > 0 && (
                      <div className="space-y-2.5">
                        <h3 className="text-xs font-bold text-[#1A1A1A]/75 dark:text-slate-300">
                          {language === 'bn' ? 'বিশেষ সুবিধাসমূহ' : 'Highlights & Features'}
                        </h3>
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm text-[#1A1A1A]/90 dark:text-slate-200">
                          {selectedProduct.features.map((feat, idx) => (
                            <li key={idx} className="flex items-center gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#E60000] dark:text-[#FFD000] shrink-0" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Quiet Stats, Reactions & Tools */}
                    <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-y border-slate-900/10 dark:border-white/10 text-xs text-[#1A1A1A]/70 dark:text-slate-300">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{formatPostDateTime(selectedProduct.postedAt, language)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{selectedProduct.views || 1} {language === 'bn' ? 'বার দেখা হয়েছে' : 'views'}</span>
                      </div>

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
                          <span>{language === 'bn' ? 'তুলনা' : 'Compare'}</span>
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

                    {/* Questions & Answers */}
                    <div className="space-y-3">
                      <h3 className="text-xs font-bold text-[#1A1A1A]/75 dark:text-slate-300">
                        {language === 'bn' ? 'প্রশ্ন ও উত্তর (Q&A)' : 'Questions & Answers'}
                      </h3>

                      {selectedProduct.questions && selectedProduct.questions.length > 0 ? (
                        <div className="space-y-2.5">
                          {selectedProduct.questions.map(q => (
                            <div key={q.id} className="mbd-glass-subcard p-3 rounded-xl text-xs space-y-1">
                              <p className="font-semibold text-[#1A1A1A] dark:text-slate-100">{q.question}</p>
                              <p className="text-slate-500 dark:text-slate-400 text-[11px]">{q.askedBy} · {q.askedDate}</p>
                              {q.answer && (
                                <p className="mt-1.5 text-[#E60000] dark:text-[#FFD000] font-medium">
                                  {language === 'bn' ? 'উত্তর: ' : 'Reply: '}{q.answer}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {language === 'bn' ? 'এখনো কোনো প্রশ্ন করা হয়নি।' : 'No questions yet.'}
                        </p>
                      )}

                      <form onSubmit={handleAskQuestion} className="flex gap-2">
                        <input
                          type="text"
                          value={newQuestionInput}
                          onChange={e => setNewQuestionInput(e.target.value)}
                          placeholder={
                            language === 'bn'
                              ? 'বিক্রেতাকে কিছু জিজ্ঞাসা করুন...'
                              : 'Ask the seller a question...'
                          }
                          className="mbd-glass-subcard flex-1 px-3 py-2 text-[#1A1A1A] dark:text-slate-100 rounded-xl text-xs focus:outline-none focus:border-[#E60000] dark:focus:border-[#FFD000] placeholder-slate-500 dark:placeholder-slate-400"
                        />
                        <button
                          type="submit"
                          className="mbd-btn-crimson font-semibold text-xs px-4 py-2 rounded-xl transition cursor-pointer"
                        >
                          {language === 'bn' ? 'পাঠান' : 'Ask'}
                        </button>
                      </form>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Seller Information FIRST, Call & Chat Options SECOND */}
          <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-20">
            {/* Seller Info Card */}
            <div
              className="mbd-glass-card rounded-2xl p-5 space-y-4"
              data-testid="seller-info-section"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#1A1A1A]/70 dark:text-slate-300">
                  {language === 'bn' ? 'বিক্রেতা' : 'For sale by'}
                </span>
                <button
                  type="button"
                  onClick={() => toggleFollowSeller(selectedProduct.seller.id)}
                  className={`mbd-glass-badge px-2.5 py-0.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                    isFollowingSeller
                      ? 'text-[#E60000] dark:text-[#FFD000] border-[#E60000]/40 dark:border-[#FFD000]/45'
                      : 'text-[#1A1A1A] dark:text-slate-200 hover:border-[#E60000]/45'
                  }`}
                >
                  {isFollowingSeller
                    ? (language === 'bn' ? '✓ ফলো করা হচ্ছে' : '✓ Following')
                    : (language === 'bn' ? '+ ফলো করুন' : '+ Follow')}
                </button>
              </div>

              <div className="flex items-center gap-3">
                <img
                  src={selectedProduct.seller.avatar}
                  alt={selectedProduct.seller.name}
                  className="w-12 h-12 rounded-full object-cover border-2 border-[#FFD000]/75 dark:border-[#E60000]/65 shrink-0 shadow-xs"
                  referrerPolicy="no-referrer"
                />
                <div className="min-w-0">
                  <h3 className="font-bold text-[#1A1A1A] dark:text-slate-100 text-sm sm:text-base flex items-center gap-1.5">
                    <span className="truncate">{selectedProduct.seller.name}</span>
                    {selectedProduct.seller.isVerified && (
                      <CheckCircle2
                        className="w-4 h-4 text-[#E60000] dark:text-[#FFD000] shrink-0"
                        aria-label="Verified Seller"
                      />
                    )}
                  </h3>
                  <p className="text-xs text-[#1A1A1A]/70 dark:text-slate-300 mt-0.5 flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-[#FFD000] font-semibold">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                      {selectedProduct.seller.rating}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {language === 'bn' ? 'সদস্য' : 'Member'} {selectedProduct.seller.memberSince}
                    </span>
                  </p>
                </div>
              </div>
            </div>

            {/* Contact Options Card */}
            <div
              className="mbd-glass-card rounded-2xl p-5 space-y-2.5"
              data-testid="contact-options-section"
            >
              {!isPhoneVisibleToBuyers(selectedProduct) ? (
                <div className="space-y-2">
                  <div className="mbd-glass-subcard w-full text-[#1A1A1A] dark:text-slate-200 font-medium py-2.5 px-3.5 rounded-xl flex items-center justify-center gap-2 text-xs">
                    <EyeOff className="w-4 h-4 text-[#E60000] dark:text-[#FFD000] shrink-0" />
                    <span>
                      {language === 'bn'
                        ? 'ফোন নম্বর গোপন রাখা হয়েছে · চ্যাটে কথা বলুন'
                        : 'Phone hidden · Use Chat below'}
                    </span>
                  </div>

                  {(isOwner || isAdmin) && selectedProduct.seller?.phone && (
                    <div className="mbd-glass-subcard p-2.5 border-dashed border-[#E60000]/35 dark:border-[#FFD000]/35 rounded-xl flex items-center justify-between text-xs">
                      <span className="font-mono text-[#1A1A1A] dark:text-slate-200">
                        {formatPhoneDisplay(selectedProduct.seller.phone)}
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
                          {language === 'bn' ? 'নম্বর চালু করুন' : 'Show'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  {!showPhone ? (
                    <button
                      type="button"
                      onClick={handleRevealPhone}
                      className="mbd-btn-crimson w-full min-h-[44px] font-semibold py-2.5 px-4 rounded-xl transition flex items-center justify-center gap-2 text-sm cursor-pointer"
                    >
                      <Phone className="w-4 h-4" />
                      <span className="tabular-nums">
                        {language === 'bn'
                          ? `ফোন নম্বর দেখুন (${maskPhoneNumber(selectedProduct.seller?.phone)})`
                          : `Call (${maskPhoneNumber(selectedProduct.seller?.phone)})`}
                      </span>
                    </button>
                  ) : (
                    <div className="space-y-1.5">
                      <a
                        href={`tel:${(selectedProduct.seller?.phone || '').replace(/[^\d+]/g, '')}`}
                        className="mbd-btn-crimson w-full min-h-[44px] font-bold py-2.5 px-4 rounded-xl transition flex items-center justify-center gap-2 text-sm cursor-pointer"
                      >
                        <Phone className="w-4 h-4" />
                        <span className="tabular-nums">
                          {formatPhoneDisplay(selectedProduct.seller?.phone || '')}
                        </span>
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedProduct.seller?.phone) {
                            navigator.clipboard.writeText(selectedProduct.seller.phone);
                            setInlineFeedback({
                              type: 'success',
                              text: language === 'bn' ? 'ফোন নম্বর কপি করা হয়েছে' : 'Phone number copied!'
                            });
                          }
                        }}
                        className="w-full py-1 text-[11px] text-[#1A1A1A]/75 dark:text-slate-300 hover:text-[#E60000] dark:hover:text-[#FFD000] flex items-center justify-center gap-1 font-medium cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{language === 'bn' ? 'নম্বর কপি করুন' : 'Copy number'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Chat with Seller */}
              <button
                type="button"
                onClick={handleStartChat}
                className="w-full min-h-[44px] backdrop-blur-[14px] bg-slate-900/90 dark:bg-white/12 hover:bg-slate-900 dark:hover:bg-white/18 border border-white/25 dark:border-[#E60000]/35 text-white font-semibold py-2.5 px-4 rounded-xl shadow-md transition flex items-center justify-center gap-2 text-sm cursor-pointer"
              >
                <MessageSquare className="w-4 h-4 text-[#FFD000]" />
                <span>{language === 'bn' ? 'সরাসরি চ্যাট করুন' : 'Chat with Seller'}</span>
              </button>

              {/* Make an Offer */}
              <button
                type="button"
                onClick={() => {
                  if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
                    openAuthModal('chat');
                    return;
                  }
                  setShowOfferModal(true);
                }}
                className="mbd-btn-amber w-full min-h-[40px] font-bold py-2 px-4 rounded-xl transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer"
              >
                <Tag className="w-4 h-4 text-[#B30000] shrink-0" />
                <span>{language === 'bn' ? 'দাম প্রস্তাব করুন' : 'Make an Offer'}</span>
              </button>
            </div>

            {/* Quiet Safety & Actions Footer */}
            <div className="mbd-glass-card rounded-2xl px-4 py-3.5 space-y-2.5 text-xs">
              <p className="text-[#1A1A1A]/85 dark:text-slate-200 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#E60000] dark:text-[#FFD000] shrink-0" />
                <span>
                  {language === 'bn'
                    ? 'পণ্য সরাসরি দেখে ও যাচাই করে মূল্য পরিশোধ করুন।'
                    : 'Inspect the item in person before paying.'}
                </span>
              </p>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-900/10 dark:border-white/10 text-[11px] font-medium text-[#1A1A1A]/75 dark:text-slate-300">
                <button
                  type="button"
                  onClick={() => setShowFullSafetyModal(true)}
                  className="hover:text-[#E60000] dark:hover:text-[#FFD000] cursor-pointer"
                >
                  {language === 'bn' ? 'নিরাপত্তা নির্দেশিকা' : 'Safety tips'}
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
                  {language === 'bn' ? 'রিভিউ দিন' : 'Rate seller'}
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
                  className="hover:text-[#E60000] dark:hover:text-red-400 cursor-pointer"
                >
                  {language === 'bn' ? 'রিপোর্ট' : 'Report ad'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Similar Products – Strictly at the bottom AFTER all product info, seller info, and contact sections */}
        {similarProducts.length > 0 && (
          <section
            data-testid="similar-products-section"
            className="mt-8 pt-6 border-t border-slate-900/10 dark:border-white/10"
          >
            <div className="flex items-baseline justify-between mb-4">
              <h2 className="text-base sm:text-lg font-bold text-[#1A1A1A] dark:text-slate-100">
                {language === 'bn' ? 'অনুরূপ বিজ্ঞাপন' : 'Similar Ads'}
              </h2>
              <span className="mbd-glass-badge px-2.5 py-0.5 rounded-full text-xs tabular-nums">
                {similarProducts.length} {language === 'bn' ? 'টি' : 'items'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {similarProducts.map((item) => {
                const itemImg =
                  (Array.isArray(item.images) && item.images.find(img => typeof img === 'string' && img.trim() !== '')) ||
                  getSecondLevelImageUrl(item.category, item.subCategory || '', item.secondLevelCategory || '', item.model || item.title) ||
                  getSubcategoryImageUrl(item.category, item.subCategory || '') ||
                  getCategoryImageUrl(item.category);
                const itemTitle = language === 'bn' && item.titleBn ? item.titleBn : item.title;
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
                    className="mbd-glass-card group text-left rounded-2xl overflow-hidden hover:border-[#E60000]/50 dark:hover:border-[#FFD000]/50 transition flex flex-col cursor-pointer"
                  >
                    <div className="relative aspect-[4/3] w-full bg-white/40 dark:bg-slate-800/60 overflow-hidden">
                      <WatermarkedImage
                        src={getOptimizedImageUrl(itemImg, 400)}
                        alt={itemTitle}
                        loading="lazy"
                        watermarkSize="sm"
                        imgClassName="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        className="w-full h-full"
                      />
                    </div>

                    <div className="p-3 flex flex-col flex-1 justify-between gap-2">
                      <h3 className="text-xs sm:text-sm font-semibold text-[#1A1A1A] dark:text-slate-100 line-clamp-2 group-hover:text-[#E60000] dark:group-hover:text-[#FFD000] transition">
                        {itemTitle}
                      </h3>

                      <div className="space-y-0.5">
                        <p className="text-sm font-bold text-[#E60000] dark:text-[#FFD000] tabular-nums">
                          ৳{Number(item.price || 0).toLocaleString()}
                        </p>
                        {itemLoc && (
                          <p className="text-[11px] text-[#1A1A1A]/65 dark:text-slate-400 truncate">
                            {itemLoc}
                          </p>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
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
                  {language === 'bn' ? 'গ্রাহক লেনদেনে বিশেষ সতর্কতা ও নির্দেশিকা' : 'Special Customer Transaction Safety Guidelines'}
                </h2>
                <p className="text-xs text-[#E60000] dark:text-[#FFD000] font-semibold">
                  {language === 'bn' ? 'নিরাপদ ক্রয়-বিক্রয় নিশ্চিত করতে অনুগ্রহ করে নির্দেশনাবলী মেনে চলুন' : 'Follow these essential rules to prevent fraud'}
                </p>
              </div>
            </div>

            <div className="space-y-4 text-xs sm:text-sm text-[#1A1A1A] dark:text-slate-200">
              <div className="mbd-glass-subcard p-4 rounded-2xl border-[#E60000]/25 dark:border-[#E60000]/35 font-medium">
                <h4 className="font-bold text-[#E60000] dark:text-red-400 mb-1 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {language === 'bn' ? '১. অগ্রিম অর্থ প্রদান সম্পূর্ণ নিষিদ্ধ' : '1. No Advance Payments'}
                </h4>
                <p>
                  {language === 'bn'
                    ? 'কোনো অবস্থাতেই পণ্য হাতে পাওয়ার এবং পরীক্ষা করার আগে বিকাশ, নগদ, রকেট বা ব্যাংক অ্যাকাউন্টে ডেলিভারি চার্জ বা বুকিং মানি হিসেবে অগ্রিম টাকা পাঠাবেন না।'
                    : 'Do not transfer any booking money or delivery fee via Mobile Financial Services (bKash/Nagad) before physically inspecting the product.'}
                </p>
              </div>

              <div className="mbd-glass-subcard p-4 rounded-2xl border-[#FFD000]/40 dark:border-[#FFD000]/30 font-medium">
                <h4 className="font-bold text-amber-800 dark:text-[#FFD000] mb-1 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 shrink-0" />
                  {language === 'bn' ? '২. নিরাপদ জনবহুল স্থানে দেখা করা' : '2. Meet in Safe Public Locations'}
                </h4>
                <p>
                  {language === 'bn'
                    ? 'বিক্রেতা বা ক্রেতার সাথে নির্জন স্থান বা অচেনা বাসায় দেখা করবেন না। বড় শপিংমল, কফি শপ বা ব্যাংক এলাকার মতো পাবলিক প্লেসে দেখা করে লেনদেন করুন।'
                    : 'Always choose public places like shopping malls or bank centers. Avoid secluded areas.'}
                </p>
              </div>

              <div className="mbd-glass-subcard p-4 rounded-2xl border-[#E60000]/30 dark:border-[#E60000]/40 font-medium">
                <h4 className="font-bold text-[#E60000] dark:text-red-300 mb-1 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  {language === 'bn' ? '৩. শারীরিক পরিদর্শন ও টেকনিক্যাল চেকিং' : '3. Physical & Technical Verification'}
                </h4>
                <p>
                  {language === 'bn'
                    ? 'মোবাইল/ইলেকট্রনিক্স ক্রয়ের সময় IMEI ভেরিফাই করুন, ওয়াইফাই, সিম স্লট ও ক্যামেরা চেক করুন। বাইক/গাড়ির ক্ষেত্রে বিআরটিএ কাগজ ও মেমো যাচাই করুন।'
                    : 'Verify IMEI, camera, display, battery health for gadgets. Check BRTA registration papers for vehicles.'}
                </p>
              </div>

              <div className="mbd-glass-subcard p-4 rounded-2xl font-medium">
                <h4 className="font-bold text-[#1A1A1A] dark:text-[#FFD000] mb-1 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#E60000] dark:text-[#FFD000] shrink-0" />
                  {language === 'bn' ? '৪. ভুয়া এসএমএস ও ডিজিটাল ক্যাশ-ইন প্রতারণা সতর্কতা' : '4. Fake SMS & Fake Payment Receipt Warning'}
                </h4>
                <p>
                  {language === 'bn'
                    ? 'শুধুমাত্র মোবাইল নম্বরে আসা "You have received Tk..." মেসেজ দেখে পণ্য হস্তান্তর করবেন না। নিজস্ব বিকাশ/নগদ অ্যাপ বা *247# Dial করে ব্যালেন্স কনফার্ম করুন।'
                    : 'Never rely on incoming SMS. Always check your actual bKash/Nagad wallet balance via app or USSD code.'}
                </p>
              </div>

              <div className="mbd-glass-subcard p-4 rounded-2xl border-2 border-[#E60000]/35 dark:border-[#E60000]/45 font-medium">
                <h4 className="font-black text-[#E60000] dark:text-red-300 mb-1 flex items-center gap-1.5 text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {language === 'bn' ? '৫. প্ল্যাটফর্মের দায়ভার নিষ্কৃতি (MarketBD.Net Disclaimer)' : '5. Platform Liability Disclaimer'}
                </h4>
                <p className="font-bold text-[#1A1A1A] dark:text-slate-100">
                  {language === 'bn'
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
                {language === 'bn' ? 'আমি বুঝেছি ও সম্মত' : 'I Understand'}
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
              {language === 'bn' ? 'বিক্রেতাকে প্রাইস অফার করুন' : 'Make a Price Offer'}
            </h3>
            <p className="text-xs text-[#1A1A1A]/70 dark:text-slate-300 mb-4">
              {language === 'bn' ? 'আস্কিং প্রাইস:' : 'Asking price:'}{' '}
              <strong className="text-[#E60000] dark:text-[#FFD000]">৳{selectedProduct.price.toLocaleString()}</strong>
            </p>
            <form onSubmit={handleSendOffer} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#1A1A1A] dark:text-slate-200 mb-1">
                  {language === 'bn' ? 'আপনার অফার প্রাইস (টাকায়)' : 'Your Offer Amount (BDT)'}
                </label>
                <input
                  type="number"
                  value={offerPriceInput}
                  onChange={e => setOfferPriceInput(e.target.value)}
                  placeholder="e.g. 120000"
                  className="mbd-glass-subcard w-full px-4 py-3 rounded-xl text-lg font-bold text-[#E60000] dark:text-[#FFD000] focus:outline-none focus:border-[#E60000] dark:focus:border-[#FFD000]"
                  required
                />
              </div>
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowOfferModal(false)}
                  className="mbd-glass-subcard px-4 py-2 text-[#1A1A1A] dark:text-slate-200 rounded-xl text-xs font-bold hover:border-[#E60000]/40 cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="mbd-btn-crimson px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                >
                  {language === 'bn' ? 'অফার পাঠান' : 'Send Offer'}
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
                  {language === 'bn' ? 'বিজ্ঞাপন বা ব্যবহারকারী রিপোর্ট করুন' : 'Report Abuse / Scam'}
                </h3>
                <p className="text-xs text-[#1A1A1A]/70 dark:text-slate-300">
                  {language === 'bn' ? 'আপত্তিকর আচরণ বা ভুয়া বিজ্ঞাপনের জন্য এডমিনকে রিপোর্ট করুন' : 'Report inappropriate behavior or fraudulent ad to admin'}
                </p>
              </div>
            </div>

            <form onSubmit={handleReportSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#1A1A1A] dark:text-slate-200 mb-1">
                  {language === 'bn' ? 'রিপোর্টের বিষয় নির্বাচন করুন:' : 'Select Report Category:'}
                </label>
                <select
                  value={reportReason}
                  onChange={e => setReportReason(e.target.value)}
                  className="mbd-glass-subcard w-full p-2.5 rounded-xl text-xs font-semibold text-[#1A1A1A] dark:text-slate-100 focus:outline-none focus:border-[#E60000] dark:focus:border-[#FFD000]"
                >
                  <option value="Offensive Language or Behavior">
                    {language === 'bn' ? 'আপত্তিকর ভাষা / খারাপ আচরণ' : 'Offensive Language / Bad Behavior'}
                  </option>
                  <option value="Fake / Scam Ad">
                    {language === 'bn' ? 'ভুয়া বা প্রতারণামূলক বিজ্ঞাপন' : 'Fake / Scam Product'}
                  </option>
                  <option value="Misleading Price">
                    {language === 'bn' ? 'ভুল বা বিভ্রান্তিকর দাম' : 'Misleading Price'}
                  </option>
                  <option value="Prohibited Item">
                    {language === 'bn' ? 'নিষিদ্ধ বা অবৈধ পণ্য' : 'Prohibited / Illegal Item'}
                  </option>
                  <option value="Duplicate Ad">
                    {language === 'bn' ? 'একই বিজ্ঞাপনের পুনরাবৃত্তি' : 'Duplicate Ad'}
                  </option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-[#1A1A1A] dark:text-slate-200 mb-1">
                  {language === 'bn' ? 'বিস্তারিত তথ্য (ঐচ্ছিক):' : 'Additional Details (Optional):'}
                </label>
                <textarea
                  value={reportNotes}
                  onChange={e => setReportNotes(e.target.value)}
                  rows={3}
                  placeholder={
                    language === 'bn'
                      ? 'যেমন: ফোন বা চ্যাটে বাজে কথা বলেছে, অথবা পণ্যের ছবি ভুয়া...'
                      : 'e.g. Rude behavior on call/chat or misleading photos...'
                  }
                  className="mbd-glass-subcard w-full p-2.5 rounded-xl text-xs text-[#1A1A1A] dark:text-slate-100 focus:outline-none focus:border-[#E60000] dark:focus:border-[#FFD000] placeholder-slate-500 dark:placeholder-slate-400"
                ></textarea>
              </div>

              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowReportModal(false)}
                  className="mbd-glass-subcard px-4 py-2 text-[#1A1A1A] dark:text-slate-200 rounded-xl font-bold cursor-pointer hover:border-[#E60000]/40"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="mbd-btn-crimson px-5 py-2 rounded-xl font-bold cursor-pointer"
                >
                  {language === 'bn' ? 'এডমিনকে পাঠান' : 'Submit Report'}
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
                  {language === 'bn' ? 'বিক্রেতার সাথে লেনদেন রেটিং দিন' : 'Rate Seller Transaction'}
                </h3>
                <p className="text-xs text-[#1A1A1A]/70 dark:text-slate-300">
                  {selectedProduct.seller.name}
                </p>
              </div>
            </div>

            <form onSubmit={handleReviewSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#1A1A1A] dark:text-slate-200 mb-1.5">
                  {language === 'bn' ? 'রেটিং দিন (১ থেকে ৫ স্টার):' : 'Select Rating:'}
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
                  {language === 'bn' ? 'আপনার মন্তব্য বা অভিজ্ঞতা:' : 'Your Feedback:'}
                </label>
                <textarea
                  value={newReviewComment}
                  onChange={e => setNewReviewComment(e.target.value)}
                  rows={3}
                  required
                  placeholder={
                    language === 'bn'
                      ? 'যেমন: পন্য ভালো ছিল, সময়মতো পেয়েছি...'
                      : 'e.g. Item matched description, smooth transaction...'
                  }
                  className="mbd-glass-subcard w-full p-2.5 rounded-xl text-xs text-[#1A1A1A] dark:text-slate-100 focus:outline-none focus:border-[#E60000] dark:focus:border-[#FFD000] placeholder-slate-500 dark:placeholder-slate-400"
                ></textarea>
              </div>

              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowRatingModal(false)}
                  className="mbd-glass-subcard px-4 py-2 text-[#1A1A1A] dark:text-slate-200 rounded-xl font-bold cursor-pointer hover:border-[#E60000]/40"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="mbd-btn-crimson px-5 py-2 rounded-xl font-bold cursor-pointer"
                >
                  {language === 'bn' ? 'রিভিউ জমা দিন' : 'Submit Review'}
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
            <QrCode className="w-16 h-16 text-[#E60000] dark:text-[#FFD000] mx-auto mb-3" />
            <h3 className="font-bold text-[#1A1A1A] dark:text-white text-base mb-1">
              {language === 'bn' ? 'শেয়ার করতে কিউআর কোড স্ক্যান করুন' : 'Scan to View Product'}
            </h3>
            <p className="text-xs text-[#1A1A1A]/70 dark:text-slate-300 mb-4">
              {language === 'bn'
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
