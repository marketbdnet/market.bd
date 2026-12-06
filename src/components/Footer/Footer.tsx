import React from 'react';
import { useMarket } from '../../context/MarketContext';
import { OFFICIAL_SLOGAN } from '../../constants/branding';
import { ShieldCheck, Phone, Mail, MapPin, Smartphone, Award, HeartHandshake, Download } from 'lucide-react';
import { PaymentPartnersWidget, PartnershipBadgeLogo } from '../Common/BrandLogos';
import officialMarketLogoImg from '../../assets/images/marketbd_official_logo.jpg';
import { isEffectiveAdmin } from '../../utils/authOwnership';

export const Footer: React.FC = () => {
  const { language, setFilters, setActiveTab, customLogoUrl, userRole, currentUser, isLoggedIn, systemNotice, openInstallAppModal } = useMarket();
  const isAdmin = isEffectiveAdmin(isLoggedIn, currentUser, userRole);

  return (
    <footer className="bg-slate-900 text-slate-300 pt-12 pb-6 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4">
        {/* Trust Badges Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6 pb-10 border-b border-slate-800 text-center sm:text-left">
          <div className="flex items-start gap-3">
            <div className="p-3 bg-slate-800 text-sky-400 rounded-xl border border-slate-700">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">
                {language === 'bn' ? '১০০% ভেরিফাইড বিক্রেতা' : '100% Verified Sellers'}
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                {language === 'bn' ? 'নিরাপদ লেনদেন ও সেফটি নিশ্চিতকরণ' : 'Safe trade with identity verification'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="p-3 bg-slate-800 text-sky-400 rounded-xl border border-slate-700">
              <Smartphone className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">
                {language === 'bn' ? 'সহজ লাইভ চ্যাট ও অফার' : 'Live Chat & Instant Offer'}
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                {language === 'bn' ? 'বিক্রেতার সাথে সরাসরি দামাদামি করুন' : 'Bargain & chat directly with seller'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="p-3 bg-slate-800 text-sky-400 rounded-xl border border-slate-700">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">
                {language === 'bn' ? 'প্রিমিয়াম এড প্রমোশন' : 'Premium Boost Options'}
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                {language === 'bn' ? 'জরুরি বিক্রি করতে ফিচার্ড ট্যাগ ব্যবহার করুন' : 'Sell 5x faster with Urgent & Featured ads'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="p-3 bg-slate-800 text-sky-400 rounded-xl border border-slate-700">
              <HeartHandshake className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">
                {language === 'bn' ? 'সারা বাংলাদেশে ক্যাশ অন ডেলিভারি' : 'Cash On Delivery Across BD'}
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                {language === 'bn' ? '৬৪টি জেলাতেই হোম ডেলিভারির সুবিধা' : 'Available in all 64 districts'}
              </p>
            </div>
          </div>
        </div>

        {/* Navigation Links Columns */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-8 py-10">
          {/* Brand Col */}
          <div className="col-span-2">
            <div className="flex items-center gap-2.5 mb-3">
              <div className="h-11 w-11 sm:h-13 sm:w-13 aspect-square relative flex items-center justify-center shrink-0 overflow-hidden rounded-full bg-black">
                <img
                  src={customLogoUrl || officialMarketLogoImg}
                  alt="MarketBD.Net Logo"
                  className="w-full h-full object-cover shrink-0 rounded-full"
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = officialMarketLogoImg;
                  }}
                />
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-lg font-black tracking-tight">
                  <span className="text-red-500">M</span><span className="text-white">arketBD.</span><span className="text-red-500">Net</span>
                </span>
                <span className="text-xs text-red-400 font-bold">
                  {OFFICIAL_SLOGAN}
                </span>
              </div>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed mb-4 max-w-sm">
              {language === 'bn' ? (
                <><span className="bg-slate-950 text-white font-bold px-1.5 py-0.5 rounded border border-slate-800 text-[10px]"><span className="text-red-500 font-black">M</span>arketBD.<span className="text-red-500 font-black">Net</span></span> হলো বাংলাদেশের বৃহত্তম অল-ইন-ওয়ান ডিজিটাল মার্কেটপ্লেস। নতুন ও ব্যবহৃত পণ্য, রকমারি বই, বাইক, ফ্ল্যাট ও গাড়ি কেনাবেচার সবচেয়ে বিশ্বস্ত প্ল্যাটফর্ম।</>
              ) : (
                <><span className="bg-slate-950 text-white font-bold px-1.5 py-0.5 rounded border border-slate-800 text-[10px]"><span className="text-red-500 font-black">M</span>arketBD.<span className="text-red-500 font-black">Net</span></span> is Bangladesh's premier all-in-one digital marketplace. The most trusted destination for phones, laptops, books, vehicles, and properties.</>
              )}
            </p>

            <div className="space-y-2 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Dhaka, Dhaka</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-sky-400 shrink-0" />
                <a href={`tel:${systemNotice?.contactPhone || '01533830784'}`} className="hover:text-white transition">
                  {systemNotice?.contactPhone || '01533830784'} (Helpline 24/7)
                </a>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-sky-400 shrink-0" />
                <span>{systemNotice?.contactEmail || 'official.marketbd@gmail.com'}</span>
              </div>
            </div>
          </div>

          {/* Popular Categories */}
          <div>
            <h5 className="text-white font-bold text-sm mb-3">
              {language === 'bn' ? 'জনপ্রিয় ক্যাটাগরি' : 'Top Categories'}
            </h5>
            <ul className="space-y-2 text-xs text-slate-400">
              {[
                { id: 'mobiles', name: 'মোবাইল ও ট্যাবলেট' },
                { id: 'electronics', name: 'ইলেকট্রনিক্স ও ল্যাপটপ' },
                { id: 'vehicles', name: 'যানবাহন ও গাড়ি' },
                { id: 'property', name: 'প্রপার্টি ও বাসস্থান' },
                { id: 'books_sports', name: 'অবসর, বই ও খেলাধুলা' },
                { id: 'fashion', name: 'ফ্যাশন পণ্য' }
              ].map(cat => (
                <li key={cat.id}>
                  <button
                    onClick={() => {
                      setFilters(prev => ({ ...prev, category: cat.id }));
                      setActiveTab('search');
                    }}
                    className="hover:text-sky-400 transition cursor-pointer"
                  >
                    {cat.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Divisions */}
          <div>
            <h5 className="text-white font-bold text-sm mb-3">
              {language === 'bn' ? 'বিভাগ সমূহ' : 'Divisions'}
            </h5>
            <ul className="space-y-2 text-xs text-slate-400">
              {['ঢাকা বিভাগ', 'চট্টগ্রাম বিভাগ', 'সিলেট বিভাগ', 'রাজশাহী বিভাগ', 'খুলনা বিভাগ', 'বরিশাল বিভাগ'].map((div, i) => (
                <li key={i}>
                  <button
                    onClick={() => {
                      setFilters(prev => ({ ...prev, division: div }));
                      setActiveTab('search');
                    }}
                    className="hover:text-sky-400 transition cursor-pointer"
                  >
                    📍 {div}
                  </button>
                </li>
              ))}
            </ul>
          </div>

            {/* Support & Safety */}
          <div>
            <h5 className="text-white font-bold text-sm mb-3">
              {language === 'bn' ? 'সাহায্য ও নীতিমালা' : 'Help & Policies'}
            </h5>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <button onClick={() => setActiveTab('about')} className="hover:text-emerald-400 transition cursor-pointer font-bold text-emerald-400 flex items-center gap-1">
                  <span>🏢 {language === 'bn' ? 'আমাদের সম্পর্কে ও যোগাযোগ' : 'About Us & Contact'}</span>
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('terms')} className="hover:text-amber-400 transition cursor-pointer font-semibold text-slate-300 flex items-center gap-1">
                  <span>📜 {language === 'bn' ? 'ব্যবহারের শর্তাবলী (Terms)' : 'Terms of Service'}</span>
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('privacy')} className="hover:text-sky-400 transition cursor-pointer font-semibold text-slate-300 flex items-center gap-1">
                  <span>🔒 {language === 'bn' ? 'প্রাইভেসি পলিসি (Privacy)' : 'Privacy Policy'}</span>
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('help')} className="hover:text-sky-400 transition cursor-pointer">
                  {language === 'bn' ? 'নিরাপদে কেনাবেচা করার নিয়ম' : 'Safety Guidelines'}
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('help')} className="hover:text-sky-400 transition cursor-pointer">
                  {language === 'bn' ? 'কীভাবে বিজ্ঞাপন দেবেন?' : 'How to Post Ads'}
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('help')} className="hover:text-sky-400 transition cursor-pointer">
                  {language === 'bn' ? 'ভেরিফাইড সেলার হওয়ার উপায়' : 'Become a Verified Seller'}
                </button>
              </li>
              <li>
                <button
                  onClick={openInstallAppModal}
                  className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black px-3 py-1.5 rounded-lg text-xs transition cursor-pointer flex items-center gap-1.5 shadow-sm mt-1 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span className="inline-flex items-center gap-0.5">
                    <span>APK</span>
                    <span className="inline-flex items-center">(<svg viewBox="0 0 24 24" className="w-3 h-3 text-lime-200 inline-block" fill="currentColor" aria-label="Android"><path d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85-.29-.15-.65-.06-.83.22l-1.88 3.24a11.43 11.43 0 00-8.94 0L5.65 5.67c-.19-.28-.54-.37-.83-.22-.3.16-.42.54-.26.85l1.84 3.18C4.05 10.95 2.5 13.5 2.2 16.5h19.6c-.3-3-1.85-5.55-4.2-7.02zM8.5 14c-.69 0-1.25-.56-1.25-1.25S7.81 11.5 8.5 11.5s1.25.56 1.25 1.25S9.19 14 8.5 14zm7 0c-.69 0-1.25-.56-1.25-1.25s.56-1.25 1.25-1.25 1.25.56 1.25 1.25S16.19 14 15.5 14z" /></svg>)</span>
                    <span>/IOS</span>
                    <span className="inline-flex items-center">(<svg viewBox="0 0 24 24" className="w-2.5 h-2.5 text-white inline-block" fill="currentColor" aria-label="iOS"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.79-.96 2.84 1.04.08 2.08-.52 2.72-1.3z" /></svg>)</span>
                    <span className="ml-0.5">Download</span>
                  </span>
                </button>
              </li>
              {isAdmin && (
                <li className="pt-2 border-t border-slate-800">
                  <button
                    onClick={() => setActiveTab('admin')}
                    className="bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 text-white font-black px-3 py-1.5 rounded-lg text-xs transition cursor-pointer flex items-center gap-1.5 shadow-md"
                  >
                    <span>👑 {language === 'bn' ? 'এডমিন প্যানেল (Admin Panel)' : 'Admin Panel Access'}</span>
                  </button>
                </li>
              )}
            </ul>
          </div>
        </div>

        {/* MarketBD Official Comprehensive Safety & Selling Guidelines Section */}
        <div className="my-8 p-5 bg-slate-950/80 rounded-2xl border border-slate-800 space-y-4 text-xs text-slate-300">
          <div className="flex items-center gap-2 text-amber-400 font-extrabold text-sm border-b border-slate-800 pb-2">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
            <span>
              {language === 'bn'
                ? 'নিরাপদে কেনাবেচা করার গুরুত্বপূর্ণ নির্দেশাবলী (Safety Guidelines & Tips)'
                : 'Important Safety & Trading Guidelines'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="space-y-2">
              <h6 className="font-bold text-white text-xs flex items-center gap-1.5">
                <span>
                  {language === 'bn' ? '🛡️ ১. ক্রেতাদের জন্য পরামর্শ:' : '🛡️ 1. Advice for Buyers:'}
                </span>
              </h6>
              <ul className="list-disc list-inside space-y-1 text-slate-400 text-[11px] leading-relaxed">
                {language === 'bn' ? (
                  <>
                    <li>পণ্য সরাসরি না দেখে বা নিজে না পরীক্ষা করে কখনোই আগাম বিকাশ/নগদে বুকিং মানি পাঠাবেন না।</li>
                    <li>পণ্য লেনদেনের সময় সবসময় জনাকীর্ণ এবং নিরাপদ প্রকাশ্য স্থানে দেখা করুন।</li>
                    <li>অরিজিনাল ইনভয়েস, ক্যাশ মেমো এবং ওয়ারেন্টি কার্ড ভালোভাবে মিলিয়ে টাকা পরিশোধ করুন।</li>
                  </>
                ) : (
                  <>
                    <li>Never send advance booking money via bKash/Nagad without inspecting the item in person.</li>
                    <li>Always meet in a safe, public, and well-lit crowded area for product exchange.</li>
                    <li>Check original cash memo, invoice, and warranty card thoroughly before making payment.</li>
                  </>
                )}
              </ul>
            </div>

            <div className="space-y-2">
              <h6 className="font-bold text-white text-xs flex items-center gap-1.5">
                <span>
                  {language === 'bn' ? '🚀 ২. বিক্রেতাদের দ্রুত বিক্রির উপায়:' : '🚀 2. Tips for Fast Selling:'}
                </span>
              </h6>
              <ul className="list-disc list-inside space-y-1 text-slate-400 text-[11px] leading-relaxed">
                {language === 'bn' ? (
                  <>
                    <li>ভালো আলোয় তোলা পরিষ্কার ৩-৪টি আসল ছবি আপলোড করুন।</li>
                    <li>পণ্যের সঠিক কন্ডিশন ও বিস্তারিত তথ্য লিখুন যেন ক্রেতা সহজেই সিদ্ধান্ত নিতে পারেন।</li>
                    <li>১০ গুণ দ্রুত সাড়া পেতে ⚡ "জরুরি বিক্রি" বা ⭐ "ফিচার্ড" প্রমোশন বুস্ট ব্যবহার করুন।</li>
                    <li>ফ্রিতে পোস্টের ৭ দিন পর টপ ক্যাটাগরি প্রমোশন মেসেজ যাবে এবং সকল বিজ্ঞাপন ৩ মাস পর অটো রিমুভ হবে।</li>
                  </>
                ) : (
                  <>
                    <li>Upload 3-4 clear, real photos taken in good lighting.</li>
                    <li>Provide accurate product condition and details so buyers can decide easily.</li>
                    <li>Use ⚡ "Urgent Sale" or ⭐ "Featured" promotions for 10x faster buyer calls.</li>
                  </>
                )}
              </ul>
            </div>

            {isAdmin && (
              <div className="space-y-2">
                <h6 className="font-bold text-white text-xs flex items-center gap-1.5">
                  <span>
                    {language === 'bn' ? '👑 ৩. এডমিন প্যানেল এক্সেস গাইড:' : '👑 3. Admin Panel Access Guide:'}
                  </span>
                </h6>
                <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800 text-[11px] text-slate-300 space-y-1">
                  {language === 'bn' ? (
                    <>
                      <p><strong className="text-pink-400">এডমিন এড্রেস:</strong> নেভবার বা ফুটারে "এডমিন প্যানেল" বাটনে ক্লিক করুন।</p>
                      <p><strong className="text-pink-400">লগইন আইডি / পাসওয়ার্ড:</strong> শুধু অনুমোদিত এডমিন (গোপন রাখা হয়েছে)</p>
                      <p className="text-[10px] text-emerald-400 font-semibold">এডমিন থেকে ওয়েবসাইট লোগো, পেমেন্ট নম্বর ও বিজ্ঞাপন মডারেশন নিয়ন্ত্রণ করা যায়।</p>
                    </>
                  ) : (
                    <>
                      <p><strong className="text-pink-400">Admin URL:</strong> Click the "Admin Panel" button in the navbar or footer.</p>
                      <p><strong className="text-pink-400">Login / Password:</strong> Authorized admins only (hidden)</p>
                      <p className="text-[10px] text-emerald-400 font-semibold">Control site logo, payment numbers, and ad moderations from Admin Panel.</p>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Payment Partners Section */}
        <div className="pt-6 border-t border-slate-800 space-y-4">
          <PaymentPartnersWidget />

          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400 pt-2 border-t border-slate-800/60">
            <p>© 2026 <span className="font-extrabold"><span className="text-red-500">M</span><span className="text-white">arketBD.</span><span className="text-red-500">Net</span></span>. All Rights Reserved. (বাংলাদেশের বৃহত্তম মার্কেটপ্লেস)</p>
            <p className="text-[10px] text-slate-500">
              Verified & Secured by SSLCOMMERZ Gateway Technology
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
};
