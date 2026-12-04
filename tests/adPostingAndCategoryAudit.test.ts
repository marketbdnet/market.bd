import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { CATEGORIES } from '../src/data/categoriesData';
import { getCategoryImageUrl, getSubcategoryImageUrl, SUBCATEGORY_IMAGES } from '../src/utils/categoryImages';

describe('MarketBD 4-Part Audit: Category Box Sizing, Subcategory Images, Bikroy-Style Form & Android Camera', () => {
  it('ensures all 16 main category composite images exist on disk and match uniform 480x360 dimensions', () => {
    expect(CATEGORIES.length).toBe(16);

    for (const cat of CATEGORIES) {
      const imgUrl = getCategoryImageUrl(cat.id, cat.image);
      const relPath = imgUrl.replace(/^\//, '');
      const fullPath = path.join(process.cwd(), relPath);
      expect(fs.existsSync(fullPath), `Missing category image: ${fullPath}`).toBe(true);

      const dims = execSync(`identify -format "%wx%h" "${fullPath}"`, { encoding: 'utf-8' }).trim();
      expect(dims).toBe('480x360');
    }
  });

  it('verifies every subcategory across all 16 categories resolves to an existing non-empty asset on disk', () => {
    let totalSubcategories = 0;

    for (const cat of CATEGORIES) {
      for (const sub of cat.subcategories) {
        totalSubcategories += 1;
        const resolved = getSubcategoryImageUrl(cat.id, sub.id, sub.image);
        expect(resolved, `Missing resolved image for ${cat.id}/${sub.id}`).toBeTruthy();

        const mapped = SUBCATEGORY_IMAGES[sub.id];
        if (mapped) {
          const relPath = mapped.replace(/^\//, '');
          const fullPath = path.join(process.cwd(), relPath);
          expect(fs.existsSync(fullPath), `Missing subcategory image file: ${fullPath}`).toBe(true);
          const stats = fs.statSync(fullPath);
          expect(stats.size).toBeGreaterThan(5000);
        }
      }
    }

    expect(totalSubcategories).toBe(95);
  });

  it('implements Bikroy-style simplified Ad Posting form with Take Photo, Upload Photo, no alert(), and Admin approval flow', () => {
    const formSource = fs.readFileSync(path.join(process.cwd(), 'src/components/Forms/CategoryForms.tsx'), 'utf-8');

    expect(formSource).not.toContain('alert(');
    expect(formSource).toContain('android-camera-file-input');
    expect(formSource).toContain('capture="environment"');
    expect(formSource).toContain('android-gallery-file-input');
    expect(formSource).toContain('Take Photo');
    expect(formSource).toContain('Upload Photo');
    expect(formSource).toContain('LiveCameraModal');
    expect(formSource).toContain('getCategoryImageUrl');
    expect(formSource).toContain('showMoreAdOptions');
    expect(formSource).toContain('setStep(4)');

    // Clean Bikroy-style sequence upfront: Photos -> Title -> Condition -> Price -> Description -> Optional Specs Drawer -> Location
    const idxTitle = formSource.indexOf('id="ad-title-input"');
    const idxPrice = formSource.indexOf("placeholder={language === 'bn' ? 'যেমন: 45000'");
    const idxDesc = formSource.indexOf('value={description}');
    const idxToggle = formSource.indexOf('{showMoreAdOptions && (');
    const idxBrandInsideDrawer = formSource.indexOf('fieldLabels.brandLabelBn', idxToggle);
    const idxLocation = formSource.indexOf('aria-label="Division"');

    expect(idxTitle).toBeGreaterThan(-1);
    expect(idxPrice).toBeGreaterThan(idxTitle);
    expect(idxDesc).toBeGreaterThan(idxPrice);
    expect(idxToggle).toBeGreaterThan(idxDesc);
    expect(idxBrandInsideDrawer).toBeGreaterThan(idxToggle);
    expect(idxLocation).toBeGreaterThan(idxBrandInsideDrawer);
  });

  it('configures Android MainActivity and Manifest for direct native Camera capture & runtime permission', () => {
    const manifestSource = fs.readFileSync(path.join(process.cwd(), 'android/app/src/main/AndroidManifest.xml'), 'utf-8');
    const mainActivitySource = fs.readFileSync(path.join(process.cwd(), 'android/app/src/main/java/com/marketbd/app/MainActivity.java'), 'utf-8');

    expect(manifestSource).toContain('android.media.action.IMAGE_CAPTURE');
    expect(manifestSource).toContain('android.permission.CAMERA');
    expect(mainActivitySource).toContain('currentCameraPhotoPath');
    expect(mainActivitySource).toContain('cameraPermissionLauncher');
    expect(mainActivitySource).toContain('isCaptureEnabled()');
    expect(mainActivitySource).toContain('onPermissionRequest');
    expect(mainActivitySource).not.toContain('"captured_image.jpg"');
  });
});
