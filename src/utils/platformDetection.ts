/**
 * Detects whether the app is currently running inside the MarketBD native Android WebView app
 * (distinct from regular desktop or mobile web browsers).
 */
export function isAndroidAppEnvironment(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }

  const ua = (navigator.userAgent || '').toLowerCase();
  const q = (window.location?.search || '').toLowerCase();
  const win = window as unknown as Record<string, unknown>;

  const hasNativeAndroidBridge = Boolean(
    win.MarketBDMedia || win.MarketBDSmsRetriever || win.MarketBDPush
  );

  return (
    hasNativeAndroidBridge ||
    ua.includes('marketbdandroidapp') ||
    q.includes('platform=android') ||
    q.includes('app=android') ||
    (ua.includes('android') && ua.includes('; wv'))
  );
}
