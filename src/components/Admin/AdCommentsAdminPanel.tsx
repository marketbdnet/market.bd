import React, { useEffect, useMemo, useState } from 'react';
import { useMarket } from '../../context/MarketContext';
import {
  Eye,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  Trash2,
  User,
  ExternalLink,
} from 'lucide-react';

export const AdCommentsAdminPanel: React.FC = () => {
  const {
    language,
    products,
    adminAdComments,
    fetchAdminAdComments,
    deleteAdminAdComment,
    setSelectedProduct,
    setActiveTab,
  } = useMarket();

  const bn = language === 'bn';
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const loadComments = async () => {
    setIsLoading(true);
    await fetchAdminAdComments().catch(() => []);
    setIsLoading(false);
  };

  useEffect(() => {
    void loadComments();
  }, []);

  const productById = useMemo(() => {
    const map = new Map<string, (typeof products)[number]>();
    products.forEach(p => {
      if (p?.id) map.set(p.id, p);
    });
    return map;
  }, [products]);

  const filteredComments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return adminAdComments;
    return adminAdComments.filter(c => {
      const ad = productById.get(c.productId);
      const adTitle = String(ad?.titleBn || ad?.title || c.productTitle || '').toLowerCase();
      return (
        adTitle.includes(q) ||
        String(c.productId || '').toLowerCase().includes(q) ||
        String(c.authorName || '').toLowerCase().includes(q) ||
        String(c.authorPhone || '').toLowerCase().includes(q) ||
        String(c.authorEmail || '').toLowerCase().includes(q) ||
        String(c.text || '').toLowerCase().includes(q)
      );
    });
  }, [adminAdComments, searchQuery, productById]);

  const uniqueAdsCount = useMemo(() => {
    return new Set(adminAdComments.map(c => c.productId).filter(Boolean)).size;
  }, [adminAdComments]);

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Header Glass Banner */}
      <div className="mbd-admin-welcome-glass text-white rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-sky-400/30 shadow-xl">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider">
              <Lock className="w-3 h-3" />
              {bn ? 'শুধু এডমিন অ্যাক্সেস' : 'Admin-Only Private Feed'}
            </span>
            <h2 className="text-lg sm:text-xl font-black">
              {bn ? 'বিজ্ঞাপনে গ্রাহকের গোপন মন্তব্যসমূহ' : 'Private Customer Ad Comments'}
            </h2>
          </div>
          <p className="text-xs text-slate-200 max-w-2xl leading-relaxed">
            {bn
              ? 'যেকোনো বিজ্ঞাপনে গ্রাহকদের পাঠানো সব মন্তব্য শুধুমাত্র এখানে এবং এডমিন প্রিভিউতে দেখা যাবে। সাধারণ গ্রাহকরা কেবল মোট মন্তব্যের সংখ্যা ও ভিউ সংখ্যা দেখতে পান।'
              : 'All customer comments submitted on listings are strictly isolated here for Admin review. Public shoppers only see the aggregate comment count and view count.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="px-3.5 py-2 rounded-2xl bg-black/35 border border-white/20 text-xs font-bold flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-sky-300" />
            <span>
              {bn ? `মোট মন্তব্য: ${adminAdComments.length}` : `Comments: ${adminAdComments.length}`}
            </span>
            <span className="text-white/40">|</span>
            <span>
              {bn ? `বিজ্ঞাপন: ${uniqueAdsCount}` : `Ads: ${uniqueAdsCount}`}
            </span>
          </div>

          <button
            type="button"
            onClick={() => void loadComments()}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{bn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="mbd-admin-surface rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={
              bn
                ? 'বিজ্ঞাপনের নাম, গ্রাহকের নাম, ফোন বা মন্তব্য দিয়ে খুঁজুন...'
                : 'Search by ad title, customer name, phone, or comment...'
            }
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-white/70 dark:border-sky-300/20 bg-white/75 dark:bg-slate-900/65 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-red-500"
          />
        </div>
        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0">
          {bn ? `দেখানো হচ্ছে: ${filteredComments.length}টি` : `Showing ${filteredComments.length}`}
        </span>
      </div>

      {/* Comments List */}
      {filteredComments.length === 0 ? (
        <div className="mbd-admin-surface rounded-3xl p-10 text-center space-y-2">
          <MessageSquare className="w-8 h-8 mx-auto text-slate-400" />
          <p className="text-sm font-black text-slate-800 dark:text-white">
            {bn ? 'কোনো গ্রাহকের মন্তব্য পাওয়া যায়নি' : 'No customer ad comments found'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {bn
              ? 'কোনো গ্রাহক বিজ্ঞাপনে মন্তব্য করলে তা এখানে নিরাপদভাবে সংরক্ষিত হবে।'
              : 'Private comments posted on product pages will appear here securely for Admin review.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredComments.map(comment => {
            const matchedProduct = productById.get(comment.productId);
            const adTitle =
              (bn ? matchedProduct?.titleBn : matchedProduct?.title) ||
              matchedProduct?.title ||
              comment.productTitle ||
              comment.productId;

            return (
              <div
                key={comment.id}
                className="mbd-admin-surface rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-start justify-between gap-4"
              >
                <div className="space-y-2.5 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-black text-slate-900 dark:text-white truncate max-w-md">
                      {adTitle}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      ID: {comment.productId}
                    </span>
                    {matchedProduct && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-pink-600 dark:text-pink-400">
                        <Eye className="w-3 h-3" />
                        {(matchedProduct.views || 0).toLocaleString()} {bn ? 'ভিউ' : 'views'}
                      </span>
                    )}
                  </div>

                  <div className="mbd-glass-subcard p-3 rounded-xl text-xs sm:text-sm text-slate-800 dark:text-slate-100 whitespace-pre-line">
                    "{comment.text}"
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1 font-bold">
                      <User className="w-3.5 h-3.5 text-sky-500" />
                      {comment.authorName}
                    </span>
                    {comment.authorPhone && (
                      <span className="font-mono">{comment.authorPhone}</span>
                    )}
                    {comment.authorEmail && <span>{comment.authorEmail}</span>}
                    <span className="text-slate-400">
                      • {new Date(comment.createdAt).toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {matchedProduct && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProduct(matchedProduct);
                        setActiveTab('product-details');
                      }}
                      className="px-3 py-2 rounded-xl mbd-glass-subcard hover:border-sky-400/60 text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-sky-500" />
                      <span>{bn ? 'বিজ্ঞাপন দেখুন' : 'Inspect Ad'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      void deleteAdminAdComment(comment.id);
                    }}
                    className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{bn ? 'মুছুন' : 'Delete'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
