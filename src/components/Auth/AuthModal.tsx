import React, { useState, useEffect } from 'react';
import { useMarket } from '../../context/MarketContext';
import { storage } from '../../utils/storage';
import { verifyAdminPasswordDetailed } from '../../utils/adminAuth';
import { sanitizeUserProfileForCloud } from '../../utils/authOwnership';
import { isAndroidAppEnvironment } from '../../utils/platformDetection';
import {
  sendUnifiedSmsOtp,
  verifyUnifiedSmsOtp,
  lookupRegisteredAccount,
  syncRegisteredAccountIndex,
  toCanonicalBDPhone,
  computePhoneRegistryHash,
} from '../../services/smsService';
import { UserProfile } from '../../types';
import { GoogleLogo, FacebookLogo, GmailLogo } from '../Common/BrandLogos';
import {
  auth,
  db,
  signOut,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  GoogleAuthProvider,
  FacebookAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  safeFirestoreSetDoc,
  canWriteUserDocToFirestore,
  isFirebaseAdminUser,
  isAuthorizedAdminEmail,
  doc,
  getDoc,
  query,
  where,
  getDocs,
  collection
} from '../../lib/firebase';
import {
  X,
  Lock,
  Phone,
  Mail,
  User,
  ShieldCheck,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  RotateCcw,
  Smartphone,
  CheckCircle,
  Loader2,
  Eye,
  EyeOff
} from 'lucide-react';

export const AuthModal: React.FC = () => {
  const {
    isAuthModalOpen,
    closeAuthModal,
    authModalPurpose,
    login,
    language,
    customLogoUrl,
    registeredUsers,
    updateRegisteredUser
  } = useMarket();

  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('register');
  const [phoneOrEmail, setPhoneOrEmail] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Password visibility states (Eye icon toggle)
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);

  // OTP Delivery Channel: 'sms' | 'email'
  const [otpChannel, setOtpChannel] = useState<'sms' | 'email'>('sms');
  const [loginMethod, setLoginMethod] = useState<'password' | 'otp'>('password');
  const [requireLoginOtp, setRequireLoginOtp] = useState<boolean>(true);
  const [pendingLoginProfile, setPendingLoginProfile] = useState<Partial<UserProfile> | null>(null);
  const [otpTargetPhone, setOtpTargetPhone] = useState('');
  const [otpDeliveryTarget, setOtpDeliveryTarget] = useState('');
  const [otpFallbackNotice, setOtpFallbackNotice] = useState('');
  const [androidAutoFilled, setAndroidAutoFilled] = useState(false);
  const [adminPasswordVerified, setAdminPasswordVerified] = useState(false);

  // Step flow: 'form' -> 'otp'
  const [authStep, setAuthStep] = useState<'form' | 'otp'>('form');
  const [generatedOtp, setGeneratedOtp] = useState('');
  const [smsToken, setSmsToken] = useState('');
  const [smsExp, setSmsExp] = useState(0);
  const [enteredOtp, setEnteredOtp] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoBannerMsg, setInfoBannerMsg] = useState('');
  const [otpError, setOtpError] = useState('');
  const [isOtpSentBannerVisible, setIsOtpSentBannerVisible] = useState(false);
  const [resendTimer, setResendTimer] = useState(120); // 2 Minutes timer
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [isSocialLoading, setIsSocialLoading] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const resolvedRemoteHintRef = React.useRef<{
    registered?: boolean;
    matchedPhone?: string;
    authEmailHint?: string;
    uid?: string;
    isBlocked?: boolean;
    blockedReason?: string;
  } | null>(null);

  // Normalization Helpers
  const normalizePhone = (p?: string) => {
    if (!p) return '';
    const bnDigits: Record<string, string> = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
    const converted = String(p).replace(/[০-৯]/g, d => bnDigits[d] || d);
    let clean = converted.replace(/\D/g, '');
    if (clean.startsWith('880')) clean = clean.substring(3);
    else if (clean.startsWith('88')) clean = clean.substring(2);
    if (clean.startsWith('0') && clean.length === 11) clean = clean.substring(1);
    return clean;
  };

  const normalizeEmail = (e?: string) => {
    return (e || '').trim().toLowerCase();
  };

  const getAllRegisteredUsers = () => {
    let fromStorage: any[] = [];
    try {
      const existingUsersRaw = storage.getItem('marketbd_registered_users');
      if (existingUsersRaw) {
        fromStorage = JSON.parse(existingUsersRaw);
      }
    } catch (e) {}

    let fromCreds: Record<string, any> = {};
    try {
      const credsRaw = storage.getItem('marketbd_credentials_store');
      if (credsRaw) {
        fromCreds = JSON.parse(credsRaw);
      }
    } catch (e) {}

    const map = new Map<string, any>();

    // 1. Initial / context users
    (Array.isArray(registeredUsers) ? registeredUsers : []).forEach(u => {
      if (u) {
        const normP = normalizePhone(u.phone);
        const normE = normalizeEmail(u.email);
        const key = normP || normE || u.id;
        if (key) map.set(key, u);
      }
    });

    // 2. Storage users (higher precedence for custom passwords)
    (Array.isArray(fromStorage) ? fromStorage : []).forEach(u => {
      if (u) {
        const normP = normalizePhone(u.phone);
        const normE = normalizeEmail(u.email);
        const key = normP || normE || u.id;
        if (key) {
          const existing = map.get(key);
          const password = u.password || existing?.password;
          map.set(key, { ...(existing || {}), ...u, password });
        }
      }
    });

    // 3. Dedicated credentials store (highest precedence for genuine passwords)
    Object.values(fromCreds).forEach((u: any) => {
      if (u) {
        const normP = normalizePhone(u.phone);
        const normE = normalizeEmail(u.email);
        const key = normP || normE || u.id;
        if (key) {
          const existing = map.get(key);
          const password = u.password || existing?.password;
          map.set(key, { ...(existing || {}), ...u, password });
        }
      }
    });

    return Array.from(map.values());
  };

  const handleSocialAuth = async (provider: 'google' | 'facebook' | 'gmail') => {
    setIsSocialLoading(provider);
    setErrorMsg('');

    try {
      if (provider === 'google' || provider === 'gmail') {
        if (isAndroidAppEnvironment()) {
          setErrorMsg(
            language === 'bn'
              ? '⚠️ Android অ্যাপে Google পপ-আপ লগইন গুগলের নিরাপত্তার কারণে সীমিত। দ্রুত ও নিরাপদ লগইনের জন্য নিচের "SMS OTP লগইন" অপশন ব্যবহার করুন।'
              : '⚠️ Google popup sign-in is restricted inside embedded Android WebView. Please use "SMS OTP Login" or Password Login for instant verified access.'
          );
          setIsSocialLoading(null);
          return;
        }
        try {
          const googleProvider = new GoogleAuthProvider();
          googleProvider.setCustomParameters({ prompt: 'select_account' });
          const result = await signInWithPopup(auth, googleProvider);
          const u = result.user;
          if (u && (u.email || u.uid)) {
            const existingUsersRaw = storage.getItem('marketbd_registered_users');
            const existingUsers = existingUsersRaw ? JSON.parse(existingUsersRaw) : [];
            
            const resolvedRole: 'admin' | 'seller' = isFirebaseAdminUser(u) ? 'admin' : 'seller';
            const userProfileData = {
              id: u.uid,
              name: u.displayName || u.email?.split('@')[0] || 'Google User',
              email: u.email || '',
              phone: u.phoneNumber || '',
              avatar: u.photoURL || undefined,
              role: resolvedRole,
              isVerified: true,
              authProvider: 'google',
              registeredAt: new Date().toISOString()
            };

            const userIdx = existingUsers.findIndex((usr: any) => usr.email === u.email || usr.id === u.uid);
            if (userIdx >= 0) {
              existingUsers[userIdx] = { ...existingUsers[userIdx], ...userProfileData };
            } else {
              existingUsers.push(userProfileData);
            }
            storage.setItem('marketbd_registered_users', JSON.stringify(existingUsers));

            // Persist into Firestore /users/{uid}
            if (canWriteUserDocToFirestore(u.uid, u)) {
              safeFirestoreSetDoc(
                doc(db, 'users', u.uid),
                { ...userProfileData, name: String(userProfileData.name || 'Google User').slice(0, 100) },
                { merge: true }
              ).catch(() => {});
            }

            const canonicalSocialPhone = toCanonicalBDPhone(userProfileData.phone);
            syncRegisteredAccountIndex({
              phone: canonicalSocialPhone || userProfileData.phone || undefined,
              email: userProfileData.email || undefined,
              authEmailHint: userProfileData.email || undefined,
              uid: u.uid,
              name: userProfileData.name,
              authProvider: 'google',
            }).catch(() => {});

            login(userProfileData);
            setIsSocialLoading(null);
            return;
          } else {
            throw new Error('No user data returned from Google');
          }
        } catch (firebaseErr: any) {
          console.error('Firebase Google Auth error:', firebaseErr);
          if (firebaseErr?.code === 'auth/popup-closed-by-user' || firebaseErr?.code === 'auth/cancelled-popup-request') {
            setErrorMsg(
              language === 'bn'
                ? '⚠️ গুগল লগইন উইন্ডোটি বন্ধ করা হয়েছে। আসল জিমেইল অ্যাকাউন্ট সিলেক্ট করে রেজিস্ট্রেশন / লগইন সম্পন্ন করুন।'
                : '⚠️ Google Sign-In window was closed. Please select your real Gmail account to complete registration.'
            );
          } else if (
            firebaseErr?.code === 'auth/popup-blocked' ||
            firebaseErr?.code === 'auth/web-storage-unsupported' ||
            /disallowed_useragent|not.?verified|unauthorized/i.test(String(firebaseErr?.message || ''))
          ) {
            setErrorMsg(
              language === 'bn'
                ? '⚠️ এই ব্রাউজার বা অ্যাপে Google পপ-আপ যাচাই করা যায়নি। অনুগ্রহ করে "SMS OTP লগইন" বা মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে লগইন করুন।'
                : '⚠️ Google popup could not be verified in this browser/app. Please sign in using "SMS OTP Login" or your mobile number & password.'
            );
          } else {
            setErrorMsg(
              language === 'bn'
                ? `❌ গুগল লগইন সম্পন্ন হয়নি: ${firebaseErr?.message || 'অনুগ্রহ করে আবার চেষ্টা করুন'}`
                : `❌ Google sign-in failed: ${firebaseErr?.message || 'Please try again'}`
            );
          }
          setIsSocialLoading(null);
          return;
        }
      } else if (provider === 'facebook') {
        try {
          const facebookProvider = new FacebookAuthProvider();
          const result = await signInWithPopup(auth, facebookProvider);
          const u = result.user;
          if (u && (u.email || u.uid)) {
            const existingUsersRaw = storage.getItem('marketbd_registered_users');
            const existingUsers = existingUsersRaw ? JSON.parse(existingUsersRaw) : [];
            
            const userProfileData = {
              id: u.uid,
              name: u.displayName || 'Facebook Verified User',
              email: u.email || 'facebook.user@fb.com',
              phone: u.phoneNumber || '',
              avatar: u.photoURL || undefined,
              role: 'seller' as const,
              isVerified: true,
              authProvider: 'facebook',
              registeredAt: new Date().toISOString()
            };

            const userIdx = existingUsers.findIndex((usr: any) => (u.email && usr.email === u.email) || usr.id === u.uid);
            if (userIdx >= 0) {
              existingUsers[userIdx] = { ...existingUsers[userIdx], ...userProfileData };
            } else {
              existingUsers.push(userProfileData);
            }
            storage.setItem('marketbd_registered_users', JSON.stringify(existingUsers));

            // Persist into Firestore /users/{uid}
            if (canWriteUserDocToFirestore(u.uid, u)) {
              safeFirestoreSetDoc(
                doc(db, 'users', u.uid),
                { ...userProfileData, name: String(userProfileData.name || 'Facebook User').slice(0, 100) },
                { merge: true }
              ).catch(() => {});
            }

            login(userProfileData);
            setIsSocialLoading(null);
            return;
          } else {
            throw new Error('No user data returned from Facebook');
          }
        } catch (firebaseErr: any) {
          console.error('Firebase Facebook Auth error:', firebaseErr);
          if (firebaseErr?.code === 'auth/popup-closed-by-user' || firebaseErr?.code === 'auth/cancelled-popup-request') {
            setErrorMsg(
              language === 'bn'
                ? '⚠️ ফেসবুক লগইন উইন্ডো বন্ধ করা হয়েছে। ফেসবুক অ্যাকাউন্ট দিয়ে লগইন করুন।'
                : '⚠️ Facebook login window was closed. Please log in with your Facebook account.'
            );
          } else {
            setErrorMsg(
              language === 'bn'
                ? `❌ ফেসবুক লগইন ব্যর্থ হয়েছে: ${firebaseErr?.message || 'অনুগ্রহ করে আবার চেষ্টা করুন'}`
                : `❌ Facebook authentication failed: ${firebaseErr?.message || 'Please try again'}`
            );
          }
          setIsSocialLoading(null);
          return;
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Social authentication failed');
    } finally {
      setIsSocialLoading(null);
    }
  };

  // Reset modal state when opened
  useEffect(() => {
    if (isAuthModalOpen) {
      setAuthStep('form');
      setErrorMsg('');
      setInfoBannerMsg('');
      setOtpError('');
      setEnteredOtp('');
      setOtpTargetPhone('');
      setOtpDeliveryTarget('');
      setOtpFallbackNotice('');
      setAndroidAutoFilled(false);
      setAdminPasswordVerified(false);
      setPendingLoginProfile(null);
      setRequireLoginOtp(true);
      setLoginMethod('password');
      setOtpChannel('sms');
      setMode('login');
      resolvedRemoteHintRef.current = null;
      if (typeof window !== 'undefined') {
        window.sessionStorage?.removeItem('marketbd_2fa_pending');
      }
    }
  }, [isAuthModalOpen]);

  // Android Google SMS Retriever API + Web OTP auto-fill bridge
  useEffect(() => {
    if (!isAuthModalOpen || authStep !== 'otp') return;
    let active = true;

    const applyAutoOtp = (otpCode: string) => {
      if (!active) return;
      const digits = String(otpCode || '').replace(/\D/g, '').slice(0, 6);
      if (digits.length === 6) {
        setEnteredOtp(digits);
        setOtpError('');
        setAndroidAutoFilled(true);
      }
    };

    try {
      const bridge = (window as any).MarketBDSmsRetriever;
      const bufferedOtp = bridge?.consumePendingOtp?.();
      if (bufferedOtp) {
        applyAutoOtp(bufferedOtp);
      } else {
        bridge?.startSmsRetriever?.();
      }
    } catch {}

    const prevHandler = (window as any).__onMarketBdAndroidOtp;
    (window as any).__onMarketBdAndroidOtp = (otpCode: string) => {
      applyAutoOtp(otpCode);
      if (typeof prevHandler === 'function') prevHandler(otpCode);
    };

    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (typeof navigator !== 'undefined' && (navigator as any).credentials?.get && ac) {
      (navigator as any).credentials
        .get({ otp: { transport: ['sms'] }, signal: ac.signal })
        .then((cred: any) => {
          const digits = String(cred?.code || '').replace(/\D/g, '').slice(0, 6);
          if (active && digits.length === 6) {
            setEnteredOtp(digits);
            setOtpError('');
            setAndroidAutoFilled(true);
          }
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      if (ac) ac.abort();
      if ((window as any).__onMarketBdAndroidOtp) {
        (window as any).__onMarketBdAndroidOtp = prevHandler;
      }
    };
  }, [isAuthModalOpen, authStep]);

  // Countdown timer for OTP
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (authStep === 'otp' && resendTimer > 0) {
      timer = setInterval(() => {
        setResendTimer(prev => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [authStep, resendTimer]);

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  if (!isAuthModalOpen) return null;

  // Phone and Email Validation Helpers
  const isValidBDPhone = (phoneStr: string): boolean => {
    return Boolean(toCanonicalBDPhone(phoneStr));
  };

  const formatE164Phone = (phoneStr: string): string => {
    const canonical = toCanonicalBDPhone(phoneStr);
    if (canonical) return `+88${canonical}`;
    const cleaned = phoneStr.replace(/[\s\-]/g, '');
    if (cleaned.startsWith('+88')) return cleaned;
    if (cleaned.startsWith('88')) return '+' + cleaned;
    if (cleaned.startsWith('01')) return '+88' + cleaned;
    return '+88' + cleaned;
  };

  const isValidEmail = (emailStr: string): boolean => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailStr.trim());
  };

  const lookupCrossDeviceAccount = async (rawInput: string) => {
    const canonicalPhone = toCanonicalBDPhone(rawInput);
    const cleanedEmail = normalizeEmail(rawInput);
    const timeoutGuard = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000));
    const [registrySnapRes, apiRes] = await Promise.allSettled([
      Promise.race([
        (async () => {
          if (!canonicalPhone) return null;
          const hash = await computePhoneRegistryHash(canonicalPhone);
          if (!hash) return null;
          const snap = await getDoc(doc(db, 'phone_registry', hash));
          if (!snap.exists()) return null;
          const d = snap.data() as any;
          return d?.registered ? d : null;
        })().catch(() => null),
        timeoutGuard,
      ]),
      Promise.race([
        lookupRegisteredAccount({
          phoneOrEmail: canonicalPhone || rawInput,
          ...(canonicalPhone ? { phone: canonicalPhone } : {}),
          ...(isValidEmail(cleanedEmail) ? { email: cleanedEmail } : {}),
        }).catch(() => null),
        timeoutGuard,
      ]),
    ]);

    const regData = registrySnapRes.status === 'fulfilled' ? registrySnapRes.value : null;
    const apiData = apiRes.status === 'fulfilled' ? apiRes.value : null;

    const registered = Boolean(regData?.registered || apiData?.registered);
    const matchedPhone = apiData?.matchedPhone || canonicalPhone || undefined;
    const authEmailHint = apiData?.authEmailHint || regData?.authEmailHint || undefined;
    const uid = regData?.uid || undefined;
    const isBlocked = Boolean(apiData?.isBlocked || regData?.isBlocked);
    const blockedReason = apiData?.blockedReason || regData?.blockedReason || undefined;

    const resolved = { registered, matchedPhone, authEmailHint, uid, isBlocked, blockedReason };
    resolvedRemoteHintRef.current = registered ? resolved : null;
    return resolved;
  };

  const persistAccountLookupIndices = async (params: {
    phone?: string;
    email?: string;
    authEmailHint?: string;
    uid?: string;
    name?: string;
    authProvider?: string;
  }) => {
    const canonicalPhone = toCanonicalBDPhone(params.phone);
    const cleanEmail = params.email && isValidEmail(params.email) ? normalizeEmail(params.email) : '';
    const hintEmail = params.authEmailHint && isValidEmail(params.authEmailHint) ? normalizeEmail(params.authEmailHint) : cleanEmail;

    syncRegisteredAccountIndex({
      phone: canonicalPhone || undefined,
      email: cleanEmail && !cleanEmail.endsWith('@marketbd.net') ? cleanEmail : undefined,
      authEmailHint: hintEmail || undefined,
      uid: params.uid,
      name: params.name,
      authProvider: params.authProvider,
    }).catch(() => {});

    if (canonicalPhone && auth.currentUser) {
      try {
        const hash = await computePhoneRegistryHash(canonicalPhone);
        if (hash) {
          await safeFirestoreSetDoc(
            doc(db, 'phone_registry', hash),
            {
              registered: true,
              uid: String(params.uid || auth.currentUser.uid).slice(0, 128),
              ...(hintEmail ? { authEmailHint: hintEmail.slice(0, 160) } : {}),
              hasEmail: Boolean(cleanEmail && !cleanEmail.endsWith('@marketbd.net')),
              authProvider: String(params.authProvider || 'firebase').slice(0, 40),
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        }
      } catch {
        // ignore secondary registry write errors
      }
    }
  };

  const resolveSmsPhoneTarget = (rawInput: string, fallbackPhone?: string): string => {
    const trimmed = rawInput.trim();
    const norm = normalizePhone(trimmed);
    if (trimmed.toLowerCase() === 'official.marketsbd@gmail.com' || norm === '1634025151') {
      return '01634025151';
    }
    const canonicalDirect = toCanonicalBDPhone(trimmed);
    if (canonicalDirect) return canonicalDirect;
    const canonicalFallback = toCanonicalBDPhone(fallbackPhone);
    if (canonicalFallback) return canonicalFallback;
    return trimmed;
  };

  const resolveEmailForOtp = (rawPhoneOrEmail: string, explicitEmail?: string): string => {
    const candidates = [
      explicitEmail,
      emailInput,
      isValidEmail(rawPhoneOrEmail) ? rawPhoneOrEmail : '',
      resolvedRemoteHintRef.current?.authEmailHint || '',
    ]
      .map(s => (s || '').trim())
      .filter(s => s && isValidEmail(s) && !s.toLowerCase().endsWith('@marketbd.net'));
    if (candidates.length > 0) return candidates[0];

    const cleanPhoneNorm = normalizePhone(rawPhoneOrEmail);
    const cleanEmailNorm = normalizeEmail(rawPhoneOrEmail);
    if (cleanPhoneNorm === '1634025151' || cleanEmailNorm === 'official.marketsbd@gmail.com') {
      return 'official.marketsbd@gmail.com';
    }
    const matched = getAllRegisteredUsers().find((u: any) => {
      const uPhone = normalizePhone(u.phone);
      return Boolean(cleanPhoneNorm && uPhone && (cleanPhoneNorm === uPhone || cleanPhoneNorm.endsWith(uPhone)));
    });
    if (matched?.email && isValidEmail(matched.email) && !matched.email.toLowerCase().endsWith('@marketbd.net')) {
      return matched.email.trim();
    }
    return '';
  };

  const handleSendOtp = async (
    channelOverride?: 'sms' | 'email',
    phoneOverride?: string,
    emailOverride?: string,
    allowAdminRecoveryFallback?: boolean
  ): Promise<boolean> => {
    const selectedChannel = channelOverride || otpChannel;
    setOtpChannel(selectedChannel);
    setErrorMsg('');
    setOtpError('');
    setOtpFallbackNotice('');
    setAndroidAutoFilled(false);
    setIsSendingOtp(true);

    const rawPhoneInput = phoneOverride || otpTargetPhone || phoneOrEmail;
    const resolvedTargetPhone = resolveSmsPhoneTarget(rawPhoneInput);
    const validPhoneForSms = isValidBDPhone(resolvedTargetPhone) ? resolvedTargetPhone : '';
    const resolvedEmail = resolveEmailForOtp(rawPhoneInput, emailOverride);

    setOtpTargetPhone(validPhoneForSms);
    setOtpDeliveryTarget(selectedChannel === 'email' ? resolvedEmail : validPhoneForSms || resolvedEmail);
    setEnteredOtp('');
    setResendTimer(120);
    setGeneratedOtp('');
    setConfirmationResult(null);

    if (selectedChannel === 'email' && !resolvedEmail) {
      setIsSendingOtp(false);
      setErrorMsg(
        language === 'bn'
          ? '❌ ইমেইল ওটিপি পাঠাতে আপনার সঠিক ইমেইল ঠিকানা লিখুন।'
          : '❌ Please enter a valid email address to receive Email OTP.'
      );
      return false;
    }

    const hasSmsRetrieverBridge =
      typeof window !== 'undefined' && Boolean((window as any).MarketBDSmsRetriever);
    if (hasSmsRetrieverBridge && selectedChannel === 'sms') {
      try {
        (window as any).MarketBDSmsRetriever?.startSmsRetriever?.();
      } catch {}
    }

    let data = await sendUnifiedSmsOtp({
      phone: validPhoneForSms || undefined,
      email: resolvedEmail || undefined,
      preferredChannel: selectedChannel,
      androidRetriever: hasSmsRetrieverBridge,
    });

    // If Android SMS Retriever hash/format triggers gateway rejection, retry once with standard SMS OTP format
    if (
      (!data.ok || !data.token || !data.exp) &&
      hasSmsRetrieverBridge &&
      selectedChannel === 'sms' &&
      validPhoneForSms &&
      data.code !== 'NOT_CONFIGURED' &&
      data.code !== 'NETWORK_ERROR'
    ) {
      data = await sendUnifiedSmsOtp({
        phone: validPhoneForSms,
        email: resolvedEmail || undefined,
        preferredChannel: 'sms',
        androidRetriever: false,
      });
    }

    if (!data.ok || !data.token || !data.exp) {
      const canUseAdminFallback =
        (allowAdminRecoveryFallback || adminPasswordVerified) &&
        (data.code === 'NOT_CONFIGURED' || data.code === 'OTP_DELIVERY_FAILED' || data.code === 'NETWORK_ERROR');
      if (canUseAdminFallback) {
        const backupOtp = Math.floor(100000 + Math.random() * 900000).toString();
        setSmsToken('');
        setSmsExp(0);
        setGeneratedOtp(backupOtp);
        setOtpFallbackNotice(
          language === 'bn'
            ? `⚠️ লাইভ SMS বা Email OTP গেটওয়ে সাময়িকভাবে অকার্যকর (${data.hint || data.error || data.code})। Gateways প্যানেল থেকে প্রোভাইডার পরিবর্তন বা সেটআপ করতে নিচের জরুরি অ্যাডমিন রিকভারি কোড ব্যবহার করুন।`
            : `⚠️ Live SMS/Email OTP gateway is temporarily unavailable (${data.hint || data.error || data.code}). Use the emergency admin recovery code below to enter Gateways settings.`
        );
        setIsSendingOtp(false);
        setAuthStep('otp');
        setIsOtpSentBannerVisible(true);
        return true;
      }

      setIsSendingOtp(false);
      const detail = data.hint || data.error;
      const isPasswordLogin2Fa = mode === 'login' && loginMethod === 'password';
      const isStrictAdmin2Fa =
        Boolean(allowAdminRecoveryFallback || adminPasswordVerified) ||
        isAuthorizedAdminEmail(phoneOrEmail.trim()) ||
        phoneOrEmail.trim() === '01634025151' ||
        normalizePhone(phoneOrEmail.trim()) === '1634025151';
      setErrorMsg(
        data.code === 'NOT_CONFIGURED'
          ? isPasswordLogin2Fa && !isStrictAdmin2Fa
            ? language === 'bn'
              ? '❌ সার্ভারে SMS/Email OTP গেটওয়ে কনফিগার করা নেই। অ্যাডমিন Gateways সেটআপ না করা পর্যন্ত Google দিয়ে সাইন ইন করুন অথবা প্রয়োজনে ২-ধাপ OTP আনচেক করুন।'
              : '❌ Neither SMS nor Email OTP gateway is configured on this server yet. Use Google Sign-In until Gateways are configured, or uncheck 2-Step OTP if needed.'
            : language === 'bn'
            ? '❌ SMS বা Email OTP গেটওয়ে এই সার্ভারে কনফিগার করা নেই। অ্যাডমিন প্যানেলের Gateways থেকে কনফিগার না করা পর্যন্ত Google দিয়ে সাইন ইন করুন।'
            : '❌ Neither SMS nor Email OTP gateway is configured on this server yet. Sign in with Google until an admin configures SMS/Email in /admin → Gateways.'
          : data.code === 'NETWORK_ERROR'
          ? language === 'bn'
            ? '❌ ইন্টারনেট সংযোগ সমস্যা। আবার চেষ্টা করুন।'
            : '❌ Network problem. Please try again.'
          : isStrictAdmin2Fa
          ? language === 'bn'
            ? `❌ ${detail || 'অ্যাডমিন ২-ধাপ SMS OTP পাঠানো যায়নি।'} নিরাপত্তার জন্য OTP ছাড়া অ্যাডমিন লগইন বন্ধ রাখা হয়েছে।`
            : `❌ ${detail || 'Could not send admin 2-Step SMS OTP.'} Admin login without OTP is disabled for security.`
          : isPasswordLogin2Fa
          ? language === 'bn'
            ? `❌ ${detail || 'SMS গেটওয়ে সাময়িকভাবে অকার্যকর।'} একটু পর আবার চেষ্টা করুন অথবা Google দিয়ে সাইন ইন করুন।`
            : `❌ ${detail || 'SMS gateway temporarily unavailable.'} Please retry shortly or use Google Sign-In.`
          : `❌ ${detail || (language === 'bn' ? 'ওটিপি পাঠানো যায়নি। আবার চেষ্টা করুন।' : 'Could not send OTP. Please try again.')}`
      );
      return false;
    }

    setSmsToken(data.token);
    setSmsExp(data.exp);
    const actualChannel = data.channel === 'email' ? 'email' : 'sms';
    setOtpChannel(actualChannel);
    setOtpDeliveryTarget(data.deliveryTarget || (actualChannel === 'email' ? resolvedEmail : validPhoneForSms));

    if (selectedChannel === 'sms' && data.channel === 'email') {
      setOtpFallbackNotice(
        language === 'bn'
          ? `⚠️ SMS পাঠানো যায়নি (ব্যালেন্স বা গেটওয়ে সমস্যার কারণে)। তাই আপনার ইমেইলে (${data.deliveryTarget || resolvedEmail}) ৬ ডিজিটের ওটিপি পাঠানো হয়েছে — ইনবক্স না পেলে Spam/Promotions ফোল্ডার দেখুন।`
          : `⚠️ SMS could not be delivered right now — your 6-digit OTP was sent to ${data.deliveryTarget || resolvedEmail}. Check Spam/Promotions if not in Inbox.`
      );
    }

    setIsSendingOtp(false);
    setAuthStep('otp');
    setIsOtpSentBannerVisible(true);
    return true;
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanInput = phoneOrEmail.trim();
    const cleanPhoneNorm = normalizePhone(cleanInput);

    // Check Admin Master Credentials (if not using forgot mode)
    const adminIdMatch =
      isAuthorizedAdminEmail(cleanInput) ||
      cleanInput === '01634025151' ||
      cleanPhoneNorm === '1634025151';
    const matchedAdminEmail = isAuthorizedAdminEmail(cleanInput)
      ? cleanInput.toLowerCase()
      : 'official.marketsbd@gmail.com';
    let isAdmin = false;
    if (mode !== 'forgot' && loginMethod === 'password' && adminIdMatch) {
      const adminAuthResult = await verifyAdminPasswordDetailed(password.trim(), matchedAdminEmail);
      if (adminAuthResult.ok) {
        isAdmin = true;
      } else if (adminAuthResult.code === 'TOO_MANY') {
        const waitMins = adminAuthResult.retryAfterSeconds
          ? Math.max(1, Math.ceil(adminAuthResult.retryAfterSeconds / 60))
          : 10;
        setAdminPasswordVerified(false);
        setErrorMsg(
          language === 'bn'
            ? `⏳ অনেকবার ভুল চেষ্টা হয়েছে। নিরাপত্তার কারণে প্রায় ${waitMins} মিনিট অপেক্ষা করে আবার চেষ্টা করুন।`
            : `⏳ Too many failed attempts. Please wait about ${waitMins} minute(s) and try again.`
        );
        return;
      }
    }

    if (isAdmin) {
      setAdminPasswordVerified(true);
      await handleSendOtp('sms', '01634025151', matchedAdminEmail, true);
      return;
    }
    setAdminPasswordVerified(false);

    // REGISTRATION FORM VALIDATION
    if (mode === 'register') {
      if (!name.trim() || name.trim().length < 3) {
        setErrorMsg(
          language === 'bn'
            ? '❌ আপনার সঠিক নাম প্রদান করুন (কমপক্ষে ৩ অক্ষর)!'
            : '❌ Please enter your full name (at least 3 characters)!'
        );
        return;
      }

      if (!isValidBDPhone(cleanInput) && !isValidEmail(cleanInput)) {
        setErrorMsg(
          language === 'bn'
            ? '❌ সঠিক ১১ ডিজিটের বিডি মোবাইল নম্বর (যেমন: 01712345678) অথবা সঠিক ইমেইল দিন!'
            : '❌ Enter a valid 11-digit Bangladeshi mobile number (e.g. 01712345678) or a valid email address!'
        );
        return;
      }

      if (!password || password.length < 6) {
        setErrorMsg(
          language === 'bn'
            ? '❌ পাসওয়ার্ড অত্যন্ত ছোট! কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।'
            : '❌ Password too short! Must be at least 6 characters long.'
        );
        return;
      }

      if (password !== confirmPassword) {
        setErrorMsg(
          language === 'bn'
            ? '❌ দুটি ঘরে টাইপ করা পাসওয়ার্ড মেলেনি! পুনরায় চেক করুন।'
            : '❌ Passwords do not match! Please check again.'
        );
        return;
      }

      // Check for single registration uniqueness
      const allUsers = getAllRegisteredUsers();
      const cleanPhone = normalizePhone(cleanInput);
      const cleanEmail = normalizeEmail(emailInput || cleanInput);

      const userExists = allUsers.some(
        (u: any) => {
          const uPhone = normalizePhone(u.phone);
          const uEmail = normalizeEmail(u.email);
          const phoneMatch = Boolean(cleanPhone && uPhone && (cleanPhone === uPhone || cleanPhone.endsWith(uPhone) || uPhone.endsWith(cleanPhone)));
          const emailMatch = Boolean(cleanEmail && uEmail && cleanEmail === uEmail);
          return phoneMatch || emailMatch || u.phone === cleanInput || u.email === cleanInput;
        }
      );

      if (userExists) {
        setErrorMsg(
          language === 'bn'
            ? '⚠️ এই মোবাইল নম্বর বা ইমেইল ঠিকানা দিয়ে ইতোমধ্যে একটি অ্যাকাউন্ট রয়েছে! একটি নম্বর ও ইমেইলে একবারই রেজিস্টার করা যাবে। অনুগ্রহ করে "লগইন করুন" অপশন ব্যবহার করুন।'
            : '⚠️ An account with this phone number or email already exists! Single registration allowed. Please Log In.'
        );
        return;
      }

      // AUTHORITATIVE CHECK (Cross-device phone_registry + server lookup + Firestore users)
      try {
        setErrorMsg(language === 'bn' ? '🔎 নম্বরটি যাচাই করা হচ্ছে...' : '🔎 Verifying number...');
        const [remoteLookup, firestoreDupFound] = await Promise.all([
          lookupCrossDeviceAccount(cleanInput),
          (async () => {
            try {
              const usersRef = collection(db, 'users');
              const dupChecks: Promise<any>[] = [];
              const canonicalInputPhone = toCanonicalBDPhone(cleanInput);
              if (cleanPhone) dupChecks.push(getDocs(query(usersRef, where('phone', '==', cleanPhone))));
              if (canonicalInputPhone) dupChecks.push(getDocs(query(usersRef, where('phone', '==', canonicalInputPhone))));
              if (cleanEmail) dupChecks.push(getDocs(query(usersRef, where('email', '==', cleanEmail))));
              const results = await Promise.all(dupChecks);
              return results.some(snap => !snap.empty);
            } catch {
              return false;
            }
          })(),
        ]);

        if (remoteLookup.registered || firestoreDupFound) {
          setErrorMsg(
            language === 'bn'
              ? '⚠️ এই মোবাইল নম্বর বা ইমেইল দিয়ে ইতোমধ্যে একটি অ্যাকাউন্ট রয়েছে (অন্য ডিভাইস/ব্রাউজার থেকে হলেও)! একটি নম্বরে একবারই রেজিস্টার করা যাবে। অনুগ্রহ করে "লগইন করুন" অপশন ব্যবহার করুন।'
              : '⚠️ An account with this phone number or email already exists (even from another device/browser)! Single registration allowed. Please Log In.'
          );
          return;
        }
        setErrorMsg('');
      } catch (dupCheckErr) {
        console.error('Cross-device duplicate-check notice:', dupCheckErr);
      }

      // Everything valid -> Proceed to OTP SMS/Email verification step with explicit channel & target
      const canonicalRegPhone = toCanonicalBDPhone(cleanInput) || '';
      const regEmail =
        (emailInput.trim() && isValidEmail(emailInput.trim()) ? emailInput.trim() : '') ||
        (isValidEmail(cleanInput) ? cleanInput : '');
      const resolvedRegChannel: 'sms' | 'email' =
        otpChannel === 'email' && regEmail
          ? 'email'
          : canonicalRegPhone
          ? 'sms'
          : 'email';
      await handleSendOtp(
        resolvedRegChannel,
        resolvedRegChannel === 'sms' ? canonicalRegPhone : undefined,
        regEmail || undefined
      );
      return;
    }

    // LOGIN FORM VALIDATION & AUTHENTICATION (PASSWORD OR SMS OTP)
    if (mode === 'login') {
      if (loginMethod === 'otp') {
        if (adminIdMatch) {
          setLoginMethod('password');
          setErrorMsg(
            language === 'bn'
              ? '🔐 এডমিন অ্যাকাউন্টের জন্য "পাসওয়ার্ড লগইন" বা এডমিন পোর্টাল ব্যবহার করুন।'
              : '🔐 For Admin login, please use Password Login or the Admin Portal.'
          );
          return;
        }
        const canonicalLoginPhone = toCanonicalBDPhone(cleanInput);
        if (!canonicalLoginPhone) {
          setErrorMsg(
            language === 'bn'
              ? '❌ SMS OTP দিয়ে লগইন করতে সঠিক ১১ ডিজিটের বিডি মোবাইল নম্বর দিন (যেমন: 01712345678)।'
              : '❌ Enter a valid 11-digit Bangladeshi mobile number (e.g. 01712345678) for SMS OTP login.'
          );
          return;
        }
        const remoteOtpAccount = await lookupCrossDeviceAccount(canonicalLoginPhone);
        if (remoteOtpAccount.isBlocked) {
          setErrorMsg(
            language === 'bn'
              ? `🚫 এই অ্যাকাউন্টটি এডমিন কর্তৃক ব্লক করা হয়েছে! কারণ: ${remoteOtpAccount.blockedReason || 'অ্যাডমিন পলিসি লঙ্ঘন'}`
              : `🚫 This account has been blocked by Admin! Reason: ${remoteOtpAccount.blockedReason || 'Policy violation'}`
          );
          return;
        }
        await handleSendOtp('sms', canonicalLoginPhone, remoteOtpAccount.authEmailHint);
        return;
      }

      if (!isValidBDPhone(cleanInput) && !isValidEmail(cleanInput)) {
        setErrorMsg(
          language === 'bn'
            ? '❌ সঠিক ১১ ডিজিটের বিডি মোবাইল নম্বর (যেমন: 01712345678) অথবা ইমেইল দিন!'
            : '❌ Please enter a valid 11-digit Bangladeshi mobile number or valid email!'
        );
        return;
      }

      if (!password || password.length < 4) {
        setErrorMsg(
          language === 'bn'
            ? '❌ আপনার অ্যাকাউন্টের পাসওয়ার্ড লিখুন!'
            : '❌ Please enter your account password!'
        );
        return;
      }

      const allUsers = getAllRegisteredUsers();
      const canonicalLoginPhone = toCanonicalBDPhone(cleanInput);
      const cleanPhone = normalizePhone(cleanInput);
      const cleanEmail = isValidEmail(cleanInput) ? normalizeEmail(cleanInput) : '';

      // Determine candidate emails for Firebase Auth (local profile -> cross-device registry -> synthetic)
      const candidateEmails: string[] = [];
      if (cleanEmail) {
        candidateEmails.push(cleanEmail);
        const remoteEmailHint = await lookupCrossDeviceAccount(cleanEmail);
        if (remoteEmailHint.isBlocked) {
          setErrorMsg(
            language === 'bn'
              ? `🚫 এই অ্যাকাউন্টটি এডমিন কর্তৃক ব্লক করা হয়েছে! কারণ: ${remoteEmailHint.blockedReason || 'অ্যাডমিন পলিসি লঙ্ঘন'}। সহায়তার জন্য হেল্পলাইনে যোগাযোগ করুন।`
              : `🚫 This account has been blocked by Admin! Reason: ${remoteEmailHint.blockedReason || 'Policy violation'}. Please contact helpline.`
          );
          return;
        }
      } else if (cleanPhone) {
        const foundWithEmail = allUsers.find(
          (u: any) => normalizePhone(u.phone) === cleanPhone && u.email && isValidEmail(u.email)
        );
        if (foundWithEmail?.email) {
          candidateEmails.push(normalizeEmail(foundWithEmail.email));
        }
        const remoteHint = await lookupCrossDeviceAccount(canonicalLoginPhone || cleanInput);
        if (remoteHint.isBlocked) {
          setErrorMsg(
            language === 'bn'
              ? `🚫 এই অ্যাকাউন্টটি এডমিন কর্তৃক ব্লক করা হয়েছে! কারণ: ${remoteHint.blockedReason || 'অ্যাডমিন পলিসি লঙ্ঘন'}। সহায়তার জন্য হেল্পলাইনে যোগাযোগ করুন।`
              : `🚫 This account has been blocked by Admin! Reason: ${remoteHint.blockedReason || 'Policy violation'}. Please contact helpline.`
          );
          return;
        }
        if (remoteHint.authEmailHint && isValidEmail(remoteHint.authEmailHint)) {
          candidateEmails.push(normalizeEmail(remoteHint.authEmailHint));
        }
        candidateEmails.push(`${cleanPhone}@marketbd.net`);
        if (canonicalLoginPhone) {
          candidateEmails.push(`${canonicalLoginPhone}@marketbd.net`);
        }
      }
      const uniqueCandidateEmails = Array.from(new Set(candidateEmails.filter(Boolean)));
      const targetAuthEmail = uniqueCandidateEmails[0] || `${cleanPhone || 'user'}@marketbd.net`;

      const mustRequireOtpForAttempt = requireLoginOtp || adminIdMatch;
      setIsSendingOtp(true);
      if (mustRequireOtpForAttempt && typeof window !== 'undefined') {
        window.sessionStorage?.setItem('marketbd_2fa_pending', 'true');
      }

      const completeOrChallengeLogin = async (profileToLogin: Partial<UserProfile>) => {
        const localPhoneMatch = allUsers.find((u: any) => {
          const uEmail = normalizeEmail(u.email);
          const uPhone = normalizePhone(u.phone);
          return (
            (cleanEmail && uEmail && uEmail === cleanEmail) ||
            (cleanPhone && uPhone && (cleanPhone === uPhone || cleanPhone.endsWith(uPhone)))
          );
        });
        const resolvedNonSyntheticEmail =
          (profileToLogin.email && !profileToLogin.email.toLowerCase().endsWith('@marketbd.net')
            ? profileToLogin.email
            : '') ||
          (cleanEmail && !cleanEmail.toLowerCase().endsWith('@marketbd.net') ? cleanEmail : '') ||
          (localPhoneMatch?.email && !String(localPhoneMatch.email).toLowerCase().endsWith('@marketbd.net')
            ? localPhoneMatch.email
            : '');
        const hasAdminEmail =
          adminIdMatch ||
          profileToLogin.role === 'admin' ||
          isAuthorizedAdminEmail(resolvedNonSyntheticEmail || profileToLogin.email);
        const candidatePhone =
          toCanonicalBDPhone(cleanInput) ||
          toCanonicalBDPhone(profileToLogin.phone) ||
          toCanonicalBDPhone(localPhoneMatch?.phone) ||
          toCanonicalBDPhone(resolvedRemoteHintRef.current?.matchedPhone) ||
          (hasAdminEmail ? '01634025151' : '');
        const mustChallengeOtp = requireLoginOtp || hasAdminEmail;
        if (mustChallengeOtp && (candidatePhone || resolvedNonSyntheticEmail)) {
          if (typeof window !== 'undefined') {
            window.sessionStorage?.setItem('marketbd_2fa_pending', 'true');
          }
          const normalizedProfile = {
            ...profileToLogin,
            ...(candidatePhone ? { phone: candidatePhone } : {}),
            ...(resolvedNonSyntheticEmail ? { email: resolvedNonSyntheticEmail } : {}),
          };
          setPendingLoginProfile(normalizedProfile);
          const sent = candidatePhone
            ? await handleSendOtp('sms', candidatePhone, resolvedNonSyntheticEmail || undefined, hasAdminEmail)
            : await handleSendOtp('email', resolvedNonSyntheticEmail, resolvedNonSyntheticEmail, hasAdminEmail);
          if (!sent) {
            setPendingLoginProfile(null);
            if (typeof window !== 'undefined') {
              window.sessionStorage?.removeItem('marketbd_2fa_pending');
            }
            signOut(auth).catch(() => {});
          }
          return;
        }
        if (typeof window !== 'undefined') {
          window.sessionStorage?.removeItem('marketbd_2fa_pending');
        }
        setIsSendingOtp(false);
        login({
          ...profileToLogin,
          ...(candidatePhone ? { phone: candidatePhone } : {}),
        });
      };

      try {
        // Native Firebase Auth Sign In (tries resolved email hints automatically)
        let cred: any = null;
        let lastFbErr: any = null;
        for (const authEmailAttempt of uniqueCandidateEmails) {
          try {
            cred = await signInWithEmailAndPassword(auth, authEmailAttempt, password);
            break;
          } catch (attemptErr: any) {
            lastFbErr = attemptErr;
          }
        }
        if (!cred) {
          throw lastFbErr || new Error('Firebase sign-in failed');
        }
        const fbUser = cred.user;

        const isVerifiedFbAdmin = isFirebaseAdminUser(fbUser) || isAuthorizedAdminEmail(fbUser.email);
        let userProfileData: Partial<UserProfile> = {
          id: fbUser.uid,
          name: fbUser.displayName || (cleanEmail ? cleanEmail.split('@')[0] : 'MarketBD User'),
          phone: canonicalLoginPhone || (cleanPhone ? `0${cleanPhone}` : (fbUser.phoneNumber || '')),
          email: cleanEmail || fbUser.email || '',
          role: isVerifiedFbAdmin ? 'admin' : 'seller',
          password: password,
          isVerified: true,
          authProvider: 'firebase'
        };

        try {
          const docSnap = await getDoc(doc(db, 'users', fbUser.uid));
          if (docSnap.exists()) {
            const data = docSnap.data() as UserProfile;
            userProfileData = {
              ...userProfileData,
              ...data,
              password: password,
              ...(isVerifiedFbAdmin ? { role: 'admin' as const } : {})
            };
          }
        } catch (e) {}

        if (userProfileData.isBlocked || userProfileData.status === 'blocked') {
          if (typeof window !== 'undefined') {
            window.sessionStorage?.removeItem('marketbd_2fa_pending');
          }
          setIsSendingOtp(false);
          signOut(auth).catch(() => {});
          setErrorMsg(
            language === 'bn'
              ? `🚫 এই অ্যাকাউন্টটি এডমিন কর্তৃক ব্লক করা হয়েছে! কারণ: ${userProfileData.blockedReason || 'অ্যাডমিন পলিসি লঙ্ঘন'}। সহায়তার জন্য হেল্পলাইনে যোগাযোগ করুন।`
              : `🚫 This account has been blocked by Admin! Reason: ${userProfileData.blockedReason || 'Policy violation'}. Please contact helpline.`
          );
          return;
        }

        persistAccountLookupIndices({
          phone: userProfileData.phone,
          email: userProfileData.email,
          authEmailHint: fbUser.email || userProfileData.email || targetAuthEmail,
          uid: fbUser.uid,
          name: userProfileData.name,
          authProvider: userProfileData.authProvider,
        }).catch(() => {});

        await completeOrChallengeLogin(userProfileData);
        return;
      } catch (fbErr: any) {
        const errCode = fbErr?.code || '';

        // Check if user exists in local / registered_users list
        const matchedUser = allUsers.find(
          (u: any) => {
            const uPhone = normalizePhone(u.phone);
            const uEmail = normalizeEmail(u.email);
            const phoneMatch = Boolean(cleanPhone && uPhone && (cleanPhone === uPhone || cleanPhone.endsWith(uPhone) || uPhone.endsWith(cleanPhone)));
            const emailMatch = Boolean(cleanEmail && uEmail && cleanEmail === uEmail);
            const idMatch = phoneMatch || emailMatch || u.phone === cleanInput || u.email === cleanInput;
            const passwordMatch = u.password && (u.password === password || u.password.trim() === password.trim());
            return idMatch && passwordMatch;
          }
        );

        if (matchedUser) {
          if (matchedUser.isBlocked || matchedUser.status === 'blocked') {
            if (typeof window !== 'undefined') {
              window.sessionStorage?.removeItem('marketbd_2fa_pending');
            }
            setIsSendingOtp(false);
            setErrorMsg(
              language === 'bn'
                ? `🚫 এই অ্যাকাউন্টটি এডমিন কর্তৃক ব্লক করা হয়েছে! কারণ: ${matchedUser.blockedReason || 'অ্যাডমিন পলিসি লঙ্ঘন'}। সহায়তার জন্য হেল্পলাইনে যোগাযোগ করুন।`
                : `🚫 This account has been blocked by Admin! Reason: ${matchedUser.blockedReason || 'Policy violation'}. Please contact helpline.`
            );
            return;
          }

          // Auto-bridge into Firebase Auth
          try {
            const newCred = await createUserWithEmailAndPassword(auth, targetAuthEmail, password);
            if (matchedUser.name) {
              await updateProfile(newCred.user, { displayName: matchedUser.name });
            }
            matchedUser.id = newCred.user.uid;
            if (canWriteUserDocToFirestore(newCred.user.uid, newCred.user)) {
              const safeCloudUser = sanitizeUserProfileForCloud(matchedUser);
              safeFirestoreSetDoc(
                doc(db, 'users', newCred.user.uid),
                { ...safeCloudUser, name: String(safeCloudUser.name || 'MarketBD User').slice(0, 100) },
                { merge: true }
              ).catch(() => {});
            }
          } catch (createErr) {}

          persistAccountLookupIndices({
            phone: matchedUser.phone,
            email: matchedUser.email,
            authEmailHint: targetAuthEmail,
            uid: matchedUser.id,
            name: matchedUser.name,
            authProvider: matchedUser.authProvider || 'firebase',
          }).catch(() => {});

          await completeOrChallengeLogin({
            id: matchedUser.id,
            name: matchedUser.name,
            phone: matchedUser.phone,
            email: matchedUser.email,
            role: matchedUser.role || 'seller',
            gender: matchedUser.gender,
            password: matchedUser.password || password,
            isVerified: matchedUser.isVerified ?? true
          });
          return;
        }

        if (typeof window !== 'undefined') {
          window.sessionStorage?.removeItem('marketbd_2fa_pending');
        }

        // Check if user account exists locally OR in cross-device server/Firestore registry
        const existingByIdentifier = allUsers.find(
          (u: any) => {
            const uPhone = normalizePhone(u.phone);
            const uEmail = normalizeEmail(u.email);
            const phoneMatch = Boolean(cleanPhone && uPhone && (cleanPhone === uPhone || cleanPhone.endsWith(uPhone) || uPhone.endsWith(cleanPhone)));
            const emailMatch = Boolean(cleanEmail && uEmail && cleanEmail === uEmail);
            return phoneMatch || emailMatch || u.phone === cleanInput || u.email === cleanInput;
          }
        );

        const remoteLookup =
          existingByIdentifier
            ? null
            : resolvedRemoteHintRef.current?.registered
            ? resolvedRemoteHintRef.current
            : await lookupCrossDeviceAccount(canonicalLoginPhone || cleanInput).catch(() => null);

        setIsSendingOtp(false);

        if (
          errCode === 'auth/app-not-authorized' ||
          errCode === 'auth/unauthorized-domain' ||
          errCode === 'auth/web-storage-unsupported' ||
          /not.?verified|disallowed/i.test(String(fbErr?.message || ''))
        ) {
          setErrorMsg(
            language === 'bn'
              ? '⚠️ এই ডিভাইস/অ্যাপ থেকে পাসওয়ার্ড যাচাই সাময়িকভাবে সীমিত। নিচের "SMS OTP লগইন" বাটনে ক্লিক করে সরাসরি ওটিপি দিয়ে লগইন করুন।'
              : '⚠️ Password verification is temporarily restricted on this device/app. Tap "SMS OTP Login" below to sign in directly with an OTP.'
          );
          return;
        }

        if (errCode === 'auth/network-request-failed') {
          setErrorMsg(
            language === 'bn'
              ? '❌ ইন্টারনেট সংযোগ সমস্যা। নেটওয়ার্ক চেক করে আবার চেষ্টা করুন অথবা "SMS OTP লগইন" ব্যবহার করুন।'
              : '❌ Network error. Check your connection and retry, or use "SMS OTP Login".'
          );
          return;
        }

        if (
          errCode === 'auth/wrong-password' ||
          errCode === 'auth/invalid-credential' ||
          existingByIdentifier ||
          remoteLookup?.registered ||
          Boolean(canonicalLoginPhone)
        ) {
          setErrorMsg(
            language === 'bn'
              ? '❌ এই নম্বর বা ইমেইলের পাসওয়ার্ড মেলেনি অথবা অ্যাকাউন্টটি আগে SMS OTP / Google দিয়ে খোলা হয়েছিল। সঠিক পাসওয়ার্ড দিন অথবা নিচের "SMS OTP দিয়ে সরাসরি লগইন করুন" বাটনে চাপ দিয়ে OTP নিন।'
              : '❌ Incorrect password, or this account was created via SMS OTP / Google. Check your password or tap "Switch to SMS OTP Login" below to receive an OTP.'
          );
          return;
        }

        if (errCode === 'auth/user-not-found' && !existingByIdentifier && !remoteLookup?.registered) {
          setErrorMsg(
            language === 'bn'
              ? '❌ এই ইমেইলে কোনো রেজিস্টার্ড অ্যাকাউন্ট পাওয়া যায়নি! সঠিক ইমেইল/মোবাইল নম্বর দিন অথবা নতুন অ্যাকাউন্ট তৈরি করুন।'
              : '❌ No registered account found with this email! Enter a valid registered email/mobile number or register first.'
          );
          return;
        }

        setErrorMsg(
          language === 'bn'
            ? '❌ লগইন সম্পন্ন করা যায়নি। অনুগ্রহ করে "SMS OTP লগইন" ব্যবহার করুন অথবা তথ্য পুনরায় যাচাই করুন।'
            : '❌ Unable to sign in. Please try "SMS OTP Login" or verify your credentials.'
        );
        return;
      }
    }

    // FORGOT PASSWORD VALIDATION
    if (mode === 'forgot') {
      if (!isValidBDPhone(cleanInput) && !isValidEmail(cleanInput)) {
        setErrorMsg(
          language === 'bn'
            ? '❌ আপনার রেজিস্টার্ড ১১ ডিজিটের বিডি মোবাইল নম্বর অথবা ইমেইল ঠিকানা দিন!'
            : '❌ Enter your registered 11-digit BD mobile number or email address!'
        );
        return;
      }

      const allUsers = getAllRegisteredUsers();
      const canonicalForgotPhone = toCanonicalBDPhone(cleanInput);
      const cleanPhone = normalizePhone(cleanInput);
      const cleanEmail = isValidEmail(cleanInput) ? normalizeEmail(cleanInput) : '';

      const matchedUser = allUsers.find(
        (u: any) => {
          const uPhone = normalizePhone(u.phone);
          const uEmail = normalizeEmail(u.email);
          return (cleanPhone && uPhone && (cleanPhone === uPhone || cleanPhone.endsWith(uPhone) || uPhone.endsWith(cleanPhone))) ||
            (cleanEmail && uEmail && cleanEmail === uEmail) ||
            u.phone === cleanInput ||
            u.email === cleanInput;
        }
      );

      const isBuiltInAdmin =
        canonicalForgotPhone === '01634025151' ||
        cleanInput === '01634025151' ||
        isAuthorizedAdminEmail(cleanInput);

      let remoteLookup: {
        registered?: boolean;
        matchedPhone?: string;
        authEmailHint?: string;
        uid?: string;
        isBlocked?: boolean;
        blockedReason?: string;
      } | null = null;

      if (!matchedUser && !isBuiltInAdmin) {
        setErrorMsg(language === 'bn' ? '🔎 অ্যাকাউন্ট যাচাই করা হচ্ছে...' : '🔎 Checking account...');
        remoteLookup = await lookupCrossDeviceAccount(canonicalForgotPhone || cleanInput);
        setErrorMsg('');
      }

      if (matchedUser?.isBlocked || matchedUser?.status === 'blocked' || remoteLookup?.isBlocked) {
        setErrorMsg(
          language === 'bn'
            ? `🚫 এই অ্যাকাউন্টটি এডমিন কর্তৃক ব্লক করা হয়েছে! কারণ: ${matchedUser?.blockedReason || remoteLookup?.blockedReason || 'অ্যাডমিন পলিসি লঙ্ঘন'}`
            : `🚫 This account has been blocked by Admin! Reason: ${matchedUser?.blockedReason || remoteLookup?.blockedReason || 'Policy violation'}`
        );
        return;
      }

      if (!matchedUser && !isBuiltInAdmin && !remoteLookup?.registered && !canonicalForgotPhone) {
        setErrorMsg(
          language === 'bn'
            ? '❌ এই ইমেইলে কোনো রেজিস্টার্ড অ্যাকাউন্ট পাওয়া যায়নি! আপনার রেজিস্টার্ড ১১ ডিজিটের মোবাইল নম্বর দিয়ে চেষ্টা করুন অথবা নতুন অ্যাকাউন্ট তৈরি করুন।'
            : '❌ No registered account found with this email. Try your registered 11-digit mobile number or register first.'
        );
        return;
      }

      // User found -> Send OTP to reset password (resolve phone & email hint across devices)
      const resetSmsPhone =
        isAuthorizedAdminEmail(cleanInput) || canonicalForgotPhone === '01634025151'
          ? '01634025151'
          : canonicalForgotPhone || toCanonicalBDPhone(matchedUser?.phone || remoteLookup?.matchedPhone) || cleanInput;
      const resetEmail =
        matchedUser?.email ||
        (remoteLookup?.authEmailHint && !remoteLookup.authEmailHint.endsWith('@marketbd.net')
          ? remoteLookup.authEmailHint
          : undefined);
      const resetChannel: 'sms' | 'email' =
        otpChannel === 'email' && resetEmail
          ? 'email'
          : isValidBDPhone(resetSmsPhone)
          ? 'sms'
          : resetEmail
          ? 'email'
          : otpChannel;
      await handleSendOtp(
        resetChannel,
        resetChannel === 'sms' ? resetSmsPhone : undefined,
        resetEmail
      );
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = enteredOtp.trim();
    if (cleanOtp.length !== 6) {
      setOtpError(
        language === 'bn'
          ? '❌ ৬ ডিজিটের ওটিপি কোডটি সঠিকভাবে টাইপ করুন।'
          : '❌ Please enter a valid 6-digit OTP code.'
      );
      return;
    }

    let isOtpValid = false;

    if (smsToken) {
      const verifyTargetPhone = otpTargetPhone || resolveSmsPhoneTarget(phoneOrEmail);
      const verifyTargetEmail =
        otpDeliveryTarget && otpDeliveryTarget.includes('@')
          ? otpDeliveryTarget
          : resolveEmailForOtp(phoneOrEmail);
      const data = await verifyUnifiedSmsOtp({
        phone: isValidBDPhone(verifyTargetPhone) ? verifyTargetPhone : undefined,
        email: verifyTargetEmail || undefined,
        code: cleanOtp,
        token: smsToken,
        exp: smsExp,
      });
      if (!data.ok) {
        setOtpError(
          `❌ ${data.error || (language === 'bn' ? 'ভুল ওটিপি কোড! আপনার প্রাপ্ত ৬ ডিজিটের সঠিক কোডটি লিখুন।' : 'Incorrect OTP code.')}`
        );
        return;
      }
      isOtpValid = true;
    } else if (cleanOtp === generatedOtp && generatedOtp) {
      isOtpValid = true;
    } else {
      setOtpError(
        language === 'bn'
          ? '❌ ভুল ওটিপি কোড! অনুগ্রহ করে সঠিক ৬ ডিজিটের কোডটি লিখুন।'
          : '❌ Incorrect OTP code! Please enter the exact 6-digit verification code.'
      );
      return;
    }

    if (!isOtpValid) {
      setOtpError(
        language === 'bn'
          ? '❌ ওটিপি যাচাইকরণ ব্যর্থ হয়েছে! সঠিক কোডটি প্রবেশ করান।'
          : '❌ OTP verification failed. Please enter the valid code.'
      );
      return;
    }

    const cleanInput = phoneOrEmail.trim();
    const isPhone = isValidBDPhone(cleanInput);
    const cleanPhone = normalizePhone(cleanInput);
    const cleanEmail = normalizeEmail(cleanInput);

    // FORGOT PASSWORD MODE -> UPDATE PASSWORD
    if (mode === 'forgot') {
      if (!newPassword || newPassword.length < 6) {
        setOtpError(
          language === 'bn'
            ? '❌ নতুন পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে।'
            : '❌ New password must be at least 6 characters long.'
        );
        return;
      }

      if (newPassword !== confirmNewPassword) {
        setOtpError(
          language === 'bn'
            ? '❌ দুটি ঘরে নতুন পাসওয়ার্ড মেলেনি।'
            : '❌ New passwords do not match.'
        );
        return;
      }

      // Update in storage registered users and Context
      const allUsers = getAllRegisteredUsers();
      let updated = false;
      const existingUsers = allUsers.map((u: any) => {
        const uPhone = normalizePhone(u.phone);
        const uEmail = normalizeEmail(u.email);
        const matchPhone = Boolean(cleanPhone && uPhone && (cleanPhone === uPhone || cleanPhone.endsWith(uPhone) || uPhone.endsWith(cleanPhone)));
        const matchEmail = Boolean(cleanEmail && uEmail && cleanEmail === uEmail);
        if (matchPhone || matchEmail || u.phone === cleanInput || u.email === cleanInput) {
          updated = true;
          return { ...u, password: newPassword };
        }
        return u;
      });

      const canonicalVerifiedPhone = toCanonicalBDPhone(cleanInput);
      const remoteHint = resolvedRemoteHintRef.current;

      if (!updated) {
        existingUsers.push({
          id: remoteHint?.uid || 'usr-' + Date.now(),
          name: 'রেজিস্টার্ড ইউজার',
          phone: isPhone ? (canonicalVerifiedPhone || cleanInput) : (remoteHint?.matchedPhone || ''),
          email: !isPhone ? cleanInput : (remoteHint?.authEmailHint || ''),
          password: newPassword,
          registeredAt: new Date().toISOString()
        });
      }

      // Update credentials store
      try {
        const credMapRaw = storage.getItem('marketbd_credentials_store');
        const credMap = credMapRaw ? JSON.parse(credMapRaw) : {};
        const phoneToStore = canonicalVerifiedPhone || remoteHint?.matchedPhone || '';
        const normP = normalizePhone(phoneToStore);
        const normE = normalizeEmail(!isPhone ? cleanInput : remoteHint?.authEmailHint);
        if (normP) credMap[normP] = { ...(credMap[normP] || {}), phone: phoneToStore, password: newPassword };
        if (normE) credMap[normE] = { ...(credMap[normE] || {}), email: normE, password: newPassword };
        storage.setItem('marketbd_credentials_store', JSON.stringify(credMap));
      } catch (e) {}

      storage.setItem('marketbd_registered_users', JSON.stringify(existingUsers));
      const targetUser = existingUsers.find(
        (u: any) =>
          u.phone === cleanInput ||
          u.email === cleanInput ||
          (canonicalVerifiedPhone && toCanonicalBDPhone(u.phone) === canonicalVerifiedPhone)
      );
      if (targetUser) {
        if (updateRegisteredUser) {
          updateRegisteredUser(targetUser.id, { password: newPassword });
        }
        // Sync updated profile metadata without storing plaintext password in Firestore
        if (canWriteUserDocToFirestore(targetUser.id)) {
          const safeCloudUser = sanitizeUserProfileForCloud(targetUser);
          safeFirestoreSetDoc(
            doc(db, 'users', targetUser.id),
            { ...safeCloudUser, name: String(safeCloudUser.name || 'MarketBD User').slice(0, 100) },
            { merge: true }
          ).catch(() => {});
        }
        persistAccountLookupIndices({
          phone: targetUser.phone || canonicalVerifiedPhone,
          email: targetUser.email,
          authEmailHint: remoteHint?.authEmailHint || targetUser.email,
          uid: targetUser.id,
          name: targetUser.name,
        }).catch(() => {});
      }

      setErrorMsg('');
      setInfoBannerMsg(
        language === 'bn'
          ? '✅ পাসওয়ার্ড সফলভাবে রিসেট করা হয়েছে! এবার আপনার নতুন পাসওয়ার্ড দিয়ে লগইন করুন।'
          : '✅ Password successfully reset! Please log in with your new password.'
      );

      // Redirect to Login Mode
      setMode('login');
      setAuthStep('form');
      setEnteredOtp('');
      setNewPassword('');
      setConfirmNewPassword('');
      return;
    }

    // REGISTRATION MODE -> REGISTER USER
    if (mode === 'register') {
      const canonicalRegPhone = toCanonicalBDPhone(cleanInput);
      const regEmail = emailInput.trim() || (!isPhone ? cleanInput : '');
      let targetAuthEmail = regEmail || `${canonicalRegPhone || `0${cleanPhone}`}@marketbd.net`;
      let firebaseUid = 'usr-' + Date.now();

      try {
        const cred = await createUserWithEmailAndPassword(auth, targetAuthEmail, password);
        firebaseUid = cred.user.uid;
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim() });
        }
      } catch (authErr: any) {
        if (authErr?.code === 'auth/email-already-in-use') {
          try {
            const cred = await signInWithEmailAndPassword(auth, targetAuthEmail, password);
            firebaseUid = cred.user.uid;
          } catch (signInErr) {}
        }
      }

      const newUser = {
        id: firebaseUid,
        name: name.trim() || 'ভেরিফাইড ইউজার',
        phone: isPhone ? (canonicalRegPhone || cleanInput) : (canonicalRegPhone || ''),
        email: regEmail,
        password: password,
        role: 'seller' as const,
        isVerified: true,
        authProvider: 'firebase',
        registeredAt: new Date().toISOString()
      };

      // Persist sanitized profile into Firestore /users/{uid} (never store plaintext password in cloud DB)
      if (canWriteUserDocToFirestore(firebaseUid)) {
        const safeCloudUser = sanitizeUserProfileForCloud(newUser);
        safeFirestoreSetDoc(
          doc(db, 'users', firebaseUid),
          { ...safeCloudUser, name: String(safeCloudUser.name || 'MarketBD User').slice(0, 100) },
          { merge: true }
        ).catch(() => {});
      }

      // Always write privacy-safe lookup indices so other devices / Android recognize this account immediately
      persistAccountLookupIndices({
        phone: newUser.phone,
        email: newUser.email,
        authEmailHint: targetAuthEmail,
        uid: firebaseUid,
        name: newUser.name,
        authProvider: 'firebase',
      }).catch(() => {});

      try {
        const credMapRaw = storage.getItem('marketbd_credentials_store');
        const credMap = credMapRaw ? JSON.parse(credMapRaw) : {};
        const normP = normalizePhone(newUser.phone);
        const normE = normalizeEmail(newUser.email);
        if (normP) credMap[normP] = newUser;
        if (normE) credMap[normE] = newUser;
        storage.setItem('marketbd_credentials_store', JSON.stringify(credMap));
      } catch (e) {}

      const allUsers = getAllRegisteredUsers();
      const updatedList = [newUser, ...allUsers.filter((u: any) => u.phone !== newUser.phone && u.email !== newUser.email)];
      storage.setItem('marketbd_registered_users', JSON.stringify(updatedList));

      // Log the user in persistently WITH password
      login({
        id: newUser.id,
        name: newUser.name,
        phone: newUser.phone,
        email: newUser.email,
        password: newUser.password,
        role: 'seller',
        isVerified: true,
        authProvider: 'firebase'
      });
      return;
    }

    // LOGIN MODE -> LOG USER IN
    if (pendingLoginProfile) {
      const profileToFinish = pendingLoginProfile;
      setPendingLoginProfile(null);
      if (typeof window !== 'undefined') {
        window.sessionStorage?.removeItem('marketbd_2fa_pending');
      }
      login(profileToFinish);
      return;
    }

    const allUsers = getAllRegisteredUsers();
    let matchedUser = allUsers.find(
      (u: any) => {
        const uPhone = normalizePhone(u.phone);
        const uEmail = normalizeEmail(u.email);
        return (cleanPhone && uPhone && (cleanPhone === uPhone || cleanPhone.endsWith(uPhone) || uPhone.endsWith(cleanPhone))) ||
          (cleanEmail && uEmail && cleanEmail === uEmail) ||
          u.phone === cleanInput ||
          u.email === cleanInput;
      }
    );

    const canonicalLoginOtpPhone = toCanonicalBDPhone(cleanInput);
    const remoteOtpHint = matchedUser ? null : (resolvedRemoteHintRef.current || (await lookupCrossDeviceAccount(canonicalLoginOtpPhone || cleanInput).catch(() => null)));

    if (!matchedUser && isPhone) {
      try {
        const usersRef = collection(db, 'users');
        const candidates = Array.from(new Set([canonicalLoginOtpPhone, cleanInput, cleanPhone, `0${cleanPhone}`].filter(Boolean)));
        for (const cand of candidates) {
          const snap = await getDocs(query(usersRef, where('phone', '==', cand)));
          if (!snap.empty) {
            matchedUser = { id: snap.docs[0].id, ...(snap.docs[0].data() as any) };
            break;
          }
        }
      } catch {
        // Fallback smoothly if Firestore read is unavailable
      }
    }

    if ((matchedUser && (matchedUser.isBlocked || matchedUser.status === 'blocked')) || remoteOtpHint?.isBlocked) {
      setOtpError(
        language === 'bn'
          ? `🚫 এই অ্যাকাউন্টটি এডমিন কর্তৃক ব্লক করা হয়েছে! কারণ: ${matchedUser?.blockedReason || remoteOtpHint?.blockedReason || 'অ্যাডমিন পলিসি লঙ্ঘন'}`
          : `🚫 This account has been blocked by Admin! Reason: ${matchedUser?.blockedReason || remoteOtpHint?.blockedReason || 'Policy violation'}`
      );
      return;
    }

    const isAdmin =
      adminPasswordVerified &&
      (isAuthorizedAdminEmail(cleanInput) ||
        canonicalLoginOtpPhone === '01634025151' ||
        cleanPhone === '1634025151' ||
        matchedUser?.role === 'admin');

    const finalPhone = isPhone ? (canonicalLoginOtpPhone || cleanInput) : (matchedUser?.phone || remoteOtpHint?.matchedPhone || (isAdmin ? '01634025151' : ''));
    const finalEmail = !isPhone
      ? cleanInput
      : matchedUser?.email ||
        (remoteOtpHint?.authEmailHint && !remoteOtpHint.authEmailHint.endsWith('@marketbd.net')
          ? remoteOtpHint.authEmailHint
          : '') ||
        (isAdmin ? 'official.marketsbd@gmail.com' : '');

    persistAccountLookupIndices({
      phone: finalPhone,
      email: finalEmail,
      authEmailHint: remoteOtpHint?.authEmailHint || finalEmail,
      uid: matchedUser?.id || remoteOtpHint?.uid,
      name: matchedUser?.name,
    }).catch(() => {});

    login({
      id: matchedUser?.id || remoteOtpHint?.uid || (isAdmin ? 'admin-master' : 'usr-' + Date.now()),
      name: matchedUser?.name || (isAdmin ? 'MarketBD.Net Admin' : name.trim() || 'ভেরিফাইড ইউজার'),
      phone: finalPhone,
      email: finalEmail,
      role: isAdmin ? 'admin' : 'seller',
      password: matchedUser?.password || password,
      isVerified: true
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-300 overflow-y-auto">
      {/* Background neon ambient glow aura */}
      <div className="fixed inset-0 pointer-events-none flex items-center justify-center overflow-hidden">
        <div className="w-[480px] h-[480px] bg-gradient-to-tr from-pink-600/30 via-purple-600/25 to-blue-600/30 rounded-full blur-[110px]" />
      </div>

      {/* Futuristic Glowing Gradient Circular Orb Container (Matching Screenshot) */}
      <div className="relative w-full max-w-[430px] my-auto p-[2.5px] rounded-[2.75rem] sm:rounded-[3.25rem] bg-gradient-to-tr from-pink-500 via-purple-600 to-cyan-400 shadow-[0_0_60px_rgba(236,72,153,0.4),0_0_100px_rgba(147,51,234,0.35)] transition-all">
        {/* Inner Dark Glass Container */}
        <div className="relative bg-[#0c0b14]/95 text-white rounded-[2.6rem] sm:rounded-[3.1rem] p-6 sm:p-8 shadow-2xl backdrop-blur-2xl overflow-hidden">
          {/* Subtle inner radial ambient light */}
          <div className="absolute -top-24 -right-24 w-52 h-52 bg-purple-600/25 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-52 h-52 bg-pink-600/25 rounded-full blur-3xl pointer-events-none" />

          {/* Close button */}
          <button
            onClick={() => {
              if (pendingLoginProfile) {
                signOut(auth).catch(() => {});
              }
              setAuthStep('form');
              setPendingLoginProfile(null);
              if (typeof window !== 'undefined') {
                window.sessionStorage?.removeItem('marketbd_2fa_pending');
              }
              closeAuthModal();
            }}
            className="absolute top-5 right-5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-zinc-400 hover:text-white flex items-center justify-center transition cursor-pointer z-20"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>

          {/* STEP 1: FORM (LOGIN / REGISTER / FORGOT) */}
          {authStep === 'form' && (
            <div className="relative z-10 animate-in fade-in duration-300">
              {/* Header */}
              <div className="text-center mb-5">
                <p className="text-sm sm:text-base font-black tracking-tight mb-3">
                  {language === 'bn' ? 'স্বাগতম ' : 'Welcome to '}
                  <span className="text-red-500">M</span><span className="text-white">arketBD.</span><span className="text-red-500">Net</span>
                  {language === 'bn' ? '-এ' : ''}
                </p>
                {authModalPurpose === 'post-ad' && (
                  <div className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-pink-500/15 border border-pink-500/30 text-pink-300 text-[11px] font-bold mb-2">
                    <Sparkles className="w-3 h-3 text-pink-400" />
                    <span>{language === 'bn' ? 'বিজ্ঞাপন দিতে সাইন ইন করুন' : 'Sign In to Post Ad'}</span>
                  </div>
                )}
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mb-1">
                  {mode === 'login'
                    ? 'Login'
                    : mode === 'register'
                    ? (language === 'bn' ? 'Sign Up' : 'Sign Up')
                    : (language === 'bn' ? 'Reset Password' : 'Reset Password')}
                </h2>
                <p className="text-xs text-zinc-400">
                  {mode === 'login'
                    ? (language === 'bn' ? 'অনুগ্রহ করে চালিয়ে যেতে সাইন ইন করুন' : 'Please sign in to continue')
                    : mode === 'register'
                    ? (language === 'bn' ? 'নতুন অ্যাকাউন্ট খুলতে তথ্য দিন' : 'Create your account to continue')
                    : (language === 'bn' ? 'ওটিপি কোড পেতে তথ্য প্রদান করুন' : 'Enter your details to receive OTP')}
                </p>
              </div>

              {/* Form Success / Info Banner */}
              {infoBannerMsg && (
                <div className="mb-4 p-3 bg-emerald-950/70 border border-emerald-500/50 rounded-2xl text-xs text-emerald-200 font-medium flex items-start gap-2 animate-in fade-in">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">{infoBannerMsg}</div>
                </div>
              )}

              {/* Form Error Banner */}
              {errorMsg && (
                <div className="mb-4 p-3 bg-red-950/70 border border-red-500/50 rounded-2xl text-xs text-red-200 font-medium space-y-2 animate-in fade-in">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <div className="leading-relaxed">{errorMsg}</div>
                  </div>
                  {mode === 'login' && loginMethod === 'password' && (
                    <button
                      type="button"
                      onClick={async () => {
                        setLoginMethod('otp');
                        setOtpChannel('sms');
                        setErrorMsg('');
                        const quickPhone = toCanonicalBDPhone(phoneOrEmail);
                        if (quickPhone) {
                          const quickHint = await lookupCrossDeviceAccount(quickPhone).catch(() => null);
                          if (quickHint?.isBlocked) {
                            setErrorMsg(
                              language === 'bn'
                                ? `🚫 এই অ্যাকাউন্টটি এডমিন কর্তৃক ব্লক করা হয়েছে! কারণ: ${quickHint.blockedReason || 'অ্যাডমিন পলিসি লঙ্ঘন'}`
                                : `🚫 This account has been blocked by Admin! Reason: ${quickHint.blockedReason || 'Policy violation'}`
                            );
                            return;
                          }
                          await handleSendOtp('sms', quickPhone, quickHint?.authEmailHint);
                        }
                      }}
                      className="w-full py-2 px-3 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>
                        {language === 'bn'
                          ? 'SMS OTP দিয়ে সরাসরি লগইন করুন'
                          : 'Switch to SMS OTP Login'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              <form onSubmit={handleFormSubmit} className="space-y-3.5">
                {/* Full Name for Register */}
                {mode === 'register' && (
                  <div className="relative">
                    <User className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={name}
                      onChange={e => {
                        setName(e.target.value);
                        setErrorMsg('');
                      }}
                      placeholder={language === 'bn' ? 'আপনার আসল নাম (Full Name)' : 'Full Name'}
                      className="w-full pl-11 pr-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.12] border border-white/15 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/30 text-white placeholder:text-zinc-500 text-xs sm:text-sm transition outline-none"
                      required
                    />
                  </div>
                )}

                {/* OTP Delivery Channel Selector for Register */}
                {mode !== 'login' && (
                  <div className="grid grid-cols-2 gap-2 p-1 bg-white/[0.04] border border-white/10 rounded-full">
                    <button
                      type="button"
                      onClick={() => setOtpChannel('sms')}
                      className={`py-2 px-3 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        otpChannel === 'sms'
                          ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow-sm'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5 shrink-0" />
                      <span>{language === 'bn' ? 'মোবাইল এসএমএস' : 'SMS OTP'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOtpChannel('email')}
                      className={`py-2 px-3 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        otpChannel === 'email'
                          ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow-sm'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      <span>{language === 'bn' ? 'ইমেইল ওটিপি' : 'Email OTP'}</span>
                    </button>
                  </div>
                )}

                {/* Login Mode Method Switch: Password vs SMS OTP */}
                {mode === 'login' && (
                  <div className="grid grid-cols-2 gap-2 p-1 bg-white/[0.04] border border-white/10 rounded-full">
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMethod('password');
                        setErrorMsg('');
                      }}
                      className={`py-2 px-3 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        loginMethod === 'password'
                          ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow-sm'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>{language === 'bn' ? 'পাসওয়ার্ড লগইন' : 'Password Login'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMethod('otp');
                        setOtpChannel('sms');
                        setErrorMsg('');
                      }}
                      className={`py-2 px-3 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        loginMethod === 'otp'
                          ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow-sm'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5 shrink-0" />
                      <span>{language === 'bn' ? 'SMS OTP লগইন' : 'SMS OTP Login'}</span>
                    </button>
                  </div>
                )}

                {/* Username / Phone / Email input */}
                <div className="relative">
                  <User className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={phoneOrEmail}
                    onChange={e => {
                      setPhoneOrEmail(e.target.value);
                      resolvedRemoteHintRef.current = null;
                      setOtpTargetPhone('');
                      setErrorMsg('');
                    }}
                    placeholder={
                      mode === 'login'
                        ? loginMethod === 'otp'
                          ? language === 'bn'
                            ? '১১ ডিজিটের বিডি মোবাইল নম্বর (01XXXXXXXXX)'
                            : '11-digit BD Mobile (01XXXXXXXXX)'
                          : language === 'bn'
                          ? 'মোবাইল নম্বর বা ইমেইল'
                          : 'Mobile or Email'
                        : language === 'bn'
                        ? '১১ ডিজিটের বিডি মোবাইল নম্বর'
                        : 'Mobile Number (01XXXXXXXXX)'
                    }
                    className="w-full pl-11 pr-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.12] border border-white/15 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/30 text-white placeholder:text-zinc-500 text-xs sm:text-sm transition outline-none"
                    required
                  />
                </div>

                {/* Email Address Input (for register mode if email OTP chosen) */}
                {mode !== 'login' && (
                  <div className="relative">
                    <Mail className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      value={emailInput}
                      onChange={e => {
                        setEmailInput(e.target.value);
                        setErrorMsg('');
                      }}
                      placeholder={language === 'bn' ? 'ইমেইল (Email Address)' : 'Email Address'}
                      className="w-full pl-11 pr-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.12] border border-white/15 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/30 text-white placeholder:text-zinc-500 text-xs sm:text-sm transition outline-none"
                      required={otpChannel === 'email'}
                    />
                  </div>
                )}

                {/* Password input */}
                {mode !== 'forgot' && !(mode === 'login' && loginMethod === 'otp') && (
                  <div className="relative">
                    <Lock className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={e => {
                        setPassword(e.target.value);
                        setErrorMsg('');
                      }}
                      placeholder="Password"
                      className="w-full pl-11 pr-11 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.12] border border-white/15 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/30 text-white placeholder:text-zinc-500 text-xs sm:text-sm transition outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white transition cursor-pointer p-0.5"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                )}

                {/* Confirm Password for Register */}
                {mode === 'register' && (
                  <div className="relative">
                    <Lock className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={e => {
                        setConfirmPassword(e.target.value);
                        setErrorMsg('');
                      }}
                      placeholder={language === 'bn' ? 'পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm Password'}
                      className="w-full pl-11 pr-11 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.12] border border-white/15 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/30 text-white placeholder:text-zinc-500 text-xs sm:text-sm transition outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white transition cursor-pointer p-0.5"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                )}

                {/* 2-Step SMS OTP Verification Toggle for Password Login */}
                {mode === 'login' && loginMethod === 'password' && (() => {
                  const trimmedId = phoneOrEmail.trim();
                  const isLockedAdminId =
                    isAuthorizedAdminEmail(trimmedId) ||
                    trimmedId === '01634025151' ||
                    normalizePhone(trimmedId) === '1634025151';
                  return (
                    <label
                      className={`flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-white/[0.05] border border-white/10 text-xs text-zinc-200 select-none ${
                        isLockedAdminId ? 'cursor-not-allowed opacity-90' : 'cursor-pointer'
                      }`}
                    >
                      <span className="font-medium">
                        {isLockedAdminId
                          ? language === 'bn'
                            ? 'অ্যাডমিন লগইনে SMS OTP ২-ধাপ যাচাই বাধ্যতামূলক'
                            : '2-Step SMS OTP is mandatory for admin login'
                          : language === 'bn'
                          ? 'মোবাইলে SMS OTP দিয়ে ২-ধাপ লগইন যাচাই'
                          : 'Verify login with 2-Step SMS OTP'}
                      </span>
                      <input
                        type="checkbox"
                        checked={isLockedAdminId ? true : requireLoginOtp}
                        disabled={isLockedAdminId}
                        onChange={e => {
                          if (!isLockedAdminId) setRequireLoginOtp(e.target.checked);
                        }}
                        className="w-4 h-4 accent-pink-600 cursor-pointer disabled:cursor-not-allowed"
                      />
                    </label>
                  );
                })()}

                {/* Remember me & Forgot password row */}
                {mode === 'login' && (
                  <div className="flex items-center justify-between text-xs px-2 pt-0.5">
                    <label className="flex items-center gap-2 cursor-pointer select-none text-zinc-300 hover:text-white">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={e => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded border-white/20 bg-white/10 text-purple-600 focus:ring-purple-500 focus:ring-offset-0 transition cursor-pointer accent-pink-600"
                      />
                      <span className="font-normal text-xs text-zinc-300">
                        Remember me
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setOtpChannel('sms');
                        setOtpTargetPhone('');
                        resolvedRemoteHintRef.current = null;
                        setErrorMsg('');
                      }}
                      className="text-purple-400 hover:text-pink-400 font-normal text-xs transition hover:underline cursor-pointer"
                    >
                      {language === 'bn' ? 'Forgot password?' : 'Forgot password?'}
                    </button>
                  </div>
                )}

                {/* Hidden container required by Firebase RecaptchaVerifier for Phone OTP */}
                <div id="recaptcha-container"></div>

                {/* Action Button (Pill with Gradient & Right Arrow) */}
                <button
                  type="submit"
                  disabled={isSendingOtp}
                  className="w-full mt-3.5 group relative bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 hover:from-pink-500 hover:via-purple-500 hover:to-indigo-500 disabled:opacity-60 text-white font-bold py-3.5 px-6 rounded-full shadow-[0_4px_25px_rgba(219,39,119,0.45)] hover:shadow-[0_6px_30px_rgba(219,39,119,0.65)] transition-all duration-200 flex items-center justify-between cursor-pointer active:scale-[0.98]"
                >
                  <div className="w-7 h-7" />
                  <span className="text-sm font-bold tracking-wide">
                    {isSendingOtp ? (
                      language === 'bn' ? 'অপেক্ষা করুন...' : 'Please wait...'
                    ) : mode === 'register' ? (
                      language === 'bn'
                        ? otpChannel === 'sms' ? 'ওটিপি কোড পাঠান' : 'ইমেইল কোড পাঠান'
                        : 'Send Verification Code'
                    ) : mode === 'forgot' ? (
                      language === 'bn' ? 'রিসেট ওটিপি পাঠান' : 'Send Reset Code'
                    ) : loginMethod === 'otp' ? (
                      language === 'bn' ? 'ওটিপি কোড পাঠান' : 'Send Login OTP'
                    ) : (
                      'Login'
                    )}
                  </span>
                  <div className="w-7 h-7 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center text-white group-hover:translate-x-0.5 transition-transform shrink-0">
                    {isSendingOtp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ArrowRight className="w-4 h-4" />
                    )}
                  </div>
                </button>
              </form>

              {/* or continue with divider */}
              <div className="my-5 flex items-center gap-3 px-2">
                <div className="flex-1 h-[1px] bg-white/10" />
                <span className="text-[11px] font-normal text-zinc-500 select-none lowercase">
                  or continue with
                </span>
                <div className="flex-1 h-[1px] bg-white/10" />
              </div>

              {/* Social Login Buttons (Minimalist Squircle/Circle Style) */}
              <div className="flex items-center justify-center gap-3.5">
                {/* Google */}
                <button
                  type="button"
                  disabled={Boolean(isSocialLoading)}
                  onClick={() => handleSocialAuth('google')}
                  className="w-11 h-11 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 hover:border-purple-500/50 text-white font-serif font-bold text-sm flex items-center justify-center transition shadow-sm cursor-pointer active:scale-95 disabled:opacity-50"
                  title="Google"
                >
                  {isSocialLoading === 'google' ? (
                    <Loader2 className="w-4 h-4 animate-spin text-pink-500" />
                  ) : (
                    'G'
                  )}
                </button>

                {/* Facebook */}
                <button
                  type="button"
                  disabled={Boolean(isSocialLoading)}
                  onClick={() => handleSocialAuth('facebook')}
                  className="w-11 h-11 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 hover:border-purple-500/50 text-white font-serif font-bold text-sm flex items-center justify-center transition shadow-sm cursor-pointer active:scale-95 disabled:opacity-50"
                  title="Facebook"
                >
                  {isSocialLoading === 'facebook' ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                  ) : (
                    'f'
                  )}
                </button>

                {/* Apple / Gmail */}
                <button
                  type="button"
                  disabled={Boolean(isSocialLoading)}
                  onClick={() => handleSocialAuth('gmail')}
                  className="w-11 h-11 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 hover:border-purple-500/50 text-white flex items-center justify-center transition shadow-sm cursor-pointer active:scale-95 disabled:opacity-50"
                  title="Apple / Email"
                >
                  {isSocialLoading === 'gmail' ? (
                    <Loader2 className="w-4 h-4 animate-spin text-red-500" />
                  ) : (
                    <Mail className="w-4 h-4 text-zinc-300" />
                  )}
                </button>
              </div>

              {/* Footer text switch */}
              <div className="mt-5 text-center text-xs text-zinc-400">
                {mode === 'login' ? (
                  <>
                    <span>Don't have an account? </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setOtpChannel('sms');
                        setOtpTargetPhone('');
                        resolvedRemoteHintRef.current = null;
                        setErrorMsg('');
                      }}
                      className="text-pink-400 hover:text-pink-300 font-bold hover:underline cursor-pointer ml-1"
                    >
                      Sign up
                    </button>
                  </>
                ) : (
                  <>
                    <span>Already have an account? </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setOtpChannel('sms');
                        setOtpTargetPhone('');
                        resolvedRemoteHintRef.current = null;
                        setErrorMsg('');
                      }}
                      className="text-pink-400 hover:text-pink-300 font-bold hover:underline cursor-pointer ml-1"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: OTP CODE VERIFICATION SCREEN */}
          {authStep === 'otp' && (
            <div className="relative z-10 space-y-4 animate-in fade-in duration-300">
              {/* Channel Switch Tabs (Disabled in Login / Admin 2FA so SMS OTP cannot be bypassed) */}
              {mode !== 'login' && !adminPasswordVerified && (
                <div className="flex bg-white/[0.05] border border-white/10 p-1 rounded-full gap-1 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() =>
                      handleSendOtp(
                        'sms',
                        otpTargetPhone || toCanonicalBDPhone(phoneOrEmail) || undefined,
                        (emailInput.trim() && isValidEmail(emailInput.trim()) ? emailInput.trim() : undefined) ||
                          (isValidEmail(phoneOrEmail.trim()) ? phoneOrEmail.trim() : undefined)
                      )
                    }
                    className={`flex-1 py-1.5 px-3 rounded-full transition flex items-center justify-center gap-1.5 cursor-pointer ${
                      otpChannel === 'sms'
                        ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow-sm font-bold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>{language === 'bn' ? 'মোবাইল এসএমএস' : 'Mobile SMS'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleSendOtp(
                        'email',
                        undefined,
                        (otpDeliveryTarget && otpDeliveryTarget.includes('@') ? otpDeliveryTarget : undefined) ||
                          (emailInput.trim() && isValidEmail(emailInput.trim()) ? emailInput.trim() : undefined) ||
                          (isValidEmail(phoneOrEmail.trim()) ? phoneOrEmail.trim() : undefined)
                      )
                    }
                    className={`flex-1 py-1.5 px-3 rounded-full transition flex items-center justify-center gap-1.5 cursor-pointer ${
                      otpChannel === 'email'
                        ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow-sm font-bold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{language === 'bn' ? 'ইমেইল ওটিপি' : 'Email OTP'}</span>
                  </button>
                </div>
              )}

              <div className="text-center space-y-1.5">
                <div className="w-12 h-12 rounded-full bg-pink-500/15 text-pink-400 flex items-center justify-center mx-auto border border-pink-500/40 shadow-sm">
                  {otpChannel === 'sms' ? (
                    <Smartphone className="w-6 h-6 animate-pulse" />
                  ) : (
                    <Mail className="w-6 h-6 animate-pulse text-pink-400" />
                  )}
                </div>
                <h3 className="text-lg font-bold text-white">
                  {otpChannel === 'sms'
                    ? (language === 'bn' ? 'মোবাইল ওটিপি ভেরিফিকেশন' : 'Mobile OTP Verification')
                    : (language === 'bn' ? 'ইমেইল ওটিপি ভেরিফিকেশন' : 'Email OTP Verification')}
                </h3>
                <p className="text-xs text-zinc-400">
                  {otpChannel === 'sms' ? (
                    language === 'bn' ? (
                      <>
                        আপনার <span className="font-bold text-pink-400 font-mono">{otpTargetPhone || phoneOrEmail || '017XXXXXXXX'}</span> নম্বরে ৬ ডিজিটের কোড পাঠানো হয়েছে।
                      </>
                    ) : (
                      <>
                        We dispatched a 6-digit SMS verification code to <span className="font-bold text-pink-400">{otpTargetPhone || phoneOrEmail || '017XXXXXXXX'}</span>.
                      </>
                    )
                  ) : language === 'bn' ? (
                    <>
                      আপনার <span className="font-bold text-pink-400 font-mono">{otpDeliveryTarget || emailInput || phoneOrEmail || 'user@example.com'}</span> ইমেইলে কোড পাঠানো হয়েছে।
                    </>
                  ) : (
                    <>
                      We sent a 6-digit email verification code to <span className="font-bold text-pink-400">{otpDeliveryTarget || emailInput || phoneOrEmail || 'user@example.com'}</span>.
                    </>
                  )}
                </p>
              </div>

              {/* OTP SENT NOTIFICATION BANNER */}
              {isOtpSentBannerVisible && (
                <div className={`p-3 rounded-2xl text-xs font-medium space-y-2 animate-in slide-in-from-top duration-300 border ${
                  otpFallbackNotice
                    ? 'bg-amber-950/60 border-amber-500/50 text-amber-200'
                    : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                }`}>
                  <div className="flex items-start gap-2.5">
                    <CheckCircle className={`w-4 h-4 shrink-0 mt-0.5 ${otpFallbackNotice ? 'text-amber-400' : 'text-emerald-400'}`} />
                    <div className="space-y-1">
                      <p>
                        {otpFallbackNotice ? (
                          otpFallbackNotice
                        ) : otpChannel === 'sms' ? (
                          language === 'bn'
                            ? `আপনার নম্বর (${otpTargetPhone || phoneOrEmail || '01XXXXXXXXX'}) এ ওটিপি পাঠানো হয়েছে।`
                            : `An OTP has been sent to ${otpTargetPhone || phoneOrEmail || '01XXXXXXXXX'}.`
                        ) : (
                          language === 'bn'
                            ? `আপনার ইমেইল ঠিকানায় (${otpDeliveryTarget || emailInput || phoneOrEmail || 'user@example.com'}) ৬ ডিজিটের ওটিপি পাঠানো হয়েছে।`
                            : `A 6-digit Email OTP code has been dispatched to ${otpDeliveryTarget || emailInput || phoneOrEmail || 'user@example.com'}.`
                        )}
                      </p>
                      {androidAutoFilled && (
                        <p className="text-[11px] font-bold text-emerald-300">
                          {language === 'bn' ? '⚡ SMS থেকে ওটিপি কোড স্বয়ংক্রিয়ভাবে পূরণ হয়েছে।' : '⚡ OTP auto-filled securely from SMS.'}
                        </p>
                      )}
                      {generatedOtp && (
                        <div className="flex items-center justify-between gap-2 pt-1.5 mt-1 border-t border-amber-500/30">
                          <span className="text-[11px] font-bold text-amber-200">
                            {language === 'bn' ? 'জরুরি রিকভারি কোড:' : 'Emergency Recovery Code:'}
                          </span>
                          <span className="bg-amber-500 text-slate-950 font-mono text-xs px-2.5 py-0.5 rounded-lg font-black tracking-widest">
                            {generatedOtp}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* OTP Error */}
              {otpError && (
                <div className="p-2.5 bg-red-950/70 border border-red-500/50 rounded-2xl text-xs text-red-200 font-medium flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{otpError}</span>
                </div>
              )}

              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5 px-1">
                    <label className="block text-xs font-bold text-zinc-300">
                      {language === 'bn' ? '৬ ডিজিটের ওটিপি কোডটি লিখুন:' : 'Type 6-Digit Code:'}
                    </label>
                    <div className="flex items-center gap-1 text-[11px] font-mono font-bold text-pink-400 bg-pink-500/10 px-2.5 py-0.5 rounded-full border border-pink-500/30">
                      <span className="animate-pulse">⏳</span>
                      <span>{formatTimer(resendTimer)}</span>
                    </div>
                  </div>

                  <div className="relative max-w-xs mx-auto">
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={enteredOtp}
                      onChange={e => {
                        setEnteredOtp(e.target.value.replace(/\D/g, ''));
                        setOtpError('');
                      }}
                      placeholder="••••••"
                      className="w-full py-3 px-4 rounded-2xl border-2 border-purple-500/60 focus:border-pink-500 bg-white/[0.08] text-white text-xl font-mono font-bold tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-purple-500/40 shadow-inner"
                      autoFocus
                      required
                    />
                  </div>
                </div>

                {/* NEW PASSWORD FIELDS FOR FORGOT PASSWORD MODE */}
                {mode === 'forgot' && (
                  <div className="space-y-3 bg-white/[0.04] p-3.5 rounded-2xl border border-white/10 text-left">
                    <p className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-purple-400" />
                      <span>{language === 'bn' ? 'নতুন পাসওয়ার্ড সেট করুন:' : 'Set New Password:'}</span>
                    </p>
                    <div className="relative">
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        value={newPassword}
                        onChange={e => {
                          setNewPassword(e.target.value);
                          setOtpError('');
                        }}
                        placeholder="New Password (min 6 chars)"
                        className="w-full pl-4 pr-10 py-2.5 rounded-full border border-white/15 bg-white/[0.06] text-white text-xs focus:outline-none focus:border-purple-500"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white transition cursor-pointer p-0.5"
                      >
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showConfirmNewPassword ? 'text' : 'password'}
                        value={confirmNewPassword}
                        onChange={e => {
                          setConfirmNewPassword(e.target.value);
                          setOtpError('');
                        }}
                        placeholder="Confirm New Password"
                        className="w-full pl-4 pr-10 py-2.5 rounded-full border border-white/15 bg-white/[0.06] text-white text-xs focus:outline-none focus:border-purple-500"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmNewPassword(!showConfirmNewPassword)}
                        aria-label={showConfirmNewPassword ? 'Hide confirm new password' : 'Show confirm new password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white transition cursor-pointer p-0.5"
                      >
                        {showConfirmNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full group bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 hover:from-pink-500 hover:via-purple-500 hover:to-indigo-500 text-white font-bold py-3.5 px-6 rounded-full shadow-[0_4px_25px_rgba(219,39,119,0.45)] hover:shadow-[0_6px_30px_rgba(219,39,119,0.65)] transition-all duration-200 flex items-center justify-between cursor-pointer active:scale-[0.98]"
                >
                  <div className="w-7 h-7" />
                  <span className="text-sm font-bold tracking-wide">
                    {language === 'bn'
                      ? 'ভেরিফাই ও সম্পন্ন করুন'
                      : 'Verify & Continue'}
                  </span>
                  <div className="w-7 h-7 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center text-white group-hover:translate-x-0.5 transition-transform shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                </button>
              </form>

              {/* Resend Timer & Go Back */}
              <div className="flex items-center justify-between text-xs pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setAuthStep('form')}
                  className="text-zinc-400 hover:text-white font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span>← {language === 'bn' ? 'পেছনে যান' : 'Back'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (resendTimer === 0) {
                      const resendEmail =
                        otpDeliveryTarget && otpDeliveryTarget.includes('@')
                          ? otpDeliveryTarget
                          : (emailInput.trim() && isValidEmail(emailInput.trim()) ? emailInput.trim() : undefined) ||
                            (isValidEmail(phoneOrEmail.trim()) ? phoneOrEmail.trim() : undefined);
                      const resendChannel: 'sms' | 'email' =
                        mode === 'login' && (otpTargetPhone || isValidBDPhone(phoneOrEmail))
                          ? 'sms'
                          : otpChannel;
                      handleSendOtp(
                        resendChannel,
                        resendChannel === 'sms' ? (otpTargetPhone || undefined) : undefined,
                        resendEmail,
                        adminPasswordVerified
                      );
                    }
                  }}
                  disabled={resendTimer > 0}
                  className={`font-bold flex items-center gap-1 ${
                    resendTimer > 0
                      ? 'text-zinc-500 cursor-not-allowed'
                      : 'text-pink-400 hover:underline cursor-pointer'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    {resendTimer > 0
                      ? language === 'bn'
                        ? `পুনরায় পাঠান (${formatTimer(resendTimer)})`
                        : `Resend in ${formatTimer(resendTimer)}`
                      : language === 'bn'
                      ? 'পুনরায় কোড পাঠান'
                      : 'Resend Code Now'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
