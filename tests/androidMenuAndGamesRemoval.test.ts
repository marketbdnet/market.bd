import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, afterEach, vi } from 'vitest';
import { isAndroidAppEnvironment } from '../src/utils/platformDetection';

describe('Android App vs Website Menu & Games Removal Verification', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('distinguishes Website (desktop/mobile browsers) from Android WebView App accurately', () => {
    // 1. Desktop Browser -> Website (false)
    vi.stubGlobal('window', { location: { search: '' } });
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
    });
    expect(isAndroidAppEnvironment()).toBe(false);

    // 2. Mobile Chrome Browser -> Website (false)
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36',
    });
    expect(isAndroidAppEnvironment()).toBe(false);

    // 3. Official MarketBD Android App -> Android App (true)
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36 MarketBDAndroidApp/2.6.0',
    });
    expect(isAndroidAppEnvironment()).toBe(true);

    // 4. Generic Android WebView (; wv) -> Android App (true)
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A546E; wv) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
    });
    expect(isAndroidAppEnvironment()).toBe(true);

    // 5. Native JS bridge present -> Android App (true)
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0.0.0 Mobile' });
    vi.stubGlobal('window', { location: { search: '' }, MarketBDMedia: {} });
    expect(isAndroidAppEnvironment()).toBe(true);
  });

  it('removes Games from both Website and Android App navigation while preserving Website APK/iOS Download and Running Ads', () => {
    const root = process.cwd();
    const navbarSrc = fs.readFileSync(path.join(root, 'src/components/Navbar/Navbar.tsx'), 'utf8');
    const tickerSrc = fs.readFileSync(path.join(root, 'src/components/Navbar/Live3DTickerBar.tsx'), 'utf8');
    const footerSrc = fs.readFileSync(path.join(root, 'src/components/Footer/Footer.tsx'), 'utf8');
    const sitemapSrc = fs.readFileSync(path.join(root, 'public/sitemap.xml'), 'utf8');

    // Games must be completely absent from UI navigation & sitemap
    expect(navbarSrc).not.toContain('Gamepad2');
    expect(navbarSrc).not.toContain("setActiveTab('games')");
    expect(navbarSrc).not.toContain('>Games<');
    expect(footerSrc).not.toContain('Games');
    expect(sitemapSrc).not.toContain('/games');

    // Android App upper Menu APK/iOS Download must be plain text only (zero icon/symbol/logo)
    const androidUpperMatches = navbarSrc.match(/\{isAndroidApp && \([\s\S]*?<\/button>\s*\)\}/g) || [];
    expect(androidUpperMatches.length).toBe(2);
    for (const block of androidUpperMatches) {
      expect(block).toMatch(/>\s*APK\/iOS Download\s*</);
      expect(block).not.toContain('<svg');
      expect(block).not.toContain('<Download');
      expect(block).not.toContain('<Smartphone');
    }

    // Drawer 2B and Live3DTickerBar right-edge APK/iOS Download remain intact for Website (!isAndroidApp)
    expect(navbarSrc).toContain('{!isAndroidApp && (');
    expect(tickerSrc).toContain('{!isAndroidApp && systemNotice.showAppPromo !== false && (');
    // Running Ads marquee remains enabled for both Website and Android App
    expect(tickerSrc).toContain('animate-marquee');
    expect(tickerSrc).toContain('tickerItems');
  });
});
