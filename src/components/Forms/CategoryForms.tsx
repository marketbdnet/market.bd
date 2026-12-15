import React, { useState, useEffect, useRef } from 'react';
import { useMarket } from '../../context/MarketContext';
import { WatermarkedImage } from '../Product/WatermarkedImage';
import { BkashLogo, NagadLogo, RocketLogo } from '../Common/BrandLogos';
import { CATEGORIES, BANGLADESH_DIVISIONS, CATEGORY_BRANDS_MODELS } from '../../data/bangladeshData';
import { getCategoryImageUrl } from '../../utils/categoryImages';
import { Product, AdType, Condition } from '../../types';
import { storage as safeStorage, safeParseJSON } from '../../utils/storage';
import { validateBangladeshiPhone, formatPhoneDisplay } from '../../utils/phoneUtils';
import { checkMonthlyFreeAdQuota, validateTransactionId } from '../../utils/adLimitHelper';
import { isEffectiveLoggedIn } from '../../utils/authOwnership';
import { LiveCameraModal } from './LiveCameraModal';
import { submitManualPayment } from '../../services/paymentService';
import { PaymentMethod } from '../../types/payment';
import { validateAdImagesClient } from '../../utils/adImageValidation';
import { isRenderableImageSrc } from '../../utils/imageUtils';
import { sanitizePublicSeller, isAdminOrSuperAdminSeller } from '../../utils/sellerSanitizer';
import {
  Plus,
  CheckCircle2,
  MapPin,
  Tag,
  FileText,
  Image as ImageIcon,
  Lock,
  LogIn,
  Trash2,
  Copy,
  Check,
  AlertCircle,
  CreditCard,
  PhoneCall,
  Phone,
  Eye,
  EyeOff,
  Clock,
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  Camera,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

const CATEGORY_FEATURES_MAP: Record<string, { id: string; bn: string; en: string }[]> = {
  mobiles: [
    { id: '5g', bn: '৫জি (5G Supported)', en: '5G Supported' },
    { id: 'dual_sim', bn: 'ডুয়াল সিম (Dual SIM)', en: 'Dual SIM' },
    { id: 'nfc', bn: 'এনএফসি (NFC Support)', en: 'NFC Support' },
    { id: 'esim', bn: 'ই-সিম (eSIM Supported)', en: 'eSIM Supported' },
    { id: 'wireless_charging', bn: 'ওয়ারলেস চার্জিং (Wireless Charging)', en: 'Wireless Charging' },
    { id: 'fast_charging', bn: 'ফাস্ট চার্জিং (Fast Charging)', en: 'Fast Charging' },
    { id: 'fingerprint', bn: 'ফিঙ্গারপ্রিন্ট সেন্সর (Fingerprint Sensor)', en: 'Fingerprint Sensor' },
    { id: 'face_unlock', bn: 'ফেস আনলক (Face Unlock)', en: 'Face Unlock' },
    { id: 'water_resistant', bn: 'ওয়াটার রেজিস্ট্যান্ট (Water Resistant/IP68)', en: 'Water Resistant' },
    { id: 'stereo_speakers', bn: 'স্টিরিও স্পিকার (Stereo Speakers)', en: 'Stereo Speakers' },
    { id: 'expandable_storage', bn: 'মেমোরি কার্ড স্লট (Expandable Storage)', en: 'Expandable Storage' },
    { id: 'ai_camera', bn: 'এআই ক্যামেরা (AI Camera System)', en: 'AI Camera System' },
    { id: 'authentic', bn: 'অরিজিনাল ইনভয়েস/ক্যাশ মেমো আছে', en: 'Original Invoice Included' },
    { id: 'box_charger', bn: 'বক্স ও অরিজিনাল চার্জার সহ', en: 'Box & Original Charger' },
    { id: 'warranty', bn: 'অফিসিয়াল ব্রাঞ্চ ওয়ারেন্টি রয়েছে', en: 'Official Warranty Remaining' },
    { id: 'battery', bn: 'ব্যাটারি হেলথ ৮৫%+ / ফ্রেশ ব্যাকআপ', en: 'Good Battery Health (85%+)' },
    { id: 'no_repair', bn: 'কখনও খোলা বা রিপেয়ার করা হয়নি', en: 'Never Repaired / 100% Original' },
    { id: 'exchange', bn: 'এক্সচেঞ্জ (প্রোডাক্ট অদল-বদল) সম্ভব', en: 'Exchange Possible' },
    { id: 'home_delivery', bn: 'ক্যাশ অন ডেলিভারি / হোম ডেলিভারি', en: 'Cash on Delivery Available' },
    { id: 'money_back', bn: '৩ দিনের চেকিং / মানি ব্যাক গ্যারান্টি', en: '3 Days Guarantee' }
  ],
  electronics: [
    { id: 'authentic', bn: 'অরিজিনাল ইনভয়েস/ক্যাশ মেমো আছে', en: 'Original Memo Included' },
    { id: 'box_charger', bn: 'বক্স ও চার্জার/এক্সেসরিজ সহ', en: 'Box & Accessories' },
    { id: 'warranty', bn: 'অফিসিয়াল ব্র্যান্ড ওয়ারেন্টি রয়েছে', en: 'Official Warranty Remaining' },
    { id: 'no_repair', bn: 'কখনও খোলা বা রিপেয়ার করা হয়নি', en: 'Never Repaired / 100% Original' },
    { id: 'home_delivery', bn: 'ক্যাশ অন ডেলিভারি সুবিধা আছে', en: 'Cash on Delivery' },
    { id: 'money_back', bn: '৩ দিনের টেস্ট গ্যারান্টি', en: '3 Days Testing Guarantee' }
  ],
  computers: [
    { id: 'authentic', bn: 'অরিজিনাল ইনভয়েস ও মেমো আছে', en: 'Original Memo Included' },
    { id: 'box_charger', bn: 'অরিজিনাল চার্জার ও কেবল সহ', en: 'Original Charger & Cable' },
    { id: 'ssd_upgraded', bn: 'এসএসডি / র‍্যাম আপগ্রেড করা', en: 'SSD / RAM Upgraded' },
    { id: 'warranty', bn: 'অফিসিয়াল শোরুম ওয়ারেন্টি আছে', en: 'Official Showroom Warranty' },
    { id: 'battery_backup', bn: 'ব্যাটারি ব্যাকআপ ৩-৫+ ঘণ্টা', en: 'Great Battery Backup (3-5+ hrs)' },
    { id: 'stress_tested', bn: 'ফুল স্ট্রেস টেস্টেড ও ফ্রেশ কন্ডিশন', en: '100% Stress Tested & Fresh' },
    { id: 'no_repair', bn: 'কখনও সার্ভিসিং বা রিপেয়ার করা হয়নি', en: 'Never Repaired / 100% Original' },
    { id: 'exchange', bn: 'ল্যাপটপ / ডেস্কটপ এক্সচেঞ্জ সম্ভব', en: 'Exchange Possible' },
    { id: 'home_delivery', bn: 'কুরিয়ার / হোম ডেলিভারি সুবিধা', en: 'Home Delivery Available' },
    { id: 'money_back', bn: '৭ দিনের চেকিং ও রিপ্লেসমেন্ট গ্যারান্টি', en: '7 Days Testing Guarantee' }
  ],
  vehicles: [
    { id: 'brta_paper', bn: 'বিআরটিএ কাগজ কমপ্লিট ও আপ-টু-ডেট', en: 'BRTA Papers Complete & Up-to-date' },
    { id: 'smart_card', bn: 'স্মার্ট কার্ড ও ডিজিটাল নম্বর প্লেট প্রস্তুত', en: 'Smart Card & Digital Plate Ready' },
    { id: 'no_accident', bn: 'কোনো এক্সিডেন্ট হিস্ট্রি নেই (১০০% ফ্রেশ)', en: 'No Accident History' },
    { id: 'first_owner', bn: 'ফার্স্ট মালিকের ব্যবহৃত গাড়ি/বাইক', en: 'First Owner Driven' },
    { id: 'name_transfer', bn: 'যেকোনো সময় নাম পরিবর্তন সম্ভব', en: 'Name Transfer Possible Anytime' },
    { id: 'servicing', bn: 'অফিসিয়াল সার্ভিসিং সম্পন্ন', en: 'Authorized Service Done' }
  ],
  property: [
    { id: 'rajuk_approved', bn: 'রাজউক/পৌরসভা অনুমোদিত প্ল্যান', en: 'Rajuk Approved Plan' },
    { id: 'south_facing', bn: 'দক্ষিণমুখী চমৎকার আলো-বাতাসপূর্ণ', en: 'South Facing with Great Ventilation' },
    { id: 'lift_generator', bn: 'অটো লিফট ও ২৪ ঘণ্টা জেনারেটর ব্যাকআপ', en: 'Auto Lift & 24/7 Generator' },
    { id: 'cctv_security', bn: '২৪ ঘণ্টা সিকিউরিটি গার্ড ও সিসিটিভি', en: '24/7 Security & CCTV' },
    { id: 'gas_line', bn: 'তিতাস গ্যাস/ডেসকো লাইন সংযুক্ত', en: 'Titas Gas / DESCO Connection' },
    { id: 'car_parking', bn: 'নিজস্ব কভার্ড কার পার্কিং স্পেস', en: 'Reserved Car Parking Space' }
  ],
  home_appliances: [
    { id: 'inverter_saving', bn: '৭০% বিদ্যুৎ সাশ্রয়ী ইনভার্টার টেকনোলজি', en: 'Inverter Energy Saving' },
    { id: 'compressor_warranty', bn: '১০ বছরের কম্প্রেসর / মোটর ওয়ারেন্টি', en: '10 Years Compressor Warranty' },
    { id: 'official_warranty', bn: 'অফিসিয়াল শোরুম ওয়ারেন্টি কার্ড সহ', en: 'Official Showroom Warranty' },
    { id: 'less_used', bn: 'খুবই কম ব্যবহৃত ও ১০০% রানিং কন্ডিশন', en: 'Lightly Used & 100% Working' }
  ],
  fashion: [
    { id: 'pure_fabric', bn: '১০০% সুতি / প্রিমিয়াম পিওর ফেব্রিক্স', en: '100% Pure Premium Fabric' },
    { id: 'brand_showroom', bn: 'অরিজিনাল শোরুম থেকে কেনা', en: 'Bought from Brand Showroom' },
    { id: 'size_exchange', bn: 'সাইজ মেলা না গেলে এক্সচেঞ্জ সম্ভব', en: 'Size Exchange Possible' },
    { id: 'home_delivery', bn: 'সারা বাংলাদেশে ক্যাশ অন ডেলিভারি', en: 'Cash on Delivery Nationwide' }
  ],
  furniture: [
    { id: 'chittagong_teak', bn: '১০০% খাঁটি চিটাগাং সেগুন কাঠ', en: '100% Pure Chittagong Teak Wood' },
    { id: 'no_insects', bn: 'ঘুনে ধরা মুক্ত ও সিজনিং করা কাঠ', en: 'Termite Proof & Seasoned Wood' },
    { id: 'showroom_brand', bn: 'ব্র্যান্ডের অরিজিনাল ফার্নিচার', en: 'Brand Original Furniture' },
    { id: 'free_fitting', bn: 'বাসায় গিয়ে ফিটিং সার্ভিস প্রযোজ্য', en: 'Free Home Assembly Available' }
  ],
  baby_kids: [
    { id: 'bpa_free', bn: '১০০% নন-টক্সিক ও বিপিএ ফ্রি (BPA-Free & Non-Toxic)', en: '100% Non-Toxic & BPA-Free' },
    { id: 'soft_cotton', bn: '১০০% সফট অর্গানিক কটন ফেব্রিক্স', en: '100% Soft Organic Cotton' },
    { id: 'safety_harness', bn: '৫-পয়েন্ট সেফটি হার্নেস বেল্ট (Safety Belt)', en: '5-Point Safety Belt Harness' },
    { id: 'washable_cover', bn: 'সহজে ধোঁয়া যায় ওয়াশেবল কাভার', en: 'Easy Washable Cushion Cover' },
    { id: 'foldable_travel', bn: 'কম্প্যাক্ট ফোল্ডিং ও ট্রাভেল ফ্রেন্ডলি', en: 'Compact Folding Travel Friendly' },
    { id: 'authentic_brand', bn: 'অরিজিনাল ব্র্যান্ড ইনভয়েস সহ', en: 'Original Brand Invoice Included' },
    { id: 'home_delivery', bn: 'ক্যাশ অন ডেলিভারি / হোম ডেলিভারি', en: 'Cash on Delivery Available' }
  ],
  repair_construction: [
    { id: 'skilled_team', bn: 'দক্ষ কারিগর ও ইঞ্জিনিয়ার দ্বারা কাজ', en: 'Skilled Technicians & Engineers' },
    { id: 'warranty', bn: 'কাজের ওয়ারেন্টি / সার্ভিস গ্যারান্টি', en: 'Workmanship Warranty Included' },
    { id: 'genuine_materials', bn: '১০০% অরিজিনাল নির্মাণ সামগ্রী', en: '100% Authentic Construction Materials' },
    { id: 'free_visit', bn: 'ফ্রি সাইট ভিজিট ও কোটেশন', en: 'Free Site Inspection & Quote' }
  ],
  seeking_work: [
    { id: 'immediate_join', bn: 'তাৎক্ষণিক যোগদানে প্রস্তুত', en: 'Available to Join Immediately' },
    { id: 'verified_cv', bn: 'এনআইডি ও একাডেমিক সার্টিফিকেট প্রস্তুত', en: 'NID & Academic Certificates Ready' },
    { id: 'experienced', bn: 'পূর্ববর্তী কাজের অভিজ্ঞতা রয়েছে', en: 'Prior Work Experience Available' },
    { id: 'relocate_ok', bn: 'দেশের যেকোনো জেলায় কাজ করতে আগ্রহী', en: 'Willing to Relocate' }
  ],
  business_industry: [
    { id: 'wholesale_moq', bn: 'পাইকারি ও ফ্যাক্টরি মূল্যে সরবরাহ', en: 'Factory & Wholesale Pricing' },
    { id: 'trade_license', bn: 'ভ্যাট, ট্রেড লাইসেন্স ও ইনভয়েস রয়েছে', en: 'Trade License & Official Invoice' },
    { id: 'bulk_delivery', bn: 'সারা দেশে ট্রান্সপোর্ট/কুরিয়ার ডেলিভারি', en: 'Nationwide Bulk Delivery' }
  ],
  business_equipment: [
    { id: 'warranty', bn: 'মেশিন ও পার্টস ওয়ারেন্টি রয়েছে', en: 'Machine & Parts Warranty' },
    { id: 'installation_training', bn: 'সেটআপ ও অপারেটিং ট্রেনিং অন্তর্ভুক্ত', en: 'Installation & Training Included' },
    { id: 'heavy_duty', bn: 'হেভি ডিউটি কমার্শিয়াল গ্রেড', en: 'Heavy Duty Commercial Grade' }
  ],
  default: [
    { id: 'authentic', bn: '১০০% অরিজিনাল ও মানসম্মত সার্ভিস/প্রোডাক্ট', en: '100% Authentic Product/Service' },
    { id: 'urgent_sale', bn: 'জরুরি বিক্রি / বিশেষ মূল্য ছাড়', en: 'Urgent Discount Available' },
    { id: 'home_delivery', bn: 'ক্যাশ অন ডেলিভারি / হোম সার্ভিস আছে', en: 'Cash on Delivery / Home Service' },
    { id: 'money_back', bn: 'মানি ব্যাক গ্যারান্টি সুবিধা', en: 'Money Back Guarantee' }
  ]
};

export const CategoryForms: React.FC = () => {
  const { language, addNewAd, updateExistingAd, editingAd, setEditingAd, setActiveTab, setSelectedProduct, isLoggedIn, openAuthModal, goBack, currentUser, paymentAccounts, products } = useMarket();

  // Wizard Steps: 1 = Category, 2 = Form Details, 3 = Promotion Boost, 4 = Success
  const [step, setStep] = useState<number>(1);

  // Form State
  const [category, setCategory] = useState<string>('mobiles');
  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState<string>('');
  const [price, setPrice] = useState('');
  const [priceError, setPriceError] = useState<string>('');
  const [isNegotiable, setIsNegotiable] = useState(true);
  const [condition, setCondition] = useState<Condition>('used_good');
  const [description, setDescription] = useState('');
  // Location selection state
  const [selectedDivId, setSelectedDivId] = useState<string>('dhaka');
  const [selectedDistId, setSelectedDistId] = useState<string>('dhaka_d');
  const [selectedThanaId, setSelectedThanaId] = useState<string>('dhanmondi');

  const currentDivObj = BANGLADESH_DIVISIONS.find(d => d.id === selectedDivId) || BANGLADESH_DIVISIONS[0];
  const availableDistricts = currentDivObj?.districts || [];
  const currentDistObj = availableDistricts.find(d => d.id === selectedDistId) || availableDistricts[0];
  const availableThanas = currentDistObj?.thanas || [];
  const currentThanaObj = availableThanas.find(t => t.id === selectedThanaId) || availableThanas[0];

  const division = currentDivObj ? (language === 'bn' ? currentDivObj.nameBn : currentDivObj.nameEn) : '';
  const district = currentDistObj ? (language === 'bn' ? currentDistObj.nameBn : currentDistObj.nameEn) : '';
  const thana = currentThanaObj ? (language === 'bn' ? currentThanaObj.nameBn : currentThanaObj.nameEn) : '';

  const handleDivChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newDivId = e.target.value;
    setSelectedDivId(newDivId);
    const divObj = BANGLADESH_DIVISIONS.find(d => d.id === newDivId);
    if (divObj && divObj.districts.length > 0) {
      const firstDist = divObj.districts[0];
      setSelectedDistId(firstDist.id);
      if (firstDist.thanas.length > 0) {
        setSelectedThanaId(firstDist.thanas[0].id);
      } else {
        setSelectedThanaId('');
      }
    } else {
      setSelectedDistId('');
      setSelectedThanaId('');
    }
  };

  const handleDistChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newDistId = e.target.value;
    setSelectedDistId(newDistId);
    const distObj = availableDistricts.find(d => d.id === newDistId);
    if (distObj && Array.isArray(distObj.thanas) && distObj.thanas.length > 0) {
      setSelectedThanaId(distObj.thanas[0].id);
    } else {
      setSelectedThanaId('');
    }
  };

  const handleThanaChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedThanaId(e.target.value);
  };

  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [showPhoneToBuyers, setShowPhoneToBuyers] = useState(false); // DEFAULT OFF for privacy
  const [phoneError, setPhoneError] = useState('');

  useEffect(() => {
    if (currentUser?.phone && !editingAd && !phone) {
      setPhone(currentUser.phone);
    }
  }, [currentUser, editingAd, phone]);
  const [adType, setAdType] = useState<AdType>('regular');
  const [isDeliveryAvailable, setIsDeliveryAvailable] = useState(true);
  const [vehicleSubCategory, setVehicleSubCategory] = useState<'cars' | 'motorbikes' | 'bicycles' | 'others'>('cars');
  const [subCategory, setSubCategory] = useState('');
  const [secondLevelCategory, setSecondLevelCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [warranty, setWarranty] = useState('');

  const [isCustomBrand, setIsCustomBrand] = useState(false);
  const [isCustomModel, setIsCustomModel] = useState(false);

  // Reset brand and model whenever category changes
  useEffect(() => {
    if (!editingAd) {
      setBrand('');
      setModel('');
      setIsCustomBrand(false);
      setIsCustomModel(false);
      setTitle('');
      setTitleError('');
      setPriceError('');
      if (category === 'vehicles' || category === 'cars' || category === 'car' || category === 'motorcycles' || category === 'bike' || category === 'bikes') {
        setVehicleSubCategory('cars');
      }
    }
  }, [category, editingAd]);

  // Category Brands & Models list with fallback key mapping and vehicle subcategories
  let categoryKey =
    category === 'living' ? 'furniture' :
    category === 'pets' ? 'animal_pets' :
    category === 'food' ? 'food_grocery' :
    category === 'construction' ? 'repair_construction' :
    category;

  if (category === 'vehicles' || category === 'cars' || category === 'car' || category === 'motorcycles' || category === 'bike' || category === 'bikes') {
    if (vehicleSubCategory === 'motorbikes') {
      categoryKey = 'vehicles_motorbikes';
    } else if (vehicleSubCategory === 'bicycles') {
      categoryKey = 'vehicles_bicycles';
    } else if (vehicleSubCategory === 'others') {
      categoryKey = 'vehicles_others';
    } else {
      categoryKey = 'vehicles_cars';
    }
  }

  const categoryBrands = CATEGORY_BRANDS_MODELS[categoryKey] || CATEGORY_BRANDS_MODELS[category] || [];
  const selectedBrandObj = categoryBrands.find(b => b.brandEn === brand || b.brandBn === brand);
  const availableModels = selectedBrandObj?.models || [];

  // Helper for dynamic labels & placeholders per category
  const getCategoryFieldLabels = (cat: string) => {
    switch (cat) {
      case 'jobs':
        return {
          brandLabelBn: 'চাকরির বিভাগ (Job Category / Sector)',
          brandLabelEn: 'Job Sector / Category',
          brandPlaceholderBn: 'যেমন: মার্কেটিং, হিসাবরক্ষণ, সফটওয়্যার...',
          brandPlaceholderEn: 'e.g. Marketing, Accounts, IT...',
          modelLabelBn: 'পদের নাম / পজিশন (Job Position / Title)',
          modelLabelEn: 'Job Position / Title',
          modelPlaceholderBn: 'যেমন: এক্সিকিউটিভ, ম্যানেজার, টিম লিড...',
          modelPlaceholderEn: 'e.g. Executive, Manager, Team Lead...',
          titlePlaceholderBn: 'যেমন: সেলস ও মার্কেটিং এক্সিকিউটিভ - ফুল টাইম চাকরি',
          titlePlaceholderEn: 'e.g. Sales & Marketing Executive - Full Time Job'
        };
      case 'pets':
      case 'animal_pets':
        return {
          brandLabelBn: 'প্রাণীর ধরন / ক্যাটাগরি (Pet Category)',
          brandLabelEn: 'Pet Species / Category',
          brandPlaceholderBn: 'যেমন: বিড়াল, কুকুর, পাখি, অ্যাকোয়ারিয়াম...',
          brandPlaceholderEn: 'e.g. Cat, Dog, Bird, Aquarium...',
          modelLabelBn: 'জাত / ব্রিড (Breed / Variety)',
          modelLabelEn: 'Breed / Variety',
          modelPlaceholderBn: 'যেমন: পার্সিয়ান, জার্মান শেফার্ড, ককটেল...',
          modelPlaceholderEn: 'e.g. Persian Doll-Face, German Shepherd...',
          titlePlaceholderBn: 'যেমন: পার্সিয়ান ডল ফেস বিড়াল ছানা - ভ্যাক্সিনেটেড',
          titlePlaceholderEn: 'e.g. Persian Doll-Face Kitten - Vaccinated'
        };
      case 'services':
        return {
          brandLabelBn: 'সেবার বিভাগ (Service Category)',
          brandLabelEn: 'Service Category',
          brandPlaceholderBn: 'যেমন: এসি সার্ভিস, বাসা পরিবর্তন, ওয়েব...',
          brandPlaceholderEn: 'e.g. AC Service, Home Shifting...',
          modelLabelBn: 'নির্দিষ্ট সার্ভিস প্যাকেজ (Service Package)',
          modelLabelEn: 'Specific Service Package',
          modelPlaceholderBn: 'যেমন: ফুল ওয়াশ ও গ্যাস রিফিল...',
          modelPlaceholderEn: 'e.g. AC Wash & Gas Refill...',
          titlePlaceholderBn: 'যেমন: জরুরি বাসা পরিবর্তন ও পিকআপ ভাড়া সেবা',
          titlePlaceholderEn: 'e.g. House Shifting & Pickup Rental Service'
        };
      case 'education':
        return {
          brandLabelBn: 'শিক্ষা / কোর্সের ধরন (Education Type)',
          brandLabelEn: 'Education / Course Type',
          brandPlaceholderBn: 'যেমন: হোম টিউটর, আইইএলটিএস, কোচিং...',
          brandPlaceholderEn: 'e.g. Home Tutor, IELTS, Coaching...',
          modelLabelBn: 'বিষয় / ক্লাস / ব্যাচ (Subject / Grade)',
          modelLabelEn: 'Subject / Class',
          modelPlaceholderBn: 'যেমন: ৯off-১০ম শ্রেণির সাইন্স টিউটর...',
          modelPlaceholderEn: 'e.g. Class 9-10 Science Tutor...',
          titlePlaceholderBn: 'যেমন: ৯ম-১০ম শ্রেণির ফিজিক্স ও কেমিস্ট্রি প্রাইভেট টিউটর',
          titlePlaceholderEn: 'e.g. Class 9-10 Physics & Chemistry Private Tutor'
        };
      case 'food':
      case 'food_grocery':
        return {
          brandLabelBn: 'খাবারের ধরন (Food Category)',
          brandLabelEn: 'Food Category',
          brandPlaceholderBn: 'যেমন: অর্গানিক, ঘি, মধু, চাল, মিষ্টি...',
          brandPlaceholderEn: 'e.g. Organic, Ghee, Honey, Rice...',
          modelLabelBn: 'প্যাকেজ / আইটেম (Item / Package)',
          modelLabelEn: 'Item Name / Package',
          modelPlaceholderBn: 'যেমন: সুন্দরবনের খাঁটি মধু ১ কেজি...',
          modelPlaceholderEn: 'e.g. Sundarban Honey 1kg...',
          titlePlaceholderBn: 'যেমন: ১০০% খাঁটি সুন্দরবনের প্রাকৃতিক মধু (১ কেজি)',
          titlePlaceholderEn: 'e.g. 100% Pure Sundarban Natural Honey (1 kg)'
        };
      case 'repair_construction':
      case 'construction':
        return {
          brandLabelBn: 'কাজের বিভাগ (Work Category)',
          brandLabelEn: 'Work Category',
          brandPlaceholderBn: 'যেমন: ইলেকট্রিশিয়ান, টাইলস, রং...',
          brandPlaceholderEn: 'e.g. Electrician, Tiles, Painting...',
          modelLabelBn: 'নির্দিষ্ট কাজ (Specific Work / Material)',
          modelLabelEn: 'Specific Work / Material',
          modelPlaceholderBn: 'যেমন: হাউজ অয়ারিং ও ফিটিং...',
          modelPlaceholderEn: 'e.g. House Wiring & Fitting...',
          titlePlaceholderBn: 'যেমন: অভিজ্ঞ কারিগর দিয়ে টাইলস ও স্যানিটারি ফিটিং কাজ',
          titlePlaceholderEn: 'e.g. Professional Tiles & Sanitary Fitting Work'
        };
      case 'health_beauty':
      case 'beauty':
        return {
          brandLabelBn: 'ব্র্যান্ড / ব্র্যান্ড শপ (Brand)',
          brandLabelEn: 'Brand / Manufacturer',
          brandPlaceholderBn: 'যেমন: Nivea, L’Oreal, CeraVe, The Body Shop...',
          brandPlaceholderEn: 'e.g. Nivea, L’Oreal, CeraVe, The Body Shop...',
          modelLabelBn: 'পণ্যের প্রকার / সাইজ (Type / Net Weight)',
          modelLabelEn: 'Product Type / Net Vol',
          modelPlaceholderBn: 'যেমন: স্কিন সিরাম, ফেস ওয়াশ, ১০০ml...',
          modelPlaceholderEn: 'e.g. Skin Serum, Face Wash, 100ml...',
          titlePlaceholderBn: 'যেমন: লরিয়েল প্যারিস গ্লাইকোলিক ব্রাইট গ্লোয়িং সিরাম (৩০ মি.লি. অরিজিনাল)',
          titlePlaceholderEn: 'e.g. L\'Oreal Paris Glycolic Bright Glowing Serum (30ml Original)'
        };
      case 'fashion':
        return {
          brandLabelBn: 'ব্র্যান্ড / শোরুম (Brand)',
          brandLabelEn: 'Brand / Label',
          brandPlaceholderBn: 'যেমন: Aarong, Yellow, Cats Eye, Nike...',
          brandPlaceholderEn: 'e.g. Aarong, Yellow, Cats Eye, Nike...',
          modelLabelBn: 'সাইজ ও মেটেরিয়াল (Size & Fabric)',
          modelLabelEn: 'Size & Fabric',
          modelPlaceholderBn: 'যেমন: কটন পান্জাবি L সাইজ, সিল্ক শাড়ি...',
          modelPlaceholderEn: 'e.g. Cotton Panjabi Size L, Silk Sharee...',
          titlePlaceholderBn: 'যেমন: এক্সক্লুসিভ আড়ং পুরুষদের খাঁটি সিল্ক এমব্রয়ডারি করা পাঞ্জাবি',
          titlePlaceholderEn: 'e.g. Exclusive Aarong Mens Pure Silk Embroidered Panjabi Set'
        };
      case 'baby_kids':
      case 'baby':
        return {
          brandLabelBn: 'ব্র্যান্ড / ম্যানুফ্যাকচারার (Baby Brand)',
          brandLabelEn: 'Baby Brand / Manufacturer',
          brandPlaceholderBn: 'যেমন: Chicco, Fisher-Price, Johnson & Johnson, Mee Mee, Pampers...',
          brandPlaceholderEn: 'e.g. Chicco, Fisher-Price, Johnson & Johnson, Mee Mee, Pampers...',
          modelLabelBn: 'পণ্যের ধরণ / মডেল (Product Item & Model)',
          modelLabelEn: 'Product Item & Model',
          modelPlaceholderBn: 'যেমন: Stroller, Rocker Bouncer, Baby Walker, High Chair...',
          modelPlaceholderEn: 'e.g. Stroller, Rocker Bouncer, Baby Walker, High Chair...',
          titlePlaceholderBn: 'যেমন: শিকো (Chicco) অরিজিনাল অ্যাডজাস্টেবল বেবি স্টোলার ও প্রাম',
          titlePlaceholderEn: 'e.g. Chicco Original Adjustable Baby Stroller & Travel Pram'
        };
      case 'sports':
        return {
          brandLabelBn: 'ব্র্যান্ড (Brand)',
          brandLabelEn: 'Brand / Manufacturer',
          brandPlaceholderBn: 'যেমন: Yonex, Cosco, Decathlon, Nike...',
          brandPlaceholderEn: 'e.g. Yonex, Cosco, Decathlon, Nike...',
          modelLabelBn: 'মডেল / টাইপ (Model / Type)',
          modelLabelEn: 'Model / Type',
          modelPlaceholderBn: 'যেমন: অরিজিনাল গ্রাফাইট র‍্যাকেট...',
          modelPlaceholderEn: 'e.g. Original Graphite Racket...',
          titlePlaceholderBn: 'যেমন: অরিজিনাল ইউনেক্স ব্যাডমিন্টন র‍্যাকেট ফুল কার্বন ফাইবার',
          titlePlaceholderEn: 'e.g. Original Yonex Badminton Racket Full Carbon Fiber'
        };
      case 'books':
        return {
          brandLabelBn: 'লেখক / প্রকাশনী (Author / Publisher)',
          brandLabelEn: 'Author / Publisher',
          brandPlaceholderBn: 'যেমন: আরিফ আজাদ, হুমায়ূন আহমেদ, প্রথমা...',
          brandPlaceholderEn: 'e.g. Arif Azad, Humayun Ahmed, Prothoma...',
          modelLabelBn: 'সংস্করণ / ধরণ (Edition / Genre)',
          modelLabelEn: 'Edition / Genre',
          modelPlaceholderBn: 'যেমন: হার্ডকভার, বেস্টসেলার, উপন্যাস...',
          modelPlaceholderEn: 'e.g. Hardcover, Bestseller, Novel...',
          titlePlaceholderBn: 'যেমন: প্যারাডক্সিক্যাল সাজিদ ১ ও ২ (সেট) - আরিফ আজাদের বেস্টসেলার',
          titlePlaceholderEn: 'e.g. Paradoxical Sajid 1 & 2 Book Set - Hardcover Edition'
        };
      case 'property':
        return {
          brandLabelBn: 'প্রোপার্টি টাইপ (Property Type)',
          brandLabelEn: 'Property Type',
          brandPlaceholderBn: 'যেমন: ৩ বেডরুম ফ্ল্যাট, বাণিজ্যিক প্লট...',
          brandPlaceholderEn: 'e.g. 3 BHK Apartment, Commercial Plot...',
          modelLabelBn: 'আয়তন / সাইজ (Size / Area)',
          modelLabelEn: 'Size / Square Feet',
          modelPlaceholderBn: 'যেমন: ১৮৫০ স্কয়ারফিট, ৫ কাঠা...',
          modelPlaceholderEn: 'e.g. 1850 Sqft, 5 Katha...',
          titlePlaceholderBn: 'যেমন: উত্তরা ১১ নম্বর সেক্টরে ১৮৫০ স্কয়ারফিটের দক্ষিণমুখী বিলাসবহুল ফ্ল্যাট',
          titlePlaceholderEn: 'e.g. Luxury 3 BHK South Facing Apartment in Uttara Sector 11'
        };
      case 'vehicles':
      case 'cars':
      case 'car':
      case 'motorcycles':
      case 'bike':
      case 'bikes':
        if (vehicleSubCategory === 'motorbikes') {
          return {
            brandLabelBn: 'মোটরসাইকেলের ব্র্যান্ড (Motorbike Brand)',
            brandLabelEn: 'Motorbike Brand',
            brandPlaceholderBn: 'যেমন: Yamaha, Honda, Suzuki, Bajaj, TVS, Hero...',
            brandPlaceholderEn: 'e.g. Yamaha, Honda, Suzuki, Bajaj, TVS, Hero...',
            modelLabelBn: 'বাইকের মডেল ও ভ্যারিয়েন্ট (Bike Model & Variant)',
            modelLabelEn: 'Bike Model & Variant',
            modelPlaceholderBn: 'যেমন: R15 V4, FZ-S V3, Pulsar N160, Apache 4V...',
            modelPlaceholderEn: 'e.g. R15 V4, FZ-S V3, Pulsar N160, Apache 4V...',
            titlePlaceholderBn: 'যেমন: ইয়ামাহা আর১৫ ভি৪ রেসিং ব্লু - ডুয়াল চ্যানেল এবিএস (২০২৩)',
            titlePlaceholderEn: 'e.g. Yamaha R15 V4 Racing Blue - Dual Channel ABS (2023 Model)'
          };
        } else if (vehicleSubCategory === 'bicycles') {
          return {
            brandLabelBn: 'বাইসাইকেলের ব্র্যান্ড (Bicycle Brand)',
            brandLabelEn: 'Bicycle Brand',
            brandPlaceholderBn: 'যেমন: Veloce, Duranta, Phoenix, Core, Trek, Giant...',
            brandPlaceholderEn: 'e.g. Veloce, Duranta, Phoenix, Core, Trek...',
            modelLabelBn: 'সাইকেলের মডেল ও গিয়ার (Cycle Model & Gear)',
            modelLabelEn: 'Cycle Model & Gear',
            modelPlaceholderBn: 'যেমন: Legion 10, Outrage 601, Gladiator 21-Speed...',
            modelPlaceholderEn: 'e.g. Legion 10, Outrage 601, Gladiator...',
            titlePlaceholderBn: 'যেমন: ভেলোচে লিজিয়ন ১০ অ্যালয় ২১-স্পিড হাইড্রোলিক মাউন্টেন সাইকেল',
            titlePlaceholderEn: 'e.g. Veloce Legion 10 Alloy 21-Speed Hydraulic Mountain Bike'
          };
        } else if (vehicleSubCategory === 'others') {
          return {
            brandLabelBn: 'বাণিজ্যিক ক্যাটাগরি / ব্র্যান্ড (Vehicle Brand / Type)',
            brandLabelEn: 'Vehicle Brand / Type',
            brandPlaceholderBn: 'যেমন: Mahindra, Tata, Ashok Leyland, Bajaj CNG, Mishuk...',
            brandPlaceholderEn: 'e.g. Mahindra, Tata, Ashok Leyland, Bajaj CNG...',
            modelLabelBn: 'মডেল ও ক্যাপাসিটি (Model & Capacity)',
            modelLabelEn: 'Model & Capacity',
            modelPlaceholderBn: 'যেমন: Bolero Maxi Truck, Ace Mega 1-Ton, CNG Auto...',
            modelPlaceholderEn: 'e.g. Bolero Maxi Truck, Ace Mega 1-Ton, CNG Auto...',
            titlePlaceholderBn: 'যেমন: মাহিন্দ্রা বোলেরো ম্যাক্সি ট্রাক প্লাস ১.২ টন পিকআপ (রানিং কন্ডিশন)',
            titlePlaceholderEn: 'e.g. Mahindra Bolero Maxi Truck Plus 1.2-Ton Pickup'
          };
        }
        return {
          brandLabelBn: 'গাড়ির ব্র্যান্ড (Car Brand)',
          brandLabelEn: 'Car Brand / Manufacturer',
          brandPlaceholderBn: 'যেমন: Toyota, Honda, Nissan, Hyundai, Mitsubishi...',
          brandPlaceholderEn: 'e.g. Toyota, Honda, Nissan, Hyundai, Mitsubishi...',
          modelLabelBn: 'গাড়ির মডেল ও গ্রেড (Car Model & Grade)',
          modelLabelEn: 'Car Model & Grade',
          modelPlaceholderBn: 'যেমন: Premio F Superior, Axio Hybrid, Vezel...',
          modelPlaceholderEn: 'e.g. Premio F Superior, Axio Hybrid, Vezel...',
          titlePlaceholderBn: 'যেমন: টয়োটা এক্সিও হাইব্রিড ডব্লিউএক্সবি প্যাকেজ (২০২০ ফ্রেশ কন্ডিশন)',
          titlePlaceholderEn: 'e.g. Toyota Axio Hybrid WxB Package (2020 Fresh Condition)'
        };
      case 'mobiles':
        return {
          brandLabelBn: 'ব্র্যান্ড (Brand)',
          brandLabelEn: 'Brand / Manufacturer',
          brandPlaceholderBn: 'যেমন: Samsung, Apple, Vivo, Xiaomi...',
          brandPlaceholderEn: 'e.g. Samsung, Apple, Vivo, Xiaomi...',
          modelLabelBn: 'মডেল ও ভ্যারিয়েন্ট (Model & Variant)',
          modelLabelEn: 'Model & Variant',
          modelPlaceholderBn: 'যেমন: S24 Ultra, iPhone 15 Pro Max...',
          modelPlaceholderEn: 'e.g. S24 Ultra, iPhone 15 Pro Max...',
          titlePlaceholderBn: 'যেমন: স্যামসাং গ্যালাক্সি এস২৪ আল্ট্রা ৫জি - ১২জিবি/৫১২জিবি (অফিসিয়াল)',
          titlePlaceholderEn: 'e.g. Samsung Galaxy S24 Ultra 5G - 12GB/512GB (Official Warranty)'
        };
      case 'electronics':
      case 'home_appliances':
        return {
          brandLabelBn: 'ব্র্যান্ড (Brand)',
          brandLabelEn: 'Brand / Manufacturer',
          brandPlaceholderBn: 'যেমন: Apple, Walton, LG, Singer, Sony...',
          brandPlaceholderEn: 'e.g. Apple, Walton, LG, Singer, Sony...',
          modelLabelBn: 'মডেল ও ক্যাটাগরি (Model & Type)',
          modelLabelEn: 'Model & Type',
          modelPlaceholderBn: 'যেমন: MacBook Air M2, 252L Inverter Fridge...',
          modelPlaceholderEn: 'e.g. MacBook Air M2, 252L Inverter Fridge...',
          titlePlaceholderBn: 'যেমন: ওয়ালটন ২৫২ লিটার নন-ফ্রস্ট ইনভার্টার রেফ্রিজারেটর',
          titlePlaceholderEn: 'e.g. Walton 252 Liter Direct Cool Non-Frost Refrigerator'
        };
      case 'seeking_work':
        return {
          brandLabelBn: 'পেশার ক্ষেত্র / দক্ষতা (Job Sector / Skill)',
          brandLabelEn: 'Preferred Job Sector / Skill',
          brandPlaceholderBn: 'যেমন: অ্যাকাউন্টস, সেলস, আইটি, ড্রাইভিং...',
          brandPlaceholderEn: 'e.g. Accounts, Sales, IT, Driving...',
          modelLabelBn: 'অভিজ্ঞতা ও শিক্ষাগত যোগ্যতা (Experience & Education)',
          modelLabelEn: 'Experience & Qualification',
          modelPlaceholderBn: 'যেমন: ৩ বছর অভিজ্ঞতা, বিবিএ/বিএসসি...',
          modelPlaceholderEn: 'e.g. 3 Years Experience, BBA/BSc...',
          titlePlaceholderBn: 'যেমন: অ্যাকাউন্টস ও ফিন্যান্স অফিসার পদে চাকরি প্রত্যাশী (৩ বছর অভিজ্ঞতা)',
          titlePlaceholderEn: 'e.g. Seeking Position as Accounts Officer (3 Years Experience)'
        };
      case 'business_industry':
      case 'business_equipment':
        return {
          brandLabelBn: 'ব্র্যান্ড / প্রতিষ্ঠান (Brand / Manufacturer)',
          brandLabelEn: 'Brand / Manufacturer',
          brandPlaceholderBn: 'যেমন: Juki, Epson, Brother, Local Factory...',
          brandPlaceholderEn: 'e.g. Juki, Epson, Brother, Industrial...',
          modelLabelBn: 'মডেল ও ক্যাপাসিটি (Model / Capacity)',
          modelLabelEn: 'Model / Capacity',
          modelPlaceholderBn: 'যেমন: ইন্ডাস্ট্রিয়াল সেলাই মেশিন, পিওএস সিস্টেম...',
          modelPlaceholderEn: 'e.g. Industrial Sewing Machine, POS System...',
          titlePlaceholderBn: 'যেমন: হেভি ডিউটি ইন্ডাস্ট্রিয়াল মেশিন ও বাণিজ্যিক সরঞ্জাম',
          titlePlaceholderEn: 'e.g. Heavy Duty Commercial Machine & Business Equipment'
        };
      default:
        return {
          brandLabelBn: 'ব্র্যান্ড / প্রস্তুতকারক (Brand)',
          brandLabelEn: 'Brand / Manufacturer',
          brandPlaceholderBn: 'যেমন: ব্র্যান্ড নাম লিখুন...',
          brandPlaceholderEn: 'e.g. Enter brand name...',
          modelLabelBn: 'মডেল / টাইপ (Model / Type)',
          modelLabelEn: 'Model / Type',
          modelPlaceholderBn: 'যেমন: পণ্যের মডেল লিখুন...',
          modelPlaceholderEn: 'e.g. Enter product model...',
          titlePlaceholderBn: 'যেমন: আকর্ষণীয় মূল্যে ভালো মানের সেরা পণ্য বিক্রয়',
          titlePlaceholderEn: 'e.g. High Quality Product for Sale at Best Price'
        };
    }
  };

  const fieldLabels = getCategoryFieldLabels(category);

  // Scroll window to top whenever step changes (e.g. going to Step 2, Step 3, Step 4, or Back)
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [step]);

  // Load editing product data if editingAd is present
  useEffect(() => {
    if (editingAd) {
      setStep(2);
      setTitle(editingAd.title || '');
      setPrice(editingAd.price ? String(editingAd.price) : '');
      setCategory(editingAd.category || 'mobiles');
      setSubCategory(editingAd.subCategory || '');
      setSecondLevelCategory(editingAd.secondLevelCategory || '');
      if (editingAd.subCategory === 'motorcycles_scooters' || editingAd.subCategory === 'scooters' || editingAd.subCategory === 'vespa') {
        setVehicleSubCategory('motorbikes');
      } else if (editingAd.subCategory === 'bicycles') {
        setVehicleSubCategory('bicycles');
      } else if (editingAd.subCategory && editingAd.subCategory !== 'cars' && editingAd.category === 'vehicles') {
        setVehicleSubCategory('others');
      } else if (editingAd.category === 'vehicles') {
        setVehicleSubCategory('cars');
      }
      setDescription(editingAd.description || '');
      setCondition(editingAd.condition || 'used_good');
      setIsNegotiable(editingAd.isNegotiable ?? true);
      if (editingAd.images && editingAd.images.length > 0) {
        setImages(editingAd.images);
      }
      if (editingAd.brand) setBrand(editingAd.brand);
      if (editingAd.model) setModel(editingAd.model);
      if (editingAd.warranty) setWarranty(editingAd.warranty);
      if (editingAd.features) setSelectedFeatures(editingAd.features);
      if (editingAd.seller?.phone) setPhone(editingAd.seller.phone);
      // Privacy rule: default is hidden (false) unless explicitly enabled
      const isExplicitlyVisible = editingAd.showPhoneNumber === true ||
        editingAd.seller?.showPhoneNumber === true ||
        (editingAd.seller?.hidePhone === false && editingAd.seller?.showPhoneNumber !== false);
      setShowPhoneToBuyers(Boolean(isExplicitlyVisible));
    }
  }, [editingAd]);

  // Category specific specs
  const [ram, setRam] = useState('');
  const [storage, setStorage] = useState('');
  const [processor, setProcessor] = useState('');
  const [camera, setCamera] = useState('');
  const [battery, setBattery] = useState('');
  const [displayType, setDisplayType] = useState('');
  const [mileage, setMileage] = useState('');
  const [engineCc, setEngineCc] = useState('');
  const [fuelType, setFuelType] = useState('');
  const [sqft, setSqft] = useState('');
  const [bedrooms, setBedrooms] = useState('');
  const [bathrooms, setBathrooms] = useState('');
  const [facing, setFacing] = useState('');
  const [color, setColor] = useState('');
  const [author, setAuthor] = useState('');

  // Additional category specific state fields
  const [clothingSize, setClothingSize] = useState('');
  const [fabricMaterial, setFabricMaterial] = useState('');
  const [furnitureMaterial, setFurnitureMaterial] = useState('');
  const [applianceCapacity, setApplianceCapacity] = useState('');
  const [jobType, setJobType] = useState('');
  const [jobSalary, setJobSalary] = useState('');
  const [educationClass, setEducationClass] = useState('');
  const [serviceArea, setServiceArea] = useState('');

  // Baby & Kids specific fields
  const [babyAgeGroup, setBabyAgeGroup] = useState('');
  const [babyGender, setBabyGender] = useState('');
  const [babyItemType, setBabyItemType] = useState('');
  const [babySafetyMaterial, setBabySafetyMaterial] = useState('');

  // Reset brand/model and ALL specs when category changes
  useEffect(() => {
    if (!editingAd) {
      setBrand('');
      setModel('');
      setIsCustomBrand(false);
      setIsCustomModel(false);

      // Clean reset specs to avoid cross-category leaks
      setRam('');
      setStorage('');
      setProcessor('');
      setCamera('');
      setBattery('');
      setDisplayType('');
      setMileage('');
      setEngineCc('');
      setFuelType('');
      setSqft('');
      setBedrooms('');
      setBathrooms('');
      setFacing('');
      setColor('');
      setAuthor('');
      setClothingSize('');
      setFabricMaterial('');
      setFurnitureMaterial('');
      setApplianceCapacity('');
      setJobType('');
      setJobSalary('');
      setEducationClass('');
      setServiceArea('');
      setBabyAgeGroup('');
      setBabyGender('');
      setBabyItemType('');
      setBabySafetyMaterial('');

      // Auto-load default features for new category
      const currentFeats = CATEGORY_FEATURES_MAP[category] || CATEGORY_FEATURES_MAP['default'];
      setSelectedFeatures(currentFeats.slice(0, 3).map(f => language === 'bn' ? f.bn : f.en));
    }
  }, [category, editingAd]);

  // Selected Item Features
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([
    'অরিজিনাল ইনভয়েস/ক্যাশ মেমো আছে',
    'বক্স ও অরিজিনাল চার্জার সহ',
    'অফিসিয়াল ব্রাঞ্চ ওয়ারেন্টি রয়েছে'
  ]);
  const [showMoreAdOptions, setShowMoreAdOptions] = useState(false);
  const [draftSavedMessage, setDraftSavedMessage] = useState(false);

  // Real Photo Upload state (min 1, max 5)
  const [images, setImages] = useState<string[]>([]);
  const [imageError, setImageError] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);

  // Active Paid Ad Payment Methods (Default: bKash, Nagad, Rocket active; Upay & Bank only if Admin activates)
  type PaidPayMethod = 'bkash' | 'nagad' | 'rocket' | 'upay' | 'bank';
  const enabledPayMethods: PaidPayMethod[] = [
    ...(paymentAccounts?.bkashEnabled !== false ? (['bkash'] as const) : []),
    ...(paymentAccounts?.nagadEnabled !== false ? (['nagad'] as const) : []),
    ...(paymentAccounts?.rocketEnabled !== false ? (['rocket'] as const) : []),
    ...(paymentAccounts?.upayEnabled === true ? (['upay'] as const) : []),
    ...(paymentAccounts?.bankAccount?.isEnabled === true ? (['bank'] as const) : []),
  ];
  const availablePayMethods: PaidPayMethod[] =
    enabledPayMethods.length > 0 ? enabledPayMethods : ['bkash', 'nagad', 'rocket'];

  const [payMethod, setPayMethod] = useState<PaidPayMethod>(availablePayMethods[0]);
  const [featuredPlan, setFeaturedPlan] = useState<'7' | '30'>('7');
  const [senderNumber, setSenderNumber] = useState('');
  const [trxId, setTrxId] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [copiedNumber, setCopiedNumber] = useState(false);
  const [isLiveCameraOpen, setIsLiveCameraOpen] = useState(false);

  useEffect(() => {
    if (!availablePayMethods.includes(payMethod)) {
      setPayMethod(availablePayMethods[0]);
    }
  }, [
    paymentAccounts?.bkashEnabled,
    paymentAccounts?.nagadEnabled,
    paymentAccounts?.rocketEnabled,
    paymentAccounts?.upayEnabled,
    paymentAccounts?.bankAccount?.isEnabled,
  ]);

  // Monthly Free Ad Quota check (5 ads/month across 5 categories, max 1 per category)
  const freeQuota = checkMonthlyFreeAdQuota(
    products || [],
    currentUser?.id,
    currentUser?.phone,
    category,
    language
  );

  const getPaymentNumber = (method: PaidPayMethod) => {
    if (method === 'bkash') return paymentAccounts?.bkashNumber || '01723230230';
    if (method === 'nagad') return paymentAccounts?.nagadNumber || '01723230230';
    if (method === 'upay') return paymentAccounts?.upayNumber || '01723230230';
    if (method === 'bank') return paymentAccounts?.bankAccount?.accountNumber || '2050 3928 1000 9281';
    return paymentAccounts?.rocketNumber || '01533830784';
  };

  const currentPaymentNumber = getPaymentNumber(payMethod);

  const handleCopyNumber = () => {
    navigator.clipboard.writeText(currentPaymentNumber);
    setCopiedNumber(true);
    setTimeout(() => setCopiedNumber(false), 2500);
  };

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const readAndCompressImage = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      // Direct FileReader approach - 100% compatible with Android WebViews, Cordova, Flutter & mobile browsers
      const reader = new FileReader();
      reader.onload = (e) => {
        const rawDataUrl = (e.target?.result as string) || '';
        if (!rawDataUrl) {
          resolve('');
          return;
        }

        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            let width = img.width;
            let height = img.height;
            const maxDim = 800;

            if (width > maxDim || height > maxDim) {
              if (width > height) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              } else {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
            }

            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0, width, height);
              let compressedUrl = '';
              try {
                compressedUrl = canvas.toDataURL('image/webp', 0.70);
                if (!compressedUrl.startsWith('data:image/webp')) {
                  compressedUrl = canvas.toDataURL('image/jpeg', 0.70);
                }
              } catch {
                compressedUrl = canvas.toDataURL('image/jpeg', 0.70);
              }
              resolve(compressedUrl || rawDataUrl);
            } else {
              resolve(rawDataUrl);
            }
          } catch {
            resolve(rawDataUrl);
          }
        };

        img.onerror = () => {
          // Fallback to rawDataUrl directly if image element fail to render
          resolve(rawDataUrl);
        };

        img.src = rawDataUrl;
      };

      reader.onerror = () => {
        resolve('');
      };

      reader.readAsDataURL(file);
    });
  };

  const effectiveSubCategory =
    subCategory ||
    (category === 'vehicles'
      ? vehicleSubCategory === 'motorbikes'
        ? 'motorcycles_scooters'
        : vehicleSubCategory === 'bicycles'
        ? 'bicycles'
        : vehicleSubCategory === 'cars'
        ? 'cars'
        : ''
      : '');

  const processImageFiles = async (filesArray: File[]) => {
    setImageError('');
    if (images.length + filesArray.length > 5) {
      setImageError(language === 'bn' ? '⚠️ সর্বোচ্চ ৫টি ছবি আপলোড করা যাবে।' : '⚠️ Maximum 5 photos allowed.');
    }

    const allowedCount = Math.min(filesArray.length, 5 - images.length);
    if (allowedCount <= 0) return;

    try {
      const loadedUrls = await Promise.all(
        filesArray.slice(0, allowedCount).map(file => readAndCompressImage(file))
      );
      const validUrls = loadedUrls.filter(url => url.length > 0);
      if (validUrls.length === 0) {
        setImageError(language === 'bn' ? 'ছবি পড়তে সমস্যা হয়েছে। আবার চেষ্টা করুন।' : 'Could not read image files. Please try again.');
        return;
      }

      const clientCheck = validateAdImagesClient({
        title,
        category,
        subCategory: effectiveSubCategory,
        secondLevelCategory,
        brand,
        images: validUrls,
        existingProducts: products || [],
        currentAdId: editingAd?.id,
      });
      if (!clientCheck.valid) {
        setImageError(language === 'bn' ? (clientCheck.reasonBn || '') : (clientCheck.reasonEn || ''));
        return;
      }

      // Optional online server/AI check for mismatching product uploads (fails open gracefully when offline/unconfigured)
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const resp = await fetch('/api/products/validate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            title,
            category,
            subCategory: effectiveSubCategory,
            secondLevelCategory,
            brand,
            images: [validUrls[0]],
            currentAdId: editingAd?.id,
          }),
        });
        clearTimeout(timer);
        if (resp.ok) {
          const checkData = await resp.json();
          if (checkData && checkData.valid === false) {
            setImageError(
              language === 'bn'
                ? (checkData.reasonBn || '⚠️ আপলোডকৃত ছবিটি নির্বাচিত পণ্যের সাথে মিলছে না।')
                : (checkData.reasonEn || '⚠️ Uploaded photo does not match the selected product.')
            );
            return;
          }
        }
      } catch {
        // Offline or server busy: client deterministic validation already passed cleanly
      }

      setImages(prev => [...prev, ...validUrls]);
    } catch {
      setImageError(
        language === 'bn'
          ? 'ছবি প্রসেস করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।'
          : 'Failed to process photos. Please try again.'
      );
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const filesArray = Array.from(files) as File[];
    processImageFiles(filesArray);
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;
    const rawFiles = Array.from(files) as File[];
    const filesArray = rawFiles.filter(f => f.type.startsWith('image/'));
    if (filesArray.length === 0) {
      setImageError(language === 'bn' ? 'শুধুমাত্র ছবি ফাইল (JPEG, PNG, WebP) আপলোড করুন।' : 'Please drop valid image files only.');
      return;
    }
    processImageFiles(filesArray);
  };

  const handleRemoveImage = (index: number) => {
    setImages(prev => prev.filter((_, i) => i !== index));
  };

  const handleSetAsThumbnail = (index: number) => {
    if (index === 0) return;
    setImages(prev => {
      const selected = prev[index];
      const remaining = prev.filter((_, i) => i !== index);
      return [selected, ...remaining];
    });
  };

  const handleGoToStep3 = (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    // 1. Validate Product Title (Mandatory manual text input)
    if (!title || !title.trim()) {
      setTitleError(
        language === 'bn'
          ? '⚠️ বিজ্ঞাপনের শিরোনাম লেখা বাধ্যতামূলক!'
          : '⚠️ Advertisement title is required.'
      );
      window.scrollTo({ top: 250, behavior: 'smooth' });
      return;
    }
    setTitleError('');

    // 2. Validate Price (Mandatory)
    const numericPrice = parseFloat(price);
    if (!price || !price.trim() || isNaN(numericPrice) || numericPrice <= 0) {
      setPriceError(
        language === 'bn'
          ? '⚠️ দ্রব্যের মূল্য (Price) পূরণ করা বাধ্যতামূলক! সঠিক টাকার পরিমাণ লিখুন।'
          : '⚠️ Item price is strictly mandatory! Please enter a valid price.'
      );
      window.scrollTo({ top: 350, behavior: 'smooth' });
      return;
    }
    setPriceError('');

    // 3. Validate mobile number field (required)
    const phoneCheck = validateBangladeshiPhone(phone, language);
    if (!phoneCheck.isValid) {
      setPhoneError(phoneCheck.error || (language === 'bn'
        ? '⚠️ বিজ্ঞাপন পোস্ট করার জন্য সঠিক ১১ ডিজিটের মোবাইল নম্বর দেওয়া বাধ্যতামূলক!'
        : '⚠️ A valid 11-digit mobile number is required to post an ad!'));
      return;
    }
    setPhoneError('');

    // 4. Validate Images (at least 1, first photo is thumbnail + relevance & duplicate guard)
    const imageCheck = validateAdImagesClient({
      title,
      category,
      subCategory: effectiveSubCategory,
      secondLevelCategory,
      brand,
      images,
      existingProducts: products || [],
      currentAdId: editingAd?.id,
    });
    if (!imageCheck.valid) {
      setImageError(
        language === 'bn'
          ? (imageCheck.reasonBn || '⚠️ বিজ্ঞাপনে পণ্যের অন্তত ১টি সঠিক ছবি আপলোড করা আবশ্যক!')
          : (imageCheck.reasonEn || '⚠️ Please upload at least 1 valid photo for your ad!')
      );
      window.scrollTo({ top: 120, behavior: 'smooth' });
      return;
    }
    setImageError('');
    setStep(3);
  };

  const handleSubmitAd = (e: React.FormEvent) => {
    e.preventDefault();

    if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
      openAuthModal('post-ad');
      return;
    }

    const submitImgCheck = validateAdImagesClient({
      title,
      category,
      subCategory: effectiveSubCategory,
      secondLevelCategory,
      brand,
      images,
      existingProducts: products || [],
      currentAdId: editingAd?.id,
    });
    if (!submitImgCheck.valid) {
      setPaymentError(
        language === 'bn'
          ? (submitImgCheck.reasonBn || '⚠️ সঠিক পণ্যের ছবি আপলোড করুন।')
          : (submitImgCheck.reasonEn || '⚠️ Please upload valid product photos.')
      );
      return;
    }

    // 1. Check Monthly Free Ad Quota (5 free ads total/month across 5 categories, max 1 per category)
    if (!editingAd && adType === 'regular') {
      const quota = checkMonthlyFreeAdQuota(products || [], currentUser?.id, currentUser?.phone, category, language);
      if (!quota.canPostFree) {
        setPaymentError(language === 'bn' ? quota.messageBn! : quota.messageEn!);
        return;
      }
    }

    // 2. Validate paid ad details if adType is urgent or featured
    if (adType !== 'regular') {
      const phoneValidation = validateBangladeshiPhone(senderNumber, language);
      if (!phoneValidation.isValid) {
        setPaymentError(
          language === 'bn'
            ? 'পেইড বিজ্ঞাপনের জন্য সঠিক ১১ ডিজিটের বিকাশ/নগদ/রকেট সেন্ডার মোবাইল নম্বর লিখুন (যেমন: 017XXXXXXXX)'
            : 'Please enter a valid 11-digit bKash/Nagad/Rocket sender phone number'
        );
        return;
      }

      const trxValidation = validateTransactionId(payMethod, trxId, products || [], language);
      if (!trxValidation.isValid) {
        setPaymentError(trxValidation.error!);
        return;
      }
    }

    setPaymentError('');

    const specs: Record<string, string> = {};

    // Only collect specs that match the active category
    if (category === 'mobiles' || category === 'electronics') {
      if (brand) specs[language === 'bn' ? 'ব্র্যান্ড' : 'Brand'] = brand;
      if (model) specs[language === 'bn' ? 'মডেল' : 'Model'] = model;
      if (ram) specs['RAM'] = ram;
      if (storage) specs[language === 'bn' ? 'স্টোরেজ' : 'Storage'] = storage;
      if (processor) specs[language === 'bn' ? 'প্রসেসর / চিপসেট' : 'Processor'] = processor;
      if (category === 'mobiles') {
        if (camera) specs[language === 'bn' ? 'ক্যামেরা' : 'Camera'] = camera;
        if (battery) specs[language === 'bn' ? 'ব্যাটারি' : 'Battery'] = battery;
        if (displayType) specs[language === 'bn' ? 'ডিসপ্লে' : 'Display'] = displayType;
      }
    } else if (category === 'vehicles' || category === 'cars' || category === 'car' || category === 'motorcycles' || category === 'bike' || category === 'bikes') {
      const subCategoryLabel =
        vehicleSubCategory === 'motorbikes' ? (language === 'bn' ? 'মোটরসাইকেল ও স্কুটার' : 'Motorbike & Scooter') :
        vehicleSubCategory === 'bicycles' ? (language === 'bn' ? 'বাইসাইকেল' : 'Bicycle') :
        vehicleSubCategory === 'others' ? (language === 'bn' ? 'বাণিজ্যিক ও অন্যান্য যানবাহন' : 'Commercial & Others') :
        (language === 'bn' ? 'কার ও এসইউভি' : 'Car & SUV');
      specs[language === 'bn' ? 'যানবাহনের ধরন' : 'Vehicle Type'] = subCategoryLabel;
      if (brand) specs[language === 'bn' ? 'ব্র্যান্ড' : 'Brand'] = brand;
      if (model) specs[language === 'bn' ? 'মডেল' : 'Model'] = model;
      if (mileage) specs[language === 'bn' ? 'কিলোমিটার (মাইলেজ)' : 'Mileage / Odometer'] = mileage;
      if (engineCc) specs[language === 'bn' ? 'ইঞ্জিন ক্ষমতা (CC)' : 'Engine Capacity'] = engineCc;
      if (fuelType) specs[language === 'bn' ? 'ফুয়েল টাইপ' : 'Fuel Type'] = fuelType;
    } else if (category === 'property') {
      if (sqft) specs[language === 'bn' ? 'সাইজ' : 'Size'] = sqft;
      if (bedrooms) specs[language === 'bn' ? 'বেডরুম' : 'Bedrooms'] = bedrooms;
      if (bathrooms) specs[language === 'bn' ? 'বাথরুম' : 'Bathrooms'] = bathrooms;
      if (facing) specs[language === 'bn' ? 'ফেস বা মুখ' : 'Facing'] = facing;
    } else if (category === 'fashion') {
      if (brand) specs[language === 'bn' ? 'ব্র্যান্ড' : 'Brand'] = brand;
      if (model) specs[language === 'bn' ? 'মডেল / ধরন' : 'Type / Model'] = model;
      if (clothingSize) specs[language === 'bn' ? 'সাইজ' : 'Size'] = clothingSize;
      if (fabricMaterial) specs[language === 'bn' ? 'ফেব্রিক্স / উপাদান' : 'Material'] = fabricMaterial;
      if (color) specs[language === 'bn' ? 'কালার / রঙ' : 'Color'] = color;
    } else if (category === 'home_furniture' || category === 'furniture') {
      if (brand) specs[language === 'bn' ? 'ব্র্যান্ড' : 'Brand'] = brand;
      if (model) specs[language === 'bn' ? 'মডেল / ধরন' : 'Type / Model'] = model;
      if (furnitureMaterial) specs[language === 'bn' ? 'উপাদান (Material)' : 'Material'] = furnitureMaterial;
      if (color) specs[language === 'bn' ? 'কালার / রঙ' : 'Color'] = color;
    } else if (category === 'home_appliances') {
      if (brand) specs[language === 'bn' ? 'ব্র্যান্ড' : 'Brand'] = brand;
      if (model) specs[language === 'bn' ? 'মডেল' : 'Model'] = model;
      if (applianceCapacity) specs[language === 'bn' ? 'ক্যাপাসিটি / পাওয়ার' : 'Capacity'] = applianceCapacity;
    } else if (category === 'books_sports' || category === 'books') {
      if (brand) specs[language === 'bn' ? 'ব্র্যান্ড / বিভাগ' : 'Brand / Category'] = brand;
      if (model) specs[language === 'bn' ? 'মডেল / ধরন' : 'Type / Model'] = model;
      if (author) specs[language === 'bn' ? 'লেখক / ধরন' : 'Author / Type'] = author;
    } else if (category === 'jobs') {
      if (brand) specs[language === 'bn' ? 'বিভাগ' : 'Sector'] = brand;
      if (model) specs[language === 'bn' ? 'পদের নাম' : 'Position'] = model;
      if (jobType) specs[language === 'bn' ? 'চাকরির ধরণ' : 'Job Type'] = jobType;
      if (jobSalary) specs[language === 'bn' ? 'বেতন' : 'Salary'] = jobSalary;
    } else if (category === 'education') {
      if (brand) specs[language === 'bn' ? 'ধরন' : 'Type'] = brand;
      if (model) specs[language === 'bn' ? 'বিষয় / কোর্স' : 'Subject / Course'] = model;
      if (educationClass) specs[language === 'bn' ? 'শ্রেণী / লেভেল' : 'Class / Level'] = educationClass;
    } else if (category === 'services' || category === 'repair_construction') {
      if (brand) specs[language === 'bn' ? 'সেবার বিভাগ' : 'Category'] = brand;
      if (model) specs[language === 'bn' ? 'প্যাকেজ / কাজ' : 'Package / Work'] = model;
      if (serviceArea) specs[language === 'bn' ? 'সার্ভিস এরিয়া' : 'Service Area'] = serviceArea;
    } else if (category === 'baby_kids' || category === 'baby') {
      if (brand) specs[language === 'bn' ? 'ব্র্যান্ড' : 'Brand'] = brand;
      if (model) specs[language === 'bn' ? 'মডেল / ধরন' : 'Item / Model'] = model;
      if (babyAgeGroup) specs[language === 'bn' ? 'বয়স সীমানা' : 'Age Group'] = babyAgeGroup;
      if (babyGender) specs[language === 'bn' ? 'লিঙ্গ' : 'Gender Target'] = babyGender;
      if (babyItemType) specs[language === 'bn' ? 'আইটেম ক্যাটাগরি' : 'Item Type'] = babyItemType;
      if (babySafetyMaterial) specs[language === 'bn' ? 'উপাদান ও সেফটি' : 'Safety Material'] = babySafetyMaterial;
      if (color) specs[language === 'bn' ? 'কালার / রঙ' : 'Color'] = color;
    } else {
      if (brand) specs[language === 'bn' ? 'ব্র্যান্ড' : 'Brand'] = brand;
      if (model) specs[language === 'bn' ? 'মডেল / ধরন' : 'Model / Variety'] = model;
      if (color) specs[language === 'bn' ? 'কালার / রঙ' : 'Color'] = color;
    }

    const amount = adType === 'urgent' ? 49 : adType === 'featured' ? (featuredPlan === '7' ? 99 : 199) : 0;

    const phoneResult = validateBangladeshiPhone(phone, language);
    const finalPhone = phoneResult.isValid ? phoneResult.normalized : phone.trim();

    const adPayload = {
      title: title || (language === 'bn' ? 'আকর্ষণীয় প্রোডাক্ট সেল' : 'Featured Market Deal'),
      titleBn: title,
      category,
      ...(effectiveSubCategory ? { subCategory: effectiveSubCategory } : {}),
      ...(secondLevelCategory ? { secondLevelCategory } : {}),
      price: Number(price) || 5000,
      isNegotiable,
      condition,
      images,
      description: description || (language === 'bn' ? 'উৎকৃষ্ট মানের ব্যবহৃত প্রোডাক্ট।' : 'High quality item.'),
      descriptionBn: description,
      location: { division, district, thana },
      adType,
      isDeliveryAvailable,
      warranty,
      features: selectedFeatures,
      paymentInfo: adType !== 'regular' ? {
        method: payMethod,
        senderNumber,
        trxId,
        amount
      } : undefined,
      specifications: specs,
      showPhoneNumber: showPhoneToBuyers,
      seller: (() => {
        const baseSeller =
          editingAd && editingAd.seller && !isAdminOrSuperAdminSeller(editingAd.seller, editingAd.sellerId)
            ? {
                ...editingAd.seller,
                phone: finalPhone || editingAd.seller.phone,
                hidePhone: !showPhoneToBuyers,
                showPhoneNumber: showPhoneToBuyers,
                location: { division, district, thana },
              }
            : {
                id: currentUser.id,
                name: currentUser.name || 'MarketBD Seller',
                avatar: currentUser.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
                phone: finalPhone,
                hidePhone: !showPhoneToBuyers,
                showPhoneNumber: showPhoneToBuyers,
                email: currentUser.email || '',
                memberSince: currentUser.memberSince || '2026',
                location: { division, district, thana },
                isVerified: currentUser.isVerified ?? true,
                rating: 5.0,
                totalReviews: 1,
                badge: 'Verified Merchant',
              };
        return sanitizePublicSeller(baseSeller, {
          adId: editingAd?.id,
          sellerId: baseSeller.id,
          location: { division, district, thana },
          showPhoneNumber: showPhoneToBuyers,
        });
      })(),
    };

    if (editingAd) {
      updateExistingAd(editingAd.id, adPayload);
    } else {
      const newAd = addNewAd(adPayload);
      setSelectedProduct(newAd);

      if (adType !== 'regular' && amount > 0 && trxId.trim()) {
        const paymentMethodMap: Record<PaidPayMethod, PaymentMethod> = {
          bkash: 'bKash',
          nagad: 'Nagad',
          rocket: 'Rocket',
          upay: 'Upay',
          bank: 'Bank',
        };
        submitManualPayment({
          orderId: newAd.id,
          userId: currentUser.id,
          customerName: currentUser.name || 'MarketBD Seller',
          customerMobile: finalPhone,
          customerEmail: currentUser.email || undefined,
          paymentMethod: paymentMethodMap[payMethod] || 'bKash',
          recipientAccountNumber: currentPaymentNumber,
          senderMobileNumber: senderNumber.trim(),
          transactionId: trxId.trim(),
          submittedAmount: amount,
          expectedAmount: amount,
          customerNote:
            adType === 'urgent'
              ? 'Urgent Ad Boost (৳49)'
              : `Featured Ad (${featuredPlan === '7' ? '7 Days' : '30 Days'})`,
        }).catch(() => {});
      }
    }

    setStep(4);
  };

  if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
    return (
      <div className="max-w-2xl mx-auto py-12 px-4 text-center">
        <div className="bg-white dark:bg-slate-900 rounded-xl p-8 border border-slate-200 dark:border-slate-800 space-y-5">
          <div className="w-14 h-14 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto border border-emerald-200 dark:border-emerald-800">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {language === 'bn' ? 'বিজ্ঞাপন পোস্ট করতে প্রথমে লগইন করুন' : 'Log in first to post an ad'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-md mx-auto leading-relaxed">
              {language === 'bn'
                ? 'MarketBD.Net-তে সহজে বিজ্ঞাপন দিতে ও ক্রেতাদের মেসেজ পেতে আপনার অ্যাকাউন্টে লগইন করুন।'
                : 'To post ads and receive buyer inquiries on MarketBD.Net, please log in or create an account.'}
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={() => openAuthModal('post-ad')}
              className="w-full sm:w-auto px-7 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg transition flex items-center justify-center gap-2 text-sm cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{language === 'bn' ? 'লগইন / সাইনআপ করুন' : 'Log In / Register'}</span>
            </button>
            <button
              onClick={() => setActiveTab('home')}
              className="w-full sm:w-auto px-6 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium rounded-lg transition text-sm cursor-pointer"
            >
              {language === 'bn' ? 'হোমে ফিরে যান' : 'Back to Home'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto py-6 sm:py-8 px-4">
      {/* Compact Header & Bikroy-Style Stepper */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <button
            type="button"
            onClick={() => goBack(false)}
            className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer flex items-center gap-1.5 font-semibold text-xs"
            title={language === 'bn' ? 'পেছনে যান' : 'Go back'}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{language === 'bn' ? 'পেছনে যান' : 'Back'}</span>
          </button>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {language === 'bn' ? `ধাপ ${step} / ৪` : `Step ${step} of 4`}
          </span>
        </div>

        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 text-center">
          {language === 'bn'
            ? 'সহজে বিজ্ঞাপন পোস্ট করুন'
            : 'Post Your Ad Easily'}
        </h1>
        <p className="text-xs text-center text-slate-500 dark:text-slate-400 mt-1 mb-5">
          {language === 'bn'
            ? 'মাত্র কয়েক ধাপে আপনার পণ্য সারা বাংলাদেশের ক্রেতাদের কাছে পৌঁছে দিন'
            : 'Reach buyers across Bangladesh in a few simple steps'}
        </p>

        {/* Clean 3-Step Progress Bar */}
        <div className="flex items-center justify-center gap-2 max-w-md mx-auto text-xs font-semibold">
          <div className={`flex items-center gap-1.5 ${step >= 1 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${step >= 1 ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}`}>1</span>
            <span className="whitespace-nowrap">{language === 'bn' ? 'ক্যাটাগরি' : 'Category'}</span>
          </div>
          <div className={`flex-1 h-0.5 rounded ${step >= 2 ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'}`} />
          <div className={`flex items-center gap-1.5 ${step >= 2 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${step >= 2 ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}`}>2</span>
            <span className="whitespace-nowrap">{language === 'bn' ? 'তথ্য ও ছবি' : 'Details'}</span>
          </div>
          <div className={`flex-1 h-0.5 rounded ${step >= 3 ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'}`} />
          <div className={`flex items-center gap-1.5 ${step >= 3 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${step >= 3 ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}`}>3</span>
            <span className="whitespace-nowrap">{language === 'bn' ? 'প্রকাশ করুন' : 'Publish'}</span>
          </div>
        </div>
      </div>

      {/* DRAFT RESTORE BANNER */}
      {(() => {
        const rawDraft = safeStorage.getItem('marketbd_ad_draft');
        if (!rawDraft) return null;
        try {
          const draft = safeParseJSON<any>(rawDraft, null);
          if (!draft) return null;
          return (
            <div className="mb-5 p-3.5 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                    {language === 'bn' ? 'আগের খসড়া বিজ্ঞাপন পাওয়া গেছে' : 'Saved Draft Found'}
                  </h4>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    {draft.title || (language === 'bn' ? 'শিরোনামহীন খসড়া' : 'Untitled Draft')} {draft.savedAt ? `· ${draft.savedAt}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    if (draft.title) setTitle(draft.title);
                    if (draft.price) setPrice(draft.price);
                    if (draft.category) setCategory(draft.category);
                    if (draft.description) setDescription(draft.description);
                    if (draft.condition) setCondition(draft.condition);
                    if (draft.images && draft.images.length) setImages(draft.images);
                    if (draft.brand) setBrand(draft.brand);
                    if (draft.model) setModel(draft.model);
                    if (draft.phone) setPhone(draft.phone);
                    setStep(2);
                  }}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg text-xs transition cursor-pointer"
                >
                  {language === 'bn' ? 'চালিয়ে যান' : 'Resume'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    safeStorage.removeItem('marketbd_ad_draft');
                    setDraftSavedMessage(false);
                    setStep(1);
                  }}
                  className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:text-red-600 text-slate-600 dark:text-slate-300 font-medium rounded-lg text-xs transition cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Discard'}
                </button>
              </div>
            </div>
          );
        } catch {
          return null;
        }
      })()}

      {/* STEP 1: Clean 16-Category Selector (Bikroy-style direct 1-tap list) */}
      {step === 1 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl p-4 sm:p-6 border border-slate-200 dark:border-slate-800">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mb-1">
            {language === 'bn' ? 'একটি ক্যাটাগরি নির্বাচন করুন' : 'Choose a category'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            {language === 'bn' ? 'পণ্য বা সেবার ধরন অনুযায়ী নিচের তালিকা থেকে বেছে নিন' : 'Pick the category that best matches your item or service'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {CATEGORIES.map(cat => {
              const catImg = getCategoryImageUrl(cat.id, cat.image);
              const isSelected = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategory(cat.id);
                    setStep(2);
                  }}
                  className={`p-2.5 sm:p-3 rounded-xl border text-left transition flex items-center gap-3 hover:border-emerald-500 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 cursor-pointer min-h-[56px] ${
                    isSelected
                      ? 'border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/40'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="w-12 h-9 rounded-lg bg-[#F4F7FA] dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shrink-0 overflow-hidden">
                    <img
                      src={catImg}
                      alt={language === 'bn' ? cat.nameBn : cat.nameEn}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {language === 'bn' ? cat.nameBn : cat.nameEn}
                    </h3>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* STEP 2: Bikroy.com-Style Simplified Product Posting Form */}
      {step === 2 && (() => {
        const currentCatObj = CATEGORIES.find(c => c.id === category);
        const categoryName = currentCatObj
          ? (language === 'bn' ? currentCatObj.nameBn : currentCatObj.nameEn)
          : category;
        const isMobileOrAndroidApp =
          typeof navigator !== 'undefined' &&
          /MarketBDAndroidApp|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

        return (
          <form
            onSubmit={e => {
              e.preventDefault();
              handleGoToStep3();
            }}
            className="bg-white dark:bg-slate-900 rounded-xl p-4 sm:p-6 border border-slate-200 dark:border-slate-800 space-y-6"
          >
            {/* Top Category Bar */}
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <Tag className="w-4 h-4 text-emerald-600 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? 'নির্বাচিত ক্যাটাগরি' : 'Selected Category'}
                  </p>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                    {categoryName}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold hover:underline shrink-0 cursor-pointer"
              >
                {language === 'bn' ? 'পরিবর্তন করুন' : 'Change'}
              </button>
            </div>

            {/* 1. PHOTOS SECTION (Bikroy-style: Clear Take Photo & Upload Photo at top) */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`space-y-3 pb-6 border-b border-slate-100 dark:border-slate-800 transition-colors ${
                isDragging ? 'bg-emerald-50/50 dark:bg-emerald-950/20 rounded-xl p-3' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {language === 'bn' ? 'পণ্যের ছবি যোগ করুন (১ থেকে ৫টি)' : 'Add up to 5 photos'} <span className="text-red-500">*</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {language === 'bn'
                      ? 'প্রথম ছবিটি বিজ্ঞাপনের মূল কভার ছবি হিসেবে দেখাবে।'
                      : 'The first photo appears as the main cover image.'}
                  </p>
                </div>
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                  {images.length} / 5
                </span>
              </div>

              {imageError && (
                <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-700 dark:text-red-300 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{imageError}</span>
                </div>
              )}

              {/* Hidden Native File Inputs */}
              <input
                id="android-camera-file-input"
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={handleFileUpload}
              />
              <input
                id="android-gallery-file-input"
                ref={galleryInputRef}
                type="file"
                accept="image/*,image/jpeg,image/png,image/webp"
                multiple
                className="sr-only"
                onChange={handleFileUpload}
              />

              {/* Explicit Take Photo & Upload Photo Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (images.length >= 5) {
                      setImageError(language === 'bn' ? 'সর্বোচ্চ ৫টি ছবি আপলোড করা যাবে।' : 'Maximum 5 photos allowed.');
                      return;
                    }
                    setImageError('');
                    if (isMobileOrAndroidApp || !navigator.mediaDevices?.getUserMedia) {
                      cameraInputRef.current?.click();
                    } else {
                      setIsLiveCameraOpen(true);
                    }
                  }}
                  className="min-h-[48px] py-3 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-semibold text-xs sm:text-sm rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>{language === 'bn' ? 'ক্যামেরা দিয়ে ছবি তুলুন' : 'Take Photo'}</span>
                </button>

                <label
                  htmlFor="android-gallery-file-input"
                  onClick={(e) => {
                    if (images.length >= 5) {
                      e.preventDefault();
                      setImageError(language === 'bn' ? 'সর্বোচ্চ ৫টি ছবি আপলোড করা যাবে।' : 'Maximum 5 photos allowed.');
                    } else {
                      setImageError('');
                    }
                  }}
                  className="min-h-[48px] py-3 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 font-semibold text-xs sm:text-sm rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{language === 'bn' ? 'গ্যালারি থেকে আপলোড' : 'Upload Photo'}</span>
                </label>
              </div>

              {/* Photo Preview Thumbnails */}
              {images.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 pt-2">
                  {images.map((img, idx) => (
                    <div
                      key={idx}
                      className={`aspect-square rounded-xl overflow-hidden relative bg-slate-100 dark:bg-slate-800 ${
                        idx === 0
                          ? 'border-2 border-emerald-600'
                          : 'border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <WatermarkedImage src={img} alt={`Photo ${idx + 1}`} watermarkSize="sm" className="w-full h-full object-cover" />

                      {idx === 0 && (
                        <span className="absolute top-1.5 left-1.5 z-10 bg-emerald-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded pointer-events-none">
                          {language === 'bn' ? 'প্রধান' : 'Cover'}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveImage(idx)}
                        className="absolute top-1.5 right-1.5 w-7 h-7 bg-slate-900/80 hover:bg-red-600 text-white rounded-full flex items-center justify-center transition cursor-pointer z-20"
                        title={language === 'bn' ? 'ছবি মুছুন' : 'Remove photo'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => handleSetAsThumbnail(idx)}
                          className="absolute bottom-1.5 left-1.5 right-1.5 py-1 bg-slate-900/80 hover:bg-emerald-600 text-white text-[10px] font-semibold rounded-md transition cursor-pointer z-20"
                        >
                          {language === 'bn' ? 'কভার করুন' : 'Make Cover'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 2. PRODUCT TITLE & ESSENTIAL DETAILS */}
            <div className="space-y-4 pb-6 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="ad-title-input" className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                    {language === 'bn' ? 'বিজ্ঞাপনের শিরোনাম' : 'Title'} <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[11px] text-slate-400 tabular-nums">{title.length}/100</span>
                </div>
                <input
                  id="ad-title-input"
                  type="text"
                  value={title}
                  onChange={e => {
                    setTitle(e.target.value);
                    if (e.target.value.trim()) setTitleError('');
                  }}
                  placeholder={language === 'bn' ? fieldLabels.titlePlaceholderBn : fieldLabels.titlePlaceholderEn}
                  maxLength={100}
                  className={`w-full px-3.5 py-2.5 border rounded-lg text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-emerald-600 ${
                    titleError ? 'border-red-500 ring-2 ring-red-400/20' : 'border-slate-300 dark:border-slate-700'
                  }`}
                  required
                />
                {titleError && (
                  <p className="text-xs font-semibold text-red-600 dark:text-red-400 mt-1.5 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{titleError}</span>
                  </p>
                )}
              </div>

              {/* Condition, Price & Description (Clean Bikroy-style upfront flow) */}
              <div className="space-y-4 pt-1">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 mb-1.5">
                    {language === 'bn' ? 'কন্ডিশন' : 'Condition'} <span className="text-red-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { id: 'brand_new', bn: 'নতুন (New)', en: 'New' },
                      { id: 'used_like_new', bn: 'নতুনের মতো', en: 'Like New' },
                      { id: 'used_good', bn: 'ব্যবহৃত', en: 'Used' },
                      { id: 'refurbished', bn: 'রিফার্বিশড', en: 'Refurbished' }
                    ].map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCondition(opt.id as Condition)}
                        className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer whitespace-nowrap ${
                          condition === opt.id
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                        }`}
                      >
                        {language === 'bn' ? opt.bn : opt.en}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 mb-1.5">
                    {language === 'bn' ? 'দাম (টাকা)' : 'Price (৳)'} <span className="text-red-500">*</span>
                  </label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="relative flex-1">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 font-bold text-sm pointer-events-none">
                        ৳
                      </span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={price}
                        onChange={e => {
                          setPrice(e.target.value);
                          if (e.target.value.trim() && parseFloat(e.target.value) > 0) {
                            setPriceError('');
                          }
                        }}
                        placeholder={language === 'bn' ? 'যেমন: 45000' : 'e.g. 45000'}
                        className={`w-full pl-8 pr-3.5 py-2.5 border rounded-lg text-sm bg-white dark:bg-slate-900 focus:outline-none focus:border-emerald-600 font-bold text-slate-900 dark:text-slate-100 tabular-nums ${
                          priceError ? 'border-red-500 ring-2 ring-red-400/20' : 'border-slate-300 dark:border-slate-700'
                        }`}
                        required
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300 cursor-pointer shrink-0 select-none">
                      <input
                        type="checkbox"
                        checked={isNegotiable}
                        onChange={e => setIsNegotiable(e.target.checked)}
                        className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>{language === 'bn' ? 'দাম আলোচনা সাপেক্ষ' : 'Negotiable'}</span>
                    </label>
                  </div>
                  {priceError && (
                    <p className="text-xs font-semibold text-red-600 dark:text-red-400 mt-1.5 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{priceError}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 mb-1.5">
                    {language === 'bn' ? 'বিবরণ (ঐচ্ছিক)' : 'Description'}
                  </label>
                  <textarea
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    rows={3}
                    placeholder={
                      language === 'bn'
                        ? 'পণ্যের অবস্থা, ব্যবহারের সময়কাল ও গুরুত্বপূর্ণ তথ্য লিখুন...'
                        : 'Describe your item condition, usage, and key details...'
                    }
                    className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              {/* Progressive Disclosure Drawer: Optional Brand, Model, Technical Specs & Features */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setShowMoreAdOptions(!showMoreAdOptions)}
                  className="w-full flex items-center justify-between gap-2 text-left text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 cursor-pointer"
                >
                  <span>
                    {showMoreAdOptions
                      ? (language === 'bn' ? 'অতিরিক্ত তথ্য লুকান' : 'Hide extra details')
                      : (language === 'bn' ? '+ ব্র্যান্ড, মডেল ও অতিরিক্ত তথ্য যোগ করুন (ঐচ্ছিক)' : '+ Add brand, model & extra details (Optional)')}
                  </span>
                  {showMoreAdOptions ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                </button>

                {showMoreAdOptions && (
                  <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 space-y-4">
                    {/* Brand, Model & Category-Relevant Fields */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {(category === 'vehicles' || category === 'cars' || category === 'car' || category === 'motorcycles' || category === 'bike' || category === 'bikes') && (
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                            {language === 'bn' ? 'যানবাহনের ধরন' : 'Vehicle Type'}
                          </label>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {[
                              { id: 'cars', nameBn: 'কার ও এসইউভি', nameEn: 'Cars' },
                              { id: 'motorbikes', nameBn: 'মোটরবাইক', nameEn: 'Motorbikes' },
                              { id: 'bicycles', nameBn: 'বাইসাইকেল', nameEn: 'Bicycles' },
                              { id: 'others', nameBn: 'অন্যান্য', nameEn: 'Others' }
                            ].map(sub => (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() => {
                                  setVehicleSubCategory(sub.id as any);
                                  setBrand('');
                                  setModel('');
                                  setIsCustomBrand(false);
                                  setIsCustomModel(false);
                                }}
                                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer border whitespace-nowrap ${
                                  vehicleSubCategory === sub.id
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                                }`}
                              >
                                {language === 'bn' ? sub.nameBn : sub.nameEn}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Brand */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {language === 'bn' ? fieldLabels.brandLabelBn : fieldLabels.brandLabelEn}
                        </label>
                        {categoryBrands.length > 0 ? (
                          <select
                            value={isCustomBrand ? 'OTHER' : brand}
                            onChange={e => {
                              const val = e.target.value;
                              if (val === 'OTHER') {
                                setIsCustomBrand(true);
                                setBrand('');
                                setModel('');
                              } else {
                                setIsCustomBrand(false);
                                setBrand(val);
                                setModel('');
                                setIsCustomModel(false);
                              }
                            }}
                            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 cursor-pointer"
                          >
                            <option value="">{language === 'bn' ? 'বেছে নিন' : 'Select'}</option>
                            {categoryBrands.map(b => (
                              <option key={b.brandEn} value={b.brandEn}>
                                {language === 'bn' ? b.brandBn : b.brandEn}
                              </option>
                            ))}
                            <option value="OTHER">{language === 'bn' ? 'অন্যান্য (নিজে লিখুন)' : 'Other (Type manually)'}</option>
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={brand}
                            onChange={e => setBrand(e.target.value)}
                            placeholder={language === 'bn' ? fieldLabels.brandPlaceholderBn : fieldLabels.brandPlaceholderEn}
                            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                          />
                        )}
                        {isCustomBrand && (
                          <input
                            type="text"
                            value={brand}
                            onChange={e => setBrand(e.target.value)}
                            placeholder={language === 'bn' ? 'নাম লিখুন...' : 'Enter name...'}
                            className="w-full mt-2 px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                          />
                        )}
                      </div>

                      {/* Model */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {language === 'bn' ? fieldLabels.modelLabelBn : fieldLabels.modelLabelEn}
                        </label>
                        {availableModels.length > 0 && !isCustomBrand ? (
                          <select
                            value={isCustomModel ? 'OTHER' : model}
                            onChange={e => {
                              const val = e.target.value;
                              if (val === 'OTHER') {
                                setIsCustomModel(true);
                                setModel('');
                              } else {
                                setIsCustomModel(false);
                                setModel(val);
                              }
                            }}
                            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 cursor-pointer"
                          >
                            <option value="">{language === 'bn' ? 'বেছে নিন' : 'Select'}</option>
                            {availableModels.map(m => (
                              <option key={m.en} value={m.en}>
                                {language === 'bn' ? `${m.bn} (${m.en})` : m.en}
                              </option>
                            ))}
                            <option value="OTHER">{language === 'bn' ? 'অন্যান্য (নিজে লিখুন)' : 'Other (Type manually)'}</option>
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={model}
                            onChange={e => setModel(e.target.value)}
                            placeholder={language === 'bn' ? fieldLabels.modelPlaceholderBn : fieldLabels.modelPlaceholderEn}
                            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                          />
                        )}
                        {isCustomModel && availableModels.length > 0 && (
                          <input
                            type="text"
                            value={model}
                            onChange={e => setModel(e.target.value)}
                            placeholder={language === 'bn' ? 'মডেল লিখুন...' : 'Enter model...'}
                            className="w-full mt-2 px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                          />
                        )}
                      </div>

                      {/* Optional Specs for Mobiles / Electronics */}
                      {(category === 'mobiles' || category === 'electronics') && (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">RAM</label>
                            <select
                              value={ram}
                              onChange={e => setRam(e.target.value)}
                              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 cursor-pointer"
                            >
                              <option value="">{language === 'bn' ? 'নির্বাচন করুন' : 'Select RAM'}</option>
                              <option value="2 GB">2 GB</option>
                              <option value="3 GB">3 GB</option>
                              <option value="4 GB">4 GB</option>
                              <option value="6 GB">6 GB</option>
                              <option value="8 GB">8 GB</option>
                              <option value="12 GB">12 GB</option>
                              <option value="16 GB">16 GB</option>
                              <option value="24 GB">24 GB</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              {language === 'bn' ? 'স্টোরেজ (Storage)' : 'Storage'}
                            </label>
                            <select
                              value={storage}
                              onChange={e => setStorage(e.target.value)}
                              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 cursor-pointer"
                            >
                              <option value="">{language === 'bn' ? 'নির্বাচন করুন' : 'Select Storage'}</option>
                              <option value="32 GB">32 GB</option>
                              <option value="64 GB">64 GB</option>
                              <option value="128 GB">128 GB</option>
                              <option value="256 GB">256 GB</option>
                              <option value="512 GB">512 GB</option>
                              <option value="1 TB">1 TB</option>
                            </select>
                          </div>
                        </>
                      )}

                      {/* Optional Specs for Property */}
                      {category === 'property' && (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              {language === 'bn' ? 'আয়তন (Sqft / কাঠা)' : 'Size (Sqft / Katha)'}
                            </label>
                            <input
                              type="text"
                              value={sqft}
                              onChange={e => setSqft(e.target.value)}
                              placeholder={language === 'bn' ? 'যেমন: 1250 Sqft বা ৫ কাঠা' : 'e.g. 1250 Sqft or 5 Katha'}
                              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                {language === 'bn' ? 'বেডরুম' : 'Beds'}
                              </label>
                              <input
                                type="text"
                                value={bedrooms}
                                onChange={e => setBedrooms(e.target.value)}
                                placeholder="e.g. 3"
                                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                {language === 'bn' ? 'বাথরুম' : 'Baths'}
                              </label>
                              <input
                                type="text"
                                value={bathrooms}
                                onChange={e => setBathrooms(e.target.value)}
                                placeholder="e.g. 2"
                                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                              />
                            </div>
                          </div>
                        </>
                      )}

                      {/* Optional Specs for Jobs */}
                      {category === 'jobs' && (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              {language === 'bn' ? 'চাকরির ধরন' : 'Job Type'}
                            </label>
                            <select
                              value={jobType}
                              onChange={e => setJobType(e.target.value)}
                              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 cursor-pointer"
                            >
                              <option value="">{language === 'bn' ? 'বেছে নিন' : 'Select'}</option>
                              <option value="Full Time (ফুল টাইম)">Full Time</option>
                              <option value="Part Time (পার্ট টাইম)">Part Time</option>
                              <option value="Work From Home / Remote">Remote</option>
                              <option value="Contractual / Internship">Contractual / Internship</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              {language === 'bn' ? 'মাসিক বেতন' : 'Salary Range'}
                            </label>
                            <input
                              type="text"
                              value={jobSalary}
                              onChange={e => setJobSalary(e.target.value)}
                              placeholder={language === 'bn' ? 'যেমন: ২৫,০০০ - ৩৫,০০০' : 'e.g. 25,000 - 35,000'}
                              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                            />
                          </div>
                        </>
                      )}

                      {/* Optional Spec for Fashion */}
                      {category === 'fashion' && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            {language === 'bn' ? 'সাইজ' : 'Size'}
                          </label>
                          <select
                            value={clothingSize}
                            onChange={e => setClothingSize(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 cursor-pointer"
                          >
                            <option value="">{language === 'bn' ? 'বেছে নিন' : 'Select Size'}</option>
                            <option value="S (Small)">S</option>
                            <option value="M (Medium)">M</option>
                            <option value="L (Large)">L</option>
                            <option value="XL (Extra Large)">XL</option>
                            <option value="XXL (2XL)">XXL</option>
                            <option value="Free Size">Free Size</option>
                          </select>
                        </div>
                      )}

                      {/* Optional Spec for Home & Furniture */}
                      {(category === 'home_furniture' || category === 'furniture') && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            {language === 'bn' ? 'উপাদান (Material)' : 'Material'}
                          </label>
                          <input
                            type="text"
                            value={furnitureMaterial}
                            onChange={e => setFurnitureMaterial(e.target.value)}
                            placeholder={language === 'bn' ? 'যেমন: সেগুন কাঠ, মেটাল' : 'e.g. Teak Wood, Metal'}
                            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                          />
                        </div>
                      )}

                      {/* Optional Spec for Books / Sports */}
                      {(category === 'books_sports' || category === 'books') && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            {language === 'bn' ? 'লেখক / ধরন' : 'Author / Type'}
                          </label>
                          <input
                            type="text"
                            value={author}
                            onChange={e => setAuthor(e.target.value)}
                            placeholder={language === 'bn' ? 'যেমন: হুমায়ূন আহমেদ / ক্রিকেট ব্যাট' : 'e.g. Author or Item type'}
                            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                          />
                        </div>
                      )}

                      {/* Optional Spec for Services & Construction */}
                      {(category === 'services' || category === 'repair_construction') && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            {language === 'bn' ? 'সার্ভিস এলাকা' : 'Service Area'}
                          </label>
                          <input
                            type="text"
                            value={serviceArea}
                            onChange={e => setServiceArea(e.target.value)}
                            placeholder={language === 'bn' ? 'যেমন: ঢাকা সিটি / সারা বাংলাদেশ' : 'e.g. Dhaka City / Nationwide'}
                            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                          />
                        </div>
                      )}

                      {/* Optional Spec for Baby & Kids */}
                      {(category === 'baby_kids' || category === 'baby') && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            {language === 'bn' ? 'শিশুর বয়স' : 'Age Group'}
                          </label>
                          <select
                            value={babyAgeGroup}
                            onChange={e => setBabyAgeGroup(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 cursor-pointer"
                          >
                            <option value="">{language === 'bn' ? 'বেছে নিন' : 'Select Age'}</option>
                            <option value="0-6 Months">0-6 Months</option>
                            <option value="6-12 Months">6-12 Months</option>
                            <option value="1-3 Years">1-3 Years</option>
                            <option value="3-5 Years">3-5 Years</option>
                            <option value="5-12 Years">5-12 Years</option>
                          </select>
                        </div>
                      )}

                      {/* Warranty (Optional) */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {language === 'bn' ? 'ওয়ারেন্টি (ঐচ্ছিক)' : 'Warranty (Optional)'}
                        </label>
                        <input
                          type="text"
                          value={warranty}
                          onChange={e => setWarranty(e.target.value)}
                          placeholder={language === 'bn' ? 'যেমন: ৬ মাস অফিসিয়াল' : 'e.g. 6 Months Official'}
                          className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                        />
                      </div>
                    </div>

                    {/* Optional Technical Specs per category */}
                    {category === 'mobiles' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={processor}
                          onChange={e => setProcessor(e.target.value)}
                          placeholder={language === 'bn' ? 'প্রসেসর (যেমন: Snapdragon 8 Gen 3)' : 'Processor (e.g. Snapdragon 8 Gen 3)'}
                          className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={camera}
                          onChange={e => setCamera(e.target.value)}
                          placeholder={language === 'bn' ? 'ক্যামেরা (যেমন: 50 MP)' : 'Camera (e.g. 50 MP)'}
                          className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={battery}
                          onChange={e => setBattery(e.target.value)}
                          placeholder={language === 'bn' ? 'ব্যাটারি (যেমন: 5000 mAh)' : 'Battery (e.g. 5000 mAh)'}
                          className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={color}
                          onChange={e => setColor(e.target.value)}
                          placeholder={language === 'bn' ? 'রঙ (যেমন: Black)' : 'Color (e.g. Black)'}
                          className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    )}

                    {(category === 'vehicles' || category === 'cars' || category === 'car' || category === 'motorcycles' || category === 'bike' || category === 'bikes') && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          value={mileage}
                          onChange={e => setMileage(e.target.value)}
                          placeholder={language === 'bn' ? 'মাইলেজ (যেমন: 15,000 KM)' : 'Mileage (e.g. 15,000 KM)'}
                          className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={engineCc}
                          onChange={e => setEngineCc(e.target.value)}
                          placeholder={language === 'bn' ? 'ইঞ্জিন CC (যেমন: 1500 CC)' : 'Engine CC (e.g. 1500 CC)'}
                          className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        />
                        <select
                          value={fuelType}
                          onChange={e => setFuelType(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 cursor-pointer"
                        >
                          <option value="">{language === 'bn' ? 'জ্বালানি ধরন' : 'Fuel Type'}</option>
                          <option value="Octane / Petrol">Octane / Petrol</option>
                          <option value="CNG / LPG">CNG / LPG</option>
                          <option value="Hybrid (Octane + Battery)">Hybrid</option>
                          <option value="Electric EV">Electric EV</option>
                          <option value="Diesel">Diesel</option>
                        </select>
                      </div>
                    )}

                    {category === 'property' && (
                      <select
                        value={facing}
                        onChange={e => setFacing(e.target.value)}
                        className="w-full sm:w-1/2 px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 cursor-pointer"
                      >
                        <option value="">{language === 'bn' ? 'কোনমুখী (Facing)' : 'Facing Direction'}</option>
                        <option value="South Facing (দক্ষিণমুখী)">South Facing</option>
                        <option value="East Facing (পূর্বমুখী)">East Facing</option>
                        <option value="North Facing (উত্তরমুখী)">North Facing</option>
                        <option value="West Facing (পশ্চিমমুখী)">West Facing</option>
                        <option value="Corner Plot (কর্নার প্লট)">Corner Plot</option>
                      </select>
                    )}

                    {/* Feature Highlights */}
                    <div>
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                        {language === 'bn' ? 'বিশেষ সুবিধাসমূহ' : 'Highlights & Features'}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(CATEGORY_FEATURES_MAP[category] || CATEGORY_FEATURES_MAP['default']).map(feat => {
                          const label = language === 'bn' ? feat.bn : feat.en;
                          const isChecked = selectedFeatures.includes(label);
                          return (
                            <label
                              key={feat.id}
                              className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer transition ${
                                isChecked
                                  ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/30 font-medium text-slate-900 dark:text-slate-100'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={e => {
                                  if (e.target.checked) {
                                    setSelectedFeatures(prev => [...prev, label]);
                                  } else {
                                    setSelectedFeatures(prev => prev.filter(f => f !== label));
                                  }
                                }}
                                className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                              />
                              <span>{label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* Home Delivery Toggle */}
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={isDeliveryAvailable}
                        onChange={e => setIsDeliveryAvailable(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                      />
                      <span>{language === 'bn' ? 'হোম ডেলিভারি / কুরিয়ার সুবিধা আছে' : 'Home delivery / courier available'}</span>
                    </label>
                  </div>
                )}
              </div>
            </div>

            {/* 3. LOCATION */}
            <div className="space-y-3 pb-6 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-emerald-600" />
                  <span>{language === 'bn' ? 'এলাকা / লোকেশন' : 'Location'}</span>
                </label>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {division} · {district} · {thana}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={selectedDivId}
                  onChange={handleDivChange}
                  aria-label="Division"
                  className="w-full px-3 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 cursor-pointer"
                >
                  {BANGLADESH_DIVISIONS.map(div => (
                    <option key={div.id} value={div.id}>
                      {language === 'bn' ? div.nameBn : div.nameEn}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedDistId}
                  onChange={handleDistChange}
                  aria-label="District"
                  className="w-full px-3 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 cursor-pointer"
                >
                  {availableDistricts.map(dist => (
                    <option key={dist.id} value={dist.id}>
                      {language === 'bn' ? dist.nameBn : dist.nameEn}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedThanaId}
                  onChange={handleThanaChange}
                  aria-label="Thana"
                  className="w-full px-3 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 cursor-pointer"
                >
                  {availableThanas.map(th => (
                    <option key={th.id} value={th.id}>
                      {language === 'bn' ? th.nameBn : th.nameEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 4. CONTACT NUMBER & PRIVACY */}
            <div className="space-y-3">
              <label className="block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                {language === 'bn' ? 'যোগাযোগের মোবাইল নম্বর' : 'Contact Phone Number'} <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  value={phone}
                  onChange={e => {
                    setPhone(e.target.value);
                    if (phoneError) setPhoneError('');
                  }}
                  placeholder={language === 'bn' ? '017XXXXXXXX' : '017XXXXXXXX'}
                  required
                  className={`w-full pl-10 pr-3.5 py-2.5 border rounded-lg text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium tabular-nums focus:outline-none ${
                    phoneError
                      ? 'border-red-500 ring-2 ring-red-500/20'
                      : 'border-slate-300 dark:border-slate-700 focus:border-emerald-600'
                  }`}
                />
              </div>
              {phoneError && (
                <p className="text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{phoneError}</span>
                </p>
              )}

              {/* Compact Privacy Switch */}
              <button
                type="button"
                onClick={() => setShowPhoneToBuyers(!showPhoneToBuyers)}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {showPhoneToBuyers ? (
                    <Eye className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <EyeOff className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {language === 'bn' ? 'ক্রেতাদের কাছে ফোন নম্বর দেখান' : 'Show phone number to buyers'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {showPhoneToBuyers
                        ? (language === 'bn' ? 'ক্রেতারা সরাসরি কল করতে পারবেন' : 'Buyers can call your number directly')
                        : (language === 'bn' ? 'নম্বর গোপন থাকবে, ক্রেতারা চ্যাটে যোগাযোগ করবে' : 'Number stays hidden; buyers message via chat')}
                    </p>
                  </div>
                </div>
                <div
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                    showPhoneToBuyers ? 'bg-emerald-600 justify-end' : 'bg-slate-300 dark:bg-slate-600 justify-start'
                  }`}
                >
                  <div className="w-5 h-5 rounded-full bg-white shadow-xs" />
                </div>
              </button>
            </div>

            {draftSavedMessage && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {language === 'bn'
                    ? 'খসড়া সংরক্ষণ করা হয়েছে। পরে যেকোনো সময় সম্পূর্ণ করতে পারবেন।'
                    : 'Draft saved. You can resume anytime.'}
                </span>
              </div>
            )}

            {/* 5. ACTION FOOTER */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[44px] px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{language === 'bn' ? 'পেছনে' : 'Back'}</span>
              </button>

              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={() => {
                    const draftData = {
                      title,
                      price,
                      category,
                      description,
                      condition,
                      images,
                      brand,
                      model,
                      phone,
                      division,
                      district,
                      thana,
                      savedAt: new Date().toLocaleString()
                    };
                    safeStorage.setItem('marketbd_ad_draft', JSON.stringify(draftData));
                    setDraftSavedMessage(true);
                    setTimeout(() => setDraftSavedMessage(false), 4000);
                  }}
                  className="min-h-[44px] px-4 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-semibold rounded-xl text-xs border border-slate-300 dark:border-slate-700 transition cursor-pointer"
                >
                  {language === 'bn' ? 'খসড়া সেভ' : 'Save Draft'}
                </button>
                <button
                  type="button"
                  onClick={handleGoToStep3}
                  className="min-h-[44px] px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs sm:text-sm transition flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{language === 'bn' ? 'পরবর্তী ধাপ' : 'Continue'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </form>
        );
      })()}

      {/* STEP 3: Promotion Plan & Payment */}
      {step === 3 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 space-y-5">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              {language === 'bn' ? 'পোস্টের ধরন নির্বাচন করুন' : 'Choose how to publish'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {language === 'bn'
                ? 'ফ্রি বিজ্ঞাপন দিন অথবা দ্রুত বিক্রির জন্য প্রমোশন বেছে নিন।'
                : 'Publish for free or select a promotion plan to sell faster.'}
            </p>
          </div>

          {/* Quiet Free Quota Line */}
          <div className={`px-3.5 py-2.5 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            freeQuota.canPostFree
              ? 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
          }`}>
            <span>
              {language === 'bn'
                ? 'মাসিক ফ্রি কোটা: মাসে ৫টি ভিন্ন ক্যাটাগরিতে ১টি করে ফ্রি বিজ্ঞাপন।'
                : 'Monthly free quota: up to 5 free ads across 5 categories (1 per category).'}
            </span>
            <span className="font-semibold tabular-nums shrink-0">
              {language === 'bn'
                ? `ব্যবহৃত ${freeQuota.totalFreeAdsThisMonth}/৫ · এই ক্যাটাগরিতে ${freeQuota.categoryCountThisMonth}/১`
                : `Used ${freeQuota.totalFreeAdsThisMonth}/5 · Category ${freeQuota.categoryCountThisMonth}/1`}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {/* Regular */}
            <button
              type="button"
              onClick={() => {
                if (!editingAd && !freeQuota.canPostFree) {
                  setPaymentError(language === 'bn' ? freeQuota.messageBn! : freeQuota.messageEn!);
                  setAdType('urgent');
                  return;
                }
                setAdType('regular');
                setPaymentError('');
              }}
              className={`p-4 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                !editingAd && !freeQuota.canPostFree ? 'opacity-65 border-dashed border-slate-300 dark:border-slate-700' : ''
              } ${
                adType === 'regular'
                  ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/30 ring-1 ring-emerald-600'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-400'
              }`}
            >
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  {language === 'bn' ? 'ফ্রি রেগুলার' : 'Free Regular'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {language === 'bn' ? 'সাধারণ ক্যাটাগরি লিস্টে থাকবে।' : 'Standard listing in category feed.'}
                </p>
              </div>
              <div className="mt-4">
                {!editingAd && !freeQuota.canPostFree ? (
                  <span className="text-xs font-semibold text-red-600 dark:text-red-400">
                    {freeQuota.blockReason === 'category_limit'
                      ? (language === 'bn' ? 'এই ক্যাটাগরির ফ্রি সীমা পূর্ণ (১/১)' : 'Category quota reached (1/1)')
                      : (language === 'bn' ? 'মাসিক ফ্রি সীমা পূর্ণ (৫/৫)' : 'Monthly quota reached (5/5)')}
                  </span>
                ) : (
                  <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    ৳0 ({language === 'bn' ? 'বিনামূল্যে' : 'Free'})
                  </span>
                )}
              </div>
            </button>

            {/* Urgent */}
            <button
              type="button"
              onClick={() => {
                setAdType('urgent');
                setPaymentError('');
              }}
              className={`p-4 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                adType === 'urgent'
                  ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/30 ring-1 ring-emerald-600'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-400'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    {language === 'bn' ? 'জরুরি বিক্রি (Urgent)' : 'Urgent Boost'}
                  </h3>
                  <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">Urgent</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {language === 'bn' ? 'বিশেষ জরুরি ব্যাজ সহ দ্রুত ক্রেতা আকর্ষণ।' : 'Highlighted urgent badge for faster responses.'}
                </p>
              </div>
              <div className="mt-4 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                ৳49 <span className="text-xs font-normal text-slate-500">/ {language === 'bn' ? '৭ দিন' : '7 days'}</span>
              </div>
            </button>

            {/* Featured */}
            <div
              onClick={() => {
                setAdType('featured');
                setPaymentError('');
              }}
              className={`p-4 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                adType === 'featured'
                  ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/30 ring-1 ring-emerald-600'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-400'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    {language === 'bn' ? 'ফিচার্ড প্রমোশন' : 'Top Featured'}
                  </h3>
                  <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">Featured</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {language === 'bn' ? 'হোমপেজ ও সার্চের শীর্ষে প্রদর্শিত হবে।' : 'Top placement on homepage & search.'}
                </p>
              </div>

              <div className="mt-3 flex items-center gap-2" onClick={e => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => {
                    setAdType('featured');
                    setFeaturedPlan('7');
                  }}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    adType === 'featured' && featuredPlan === '7'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  7 Days (৳99)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdType('featured');
                    setFeaturedPlan('30');
                  }}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    adType === 'featured' && featuredPlan === '30'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  30 Days (৳199)
                </button>
              </div>
            </div>
          </div>

          {/* Payment Box for Paid Boosts */}
          {adType !== 'regular' && (
            <div className="bg-slate-50 dark:bg-slate-800/60 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-700">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {language === 'bn' ? 'পেমেন্ট মাধ্যম ও তথ্য' : 'Payment Details'}
                    </h3>
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {language === 'bn'
                        ? `প্রদেয়: ৳${adType === 'urgent' ? '49' : featuredPlan === '7' ? '99' : '199'}`
                        : `Amount: ৳${adType === 'urgent' ? '49' : featuredPlan === '7' ? '99' : '199'}`}
                    </p>
                  </div>
                </div>

                {/* Payment Method Selectors */}
                <div className="flex items-center gap-2 flex-wrap">
                  {availablePayMethods.includes('bkash') && (
                    <button
                      type="button"
                      onClick={() => setPayMethod('bkash')}
                      className={`px-3 py-1.5 rounded-lg transition border flex items-center cursor-pointer ${
                        payMethod === 'bkash'
                          ? 'bg-white dark:bg-slate-900 border-emerald-600 ring-1 ring-emerald-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <BkashLogo className="h-6 w-auto shrink-0" />
                    </button>
                  )}

                  {availablePayMethods.includes('nagad') && (
                    <button
                      type="button"
                      onClick={() => setPayMethod('nagad')}
                      className={`px-3 py-1.5 rounded-lg transition border flex items-center cursor-pointer ${
                        payMethod === 'nagad'
                          ? 'bg-white dark:bg-slate-900 border-emerald-600 ring-1 ring-emerald-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <NagadLogo className="h-6 w-auto shrink-0" />
                    </button>
                  )}

                  {availablePayMethods.includes('rocket') && (
                    <button
                      type="button"
                      onClick={() => setPayMethod('rocket')}
                      className={`px-3 py-1.5 rounded-lg transition border flex items-center cursor-pointer ${
                        payMethod === 'rocket'
                          ? 'bg-white dark:bg-slate-900 border-emerald-600 ring-1 ring-emerald-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <RocketLogo className="h-6 w-auto shrink-0" />
                    </button>
                  )}

                  {availablePayMethods.includes('upay') && (
                    <button
                      type="button"
                      onClick={() => setPayMethod('upay')}
                      className={`px-3 py-1.5 rounded-lg transition border text-xs font-semibold cursor-pointer ${
                        payMethod === 'upay'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      upay (উপায়)
                    </button>
                  )}

                  {availablePayMethods.includes('bank') && (
                    <button
                      type="button"
                      onClick={() => setPayMethod('bank')}
                      className={`px-3 py-1.5 rounded-lg transition border text-xs font-semibold cursor-pointer ${
                        payMethod === 'bank'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {language === 'bn' ? 'ব্যাংক ট্রান্সফার' : 'Bank Deposit'}
                    </button>
                  )}
                </div>
              </div>

              {/* Recipient Number Card */}
              <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                      {payMethod === 'bkash'
                        ? 'bKash Personal / Merchant Number'
                        : payMethod === 'nagad'
                        ? 'Nagad Personal / Merchant Number'
                        : payMethod === 'upay'
                        ? 'Upay (উপায়) Wallet Number'
                        : payMethod === 'bank'
                        ? `${paymentAccounts?.bankAccount?.bankName || 'Bank'} Account Number`
                        : 'Rocket Personal / Wallet Number'}
                    </span>
                    <div className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-wider font-mono flex items-center gap-2">
                      <PhoneCall className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{currentPaymentNumber}</span>
                    </div>
                    {payMethod === 'bank' && paymentAccounts?.bankAccount && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {paymentAccounts.bankAccount.accountName} • {paymentAccounts.bankAccount.branchName} (Routing: {paymentAccounts.bankAccount.routingNumber})
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyNumber}
                    className="self-start sm:self-auto px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg transition flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    {copiedNumber ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedNumber ? (language === 'bn' ? 'কপি হয়েছে' : 'Copied') : (language === 'bn' ? 'নম্বর কপি করুন' : 'Copy Number')}</span>
                  </button>
                </div>

                <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-lg border border-slate-200/80 dark:border-slate-700 leading-relaxed">
                  {payMethod === 'bank' ? (
                    <ol className="list-decimal list-inside space-y-1">
                      <li>{language === 'bn' ? `উপরের ব্যাংক একাউন্টে (${paymentAccounts?.bankAccount?.bankName}) ডিপোজিট করুন।` : 'Transfer to the official bank account above.'}</li>
                      <li>{language === 'bn' ? `ঠিক ৳${adType === 'urgent' ? '49' : featuredPlan === '7' ? '99' : '199'} পাঠিয়ে রেফারেন্স সংগ্রহ করুন।` : `Send exact ৳${adType === 'urgent' ? '49' : featuredPlan === '7' ? '99' : '199'} and keep your reference ID.`}</li>
                      <li>{language === 'bn' ? 'নিচে আপনার নম্বর ও TrxID/রেফারেন্স দিন।' : 'Enter your phone number and Reference / TrxID below.'}</li>
                    </ol>
                  ) : (
                    <ol className="list-decimal list-inside space-y-1">
                      <li>
                        {language === 'bn'
                          ? `${payMethod === 'bkash' ? 'bKash App' : payMethod === 'nagad' ? 'Nagad App' : payMethod === 'upay' ? 'Upay App' : 'Rocket App'} অথবা ${
                              payMethod === 'bkash' ? '*247#' : payMethod === 'nagad' ? '*167#' : payMethod === 'upay' ? '*268#' : '*322#'
                            } ডায়াল করে ${currentPaymentNumber} নম্বরে ঠিক ৳${adType === 'urgent' ? '49' : featuredPlan === '7' ? '99' : '199'} পাঠান।`
                          : `Send exact ৳${adType === 'urgent' ? '49' : featuredPlan === '7' ? '99' : '199'} to ${currentPaymentNumber} via app or dial.`}
                      </li>
                      <li>
                        {language === 'bn'
                          ? 'পেমেন্ট শেষে আপনার সেন্ডার নম্বর ও TrxID নিচে লিখুন।'
                          : 'Enter your sender number and Transaction ID (TrxID) below.'}
                      </li>
                    </ol>
                  )}
                </div>
              </div>

              {/* Payment Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'আপনার সেন্ডার নম্বর' : 'Sender Phone Number'} *
                  </label>
                  <input
                    type="text"
                    value={senderNumber}
                    onChange={e => setSenderNumber(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'ট্রানজেকশন আইডি (TrxID)' : 'Transaction ID (TrxID)'} *
                  </label>
                  <input
                    type="text"
                    value={trxId}
                    onChange={e => setTrxId(e.target.value)}
                    placeholder="e.g. 9B7X82KA"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm text-slate-900 dark:text-slate-100 uppercase focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              {paymentError && (
                <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-700 dark:text-red-300 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{paymentError}</span>
                </div>
              )}
            </div>
          )}

          {paymentError && adType === 'regular' && (
            <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-700 dark:text-red-300 font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{paymentError}</span>
            </div>
          )}

          <div className="flex justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="min-h-[44px] px-5 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold rounded-xl text-xs hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{language === 'bn' ? 'পেছনে' : 'Back'}</span>
            </button>
            <button
              type="button"
              onClick={handleSubmitAd}
              className="min-h-[44px] px-7 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs sm:text-sm transition cursor-pointer flex items-center gap-2"
            >
              <span>{language === 'bn' ? 'বিজ্ঞাপন পোস্ট করুন' : 'Publish Ad'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Clean Under Review Confirmation */}
      {step === 4 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 text-center space-y-5">
          <div className="w-14 h-14 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-full flex items-center justify-center mx-auto text-emerald-600 dark:text-emerald-400">
            <Clock className="w-7 h-7" />
          </div>

          <div className="space-y-1.5">
            <span className="inline-block text-xs font-semibold text-amber-700 dark:text-amber-400">
              {language === 'bn' ? 'পর্যালোচনায় গৃহীত (Under Review)' : 'Submitted for Review'}
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {language === 'bn' ? 'বিজ্ঞাপনটি সফলভাবে জমা হয়েছে!' : 'Ad Successfully Submitted!'}
            </h2>
          </div>

          <div className="max-w-lg mx-auto bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 text-left space-y-2">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {language === 'bn'
                ? 'এডমিন টিম দ্রুত বিজ্ঞাপনটি যাচাই করে প্রকাশ করবেন। ৩০ মিনিটের মধ্যে রিভিউ না হলে সিস্টেম স্বয়ংক্রিয়ভাবে বিজ্ঞাপনটি অনুমোদন করে দেবে।'
                : 'Our team is reviewing your ad. If not reviewed within 30 minutes, the system automatically approves and publishes it.'}
            </p>
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{language === 'bn' ? '৩০ মিনিটে স্বয়ংক্রিয় অনুমোদন সক্রিয়' : '30-Min Auto-Approval Active'}</span>
            </div>
          </div>

          <div className="max-w-md mx-auto bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200 dark:border-slate-700 flex items-center gap-3.5 text-left">
            <div className="w-14 h-14 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0 border border-slate-200 dark:border-slate-700">
              {(() => {
                const previewImg = images.find((img) => isRenderableImageSrc(img));
                return previewImg ? (
                  <WatermarkedImage src={previewImg} alt="" watermarkSize="sm" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                );
              })()}
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                {title || 'Untitled Ad'}
              </h4>
              <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                ৳{Number(price || 0).toLocaleString()}
              </p>
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row justify-center gap-2.5 max-w-lg mx-auto">
            <button
              type="button"
              onClick={() => {
                if (setEditingAd) setEditingAd(null);
                setActiveTab('product-details');
              }}
              className="flex-1 min-h-[42px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Eye className="w-4 h-4" />
              <span>{language === 'bn' ? 'বিজ্ঞাপনটি দেখুন' : 'View Ad'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (setEditingAd) setEditingAd(null);
                setActiveTab('dashboard');
              }}
              className="flex-1 min-h-[42px] px-4 py-2.5 bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 dark:hover:bg-slate-600 text-white font-semibold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{language === 'bn' ? 'আমার বিজ্ঞাপনসমূহ' : 'My Listings'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (setEditingAd) setEditingAd(null);
                setStep(1);
                setTitle('');
                setPrice('');
                setDescription('');
                setImages([]);
              }}
              className="flex-1 min-h-[42px] px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'bn' ? 'নতুন পোস্ট' : 'Post Another'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Live Camera Viewfinder Modal (Requirement 2) */}
      <LiveCameraModal
        isOpen={isLiveCameraOpen}
        onClose={() => setIsLiveCameraOpen(false)}
        onCapture={(imageDataUrl) => {
          if (images.length < 5) {
            setImages(prev => [...prev, imageDataUrl]);
            setImageError('');
          }
        }}
        onUseNativeCamera={() => cameraInputRef.current?.click()}
        language={language}
      />
    </div>
  );
};
