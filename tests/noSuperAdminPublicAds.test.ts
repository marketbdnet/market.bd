import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { INITIAL_PRODUCTS } from '../src/data/mockProducts';
import { LIVE_SYNCED_ADS } from '../src/data/liveSyncedAds';
import { mergeAndDeduplicateProducts } from '../src/utils/productSyncCatalog';
import {
  sanitizeProductSellerForPublic,
  sanitizePublicSeller,
  isAdminOrSuperAdminSeller,
  getSafeCustomerDisplaySellerName,
  DEDICATED_REPLACEMENT_SELLERS,
} from '../src/utils/sellerSanitizer';
import { sanitizeProductForPublic } from '../api/products';
import type { Product } from '../src/types';

const FORBIDDEN_SELLER_PATTERN =
  /সুপার\s*(?:এডমিন|অ্যাডমিন)|super\s*admin|marketbd\.net\s*admin|user-master-admin|admin-master|official\.marketsbd@gmail\.com|01634025151/i;

describe('No Super Admin exposure on public ads & customer surfaces', () => {
  it('contains zero Super Admin / Admin sellers in INITIAL_PRODUCTS and LIVE_SYNCED_ADS', () => {
    const combined = [...INITIAL_PRODUCTS, ...LIVE_SYNCED_ADS];
    const offending = combined.filter((p) => {
      const sellerBlob = `${JSON.stringify(p.seller || {})} ${p.sellerId || ''}`;
      return FORBIDDEN_SELLER_PATTERN.test(sellerBlob) || isAdminOrSuperAdminSeller(p.seller, p.sellerId);
    });
    expect(offending).toEqual([]);
  });

  it('preserves all 7 replaced ads with non-admin realistic seller details in LIVE_SYNCED_ADS and server_sync_state.json', () => {
    const syncRaw = fs.readFileSync(path.join(process.cwd(), 'server_sync_state.json'), 'utf8');
    const syncJson = JSON.parse(syncRaw);
    const syncProducts: Product[] = Array.isArray(syncJson.products) ? syncJson.products : [];

    for (const [adId, expectedSeller] of Object.entries(DEDICATED_REPLACEMENT_SELLERS)) {
      const inLive = LIVE_SYNCED_ADS.find((p) => p.id === adId);
      const inSync = syncProducts.find((p) => p.id === adId);

      expect(inLive).toBeDefined();
      expect(inSync).toBeDefined();
      expect(inLive?.seller?.name).toBe(expectedSeller.name);
      expect(inLive?.seller?.id).toBe(expectedSeller.id);
      expect(inSync?.seller?.name).toBe(expectedSeller.name);
      expect(inSync?.seller?.id).toBe(expectedSeller.id);
      expect(FORBIDDEN_SELLER_PATTERN.test(JSON.stringify(inLive?.seller || {}))).toBe(false);
      expect(FORBIDDEN_SELLER_PATTERN.test(JSON.stringify(inSync?.seller || {}))).toBe(false);
    }

    const syncOffending = syncProducts.filter((p) =>
      FORBIDDEN_SELLER_PATTERN.test(`${JSON.stringify(p.seller || {})} ${p.sellerId || ''}`)
    );
    expect(syncOffending).toEqual([]);
  });

  it('sanitizes stale Firestore/API layers inside mergeAndDeduplicateProducts while preserving normal customer sellers', () => {
    const staleFirestoreAd: Product = {
      id: 'prod-stale-cloud-999',
      title: 'Samsung Galaxy S23 Ultra',
      category: 'mobiles',
      price: 85000,
      isNegotiable: true,
      condition: 'used_like_new',
      images: ['https://example.com/phone.jpg'],
      description: 'Fresh condition',
      location: { division: 'Dhaka', district: 'Dhaka', thana: 'Uttara' },
      sellerId: 'user-master-admin',
      seller: {
        id: 'user-master-admin',
        name: 'সুপার এডমিন (MarketBD.Net Admin)',
        avatar: 'https://example.com/a.jpg',
        phone: '01634025151',
        email: 'official.marketsbd@gmail.com',
        memberSince: '2026',
        location: { division: 'Dhaka', district: 'Dhaka', thana: 'Uttara' },
        isVerified: true,
        rating: 5,
        totalReviews: 1,
      },
      postedAt: '2026-10-01T10:00:00.000Z',
      views: 12,
      adType: 'regular',
      status: 'active',
    };

    const normalCustomerAd: Product = {
      id: 'prod-normal-user-1',
      title: 'Watch',
      category: 'fashion',
      price: 2500,
      isNegotiable: false,
      condition: 'brand_new',
      images: ['https://example.com/watch.jpg'],
      description: 'New watch',
      location: { division: 'Dhaka', district: 'Dhaka', thana: 'Mirpur' },
      sellerId: 'usr-1788979256981',
      seller: {
        id: 'usr-1788979256981',
        name: 'Amin',
        avatar: 'https://example.com/amin.jpg',
        phone: '01723230230',
        email: 'official.marketbd@gmail.com',
        memberSince: '2026',
        location: { division: 'Dhaka', district: 'Dhaka', thana: 'Mirpur' },
        isVerified: true,
        rating: 5,
        totalReviews: 1,
      },
      postedAt: '2026-10-01T09:00:00.000Z',
      views: 5,
      adType: 'regular',
      status: 'active',
    };

    const merged = mergeAndDeduplicateProducts({
      canonicalProducts: [],
      supplementalProducts: [],
      firestoreProducts: [staleFirestoreAd, normalCustomerAd],
    });

    const sanitizedCloud = merged.find((p) => p.id === 'prod-stale-cloud-999')!;
    expect(sanitizedCloud).toBeDefined();
    expect(sanitizedCloud.title).toBe('Samsung Galaxy S23 Ultra');
    expect(sanitizedCloud.price).toBe(85000);
    expect(FORBIDDEN_SELLER_PATTERN.test(JSON.stringify(sanitizedCloud.seller))).toBe(false);
    expect(sanitizedCloud.seller.id.startsWith('usr-merchant-')).toBe(true);
    expect(sanitizedCloud.seller.name.length).toBeGreaterThan(2);

    const untouchedUser = merged.find((p) => p.id === 'prod-normal-user-1')!;
    expect(untouchedUser.seller.name).toBe('Amin');
    expect(untouchedUser.seller.id).toBe('usr-1788979256981');
  });

  it('prevents Super Admin from ever attaching when admin posts or edits an ad via API sanitizer', () => {
    const adminPostedAd = {
      id: 'prod-new-admin-post',
      title: 'Sony Camera',
      category: 'electronics',
      price: 45000,
      location: { division: 'Dhaka', district: 'Dhaka', thana: 'Banani' },
      approvedBy: 'official.marketsbd@gmail.com',
      sellerId: 'admin-master',
      seller: {
        id: 'admin-master',
        name: 'Super Admin',
        phone: '01634025151',
        email: 'graphicsdesign23@gmail.com',
        hidePhone: true,
        showPhoneNumber: false,
      },
    };

    const publicOut = sanitizeProductForPublic(
      adminPostedAd,
      { userId: '', email: '', phone: '' },
      false
    );

    expect(publicOut.approvedBy).toBeUndefined();
    expect(FORBIDDEN_SELLER_PATTERN.test(`${JSON.stringify(publicOut.seller)} ${publicOut.sellerId}`)).toBe(false);
    expect(publicOut.seller.phone).toContain('*****');

    const directCleaned = sanitizeProductSellerForPublic(adminPostedAd);
    expect(directCleaned.seller.id).not.toBe('admin-master');
    expect(isAdminOrSuperAdminSeller(directCleaned.seller, directCleaned.sellerId)).toBe(false);

    const sanitizedFormSeller = sanitizePublicSeller(
      { id: 'user-master-admin', name: 'সুপার এডমিন (MarketBD.Net Admin)', phone: '01634025151' },
      { location: { division: 'Dhaka', district: 'Dhaka', thana: 'Gulshan' } }
    );
    expect(FORBIDDEN_SELLER_PATTERN.test(JSON.stringify(sanitizedFormSeller))).toBe(false);
  });

  it('sanitizes UI customer display fallback names and auth default labels', () => {
    expect(getSafeCustomerDisplaySellerName('সুপার এডমিন (MarketBD.Net Admin)', { language: 'bn' })).toBe(
      'ভেরিফাইড বিক্রেতা'
    );
    expect(getSafeCustomerDisplaySellerName('Super Admin', { isSupportThread: true, language: 'en' })).toBe(
      'MarketBD Support'
    );
    expect(getSafeCustomerDisplaySellerName('তানভীর আহমেদ', { language: 'bn' })).toBe('তানভীর আহমেদ');

    const authModalSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/Auth/AuthModal.tsx'), 'utf8');
    const marketCtxSrc = fs.readFileSync(path.join(process.cwd(), 'src/context/MarketContext.tsx'), 'utf8');
    expect(authModalSrc).not.toContain('সুপার এডমিন (MarketBD.Net Admin)');
    expect(marketCtxSrc).not.toContain('সুপার এডমিন (MarketBD.Net Admin)');
  });
});
