import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { parseAppRoute } from '../src/utils/appRouteResolver';
import { resolveInitialActiveTab } from '../src/utils/adminSessionPersistence';
import { parseNotificationRoute } from '../src/services/pushNotificationService';
import { parseGameSlugFromPath } from '../src/games/context/GameContext';
import presenceHandler from '../api/presence';
import supportAiHandler from '../api/support-ai';
import adminAuthHandler, { signAdminToken } from '../api/admin-auth';
import productByIdHandler from '../api/products/[id]';

function createMockRes() {
  const res: any = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: null as any,
    setHeader(key: string, val: string) {
      this.headers[key.toLowerCase()] = val;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
    send(payload: any) {
      this.body = payload;
      return this;
    },
    end() {
      return this;
    },
  };
  return res;
}

describe('Vercel configuration & serverless function quota', () => {
  it('keeps top-level Vercel API function count <= 12 (Hobby limit) and configures Vite SPA cleanly', () => {
    const apiDir = path.resolve(__dirname, '../api');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('_')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts')) files.push(full);
      }
    };
    walk(apiDir);
    expect(files.length).toBeLessThanOrEqual(12);

    const vercelRaw = fs.readFileSync(path.resolve(__dirname, '../vercel.json'), 'utf-8');
    const vercelCfg = JSON.parse(vercelRaw);
    expect(vercelCfg.framework).toBe('vite');
    expect(vercelCfg.outputDirectory).toBe('dist');
    expect(vercelCfg.cleanUrls).not.toBe(true);

    const rewrites: Array<{ source: string; destination: string }> = vercelCfg.rewrites || [];
    const spaRewrite = rewrites[rewrites.length - 1];
    expect(spaRewrite.destination).toBe('/index.html');

    const spaRegex = new RegExp(`^${spaRewrite.source}$`);

    // Must rewrite ALL SPA routes including dotted product slugs & subroutes
    const spaPaths = [
      '/',
      '/about',
      '/contact',
      '/privacy',
      '/privacy-policy',
      '/terms',
      '/terms-of-service',
      '/help',
      '/search',
      '/all-ads',
      '/post-ad',
      '/chat',
      '/compare',
      '/dashboard',
      '/admin',
      '/games',
      '/games/ludo',
      '/games/snake',
      '/category/mobiles',
      '/category/home_furniture',
      '/ad/prod-1',
      '/ad/1.5-ton-gree-inverter-ac',
      '/ad/samsung-galaxy-s24-v2.0',
      '/product/prod-123',
      '/about.html',
    ];
    for (const p of spaPaths) {
      expect(spaRegex.test(p), `Expected SPA rewrite to match ${p}`).toBe(true);
    }

    // Must NOT hijack static assets, downloads, verification files, or API endpoints
    const excludedPaths = [
      '/api/products',
      '/api/health',
      '/assets/index-123.js',
      '/MarketBD.apk',
      '/MarketBD.mobileconfig',
      '/favicon.ico',
      '/sw.js',
      '/firebase-messaging-sw.js',
      '/manifest.json',
      '/sitemap.xml',
      '/robots.txt',
      '/google8f14e08f091964c1.html',
      '/logo.jpg',
    ];
    for (const p of excludedPaths) {
      expect(spaRegex.test(p), `Expected SPA rewrite NOT to match ${p}`).toBe(false);
    }

    // Required API rewrites must be present before SPA catch-all
    const sources = new Set(rewrites.map((r) => r.source));
    expect(sources.has('/api/health')).toBe(true);
    expect(sources.has('/api/games/health')).toBe(true);
    expect(sources.has('/api/ai-assistant')).toBe(true);
    expect(sources.has('/api/products/:id/view')).toBe(true);
    expect(sources.has('/api/products/:id/comments')).toBe(true);
    expect(sources.has('/api/ad-comments')).toBe(true);
    expect(sources.has('/api/chats')).toBe(true);
    expect(sources.has('/api/chats/:sub*')).toBe(true);
    expect(sources.has('/api/admin/unlock-lockdown')).toBe(true);
    expect(sources.has('/api/sitemap')).toBe(true);
  });
});

describe('Client SPA route resolution', () => {
  it('resolves all static, category, search, product, game, and hash routes without 404 gaps', () => {
    expect(parseAppRoute('/')).toEqual({ tab: 'home' });
    expect(parseAppRoute('/about')).toEqual({ tab: 'about' });
    expect(parseAppRoute('/contact')).toEqual({ tab: 'about' });
    expect(parseAppRoute('/privacy-policy')).toEqual({ tab: 'privacy' });
    expect(parseAppRoute('/terms-of-service')).toEqual({ tab: 'terms' });
    expect(parseAppRoute('/help')).toEqual({ tab: 'help' });
    expect(parseAppRoute('/post-ad')).toEqual({ tab: 'post-ad' });
    expect(parseAppRoute('/compare')).toEqual({ tab: 'compare' });
    expect(parseAppRoute('/admin')).toEqual({ tab: 'admin' });
    expect(parseAppRoute('/games')).toEqual({ tab: 'games', gameSlug: null });
    expect(parseAppRoute('/games/snake')).toEqual({ tab: 'games', gameSlug: 'snake' });
    expect(parseAppRoute('/', '', '#/games/ludo')).toEqual({ tab: 'games', gameSlug: 'ludo' });
    expect(parseAppRoute('/all-ads')).toEqual({ tab: 'search' });
    expect(parseAppRoute('/search', '?q=iphone&category=mobiles')).toEqual({
      tab: 'search',
      category: 'mobiles',
      query: 'iphone',
    });
    expect(parseAppRoute('/category/computers')).toEqual({
      tab: 'search',
      category: 'electronics',
    });
    expect(parseAppRoute('/category/furniture')).toEqual({
      tab: 'search',
      category: 'home_furniture',
    });
    expect(parseAppRoute('/ad/1.5-ton-ac-split')).toEqual({
      tab: 'product-details',
      productIdOrSlug: '1.5-ton-ac-split',
    });
    expect(parseAppRoute('/product/prod-99')).toEqual({
      tab: 'product-details',
      productIdOrSlug: 'prod-99',
    });
    expect(parseAppRoute('/', '', '#/all-ads')).toEqual({ tab: 'search' });
    expect(parseAppRoute('/chat/thread-abc')).toEqual({
      tab: 'chat',
      threadId: 'thread-abc',
    });
    expect(parseAppRoute('/dashboard/payments')).toEqual({
      tab: 'dashboard',
      dashboardSubTab: 'payments',
    });

    expect(resolveInitialActiveTab(null, null, '/games/ludo', '')).toBe('games');
    expect(resolveInitialActiveTab(null, null, '/category/mobiles', '')).toBe('search');
    expect(resolveInitialActiveTab(null, null, '/privacy', '')).toBe('privacy');
    expect(parseGameSlugFromPath('/', '#/games/ludo')).toBe('ludo');
    expect(parseNotificationRoute('/category/mobiles')).toEqual({
      tab: 'search',
      category: 'mobiles',
    });
  });
});

describe('Consolidated serverless API routes (no 404 responses)', () => {
  it('handles /api/health and /api/games/health cleanly', async () => {
    const reqHealth: any = { method: 'GET', url: '/api/health', query: { __route: 'health' }, headers: {} };
    const resHealth = createMockRes();
    await presenceHandler(reqHealth, resHealth);
    expect(resHealth.statusCode).toBe(200);
    expect(resHealth.body?.status).toBe('ok');

    const reqGames: any = { method: 'GET', url: '/api/games/health', query: { __route: 'games-health' }, headers: {} };
    const resGames = createMockRes();
    await presenceHandler(reqGames, resGames);
    expect(resGames.statusCode).toBe(200);
    expect(resGames.body?.success).toBe(true);
  });

  it('handles /api/ai-assistant fallback cleanly', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const req: any = {
      method: 'POST',
      url: '/api/ai-assistant',
      query: { __route: 'ai-assistant' },
      headers: {},
      body: { prompt: 'iPhone price in Dhaka' },
    };
    const res = createMockRes();
    await supportAiHandler(req, res);
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;

    expect(res.statusCode).toBe(200);
    expect(res.body?.success).toBe(true);
    expect(typeof res.body?.reply).toBe('string');
  });

  it('handles /api/admin/roles and /api/admin/session when authorized', () => {
    process.env.ADMIN_PASSWORD = 'test-admin-secret-xyz';
    const token = signAdminToken();
    const reqRoles: any = {
      method: 'GET',
      url: '/api/admin/roles',
      query: { __route: 'roles' },
      headers: { authorization: `Bearer ${token}` },
    };
    const resRoles = createMockRes();
    adminAuthHandler(reqRoles, resRoles);
    expect(resRoles.statusCode).toBe(200);
    expect(resRoles.body?.success).toBe(true);
    expect(Array.isArray(resRoles.body?.roles)).toBe(true);
  });

  it('handles /api/products/:id/view without returning 404 for canonical ads', async () => {
    const { INITIAL_PRODUCTS } = await import('../src/data/mockProducts');
    const sampleId = INITIAL_PRODUCTS[0].id;
    const req: any = {
      method: 'POST',
      url: `/api/products/${encodeURIComponent(sampleId)}/view`,
      query: { id: sampleId, __sub: 'view' },
      headers: {},
    };
    const res = createMockRes();
    await productByIdHandler(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body?.success).toBe(true);
    expect(typeof res.body?.views).toBe('number');
  });
});
