import { Product } from '../types/index.js';
import { isProductPublicActive } from './productStatus.js';
import { KNOWN_JUNK_PRODUCT_IDS } from './knownJunkProductIds.js';

const JUNK_ID_SET = new Set(KNOWN_JUNK_PRODUCT_IDS);

// Logical related category clusters used ONLY as a secondary fallback
// when exact category/subcategory matches are fewer than the desired limit.
const RELATED_CATEGORY_CLUSTERS: Record<string, string[]> = {
  mobiles: ['electronics', 'books_sports', 'services'],
  electronics: ['mobiles', 'home_furniture', 'business_equipment'],
  vehicles: ['repair_construction', 'business_equipment', 'services'],
  property: ['home_furniture', 'repair_construction', 'services'],
  home_furniture: ['electronics', 'property', 'baby_kids'],
  fashion: ['health_beauty', 'baby_kids', 'books_sports'],
  health_beauty: ['fashion', 'baby_kids'],
  services: ['repair_construction', 'business_industry', 'jobs'],
  repair_construction: ['vehicles', 'property', 'business_equipment', 'services'],
  business_equipment: ['business_industry', 'electronics', 'repair_construction'],
  books_sports: ['baby_kids', 'electronics', 'fashion'],
  baby_kids: ['fashion', 'books_sports', 'home_furniture'],
  agriculture: ['animal_pets', 'business_industry', 'food'],
  animal_pets: ['agriculture'],
  jobs: ['services', 'business_industry'],
  business_industry: ['business_equipment', 'services', 'jobs'],
};

function norm(value?: string | null): string {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function tokenizeTitle(value?: string | null): string[] {
  return norm(value)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(token => token.length >= 3);
}

function buildDedupeFingerprint(product: Product): string {
  const titleKey = norm(product.titleBn || product.title);
  const priceKey = Number(product.price || 0);
  const catKey = norm(product.category);
  return `${catKey}::${titleKey}::${priceKey}`;
}

export interface ScoredSimilarProduct {
  product: Product;
  score: number;
  tier: 'exact_sub' | 'same_category' | 'related_category' | 'general_active';
}

export function getSimilarProducts(
  currentProduct: Product | null | undefined,
  allProducts: Product[],
  limit = 8
): Product[] {
  if (!currentProduct || !Array.isArray(allProducts) || allProducts.length === 0) {
    return [];
  }

  const currentId = String(currentProduct.id || '').trim();
  const currentSlug = norm(currentProduct.slug);
  const currentCategory = norm(currentProduct.category);
  const currentSubCategory = norm(currentProduct.subCategory);
  const currentSecondLevel = norm(currentProduct.secondLevelCategory);
  const currentBrand = norm(currentProduct.brand);
  const currentModel = norm(currentProduct.model);
  const currentDivision = norm(currentProduct.location?.division);
  const currentDistrict = norm(currentProduct.location?.district);
  const currentThana = norm(currentProduct.location?.thana);
  const currentPrice = Number(currentProduct.price || 0);
  const currentTitleTokens = new Set(tokenizeTitle(currentProduct.title));
  const currentFingerprint = buildDedupeFingerprint(currentProduct);
  const relatedCats = new Set(RELATED_CATEGORY_CLUSTERS[currentCategory] || []);

  const seenIds = new Set<string>(currentId ? [currentId] : []);
  const seenFingerprints = new Set<string>([currentFingerprint]);
  const scored: ScoredSimilarProduct[] = [];

  for (const candidate of allProducts) {
    if (!candidate || !candidate.id) continue;
    const candId = String(candidate.id).trim();
    if (!candId || seenIds.has(candId) || JUNK_ID_SET.has(candId)) continue;
    if (currentSlug && norm(candidate.slug) === currentSlug) continue;

    // Strictly allow ONLY Active & Approved ads
    if (!isProductPublicActive(candidate)) continue;

    // Prevent duplicate ads with identical title + price + category
    const fp = buildDedupeFingerprint(candidate);
    if (seenFingerprints.has(fp)) continue;

    seenIds.add(candId);
    seenFingerprints.add(fp);

    const candCat = norm(candidate.category);
    const candSub = norm(candidate.subCategory);
    const candSecond = norm(candidate.secondLevelCategory);
    const candBrand = norm(candidate.brand);
    const candModel = norm(candidate.model);
    const candTitle = norm(candidate.title);
    const candPrice = Number(candidate.price || 0);

    let score = 0;
    let tier: ScoredSimilarProduct['tier'] = 'general_active';

    if (currentCategory && candCat === currentCategory) {
      score += 100;
      tier = 'same_category';

      if (currentSubCategory && candSub && candSub === currentSubCategory) {
        score += 75;
        tier = 'exact_sub';
      }

      if (currentSecondLevel && candSecond && candSecond === currentSecondLevel) {
        score += 45;
      }
    } else if (relatedCats.has(candCat)) {
      score += 24;
      tier = 'related_category';
    }

    // Brand & Model similarity
    if (currentBrand) {
      if (candBrand && candBrand === currentBrand) {
        score += 34;
      } else if (candTitle.includes(currentBrand)) {
        score += 18;
      }
    }

    if (currentModel) {
      if (candModel && candModel === currentModel) {
        score += 28;
      } else if (candTitle.includes(currentModel)) {
        score += 14;
      }
    }

    // Location proximity (Thana > District > Division)
    const candThana = norm(candidate.location?.thana);
    const candDistrict = norm(candidate.location?.district);
    const candDivision = norm(candidate.location?.division);

    if (currentThana && candThana && candThana === currentThana) {
      score += 24;
    } else if (currentDistrict && candDistrict && candDistrict === currentDistrict) {
      score += 16;
    } else if (currentDivision && candDivision && candDivision === currentDivision) {
      score += 8;
    }

    // Close price range bonus
    if (currentPrice > 0 && candPrice > 0) {
      const ratio = Math.abs(candPrice - currentPrice) / currentPrice;
      if (ratio <= 0.2) {
        score += 22;
      } else if (ratio <= 0.4) {
        score += 14;
      } else if (ratio <= 0.7) {
        score += 7;
      }
    }

    // Meaningful title keyword overlap (only counted within same or related category so unrelated categories don't jump ahead)
    if (tier !== 'general_active' && currentTitleTokens.size > 0) {
      const candTokens = tokenizeTitle(candidate.title);
      let overlap = 0;
      for (const tok of candTokens) {
        if (currentTitleTokens.has(tok)) overlap += 1;
      }
      score += Math.min(overlap * 4, 16);
    }

    // Slight boost for featured/urgent within the same relevance tier
    if (candidate.adType === 'featured' || candidate.isFeatured) score += 2;
    if (candidate.adType === 'urgent' || candidate.isUrgent) score += 1;

    scored.push({ product: candidate, score, tier });
  }

  // Sort strictly by tier relevance & score descending, then newest postedAt descending
  const tierRank: Record<ScoredSimilarProduct['tier'], number> = {
    exact_sub: 4,
    same_category: 3,
    related_category: 2,
    general_active: 1,
  };

  scored.sort((a, b) => {
    const tDiff = tierRank[b.tier] - tierRank[a.tier];
    if (tDiff !== 0) return tDiff;
    if (b.score !== a.score) return b.score - a.score;
    const tA = new Date(a.product.postedAt || 0).getTime() || 0;
    const tB = new Date(b.product.postedAt || 0).getTime() || 0;
    return tB - tA;
  });

  // Prefer exact_sub + same_category + related_category; only backfill with general_active if still short of limit
  const relevant = scored.filter(item => item.tier !== 'general_active');
  if (relevant.length >= limit) {
    return relevant.slice(0, limit).map(item => item.product);
  }

  return scored.slice(0, limit).map(item => item.product);
}
