import React, { useEffect, useRef } from 'react';
import { useMarket } from '../../context/MarketContext';
import { sendLocalBrowserPushNotification } from '../../services/pushNotificationService';
import {
  findSmartNotificationCandidates,
  getSavedSearchEntries,
  getSeenSmartNotifIds,
  markSmartNotifSeen,
  recordUserSearchQuery,
} from '../../utils/smartNotificationMatcher';

/**
 * Watches real user searches and strictly notifies ONLY when a brand-new ad
 * posted by another customer matches a product the user previously searched for.
 * Zero periodic polling, zero promo/offer spam, zero startup repeat banners.
 */
export const SmartNotificationWatcher: React.FC = () => {
  const { products, filters, language, activeTab, currentUser } = useMarket();
  const baselineIdsRef = useRef<Set<string> | null>(null);
  const languageRef = useRef(language);
  languageRef.current = language;
  const currentUserIdRef = useRef(currentUser?.id || '');
  currentUserIdRef.current = currentUser?.id || '';

  // Record real user searches (debounced so partial keystrokes are ignored)
  useEffect(() => {
    const query = String(filters?.searchQuery || '').trim();
    if (query.length < 2) return;
    const timer = window.setTimeout(() => {
      recordUserSearchQuery(query, filters?.category || undefined);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [filters?.searchQuery, filters?.category]);

  // Only fire when a genuinely NEW active ad arrives (never on initial load or polling)
  useEffect(() => {
    if (typeof window === 'undefined' || activeTab === 'admin') return;
    if (!Array.isArray(products) || products.length === 0) return;

    // First populated snapshot establishes the baseline so existing ads NEVER spam notifications
    if (baselineIdsRef.current === null) {
      baselineIdsRef.current = new Set(products.map(p => p?.id).filter(Boolean) as string[]);
      return;
    }

    const newlyAdded = products.filter(p => p && p.id && !baselineIdsRef.current!.has(p.id));
    if (newlyAdded.length === 0) return;

    // Record newly observed IDs immediately so they can never trigger twice
    for (const ad of newlyAdded) {
      baselineIdsRef.current.add(ad.id);
    }

    const savedSearches = getSavedSearchEntries();
    if (savedSearches.length === 0) return;

    const myId = currentUserIdRef.current;
    const fromOtherCustomers = newlyAdded.filter(ad => {
      const sellerId = ad.seller?.id || (ad as any).sellerId || '';
      return !myId || sellerId !== myId;
    });
    if (fromOtherCustomers.length === 0) return;

    const seenIds = getSeenSmartNotifIds();
    const candidates = findSmartNotificationCandidates(
      fromOtherCustomers,
      savedSearches,
      seenIds,
      languageRef.current === 'en' ? 'en' : 'bn'
    );

    const next = candidates[0];
    if (!next) return;

    markSmartNotifSeen(next.dedupKey);
    void sendLocalBrowserPushNotification({
      title: next.title,
      body: next.body,
      url: next.url,
      category: next.category,
      entityId: next.productId,
      dedupKey: next.dedupKey,
    });
  }, [products, activeTab]);

  return null;
};

