import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  findSmartNotificationCandidates,
  isOfferProduct,
} from '../src/utils/smartNotificationMatcher';
import {
  registerBackHandler,
  invokeTopBackHandler,
  getRegisteredBackHandlerCount,
} from '../src/utils/backNavigationRegistry';

describe('Smart Notification Matcher (Offers & Past Searches)', () => {
  const sampleProducts: any[] = [
    {
      id: 'ad-iphone-1',
      title: 'iPhone 14 Pro Max 256GB',
      description: 'Fresh condition official phone',
      category: 'mobiles',
      price: 95000,
      status: 'active',
      moderationStatus: 'approved',
    },
    {
      id: 'ad-bike-offer',
      title: 'Yamaha R15 V4 Special Offer',
      description: 'Urgent sale with discount',
      category: 'vehicles',
      price: 420000,
      isFeatured: true,
      status: 'active',
      moderationStatus: 'approved',
    },
    {
      id: 'ad-pending-hidden',
      title: 'iPhone 15 Pending Review',
      category: 'mobiles',
      price: 110000,
      status: 'pending',
      moderationStatus: 'pending',
    },
  ];

  it('prioritizes real live ads matching saved searches and skips pending ads', () => {
    const candidates = findSmartNotificationCandidates(
      sampleProducts,
      [{ query: 'iphone', savedAt: Date.now() }],
      [],
      'bn'
    );
    expect(candidates.length).toBeGreaterThanOrEqual(1);
    expect(candidates[0].kind).toBe('search_match');
    expect(candidates[0].productId).toBe('ad-iphone-1');
    expect(candidates.some(c => c.productId === 'ad-pending-hidden')).toBe(false);
  });

  it('detects offer flags without spamming unsolicited promo alerts and respects deduplication seenIds', () => {
    expect(isOfferProduct(sampleProducts[1])).toBe(true);
    expect(isOfferProduct(sampleProducts[0])).toBe(false);

    // Without saved searches, zero unsolicited promo notifications are emitted
    const noSearchPass = findSmartNotificationCandidates(sampleProducts, [], [], 'en');
    expect(noSearchPass).toHaveLength(0);

    const searchPass = findSmartNotificationCandidates(
      sampleProducts,
      [{ query: 'yamaha', savedAt: Date.now() }],
      [],
      'en'
    );
    expect(searchPass.some(c => c.productId === 'ad-bike-offer' && c.kind === 'search_match')).toBe(true);

    const seen = searchPass.map(c => c.dedupKey);
    const secondPass = findSmartNotificationCandidates(
      sampleProducts,
      [{ query: 'yamaha', savedAt: Date.now() }],
      seen,
      'en'
    );
    expect(secondPass).toHaveLength(0);
  });
});

describe('Mobile Hardware Back Handler Registry', () => {
  it('invokes handlers in LIFO order and cleans up on unsubscribe', () => {
    const calls: string[] = [];
    const unsub1 = registerBackHandler(() => {
      calls.push('outer');
      return true;
    });
    const unsub2 = registerBackHandler(() => {
      calls.push('inner');
      return true;
    });

    expect(getRegisteredBackHandlerCount()).toBe(2);
    expect(invokeTopBackHandler()).toBe(true);
    expect(calls).toEqual(['inner']);

    unsub2();
    expect(invokeTopBackHandler()).toBe(true);
    expect(calls).toEqual(['inner', 'outer']);

    unsub1();
    expect(getRegisteredBackHandlerCount()).toBe(0);
    expect(invokeTopBackHandler()).toBe(false);
  });
});

describe('Android & Web Security / UX Bindings', () => {
  const root = process.cwd();

  it('MainActivity enforces global FLAG_SECURE, dark bottom-sheet exit dialog, disables long-press, and delegates Back button to JS', () => {
    const java = fs.readFileSync(
      path.join(root, 'android/app/src/main/java/com/marketbd/app/MainActivity.java'),
      'utf-8'
    );
    expect(java).toContain('WindowManager.LayoutParams.FLAG_SECURE');
    expect(java).toContain('setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)');
    expect(java).not.toContain('clearFlags(WindowManager.LayoutParams.FLAG_SECURE)');
    expect(java).toContain('Are you sure you wish to exit?');
    expect(java).toContain('This will close the application');
    expect(java).toContain('webView.setLongClickable(false);');
    expect(java).toContain('window.__handleMarketBdBack');

    const manifest = fs.readFileSync(
      path.join(root, 'android/app/src/main/AndroidManifest.xml'),
      'utf-8'
    );
    expect(manifest).toContain('android:enableOnBackInvokedCallback="false"');
  });

  it('index.css enforces global anti-copy with form input allowlist and print blocking', () => {
    const css = fs.readFileSync(path.join(root, 'src/index.css'), 'utf-8');
    expect(css).toContain('user-select: none;');
    expect(css).toContain('user-select: text !important;');
    expect(css).toContain('@media print');
    expect(css).toContain('display: none !important;');
  });

  it('ProductDetailModal & ImageLightboxModal provide 3D tilt + zoom and App mounts guards & Back handler', () => {
    const pdm = fs.readFileSync(
      path.join(root, 'src/components/Product/ProductDetailModal.tsx'),
      'utf-8'
    );
    expect(pdm).toContain('ImageLightboxModal');
    expect(pdm).toContain('Tilt3DImageStage');
    expect(pdm).toContain('setIsLightboxOpen(true)');

    const lb = fs.readFileSync(
      path.join(root, 'src/components/Product/ImageLightboxModal.tsx'),
      'utf-8'
    );
    expect(lb).toContain('is3DEnabled');
    expect(lb).toContain('rotateX(');
    expect(lb).toContain('pinchStartDist');

    const chat = fs.readFileSync(
      path.join(root, 'src/components/Chat/ChatDrawer.tsx'),
      'utf-8'
    );
    expect(chat).toContain("Sender can't accept replies");
    expect(chat).toContain('registerBackHandler');

    const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf-8');
    expect(app).toContain('ContentProtectionGuard');
    expect(app).toContain('SmartNotificationWatcher');
    expect(app).toContain('__handleMarketBdBack');
  });

  it('AuthModal guards Google popup on Android WebView, retries SMS OTP without retriever hash, and enforces 2-step OTP by default and always for admins', () => {
    const auth = fs.readFileSync(
      path.join(root, 'src/components/Auth/AuthModal.tsx'),
      'utf-8'
    );
    expect(auth).toContain('isAndroidAppEnvironment()');
    expect(auth).toContain('androidRetriever: false');
    expect(auth).toContain('useState<boolean>(true)');
    expect(auth).toContain('const mustRequireOtpForAttempt = requireLoginOtp || adminIdMatch;');
    expect(auth).toContain('const mustChallengeOtp = requireLoginOtp || hasAdminEmail;');
    expect(auth).toContain('lookupCrossDeviceAccount(cleanEmail)');
    expect(auth).toContain('resolvedRemoteHintRef.current = null;');
    expect(auth).toContain('hasSmsRetrieverBridge');
    expect(auth).toContain('resolvedRegChannel');
    expect(auth).toContain('resendChannel');
  });
});
