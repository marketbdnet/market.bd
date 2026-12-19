import React, { useEffect, useRef } from 'react';
import { useMarket } from '../../context/MarketContext';
import { sendLocalBrowserPushNotification } from '../../services/pushNotificationService';
import {
  findSmartNotificationCandidates,
  getSavedSearchEntries,
  getSeenSmartNotifIds,
  LAST_SMART_NOTIF_AT_KEY,
  markSmartNotifSeen,
  recordUserSearchQuery,
} from '../../utils/smartNotificationMatcher';
import { storage } from '../../utils/storage';

const MIN_INTERVAL_MS = 2 * 60 * 1000; // At most 1 smart notification per 2 minutes

/**
 * Watches real user searches and live marketplace inventory to deliver timely online
 * in-app + browser notifications for real search-matched ads and genuine active offers.
 */
export const SmartNotificationWatcher: React.FC = () => {
  const { products, filters, language, activeTab } = useMarket();
  const productsRef = useRef(products);
  productsRef.current = products;
  const languageRef = useRef(language);
  languageRef.current = language;

  // Record real user searches (debounced so partial keystrokes are ignored)
  useEffect(() => {
    const query = String(filters?.searchQuery || '').trim();
    if (query.length < 2) return;
    const timer = window.setTimeout(() => {
      recordUserSearchQuery(query, filters?.category || undefined);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [filters?.searchQuery, filters?.category]);

  // Periodically check for real search-matched ads & live offers when online
  useEffect(() => {
    if (typeof window === 'undefined' || activeTab === 'admin') return;

    const tryEmitNotification = (ignoreCooldown = false) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const list = productsRef.current;
      if (!Array.isArray(list) || list.length === 0) return;

      const lastRaw = storage.getItem(LAST_SMART_NOTIF_AT_KEY);
      const lastAt = lastRaw ? Number(JSON.parse(lastRaw)) : 0;
      if (!ignoreCooldown && Number.isFinite(lastAt) && Date.now() - lastAt < MIN_INTERVAL_MS) {
        return;
      }

      const savedSearches = getSavedSearchEntries();
      const seenIds = getSeenSmartNotifIds();
      const candidates = findSmartNotificationCandidates(
        list,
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
    };

    const initialTimer = window.setTimeout(() => tryEmitNotification(false), 6000);
    const intervalId = window.setInterval(() => tryEmitNotification(false), 90_000);
    const onOnline = () => window.setTimeout(() => tryEmitNotification(false), 2500);

    window.addEventListener('online', onOnline);
    window.addEventListener('marketbd:app_resumed', onOnline);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('marketbd:app_resumed', onOnline);
    };
  }, [activeTab]);

  return null;
};
