import { Product } from '../types';
import { PaymentRecord } from '../types/payment';

/**
 * Computes real verified platform revenue ONLY from actual approved/paid deposits
 * (`PaymentRecord` with `status === 'paid'` and positive `submittedAmount`).
 * Never fabricates or counts unverified `product.paymentInfo` or seeded/demo ads.
 */
export function calculateRealVerifiedRevenue(
  _products: Product[],
  payments: PaymentRecord[]
): number {
  const seenKeys = new Set<string>();
  let paidTotal = 0;

  for (const p of payments || []) {
    if (!p || p.status !== 'paid') continue;
    const amount = Number(p.submittedAmount) || 0;
    if (amount <= 0) continue;

    const dedupKey =
      String(p.paymentId || '').trim() ||
      `${String(p.paymentMethod || '').toLowerCase()}:${String(p.transactionId || '').trim().toUpperCase()}`;
    if (dedupKey) {
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);
    }

    paidTotal += amount;
  }

  return paidTotal;
}
