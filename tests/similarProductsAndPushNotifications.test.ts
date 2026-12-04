import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getSimilarProducts } from '../src/utils/similarProducts';
import { parseNotificationRoute } from '../src/services/pushNotificationService';
import pushHandler from '../api/push';
import { signAdminToken } from '../api/admin-auth';
import { Product } from '../src/types';

function makeAd(overrides: Partial<Product> & { id: string }): Product {
  return {
    id: overrides.id,
    title: overrides.title || 'Sample Product',
    price: overrides.price ?? 50000,
    isNegotiable: false,
    category: overrides.category || 'mobiles',
    subCategory: overrides.subCategory || 'smartphones',
    secondLevelCategory: overrides.secondLevelCategory,
    condition: 'Used',
    brand: overrides.brand || 'Apple',
    model: overrides.model || 'iPhone 13',
    location: overrides.location || {
      division: 'Dhaka',
      district: 'Dhaka',
      thana: 'Dhanmondi',
    },
    images: ['https://example.com/p.jpg'],
    description: 'Clean condition',
    seller: {
      id: 'seller-1',
      name: 'Seller One',
      phone: '01700000000',
      isVerified: true,
      rating: 5,
      joinedAt: '2025-01-01',
    },
    postedAt: overrides.postedAt || '2026-10-01T10:00:00.000Z',
    views: 10,
    status: overrides.status ?? 'active',
    isApproved: overrides.isApproved ?? true,
    ...overrides,
  };
}

function createMockRes() {
  let statusCode = 200;
  let body: any = null;
  const headers: Record<string, string> = {};
  return {
    setHeader(k: string, v: string) {
      headers[k] = v;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(data: any) {
      body = data;
      return this;
    },
    getStatus: () => statusCode,
    getBody: () => body,
    getHeaders: () => headers,
  };
}

describe('Similar Products & Related Ads', () => {
  it('excludes current ad, inactive/pending/sold/rejected ads, duplicates, and ranks exact sub/brand/location/price first', () => {
    const current = makeAd({
      id: 'ad-current',
      title: 'Apple iPhone 13 128GB',
      price: 55000,
      category: 'mobiles',
      subCategory: 'smartphones',
      brand: 'Apple',
      model: 'iPhone 13',
      location: { division: 'Dhaka', district: 'Dhaka', thana: 'Dhanmondi' },
    });

    const exactBest = makeAd({
      id: 'ad-exact-best',
      title: 'Apple iPhone 13 Mint',
      price: 56000,
      category: 'mobiles',
      subCategory: 'smartphones',
      brand: 'Apple',
      model: 'iPhone 13',
      location: { division: 'Dhaka', district: 'Dhaka', thana: 'Dhanmondi' },
    });

    const sameCatOtherSub = makeAd({
      id: 'ad-same-cat',
      title: 'Baseus Fast Charger',
      price: 1200,
      category: 'mobiles',
      subCategory: 'mobile_accessories',
      brand: 'Baseus',
      model: 'GaN',
      location: { division: 'Chattogram', district: 'Chattogram', thana: 'Panchlaish' },
    });

    const relatedElectronics = makeAd({
      id: 'ad-related-elec',
      title: 'Dell Latitude Laptop',
      price: 45000,
      category: 'electronics',
      subCategory: 'laptops',
      brand: 'Dell',
      model: 'Latitude',
    });

    const pendingAd = makeAd({
      id: 'ad-pending',
      title: 'Pending iPhone 13',
      status: 'pending',
      isApproved: false,
    });

    const soldAd = makeAd({
      id: 'ad-sold',
      title: 'Sold iPhone 13',
      status: 'sold',
      isApproved: true,
    });

    const rejectedAd = makeAd({
      id: 'ad-rejected',
      title: 'Rejected iPhone 13',
      status: 'rejected',
      isApproved: false,
    });

    const dupTitleA = makeAd({
      id: 'ad-dup-1',
      title: 'Samsung S23 Ultra Duplicate',
      price: 80000,
      category: 'mobiles',
      subCategory: 'smartphones',
      brand: 'Samsung',
    });

    const dupTitleB = makeAd({
      id: 'ad-dup-2',
      title: 'Samsung S23 Ultra Duplicate',
      price: 80000,
      category: 'mobiles',
      subCategory: 'smartphones',
      brand: 'Samsung',
    });

    const unrelated = makeAd({
      id: 'ad-far',
      title: 'Wooden Sofa Set',
      price: 25000,
      category: 'home_furniture',
      subCategory: 'living_room',
      brand: 'Hatil',
    });

    const results = getSimilarProducts(
      current,
      [
        current,
        unrelated,
        pendingAd,
        soldAd,
        rejectedAd,
        relatedElectronics,
        sameCatOtherSub,
        dupTitleA,
        dupTitleB,
        exactBest,
      ],
      6
    );

    const ids = results.map(r => r.id);
    expect(ids).not.toContain('ad-current');
    expect(ids).not.toContain('ad-pending');
    expect(ids).not.toContain('ad-sold');
    expect(ids).not.toContain('ad-rejected');
    expect(ids.filter(id => id === 'ad-dup-1' || id === 'ad-dup-2')).toHaveLength(1);
    expect(ids[0]).toBe('ad-exact-best');
    expect(ids.indexOf('ad-same-cat')).toBeGreaterThan(ids.indexOf('ad-exact-best'));
    expect(ids.indexOf('ad-related-elec')).toBeGreaterThan(ids.indexOf('ad-same-cat'));
  });

  it('places Similar Products strictly at the bottom AFTER all 1..7 product & seller contact sections in ProductDetailModal', () => {
    const modalSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/Product/ProductDetailModal.tsx'),
      'utf8'
    );

    const idxGallery = modalSource.indexOf('{/* Gallery Card */}');
    const idxTitlePrice = modalSource.indexOf('data-testid="product-name-and-price"');
    const idxLocDate = modalSource.indexOf('data-testid="product-location-and-date"');
    const idxSpecs = modalSource.indexOf('{/* Specifications Table */}');
    const idxDesc = modalSource.indexOf('{/* Description Text */}');
    const idxSeller = modalSource.indexOf('data-testid="seller-info-section"');
    const idxContact = modalSource.indexOf('data-testid="contact-options-section"');
    const idxSimilar = modalSource.indexOf('data-testid="similar-products-section"');

    expect(idxGallery).toBeGreaterThan(-1);
    expect(idxTitlePrice).toBeGreaterThan(idxGallery);
    expect(idxLocDate).toBeGreaterThan(idxTitlePrice);
    expect(idxSpecs).toBeGreaterThan(idxLocDate);
    expect(idxDesc).toBeGreaterThan(idxSpecs);
    expect(idxSeller).toBeGreaterThan(idxDesc);
    expect(idxContact).toBeGreaterThan(idxSeller);
    expect(idxSimilar).toBeGreaterThan(idxContact);

    // Extra specs, features, views & Q&A are tucked inside clickable showMoreDetails drawer (default collapsed)
    expect(modalSource).toContain('useState(false)');
    const idxShowMoreToggle = modalSource.indexOf('setShowMoreDetails(prev => !prev)');
    const idxShowMoreBody = modalSource.indexOf('{showMoreDetails && (');
    expect(idxShowMoreToggle).toBeGreaterThan(idxDesc);
    expect(idxShowMoreBody).toBeGreaterThan(idxShowMoreToggle);
    expect(idxSeller).toBeGreaterThan(idxShowMoreBody);
  });
});

describe('Free FCM Push Notification System & Deep Links', () => {
  it('parses deep-link notification routes accurately for products, chats, dashboard payments/ads/security, and home', () => {
    expect(parseNotificationRoute('#/product/ad_991')).toEqual({
      tab: 'product-details',
      productId: 'ad_991',
    });
    expect(parseNotificationRoute('https://marketbd.net/#/chat/thr_42')).toEqual({
      tab: 'chat',
      threadId: 'thr_42',
    });
    expect(parseNotificationRoute('#/dashboard/payments')).toEqual({
      tab: 'dashboard',
      dashboardSubTab: 'payments',
    });
    expect(parseNotificationRoute('#/dashboard/ads')).toEqual({
      tab: 'dashboard',
      dashboardSubTab: 'ads',
    });
    expect(parseNotificationRoute('#/dashboard/security')).toEqual({
      tab: 'dashboard',
      dashboardSubTab: 'profile',
    });
    expect(parseNotificationRoute('#/home')).toEqual({ tab: 'home' });
  });

  it('registers device tokens, sends targeted & broadcast notifications with zero SMS spend, deduplicates, and supports pending polling', async () => {
    const uid = `usr_push_test_${Date.now()}`;
    const deviceTok = `fcm_tok_android_${Date.now()}`;

    // 1. Register Android token
    const regRes = createMockRes();
    await pushHandler(
      {
        method: 'POST',
        query: {},
        headers: { 'x-user-id': uid },
        body: {
          action: 'register_token',
          token: deviceTok,
          userId: uid,
          platform: 'android',
          phone: '01711223344',
          email: 'buyer@example.com',
        },
      },
      regRes
    );
    expect(regRes.getStatus()).toBe(200);
    expect(regRes.getBody()?.ok).toBe(true);
    expect(regRes.getBody()?.platform).toBe('android');

    // 2. Targeted notification dispatch (payment_status) with dedupKey
    const dedupKey = `dedup_test_${Date.now()}`;
    const sendRes1 = createMockRes();
    await pushHandler(
      {
        method: 'POST',
        query: {},
        headers: {},
        body: {
          action: 'send',
          category: 'payment_status',
          targetUserId: uid,
          title: 'Payment Approved',
          body: 'Your TrxID ABC123 is PAID',
          route: '#/dashboard/payments',
          dedupKey,
        },
      },
      sendRes1
    );
    expect(sendRes1.getStatus()).toBe(200);
    expect(sendRes1.getBody()?.ok).toBe(true);
    expect(sendRes1.getBody()?.smsSpent).toBe(0);

    // 3. Duplicate send with same dedupKey is rejected cleanly
    const sendResDup = createMockRes();
    await pushHandler(
      {
        method: 'POST',
        query: {},
        headers: {},
        body: {
          action: 'send',
          category: 'payment_status',
          targetUserId: uid,
          title: 'Payment Approved',
          body: 'Your TrxID ABC123 is PAID',
          route: '#/dashboard/payments',
          dedupKey,
        },
      },
      sendResDup
    );
    expect(sendResDup.getStatus()).toBe(200);
    expect(sendResDup.getBody()?.deduplicated).toBe(true);

    // 4. Broadcast requires admin token and works when authorized
    const unauthBroadcast = createMockRes();
    await pushHandler(
      {
        method: 'POST',
        query: {},
        headers: {},
        body: {
          action: 'send',
          category: 'admin_announcement',
          broadcast: true,
          title: 'Holiday Promo',
          body: 'Free Boost!',
        },
      },
      unauthBroadcast
    );
    expect(unauthBroadcast.getStatus()).toBe(401);

    const adminToken = signAdminToken();
    const authBroadcast = createMockRes();
    await pushHandler(
      {
        method: 'POST',
        query: {},
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          action: 'send',
          category: 'admin_announcement',
          broadcast: true,
          title: 'Holiday Promo',
          body: 'Free Boost!',
          dedupKey: `ann_${Date.now()}`,
        },
      },
      authBroadcast
    );
    expect(authBroadcast.getStatus()).toBe(200);
    expect(authBroadcast.getBody()?.ok).toBe(true);
    expect(authBroadcast.getBody()?.smsSpent).toBe(0);

    // 5. Pending background poll retrieves missed notifications once
    const pollRes1 = createMockRes();
    await pushHandler(
      {
        method: 'GET',
        query: { action: 'pending', userId: uid, deviceToken: deviceTok },
        headers: {},
      },
      pollRes1
    );
    expect(pollRes1.getStatus()).toBe(200);
    const items1 = pollRes1.getBody()?.notifications || [];
    expect(items1.some((n: any) => n.category === 'payment_status' && n.route === '#/dashboard/payments')).toBe(true);
    expect(items1.some((n: any) => n.category === 'admin_announcement')).toBe(true);

    // Second poll for same device shouldn't re-deliver already polled items
    const pollRes2 = createMockRes();
    await pushHandler(
      {
        method: 'GET',
        query: { action: 'pending', userId: uid, deviceToken: deviceTok },
        headers: {},
      },
      pollRes2
    );
    expect(pollRes2.getBody()?.notifications).toHaveLength(0);
  });
});
