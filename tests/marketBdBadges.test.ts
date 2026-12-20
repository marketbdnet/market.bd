import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  BADGE_DEFINITIONS,
  BADGE_ORDER,
  resolveAdBadges,
  resolveListingBadges,
  resolveSellerTrusted,
} from '../src/components/Badges/MarketBdBadges';

const ROOT = process.cwd();

describe('MarketBD official four-badge visual assets & resolvers', () => {
  it('provides four separate generated 3D artwork assets under public/assets/badges', () => {
    for (const type of BADGE_ORDER) {
      const def = BADGE_DEFINITIONS[type];
      const absPath = path.join(ROOT, 'public', def.artworkAssetPath.replace(/^\//, ''));
      expect(fs.existsSync(absPath), `missing artwork ${absPath}`).toBe(true);
      const stat = fs.statSync(absPath);
      expect(stat.size).toBeGreaterThan(50_000);
    }
  });

  it('provides four clean scalable SVG vector files with real vector paths & gradients (no raster wrappers)', () => {
    for (const type of BADGE_ORDER) {
      const def = BADGE_DEFINITIONS[type];
      const absPath = path.join(ROOT, 'public', def.svgAssetPath.replace(/^\//, ''));
      expect(fs.existsSync(absPath), `missing svg ${absPath}`).toBe(true);
      const svg = fs.readFileSync(absPath, 'utf8');
      expect(svg).toContain('<svg');
      expect(svg).toContain('viewBox="0 0 120 120"');
      expect(svg).toMatch(/<(linear|radial)Gradient/);
      expect(svg).toMatch(/<(path|polygon|circle)/);
      expect(svg).not.toMatch(/<image\b/i);
      expect(svg).not.toMatch(/data:image\//i);
    }
  });

  it('provides four Android VectorDrawable XML resources under android/app/src/main/res/drawable', () => {
    for (const type of BADGE_ORDER) {
      const def = BADGE_DEFINITIONS[type];
      const absPath = path.join(
        ROOT,
        'android/app/src/main/res/drawable',
        `${def.androidDrawable}.xml`
      );
      expect(fs.existsSync(absPath), `missing android drawable ${absPath}`).toBe(true);
      const xml = fs.readFileSync(absPath, 'utf8');
      expect(xml).toContain('<vector');
      expect(xml).toContain('android:viewportWidth="120"');
      expect(xml).toContain('android:viewportHeight="120"');
      expect(xml).toContain('<path');
    }
  });

  it('resolves ELITE, SPOTLIGHT, TOP RANK, and TRUSTED badges accurately from product data', () => {
    expect(
      resolveListingBadges({ isFeatured: true, adType: 'regular' })
    ).toEqual(['elite']);

    expect(
      resolveListingBadges({ isUrgent: true, adType: 'urgent' })
    ).toEqual(['spotlight']);

    expect(
      resolveListingBadges({ adType: 'top_ad' })
    ).toEqual(['top_rank']);

    expect(
      resolveSellerTrusted({ isVerified: true })
    ).toBe(true);

    expect(
      resolveAdBadges({
        adType: 'top_ad',
        isFeatured: true,
        isFlashSale: true,
        seller: { isVerified: true } as any,
      })
    ).toEqual(['elite', 'spotlight', 'top_rank', 'trusted']);

    expect(
      resolveAdBadges({
        adType: 'regular',
        seller: { isVerified: false, badge: '' } as any,
      })
    ).toEqual([]);
  });
});
