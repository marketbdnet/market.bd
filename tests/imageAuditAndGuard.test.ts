import { describe, it, expect } from 'vitest';
import { INITIAL_PRODUCTS } from '../src/data/mockProducts';
import { LIVE_SYNCED_ADS } from '../src/data/liveSyncedAds';
import { DEFAULT_FALLBACK_IMAGE, getProductThumbnailCandidates } from '../src/utils/imageUtils';
import { validateAdImagesClient, sanitizeProductImageArray } from '../src/utils/adImageValidation';
import { mergeAndDeduplicateProducts } from '../src/utils/productSyncCatalog';

const SAMPLE_TINY_WEBP =
  'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

describe('MarketBD.Net Complete Advertisement Image Audit & Upload Guards', () => {
  it('uses neutral default_product_placeholder.svg instead of plastic crate fallback', () => {
    expect(DEFAULT_FALLBACK_IMAGE).toBe('/assets/catalog/default_product_placeholder.svg');
    expect(DEFAULT_FALLBACK_IMAGE).not.toContain('sub_combo_miscellaneous');
  });

  it('never injects plastic crate fallback onto unrelated canonical or user ads', () => {
    const allAds = [...INITIAL_PRODUCTS, ...LIVE_SYNCED_ADS];
    const flagged = allAds.filter((p) => {
      const id = String(p.id || '').toLowerCase();
      const sub = String(p.subCategory || '').toLowerCase();
      const isGenuineMisc =
        sub === 'miscellaneous' ||
        id.includes('general_surplus_goods') ||
        id.includes('community_giveaways');
      if (isGenuineMisc) return false;
      return (p.images || []).some((img) =>
        String(img).toLowerCase().includes('sub_combo_miscellaneous.jpg')
      );
    });
    expect(flagged).toEqual([]);
  });

  it('ensures motorcycles use motorcycle images (never scooty) and scooters/vespa use scooter images', () => {
    const motoAds = INITIAL_PRODUCTS.filter(
      (p) => p.subCategory === 'motorcycles_scooters'
    );
    expect(motoAds.length).toBeGreaterThanOrEqual(16);

    for (const ad of motoAds) {
      const isScooter =
        ad.secondLevelCategory === 'vespa' ||
        ad.secondLevelCategory === 'scooters';
      const joined = (ad.images || []).join(' ').toLowerCase();
      expect(joined).not.toContain('sub_combo_motorcycles_scooters.jpg');
      expect(joined).not.toContain('sub_combo_miscellaneous.jpg');
      if (isScooter) {
        expect(joined).toContain('scooter');
        expect(joined).not.toContain('commuter_bike');
      } else {
        expect(joined).not.toContain('scooter');
        expect(joined).not.toContain('vespa');
      }
    }
  });

  it('ensures Apple/iPhone ads have genuine iPhone photos with zero Samsung or S-logo backs', () => {
    const appleAds = INITIAL_PRODUCTS.filter(
      (p) =>
        p.category === 'mobiles' &&
        (p.secondLevelCategory === 'apple' ||
          /\biphone\b/i.test(`${p.title} ${p.brand}`))
    );
    expect(appleAds.length).toBeGreaterThan(0);

    for (const ad of appleAds) {
      const joined = (ad.images || []).join(' ').toLowerCase();
      expect(joined).toContain('studio_iphone_pro');
      expect(joined).not.toContain('sub_combo_smartphones.jpg');
      expect(joined).not.toContain('samsung');
      expect(joined).not.toContain('flagship_iphone17_pro_max_1796574598409.jpg');
    }
  });

  it('ensures Bicycle ads have genuine bicycle photos with zero motorcycles, cars, watches, or crates', () => {
    const cycleAds = INITIAL_PRODUCTS.filter(
      (p) => p.subCategory === 'bicycles'
    );
    expect(cycleAds.length).toBeGreaterThanOrEqual(6);

    for (const ad of cycleAds) {
      const joined = (ad.images || []).join(' ').toLowerCase();
      expect(joined).not.toContain('commuter_bike');
      expect(joined).not.toContain('scooter');
      expect(joined).not.toContain('sub_combo_cars');
      expect(joined).not.toContain('watch');
      expect(joined).not.toContain('sub_combo_miscellaneous');
    }
  });

  it('restores dedicated, product-matched photos on all 7 previously empty user ads without reusing images or falling back to placeholder', () => {
    const restoredAds: Array<{ id: string; expectedImage: string }> = [
      { id: 'prod-1795141308403', expectedImage: '/assets/catalog/samsung_a06_phone_1797342204079.jpg' },
      { id: 'prod-1794065948794', expectedImage: '/assets/catalog/samsung_galaxy_5g_1797342203840.jpg' },
      { id: 'prod-1794065684667', expectedImage: '/assets/catalog/samsung_flagship_5g_1797342204578.jpg' },
      { id: 'prod-1788891148288', expectedImage: '/assets/catalog/asus_vivobook_i3_1797342205653.jpg' },
      { id: 'prod-1789233898609', expectedImage: '/assets/catalog/service_worker_bd_1797342203990.jpg' },
      { id: 'prod-1789201676931', expectedImage: '/assets/catalog/general_task_bd_1797342206850.jpg' },
      { id: 'prod-1789153292744', expectedImage: '/assets/catalog/cat_toolbox_isolated_1785511040837.jpg' },
    ];
    const seenImages = new Set<string>();
    for (const { id, expectedImage } of restoredAds) {
      const ad = LIVE_SYNCED_ADS.find((p) => p.id === id);
      expect(ad).toBeDefined();
      expect(ad!.images).toEqual([expectedImage]);
      const candidates = getProductThumbnailCandidates(ad!);
      expect(candidates[0]).toBe(expectedImage);
      expect(candidates[0]).not.toBe(DEFAULT_FALLBACK_IMAGE);
      expect(seenImages.has(expectedImage)).toBe(false);
      seenImages.add(expectedImage);
    }

    const bikeAd = LIVE_SYNCED_ADS.find((p) => p.id === 'prod-1788890509450');
    expect(bikeAd).toBeDefined();
    expect(bikeAd!.images.length).toBe(3);
  });

  it('blocks mismatched/generic uploads and duplicate cross-category images in validateAdImagesClient', () => {
    // Reject Samsung photo on iPhone ad
    expect(
      validateAdImagesClient({
        title: 'iPhone 15 Pro Max 256GB',
        category: 'mobiles',
        subCategory: 'smartphones',
        secondLevelCategory: 'apple',
        brand: 'Apple',
        images: ['/assets/catalog/studio_samsung_galaxy_1797173181534.jpg'],
      }).valid
    ).toBe(false);

    // Reject scooty on motorcycle ad
    expect(
      validateAdImagesClient({
        title: 'Yamaha R15 V4 ABS Motorcycle',
        category: 'vehicles',
        subCategory: 'motorcycles_scooters',
        brand: 'Yamaha',
        images: ['/assets/catalog/studio_modern_scooter_1797173417939.jpg'],
      }).valid
    ).toBe(false);

    // Reject crate fallback upload
    expect(
      validateAdImagesClient({
        title: 'Hero Splendor Bike',
        category: 'vehicles',
        subCategory: 'motorcycles_scooters',
        images: ['/assets/catalog/sub_combo_miscellaneous.jpg'],
      }).valid
    ).toBe(false);

    // Reject duplicate uploaded image across unrelated categories
    expect(
      validateAdImagesClient({
        title: 'Wooden Dining Table',
        category: 'home_furniture',
        images: [SAMPLE_TINY_WEBP],
        existingProducts: [
          {
            id: 'usr-other-ad-1',
            title: 'Honda Civic Car',
            category: 'vehicles',
            images: [SAMPLE_TINY_WEBP],
          } as any,
        ],
      }).valid
    ).toBe(false);

    // Allow legitimate product upload
    expect(
      validateAdImagesClient({
        title: 'Yamaha R15 V4',
        category: 'vehicles',
        subCategory: 'motorcycles_scooters',
        images: [SAMPLE_TINY_WEBP],
      }).valid
    ).toBe(true);
  });

  it('prevents mergeAndDeduplicateProducts from re-injecting legacy combo/crate fallbacks onto cleaned ads', () => {
    const merged = mergeAndDeduplicateProducts({
      canonicalProducts: INITIAL_PRODUCTS.slice(0, 5),
      supplementalProducts: LIVE_SYNCED_ADS,
      syncProducts: [
        {
          ...LIVE_SYNCED_ADS.find((p) => p.id === 'prod-1788891148288')!,
          images: ['/assets/catalog/sub_combo_miscellaneous.jpg'],
        },
      ],
    });
    const repairedLaptopAd = merged.find((p) => p.id === 'prod-1788891148288');
    expect(repairedLaptopAd).toBeDefined();
    expect(repairedLaptopAd!.images).toEqual(['/assets/catalog/asus_vivobook_i3_1797342205653.jpg']);
    expect(
      sanitizeProductImageArray(['/assets/catalog/sub_combo_miscellaneous.jpg'], {
        category: 'vehicles',
        subCategory: 'motorcycles_scooters',
        adId: 'test-moto',
      })
    ).toEqual([]);
  });

  it('ensures zero off-topic catalog photos (iPhone on Android, bear on seeds, castle on plastic, beach on land, tracksuit/coat-rack on modest fashion, red sneaker on heels, confetti on gifts)', () => {
    const bannedGlobalIds = [
      '1530595467537', // bear
      '1518709268805', // castle
      '1507525428034', // ocean beach waves
      '1515886657613', // basketball tracksuit
      '1567401893414', // western coat rack
    ];
    const iphoneIdsOnAndroid = [
      '1565849904461',
      '1580910051074',
      '1585060544812',
      '1574944985070',
      '1511707171634',
    ];

    for (const p of INITIAL_PRODUCTS) {
      const joined = (p.images || []).join(' ');
      for (const bad of bannedGlobalIds) {
        expect(joined).not.toContain(bad);
      }

      const isIphone =
        p.secondLevelCategory === 'apple' ||
        /\biphone\b/i.test(`${p.title} ${p.brand}`);
      if (p.category === 'mobiles' && p.subCategory === 'smartphones' && !isIphone) {
        for (const badPhone of iphoneIdsOnAndroid) {
          expect(joined).not.toContain(badPhone);
        }
      }

      if (p.id === 'prod-live-fashion-shoes-ladies_heels_flats' || p.id === 'prod-live-fashion-shoes-formal_leather_shoes') {
        expect(joined).not.toContain('1542291026');
      }
      if (p.subCategory === 'gift_items') {
        expect(joined).not.toContain('1513151233558');
      }
    }
  });

  it('supports HEAD method without body on api/products media handler', async () => {
    const productsHandler = (await import('../api/products')).default;
    const headRes: any = {
      statusCode: 200,
      headers: {} as Record<string, string>,
      ended: false,
      setHeader(k: string, v: string) {
        this.headers[k.toLowerCase()] = String(v);
      },
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      end() {
        this.ended = true;
        return this;
      },
      json() {
        return this;
      },
      send() {
        return this;
      },
    };
    await productsHandler({ method: 'HEAD', headers: {}, query: {}, url: '/api/products' }, headRes);
    expect(headRes.statusCode).toBe(200);
    expect(headRes.ended).toBe(true);
    expect(headRes.headers['access-control-allow-methods']).toContain('HEAD');
  });
});

