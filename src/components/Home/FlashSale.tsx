import React, { useState, useEffect } from 'react';
import { useMarket } from '../../context/MarketContext';
import { getOptimizedImageUrl, getProductThumbnailCandidates } from '../../utils/imageUtils';
import { getSecondLevelImageUrl, getSubcategoryImageUrl, getCategoryImageUrl } from '../../utils/categoryImages';
import { isProductPublicActive } from '../../utils/productStatus';
import { WatermarkedImage } from '../Product/WatermarkedImage';
import { getAutoAdjustedShowcaseCardClass } from '../../utils/gridLayout';
import { Zap, Clock, RefreshCw } from 'lucide-react';

export const FlashSale: React.FC = () => {
  const { language, products, setSelectedProduct, setActiveTab } = useMarket();

  // Countdown timer state
  const [timeLeft, setTimeLeft] = useState({ hours: 5, minutes: 42, seconds: 19 });
  const [rotationOffset, setRotationOffset] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev.seconds > 0) return { ...prev, seconds: prev.seconds - 1 };
        if (prev.minutes > 0) return { ...prev, minutes: 59, seconds: 59 };
        if (prev.hours > 0) return { hours: prev.hours - 1, minutes: 59, seconds: 59 };
        return { hours: 12, minutes: 0, seconds: 0 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Filter flash sale products (or products with discount / special price)
  let flashProducts = products.filter(p => (p.isFlashSale || (p.originalPrice && p.originalPrice > p.price)) && isProductPublicActive(p));
  if (flashProducts.length < 6) {
    const otherActive = products.filter(p => isProductPublicActive(p) && !flashProducts.some(fp => fp.id === p.id));
    flashProducts = [...flashProducts, ...otherActive];
  }

  // Responsive auto-adjust showcase: 6 on mobile/sm (2x3 / 3x2), 4 on md, 5 on desktop lg (zero empty slots)
  const displayedProducts = flashProducts.slice(0, 6);

  return (
    <section className="bg-slate-900 border-2 border-pink-500 rounded-2xl p-3 sm:p-4 text-white shadow-xl relative overflow-hidden">
      {/* Decorative bg glow */}
      <div className="absolute -right-10 -bottom-10 w-48 h-48 bg-pink-600/10 rounded-full blur-2xl pointer-events-none" />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-4 relative z-10">
        <div className="flex items-center gap-2.5">
          <div className="p-2 sm:p-2.5 bg-pink-600 text-white rounded-xl shadow-md shrink-0">
            <Zap className="w-4 h-4 sm:w-5 sm:h-5 fill-white animate-pulse" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black tracking-tight flex items-center gap-2 text-white">
              <span>{language === 'bn' ? 'ফ্ল্যাশ সেল ও হট ডিল' : 'Flash Deals'}</span>
            </h2>
            <p className="text-[10px] sm:text-xs text-slate-400">
              {language === 'bn' ? 'প্রতিদিন বিশেষ ছাড়ের প্রিমিয়াম হট ডিল' : 'Top hot discount deals'}
            </p>
          </div>
        </div>

        {/* Countdown Timer */}
        <div className="flex items-center gap-1.5 bg-slate-800/90 backdrop-blur-md px-2.5 py-1 rounded-xl border border-slate-700 shrink-0 self-start sm:self-auto text-[11px]">
          <Clock className="w-3.5 h-3.5 text-pink-400" />
          <span className="font-bold text-slate-300">
            {language === 'bn' ? 'বাকি:' : 'Ends:'}
          </span>
          <div className="flex items-center gap-1 font-mono font-bold text-xs">
            <span className="bg-pink-600 text-white px-1.5 py-0.5 rounded">
              {String(timeLeft.hours).padStart(2, '0')}
            </span>
            <span className="text-slate-400">:</span>
            <span className="bg-pink-600 text-white px-1.5 py-0.5 rounded">
              {String(timeLeft.minutes).padStart(2, '0')}
            </span>
            <span className="text-slate-400">:</span>
            <span className="bg-pink-600 text-white px-1.5 py-0.5 rounded">
              {String(timeLeft.seconds).padStart(2, '0')}
            </span>
          </div>
        </div>
      </div>

      {/* Product Cards Grid: Responsive auto-adjusted (6 on Android/sm, 4 on md, 5 on lg — 0 gaps) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3 relative z-10">
        {displayedProducts.map((prod, idx) => {
          if (!prod) return null;
          const discountPercent = prod.originalPrice && prod.originalPrice > prod.price
            ? Math.round(((prod.originalPrice - prod.price) / prod.originalPrice) * 100)
            : 15;

          const localSubImg = getSubcategoryImageUrl(prod.category, prod.subCategory || '');
          const localCatImg = getCategoryImageUrl(prod.category);
          const categoryFallback =
            localSubImg ||
            localCatImg ||
            '/assets/catalog/sub_combo_miscellaneous.jpg';
          const thumbCandidates = getProductThumbnailCandidates(prod, [
            localSubImg,
            localCatImg,
            '/assets/catalog/sub_combo_miscellaneous.jpg',
          ]);
          const prodImg = thumbCandidates[0];
          const prodFallbacks = thumbCandidates.slice(1);

          const prodPrice = typeof prod.price === 'number' ? prod.price.toLocaleString() : (prod.price || '0');
          const visibilitySpanClass = getAutoAdjustedShowcaseCardClass(idx, displayedProducts.length);

          return (
            <div
              key={prod.id}
              onClick={() => {
                setSelectedProduct(prod);
                setActiveTab('product-details');
              }}
              className={`bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl p-2 border border-pink-500/80 shadow-xs hover:shadow-md transition cursor-pointer group flex-col justify-between relative overflow-hidden active:scale-95 ${visibilitySpanClass}`}
            >
              {/* Discount Tag */}
              <div className="absolute top-1.5 left-1.5 z-10 bg-red-600 text-white font-extrabold text-[9px] px-1.5 py-0.5 rounded shadow-2xs">
                -{discountPercent}%
              </div>

              {/* Image */}
              <div className="w-full h-24 sm:h-28 rounded-lg overflow-hidden mb-1.5 bg-slate-100 dark:bg-slate-900 relative">
                <WatermarkedImage
                  src={getOptimizedImageUrl(prodImg, 300)}
                  fallbackSrc={getOptimizedImageUrl(prodFallbacks[0] || categoryFallback, 300)}
                  fallbackSrcs={prodFallbacks.map(u => getOptimizedImageUrl(u, 300))}
                  alt={prod.title || 'Product'}
                  loading={idx < 3 ? 'eager' : 'lazy'}
                  watermarkSize="sm"
                  imgClassName="w-full h-full object-cover group-hover:scale-105 transition duration-300 bg-slate-200 dark:bg-slate-800"
                  className="w-full h-full"
                />
              </div>

              {/* Content Box */}
              <div className="bg-slate-50 dark:bg-slate-900/90 rounded-lg p-1.5 border border-slate-200 dark:border-slate-700 space-y-1 text-[10px]">
                {/* 1. Name */}
                <div className="grid grid-cols-[48px_1fr] items-center gap-1 border-b border-slate-200 dark:border-slate-700 pb-0.5">
                  <span className="text-sky-600 dark:text-sky-400 font-black text-[9px]">
                    {language === 'bn' ? 'পণ্য' : 'Name'}
                  </span>
                  <span className="text-amber-600 dark:text-amber-400 font-black text-left truncate text-[10px]">
                    {language === 'bn' && prod.titleBn ? prod.titleBn : (prod.title || 'Product')}
                  </span>
                </div>

                {/* 2. Price */}
                <div className="grid grid-cols-[48px_1fr] items-center gap-1 border-b border-slate-200 dark:border-slate-700 pb-0.5">
                  <span className="text-sky-600 dark:text-sky-400 font-black text-[9px]">
                    {language === 'bn' ? 'দাম' : 'Price'}
                  </span>
                  <span className="text-amber-600 dark:text-amber-400 font-black text-left text-[10px] truncate">
                    ৳{prodPrice}
                  </span>
                </div>

                {/* 3. Location */}
                <div className="grid grid-cols-[48px_1fr] items-center gap-1">
                  <span className="text-sky-600 dark:text-sky-400 font-black text-[9px]">
                    {language === 'bn' ? 'স্থান' : 'Location'}
                  </span>
                  <span className="text-amber-600 dark:text-amber-400 font-black text-left text-[9px] truncate">
                    {prod.location.thana || prod.location.district || prod.location.division}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
