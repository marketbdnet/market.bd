import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import compression from 'compression';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import { INITIAL_PRODUCTS } from './src/data/mockProducts';
import { LIVE_SYNCED_ADS } from './src/data/liveSyncedAds';
import { mergeAndDeduplicateProducts, filterPublicActiveProducts } from './src/utils/productSyncCatalog';
import { validateAdImagesClient, sanitizeProductImageArray } from './src/utils/adImageValidation';
import { KNOWN_JUNK_PRODUCT_IDS } from './src/utils/knownJunkProductIds';
import { sanitizeProductSellerForPublic } from './src/utils/sellerSanitizer';
import { getPageMetadata, injectSeoIntoHtml } from './server_seo';
import { isDummyChatThread } from './src/utils/chatUtils';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, doc, setDoc, getDocs, collection, deleteDoc, onSnapshot, setLogLevel } from 'firebase/firestore';
import { scryptSync, randomBytes as nodeRandomBytes } from 'crypto';
import adminAuthHandler, {
  signAdminToken,
  verifyAdminRequest,
  getAdminRequestClaims,
  verifyAdminPermission,
  safeCompareStrings
} from './api/admin-auth';
import smsHandler from './api/sms';
import paymentGatewayHandler from './api/payment-gateway';
import iosDownloadHandler from './api/_lib/downloadIos';
import apkDownloadHandler, {
  normalizeExternalApkUrl,
  getConfiguredExternalApkUrl,
  getGitHubReleaseApkInfo
} from './api/download/apk';
import notifyHandler, { triggerAdLiveNotification } from './api/_lib/notifyHandler';
import supportAiHandler from './api/support-ai';
import supportTicketsHandler from './api/_lib/supportTicketsHandler';
import presenceHandler, { computePresenceStats, handleTrafficRoute } from './api/presence';
import {
  exportTrafficStateForPersistence,
  getTrafficSummary,
  hydrateTrafficFromState,
  isProbeDownloadRequest,
  recordAppDownload,
} from './api/_lib/trafficStore';
import pushHandler, { dispatchPushNotification } from './api/push';
import { safeParseJsonBody } from './api/_lib/http';
import {
  hydrateBannersFromFirestore,
  getServerBannersState,
  upsertServerBanner,
  deleteServerBanner,
  setServerBannerRotation,
  trackServerBannerEvent,
  getServerBannerAnalytics,
} from './api/_lib/bannerSync';
import { attachGamesWebSocketServer } from './server_games_ws';

try {
  setLogLevel('error');
} catch {
  // Ignore in environments where not supported
}

dotenv.config();

function sanitizeForFirestore(obj: any): any {
  if (obj === undefined) return null;
  if (obj === null || typeof obj !== 'object') return obj;
  if (obj instanceof Date) return obj.toISOString();
  if (Array.isArray(obj)) return obj.filter(x => x !== undefined).map(sanitizeForFirestore);
  const clean: Record<string, any> = {};
  for (const k of Object.keys(obj)) {
    if (obj[k] !== undefined) {
      clean[k] = sanitizeForFirestore(obj[k]);
    }
  }
  return clean;
}

async function startServer() {
  const app = express();
  app.use(compression());
  app.use(express.json({ limit: '10mb' }));

  // Security & Production Headers Middleware
  app.use((req, res, next) => {
    // 301 Permanent Redirect www.marketbd.net -> marketbd.net
    const host = req.headers.host || '';
    if (host.startsWith('www.marketbd.net')) {
      return res.redirect(301, `https://marketbd.net${req.originalUrl}`);
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(self), geolocation=(self)');
    res.setHeader('X-Powered-By', 'MarketBD.Net Engine');
    next();
  });
  const PORT = 3000;

  let ai: GoogleGenAI | null = null;
  function getAI() {
    if (!ai) {
      const key = process.env.GEMINI_API_KEY;
      if (key) {
        ai = new GoogleGenAI({ apiKey: key });
      }
    }
    return ai;
  }

  // AI Assistant endpoint
  app.post('/api/ai-assistant', async (req, res) => {
    try {
      const { prompt, userQuery } = req.body;
      const genAI = getAI();
      
      if (!genAI) {
        return res.json({
          success: true,
          reply: `[এআই বার্তা (API Key ছাড়াই কাজ করছে)]: মার্কেট বিডি তে আপনাকে স্বাগতম! 
আপনি "${prompt || userQuery}" লিখে সার্চ করেছেন। আমাদের প্ল্যাটফর্মে ঢাকা, চট্টগ্রাম, সিলেট সহ বাংলাদেশের ৬৪টি জেলায় দ্রুত গাড়ি, মোবাইল, ফ্ল্যাট, ল্যাপটপ এবং রকমারি বই ক্রয় ও বিক্রয় করতে পারবেন।`
        });
      }

      const model = 'gemini-2.5-flash';
      const systemInstruction = `You are "Market BD Smart AI Assistant" (মার্কেট বিডি এআই সহকারী), an intelligent marketplace deal advisor & listing writer for Bangladesh's premier verified online marketplace MarketBD.Net.
Respond in friendly, natural Bengali (বাংলা) or English as requested. Provide concise price estimates in Bangladeshi Taka (৳), smart deal tips, or generate high-converting ad descriptions for sellers. Keep formatting bulleted and easy to read.`;

      const response = await genAI.models.generateContent({
        model,
        contents: prompt || userQuery,
        config: {
          systemInstruction
        }
      });

      res.json({
        success: true,
        reply: response.text
      });
    } catch (error: any) {
      console.error('Gemini API error:', error);
      res.json({
        success: false,
        reply: 'ক্ষমা করবেন, এআই সার্ভারে কিছুটা সমস্যা দেখা দিয়েছে। তবে আপনি সাধারণ সার্চ অ্যান্ড ফিল্টার অপশন দিয়ে আপনার প্রয়োজনীয় প্রোডাক্টটি খুঁজে পেতে পারেন।'
      });
    }
  });

  // File persistence for server sync state across container reboots
  const SYNC_STATE_FILE = path.join(process.cwd(), 'server_sync_state.json');
  
  let savedFileState: any = null;
  try {
    if (fs.existsSync(SYNC_STATE_FILE)) {
      const raw = fs.readFileSync(SYNC_STATE_FILE, 'utf-8');
      savedFileState = JSON.parse(raw);
    }
  } catch (e) {
    console.error('Notice reading server_sync_state.json:', e);
  }

  // Build authoritative product catalog for server sync state (full 416 canonical + 23 live synced + saved file items)
  const savedRawList = savedFileState
    ? (Array.isArray(savedFileState.marketplace_products)
        ? savedFileState.marketplace_products
        : Array.isArray(savedFileState.products)
        ? savedFileState.products
        : [])
    : [];
  const savedDeletedIds: string[] = Array.isArray(savedFileState?.deletedProductIds)
    ? savedFileState.deletedProductIds
    : [];

  const initialAuthoritativeProducts = mergeAndDeduplicateProducts({
    canonicalProducts: INITIAL_PRODUCTS,
    supplementalProducts: LIVE_SYNCED_ADS,
    syncProducts: savedRawList,
    deletedIds: savedDeletedIds,
    junkIds: KNOWN_JUNK_PRODUCT_IDS,
  });

  // In-memory shared synchronized state store for Android App & Web synchronization
  const sharedSyncState: Record<string, any> = {
    siteMaintenance: {
      isMaintenance: false,
      isMasterLockdown: false,
      title: 'MarketBD.Net is Under Maintenance',
      subtitle: 'We’re making some improvements to give you a better shopping experience.',
      noticeMessage: 'We’ll be back shortly. Thank you for your patience!',
      masterLockdownTitle: '🔒 MarketBD.Net মাস্টার সিস্টেম লকডাউন (Master Lockdown)',
      masterLockdownMessage: 'সার্ভার রক্ষণাবেক্ষণ ও আপগ্রেডের জন্য সম্পূর্ণ ওয়েবসাইট সাময়িকভাবে বন্ধ রাখা হয়েছে। এই মুহূর্তে এডমিন এবং ভিজিটর কারও জন্যই সাইট উন্মুক্ত নয়।',
      masterUnlockPin: (process.env.MASTER_UNLOCK_PIN || '').trim(),
      contactEmail: 'official.marketbd@gmail.com',
      emergencyPhone: '01533830784',
      updatedAt: new Date().toISOString()
    },
    systemNotice: {
      isEnabled: true,
      showAdPromo: true,
      showFraudWarning: true,
      customNoticeBn: '🔥 বিশেষ অফার: ভেরিফায়েড বিজনেস শপ একাউন্ট খুললেই পাচ্ছেন ৩টি প্রিমিয়াম ফেভারিট টপ অ্যাড প্রমোশন একদম ফ্রি!',
      customNoticeEn: '🔥 Special Offer: Register a Verified Business Shop today and enjoy 3 FREE Top Ad Promotions!',
      scrollSpeed: 'medium',
      contactPhone: '01533830784',
      contactEmail: 'official.marketbd@gmail.com',
    },
    paymentAccounts: null,
    clockSettings: null,
    paymentPartners: null,
    branding: null,
    appRelease: null,
    marketplace_products: initialAuthoritativeProducts,
    products: initialAuthoritativeProducts,
    adminActiveSession: null,
    adminStaffAccounts: [
      {
        id: 'staff-master-super',
        name: 'Official Super Admin',
        email: 'official.marketbd@gmail.com',
        phone: '+8801723230230',
        role: 'Super Admin',
        status: 'Active',
        mfaEnabled: true,
        lastLogin: new Date().toISOString(),
        lastLoginIp: '',
        createdAt: new Date().toISOString(),
        createdBy: 'System Root'
      }
    ],
    securityEvents: [],
    updatedAt: new Date().toISOString(),
    ...(savedFileState || {})
  };

  const deletedSet = new Set<string>(
    Array.isArray(sharedSyncState.deletedProductIds)
      ? sharedSyncState.deletedProductIds.filter((id: any) => typeof id === 'string' && id.trim())
      : []
  );
  sharedSyncState.deletedProductIds = Array.from(deletedSet);

  // Re-verify after spread that marketplace_products is non-empty, valid, and excludes deleted IDs
  const filteredBootProducts = initialAuthoritativeProducts.filter(
    (p: any) => p && p.id && !deletedSet.has(p.id) && p.isDeleted !== true && p.status !== 'deleted'
  );
  sharedSyncState.marketplace_products = filteredBootProducts;
  sharedSyncState.products = filteredBootProducts;
  sharedSyncState.adComments = Array.isArray(sharedSyncState.adComments)
    ? sharedSyncState.adComments
    : [];
  sharedSyncState.chatThreads = Array.isArray(sharedSyncState.chatThreads)
    ? sharedSyncState.chatThreads.filter((t: any) => !isDummyChatThread(t))
    : [];
  hydrateTrafficFromState(sharedSyncState.siteTrafficStats);

  let persistTimer: ReturnType<typeof setTimeout> | null = null;
  let isWritingSyncFile = false;
  let needsRewriteAfterCurrent = false;

  const flushSyncStateToDisk = async () => {
    if (isWritingSyncFile) {
      needsRewriteAfterCurrent = true;
      return;
    }
    isWritingSyncFile = true;
    try {
      const { marketplace_products: _omitDupOnDisk, ...compactState } = sharedSyncState;
      const serialized = JSON.stringify(compactState);
      await fs.promises.writeFile(SYNC_STATE_FILE, serialized, 'utf-8');
    } catch (e) {
      console.error('Notice persisting sync state:', e);
    } finally {
      isWritingSyncFile = false;
      if (needsRewriteAfterCurrent) {
        needsRewriteAfterCurrent = false;
        void flushSyncStateToDisk();
      }
    }
  };

  function persistSyncState() {
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      persistTimer = null;
      void flushSyncStateToDisk();
    }, 250);
  }

  let needsCleanPersist = false;
  const envMasterPin = (process.env.MASTER_UNLOCK_PIN || '').trim();
  if (sharedSyncState.siteMaintenance?.masterUnlockPin === '7860') {
    sharedSyncState.siteMaintenance = {
      ...sharedSyncState.siteMaintenance,
      masterUnlockPin: envMasterPin,
    };
    needsCleanPersist = true;
  }
  if (sharedSyncState.site_maintenance?.masterUnlockPin === '7860') {
    sharedSyncState.site_maintenance = {
      ...sharedSyncState.site_maintenance,
      masterUnlockPin: envMasterPin,
    };
    needsCleanPersist = true;
  }
  const legacyClock = sharedSyncState.clockSettings || sharedSyncState.clock_settings;
  if (legacyClock && Number(legacyClock.clockVersion || 0) < 2) {
    sharedSyncState.clockSettings = null;
    sharedSyncState.clock_settings = null;
    needsCleanPersist = true;
  }
  if (needsCleanPersist) {
    persistSyncState();
  }

  function normPhoneDigits(p?: string): string {
    const d = String(p || '').replace(/\D/g, '');
    return d ? d.replace(/^880?/, '').replace(/^0+/, '') : '';
  }

  interface CallerIdentity {
    userId: string;
    email: string;
    phone: string;
  }

  function extractCallerIdentity(req: express.Request): CallerIdentity {
    const rawId = String(req.headers['x-user-id'] || '').trim();
    const invalidIds = new Set(['user-me', 'guest', 'anonymous', 'null', 'undefined']);
    const userId = rawId && !invalidIds.has(rawId.toLowerCase()) ? rawId : '';
    const email = String(req.headers['x-user-email'] || '').trim().toLowerCase();
    const phone = normPhoneDigits(String(req.headers['x-user-phone'] || ''));
    return { userId, email, phone };
  }

  function isBackendAdOwner(product: any, caller: CallerIdentity): boolean {
    if (!product) return false;
    if (caller.userId) {
      const sellerId = String(product.seller?.id || '').trim();
      const topSellerId = String(product.sellerId || '').trim();
      if ((sellerId && sellerId !== 'user-me' && sellerId === caller.userId) ||
          (topSellerId && topSellerId !== 'user-me' && topSellerId === caller.userId)) {
        return true;
      }
    }
    if (caller.email && product.seller?.email && String(product.seller.email).trim().toLowerCase() === caller.email) {
      return true;
    }
    if (caller.phone.length >= 10 && product.seller?.phone && normPhoneDigits(product.seller.phone) === caller.phone) {
      return true;
    }
    return false;
  }

  function isBackendChatParticipant(thread: any, caller: CallerIdentity): boolean {
    if (!thread) return false;
    if (caller.userId && (thread.buyerId === caller.userId || thread.seller?.id === caller.userId)) return true;
    if (caller.email) {
      if (thread.seller?.email && String(thread.seller.email).trim().toLowerCase() === caller.email) return true;
      if (thread.buyerEmail && String(thread.buyerEmail).trim().toLowerCase() === caller.email) return true;
    }
    if (caller.phone.length >= 10) {
      if (thread.seller?.phone && normPhoneDigits(thread.seller.phone) === caller.phone) return true;
      if (thread.buyerPhone && normPhoneDigits(thread.buyerPhone) === caller.phone) return true;
    }
    return false;
  }

  // Helper: verify claimed local admin passcode hash when ADMIN_PASSWORD env var is unset
  const verifyClaimedPassword = (password: string): boolean => {
    const saved = sharedSyncState.adminPasswordHash;
    if (!saved || !saved.salt || !saved.hash || !password) return false;
    try {
      const derived = scryptSync(password, saved.salt, 64).toString('hex');
      return safeCompareStrings(derived, saved.hash);
    } catch {
      return false;
    }
  };

  const getAuthorizedAdminClaims = (req: express.Request) => {
    const claims = getAdminRequestClaims(req);
    if (claims) return claims;
    const headerPass = String(
      req.headers['x-admin-password'] || req.headers['x-admin-secret'] || ''
    ).trim();
    if (!process.env.ADMIN_PASSWORD && headerPass && verifyClaimedPassword(headerPass)) {
      return { exp: Date.now() + 60_000, role: 'Super Admin' };
    }
    return null;
  };

  const isAuthorizedAdminRequest = (req: express.Request): boolean => {
    return getAuthorizedAdminClaims(req) !== null;
  };

  const isAuthorizedSuperAdminRequest = (req: express.Request): boolean => {
    const claims = getAuthorizedAdminClaims(req);
    return claims?.role === 'Super Admin';
  };

  const stripUsersPasswords = (users: any) => {
    if (!Array.isArray(users)) return users;
    return users.map((u: any) => {
      if (!u || typeof u !== 'object') return u;
      const { password: _pw, ...safeU } = u;
      return safeU;
    });
  };

  const sanitizeStateForCaller = (state: Record<string, any>, isAdmin: boolean) => {
    const {
      adminPasswordHash: _hiddenHash,
      adminStaffAccounts,
      securityEvents,
      adminActiveSession,
      admin_logs,
      registered_users,
      registeredUsers,
      chatThreads,
      adComments,
      siteTrafficStats: _trafficPrivate,
      ...rest
    } = state;

    const cleanMaintenance = (m: any) => {
      if (!m || typeof m !== 'object') return m;
      if (isAdmin) return m;
      const { masterUnlockPin: _pin, ...publicMaintenance } = m;
      return publicMaintenance;
    };

    const sanitized: Record<string, any> = {
      ...rest,
      ...(rest.siteMaintenance ? { siteMaintenance: cleanMaintenance(rest.siteMaintenance) } : {}),
      ...(rest.site_maintenance ? { site_maintenance: cleanMaintenance(rest.site_maintenance) } : {}),
    };

    if (isAdmin) {
      sanitized.adminStaffAccounts = adminStaffAccounts;
      sanitized.securityEvents = securityEvents;
      sanitized.adminActiveSession = adminActiveSession;
      sanitized.admin_logs = admin_logs;
      sanitized.registered_users = stripUsersPasswords(registered_users);
      sanitized.registeredUsers = stripUsersPasswords(registeredUsers);
      sanitized.chatThreads = chatThreads;
      sanitized.adComments = Array.isArray(adComments) ? adComments : [];
    }

    return sanitized;
  };

  // Initialize Firestore on Server for unified Web & Android synchronization
  let serverDb: any = null;
  try {
    const fbConfigPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(fbConfigPath)) {
      const fbConfig = JSON.parse(fs.readFileSync(fbConfigPath, 'utf8'));
      const fbApp = !getApps().length ? initializeApp(fbConfig) : getApp();
      serverDb = getFirestore(fbApp, fbConfig.firestoreDatabaseId || undefined);
      console.log('[Server] Connected to Firestore database:', fbConfig.firestoreDatabaseId || 'default');

      // Realtime authoritative listener on Firestore products collection for instant cross-device Web & Android sync
      onSnapshot(collection(serverDb, 'products'), (snapshot) => {
        let currentList: any[] = sharedSyncState.marketplace_products || sharedSyncState.products || [];
        const listMap = new Map<string, any>();
        currentList.forEach(p => { if (p && p.id) listMap.set(p.id, p); });

        snapshot.forEach(docSnap => {
          const d = docSnap.data();
          if (d && docSnap.id) {
            const existing = listMap.get(docSnap.id);
            listMap.set(docSnap.id, existing ? { ...existing, ...d } : { ...d, id: docSnap.id });
          }
        });

        snapshot.docChanges().forEach(change => {
          if (change.type === 'removed') {
            listMap.delete(change.doc.id);
          }
        });

        const merged = Array.from(listMap.values()).sort((a, b) => 
          new Date(b.postedAt || b.publishedAt || 0).getTime() - new Date(a.postedAt || a.publishedAt || 0).getTime()
        );
        sharedSyncState.marketplace_products = merged;
        sharedSyncState.products = merged;
        sharedSyncState.updatedAt = new Date().toISOString();
        persistSyncState();
      }, (err) => {
        console.warn('[Server] Notice on Firestore products realtime listener:', err?.message || err);
      });

      // Keep server festivalGreeting hydrated from Firestore when newer
      onSnapshot(doc(serverDb, 'settings', 'festival_greeting'), (snapshot) => {
        if (!snapshot.exists()) return;
        const val = snapshot.data()?.value || snapshot.data();
        if (!val || typeof val !== 'object') return;
        const existing = sharedSyncState.festivalGreeting || sharedSyncState.festival_greeting;
        const curTs = existing?.updatedAt ? Date.parse(String(existing.updatedAt)) : 0;
        const incTs = val?.updatedAt ? Date.parse(String(val.updatedAt)) : 0;
        if (!existing || (Number.isFinite(incTs) && incTs >= curTs)) {
          sharedSyncState.festivalGreeting = val;
          sharedSyncState.festival_greeting = val;
          sharedSyncState.updatedAt = new Date().toISOString();
          persistSyncState();
        }
      }, (err) => {
        console.warn('[Server] Notice on Firestore festival_greeting listener:', err?.message || err);
      });
    }
  } catch (err) {
    console.warn('[Server] Firestore init notice:', err);
  }

  // Synchronized state endpoints for live syncing between Android App and Website
  app.get('/api/sync/state', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const isAdmin = isAuthorizedAdminRequest(req);
    const safeState = sanitizeStateForCaller(sharedSyncState, isAdmin);
    if (req.query.lite === '1') {
      const { products: _dupProducts, marketplace_products: _heavyProducts, ...rest } = safeState;
      return res.json({
        success: true,
        data: rest
      });
    }
    res.json({ success: true, data: safeState });
  });

  app.get('/api/banners', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      await hydrateBannersFromFirestore();
      const action = String(req.query?.action || '').trim();
      if (action === 'analytics') {
        if (!isAuthorizedAdminRequest(req)) {
          return res.status(401).json({ success: false, message: 'Admin authorization required' });
        }
        return res.json({ success: true, data: getServerBannerAnalytics() });
      }
      const state = getServerBannersState();
      if (Array.isArray(sharedSyncState.bannerAds) && sharedSyncState.bannerAds.length > 0 && state.banners.length === 0) {
        sharedSyncState.bannerAds.forEach((b: any) => upsertServerBanner(b));
      }
      if (sharedSyncState.bannerRotationSettings) {
        setServerBannerRotation(sharedSyncState.bannerRotationSettings);
      }
      return res.json({ success: true, data: getServerBannersState() });
    } catch (e: any) {
      return res.status(500).json({ success: false, error: e?.message || 'Banner fetch failed' });
    }
  });

  app.post('/api/banners', (req, res) => {
    try {
      const body = req.body || {};
      const action = String(req.query?.action || body?.action || '').trim();

      if (action === 'track') {
        const bannerId = String(body?.bannerId || '').trim();
        const date = String(body?.date || '').trim();
        if (!bannerId || !date) {
          return res.status(400).json({ success: false, message: 'bannerId and date are required' });
        }
        trackServerBannerEvent({
          bannerId,
          date,
          eventType: body?.eventType === 'click' ? 'click' : 'impression',
          isUnique: Boolean(body?.isUnique),
          platform: body?.platform === 'android' ? 'android' : 'web',
        });
        return res.json({ success: true });
      }

      if (!isAuthorizedAdminRequest(req)) {
        return res.status(401).json({ success: false, message: 'Admin authorization required' });
      }

      if (action === 'upsert' && body?.banner && typeof body.banner === 'object') {
        upsertServerBanner(body.banner);
        const state = getServerBannersState();
        sharedSyncState.bannerAds = state.banners;
        sharedSyncState.updatedAt = new Date().toISOString();
        persistSyncState();
        return res.json({ success: true, data: state });
      }

      if (action === 'delete' && body?.bannerId) {
        deleteServerBanner(String(body.bannerId));
        const state = getServerBannersState();
        sharedSyncState.bannerAds = state.banners;
        sharedSyncState.updatedAt = new Date().toISOString();
        persistSyncState();
        return res.json({ success: true, data: state });
      }

      if (action === 'rotation' && body?.rotationSettings && typeof body.rotationSettings === 'object') {
        setServerBannerRotation(body.rotationSettings);
        const state = getServerBannersState();
        sharedSyncState.bannerRotationSettings = state.rotationSettings;
        sharedSyncState.updatedAt = new Date().toISOString();
        persistSyncState();
        return res.json({ success: true, data: state });
      }

      return res.status(400).json({ success: false, message: 'Invalid banner action' });
    } catch (e: any) {
      return res.status(500).json({ success: false, error: e?.message || 'Banner update failed' });
    }
  });

  // Admin Single-Device Session Management Endpoint
  app.get('/api/admin/session', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    res.json({
      success: true,
      data: sharedSyncState.adminActiveSession || null,
      message: 'Active admin session retrieved'
    });
  });

  app.post('/api/admin/session', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    try {
      const { sessionToken, userEmail, deviceName, ip } = req.body || {};
      if (!sessionToken) {
        return res.status(400).json({ success: false, message: 'sessionToken is required' });
      }

      const clientIp = ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '103.110.22.4';
      const userAgent = req.headers['user-agent'] || 'Web Browser';
      const parsedDevice = deviceName || (userAgent.includes('Mobile') ? 'Android / Mobile Device' : 'Desktop / PC Browser');

      sharedSyncState.adminActiveSession = {
        sessionToken,
        userEmail: userEmail || 'official.marketsbd@gmail.com',
        deviceName: parsedDevice,
        ip: Array.isArray(clientIp) ? clientIp[0] : clientIp,
        loginTime: new Date().toISOString()
      };
      sharedSyncState.updatedAt = new Date().toISOString();

      res.json({
        success: true,
        message: 'Super Admin single-device session registered successfully',
        data: sharedSyncState.adminActiveSession
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to update admin session' });
    }
  });

  app.delete('/api/admin/session', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    sharedSyncState.adminActiveSession = null;
    sharedSyncState.updatedAt = new Date().toISOString();
    res.json({ success: true, message: 'Admin session cleared' });
  });

  // Enterprise RBAC & Security Center Endpoints
  app.get('/api/admin/roles', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    res.json({
      success: true,
      roles: [
        'Super Admin',
        'Security Admin',
        'Marketplace Admin',
        'Payment Admin',
        'User Admin',
        'Order Admin',
        'Content/Category Admin',
        'Support Admin',
        'Analyst / Read Only'
      ]
    });
  });

  app.get('/api/admin/staff', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    if (!isAuthorizedSuperAdminRequest(req)) {
      return res.status(403).json({ success: false, message: 'Super Admin privilege required for staff governance' });
    }
    res.json({
      success: true,
      data: sharedSyncState.adminStaffAccounts || []
    });
  });

  app.post('/api/admin/staff', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    if (!isAuthorizedSuperAdminRequest(req)) {
      return res.status(403).json({ success: false, message: 'Super Admin privilege required to manage staff accounts' });
    }
    try {
      const { name, email, phone, role, customPermissions, action, staffList } = req.body || {};
      if (action === 'sync_all' && Array.isArray(staffList)) {
        sharedSyncState.adminStaffAccounts = staffList;
        sharedSyncState.updatedAt = new Date().toISOString();
        persistSyncState();
        return res.json({ success: true, data: sharedSyncState.adminStaffAccounts });
      }
      if (!name || !email || !role) {
        return res.status(400).json({ success: false, message: 'Name, email, and role are required' });
      }

      const newStaff = {
        id: 'staff-' + Date.now(),
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: (phone || '').trim(),
        role,
        customPermissions: customPermissions || [],
        status: 'Active',
        mfaEnabled: role === 'Super Admin' || role === 'Security Admin',
        createdAt: new Date().toISOString(),
        createdBy: getAuthorizedAdminClaims(req)?.email || 'Super Admin'
      };

      if (!Array.isArray(sharedSyncState.adminStaffAccounts)) {
        sharedSyncState.adminStaffAccounts = [];
      }
      sharedSyncState.adminStaffAccounts.push(newStaff);
      sharedSyncState.updatedAt = new Date().toISOString();
      persistSyncState();

      res.json({ success: true, message: 'Staff member created successfully', data: newStaff });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to create staff account' });
    }
  });

  app.put('/api/admin/staff/:id', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    if (!isAuthorizedSuperAdminRequest(req)) {
      return res.status(403).json({ success: false, message: 'Super Admin privilege required to edit staff accounts' });
    }
    try {
      const { id } = req.params;
      const updates = req.body || {};
      if (!Array.isArray(sharedSyncState.adminStaffAccounts)) {
        return res.status(404).json({ success: false, message: 'Staff account not found' });
      }

      const idx = sharedSyncState.adminStaffAccounts.findIndex((s: any) => s.id === id);
      if (idx === -1) {
        return res.status(404).json({ success: false, message: 'Staff account not found' });
      }

      sharedSyncState.adminStaffAccounts[idx] = {
        ...sharedSyncState.adminStaffAccounts[idx],
        ...updates,
        id
      };
      sharedSyncState.updatedAt = new Date().toISOString();
      persistSyncState();

      res.json({ success: true, message: 'Staff account updated', data: sharedSyncState.adminStaffAccounts[idx] });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to update staff account' });
    }
  });

  app.delete('/api/admin/staff/:id', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    if (!isAuthorizedSuperAdminRequest(req)) {
      return res.status(403).json({ success: false, message: 'Super Admin privilege required to remove staff accounts' });
    }
    try {
      const { id } = req.params;
      if (!Array.isArray(sharedSyncState.adminStaffAccounts)) {
        return res.status(404).json({ success: false, message: 'Staff account not found' });
      }

      sharedSyncState.adminStaffAccounts = sharedSyncState.adminStaffAccounts.filter((s: any) => s.id !== id);
      sharedSyncState.updatedAt = new Date().toISOString();
      persistSyncState();

      res.json({ success: true, message: 'Staff account removed' });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to remove staff account' });
    }
  });

  app.get('/api/admin/security/events', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    if (!isAuthorizedSuperAdminRequest(req) && !verifyAdminPermission(req, 'security.view') && !verifyAdminPermission(req, 'audit.view')) {
      return res.status(403).json({ success: false, message: 'Insufficient role permission for security events' });
    }
    res.json({
      success: true,
      data: sharedSyncState.securityEvents || []
    });
  });

  app.post('/api/admin/security/events', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    if (!isAuthorizedSuperAdminRequest(req) && !verifyAdminPermission(req, 'security.manage')) {
      return res.status(403).json({ success: false, message: 'Super Admin or Security Admin permission required' });
    }
    try {
      const newEvent = req.body;
      if (!Array.isArray(sharedSyncState.securityEvents)) {
        sharedSyncState.securityEvents = [];
      }
      sharedSyncState.securityEvents.unshift({
        id: 'sec-ev-' + Date.now(),
        timestamp: new Date().toISOString(),
        ...newEvent
      });
      if (sharedSyncState.securityEvents.length > 200) {
        sharedSyncState.securityEvents = sharedSyncState.securityEvents.slice(0, 200);
      }
      persistSyncState();
      res.json({ success: true, message: 'Security event recorded' });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message });
    }
  });

  app.post('/api/admin/verify-sensitive', (req, res) => {
    try {
      const { pin } = req.body || {};
      const cleanPin = String(pin || '').trim();
      const isValid =
        isAuthorizedSuperAdminRequest(req) ||
        (Boolean(process.env.ADMIN_PASSWORD) && safeCompareStrings(cleanPin, String(process.env.ADMIN_PASSWORD))) ||
        verifyClaimedPassword(cleanPin);

      if (!isValid) {
        return res.status(403).json({ success: false, message: 'Invalid 2FA / Security PIN' });
      }

      res.json({ success: true, message: 'Action verified and authorized' });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message });
    }
  });

  app.post('/api/admin/unlock-lockdown', (req, res) => {
    try {
      const enteredPin = String(req.body?.pin || '').trim();
      const configuredPins = [
        process.env.MASTER_UNLOCK_PIN,
        sharedSyncState.siteMaintenance?.masterUnlockPin,
        sharedSyncState.site_maintenance?.masterUnlockPin,
        process.env.ADMIN_PASSWORD,
      ]
        .map(v => String(v || '').trim())
        .filter(Boolean);

      const isAuthorized =
        isAuthorizedSuperAdminRequest(req) ||
        (enteredPin.length > 0 && (
          configuredPins.some(expected => safeCompareStrings(enteredPin, expected)) ||
          verifyClaimedPassword(enteredPin)
        ));

      if (!isAuthorized) {
        return res.status(401).json({ success: false, message: 'Invalid Master Unlock PIN' });
      }

      const nextMaint = {
        ...(sharedSyncState.siteMaintenance || {}),
        isMasterLockdown: false,
        updatedAt: new Date().toISOString(),
      };
      sharedSyncState.siteMaintenance = nextMaint;
      sharedSyncState.site_maintenance = nextMaint;
      sharedSyncState.updatedAt = nextMaint.updatedAt;
      persistSyncState();

      const { masterUnlockPin: _omitted, ...publicMaint } = nextMaint;
      res.json({ success: true, data: publicMaint });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Unlock failed' });
    }
  });

  const SUPER_ADMIN_ONLY_SYNC_KEYS = new Set([
    'adminStaffAccounts',
    'siteMaintenance',
    'site_maintenance',
    'paymentAccounts',
    'payment_accounts',
    'paymentPartners',
    'payment_partners',
    'appRelease',
    'app_release',
    'adminActiveSession',
    'securityEvents',
  ]);

  app.post('/api/sync/state', (req, res) => {
    try {
      const updates = req.body || {};
      const keys = Object.keys(updates);
      const isAdmin = isAuthorizedAdminRequest(req);
      const isSuperAdmin = isAuthorizedSuperAdminRequest(req);
      const caller = extractCallerIdentity(req);
      const isReactionOnly = keys.length > 0 && keys.every(k => k === 'product_reactions');

      if (!isAdmin && !(isReactionOnly && Boolean(caller.userId))) {
        return res.status(401).json({ success: false, message: 'Admin authorization required' });
      }

      if (!isSuperAdmin && keys.some(k => SUPER_ADMIN_ONLY_SYNC_KEYS.has(k))) {
        return res.status(403).json({ success: false, message: 'Super Admin privilege required to modify system controls' });
      }

      keys.forEach(key => {
        if (key === 'adminPasswordHash') return;
        if (updates[key] !== undefined) {
          let value = updates[key];
          if (key === 'registered_users' || key === 'registeredUsers') {
            value = stripUsersPasswords(value);
          }
          if ((key === 'app_release' || key === 'appRelease') && value && typeof value === 'object') {
            const url = String(value.apkDownloadUrl || '').trim();
            if (!url || url.startsWith('blob:') || url.includes('.run.app') || url.includes('marketbd-release-v')) {
              value = { ...value, apkDownloadUrl: '/MarketBD.apk' };
            }
          }
          sharedSyncState[key] = value;
          if (key === 'site_maintenance' || key === 'siteMaintenance') {
            if (value && typeof value === 'object' && value.masterUnlockPin === '7860') {
              value = { ...value, masterUnlockPin: (process.env.MASTER_UNLOCK_PIN || '').trim() };
            }
            sharedSyncState.siteMaintenance = value;
            sharedSyncState.site_maintenance = value;
          }
          if (key === 'app_release' || key === 'appRelease') {
            sharedSyncState.appRelease = value;
            sharedSyncState.app_release = value;
          }
          if (key === 'festival_greeting' || key === 'festivalGreeting') {
            sharedSyncState.festivalGreeting = value;
            sharedSyncState.festival_greeting = value;
          }
          if (key === 'deletedProductIds' && Array.isArray(value)) {
            const merged = new Set<string>(Array.isArray(sharedSyncState.deletedProductIds) ? sharedSyncState.deletedProductIds : []);
            value.forEach((id: any) => {
              if (typeof id === 'string' && id.trim()) merged.add(id.trim());
            });
            sharedSyncState.deletedProductIds = Array.from(merged);
            if (Array.isArray(sharedSyncState.marketplace_products)) {
              const filtered = sharedSyncState.marketplace_products.filter((p: any) => p && !merged.has(p.id));
              sharedSyncState.marketplace_products = filtered;
              sharedSyncState.products = filtered;
            }
          }
          if (key === 'marketplace_products' || key === 'products') {
            sharedSyncState.marketplace_products = value;
            sharedSyncState.products = value;
          }
        }
      });
      sharedSyncState.updatedAt = new Date().toISOString();
      persistSyncState();
      res.json({ success: true, message: 'Sync state updated successfully', data: sanitizeStateForCaller(sharedSyncState, isAdmin) });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Sync failed' });
    }
  });

  function getCommentCountForProduct(productId: string, fallbackCount?: number): number {
    const list: any[] = Array.isArray(sharedSyncState.adComments) ? sharedSyncState.adComments : [];
    const exact = list.filter((c: any) => c && c.productId === productId).length;
    if (exact > 0) return exact;
    return typeof fallbackCount === 'number' && Number.isFinite(fallbackCount) && fallbackCount > 0
      ? Math.floor(fallbackCount)
      : 0;
  }

  // Helper to sanitize product phone numbers, seller identity & private comment isolation
  function sanitizeProductForPublic(product: any, callerUserId?: string, isAdmin?: boolean) {
    if (!product) return product;
    const { comments: _strippedComments, approvedBy: rawApprovedBy, ...restProduct } = product;
    const baseProduct = sanitizeProductSellerForPublic(restProduct);
    const resolvedCommentsCount = getCommentCountForProduct(baseProduct.id, baseProduct.commentsCount);
    const enrichedBase = {
      ...baseProduct,
      ...(isAdmin && rawApprovedBy ? { approvedBy: rawApprovedBy } : {}),
      views: typeof baseProduct.views === 'number' && Number.isFinite(baseProduct.views) ? baseProduct.views : 0,
      commentsCount: resolvedCommentsCount,
    };

    const isOwner = callerUserId && (enrichedBase.seller?.id === callerUserId || enrichedBase.sellerId === callerUserId);
    const isPhoneVisible = Boolean(
      enrichedBase.showPhoneNumber === true ||
      enrichedBase.seller?.showPhoneNumber === true ||
      (enrichedBase.seller?.hidePhone === false && enrichedBase.seller?.showPhoneNumber !== false)
    );

    if (isAdmin || isOwner || isPhoneVisible) {
      return enrichedBase;
    }

    // Hide phone number for buyer privacy
    const rawPhone = enrichedBase.seller?.phone || '';
    const masked = rawPhone.length >= 7 
      ? `${rawPhone.substring(0, 3)}*****${rawPhone.slice(-3)}`
      : '017*****000';

    return {
      ...enrichedBase,
      seller: {
        ...enrichedBase.seller,
        phone: masked,
        hidePhone: true,
        showPhoneNumber: false
      }
    };
  }

  // In-memory decoded binary cache for product data:image/* blobs so JSON payloads stay tiny
  const productMediaBufferCache = new Map<string, { mime: string; buffer: Buffer; etag: string }>();

  function shortMediaHash(input: string): string {
    let h = 2166136261;
    const step = Math.max(1, Math.floor(input.length / 64));
    for (let i = 0; i < input.length; i += step) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `${(h >>> 0).toString(36)}${input.length.toString(36)}`;
  }

  function decodeDataImageUri(dataUri: string): { mime: string; buffer: Buffer; etag: string } | null {
    const match = /^data:(image\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,(.+)$/i.exec(dataUri.trim());
    if (!match) return null;
    try {
      const mime = match[1].toLowerCase();
      const buffer = Buffer.from(match[2], 'base64');
      if (!buffer.length) return null;
      return { mime, buffer, etag: shortMediaHash(dataUri) };
    } catch {
      return null;
    }
  }

  function offloadProductBase64Images(product: any) {
    if (!product || !product.id) return product;
    const pid = String(product.id);
    const encodeUrl = (idx: number, raw: string) => {
      const cacheKey = `${pid}::${idx}`;
      const etag = shortMediaHash(raw);
      const existing = productMediaBufferCache.get(cacheKey);
      if (!existing || existing.etag !== etag) {
        const decoded = decodeDataImageUri(raw);
        if (!decoded) return raw;
        productMediaBufferCache.set(cacheKey, decoded);
      }
      return `/api/products?mediaId=${encodeURIComponent(pid)}&mediaIdx=${idx}&v=${etag}`;
    };

    let changed = false;
    const nextImages = Array.isArray(product.images)
      ? product.images.map((img: unknown, idx: number) => {
          if (typeof img === 'string' && img.startsWith('data:image/')) {
            changed = true;
            return encodeUrl(idx, img);
          }
          return img;
        })
      : product.images;

    let nextImage = product.image;
    if (typeof nextImage === 'string' && nextImage.startsWith('data:image/')) {
      changed = true;
      nextImage = encodeUrl(99, nextImage);
    }

    let nextThumb = product.thumbnail;
    if (typeof nextThumb === 'string' && nextThumb.startsWith('data:image/')) {
      changed = true;
      nextThumb = encodeUrl(98, nextThumb);
    }

    if (!changed) return product;
    return {
      ...product,
      images: nextImages,
      ...(nextImage !== undefined ? { image: nextImage } : {}),
      ...(nextThumb !== undefined ? { thumbnail: nextThumb } : {}),
    };
  }

  // Memoized public products list invalidated automatically whenever sync state changes
  let cachedMergedProductsStamp = '';
  let cachedMergedProductsList: any[] = [];
  let cachedPublicSanitizedStamp = '';
  let cachedPublicSanitizedList: any[] = [];
  let cachedCompactResponseJson = '';
  let cachedDefaultResponseJson = '';

  function getSyncCacheStamp(): string {
    const rawCount = Array.isArray(sharedSyncState.marketplace_products)
      ? sharedSyncState.marketplace_products.length
      : Array.isArray(sharedSyncState.products)
      ? sharedSyncState.products.length
      : 0;
    const delCount = Array.isArray(sharedSyncState.deletedProductIds)
      ? sharedSyncState.deletedProductIds.length
      : 0;
    const commentCount = Array.isArray(sharedSyncState.adComments)
      ? sharedSyncState.adComments.length
      : 0;
    return `${sharedSyncState.updatedAt || ''}:${rawCount}:${delCount}:${commentCount}`;
  }

  function getMergedProductsFast() {
    const stamp = getSyncCacheStamp();
    if (cachedMergedProductsStamp === stamp && cachedMergedProductsList.length > 0) {
      return cachedMergedProductsList;
    }
    const deletedIdSet = new Set<string>(Array.isArray(sharedSyncState.deletedProductIds) ? sharedSyncState.deletedProductIds : []);
    const rawList: any[] = sharedSyncState.marketplace_products || sharedSyncState.products || [];
    cachedMergedProductsList = mergeAndDeduplicateProducts({
      canonicalProducts: INITIAL_PRODUCTS,
      supplementalProducts: LIVE_SYNCED_ADS,
      syncProducts: rawList,
      deletedIds: deletedIdSet,
      junkIds: KNOWN_JUNK_PRODUCT_IDS,
    });
    cachedMergedProductsStamp = stamp;
    return cachedMergedProductsList;
  }

  // Route to download clean canonical catalog directly
  app.get('/api/canonical-catalog-raw', (_req, res) => {
    const catalogPath = path.join(process.cwd(), 'src', 'data', 'canonicalCatalog400.ts');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.sendFile(catalogPath);
  });

  // REST API Endpoints for Products / Classified Ads (Compatible with Android Retrofit/Volley/Ktor & Web Fetch)
  app.get('/api/products', (req, res) => {
    try {
      // Binary product image delivery when mediaId is requested (cacheable across Web & Android Glide/WebView)
      const mediaId = typeof req.query.mediaId === 'string' ? req.query.mediaId.trim() : '';
      if (mediaId) {
        const mediaIdx = Number(req.query.mediaIdx ?? 0);
        const cacheKey = `${mediaId}::${mediaIdx}`;
        let cached = productMediaBufferCache.get(cacheKey);
        if (!cached) {
          const allProducts = getMergedProductsFast();
          const target = allProducts.find(p => p && (p.id === mediaId || p.slug === mediaId));
          if (target) {
            offloadProductBase64Images(target);
            cached = productMediaBufferCache.get(cacheKey);
          }
        }
        if (!cached) {
          return res.status(404).json({ success: false, message: 'Media not found' });
        }
        if (req.headers['if-none-match'] === cached.etag) {
          return res.status(304).end();
        }
        res.setHeader('Content-Type', cached.mime);
        res.setHeader('ETag', cached.etag);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('Content-Length', String(cached.buffer.length));
        if (req.method === 'HEAD') {
          return res.status(200).end();
        }
        return res.send(cached.buffer);
      }

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      const { category, sellerId, status, query, compact } = req.query;
      const isCompact = compact === '1' || compact === 'true';
      const isAdmin = isAuthorizedAdminRequest(req);
      const caller = extractCallerIdentity(req);
      const callerUserId = caller.userId || undefined;
      const isUnfilteredAnonymousPublic =
        !isAdmin && !callerUserId && !caller.email && !caller.phone &&
        !category && !sellerId && !status && !query;

      const stamp = getSyncCacheStamp();
      if (cachedPublicSanitizedStamp !== stamp) {
        cachedCompactResponseJson = '';
        cachedDefaultResponseJson = '';
      }
      if (isUnfilteredAnonymousPublic && cachedPublicSanitizedStamp === stamp) {
        if (isCompact && cachedCompactResponseJson) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          return res.send(cachedCompactResponseJson);
        }
        if (!isCompact && cachedDefaultResponseJson) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          return res.send(cachedDefaultResponseJson);
        }
      }

      let productList = getMergedProductsFast();

      if (category && typeof category === 'string') {
        productList = productList.filter(p => p.category === category);
      }
      if (sellerId && typeof sellerId === 'string') {
        productList = productList.filter(p => p.seller?.id === sellerId || p.sellerId === sellerId);
      }

      if (!isAdmin) {
        productList = productList.filter(p => {
          const rawStatus = (p.status || '').toLowerCase();
          const rawMod = (p.moderationStatus || '').toLowerCase();
          const isUnlisted =
            rawStatus === 'pending' ||
            rawStatus === 'under_review' ||
            rawStatus === 'in_review' ||
            rawMod === 'pending' ||
            rawStatus === 'rejected' ||
            rawMod === 'rejected';
          if (isUnlisted) {
            return isBackendAdOwner(p, caller);
          }
          return true;
        });
      }

      if (status && typeof status === 'string') {
        if (status === 'all') {
          // Non-admins already filtered to owned unlisted + active above
        } else if (status === 'active' || status === 'approved') {
          productList = filterPublicActiveProducts(productList);
        } else if (status === 'pending') {
          productList = productList.filter(p => {
            const pStatus = String(p.status || '').toLowerCase();
            return pStatus === 'pending' || pStatus === 'under_review' || pStatus === 'in_review';
          });
        } else {
          productList = productList.filter(p => p.status === status);
        }
      } else if (!isAdmin && !sellerId) {
        productList = filterPublicActiveProducts(productList);
      }
      if (query && typeof query === 'string') {
        const q = query.toLowerCase();
        productList = productList.filter(p => 
          (p.title && p.title.toLowerCase().includes(q)) || 
          (p.description && p.description.toLowerCase().includes(q)) ||
          (p.titleBn && p.titleBn.includes(q))
        );
      }

      // Apply phone privacy filtering and offload heavy base64 blobs into cacheable binary URLs
      const sanitizedList = productList.map(p =>
        offloadProductBase64Images(sanitizeProductForPublic(p, callerUserId, isAdmin || isBackendAdOwner(p, caller)))
      );

      const deletedIds = Array.isArray(sharedSyncState.deletedProductIds) ? sharedSyncState.deletedProductIds : [];

      if (isCompact) {
        const payloadJson = JSON.stringify({
          success: true,
          count: sanitizedList.length,
          data: sanitizedList,
          deletedIds,
          updatedAt: sharedSyncState.updatedAt,
        });
        if (isUnfilteredAnonymousPublic) {
          cachedPublicSanitizedStamp = stamp;
          cachedPublicSanitizedList = sanitizedList;
          cachedCompactResponseJson = payloadJson;
          cachedDefaultResponseJson = '';
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.send(payloadJson);
      }

      const defaultPayloadJson = JSON.stringify({
        success: true,
        count: sanitizedList.length,
        data: sanitizedList,
        products: sanitizedList,
        deletedIds,
        updatedAt: sharedSyncState.updatedAt
      });
      if (isUnfilteredAnonymousPublic) {
        cachedPublicSanitizedStamp = stamp;
        cachedPublicSanitizedList = sanitizedList;
        cachedDefaultResponseJson = defaultPayloadJson;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.send(defaultPayloadJson);
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to fetch products' });
    }
  });

  app.get('/api/products/:id', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const deletedIdSet = new Set<string>(Array.isArray(sharedSyncState.deletedProductIds) ? sharedSyncState.deletedProductIds : []);
    const productList = getMergedProductsFast();
    const found = productList.find(p => p.id === req.params.id || p.slug === req.params.id);
    if (found && !deletedIdSet.has(found.id) && (found as any).isDeleted !== true && String(found.status || '').toLowerCase() !== 'deleted') {
      const isAdmin = isAuthorizedAdminRequest(req);
      const caller = extractCallerIdentity(req);
      const rawStatus = String(found.status || '').toLowerCase();
      if (!isAdmin && !isBackendAdOwner(found, caller) && (rawStatus === 'pending' || rawStatus === 'rejected' || rawStatus === 'under_review' || rawStatus === 'in_review')) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }
      const callerUserId = caller.userId || undefined;
      res.json({
        success: true,
        data: offloadProductBase64Images(
          sanitizeProductForPublic(found, callerUserId, isAdmin || isBackendAdOwner(found, caller))
        )
      });
    } else {
      res.status(404).json({ success: false, message: 'Product not found' });
    }
  });

  // Track & persist ad view count when a customer opens an ad
  app.post('/api/products/:id/view', (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id || id.length > 128) {
        return res.status(400).json({ success: false, message: 'Invalid product ID' });
      }
      const deletedIdSet = new Set<string>(Array.isArray(sharedSyncState.deletedProductIds) ? sharedSyncState.deletedProductIds : []);
      if (deletedIdSet.has(id)) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }

      let currentList: any[] = Array.isArray(sharedSyncState.marketplace_products)
        ? [...sharedSyncState.marketplace_products]
        : Array.isArray(sharedSyncState.products)
        ? [...sharedSyncState.products]
        : [];
      let idx = currentList.findIndex(p => p && (p.id === id || p.slug === id));
      if (idx === -1) {
        const merged = mergeAndDeduplicateProducts({
          canonicalProducts: INITIAL_PRODUCTS,
          supplementalProducts: LIVE_SYNCED_ADS,
          syncProducts: currentList,
          deletedIds: deletedIdSet,
          junkIds: KNOWN_JUNK_PRODUCT_IDS,
        });
        const found = merged.find(p => p.id === id || p.slug === id);
        if (!found) {
          return res.status(404).json({ success: false, message: 'Product not found' });
        }
        currentList.unshift({ ...found });
        idx = 0;
      }

      const target = currentList[idx];
      const nextViews = Math.max(0, Number(target.views || 0)) + 1;
      currentList[idx] = { ...target, views: nextViews };
      sharedSyncState.marketplace_products = currentList;
      sharedSyncState.products = currentList;
      sharedSyncState.updatedAt = new Date().toISOString();
      persistSyncState();

      if (serverDb) {
        setDoc(doc(serverDb, 'products', target.id), { views: nextViews }, { merge: true }).catch(() => {});
      }

      return res.json({ success: true, id: target.id, views: nextViews });
    } catch (e: any) {
      return res.status(500).json({ success: false, error: e?.message || 'Failed to record view' });
    }
  });

  // Public privacy-safe list of who commented on an ad (names ONLY — NEVER comment text, phone, email, or userId)
  app.get('/api/products/:id/comments', (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const deletedIdSet = new Set<string>(Array.isArray(sharedSyncState.deletedProductIds) ? sharedSyncState.deletedProductIds : []);
      if (!id || deletedIdSet.has(id)) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }

      const currentList: any[] = Array.isArray(sharedSyncState.marketplace_products)
        ? sharedSyncState.marketplace_products
        : Array.isArray(sharedSyncState.products)
        ? sharedSyncState.products
        : [];
      let found = currentList.find(p => p && (p.id === id || p.slug === id));
      if (!found) {
        const merged = mergeAndDeduplicateProducts({
          canonicalProducts: INITIAL_PRODUCTS,
          supplementalProducts: LIVE_SYNCED_ADS,
          syncProducts: currentList,
          deletedIds: deletedIdSet,
          junkIds: KNOWN_JUNK_PRODUCT_IDS,
        });
        found = merged.find(p => p.id === id || p.slug === id);
      }
      if (!found) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }

      const allComments: any[] = Array.isArray(sharedSyncState.adComments) ? sharedSyncState.adComments : [];
      const matching = allComments.filter((c: any) => c && c.productId === found.id);
      const seen = new Set<string>();
      const commenters: string[] = [];
      for (const c of matching) {
        const name = String(c.authorName || 'Verified Customer').trim().slice(0, 100);
        if (name && !seen.has(name.toLowerCase())) {
          seen.add(name.toLowerCase());
          commenters.push(name);
        }
      }

      return res.json({
        success: true,
        productId: found.id,
        commentsCount: Math.max(Number(found.commentsCount || 0), matching.length),
        commenters,
      });
    } catch (e: any) {
      return res.status(500).json({ success: false, error: e?.message || 'Failed to load commenters' });
    }
  });

  // Customer submits a private comment on an ad (visible ONLY to Admin; public only gets total commentsCount)
  app.post('/api/products/:id/comments', (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const isAdmin = isAuthorizedAdminRequest(req);
      const caller = extractCallerIdentity(req);
      if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
        return res.status(401).json({ success: false, message: 'Please sign in to submit a comment.' });
      }

      const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!rawText) {
        return res.status(400).json({ success: false, message: 'Comment text is required.' });
      }
      if (rawText.length > 1000) {
        return res.status(400).json({ success: false, message: 'Comment cannot exceed 1000 characters.' });
      }

      const deletedIdSet = new Set<string>(Array.isArray(sharedSyncState.deletedProductIds) ? sharedSyncState.deletedProductIds : []);
      if (!id || deletedIdSet.has(id)) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }

      let currentList: any[] = Array.isArray(sharedSyncState.marketplace_products)
        ? [...sharedSyncState.marketplace_products]
        : Array.isArray(sharedSyncState.products)
        ? [...sharedSyncState.products]
        : [];
      let idx = currentList.findIndex(p => p && (p.id === id || p.slug === id));
      if (idx === -1) {
        const merged = mergeAndDeduplicateProducts({
          canonicalProducts: INITIAL_PRODUCTS,
          supplementalProducts: LIVE_SYNCED_ADS,
          syncProducts: currentList,
          deletedIds: deletedIdSet,
          junkIds: KNOWN_JUNK_PRODUCT_IDS,
        });
        const found = merged.find(p => p.id === id || p.slug === id);
        if (!found) {
          return res.status(404).json({ success: false, message: 'Product not found' });
        }
        currentList.unshift({ ...found });
        idx = 0;
      }

      const target = currentList[idx];
      const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const authorId = caller.userId || (isAdmin ? 'admin-master' : caller.phone || caller.email);
      const authorNameRaw = typeof req.body?.authorName === 'string' ? req.body.authorName.trim() : '';
      const newComment = {
        id: commentId,
        productId: target.id,
        productTitle: String(target.titleBn || target.title || target.id).slice(0, 200),
        authorId: String(authorId).slice(0, 128),
        authorName: (authorNameRaw || (isAdmin ? 'Admin' : 'Verified Customer')).slice(0, 100),
        authorPhone: String(caller.phone || req.body?.authorPhone || '').trim().slice(0, 30),
        authorEmail: String(caller.email || req.body?.authorEmail || '').trim().slice(0, 150),
        text: rawText,
        createdAt: new Date().toISOString(),
      };

      if (!Array.isArray(sharedSyncState.adComments)) {
        sharedSyncState.adComments = [];
      }
      sharedSyncState.adComments = [newComment, ...sharedSyncState.adComments];

      const nextCount = sharedSyncState.adComments.filter((c: any) => c && c.productId === target.id).length;
      currentList[idx] = { ...target, commentsCount: nextCount };
      sharedSyncState.marketplace_products = currentList;
      sharedSyncState.products = currentList;
      sharedSyncState.updatedAt = new Date().toISOString();
      persistSyncState();

      if (serverDb) {
        setDoc(doc(serverDb, 'ad_comments', commentId), sanitizeForFirestore(newComment)).catch(() => {});
        setDoc(doc(serverDb, 'products', target.id), { commentsCount: nextCount }, { merge: true }).catch(() => {});
      }

      // Strictly return only numeric commentsCount — NEVER return comment texts to non-admin callers
      return res.status(201).json({
        success: true,
        productId: target.id,
        commentsCount: nextCount,
      });
    } catch (e: any) {
      return res.status(500).json({ success: false, error: e?.message || 'Failed to save comment' });
    }
  });

  // Strict Admin-Only Endpoint to read private customer ad comments
  app.get('/api/ad-comments', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Only Admin can view customer comments.' });
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    const productId = typeof req.query.productId === 'string' ? req.query.productId.trim() : '';
    const allComments: any[] = Array.isArray(sharedSyncState.adComments) ? sharedSyncState.adComments : [];
    const filtered = productId ? allComments.filter(c => c && c.productId === productId) : allComments;
    return res.json({
      success: true,
      count: filtered.length,
      data: filtered,
    });
  });

  // Strict Admin-Only Endpoint to delete a customer comment
  app.delete('/api/ad-comments/:commentId', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Admin authorization required.' });
    }
    const commentId = String(req.params.commentId || '').trim();
    const list: any[] = Array.isArray(sharedSyncState.adComments) ? sharedSyncState.adComments : [];
    const targetComment = list.find(c => c && c.id === commentId);
    if (!targetComment) {
      return res.status(404).json({ success: false, message: 'Comment not found' });
    }

    sharedSyncState.adComments = list.filter(c => c && c.id !== commentId);
    const remainingCount = sharedSyncState.adComments.filter(
      (c: any) => c && c.productId === targetComment.productId
    ).length;

    const prodList: any[] = Array.isArray(sharedSyncState.marketplace_products)
      ? [...sharedSyncState.marketplace_products]
      : [];
    const prodIdx = prodList.findIndex(p => p && p.id === targetComment.productId);
    if (prodIdx >= 0) {
      prodList[prodIdx] = { ...prodList[prodIdx], commentsCount: remainingCount };
      sharedSyncState.marketplace_products = prodList;
      sharedSyncState.products = prodList;
    }

    sharedSyncState.updatedAt = new Date().toISOString();
    persistSyncState();

    if (serverDb) {
      deleteDoc(doc(serverDb, 'ad_comments', commentId)).catch(() => {});
      if (targetComment.productId) {
        setDoc(doc(serverDb, 'products', targetComment.productId), { commentsCount: remainingCount }, { merge: true }).catch(() => {});
      }
    }

    return res.json({
      success: true,
      commentId,
      productId: targetComment.productId,
      commentsCount: remainingCount,
    });
  });

  // Product Image Mismatch & Duplicate Validation Endpoint
  app.post('/api/products/validate-image', async (req, res) => {
    try {
      const {
        title = '',
        category = '',
        subCategory = '',
        secondLevelCategory = '',
        brand = '',
        images = [],
        currentAdId,
      } = req.body || {};

      const currentList: any[] = sharedSyncState.marketplace_products || sharedSyncState.products || [];
      const deterministic = validateAdImagesClient({
        title: String(title || ''),
        category: String(category || ''),
        subCategory: String(subCategory || ''),
        secondLevelCategory: String(secondLevelCategory || ''),
        brand: String(brand || ''),
        images: Array.isArray(images) ? images : [],
        existingProducts: currentList,
        currentAdId: currentAdId ? String(currentAdId) : undefined,
      });

      if (!deterministic.valid) {
        return res.json({
          success: true,
          valid: false,
          matched: false,
          reasonBn: deterministic.reasonBn,
          reasonEn: deterministic.reasonEn,
        });
      }

      const firstDataImg = Array.isArray(images)
        ? images.find((item: unknown) => typeof item === 'string' && item.trim().startsWith('data:image/'))
        : undefined;
      const firstImg =
        typeof firstDataImg === 'string'
          ? firstDataImg.trim()
          : (Array.isArray(images) && typeof images[0] === 'string' ? images[0].trim() : '');
      const genAI = getAI();
      const dataUrlMatch = firstImg.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);

      if (genAI && dataUrlMatch) {
        try {
          const mimeType = dataUrlMatch[1];
          const base64Data = dataUrlMatch[2];
          const visionPrompt = `You are a marketplace image quality auditor for MarketBD.Net.
Product Category: ${category || 'unknown'}
Subcategory: ${subCategory || 'unknown'}
Brand/Subgroup: ${secondLevelCategory || brand || 'unknown'}
Title: ${title || 'unknown'}

Verify if this uploaded image genuinely depicts the advertised product (or a compatible product in that exact category).
Reject ONLY clearly mismatched or invalid uploads such as:
- iPhone ad showing a Samsung phone (or Samsung back camera/logo), or vice versa
- Motorcycle ad showing a scooty/vespa, plastic crate, watch, or bicycle
- Scooter/Vespa ad showing a sport motorcycle
- Bicycle ad showing a motorcycle, car, watch, or crate
- Screenshots of Facebook/mobile UI, contact number banners, terminal/code screens, plastic storage crates (unless selling crates/surplus), or completely unrelated animals/furniture.

Return JSON ONLY: {"matched": boolean, "detectedItem": string, "reasonBn": string, "reasonEn": string}`;

          const aiRes = await genAI.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: {
              parts: [
                { inlineData: { mimeType, data: base64Data } },
                { text: visionPrompt },
              ],
            },
            config: {
              responseMimeType: 'application/json',
            },
          });

          const parsed = JSON.parse((aiRes.text || '{}').trim());
          if (parsed && parsed.matched === false) {
            return res.json({
              success: true,
              valid: false,
              matched: false,
              detectedItem: String(parsed.detectedItem || ''),
              reasonBn: String(
                parsed.reasonBn ||
                  '⚠️ আপলোডকৃত ছবিটি নির্বাচিত ক্যাটাগরি ও পণ্যের সাথে মিলছে না। অনুগ্রহ করে সঠিক পণ্যের ছবি দিন।'
              ),
              reasonEn: String(
                parsed.reasonEn ||
                  '⚠️ Uploaded image does not match the selected category/product. Please upload an accurate product photo.'
              ),
            });
          }
        } catch {
          // Graceful fail-open to deterministic validation when AI is unreachable
        }
      }

      return res.json({
        success: true,
        valid: true,
        matched: true,
      });
    } catch (e: any) {
      return res.status(500).json({ success: false, error: e?.message || 'Validation failed' });
    }
  });

  // Post new Ad from Android App or Web
  app.post('/api/products', async (req, res) => {
    try {
      const isAdmin = isAuthorizedAdminRequest(req);
      const caller = extractCallerIdentity(req);
      if (!isAdmin && !caller.userId) {
        return res.status(401).json({ success: false, message: 'Authentication required to post an ad.' });
      }

      const newAd = { ...(req.body || {}) };
      if (!newAd || !newAd.title) {
        return res.status(400).json({ success: false, message: 'Title is required for product' });
      }

      if (!newAd.id) {
        newAd.id = 'prod-' + Date.now();
      }
      if (!newAd.postedAt) {
        newAd.postedAt = new Date().toISOString();
      }

      let currentList: any[] = sharedSyncState.marketplace_products || sharedSyncState.products || [];
      const existingIdx = currentList.findIndex(p => p.id === newAd.id);
      if (existingIdx >= 0 && !isAdmin && !isBackendAdOwner(currentList[existingIdx], caller)) {
        return res.status(403).json({ success: false, message: 'Forbidden: you do not own this ad.' });
      }

      if (Array.isArray(newAd.images) && newAd.images.length > 0) {
        const sanitized = sanitizeProductImageArray(newAd.images, {
          category: newAd.category,
          subCategory: newAd.subCategory,
          adId: newAd.id,
        });
        const imgCheck = validateAdImagesClient({
          title: newAd.title,
          category: newAd.category,
          subCategory: newAd.subCategory,
          secondLevelCategory: newAd.secondLevelCategory,
          brand: newAd.brand,
          images: sanitized.length > 0 ? sanitized : newAd.images,
          existingProducts: currentList,
          currentAdId: newAd.id,
        });
        if (!imgCheck.valid) {
          return res.status(400).json({
            success: false,
            message: imgCheck.reasonBn || imgCheck.reasonEn || 'Invalid product image uploaded.',
          });
        }
        newAd.images = sanitized;
      } else {
        newAd.images = [];
      }

      if (!isAdmin) {
        newAd.status = 'pending';
        newAd.isApproved = false;
        newAd.isActive = false;
        newAd.sellerId = caller.userId;
        newAd.seller = { ...(newAd.seller || {}), id: caller.userId };
      } else if (!newAd.status) {
        newAd.status = 'pending';
      }

      const sanitizedNewAd = sanitizeProductSellerForPublic(newAd);
      Object.assign(newAd, sanitizedNewAd);

      if (existingIdx >= 0) {
        currentList[existingIdx] = sanitizeProductSellerForPublic({ ...currentList[existingIdx], ...newAd });
      } else {
        currentList = [newAd, ...currentList];
      }

      if (Array.isArray(sharedSyncState.deletedProductIds)) {
        sharedSyncState.deletedProductIds = sharedSyncState.deletedProductIds.filter((dId: string) => dId !== newAd.id);
      }
      sharedSyncState.marketplace_products = currentList;
      sharedSyncState.products = currentList;
      sharedSyncState.updatedAt = new Date().toISOString();
      persistSyncState();

      // Write directly to Firestore document for instant realtime sync on Android & Web
      if (serverDb) {
        try {
          const cleanDoc = sanitizeForFirestore(newAd);
          setDoc(doc(serverDb, 'products', newAd.id), cleanDoc, { merge: true }).catch((fErr: any) => {
            console.error('[Server] Error syncing product to Firestore:', fErr);
          });
        } catch (fErr) {
          console.error('[Server] Error syncing product to Firestore:', fErr);
        }
      }

      res.status(201).json({
        success: true,
        message: 'Product posted and synchronized successfully across Web and Android in Firestore',
        data: newAd
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to post product' });
    }
  });

  // Update Ad from Android or Web (e.g. Admin Approval, edit, or status change)
  app.put('/api/products/:id', async (req, res) => {
    try {
      const id = req.params.id;
      const isAdmin = isAuthorizedAdminRequest(req);
      const caller = extractCallerIdentity(req);
      if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
        return res.status(401).json({ success: false, message: 'Authentication required to update an ad.' });
      }

      const updateData = { ...(req.body || {}) };
      let currentList: any[] = sharedSyncState.marketplace_products || sharedSyncState.products || [];
      const idx = currentList.findIndex(p => p.id === id);
      let targetProduct: any;

      if (idx >= 0) {
        const existing = currentList[idx];
        if (!isAdmin && !isBackendAdOwner(existing, caller)) {
          return res.status(403).json({ success: false, message: 'Forbidden: you do not own this ad.' });
        }
        if (!isAdmin) {
          const wasApproved = existing.status === 'active' || existing.status === 'approved' || existing.isApproved === true;
          if (!wasApproved && (updateData.status === 'active' || updateData.status === 'approved' || updateData.isApproved === true)) {
            updateData.status = existing.status || 'pending';
            updateData.isApproved = existing.isApproved ?? false;
            updateData.isActive = existing.isActive ?? false;
          }
          if (updateData.status === 'rejected') {
            updateData.status = existing.status;
          }
          if (caller.userId) {
            updateData.sellerId = existing.sellerId || caller.userId;
            if (updateData.seller) {
              updateData.seller = { ...updateData.seller, id: existing.seller?.id || caller.userId };
            }
          }
        }
        if (updateData.images !== undefined) {
          if (Array.isArray(updateData.images) && updateData.images.length === 0) {
            updateData.images = [];
          } else if (Array.isArray(updateData.images)) {
            const sanitized = sanitizeProductImageArray(updateData.images, {
              category: updateData.category || existing.category,
              subCategory: updateData.subCategory || existing.subCategory,
              adId: id,
            });
            const imgCheck = validateAdImagesClient({
              title: updateData.title || existing.title,
              category: updateData.category || existing.category,
              subCategory: updateData.subCategory || existing.subCategory,
              secondLevelCategory: updateData.secondLevelCategory || existing.secondLevelCategory,
              brand: updateData.brand || existing.brand,
              images: sanitized.length > 0 ? sanitized : updateData.images,
              existingProducts: currentList,
              currentAdId: id,
            });
            if (!imgCheck.valid) {
              return res.status(400).json({
                success: false,
                message: imgCheck.reasonBn || imgCheck.reasonEn || 'Invalid product image uploaded.',
              });
            }
            updateData.images = sanitized;
          }
        }
        currentList[idx] = sanitizeProductSellerForPublic({ ...existing, ...updateData });
        targetProduct = currentList[idx];
        sharedSyncState.marketplace_products = currentList;
        sharedSyncState.products = currentList;
        sharedSyncState.updatedAt = new Date().toISOString();
        persistSyncState();

        const wasLiveBefore = existing.status === 'active' || existing.status === 'approved' || existing.isApproved === true;
        const isNowLive = targetProduct.status === 'active' || targetProduct.status === 'approved' || targetProduct.isApproved === true;
        if (isAdmin && !wasLiveBefore && isNowLive && !targetProduct.liveNotificationSent) {
          void triggerAdLiveNotification({
            adId: id,
            phone: targetProduct.seller?.phone || targetProduct.sellerPhone,
            email: targetProduct.seller?.email || targetProduct.sellerEmail,
          }).catch(() => {});
        }
      } else {
        if (!isAdmin && !caller.userId) {
          return res.status(401).json({ success: false, message: 'Authentication required to create an ad.' });
        }
        if (!isAdmin) {
          updateData.status = 'pending';
          updateData.isApproved = false;
          updateData.isActive = false;
          updateData.sellerId = caller.userId;
          updateData.seller = { ...(updateData.seller || {}), id: caller.userId };
        }
        targetProduct = sanitizeProductSellerForPublic({ id, ...updateData, postedAt: new Date().toISOString() });
        currentList = [targetProduct, ...currentList];
        sharedSyncState.marketplace_products = currentList;
        sharedSyncState.products = currentList;
        sharedSyncState.updatedAt = new Date().toISOString();
        persistSyncState();
      }

      // Update Firestore document for instant realtime sync
      if (serverDb) {
        try {
          const cleanDoc = sanitizeForFirestore(targetProduct);
          setDoc(doc(serverDb, 'products', id), cleanDoc, { merge: true }).catch((fErr: any) => {
            console.error('[Server] Error updating product in Firestore:', fErr);
          });
        } catch (fErr) {
          console.error('[Server] Error updating product in Firestore:', fErr);
        }
      }

      res.json({ success: true, message: 'Product updated and synced in Firestore successfully', data: targetProduct });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to update product' });
    }
  });

  // Delete Ad from Android or Web
  app.delete('/api/products/:id', async (req, res) => {
    try {
      const id = req.params.id;
      const isAdmin = isAuthorizedAdminRequest(req);
      const caller = extractCallerIdentity(req);
      if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
        return res.status(401).json({ success: false, message: 'Authentication required to delete an ad.' });
      }

      let currentList: any[] = sharedSyncState.marketplace_products || sharedSyncState.products || [];
      const target = currentList.find(p => p.id === id);
      if (!isAdmin) {
        if (!target) {
          return res.status(404).json({ success: false, message: 'Product not found' });
        }
        if (!isBackendAdOwner(target, caller)) {
          return res.status(403).json({ success: false, message: 'Forbidden: you do not own this ad.' });
        }
      }

      const filtered = currentList.filter(p => p.id !== id);
      const deletedIds = new Set<string>(Array.isArray(sharedSyncState.deletedProductIds) ? sharedSyncState.deletedProductIds : []);
      deletedIds.add(id);
      sharedSyncState.deletedProductIds = Array.from(deletedIds);
      sharedSyncState.marketplace_products = filtered;
      sharedSyncState.products = filtered;
      sharedSyncState.updatedAt = new Date().toISOString();
      persistSyncState();

      if (serverDb) {
        try {
          deleteDoc(doc(serverDb, 'products', id)).catch((fErr: any) => {
            console.error('[Server] Error deleting product from Firestore:', fErr);
          });
          setDoc(doc(serverDb, 'settings', 'deleted_products'), {
            ids: sharedSyncState.deletedProductIds,
            updatedAt: sharedSyncState.updatedAt
          }, { merge: true }).catch(() => {});
        } catch (fErr) {
          console.error('[Server] Error deleting product from Firestore:', fErr);
        }
      }

      res.json({ success: true, message: 'Product deleted and synced successfully', id, deletedProductIds: sharedSyncState.deletedProductIds });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to delete product' });
    }
  });

  // Bulk Product Sync endpoint
  app.post('/api/products/sync', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    try {
      const { products } = req.body;
      if (Array.isArray(products) && products.length > 0) {
        sharedSyncState.marketplace_products = products;
        sharedSyncState.products = products;
        sharedSyncState.updatedAt = new Date().toISOString();
        persistSyncState();
      }
      res.json({ success: true, count: sharedSyncState.products?.length || 0, data: sharedSyncState.products });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Bulk sync failed' });
    }
  });

  // Admin Activity Logging API
  app.get('/api/admin/logs', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    try {
      const logs = sharedSyncState.admin_logs || [];
      res.json({ success: true, count: logs.length, data: logs });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to fetch admin logs' });
    }
  });

  app.post('/api/admin/logs', (req, res) => {
    if (!isAuthorizedAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }
    try {
      const newLog = req.body;
      if (newLog && newLog.id) {
        if (!Array.isArray(sharedSyncState.admin_logs)) {
          sharedSyncState.admin_logs = [];
        }
        sharedSyncState.admin_logs = [newLog, ...sharedSyncState.admin_logs.filter((l: any) => l.id !== newLog.id)];
        persistSyncState();
      }
      res.json({ success: true, message: 'Admin activity log saved', data: newLog });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to save admin log' });
    }
  });

  // ================= REAL-TIME BIKROY-STYLE CHAT API & SSE STREAM =================
  const chatSseClients = new Set<express.Response>();

  const broadcastChatEvent = (payload: Record<string, any>) => {
    const serialized = `data: ${JSON.stringify(payload)}\n\n`;
    chatSseClients.forEach(client => {
      try {
        client.write(serialized);
      } catch {
        chatSseClients.delete(client);
      }
    });
  };

  app.get('/api/chats/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);
    chatSseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
        chatSseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      chatSseClients.delete(res);
    });
  });

  app.get('/api/chats', (req, res) => {
    try {
      const isAdmin = isAuthorizedAdminRequest(req);
      const caller = extractCallerIdentity(req);
      if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
        return res.status(401).json({ success: false, message: 'Authentication required to load chats.' });
      }

      const threads: any[] = Array.isArray(sharedSyncState.chatThreads)
        ? sharedSyncState.chatThreads.filter((t: any) => !isDummyChatThread(t))
        : [];

      const filtered = isAdmin
        ? threads
        : threads.filter(t => isBackendChatParticipant(t, caller));

      res.json({ success: true, data: filtered });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to load chats' });
    }
  });

  const CHAT_MEDIA_DIR = path.join(process.cwd(), 'uploads', 'chat-media');
  try {
    fs.mkdirSync(CHAT_MEDIA_DIR, { recursive: true });
  } catch (dirErr) {
    console.warn('[Server] Could not create chat-media upload dir:', dirErr);
  }

  const CHAT_MEDIA_MIME_EXT: Record<string, { ext: string; type: 'image' | 'video' }> = {
    'image/jpeg': { ext: 'jpg', type: 'image' },
    'image/jpg': { ext: 'jpg', type: 'image' },
    'image/png': { ext: 'png', type: 'image' },
    'image/webp': { ext: 'webp', type: 'image' },
    'image/gif': { ext: 'gif', type: 'image' },
    'video/mp4': { ext: 'mp4', type: 'video' },
    'video/webm': { ext: 'webm', type: 'video' },
    'video/quicktime': { ext: 'mov', type: 'video' },
    'video/3gpp': { ext: '3gp', type: 'video' },
  };
  const CHAT_MEDIA_EXT_MIME: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.3gp': 'video/3gpp',
  };

  app.post('/api/chats/media', express.json({ limit: '20mb' }), (req, res) => {
    try {
      const isAdmin = isAuthorizedAdminRequest(req);
      const caller = extractCallerIdentity(req);
      if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
        return res.status(401).json({ success: false, message: 'Authentication required to upload chat media.' });
      }

      const rawDataUrl = String(req.body?.dataUrl || '').trim();
      const rawMime = String(req.body?.mimeType || '').trim().toLowerCase().split(';')[0];
      const match = /^data:([a-zA-Z0-9/+.-]+)(?:;[^,]*)?;base64,(.+)$/.exec(rawDataUrl);
      const effectiveMime = (match ? match[1].toLowerCase() : rawMime).split(';')[0];
      const base64Payload = match ? match[2] : rawDataUrl;

      const meta = CHAT_MEDIA_MIME_EXT[effectiveMime];
      if (!meta || !base64Payload) {
        return res.status(400).json({
          success: false,
          message: 'Unsupported media type. Allowed: JPG, PNG, WEBP, GIF, MP4, WEBM, MOV, 3GP.',
        });
      }

      const buffer = Buffer.from(base64Payload, 'base64');
      const MAX_BYTES = 12 * 1024 * 1024;
      if (!buffer.length || buffer.length > MAX_BYTES) {
        return res.status(413).json({
          success: false,
          message: 'Media file exceeds maximum allowed size (12 MB).',
        });
      }

      const safeFilename = `cm-${Date.now()}-${nodeRandomBytes(5).toString('hex')}.${meta.ext}`;
      const absTarget = path.join(CHAT_MEDIA_DIR, safeFilename);
      fs.writeFileSync(absTarget, buffer);

      return res.status(201).json({
        success: true,
        url: `/api/chats/media/${safeFilename}`,
        mediaType: meta.type,
        size: buffer.length,
      });
    } catch (e: any) {
      return res.status(500).json({ success: false, message: e?.message || 'Media upload failed' });
    }
  });

  app.get('/api/chats/media/:filename', (req, res) => {
    try {
      const filename = String(req.params.filename || '').trim();
      if (!/^[a-zA-Z0-9_.-]+$/.test(filename)) {
        return res.status(400).json({ success: false, message: 'Invalid filename' });
      }
      const resolvedBase = path.resolve(CHAT_MEDIA_DIR);
      const resolvedFile = path.resolve(CHAT_MEDIA_DIR, filename);
      if (!resolvedFile.startsWith(resolvedBase + path.sep) || !fs.existsSync(resolvedFile)) {
        return res.status(404).json({ success: false, message: 'Media not found' });
      }

      const ext = path.extname(filename).toLowerCase();
      const contentType = CHAT_MEDIA_EXT_MIME[ext] || 'application/octet-stream';
      const stat = fs.statSync(resolvedFile);
      const totalSize = stat.size;
      const rangeHeader = req.headers.range;

      res.setHeader('Content-Type', contentType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

      if (rangeHeader) {
        const rangeMatch = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
        if (rangeMatch) {
          const start = parseInt(rangeMatch[1], 10);
          const end = rangeMatch[2] ? Math.min(parseInt(rangeMatch[2], 10), totalSize - 1) : totalSize - 1;
          if (start >= totalSize || end < start) {
            res.setHeader('Content-Range', `bytes */${totalSize}`);
            return res.status(416).end();
          }
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
          res.setHeader('Content-Length', String(end - start + 1));
          return fs.createReadStream(resolvedFile, { start, end }).pipe(res);
        }
      }

      res.setHeader('Content-Length', String(totalSize));
      return fs.createReadStream(resolvedFile).pipe(res);
    } catch {
      return res.status(500).end();
    }
  });

  app.post('/api/chats/thread', (req, res) => {
    try {
      const isAdmin = isAuthorizedAdminRequest(req);
      const caller = extractCallerIdentity(req);
      if (!isAdmin && !caller.userId) {
        return res.status(401).json({ success: false, message: 'Authentication required to start a chat.' });
      }

      const incoming = req.body?.thread;
      if (!incoming || !incoming.id || !incoming.productId) {
        return res.status(400).json({ success: false, message: 'Valid thread object required' });
      }
      if (!isAdmin && incoming.buyerId !== caller.userId) {
        return res.status(403).json({ success: false, message: 'Forbidden: thread buyer does not match caller.' });
      }

      if (!Array.isArray(sharedSyncState.chatThreads)) {
        sharedSyncState.chatThreads = [];
      }
      const existingIdx = sharedSyncState.chatThreads.findIndex(
        (t: any) =>
          t.id === incoming.id ||
          (t.productId === incoming.productId && t.buyerId === incoming.buyerId)
      );
      if (existingIdx >= 0) {
        const existing = sharedSyncState.chatThreads[existingIdx];
        if (isAdmin && typeof incoming.replyDisabled === 'boolean' && existing.replyDisabled !== incoming.replyDisabled) {
          const updated = { ...existing, replyDisabled: incoming.replyDisabled };
          sharedSyncState.chatThreads[existingIdx] = updated;
          persistSyncState();
          broadcastChatEvent({ type: 'chat:updated', thread: updated });
          return res.json({ success: true, data: updated });
        }
        return res.json({ success: true, data: existing });
      }
      const cleanThread = {
        ...incoming,
        replyDisabled: isAdmin ? Boolean(incoming.replyDisabled) : false,
        messages: Array.isArray(incoming.messages) ? incoming.messages : []
      };
      sharedSyncState.chatThreads.unshift(cleanThread);
      persistSyncState();
      broadcastChatEvent({ type: 'chat:updated', thread: cleanThread });
      res.status(201).json({ success: true, data: cleanThread });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to create chat thread' });
    }
  });

  app.post('/api/chats/thread-settings', (req, res) => {
    try {
      if (!isAuthorizedAdminRequest(req)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Only Admin can modify reply lock settings.' });
      }
      const { threadId, replyDisabled } = req.body || {};
      if (!threadId || typeof replyDisabled !== 'boolean') {
        return res.status(400).json({ success: false, message: 'threadId and boolean replyDisabled are required.' });
      }
      if (!Array.isArray(sharedSyncState.chatThreads)) {
        sharedSyncState.chatThreads = [];
      }
      const idx = sharedSyncState.chatThreads.findIndex((t: any) => t.id === threadId);
      if (idx === -1) {
        return res.status(404).json({ success: false, message: 'Chat thread not found' });
      }
      const updated = {
        ...sharedSyncState.chatThreads[idx],
        replyDisabled,
      };
      sharedSyncState.chatThreads[idx] = updated;
      persistSyncState();
      broadcastChatEvent({ type: 'chat:updated', thread: updated });

      if (serverDb) {
        setDoc(doc(serverDb, 'chats', threadId), { replyDisabled }, { merge: true }).catch(() => {});
      }

      return res.json({ success: true, data: updated });
    } catch (e: any) {
      return res.status(500).json({ success: false, error: e?.message || 'Failed to update thread settings' });
    }
  });

  app.post('/api/chats/message', (req, res) => {
    try {
      const isAdmin = isAuthorizedAdminRequest(req);
      const caller = extractCallerIdentity(req);
      if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
        return res.status(401).json({ success: false, message: 'Authentication required to send messages.' });
      }

      const { threadId, message, threadSnapshot } = req.body || {};
      if (!threadId || !message || !message.id) {
        return res.status(400).json({ success: false, message: 'threadId and message are required' });
      }
      if (!Array.isArray(sharedSyncState.chatThreads)) {
        sharedSyncState.chatThreads = [];
      }

      let idx = sharedSyncState.chatThreads.findIndex((t: any) => t.id === threadId);
      if (idx === -1 && threadSnapshot) {
        if (!isAdmin && !isBackendChatParticipant(threadSnapshot, caller)) {
          return res.status(403).json({ success: false, message: 'Forbidden: caller is not a chat participant.' });
        }
        sharedSyncState.chatThreads.unshift({
          ...threadSnapshot,
          replyDisabled: isAdmin ? Boolean(threadSnapshot.replyDisabled) : false,
          messages: []
        });
        idx = 0;
      }
      if (idx === -1) {
        return res.status(404).json({ success: false, message: 'Chat thread not found' });
      }

      const target = sharedSyncState.chatThreads[idx];
      if (!isAdmin && !isBackendChatParticipant(target, caller)) {
        return res.status(403).json({ success: false, message: 'Forbidden: caller is not a chat participant.' });
      }

      if (!isAdmin && target.replyDisabled === true) {
        return res.status(403).json({
          success: false,
          code: 'REPLY_DISABLED',
          message: 'এটি মার্কেটবিডি এডমিনের পক্ষ থেকে একমুখী বার্তা — এই চ্যাটে রিপ্লাই অপশন বন্ধ রয়েছে।',
        });
      }

      const existingMsgs: any[] = Array.isArray(target.messages) ? target.messages : [];
      // Idempotent duplicate check
      if (!existingMsgs.some((m: any) => m.id === message.id)) {
        const deliveredMsg = {
          ...message,
          senderId: !isAdmin && caller.userId ? caller.userId : message.senderId,
          status: message.status || 'delivered'
        };
        const updatedThread = {
          ...target,
          lastMessage: deliveredMsg.text,
          lastMessageTime: deliveredMsg.timestamp,
          unreadCount: (target.unreadCount || 0) + 1,
          messages: [...existingMsgs, deliveredMsg]
        };
        sharedSyncState.chatThreads.splice(idx, 1);
        sharedSyncState.chatThreads.unshift(updatedThread);
        persistSyncState();
        broadcastChatEvent({ type: 'chat:updated', thread: updatedThread });

        // Trigger free real-time push notification to chat recipient (zero SMS spend)
        const recipientId =
          deliveredMsg.receiverId ||
          (deliveredMsg.senderId === target.buyerId ? target.seller?.id : target.buyerId);
        if (recipientId && recipientId !== deliveredMsg.senderId) {
          dispatchPushNotification({
            category: 'new_message',
            targetUserId: recipientId,
            title: '💬 নতুন মেসেজ (New Message)',
            body: `${target.productTitle ? target.productTitle + ': ' : ''}${String(deliveredMsg.text || '').slice(0, 120)}`,
            route: `#/chat/${encodeURIComponent(threadId)}`,
            entityId: threadId,
            dedupKey: `chat_msg:${deliveredMsg.id}`,
          }).catch(() => {});
        }

        return res.json({ success: true, data: updatedThread });
      }

      res.json({ success: true, data: target });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to send message' });
    }
  });

  app.post('/api/chats/read', (req, res) => {
    try {
      const isAdmin = isAuthorizedAdminRequest(req);
      const caller = extractCallerIdentity(req);
      if (!isAdmin && !caller.userId && !caller.email && !caller.phone) {
        return res.status(401).json({ success: false, message: 'Authentication required.' });
      }

      const { threadId, readerId } = req.body || {};
      if (!threadId || !Array.isArray(sharedSyncState.chatThreads)) {
        return res.json({ success: true });
      }
      const idx = sharedSyncState.chatThreads.findIndex((t: any) => t.id === threadId);
      if (idx >= 0) {
        const t = sharedSyncState.chatThreads[idx];
        if (!isAdmin && !isBackendChatParticipant(t, caller)) {
          return res.status(403).json({ success: false, message: 'Forbidden: caller is not a chat participant.' });
        }
        const effectiveReaderId = caller.userId || readerId;
        const updatedMsgs = (t.messages || []).map((m: any) =>
          effectiveReaderId && m.senderId !== effectiveReaderId ? { ...m, status: 'seen' } : m
        );
        const updatedThread = { ...t, unreadCount: 0, messages: updatedMsgs };
        sharedSyncState.chatThreads[idx] = updatedThread;
        persistSyncState();
        broadcastChatEvent({ type: 'chat:updated', thread: updatedThread });
        return res.json({ success: true, data: updatedThread });
      }
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to mark chat read' });
    }
  });

  app.delete('/api/chats/:threadId', (req, res) => {
    try {
      const isAdmin = isAuthorizedAdminRequest(req);
      const caller = extractCallerIdentity(req);
      if (!isAdmin) {
        if (!caller.userId && !caller.email && !caller.phone) {
          return res.status(401).json({ success: false, message: 'Admin authorization required to delete chat conversations.' });
        }
        return res.status(403).json({ success: false, message: 'Forbidden: Only Admin can delete chat conversations.' });
      }

      const { threadId } = req.params;
      if (Array.isArray(sharedSyncState.chatThreads)) {
        sharedSyncState.chatThreads = sharedSyncState.chatThreads.filter((t: any) => t.id !== threadId);
        persistSyncState();
      }
      broadcastChatEvent({ type: 'chat:deleted', threadId });
      res.json({ success: true, threadId });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || 'Failed to delete chat thread' });
    }
  });

  // Mount Vercel-compatible API routes in Express so they work identically in AI Studio / Node.js
  app.all('/api/admin-auth', (req, res) => {
    if (process.env.ADMIN_PASSWORD) {
      return adminAuthHandler(req, res);
    }

    res.setHeader('Cache-Control', 'no-store');
    const savedClaim = sharedSyncState.adminPasswordHash;

    if (req.method === 'GET') {
      const claims = getAuthorizedAdminClaims(req);
      return res.json({
        ok: true,
        configured: Boolean(savedClaim),
        canClaim: !savedClaim,
        authenticated: Boolean(claims),
        role: claims?.role || null,
        isSuperAdmin: claims?.role === 'Super Admin',
      });
    }

    if (req.method !== 'POST') return res.status(405).json({ ok: false });
    const body = safeParseJsonBody(req);
    const password = String(body.password || '').trim();

    if (body.action === 'claim') {
      if (savedClaim) {
        return res.status(409).json({ ok: false, code: 'ALREADY_CLAIMED', message: 'Admin passcode already claimed.' });
      }
      if (password.length < 4) {
        return res.status(400).json({ ok: false, code: 'WEAK_PASSWORD', message: 'Passcode must be at least 4 characters.' });
      }
      const salt = nodeRandomBytes(16).toString('hex');
      const hash = scryptSync(password, salt, 64).toString('hex');
      sharedSyncState.adminPasswordHash = { salt, hash, claimedAt: new Date().toISOString() };
      persistSyncState();
      return res.status(200).json({
        ok: true,
        token: signAdminToken(8 * 60 * 60 * 1000, { role: 'Super Admin' }),
        claimed: true,
        role: 'Super Admin',
        isSuperAdmin: true,
      });
    }

    if (!savedClaim) {
      return res.status(422).json({ ok: false, code: 'NOT_CONFIGURED' });
    }

    if (!verifyClaimedPassword(password)) {
      return res.status(401).json({ ok: false });
    }

    const requestedEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined;
    return res.status(200).json({
      ok: true,
      token: signAdminToken(8 * 60 * 60 * 1000, { role: 'Super Admin', email: requestedEmail }),
      role: 'Super Admin',
      isSuperAdmin: true,
    });
  });

  app.all('/api/sms', (req, res) => smsHandler(req, res));
  app.all('/api/payment-gateway', (req, res) => paymentGatewayHandler(req, res));
  app.all('/api/notify', (req, res) => notifyHandler(req, res));
  app.all('/api/support-ai', (req, res) => supportAiHandler(req, res));
  app.all('/api/support-tickets', (req, res) => supportTicketsHandler(req, res));
  app.all('/api/presence', (req, res) => presenceHandler(req, res));
  app.all('/api/traffic', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    if (req.method === 'GET') {
      const daysLimit = Math.max(1, Math.min(365, Number(req.query?.days || 90) || 90));
      const summary = getTrafficSummary({ daysLimit });
      const isAdmin = isAuthorizedAdminRequest(req);
      return res.status(200).json({
        ok: true,
        todayDateDhaka: summary.todayDateDhaka,
        today: summary.today,
        totals: summary.totals,
        dailyAnalytics: summary.dailyAnalytics,
        recentEvents: isAdmin ? summary.recentEvents : [],
        updatedAt: summary.updatedAt,
      });
    }
    await handleTrafficRoute(req, res);
    if (req.method === 'POST') {
      sharedSyncState.siteTrafficStats = exportTrafficStateForPersistence();
      persistSyncState();
    }
  });
  app.all('/api/push', (req, res) => pushHandler(req, res));

  // Health check
  app.get('/api/health', (_req, res) => {
    const presence = computePresenceStats();
    res.json({
      status: 'ok',
      name: 'MarketBD.Net Enterprise API',
      activeConnections: chatSseClients.size,
      ...presence
    });
  });

  const gamesWsHub = attachGamesWebSocketServer();

  app.get('/api/games/health', (_req, res) => {
    res.json({
      success: true,
      transport: 'persistent_ws',
      wsPath: '/ws/games',
      activeRooms: gamesWsHub.getActiveRoomCount(),
    });
  });

  // Helper to locate a real non-empty APK binary on local storage
  const findLocalApkFile = (requestedName = 'MarketBD.apk'): string | null => {
    const cleanFilename = path.basename(requestedName || 'MarketBD.apk');
    const searchPaths = [
      path.join(process.cwd(), 'public', cleanFilename),
      path.join(process.cwd(), 'public', 'downloads', cleanFilename),
      path.join(process.cwd(), 'public', 'MarketBD.apk'),
      '/tmp/MarketBD.apk'
    ];
    for (const p of searchPaths) {
      try {
        const st = fs.statSync(p);
        if (st.isFile() && st.size > 0) return p;
      } catch {
        // Not found
      }
    }
    return null;
  };

  // Real-time APK availability check for Install modal & Admin panels
  app.get('/api/apk-status', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const localPath = findLocalApkFile('MarketBD.apk');
    const currentVersion = sharedSyncState.appRelease?.version || '2.5.0';

    if (localPath) {
      const stat = fs.statSync(localPath);
      return res.json({
        ok: true,
        available: true,
        source: 'local',
        downloadUrl: '/api/download/apk',
        fileName: 'MarketBD.apk',
        sizeBytes: stat.size,
        version: currentVersion
      });
    }

    const stateExternal = normalizeExternalApkUrl(sharedSyncState.appRelease?.apkDownloadUrl);
    if (stateExternal) {
      return res.json({
        ok: true,
        available: true,
        source: 'external',
        downloadUrl: '/api/download/apk',
        externalUrl: stateExternal,
        fileName: 'MarketBD.apk',
        sizeBytes: null,
        version: currentVersion
      });
    }

    const remoteExternal = await getConfiguredExternalApkUrl();
    if (remoteExternal) {
      return res.json({
        ok: true,
        available: true,
        source: 'external',
        downloadUrl: '/api/download/apk',
        externalUrl: remoteExternal,
        fileName: 'MarketBD.apk',
        sizeBytes: null,
        version: currentVersion
      });
    }

    const githubRelease = await getGitHubReleaseApkInfo();
    if (githubRelease) {
      return res.json({
        ok: true,
        available: true,
        source: 'github_release',
        downloadUrl: '/api/download/apk',
        externalUrl: githubRelease.url,
        fileName: githubRelease.fileName,
        sizeBytes: githubRelease.sizeBytes,
        version: currentVersion
      });
    }

    return res.json({
      ok: true,
      available: false,
      source: 'none',
      downloadUrl: null,
      fileName: 'MarketBD.apk',
      sizeBytes: null,
      version: currentVersion
    });
  });

  // Admin binary APK upload endpoint (writes real verified .apk to public/MarketBD.apk or /tmp/MarketBD.apk)
  app.post(
    '/api/upload-apk',
    express.raw({
      type: ['application/vnd.android.package-archive', 'application/octet-stream'],
      limit: '70mb'
    }),
    async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');

      if (!isAuthorizedAdminRequest(req)) {
        const hasCredential = Boolean(process.env.ADMIN_PASSWORD || sharedSyncState.adminPasswordHash);
        return res.status(401).json({
          ok: false,
          code: hasCredential ? 'ADMIN_AUTH_REQUIRED' : 'CLAIM_REQUIRED',
          message: hasCredential
            ? 'Admin verification required before uploading an APK.'
            : 'Please claim an admin passcode first to enable APK uploads.'
        });
      }

      const buf = Buffer.isBuffer(req.body) ? req.body : null;
      if (!buf || buf.length < 1024) {
        return res.status(400).json({
          ok: false,
          code: 'INVALID_APK_EMPTY',
          message: 'Uploaded file is empty or too small to be a valid Android APK.'
        });
      }

      // Every valid Android APK is a ZIP archive starting with magic bytes PK\x03\x04
      const isZipMagic = buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
      if (!isZipMagic) {
        return res.status(400).json({
          ok: false,
          code: 'INVALID_APK_SIGNATURE',
          message: 'The uploaded file is not a valid .apk archive (missing PK/ZIP signature).'
        });
      }

      const publicDir = path.join(process.cwd(), 'public');
      const primaryTarget = path.join(publicDir, 'MarketBD.apk');
      const fallbackTarget = '/tmp/MarketBD.apk';

      let savedPath = '';
      try {
        if (!fs.existsSync(publicDir)) {
          fs.mkdirSync(publicDir, { recursive: true });
        }
        const tempPath = path.join(publicDir, `.MarketBD.apk.${Date.now()}.tmp`);
        fs.writeFileSync(tempPath, buf);
        fs.renameSync(tempPath, primaryTarget);
        savedPath = primaryTarget;
      } catch {
        try {
          const tempFallback = `/tmp/.MarketBD.apk.${Date.now()}.tmp`;
          fs.writeFileSync(tempFallback, buf);
          fs.renameSync(tempFallback, fallbackTarget);
          savedPath = fallbackTarget;
        } catch (err: any) {
          return res.status(500).json({
            ok: false,
            code: 'APK_WRITE_FAILED',
            message: err?.message || 'Unable to store APK binary on server.'
          });
        }
      }

      const nextRelease = {
        ...(sharedSyncState.appRelease || {}),
        apkDownloadUrl: '/api/download/apk',
        apkFileSizeBytes: buf.length,
        apkUploadedAt: new Date().toISOString()
      };
      sharedSyncState.appRelease = nextRelease;
      sharedSyncState.app_release = nextRelease;
      sharedSyncState.updatedAt = new Date().toISOString();
      persistSyncState();

      if (serverDb) {
        setDoc(
          doc(serverDb, 'settings', 'app_release'),
          { value: sanitizeForFirestore(nextRelease), updatedAt: new Date().toISOString() },
          { merge: true }
        ).catch(() => {});
      }

      return res.status(200).json({
        ok: true,
        downloadUrl: '/api/download/apk',
        staticUrl: '/MarketBD.apk',
        fileName: 'MarketBD.apk',
        sizeBytes: buf.length,
        storageMode: savedPath === primaryTarget ? 'public' : 'tmp'
      });
    }
  );

  // Dedicated APK Download Endpoint: serves uploaded APK binary, or delegates to external / Firestore URL
  const sendApkBinary = async (req: express.Request, res: express.Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');

    const rawFile = (req.params as any)?.filename || 'MarketBD.apk';
    const cleanFilename = path.basename(rawFile);
    const downloadFilename = cleanFilename.endsWith('.apk') ? cleanFilename : `${cleanFilename}.apk`;

    const recordExpressApkDownload = (sourceTag: string) => {
      if (isProbeDownloadRequest(req)) return;
      const ua = String(req.headers?.['user-agent'] || '');
      const ipHint = String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
      recordAppDownload({
        platform: 'android',
        source: sourceTag,
        ua,
        dedupeKey: ipHint ? `${ipHint}|${ua.slice(0, 60)}` : undefined,
      });
      sharedSyncState.siteTrafficStats = exportTrafficStateForPersistence();
      persistSyncState();
    };

    const foundPath = findLocalApkFile(cleanFilename);
    if (foundPath) {
      const stat = fs.statSync(foundPath);
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
      if (req.method === 'HEAD') {
        return res.status(200).end();
      }
      recordExpressApkDownload('local_apk');
      return res.sendFile(foundPath);
    }

    const stateExternalUrl = normalizeExternalApkUrl(sharedSyncState.appRelease?.apkDownloadUrl);
    if (stateExternalUrl) {
      recordExpressApkDownload('external_redirect');
      res.setHeader('Cache-Control', 'no-store');
      return res.redirect(302, stateExternalUrl);
    }

    if (req.headers) {
      req.headers['x-skip-static-probe'] = '1';
    }
    await apkDownloadHandler(req, res);
    if (!isProbeDownloadRequest(req)) {
      sharedSyncState.siteTrafficStats = exportTrafficStateForPersistence();
      persistSyncState();
    }
  };

  app.all(['/api/download/apk', '/api/download/apk/:filename', '/MarketBD.apk', '/marketbd-release-v2.5.0.apk', '/downloads/:filename'], sendApkBinary);

  // Apple iOS / iPhone Configuration Profile (.mobileconfig) Download Endpoint
  app.all(['/api/download/ios', '/MarketBD.mobileconfig'], async (req, res) => {
    await iosDownloadHandler(req, res);
    if (!isProbeDownloadRequest(req)) {
      sharedSyncState.siteTrafficStats = exportTrafficStateForPersistence();
      persistSyncState();
    }
  });

  // Google Search Console HTML File Verification Endpoint
  app.get('/google:code.html', (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(`google-site-verification: google${req.params.code}.html`);
  });

  // Dynamic Sitemap XML Endpoint
  app.get(['/sitemap.xml', '/api/sitemap'], (_req, res) => {
    const SITE_URL = 'https://marketbd.net';
    const today = new Date().toISOString().split('T')[0];

    // Popular marketplace categories (MarketBD 16)
    const categories = [
      'vehicles', 'property', 'mobiles', 'electronics', 'home_furniture',
      'fashion', 'health_beauty', 'services', 'repair_construction', 'business_equipment',
      'books_sports', 'baby_kids', 'agriculture', 'animal_pets', 'jobs',
      'business_industry'
    ];

    // Core static policy & contact pages
    const staticPages = [
      { path: '/about', priority: '0.8', changefreq: 'monthly' },
      { path: '/contact', priority: '0.8', changefreq: 'monthly' },
      { path: '/privacy', priority: '0.7', changefreq: 'monthly' },
      { path: '/terms', priority: '0.7', changefreq: 'monthly' },
      { path: '/help', priority: '0.7', changefreq: 'monthly' }
    ];

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n`;
    xml += `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n\n`;

    // 1. Homepage
    xml += `  <url>\n`;
    xml += `    <loc>${SITE_URL}/</loc>\n`;
    xml += `    <lastmod>${today}</lastmod>\n`;
    xml += `    <changefreq>always</changefreq>\n`;
    xml += `    <priority>1.0</priority>\n`;
    xml += `    <image:image>\n`;
    xml += `      <image:loc>${SITE_URL}/marketbd-og-banner.jpg</image:loc>\n`;
    xml += `      <image:title>MarketBD.Net Official Marketplace</image:title>\n`;
    xml += `    </image:image>\n`;
    xml += `  </url>\n\n`;

    // 2. Core Static Pages
    staticPages.forEach(p => {
      xml += `  <url>\n`;
      xml += `    <loc>${SITE_URL}${p.path}</loc>\n`;
      xml += `    <lastmod>${today}</lastmod>\n`;
      xml += `    <changefreq>${p.changefreq}</changefreq>\n`;
      xml += `    <priority>${p.priority}</priority>\n`;
      xml += `  </url>\n`;
    });
    xml += `\n`;

    // 3. Categories
    categories.forEach(cat => {
      xml += `  <url>\n`;
      xml += `    <loc>${SITE_URL}/category/${cat}</loc>\n`;
      xml += `    <lastmod>${today}</lastmod>\n`;
      xml += `    <changefreq>daily</changefreq>\n`;
      xml += `    <priority>0.8</priority>\n`;
      xml += `  </url>\n`;
    });
    xml += `\n`;

    // 4. Products Catalog
    const allProducts = (sharedSyncState.products && sharedSyncState.products.length > 0)
      ? sharedSyncState.products
      : initialAuthoritativeProducts;

    allProducts.forEach((p: any) => {
      if (!p || !p.id) return;
      const cleanSlug = p.slug || p.id;
      const candidateImgs = Array.isArray(p.images) ? p.images : [];
      const firstValidIdx = candidateImgs.findIndex((u: unknown) => typeof u === 'string' && u.trim() !== '');
      const rawImgUrl = firstValidIdx >= 0 ? candidateImgs[firstValidIdx].trim() : (typeof p.image === 'string' ? p.image.trim() : '');
      const imgUrl =
        typeof rawImgUrl === 'string' && rawImgUrl.startsWith('data:image/')
          ? `${SITE_URL}/api/products?mediaId=${encodeURIComponent(p.id)}&mediaIdx=${firstValidIdx >= 0 ? firstValidIdx : 0}`
          : rawImgUrl;
      xml += `  <url>\n`;
      xml += `    <loc>${SITE_URL}/ad/${cleanSlug}</loc>\n`;
      xml += `    <lastmod>${today}</lastmod>\n`;
      xml += `    <changefreq>weekly</changefreq>\n`;
      xml += `    <priority>0.9</priority>\n`;
      if (imgUrl) {
        xml += `    <image:image>\n`;
        xml += `      <image:loc>${imgUrl.replace(/&/g, '&amp;')}</image:loc>\n`;
        xml += `      <image:title>${(p.title || 'MarketBD Ad').replace(/&/g, '&amp;')}</image:title>\n`;
        xml += `    </image:image>\n`;
      }
      xml += `  </url>\n`;
    });

    xml += `</urlset>`;

    res.header('Content-Type', 'application/xml; charset=utf-8');
    res.header('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  });

  // Dynamic Robots.txt Endpoint
  app.get('/robots.txt', (_req, res) => {
    const robotsTxt = `User-agent: Googlebot-Image
Allow: /

User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/

Sitemap: https://marketbd.net/sitemap.xml`;

    res.header('Content-Type', 'text/plain; charset=utf-8');
    res.header('Cache-Control', 'public, max-age=86400');
    res.send(robotsTxt);
  });

  const noCacheHeaders = (res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
    res.removeHeader('ETag');
  };

  // Helper to serve SEO pre-rendered HTML
  const servePreRenderedHtml = (reqUrl: string, baseHtml: string, res: express.Response) => {
    noCacheHeaders(res);
    try {
      const currentProducts = (sharedSyncState.products && sharedSyncState.products.length > 0)
        ? sharedSyncState.products
        : initialAuthoritativeProducts;
      const metadata = getPageMetadata(reqUrl, currentProducts);
      const enrichedHtml = injectSeoIntoHtml(baseHtml, metadata);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(enrichedHtml);
    } catch (e) {
      console.error('Error during SEO HTML injection:', e);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(baseHtml);
    }
  };

  const STATIC_FILE_EXT_REGEX = /\.(?:js|mjs|cjs|css|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|eot|otf|json|xml|txt|webmanifest|apk|mobileconfig|aab|zip|mp3|mp4|webm|wav|pdf|tsx?|jsx?)(?:\?.*)?$/i;

  // Vite middleware for development vs static serve for production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });

    // Handle HTML page requests with SSR SEO injection in dev
    app.use(async (req, res, next) => {
      const url = req.originalUrl || req.url;
      const pathnameOnly = url.split('?')[0];
      const isHtmlRoute = (req.method === 'GET' || req.method === 'HEAD') &&
        (req.headers.accept?.includes('text/html') || !STATIC_FILE_EXT_REGEX.test(pathnameOnly)) &&
        !pathnameOnly.startsWith('/api') &&
        !pathnameOnly.startsWith('/@') &&
        !pathnameOnly.startsWith('/src') &&
        !pathnameOnly.startsWith('/node_modules');

      if (isHtmlRoute) {
        try {
          const templatePath = path.join(process.cwd(), 'index.html');
          let template = fs.readFileSync(templatePath, 'utf-8');
          template = await vite.transformIndexHtml(url, template);
          return servePreRenderedHtml(url, template, res);
        } catch (e) {
          return next(e);
        }
      }
      next();
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');

    // Immutable caching for hashed Vite JS/CSS assets (1 year)
    app.use('/assets', express.static(path.join(distPath, 'assets'), {
      maxAge: '1y',
      immutable: true,
    }));

    // Static assets with revalidation
    app.use(express.static(distPath, {
      etag: false,
      lastModified: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html') || filePath.endsWith('.json') || filePath.endsWith('sw.js')) {
          noCacheHeaders(res);
        } else if (!filePath.includes('/assets/')) {
          res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
        }
      },
    }));

    // Pre-rendered HTML for root and SPA routes
    app.get('*', (req, res, next) => {
      const url = req.originalUrl || req.url;
      const pathnameOnly = url.split('?')[0];
      if (pathnameOnly.startsWith('/api') || pathnameOnly.startsWith('/assets') || STATIC_FILE_EXT_REGEX.test(pathnameOnly)) {
        return next();
      }
      const distIndex = path.join(distPath, 'index.html');
      try {
        const rawHtml = fs.readFileSync(distIndex, 'utf-8');
        servePreRenderedHtml(url, rawHtml, res);
      } catch (err) {
        res.sendFile(distIndex);
      }
    });
  }

  const httpServer = http.createServer(app);

  // Real-time WebRTC Audio Call Signaling Server (/ws/call)
  interface CallSignalingClient {
    clientId: string;
    ws: WebSocket;
    userId: string;
    name: string;
    email: string;
    phoneDigits: string;
    role: string;
    isAlive: boolean;
  }

  interface ActiveCallSession {
    callId: string;
    callerClientId: string;
    calleeClientIds: Set<string>;
    answeredClientId: string | null;
    threadId?: string;
    createdAt: number;
  }

  const callClients = new Map<string, CallSignalingClient>();
  const activeCallSessions = new Map<string, ActiveCallSession>();
  const wssCall = new WebSocketServer({ noServer: true });

  const sendWsJson = (ws: WebSocket | undefined, payload: Record<string, any>) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore send errors on closing sockets
    }
  };

  const findMatchingCallClients = (
    targets: { targetUserId?: string; targetEmail?: string; targetPhone?: string },
    excludeClientId: string
  ): CallSignalingClient[] => {
    const tId = String(targets.targetUserId || '').trim();
    const tEmail = String(targets.targetEmail || '').trim().toLowerCase();
    const tPhone = normPhoneDigits(targets.targetPhone || '');
    const isAdminTarget = tId === 'admin-master';

    const matches: CallSignalingClient[] = [];
    for (const client of callClients.values()) {
      if (client.clientId === excludeClientId) continue;
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      const idMatch = Boolean(tId && client.userId && client.userId === tId);
      const emailMatch = Boolean(tEmail && client.email && client.email === tEmail);
      const phoneMatch = Boolean(tPhone.length >= 9 && client.phoneDigits && client.phoneDigits === tPhone);
      const adminMatch = Boolean(isAdminTarget && (client.role === 'admin' || client.userId === 'admin-master'));

      if (idMatch || emailMatch || phoneMatch || adminMatch) {
        matches.push(client);
      }
    }
    return matches;
  };

  wssCall.on('connection', (ws) => {
    const clientId = `call-cli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const client: CallSignalingClient = {
      clientId,
      ws,
      userId: '',
      name: '',
      email: '',
      phoneDigits: '',
      role: 'buyer',
      isAlive: true,
    };
    callClients.set(clientId, client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (rawData) => {
      let msg: any = null;
      try {
        msg = JSON.parse(String(rawData || ''));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      const type = String(msg.type || '');

      if (type === 'call:register') {
        client.userId = String(msg.userId || '').trim();
        client.name = String(msg.name || '').trim().slice(0, 100);
        client.email = String(msg.email || '').trim().toLowerCase();
        client.phoneDigits = normPhoneDigits(String(msg.phone || ''));
        client.role = String(msg.role || 'buyer').trim().toLowerCase();
        sendWsJson(ws, { type: 'call:registered', clientId });
        return;
      }

      if (type === 'call:offer') {
        const callId = String(msg.callId || `call-${Date.now()}`);
        const matches = findMatchingCallClients(
          {
            targetUserId: msg.targetUserId,
            targetEmail: msg.targetEmail,
            targetPhone: msg.targetPhone,
          },
          clientId
        );

        if (matches.length === 0) {
          sendWsJson(ws, {
            type: 'call:callee-offline',
            callId,
            reason: 'offline',
          });
          return;
        }

        const callType = msg.callType === 'video' ? 'video' : 'audio';
        const session: ActiveCallSession = {
          callId,
          callerClientId: clientId,
          calleeClientIds: new Set(matches.map(m => m.clientId)),
          answeredClientId: null,
          threadId: msg.threadId,
          createdAt: Date.now(),
        };
        activeCallSessions.set(callId, session);

        for (const peer of matches) {
          sendWsJson(peer.ws, {
            type: 'call:incoming',
            callId,
            callType,
            threadId: msg.threadId,
            productId: msg.productId,
            productTitle: msg.productTitle,
            productImage: msg.productImage,
            sdp: msg.sdp,
            from: {
              userId: client.userId || msg.fromUserId || '',
              name: client.name || msg.fromName || 'MarketBD User',
              email: client.email || msg.fromEmail || '',
              phone: msg.fromPhone || '',
            },
          });
        }

        sendWsJson(ws, {
          type: 'call:ringing',
          callId,
          callType,
          peerCount: matches.length,
        });
        return;
      }

      if (type === 'call:answer') {
        const callId = String(msg.callId || '');
        const session = activeCallSessions.get(callId);
        if (!session) return;

        session.answeredClientId = clientId;
        const caller = callClients.get(session.callerClientId);
        sendWsJson(caller?.ws, {
          type: 'call:answered',
          callId,
          sdp: msg.sdp,
        });

        // Notify any other signed-in devices of callee that call was picked up
        for (const otherId of session.calleeClientIds) {
          if (otherId !== clientId) {
            sendWsJson(callClients.get(otherId)?.ws, {
              type: 'call:handled-elsewhere',
              callId,
            });
          }
        }
        return;
      }

      if (type === 'call:ice') {
        const callId = String(msg.callId || '');
        const session = activeCallSessions.get(callId);
        if (!session || !msg.candidate) return;

        if (clientId === session.callerClientId) {
          if (session.answeredClientId) {
            sendWsJson(callClients.get(session.answeredClientId)?.ws, {
              type: 'call:ice',
              callId,
              candidate: msg.candidate,
            });
          } else {
            for (const calleeId of session.calleeClientIds) {
              sendWsJson(callClients.get(calleeId)?.ws, {
                type: 'call:ice',
                callId,
                candidate: msg.candidate,
              });
            }
          }
        } else {
          sendWsJson(callClients.get(session.callerClientId)?.ws, {
            type: 'call:ice',
            callId,
            candidate: msg.candidate,
          });
        }
        return;
      }

      if (type === 'call:reject') {
        const callId = String(msg.callId || '');
        const session = activeCallSessions.get(callId);
        if (!session) return;

        session.calleeClientIds.delete(clientId);
        if (session.calleeClientIds.size === 0 && !session.answeredClientId) {
          sendWsJson(callClients.get(session.callerClientId)?.ws, {
            type: 'call:rejected',
            callId,
            reason: msg.reason || 'declined',
          });
          activeCallSessions.delete(callId);
        }
        return;
      }

      if (type === 'call:hangup') {
        const callId = String(msg.callId || '');
        const session = activeCallSessions.get(callId);
        if (!session) return;

        if (clientId === session.callerClientId) {
          for (const calleeId of session.calleeClientIds) {
            sendWsJson(callClients.get(calleeId)?.ws, {
              type: 'call:ended',
              callId,
              reason: msg.reason || 'hangup',
            });
          }
        } else {
          sendWsJson(callClients.get(session.callerClientId)?.ws, {
            type: 'call:ended',
            callId,
            reason: msg.reason || 'hangup',
          });
        }
        activeCallSessions.delete(callId);
      }
    });

    ws.on('close', () => {
      callClients.delete(clientId);
      for (const [callId, session] of activeCallSessions.entries()) {
        if (session.callerClientId === clientId) {
          for (const calleeId of session.calleeClientIds) {
            sendWsJson(callClients.get(calleeId)?.ws, {
              type: 'call:ended',
              callId,
              reason: 'caller_disconnected',
            });
          }
          activeCallSessions.delete(callId);
        } else if (session.calleeClientIds.has(clientId)) {
          session.calleeClientIds.delete(clientId);
          if (session.answeredClientId === clientId || session.calleeClientIds.size === 0) {
            sendWsJson(callClients.get(session.callerClientId)?.ws, {
              type: 'call:ended',
              callId,
              reason: 'peer_disconnected',
            });
            activeCallSessions.delete(callId);
          }
        }
      }
    });
  });

  const callHeartbeat = setInterval(() => {
    for (const [cid, client] of callClients.entries()) {
      if (!client.isAlive) {
        try {
          client.ws.terminate();
        } catch {}
        callClients.delete(cid);
        continue;
      }
      client.isAlive = false;
      try {
        client.ws.ping();
      } catch {}
    }
  }, 25000);

  wssCall.on('close', () => clearInterval(callHeartbeat));

  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = String(request.url || '');
    if (reqUrl.startsWith('/ws/call')) {
      wssCall.handleUpgrade(request, socket, head, (ws) => {
        wssCall.emit('connection', ws, request);
      });
    } else if (reqUrl.startsWith('/ws/games')) {
      gamesWsHub.handleUpgrade(request, socket, head);
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Market BD server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
