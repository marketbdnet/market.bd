import React from 'react';
import {
  Activity,
  AlertOctagon,
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  FileSpreadsheet,
  FileText,
  FolderTree,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LayoutDashboard,
  Lock,
  MapPin,
  MessageSquare,
  Package,
  Power,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Tag,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';

export type AdminTabType =
  | 'overview'
  | 'all-ads'
  | 'pending'
  | 'rejected'
  | 'activities'
  | 'users'
  | 'reports'
  | 'maintenance'
  | 'logo'
  | 'seo'
  | 'live'
  | 'app-update'
  | 'hosting'
  | 'gateways'
  | 'partners'
  | 'accounts'
  | 'notice'
  | 'festival'
  | 'clock'
  | 'categories'
  | 'business'
  | 'locations'
  | 'tickets'
  | 'reviews'
  | 'ad-comments'
  | 'cms'
  | 'billing'
  | 'payment-verification'
  | 'staff'
  | 'security'
  | 'banner-ads'
  | 'analytics-reports';

export type AdminLogicalGroupId =
  | 'dashboard_analytics'
  | 'ads_moderation'
  | 'customers_support'
  | 'catalog_branding'
  | 'finance_gateways'
  | 'system_security';

export interface AdminNavItem {
  key: string;
  tab: AdminTabType;
  primaryNumber?: number; // Preserves #1-#16 primary option numbering
  labelBn: string;
  labelEn: string;
  shortLabelBn: string;
  shortLabelEn: string;
  descBn: string;
  descEn: string;
  groupId: AdminLogicalGroupId;
  icon: React.ComponentType<{ className?: string }>;
  allAdsPreset?: 'all' | 'sold';
  categoryLevelPreset?: 'all' | 'main' | 'sub' | 'second_level';
  keywords: string[];
}

export interface AdminLogicalGroup {
  id: AdminLogicalGroupId;
  titleBn: string;
  titleEn: string;
  descBn: string;
  descEn: string;
  icon: React.ComponentType<{ className?: string }>;
  items: AdminNavItem[];
}

export const ADMIN_LOGICAL_GROUPS: AdminLogicalGroup[] = [
  {
    id: 'dashboard_analytics',
    titleBn: '১. ড্যাশবোর্ড ও অ্যানালিটিক্স',
    titleEn: 'Dashboard & Analytics',
    descBn: 'মূল পরিসংখ্যান, অডিট লগ ও লাইভ প্রোডাকশন স্ট্যাটাস',
    descEn: 'Executive KPIs, real-time traffic, audit logs & production health',
    icon: LayoutDashboard,
    items: [
      {
        key: 'overview',
        tab: 'overview',
        primaryNumber: 1,
        labelBn: '১. ড্যাশবোর্ড হোম ও পরিসংখ্যান',
        labelEn: '1. Dashboard Home & Analytics',
        shortLabelBn: 'ড্যাশবোর্ড হোম',
        shortLabelEn: 'Dashboard Home',
        descBn: 'মোট বিজ্ঞাপন, কাস্টমার, অনলাইন সেশন, রেভিনিউ, SMS ও গেটওয়ে স্ট্যাটাস',
        descEn: 'Live ads, customers, online sessions, revenue, SMS & payment gateway telemetry',
        groupId: 'dashboard_analytics',
        icon: BarChart3,
        keywords: ['dashboard', 'overview', 'analytics', 'stats', 'home', 'ড্যাশবোর্ড'],
      },
      {
        key: 'analytics-reports',
        tab: 'analytics-reports',
        labelBn: 'রিপোর্ট ও এক্সপোর্ট কেন্দ্র (PDF/Excel)',
        labelEn: 'Reports & Export Center',
        shortLabelBn: 'রিপোর্ট ও এক্সপোর্ট',
        shortLabelEn: 'Reports & Export',
        descBn: 'দৈনিক, মাসিক, বাৎসরিক বাস্তব ডাটা রিপোর্ট, প্রিন্ট/PDF, Excel ও CSV ডাউনলোড',
        descEn: 'Daily, monthly, yearly real-data reports with Print/PDF, Excel & CSV exports',
        groupId: 'dashboard_analytics',
        icon: FileSpreadsheet,
        keywords: ['reports', 'analytics', 'excel', 'csv', 'pdf', 'print', 'dhaka', 'রিপোর্ট', 'এক্সপোর্ট'],
      },
      {
        key: 'live',
        tab: 'live',
        primaryNumber: 4,
        labelBn: '৪. লাইভ প্রোডাকশন স্ট্যাটাস',
        labelEn: '4. Live Production Status',
        shortLabelBn: 'প্রোডাকশন স্ট্যাটাস',
        shortLabelEn: 'Production Status',
        descBn: 'লাইভ প্রোডাকশন ডায়াগনস্টিক, Firebase সিঙ্ক ও SMS/Email কানেকশন টেস্ট',
        descEn: 'Production readiness, Firebase sync & live SMS/Email diagnostics',
        groupId: 'dashboard_analytics',
        icon: ShieldCheck,
        keywords: ['live', 'production', 'status', 'health', 'firebase', 'লাইভ'],
      },
      {
        key: 'activities',
        tab: 'activities',
        primaryNumber: 16,
        labelBn: '১৬. অ্যাক্টিভিটি ও অডিট লগস',
        labelEn: '16. Activity & Audit Logs',
        shortLabelBn: 'অ্যাক্টিভিটি লগস',
        shortLabelEn: 'Activity Logs',
        descBn: 'ইউজার অ্যাকশন, বিজ্ঞাপন মডারেশন এবং এডমিন অডিট ট্রেইল',
        descEn: 'Chronological stream of user actions and admin audit logs',
        groupId: 'dashboard_analytics',
        icon: Activity,
        keywords: ['activity', 'logs', 'audit', 'history', 'অ্যাক্টিভিটি'],
      },
    ],
  },
  {
    id: 'ads_moderation',
    titleBn: '২. বিজ্ঞাপন ও মডারেশন',
    titleEn: 'Ads & Moderation',
    descBn: 'সকল বিজ্ঞাপন, পেন্ডিং রিভিউ, রিজেক্টেড ও বিক্রি হওয়া বিজ্ঞাপন',
    descEn: 'Complete ad inventory, pending queue, rejected & sold listings',
    icon: Package,
    items: [
      {
        key: 'all-ads',
        tab: 'all-ads',
        primaryNumber: 2,
        allAdsPreset: 'all',
        labelBn: '২. সকল বিজ্ঞাপন ব্যবস্থাপনা',
        labelEn: '2. All Advertisements',
        shortLabelBn: 'সকল বিজ্ঞাপন',
        shortLabelEn: 'All Ads',
        descBn: 'ওয়েবসাইট ও অ্যাপের সব বিজ্ঞাপন সার্চ, ফিল্টার, এডিট ও ডিলিট কন্ট্রোল',
        descEn: 'Full inventory with live search, filtering, edit and delete controls',
        groupId: 'ads_moderation',
        icon: Package,
        keywords: ['all ads', 'inventory', 'ads', 'listings', 'বিজ্ঞাপন'],
      },
      {
        key: 'pending',
        tab: 'pending',
        primaryNumber: 3,
        labelBn: '৩. পেন্ডিং বিজ্ঞাপন রিভিউ',
        labelEn: '3. Pending Review Queue',
        shortLabelBn: 'পেন্ডিং এডস',
        shortLabelEn: 'Pending Ads',
        descBn: 'নতুন পোস্ট করা বিজ্ঞাপন দ্রুত এপ্রুভ বা রিজেক্ট করুন (৩০-মিনিট অটো টাইমার)',
        descEn: 'Approve or reject newly submitted ads with 30-minute timer',
        groupId: 'ads_moderation',
        icon: Clock,
        keywords: ['pending', 'queue', 'approve', 'review', 'পেন্ডিং'],
      },
      {
        key: 'rejected',
        tab: 'rejected',
        primaryNumber: 5,
        labelBn: '৫. প্রত্যাখ্যাত বিজ্ঞাপন (Rejected)',
        labelEn: '5. Rejected Ads Archive',
        shortLabelBn: 'রিজেক্টেড এডস',
        shortLabelEn: 'Rejected Ads',
        descBn: 'বাতিল হওয়া বিজ্ঞাপন, রিজেকশনের কারণ ও পুনরায় অনুমোদনের তালিকা',
        descEn: 'Rejected ads archive with reasons and quick re-approval',
        groupId: 'ads_moderation',
        icon: AlertOctagon,
        keywords: ['rejected', 'declined', 'archive', 'রিজেক্ট'],
      },
      {
        key: 'sold-expired',
        tab: 'all-ads',
        primaryNumber: 6,
        allAdsPreset: 'sold',
        labelBn: '৬. বিক্রি ও মেয়াদোত্তীর্ণ বিজ্ঞাপন',
        labelEn: '6. Sold & Expired Ads',
        shortLabelBn: 'সোল্ড ও মেয়াদোত্তীর্ণ',
        shortLabelEn: 'Sold & Expired',
        descBn: 'বিক্রি সম্পন্ন এবং মেয়াদোত্তীর্ণ বিজ্ঞাপনের স্ট্যাটাস ও আর্কাইভ ফিল্টার',
        descEn: 'Filtered view of completed sales and expired advertisements',
        groupId: 'ads_moderation',
        icon: CheckCircle2,
        keywords: ['sold', 'expired', 'completed', 'সোল্ড'],
      },
    ],
  },
  {
    id: 'customers_support',
    titleBn: '৩. কাস্টমার ও সাপোর্ট',
    titleEn: 'Customers & Support',
    descBn: 'নিবন্ধিত কাস্টমার, বিজনেস শপ, রিপোর্ট, রিভিউ ও হেল্পডেস্ক',
    descEn: 'Registered customers, business shops, abuse reports, reviews & tickets',
    icon: Users,
    items: [
      {
        key: 'users',
        tab: 'users',
        primaryNumber: 7,
        labelBn: '৭. কাস্টমার ম্যানেজমেন্ট',
        labelEn: '7. Customer Directory',
        shortLabelBn: 'কাস্টমার তালিকা',
        shortLabelEn: 'Customers',
        descBn: 'নিবন্ধিত ক্রেতা-বিক্রেতা তালিকা, ভেরিফিকেশন, ব্লক/আনব্লক ও আইডি কন্ট্রোল',
        descEn: 'Manage registered buyers and sellers, verification and blocking',
        groupId: 'customers_support',
        icon: Users,
        keywords: ['users', 'customers', 'members', 'block', 'কাস্টমার'],
      },
      {
        key: 'reports',
        tab: 'reports',
        primaryNumber: 8,
        labelBn: '৮. প্রতারণা ও এবিউজ রিপোর্ট',
        labelEn: '8. Abuse & Fraud Reports',
        shortLabelBn: 'এবিউজ রিপোর্ট',
        shortLabelEn: 'Abuse Reports',
        descBn: 'গ্রাহকদের অভিযোগ, স্প্যাম চ্যাট ও ভুয়া বিজ্ঞাপনের বিরুদ্ধে তাৎক্ষণিক ব্যবস্থা',
        descEn: 'Investigate user-flagged scams, chat abuse and ban offenders',
        groupId: 'customers_support',
        icon: ShieldAlert,
        keywords: ['reports', 'abuse', 'fraud', 'scam', 'রিপোর্ট'],
      },
      {
        key: 'business',
        tab: 'business',
        labelBn: 'বিজনেস শপ ও সেলার',
        labelEn: 'Business Shops & Sellers',
        shortLabelBn: 'বিজনেস শপ',
        shortLabelEn: 'Business Shops',
        descBn: 'ভেরিফাইড বিজনেস শপ, মেম্বারশিপ প্যাকেজ ও শপ প্রোফাইল কন্ট্রোল',
        descEn: 'Manage verified business storefronts, packages and shop badges',
        groupId: 'customers_support',
        icon: Building2,
        keywords: ['business', 'shop', 'store', 'seller', 'শপ'],
      },
      {
        key: 'tickets',
        tab: 'tickets',
        labelBn: 'হেল্পডেস্ক ও সাপোর্ট টিকিট',
        labelEn: 'Support & Helpdesk Tickets',
        shortLabelBn: 'সাপোর্ট টিকিট',
        shortLabelEn: 'Support Tickets',
        descBn: 'কাস্টমার সাপোর্ট টিকিট, অটো-রেসপন্স পর্যবেক্ষণ ও লাইভ সমাধান',
        descEn: 'Customer helpdesk ticket queue and resolution tracking',
        groupId: 'customers_support',
        icon: MessageSquare,
        keywords: ['tickets', 'support', 'helpdesk', 'chat', 'টিকিট'],
      },
      {
        key: 'reviews',
        tab: 'reviews',
        labelBn: 'সেলার রিভিউ মডারেশন',
        labelEn: 'Reviews & Ratings Moderation',
        shortLabelBn: 'রিভিউ মডারেশন',
        shortLabelEn: 'Reviews',
        descBn: 'ক্রেতাদের দেয়া রিভিউ ও রেটিং যাচাই এবং স্প্যাম মন্তব্য নিয়ন্ত্রণ',
        descEn: 'Moderate buyer ratings, seller feedback and spam reviews',
        groupId: 'customers_support',
        icon: Star,
        keywords: ['reviews', 'ratings', 'feedback', 'রিভিউ'],
      },
      {
        key: 'ad-comments',
        tab: 'ad-comments',
        labelBn: 'বিজ্ঞাপনে গ্রাহকের মন্তব্য',
        labelEn: 'Ad Comments (Private)',
        shortLabelBn: 'গ্রাহকের মন্তব্য',
        shortLabelEn: 'Ad Comments',
        descBn: 'বিজ্ঞাপনে গ্রাহকদের পাঠানো গোপন মন্তব্য দেখুন ও নিয়ন্ত্রণ করুন',
        descEn: 'Read and moderate private customer comments submitted on ads',
        groupId: 'customers_support',
        icon: MessageSquare,
        keywords: ['comments', 'ad comments', 'feedback', 'private', 'মন্তব্য', 'কমেন্ট'],
      },
    ],
  },
  {
    id: 'catalog_branding',
    titleBn: '৪. ক্যাটাগরি, ব্র্যান্ডিং ও কন্টেন্ট',
    titleEn: 'Catalog, Branding & CMS',
    descBn: 'ক্যাটাগরি কাঠামো, লোগো, উৎসব শুভেচ্ছা, CMS ও ৬৪ জেলা লোকেশন',
    descEn: 'Categories, brands, logo/watermark, festivals, CMS & locations',
    icon: FolderTree,
    items: [
      {
        key: 'categories-main',
        tab: 'categories',
        primaryNumber: 9,
        categoryLevelPreset: 'main',
        labelBn: '৯. মূল ক্যাটাগরি (Primary)',
        labelEn: '9. Primary Categories',
        shortLabelBn: 'মূল ক্যাটাগরি',
        shortLabelEn: 'Primary Categories',
        descBn: '১৬টি মূল ক্যাটাগরি, ছবি ও ক্যাটালগ কাঠামো ব্যবস্থাপনা',
        descEn: 'Manage primary marketplace categories and artwork',
        groupId: 'catalog_branding',
        icon: FolderTree,
        keywords: ['primary', 'categories', 'catalog', 'ক্যাটাগরি'],
      },
      {
        key: 'categories-sub',
        tab: 'categories',
        primaryNumber: 10,
        categoryLevelPreset: 'sub',
        labelBn: '১০. সাব-ক্যাটাগরি (Subcategories)',
        labelEn: '10. Subcategories',
        shortLabelBn: 'সাব-ক্যাটাগরি',
        shortLabelEn: 'Subcategories',
        descBn: 'প্রতিটি মূল ক্যাটাগরির অধীন সাব-ক্যাটাগরি ও কম্বাইন্ড ছবি নিয়ন্ত্রণ',
        descEn: 'Manage structured subcategories under each main category',
        groupId: 'catalog_branding',
        icon: Layers,
        keywords: ['subcategory', 'subcategories', 'সাব-ক্যাটাগরি'],
      },
      {
        key: 'categories-second',
        tab: 'categories',
        primaryNumber: 11,
        categoryLevelPreset: 'second_level',
        labelBn: '১১. ২য় স্তর ব্র্যান্ড ও মডেল',
        labelEn: '11. 2nd-Level Brands & Models',
        shortLabelBn: 'ব্র্যান্ড ও মডেল',
        shortLabelEn: 'Brands & Models',
        descBn: 'নির্দিষ্ট ব্র্যান্ড, মডেল এবং ৩য় স্তরের ক্যাটালগ ছবি ও ট্যাগ',
        descEn: 'Brand-level taxonomy, model badges and second-level images',
        groupId: 'catalog_branding',
        icon: Tag,
        keywords: ['brands', 'models', 'second level', 'ব্র্যান্ড'],
      },
      {
        key: 'logo',
        tab: 'logo',
        primaryNumber: 12,
        labelBn: '১২. লোগো ও ওয়াটারমার্ক ব্র্যান্ডিং',
        labelEn: '12. Brand Logo & Watermark',
        shortLabelBn: 'লোগো ও ওয়াটারমার্ক',
        shortLabelEn: 'Logo & Watermark',
        descBn: 'অফিসিয়াল MarketBD.Net লোগো আপলোড এবং পণ্যের ছবিতে ওয়াটারমার্ক সেটিংস',
        descEn: 'Official site logo and product photo watermark controls',
        groupId: 'catalog_branding',
        icon: ImageIcon,
        keywords: ['logo', 'watermark', 'branding', 'emblem', 'লোগো'],
      },
      {
        key: 'festival',
        tab: 'festival',
        labelBn: 'উৎসব ও জাতীয় দিবস শুভেচ্ছা',
        labelEn: 'Festival & Greeting Banners',
        shortLabelBn: 'উৎসব শুভেচ্ছা',
        shortLabelEn: 'Festival Greetings',
        descBn: 'ঈদ, পূজা, বড়দিন ও নববর্ষের ব্যানার, ছবি ও Navbar শুভেচ্ছা সময়সূচী',
        descEn: 'Schedule greeting banners, artwork and navbar messages for festivals',
        groupId: 'catalog_branding',
        icon: Sparkles,
        keywords: ['festival', 'greeting', 'eid', 'puja', 'banner', 'উৎসব'],
      },
      {
        key: 'banner-ads',
        tab: 'banner-ads',
        labelBn: 'হোমপেজ ব্যানার অ্যাড ও রোটেশন',
        labelEn: 'Homepage Banner Ads',
        shortLabelBn: 'ব্যানার অ্যাড',
        shortLabelEn: 'Banner Ads',
        descBn: 'ওয়েলকাম বারের উপরে ছবি ও ভিডিও ব্যানার বিজ্ঞাপন, সময়সূচী ও রোটেশন',
        descEn: 'Image/video banner ads above welcome bar with schedule, rotation & CTR stats',
        groupId: 'catalog_branding',
        icon: Layers,
        keywords: ['banner', 'ads', 'video', 'slider', 'rotation', 'sponsor', 'ব্যানার', 'বিজ্ঞাপন'],
      },
      {
        key: 'cms',
        tab: 'cms',
        labelBn: 'সাইট CMS, FAQ ও নীতিমালা',
        labelEn: 'Site CMS, FAQ & Policies',
        shortLabelBn: 'CMS ও নীতিমালা',
        shortLabelEn: 'CMS & Policies',
        descBn: 'শর্তাবলী, প্রাইভেসি পলিসি, FAQ ও হেল্প আর্টিকেল সম্পাদনা',
        descEn: 'Edit Terms, Privacy Policy, FAQs and help center pages',
        groupId: 'catalog_branding',
        icon: FileText,
        keywords: ['cms', 'faq', 'terms', 'privacy', 'policy'],
      },
      {
        key: 'locations',
        tab: 'locations',
        labelBn: 'লোকেশন (৮ বিভাগ ও ৬৪ জেলা)',
        labelEn: 'Locations (64 Districts)',
        shortLabelBn: 'লোকেশন (৬৪ জেলা)',
        shortLabelEn: 'Locations',
        descBn: 'বাংলাদেশের বিভাগ, ৬৪ জেলা ও থানা/এলাকা তালিকা ব্যবস্থাপনা',
        descEn: 'Manage 8 divisions, 64 districts and local thana areas',
        groupId: 'catalog_branding',
        icon: MapPin,
        keywords: ['location', 'district', 'division', 'thana', 'জেলা'],
      },
    ],
  },
  {
    id: 'finance_gateways',
    titleBn: '৫. ফিন্যান্স, পেমেন্ট ও গেটওয়ে',
    titleEn: 'Finance & Gateways',
    descBn: 'পেমেন্ট ভেরিফিকেশন, ইনভয়েস, মার্চেন্ট নম্বর ও SMS/Payment গেটওয়ে',
    descEn: 'Payment TrxID verification, invoices, accounts & SMS/Payment APIs',
    icon: Wallet,
    items: [
      {
        key: 'payment-verification',
        tab: 'payment-verification',
        labelBn: 'পেমেন্ট ভেরিফিকেশন (TrxID)',
        labelEn: 'Payment Verification (TrxID)',
        shortLabelBn: 'পেমেন্ট যাচাই',
        shortLabelEn: 'Verify Payments',
        descBn: 'গ্রাহকদের bKash, Nagad ও Rocket ম্যানুয়াল পেমেন্ট প্রুফ ও TrxID অনুমোদন',
        descEn: 'Verify customer bKash, Nagad & Rocket TrxID payment submissions',
        groupId: 'finance_gateways',
        icon: CreditCard,
        keywords: ['payment', 'verification', 'trxid', 'bkash', 'nagad', 'পেমেন্ট'],
      },
      {
        key: 'billing',
        tab: 'billing',
        labelBn: 'বিলিং, ইনভয়েস ও রেভিনিউ',
        labelEn: 'Billing, Invoices & Revenue',
        shortLabelBn: 'বিলিং ও রেভিনিউ',
        shortLabelEn: 'Billing & Revenue',
        descBn: 'ভেরিফাইড বুস্টিং পেমেন্ট হিস্ট্রি, মানি রিসিট ইনভয়েস ও রিফান্ড রেকর্ড',
        descEn: 'Verified transactions, invoices, receipts and revenue ledger',
        groupId: 'finance_gateways',
        icon: TrendingUp,
        keywords: ['billing', 'invoice', 'revenue', 'transactions', 'রেভিনিউ'],
      },
      {
        key: 'accounts',
        tab: 'accounts',
        labelBn: 'বিকাশ, নগদ ও ব্যাংক নম্বর',
        labelEn: 'Payment Accounts & Banks',
        shortLabelBn: 'পেমেন্ট নম্বর',
        shortLabelEn: 'Payment Accounts',
        descBn: 'পেমেন্ট গ্রহণের অফিশিয়াল বিকাশ, নগদ, রকেট ও ব্যাংক একাউন্ট নম্বর',
        descEn: 'Configure receiving bKash, Nagad, Rocket & Bank accounts',
        groupId: 'finance_gateways',
        icon: DollarSign,
        keywords: ['accounts', 'bank', 'bkash', 'nagad', 'rocket'],
      },
      {
        key: 'partners',
        tab: 'partners',
        labelBn: 'পেমেন্ট পার্টনারস লোগো',
        labelEn: 'Payment Partner Logos',
        shortLabelBn: 'পার্টনার লোগো',
        shortLabelEn: 'Partner Logos',
        descBn: 'চেকআউট ও ফুটারে প্রদর্শিত অফিসিয়াল পেমেন্ট পার্টনার ব্যাজ',
        descEn: 'Manage trusted payment partner logos and checkout badges',
        groupId: 'finance_gateways',
        icon: HelpCircle,
        keywords: ['partners', 'badges', 'visa', 'mastercard'],
      },
      {
        key: 'gateways',
        tab: 'gateways',
        labelBn: 'SMS, Payment ও Push গেটওয়ে',
        labelEn: 'SMS, Payment & Push Gateways',
        shortLabelBn: 'SMS ও গেটওয়ে API',
        shortLabelEn: 'SMS & Gateways',
        descBn: 'লাইভ SMS API ব্যালেন্স, OTP গেটওয়ে, মার্চেন্ট API কী ও অটো-এক্সপায়ারি',
        descEn: 'SMS OTP API key, live balance check, payment merchant API & push',
        groupId: 'finance_gateways',
        icon: KeyRound,
        keywords: ['sms', 'gateway', 'balance', 'otp', 'api', 'payment gateway', 'এসএমএস'],
      },
    ],
  },
  {
    id: 'system_security',
    titleBn: '৬. সিস্টেম, সিকিউরিটি ও মোবাইল অ্যাপ',
    titleEn: 'System, Security & App',
    descBn: 'নোটিশ, রোলস/RBAC, সিকিউরিটি, মেইনটেন্যান্স সুইচ, APK, ঘড়ি ও SEO',
    descEn: 'Notices, RBAC roles, security firewall, maintenance, APK, clock & SEO',
    icon: Shield,
    items: [
      {
        key: 'notice',
        tab: 'notice',
        primaryNumber: 13,
        labelBn: '১৩. রানিং বিজ্ঞাপন ও সিস্টেম নোটিশ',
        labelEn: '13. Running Ad & System Notices',
        shortLabelBn: 'রানিং নোটিশ',
        shortLabelEn: 'Notices & Ticker',
        descBn: 'হেডারের ৩D রানিং নোটিশ, APK লিংক ও হেল্পলাইন যোগাযোগ কন্ট্রোল',
        descEn: 'Manage 3D ticker bar, APK link, hotline contact and system notices',
        groupId: 'system_security',
        icon: Bell,
        keywords: ['notice', 'marquee', 'ticker', 'helpline', 'নোটিশ'],
      },
      {
        key: 'staff',
        tab: 'staff',
        primaryNumber: 14,
        labelBn: '১৪. স্টাফ রোলস ও RBAC পারমিশন',
        labelEn: '14. Staff Roles & RBAC',
        shortLabelBn: 'রোলস ও পারমিশন',
        shortLabelEn: 'Staff & RBAC',
        descBn: '৯টি এডমিন রোল, ৩৬টি গ্র্যানুলার পারমিশন ও স্টাফ অ্যাকাউন্ট গভর্ন্যান্স',
        descEn: '9 admin roles, 36 granular permissions and staff accounts',
        groupId: 'system_security',
        icon: Shield,
        keywords: ['staff', 'roles', 'rbac', 'permissions', 'রোল'],
      },
      {
        key: 'maintenance',
        tab: 'maintenance',
        primaryNumber: 15,
        labelBn: '১৫. মেইনটেন্যান্স ও মাস্টার সুইচ',
        labelEn: '15. Site Maintenance Switches',
        shortLabelBn: 'সাইট সুইচ',
        shortLabelEn: 'Site Maintenance',
        descBn: '১ম সুইচ (সাধারণ মেইনটেন্যান্স) ও ২য় সুইচ (মাস্টার লকডাউন) নিয়ন্ত্রণ',
        descEn: 'Standard maintenance toggle and PIN-locked master lockdown switch',
        groupId: 'system_security',
        icon: Power,
        keywords: ['maintenance', 'lockdown', 'switch', 'offline', 'মেইনটেন্যান্স'],
      },
      {
        key: 'security',
        tab: 'security',
        labelBn: 'সিকিউরিটি লগস, আইপি ফায়ারওয়াল ও ২FA',
        labelEn: 'Security Logs, IP & 2FA',
        shortLabelBn: 'সিকিউরিটি ও ২FA',
        shortLabelEn: 'Security & 2FA',
        descBn: 'সক্রিয় সেশন টার্মিনেট, আইপি ফায়ারওয়াল ও সিকিউরিটি ইভেন্ট লগ',
        descEn: 'Session revocation, IP firewall rules and 2FA security events',
        groupId: 'system_security',
        icon: Lock,
        keywords: ['security', 'firewall', '2fa', 'ip', 'session', 'সিকিউরিটি'],
      },
      {
        key: 'clock',
        tab: 'clock',
        labelBn: 'লাইভ ডিজিটাল ঘড়ি সেটিংস',
        labelEn: 'Digital Clock Settings',
        shortLabelBn: 'ঘড়ি সেটিংস',
        shortLabelEn: 'Clock Settings',
        descBn: 'শীর্ষ ব্যানারের লাইভ ডিজিটাল ঘড়ির ফন্ট, সাইজ ও কালার কাস্টমাইজেশন',
        descEn: 'Customize top header digital clock visibility, size and style',
        groupId: 'system_security',
        icon: Clock,
        keywords: ['clock', 'time', 'watch', 'ঘড়ি'],
      },
      {
        key: 'app-update',
        tab: 'app-update',
        labelBn: 'অ্যান্ড্রয়েড অ্যাপ ও APK রিলিজ',
        labelEn: 'Android App & APK Release',
        shortLabelBn: 'অ্যান্ড্রয়েড APK',
        shortLabelEn: 'Android App & APK',
        descBn: 'অ্যান্ড্রয়েড APK আপলোড, ভার্সন রিলিজ নোটস ও পারমিশন ম্যানেজার',
        descEn: 'Android APK upload/link, release notes and app permissions',
        groupId: 'system_security',
        icon: Smartphone,
        keywords: ['android', 'apk', 'mobile', 'app', 'update', 'অ্যাপ'],
      },
      {
        key: 'seo',
        tab: 'seo',
        labelBn: 'SEO, সাইটম্যাপ ও মেটাট্যাগ',
        labelEn: 'SEO, Sitemap & Meta Tags',
        shortLabelBn: 'SEO ও সাইটম্যাপ',
        shortLabelEn: 'SEO & Sitemap',
        descBn: 'গুগল ইনডেক্সিং, ডাইনামিক sitemap.xml ও সোশ্যাল প্রিভিউ মেটা',
        descEn: 'Search engine optimization, sitemap XML and OpenGraph tags',
        groupId: 'system_security',
        icon: Globe,
        keywords: ['seo', 'sitemap', 'meta', 'google', 'এসইও'],
      },
      {
        key: 'hosting',
        tab: 'hosting',
        labelBn: 'API Key ও ক্লাউড হোস্টিং গাইড',
        labelEn: 'API Key & Hosting Guide',
        shortLabelBn: 'হোস্টিং গাইড',
        shortLabelEn: 'Hosting Guide',
        descBn: 'পরিবেশ ভ্যারিয়েবল, ক্লাউড রান ও কাস্টম ডোমেন ডিপ্লয়মেন্ট নির্দেশিকা',
        descEn: 'Environment variables, Cloud Run and domain DNS setup guide',
        groupId: 'system_security',
        icon: KeyRound,
        keywords: ['hosting', 'dns', 'vercel', 'cloud', 'guide', 'হোস্টিং'],
      },
    ],
  },
];

export const ALL_ADMIN_NAV_ITEMS: AdminNavItem[] = ADMIN_LOGICAL_GROUPS.flatMap(g => g.items);

export function findAdminNavItemByTab(
  tab: AdminTabType,
  allAdsPreset?: 'all' | 'sold',
  categoryLevelPreset?: 'all' | 'main' | 'sub' | 'second_level'
): AdminNavItem {
  if (tab === 'all-ads' && allAdsPreset === 'sold') {
    const soldItem = ALL_ADMIN_NAV_ITEMS.find(i => i.key === 'sold-expired');
    if (soldItem) return soldItem;
  }
  if (tab === 'categories' && categoryLevelPreset && categoryLevelPreset !== 'all') {
    const catItem = ALL_ADMIN_NAV_ITEMS.find(
      i => i.tab === 'categories' && i.categoryLevelPreset === categoryLevelPreset
    );
    if (catItem) return catItem;
  }
  return ALL_ADMIN_NAV_ITEMS.find(i => i.tab === tab) || ALL_ADMIN_NAV_ITEMS[0];
}
