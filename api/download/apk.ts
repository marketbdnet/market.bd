import type { VercelRequest, VercelResponse } from '@vercel/node';
import fs from 'fs';
import path from 'path';
import { fetchWithTimeout } from '../_lib/http.js';
import iosDownloadHandler from '../_lib/downloadIos.js';
import { isProbeDownloadRequest, recordAppDownload } from '../_lib/trafficStore.js';

const FIRESTORE_APP_RELEASE_URL =
  'https://firestore.googleapis.com/v1/projects/marketbdnet/databases/ai-studio-marketbd-e9d78a50-31b3-4710-aacd-29787fa11707/documents/settings/app_release';

const GITHUB_RELEASE_API_URL =
  'https://api.github.com/repos/marketbdnet/market.bd/releases/tags/latest-apk';
const GITHUB_RELEASE_APK_DIRECT_URL =
  'https://github.com/marketbdnet/market.bd/releases/download/latest-apk/MarketBD.apk';

interface CachedGitHubApkInfo {
  expiresAt: number;
  url: string | null;
  sizeBytes: number | null;
  fileName: string;
}

let githubApkCache: CachedGitHubApkInfo | null = null;

export function clearGitHubApkCacheForTest(): void {
  githubApkCache = null;
}

export async function getGitHubReleaseApkInfo(): Promise<{
  url: string;
  sizeBytes: number | null;
  fileName: string;
} | null> {
  const now = Date.now();
  if (githubApkCache && githubApkCache.expiresAt > now) {
    return githubApkCache.url
      ? {
          url: githubApkCache.url,
          sizeBytes: githubApkCache.sizeBytes,
          fileName: githubApkCache.fileName
        }
      : null;
  }

  try {
    const apiResp = await fetchWithTimeout(
      GITHUB_RELEASE_API_URL,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'MarketBD-APK-Resolver/1.0'
        }
      },
      5000
    );
    if (apiResp.ok) {
      const json: any = await apiResp.json();
      const assets: any[] = Array.isArray(json?.assets) ? json.assets : [];
      const apkAsset =
        assets.find((a) => String(a?.name || '').toLowerCase() === 'marketbd.apk') ||
        assets.find((a) => String(a?.name || '').toLowerCase().endsWith('.apk'));
      const downloadUrl = normalizeExternalApkUrl(apkAsset?.browser_download_url);
      if (downloadUrl) {
        const sizeBytes =
          typeof apkAsset?.size === 'number' && apkAsset.size > 0 ? apkAsset.size : null;
        const fileName = String(apkAsset?.name || 'MarketBD.apk');
        githubApkCache = {
          expiresAt: now + 60_000,
          url: downloadUrl,
          sizeBytes,
          fileName
        };
        return { url: downloadUrl, sizeBytes, fileName };
      }
    }
  } catch {
    // Fallback to direct HEAD check below
  }

  try {
    const headResp = await fetchWithTimeout(
      GITHUB_RELEASE_APK_DIRECT_URL,
      { method: 'HEAD', redirect: 'manual' },
      5000
    );
    if (headResp.ok || (headResp.status >= 300 && headResp.status < 400)) {
      const lenHeader = headResp.headers.get('content-length');
      const parsedLen = lenHeader ? Number(lenHeader) : null;
      const sizeBytes = Number.isFinite(parsedLen) && (parsedLen ?? 0) > 0 ? parsedLen : null;
      githubApkCache = {
        expiresAt: now + 60_000,
        url: GITHUB_RELEASE_APK_DIRECT_URL,
        sizeBytes,
        fileName: 'MarketBD.apk'
      };
      return {
        url: GITHUB_RELEASE_APK_DIRECT_URL,
        sizeBytes,
        fileName: 'MarketBD.apk'
      };
    }
  } catch {
    // Release unavailable
  }

  githubApkCache = {
    expiresAt: now + 2_000,
    url: null,
    sizeBytes: null,
    fileName: 'MarketBD.apk'
  };
  return null;
}

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) return (val.arrayValue?.values || []).map(decodeFirestoreValue);
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const k of Object.keys(fields)) out[k] = decodeFirestoreValue(fields[k]);
    return out;
  }
  return val;
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.startsWith('127.') ||
    h.startsWith('10.') ||
    h.startsWith('169.254.') ||
    h.startsWith('192.168.')
  ) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const oct = Number(m172[1]);
    if (oct >= 16 && oct <= 31) return true;
  }
  return false;
}

export function normalizeExternalApkUrl(rawUrl?: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const url = rawUrl.trim();
  if (!url || !/^https?:\/\//i.test(url)) return null;

  // Prevent redirect loop or internal metadata SSRF
  try {
    const parsed = new URL(url);
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return null;
    }
    if (parsed.pathname.startsWith('/api/download/apk') || parsed.pathname === '/MarketBD.apk') {
      return null;
    }
  } catch {
    return null;
  }

  // Google Drive direct download conversion
  const gDriveMatch1 = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (gDriveMatch1?.[1]) {
    return `https://drive.google.com/uc?export=download&id=${gDriveMatch1[1]}&confirm=t`;
  }
  const gDriveMatch2 = url.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/i);
  if (gDriveMatch2?.[1]) {
    return `https://drive.google.com/uc?export=download&id=${gDriveMatch2[1]}&confirm=t`;
  }

  if (url.includes('dropbox.com')) {
    return url.replace('dl=0', 'dl=1');
  }

  if (url.includes('github.com') && url.includes('/blob/')) {
    return url.replace('github.com', 'raw.githubusercontent.com').replace('/blob/', '/');
  }

  if ((url.includes('1drv.ms') || url.includes('onedrive.live.com')) && !url.includes('download=1')) {
    return url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
  }

  return url;
}

export async function getConfiguredExternalApkUrl(): Promise<string | null> {
  const envUrl = normalizeExternalApkUrl(process.env.APK_DOWNLOAD_URL);
  if (envUrl) return envUrl;

  try {
    const resp = await fetchWithTimeout(FIRESTORE_APP_RELEASE_URL, {
      headers: { Accept: 'application/json' }
    }, 2500);
    if (!resp.ok) return null;

    const json: any = await resp.json();
    const fields = json?.fields || {};
    const releaseObj = fields.value ? decodeFirestoreValue(fields.value) : (() => {
      const obj: Record<string, any> = {};
      for (const k of Object.keys(fields)) obj[k] = decodeFirestoreValue(fields[k]);
      return obj;
    })();

    return normalizeExternalApkUrl(releaseObj?.apkDownloadUrl);
  } catch {
    return null;
  }
}

async function checkStaticApkExistsOnOrigin(req: VercelRequest | any): Promise<string | null> {
  const fromQuery = String(
    Array.isArray(req?.query?.from) ? req.query.from[0] : (req?.query?.from || '')
  ).toLowerCase();
  if (
    fromQuery === 'static' ||
    req?.headers?.['x-marketbd-apk-probe'] === '1' ||
    req?.headers?.['x-skip-static-probe'] === '1'
  ) {
    return null;
  }

  const host = req?.headers?.['x-forwarded-host'] || req?.headers?.host;
  if (!host) return null;
  const proto = String(req?.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const staticUrl = `${proto}://${host}/MarketBD.apk`;

  try {
    const headResp = await fetchWithTimeout(
      staticUrl,
      {
        method: 'HEAD',
        redirect: 'manual',
        headers: { 'x-marketbd-apk-probe': '1' }
      },
      2500
    );
    const contentType = (headResp.headers.get('content-type') || '').toLowerCase();
    if (
      headResp.ok &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/json')
    ) {
      return '/MarketBD.apk';
    }
  } catch {
    // Ignore network probe failures
  }
  return null;
}

export default async function handler(req: VercelRequest | any, res: VercelResponse | any) {
  const reqPath = String(req?.url || '').split('?')[0].toLowerCase();
  const platformHint = String(
    Array.isArray(req?.query?.__platform) ? req.query.__platform[0] : (req?.query?.__platform || '')
  ).toLowerCase();
  if (platformHint === 'ios' || reqPath.endsWith('/ios') || reqPath.endsWith('/marketbd.mobileconfig')) {
    return iosDownloadHandler(req, res);
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const uploadMode =
    String(Array.isArray(req?.query?.mode) ? req.query.mode[0] : (req?.query?.mode || '')).toLowerCase() === 'upload' ||
    reqPath.endsWith('/upload-apk');

  if (req.method === 'POST' && uploadMode) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(413).json({
      ok: false,
      code: 'SERVERLESS_UPLOAD_LIMIT',
      error:
        'Vercel serverless functions restrict direct binary uploads to 4.5 MB. Please upload MarketBD.apk to GitHub Releases or Google Drive and save the link in Admin -> App Update.',
    });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' });
  }

  const queryMode = String(Array.isArray(req?.query?.mode) ? req.query.mode[0] : (req?.query?.mode || '')).toLowerCase();
  const isStatusMode = queryMode === 'status' || String(req?.url || '').split('?')[0].endsWith('/apk-status');
  const requestedFilenameRaw = Array.isArray(req?.query?.filename) ? req.query.filename[0] : req?.query?.filename;
  const requestedFilename = path.basename(String(requestedFilenameRaw || 'MarketBD.apk').trim() || 'MarketBD.apk');

  // 1. Check local filesystem APK (public/, downloads/, or /tmp/ fallback)
  const localCandidates = [
    path.join(process.cwd(), 'public', requestedFilename),
    path.join(process.cwd(), 'public', 'downloads', requestedFilename),
    path.join(process.cwd(), 'public', 'MarketBD.apk'),
    path.join(process.cwd(), 'public', 'downloads', 'MarketBD.apk'),
    '/tmp/MarketBD.apk'
  ];
  const localApkPath = localCandidates.find((p) => {
    try {
      const st = fs.statSync(p);
      return st.isFile() && st.size > 0;
    } catch {
      return false;
    }
  });

  if (isStatusMode) {
    res.setHeader('Cache-Control', 'no-store');
    if (localApkPath) {
      const stat = fs.statSync(localApkPath);
      return res.status(200).json({
        ok: true,
        available: true,
        source: 'local',
        downloadUrl: '/MarketBD.apk',
        fileName: 'MarketBD.apk',
        sizeBytes: stat.size
      });
    }

    const externalUrl = await getConfiguredExternalApkUrl();
    if (externalUrl) {
      return res.status(200).json({
        ok: true,
        available: true,
        source: 'external',
        downloadUrl: '/api/download/apk',
        externalUrl,
        fileName: 'MarketBD.apk',
        sizeBytes: null
      });
    }

    const host = req?.headers?.['x-forwarded-host'] || req?.headers?.host;
    if (host) {
      const proto = String(req?.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim();
      try {
        const headResp = await fetchWithTimeout(
          `${proto}://${host}/MarketBD.apk`,
          { method: 'HEAD', redirect: 'manual', headers: { 'x-marketbd-apk-probe': '1' } },
          3000
        );
        const ct = (headResp.headers.get('content-type') || '').toLowerCase();
        if (headResp.ok && !ct.includes('text/html') && !ct.includes('application/json')) {
          const lenHeader = headResp.headers.get('content-length');
          const sizeBytes = lenHeader ? Number(lenHeader) : null;
          return res.status(200).json({
            ok: true,
            available: true,
            source: 'static',
            downloadUrl: '/MarketBD.apk',
            fileName: 'MarketBD.apk',
            sizeBytes: Number.isFinite(sizeBytes) && (sizeBytes ?? 0) > 0 ? sizeBytes : null
          });
        }
      } catch {
        // Ignore network probe error
      }
    }

    const githubRelease = await getGitHubReleaseApkInfo();
    if (githubRelease) {
      return res.status(200).json({
        ok: true,
        available: true,
        source: 'github_release',
        downloadUrl: '/api/download/apk',
        externalUrl: githubRelease.url,
        fileName: githubRelease.fileName,
        sizeBytes: githubRelease.sizeBytes
      });
    }

    return res.status(200).json({
      ok: true,
      available: false,
      source: 'none',
      downloadUrl: null,
      fileName: 'MarketBD.apk',
      sizeBytes: null
    });
  }

  const recordRealApkDownload = (sourceTag: string) => {
    if (isProbeDownloadRequest(req)) return;
    const ua = String(req?.headers?.['user-agent'] || '');
    const ipHint = String(req?.headers?.['x-forwarded-for'] || req?.socket?.remoteAddress || '').split(',')[0].trim();
    recordAppDownload({
      platform: 'android',
      source: sourceTag,
      ua,
      dedupeKey: ipHint ? `${ipHint}|${ua.slice(0, 60)}` : undefined,
    });
  };

  if (localApkPath) {
    const stat = fs.statSync(localApkPath);
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="MarketBD.apk"');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
    if (req.method === 'HEAD') {
      return res.status(200).end();
    }
    recordRealApkDownload('local_apk');
    const stream = fs.createReadStream(localApkPath);
    return stream.pipe(res);
  }

  // 2. Check configured external URL from env or Firestore settings/app_release
  const externalUrl = await getConfiguredExternalApkUrl();
  if (externalUrl) {
    recordRealApkDownload('external_redirect');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Location', externalUrl);
    return res.status(302).end();
  }

  // 3. Probe static /MarketBD.apk hosted on the CDN edge
  const staticPath = await checkStaticApkExistsOnOrigin(req);
  if (staticPath) {
    recordRealApkDownload('static_redirect');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Location', staticPath);
    return res.status(302).end();
  }

  // 4. Fallback to official GitHub Release (latest-apk/MarketBD.apk)
  const githubRelease = await getGitHubReleaseApkInfo();
  if (githubRelease) {
    recordRealApkDownload('github_release');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Location', githubRelease.url);
    return res.status(302).end();
  }

  // 5. Honest 404 JSON when no APK has been uploaded or linked anywhere
  res.setHeader('Cache-Control', 'no-store');
  return res.status(404).json({
    ok: false,
    error: 'APK_NOT_UPLOADED',
    message: 'MarketBD.apk is not uploaded yet. Upload public/MarketBD.apk or set an external APK download link in Admin -> App Update.'
  });
}
