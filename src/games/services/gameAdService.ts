import { DEFAULT_GAME_AD_CONFIG } from '../config/gamesCatalog';
import { GameAdAttemptResult, GameAdConfig, GameAdPlacement, GameSlug } from '../types';

/**
 * Policy-compliant Advertising Abstraction Layer for MarketBD Games.
 *
 * Strictly disabled by default (`masterEnabled: false`) until:
 * 1. Web: Google AdSense H5 Games Ads publisher approval & placement code is integrated.
 * 2. Android: Google AdMob WebView API for Ads is natively integrated & approved.
 *
 * Never invents impressions, clicks, or revenue and never interrupts active gameplay.
 */
class GameAdService {
  private config: GameAdConfig = { ...DEFAULT_GAME_AD_CONFIG };

  public getConfig(): GameAdConfig {
    return {
      ...this.config,
      webProvider: { ...this.config.webProvider },
      androidProvider: { ...this.config.androidProvider },
    };
  }

  public isAndroidWebViewEnvironment(): boolean {
    if (typeof window === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /MarketBDAndroidApp|; wv\)/i.test(ua);
  }

  public getActiveEnvironmentProviderLabel(language: 'bn' | 'en'): string {
    const isAndroid = this.isAndroidWebViewEnvironment();
    if (isAndroid) {
      return language === 'bn'
        ? 'অ্যান্ড্রয়েড AdMob WebView অ্যাডাপ্টার (নিষ্ক্রিয় — অনুমোদন বাকি)'
        : 'Android AdMob WebView Adapter (Disabled — Pending Approval)';
    }
    return language === 'bn'
      ? 'ওয়েব AdSense H5 Games অ্যাডাপ্টার (নিষ্ক্রিয় — অনুমোদন বাকি)'
      : 'Web AdSense H5 Games Adapter (Disabled — Pending Approval)';
  }

  public async requestNaturalTransitionAd(
    placement: GameAdPlacement,
    _gameSlug: GameSlug,
    isActivelyPlaying: boolean
  ): Promise<GameAdAttemptResult> {
    if (isActivelyPlaying) {
      return {
        shown: false,
        provider: 'none',
        reason: 'mid_gameplay_prohibited',
      };
    }

    if (!this.config.masterEnabled) {
      return {
        shown: false,
        provider: 'none',
        reason: 'ads_disabled_by_default',
      };
    }

    const activeProvider = this.isAndroidWebViewEnvironment()
      ? this.config.androidProvider
      : this.config.webProvider;

    if (!activeProvider.approved || !activeProvider.configured) {
      return {
        shown: false,
        provider: activeProvider.provider,
        reason: 'provider_not_approved',
      };
    }

    if (
      this.config.interstitialOnlyAtNaturalTransitions &&
      placement !== 'between_rounds' &&
      placement !== 'level_complete' &&
      placement !== 'rewarded_continue'
    ) {
      return {
        shown: false,
        provider: activeProvider.provider,
        reason: 'placement_unavailable',
      };
    }

    return {
      shown: false,
      provider: activeProvider.provider,
      reason: 'provider_not_approved',
    };
  }
}

export const gameAdService = new GameAdService();
