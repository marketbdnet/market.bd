import { normalizeCategoryId } from './categoryMapping';
import { isValidGameSlug } from '../games/config/gamesCatalog';

export type AppRouteTab =
  | 'home'
  | 'search'
  | 'product-details'
  | 'post-ad'
  | 'chat'
  | 'compare'
  | 'dashboard'
  | 'admin'
  | 'help'
  | 'about'
  | 'privacy'
  | 'terms'
  | 'games';

export interface ParsedAppRoute {
  tab: AppRouteTab;
  productIdOrSlug?: string;
  category?: string;
  subCategory?: string;
  query?: string;
  gameSlug?: string | null;
  threadId?: string;
  dashboardSubTab?: 'ads' | 'payments' | 'notifications' | 'profile';
}

function normalizeRouteSegments(rawPath: string): { path: string; search: string } {
  const withoutOrigin = String(rawPath || '')
    .trim()
    .replace(/^https?:\/\/[^/#?]+/i, '');
  const [pathPart, queryPart = ''] = withoutOrigin.split('?');
  let clean = pathPart.replace(/\/+$/, '') || '/';
  if (!clean.startsWith('/')) clean = `/${clean}`;
  clean = clean.replace(/\/(index|about|contact|privacy|privacy-policy|terms|terms-of-service|help|games|search|all-ads|admin|post-ad|chat|compare|dashboard)\.html$/i, '/$1');
  if (clean === '/index') clean = '/';
  return { path: clean, search: queryPart ? `?${queryPart}` : '' };
}

export function parseAppRoute(
  pathname: string = '/',
  search: string = '',
  hash: string = ''
): ParsedAppRoute {
  const trimmedHash = String(hash || '').trim();
  const useHash = trimmedHash.startsWith('#/');

  const effective = useHash
    ? normalizeRouteSegments(trimmedHash.slice(1))
    : normalizeRouteSegments(pathname);

  const effectiveSearch = useHash && effective.search ? effective.search : search;
  const params = new URLSearchParams(effectiveSearch.startsWith('?') ? effectiveSearch.slice(1) : effectiveSearch);
  const pathLower = effective.path.toLowerCase();

  if (
    pathLower === '/admin' ||
    pathLower.startsWith('/admin/') ||
    pathLower === '/adminlogin' ||
    pathLower.includes('adminlogin')
  ) {
    return { tab: 'admin' };
  }

  if (pathLower === '/about' || pathLower === '/contact') {
    return { tab: 'about' };
  }

  if (pathLower === '/privacy' || pathLower === '/privacy-policy') {
    return { tab: 'privacy' };
  }

  if (pathLower === '/terms' || pathLower === '/terms-of-service') {
    return { tab: 'terms' };
  }

  if (pathLower === '/help') {
    return { tab: 'help' };
  }

  if (pathLower === '/games' || pathLower.startsWith('/games/')) {
    const candidate = pathLower.startsWith('/games/') ? pathLower.slice('/games/'.length).split('/')[0] : '';
    const gameSlug = candidate && isValidGameSlug(candidate) ? candidate : null;
    return { tab: 'games', gameSlug };
  }

  if (pathLower === '/post-ad' || pathLower === '/post') {
    return { tab: 'post-ad' };
  }

  if (pathLower === '/compare') {
    return { tab: 'compare' };
  }

  if (pathLower === '/chat' || pathLower.startsWith('/chat/')) {
    const threadRaw = pathLower.startsWith('/chat/')
      ? effective.path.slice('/chat/'.length).split('/')[0]
      : '';
    return {
      tab: 'chat',
      threadId: threadRaw ? decodeURIComponent(threadRaw).trim() : undefined,
    };
  }

  if (pathLower === '/dashboard' || pathLower.startsWith('/dashboard/')) {
    const sub = pathLower.startsWith('/dashboard/')
      ? pathLower.slice('/dashboard/'.length).split('/')[0]
      : '';
    let dashboardSubTab: ParsedAppRoute['dashboardSubTab'] = 'notifications';
    if (sub === 'payments') dashboardSubTab = 'payments';
    else if (sub === 'ads' || sub === 'my-ads') dashboardSubTab = 'ads';
    else if (sub === 'security' || sub === 'profile' || sub === 'verification') dashboardSubTab = 'profile';
    return { tab: 'dashboard', dashboardSubTab };
  }

  if (pathLower.startsWith('/ad/') || pathLower.startsWith('/product/')) {
    const prefixLen = pathLower.startsWith('/ad/') ? '/ad/'.length : '/product/'.length;
    const rawSlug = effective.path.slice(prefixLen).split('/')[0];
    const decoded = rawSlug ? decodeURIComponent(rawSlug).trim() : '';
    if (decoded) {
      return { tab: 'product-details', productIdOrSlug: decoded };
    }
    return { tab: 'home' };
  }

  if (pathLower.startsWith('/category/')) {
    const rawCat = effective.path.slice('/category/'.length).split('/')[0];
    const decodedCat = rawCat ? decodeURIComponent(rawCat).trim().toLowerCase() : '';
    const subCat = (params.get('subCategory') || params.get('sub') || '').trim();
    const mappedCat =
      !decodedCat || decodedCat === 'all' ? '' : normalizeCategoryId(decodedCat);
    return {
      tab: 'search',
      category: mappedCat,
      ...(subCat ? { subCategory: subCat } : {}),
    };
  }

  if (pathLower === '/search' || pathLower === '/all-ads' || pathLower === '/ads') {
    const rawCat = (params.get('category') || '').trim();
    const subCat = (params.get('subCategory') || params.get('sub') || '').trim();
    const query = (params.get('q') || params.get('query') || '').trim();
    return {
      tab: 'search',
      ...(rawCat ? { category: rawCat === 'all' ? '' : normalizeCategoryId(rawCat) } : {}),
      ...(subCat ? { subCategory: subCat } : {}),
      ...(query ? { query } : {}),
    };
  }

  // Query-based search on root URL (e.g. /?q=iphone or /?category=mobiles)
  const rootQuery = (params.get('q') || '').trim();
  const rootCategory = (params.get('category') || '').trim();
  if (rootQuery || rootCategory) {
    return {
      tab: 'search',
      ...(rootCategory ? { category: rootCategory === 'all' ? '' : normalizeCategoryId(rootCategory) } : {}),
      ...(rootQuery ? { query: rootQuery } : {}),
    };
  }

  return { tab: 'home' };
}
