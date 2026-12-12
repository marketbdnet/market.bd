import { storage } from '../utils/storage';
import { app, auth, db, doc, safeFirestoreSetDoc } from '../lib/firebase';

/**
 * Web & Android FCM Push Notification Engine Service
 * - Real Firebase Cloud Messaging (firebase/messaging) when VAPID key is configured
 * - Real-time SSE + ServiceWorker / Native Android WebView bridge fallback
 * - Strictly zero SMS spending for general push notifications
 */

export type PushEventCategory =
  | 'ad_live'
  | 'ad_rejected'
  | 'new_message'
  | 'payment_status'
  | 'ad_sold'
  | 'ad_expired'
  | 'account_security'
  | 'admin_announcement';

export interface PushNotificationPayload {
  title: string;
  body: string;
  icon?: string;
  url?: string;
  category?: PushEventCategory;
  entityId?: string;
  dedupKey?: string;
}

export interface ParsedNotificationRoute {
  tab:
    | 'product-details'
    | 'chat'
    | 'dashboard'
    | 'search'
    | 'games'
    | 'about'
    | 'privacy'
    | 'terms'
    | 'help'
    | 'post-ad'
    | 'compare'
    | 'admin'
    | 'home';
  productId?: string;
  threadId?: string;
  category?: string;
  query?: string;
  dashboardSubTab?: 'ads' | 'payments' | 'notifications' | 'profile';
}

export function parseNotificationRoute(rawUrl?: string | null): ParsedNotificationRoute {
  const cleaned = String(rawUrl || '')
    .trim()
    .replace(/^https?:\/\/[^/#]+/i, '')
    .replace(/^\/+/, '')
    .replace(/^#/, '')
    .replace(/^\/+/, '');

  const [pathOnly, queryOnly = ''] = cleaned.split('?');
  const pathLower = pathOnly.toLowerCase().replace(/\/+$/, '');

  if (!pathLower || pathLower === 'home') {
    return { tab: 'home' };
  }
  if (pathLower === 'admin' || pathLower === 'adminlogin') {
    return { tab: 'admin' };
  }
  if (pathLower.startsWith('product/')) {
    const productId = decodeURIComponent(pathOnly.slice('product/'.length).split('/')[0] || '').trim();
    return productId ? { tab: 'product-details', productId } : { tab: 'home' };
  }
  if (pathLower.startsWith('ad/')) {
    const productId = decodeURIComponent(pathOnly.slice('ad/'.length).split('/')[0] || '').trim();
    return productId ? { tab: 'product-details', productId } : { tab: 'home' };
  }
  if (pathLower.startsWith('category/')) {
    const category = decodeURIComponent(pathOnly.slice('category/'.length).split('/')[0] || '').trim();
    return { tab: 'search', category: category === 'all' ? '' : category };
  }
  if (pathLower === 'all-ads' || pathLower === 'search' || pathLower === 'ads') {
    const params = new URLSearchParams(queryOnly);
    return {
      tab: 'search',
      ...(params.get('category') ? { category: params.get('category') || '' } : {}),
      ...(params.get('q') ? { query: params.get('q') || '' } : {}),
    };
  }
  if (pathLower === 'games' || pathLower.startsWith('games/')) {
    return { tab: 'games' };
  }
  if (pathLower === 'post-ad') return { tab: 'post-ad' };
  if (pathLower === 'compare') return { tab: 'compare' };
  if (pathLower === 'about' || pathLower === 'contact') return { tab: 'about' };
  if (pathLower === 'privacy' || pathLower === 'privacy-policy') return { tab: 'privacy' };
  if (pathLower === 'terms' || pathLower === 'terms-of-service') return { tab: 'terms' };
  if (pathLower === 'help') return { tab: 'help' };
  if (pathLower.startsWith('chat/')) {
    const threadId = decodeURIComponent(pathOnly.slice('chat/'.length).split('/')[0] || '').trim();
    return { tab: 'chat', threadId: threadId || undefined };
  }
  if (pathLower === 'chat') {
    return { tab: 'chat' };
  }
  if (pathLower.startsWith('dashboard/payments')) {
    return { tab: 'dashboard', dashboardSubTab: 'payments' };
  }
  if (pathLower.startsWith('dashboard/ads')) {
    return { tab: 'dashboard', dashboardSubTab: 'ads' };
  }
  if (pathLower.startsWith('dashboard/security')) {
    return { tab: 'dashboard', dashboardSubTab: 'profile' };
  }
  if (pathLower.startsWith('dashboard/notifications')) {
    return { tab: 'dashboard', dashboardSubTab: 'notifications' };
  }
  if (pathLower.startsWith('dashboard')) {
    return { tab: 'dashboard', dashboardSubTab: 'notifications' };
  }
  return { tab: 'home' };
}

// Auto-register ServiceWorkers in production for app-shell caching & FCM background push;
// in Vite dev mode, unregister stale SWs so pre-bundled React chunks never go out of sync.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const isDevRuntime = Boolean((import.meta as any).env?.DEV);
  const setupSw = () => {
    if (isDevRuntime) {
      navigator.serviceWorker.getRegistrations?.().then((regs) => {
        regs.forEach((reg) => {
          reg.unregister().catch(() => {});
        });
      }).catch(() => {});
      return;
    }
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
    navigator.serviceWorker
      .register('/firebase-messaging-sw.js', { scope: '/firebase-cloud-messaging-push-scope', updateViaCache: 'none' })
      .catch(() => {});
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupSw, { once: true });
  } else {
    setupSw();
  }
}

function getAndroidBridge(): any | null {
  if (typeof window === 'undefined') return null;
  return (window as any).MarketBDPush || null;
}

export function isAndroidPushBridgeAvailable(): boolean {
  return Boolean(getAndroidBridge());
}

/**
 * Request Browser Push Notification Permission
 */
export async function requestWebPushPermission(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (getAndroidBridge()) return true;
  if (!('Notification' in window)) return false;

  if (Notification.permission === 'granted') {
    return true;
  }

  if (Notification.permission !== 'denied') {
    try {
      const permission = await Notification.requestPermission();
      return permission === 'granted';
    } catch {
      return false;
    }
  }

  return false;
}

const recentLocalShownMap = new Map<string, number>();

/**
 * Trigger Real Browser Desktop / Mobile / Android WebView Push Notification
 */
export async function sendLocalBrowserPushNotification(payload: PushNotificationPayload): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const dedupKey = payload.dedupKey || `${payload.category || 'gen'}:${payload.title}:${payload.body}`;
  const lastShown = recentLocalShownMap.get(dedupKey) || 0;
  if (Date.now() - lastShown < 45_000) {
    return false;
  }
  recentLocalShownMap.set(dedupKey, Date.now());
  if (recentLocalShownMap.size > 150) {
    const firstKey = recentLocalShownMap.keys().next().value;
    if (firstKey) recentLocalShownMap.delete(firstKey);
  }

  // 1. Dispatch In-App Banner Event safely on next tick
  setTimeout(() => {
    window.dispatchEvent(
      new CustomEvent('marketbd:in_app_notification', {
        detail: payload
      })
    );
  }, 0);

  // 2. Native Android WebView bridge notification when running inside APK
  const androidBridge = getAndroidBridge();
  if (androidBridge && typeof androidBridge.showLocalNotification === 'function') {
    try {
      androidBridge.showLocalNotification(
        payload.title,
        payload.body,
        payload.url || '#/home',
        dedupKey
      );
      return true;
    } catch {
      // Fall through to Web APIs
    }
  }

  // 3. Hardware vibration on mobile browsers
  if ('vibrate' in navigator) {
    try {
      navigator.vibrate([180, 90, 180]);
    } catch {}
  }

  // 4. ServiceWorker notification for Chrome Mobile / PWA
  if ('serviceWorker' in navigator && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200))
      ]);
      if (reg && typeof (reg as any).showNotification === 'function') {
        await (reg as any).showNotification(payload.title, {
          body: payload.body,
          icon: payload.icon || '/favicon-192x192.png',
          badge: '/favicon-96x96.png',
          tag: dedupKey,
          vibrate: [180, 90, 180],
          data: { url: payload.url || '#/home', route: payload.url || '#/home' }
        });
        return true;
      }
    } catch {
      // Fall back to window.Notification
    }
  }

  // 5. Desktop Browser Notification fallback
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const notification = new Notification(payload.title, {
        body: payload.body,
        icon: payload.icon || '/favicon-192x192.png',
        badge: '/favicon-96x96.png',
        tag: dedupKey,
        data: { url: payload.url || '#/home' }
      });
      notification.onclick = () => {
        window.focus();
        if (payload.url) {
          window.dispatchEvent(new CustomEvent('marketbd:navigate_notification', { detail: { url: payload.url } }));
        }
        notification.close();
      };
      return true;
    } catch {
      // Ignore browser restriction
    }
  }

  return false;
}

/**
 * Synchronous cached device identifier / token getter
 */
export function registerFcmDeviceToken(): string {
  const androidBridge = getAndroidBridge();
  if (androidBridge && typeof androidBridge.getPushToken === 'function') {
    try {
      const nativeTok = String(androidBridge.getPushToken() || '').trim();
      if (nativeTok) {
        storage.setItem('marketbd_fcm_token', nativeTok);
        return nativeTok;
      }
    } catch {}
  }

  let token = storage.getItem('marketbd_fcm_token');
  if (!token) {
    token = `sse_${Math.random().toString(36).substring(2, 10)}_${Date.now()}`;
    storage.setItem('marketbd_fcm_token', token);
  }
  return token;
}

function makeFirestoreSafeTokenId(token: string): string {
  const cleaned = String(token || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 110);
  return cleaned ? `tok_${cleaned}` : `tok_${Date.now()}`;
}

async function resolvePublicVapidKey(): Promise<string> {
  const envKey = String((import.meta as any).env?.VITE_FIREBASE_VAPID_KEY || '').trim();
  if (envKey) return envKey;
  try {
    const res = await fetch('/api/push?action=get_config', { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json?.vapidPublicKey) return String(json.vapidPublicKey).trim();
    }
  } catch {}
  return '';
}

/**
 * Obtain real FCM Web/Android token when configured, register with /api/push & Firestore fcm_tokens
 */
export async function registerAndSyncDeviceToken(user: {
  id: string;
  phone?: string;
  email?: string;
  role?: string;
}): Promise<{ token: string; platform: 'web' | 'android'; isRealFcm: boolean }> {
  if (typeof window === 'undefined' || !user?.id) {
    return { token: '', platform: 'web', isRealFcm: false };
  }

  const androidBridge = getAndroidBridge();
  let platform: 'web' | 'android' = androidBridge ? 'android' : 'web';
  let token = registerFcmDeviceToken();
  let isRealFcm = !token.startsWith('sse_') && !token.startsWith('fcm_token_mktbd_');

  if (androidBridge) {
    try {
      androidBridge.syncUserSession?.(
        user.id,
        user.phone || '',
        user.email || '',
        user.role || 'buyer'
      );
      const nativeTok = String(androidBridge.getPushToken?.() || '').trim();
      if (nativeTok) {
        token = nativeTok;
        isRealFcm = !nativeTok.startsWith('sse_');
        storage.setItem('marketbd_fcm_token', token);
      }
    } catch {}
  } else if (
    !Boolean((import.meta as any).env?.DEV) &&
    'Notification' in window &&
    Notification.permission === 'granted' &&
    'serviceWorker' in navigator
  ) {
    try {
      const vapidKey = await resolvePublicVapidKey();
      if (vapidKey) {
        const messagingMod = await import('firebase/messaging');
        const supported = await messagingMod.isSupported().catch(() => false);
        if (supported) {
          const swReg = await navigator.serviceWorker
            .register('/firebase-messaging-sw.js', {
              scope: '/firebase-cloud-messaging-push-scope',
              updateViaCache: 'none'
            })
            .catch(() => null);
          const messaging = messagingMod.getMessaging(app);
          const webFcmToken = await messagingMod.getToken(messaging, {
            vapidKey,
            ...(swReg ? { serviceWorkerRegistration: swReg } : {})
          });
          if (webFcmToken) {
            token = webFcmToken;
            isRealFcm = true;
            storage.setItem('marketbd_fcm_token', webFcmToken);
          }
        }
      }
    } catch {
      // VAPID / browser push unsupported — SSE + Firestore real-time stays active
    }
  }

  // Register device token on /api/push backend
  try {
    await fetch('/api/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-id': user.id
      },
      body: JSON.stringify({
        action: 'register_token',
        token,
        userId: user.id,
        platform,
        phone: user.phone || '',
        email: user.email || '',
        role: user.role || 'buyer',
        deviceName: typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 110) : platform,
        permissionsGranted: platform === 'android' || (typeof Notification !== 'undefined' && Notification.permission === 'granted')
      })
    });
  } catch {}

  // Also persist token record in Firestore /fcm_tokens/{docId} when authenticated with Firebase Auth
  if (auth.currentUser && auth.currentUser.uid === user.id && token && token.length <= 512) {
    const docId = makeFirestoreSafeTokenId(token);
    safeFirestoreSetDoc(
      doc(db, 'fcm_tokens', docId),
      {
        token: token.slice(0, 512),
        userId: user.id.slice(0, 128),
        platform,
        deviceName: typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 120) : platform,
        phone: String(user.phone || '').slice(0, 30),
        email: String(user.email || '').slice(0, 150),
        isActive: true,
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    ).catch(() => {});
  }

  return { token, platform, isRealFcm };
}

/**
 * Subscribe to real-time push stream (/api/push?action=stream), Firebase foreground onMessage, and SW navigation
 */
export function connectPushStream(
  userId: string,
  onIncomingPush: (notif: {
    id: string;
    category: PushEventCategory;
    title: string;
    body: string;
    route: string;
    entityId?: string;
    createdAt?: string;
  }) => void
): () => void {
  if (typeof window === 'undefined' || !userId) return () => {};

  let es: EventSource | null = null;
  let closed = false;
  let unsubFcmForeground: (() => void) | null = null;

  const connect = () => {
    if (closed || typeof EventSource === 'undefined') return;
    try {
      es = new EventSource(`/api/push?action=stream&userId=${encodeURIComponent(userId)}`);
      es.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data);
          if (data?.type === 'push:notification' && data.notification) {
            onIncomingPush(data.notification);
          }
        } catch {}
      };
      es.onerror = () => {
        if (es) {
          es.close();
          es = null;
        }
        if (!closed) {
          setTimeout(connect, 8000);
        }
      };
    } catch {}
  };
  connect();

  // Foreground Firebase Messaging listener when supported
  if (!Boolean((import.meta as any).env?.DEV) && 'Notification' in window && Notification.permission === 'granted') {
    import('firebase/messaging')
      .then(async (messagingMod) => {
        if (closed) return;
        const supported = await messagingMod.isSupported().catch(() => false);
        if (!supported || closed) return;
        const messaging = messagingMod.getMessaging(app);
        unsubFcmForeground = messagingMod.onMessage(messaging, (payload) => {
          const data = (payload?.data || {}) as Record<string, string>;
          const notif = payload?.notification || {};
          onIncomingPush({
            id: data.notificationId || `fcm_${Date.now()}`,
            category: (data.category as PushEventCategory) || 'admin_announcement',
            title: notif.title || data.title || 'MarketBD.Net',
            body: notif.body || data.body || '',
            route: data.route || data.url || '#/home',
            entityId: data.entityId || '',
            createdAt: new Date().toISOString()
          });
        });
      })
      .catch(() => {});
  }

  return () => {
    closed = true;
    if (es) es.close();
    if (unsubFcmForeground) unsubFcmForeground();
  };
}

const dispatchedDedupCache = new Map<string, number>();

/**
 * Dispatch a targeted FREE FCM/Push event via /api/push (Zero SMS cost, strict dedup)
 */
export async function dispatchFreePushEvent(params: {
  category: PushEventCategory;
  targetUserId?: string;
  targetPhone?: string;
  targetEmail?: string;
  broadcast?: boolean;
  title: string;
  body: string;
  route?: string;
  entityId?: string;
  dedupKey?: string;
  headers?: Record<string, string>;
}): Promise<{ ok: boolean; deduplicated?: boolean }> {
  if (!params.title || !params.body) return { ok: false };
  if (params.dedupKey) {
    const prev = dispatchedDedupCache.get(params.dedupKey) || 0;
    if (Date.now() - prev < 60_000) {
      return { ok: true, deduplicated: true };
    }
    dispatchedDedupCache.set(params.dedupKey, Date.now());
  }

  try {
    const res = await fetch('/api/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(params.headers || {})
      },
      body: JSON.stringify({
        action: 'send',
        category: params.category,
        targetUserId: params.targetUserId,
        targetPhone: params.targetPhone,
        targetEmail: params.targetEmail,
        broadcast: Boolean(params.broadcast),
        title: params.title,
        body: params.body,
        route: params.route || '#/home',
        entityId: params.entityId,
        dedupKey: params.dedupKey
      })
    });
    const json = await res.json().catch(() => ({}));
    return { ok: Boolean(json?.ok), deduplicated: Boolean(json?.deduplicated) };
  } catch {
    return { ok: false };
  }
}
