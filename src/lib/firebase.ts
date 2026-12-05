import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
  sendPasswordResetEmail,
  setPersistence,
  browserLocalPersistence,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  GoogleAuthProvider,
  FacebookAuthProvider,
  signInWithPopup,
  User as FirebaseUser
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  setDoc,
  updateDoc,
  getDoc,
  getDocFromServer,
  doc,
  deleteDoc,
  collection,
  onSnapshot,
  query,
  where,
  getDocs,
  DocumentReference,
  SetOptions,
  setLogLevel
} from 'firebase/firestore';
import {
  getStorage,
  ref as storageRef,
  uploadBytesResumable,
  getDownloadURL
} from 'firebase/storage';
import firebaseConfigData from '../../firebase-applet-config.json';

// Configure Firestore log level to suppress benign internal stream cancellation notices
try {
  setLogLevel('error');
} catch {
  // Ignore if already configured or running in non-browser context
}

const firebaseConfig = {
  apiKey: firebaseConfigData.apiKey,
  authDomain: firebaseConfigData.authDomain,
  projectId: firebaseConfigData.projectId,
  storageBucket: firebaseConfigData.storageBucket,
  messagingSenderId: firebaseConfigData.messagingSenderId,
  appId: firebaseConfigData.appId
};

// Initialize Firebase App
export const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);
export const firebaseStorage = getStorage(app);

// Explicitly ensure robust browser local persistence across refreshes
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('[Firebase Auth] Persistence initialization notice:', err);
});

// Auto-detect long polling prevents 2-4 minute WebChannel hangs on flaky mobile carrier NATs & Android WebView
let firestoreInstance;
try {
  firestoreInstance = initializeFirestore(
    app,
    { experimentalAutoDetectLongPolling: true },
    firebaseConfigData.firestoreDatabaseId || undefined
  );
} catch {
  firestoreInstance = getFirestore(app, firebaseConfigData.firestoreDatabaseId || undefined);
}
export const db = firestoreInstance;

// Circuit breaker for Firestore free tier quota exhaustion
let firestoreQuotaExceededUntil = 0;

export function isFirestoreQuotaExceeded(): boolean {
  return Date.now() < firestoreQuotaExceededUntil;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof window === 'undefined') return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
if (typeof window !== 'undefined') {
  setTimeout(() => {
    testConnection();
  }, 1500);
}

// Recursively remove any undefined properties so Firestore never throws unsupported field value errors
export function sanitizeFirestoreData<T = any>(obj: T): T {
  if (obj === undefined) {
    return null as any;
  }
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (obj instanceof Date) {
    return obj.toISOString() as any;
  }
  if (Array.isArray(obj)) {
    return obj
      .filter(item => item !== undefined)
      .map(item => sanitizeFirestoreData(item)) as any;
  }
  const clean: Record<string, any> = {};
  for (const key of Object.keys(obj as any)) {
    const val = (obj as any)[key];
    if (val !== undefined) {
      clean[key] = sanitizeFirestoreData(val);
    }
  }
  return clean as T;
}

export const FIREBASE_ADMIN_EMAILS: readonly string[] = [
  'admin@marketbd.net',
  'official.marketbd@gmail.com',
  'official.marketsbd@gmail.com',
  'graphicsdesign23@gmail.com',
];

export const ADMIN_SUPPORT_PHONE = '01634025151';

export function isAuthorizedAdminEmail(email?: string | null): boolean {
  const cleaned = String(email || '').trim().toLowerCase();
  return Boolean(cleaned && FIREBASE_ADMIN_EMAILS.includes(cleaned));
}

export function isValidFirestoreDocId(id?: string | null): id is string {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function makeSafeFirestoreId(raw?: string | null, fallbackPrefix = 'doc'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  if (cleaned && /^[a-zA-Z0-9_-]+$/.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}`;
}

export function isFirebaseAdminUser(user: FirebaseUser | null | undefined = auth.currentUser): boolean {
  if (!user) return false;
  if (user.emailVerified !== true) return false;
  return isAuthorizedAdminEmail(user.email);
}

export function canWriteUserDocToFirestore(
  userId?: string | null,
  fbUser: FirebaseUser | null | undefined = auth.currentUser
): boolean {
  if (!fbUser || !isValidFirestoreDocId(userId)) return false;
  return fbUser.uid === userId || isFirebaseAdminUser(fbUser);
}

export function canWriteProductToFirestore(
  productId?: string | null,
  sellerId?: string | null,
  sellerObjId?: string | null,
  fbUser: FirebaseUser | null | undefined = auth.currentUser
): boolean {
  if (!fbUser || !isValidFirestoreDocId(productId)) return false;
  if (isFirebaseAdminUser(fbUser)) return true;
  return sellerId === fbUser.uid || sellerObjId === fbUser.uid;
}

export function canWriteChatToFirestore(
  threadId?: string | null,
  buyerId?: string | null,
  sellerId?: string | null,
  fbUser: FirebaseUser | null | undefined = auth.currentUser
): boolean {
  if (!fbUser || !isValidFirestoreDocId(threadId)) return false;
  if (isFirebaseAdminUser(fbUser)) return true;
  return buyerId === fbUser.uid || sellerId === fbUser.uid;
}

export function canWriteNotificationToFirestore(
  notifId?: string | null,
  targetUserId?: string | null,
  notifType?: string | null,
  senderId?: string | null,
  fbUser: FirebaseUser | null | undefined = auth.currentUser
): boolean {
  if (!fbUser || !isValidFirestoreDocId(notifId) || !targetUserId || targetUserId.length > 128) {
    return false;
  }
  if (isFirebaseAdminUser(fbUser)) return true;
  if (targetUserId === fbUser.uid) return true;
  if (notifType === 'message' && senderId === fbUser.uid) return true;
  return false;
}

function buildFirestoreNoticeInfo(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export async function safeFirestoreSetDoc(
  docRef: DocumentReference,
  data: any,
  options?: SetOptions
): Promise<boolean> {
  if (isFirestoreQuotaExceeded()) {
    // Quota circuit breaker tripped; skip write to prevent endless backoff loops
    return false;
  }
  if (!auth.currentUser || !isValidFirestoreDocId(docRef?.id)) {
    return false;
  }
  try {
    const cleanData = sanitizeFirestoreData(data);
    if (options) {
      await setDoc(docRef, cleanData, options);
    } else {
      await setDoc(docRef, cleanData);
    }
    return true;
  } catch (err: any) {
    const errorMsg = err?.message || '';
    const isQuota =
      err?.code === 'resource-exhausted' ||
      errorMsg.includes('Quota limit exceeded') ||
      errorMsg.includes('resource-exhausted') ||
      errorMsg.includes('daily write units');

    if (isQuota) {
      // Pause Firestore writes for 10 minutes, silently falling back to LocalStorage & Express REST API
      firestoreQuotaExceededUntil = Date.now() + 10 * 60 * 1000;
      console.warn('[Firestore] Free tier daily write quota limit reached. Falling back to local storage and Express REST backend seamlessly.');
    } else {
      const info = buildFirestoreNoticeInfo(err, OperationType.WRITE, docRef?.path || null);
      console.error('[Firestore write notice]:', JSON.stringify(info), err);
    }
    return false;
  }
}

export async function safeFirestoreUpdateDoc(
  docRef: DocumentReference,
  data: Record<string, any>
): Promise<boolean> {
  if (isFirestoreQuotaExceeded()) {
    return false;
  }
  if (!auth.currentUser || !isValidFirestoreDocId(docRef?.id)) {
    return false;
  }
  try {
    const cleanData = sanitizeFirestoreData(data);
    await updateDoc(docRef, cleanData);
    return true;
  } catch (err: any) {
    const code = err?.code || '';
    const errorMsg = err?.message || '';
    if (code === 'not-found' || errorMsg.includes('No document to update')) {
      return false;
    }
    const isQuota =
      code === 'resource-exhausted' ||
      errorMsg.includes('Quota limit exceeded') ||
      errorMsg.includes('resource-exhausted') ||
      errorMsg.includes('daily write units');
    if (isQuota) {
      firestoreQuotaExceededUntil = Date.now() + 10 * 60 * 1000;
      console.warn('[Firestore] Free tier write quota limit reached during update.');
    } else {
      const info = buildFirestoreNoticeInfo(err, OperationType.UPDATE, docRef?.path || null);
      console.error('[Firestore update notice]:', JSON.stringify(info), err);
    }
    return false;
  }
}

export async function safeFirestoreDeleteDoc(docRef: DocumentReference): Promise<boolean> {
  if (isFirestoreQuotaExceeded()) {
    return false;
  }
  if (!auth.currentUser || !isValidFirestoreDocId(docRef?.id)) {
    return false;
  }
  try {
    await deleteDoc(docRef);
    return true;
  } catch (err: any) {
    const errorMsg = err?.message || '';
    const isQuota =
      err?.code === 'resource-exhausted' ||
      errorMsg.includes('Quota limit exceeded') ||
      errorMsg.includes('resource-exhausted') ||
      errorMsg.includes('daily write units');
    if (isQuota) {
      firestoreQuotaExceededUntil = Date.now() + 10 * 60 * 1000;
      console.warn('[Firestore] Free tier write quota limit reached during delete.');
    } else {
      const info = buildFirestoreNoticeInfo(err, OperationType.DELETE, docRef?.path || null);
      console.error('[Firestore delete notice]:', JSON.stringify(info), err);
    }
    return false;
  }
}

export async function uploadMediaToFirebaseStorage(
  file: File,
  folder: 'banners' | 'branding',
  onProgress?: (percent: number) => void
): Promise<string> {
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
  const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext || 'bin'}`;
  const targetRef = storageRef(firebaseStorage, `${folder}/${safeName}`);

  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(targetRef, file, {
      contentType: file.type || 'application/octet-stream',
      cacheControl: 'public, max-age=31536000',
    });

    task.on(
      'state_changed',
      (snap) => {
        if (onProgress && snap.totalBytes > 0) {
          onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => {
        reject(err);
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}

export {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
  sendPasswordResetEmail,
  setPersistence,
  browserLocalPersistence,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  GoogleAuthProvider,
  FacebookAuthProvider,
  signInWithPopup,
  getDoc,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  onSnapshot,
  query,
  where,
  getDocs
};
export { increment } from 'firebase/firestore';
export type { ConfirmationResult, FirebaseUser };


