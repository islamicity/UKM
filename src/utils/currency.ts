import type { CurrencyCode } from '../types/islamicity';

// 1 Dirham = 2.975g pure silver (~Rp 95,000; 10 Dirham = 29.75gr as per Islamicity hub standard)
export const CURRENCY_RATES_PER_IDR: Record<CurrencyCode, number> = {
  IDR: 1,
  USD: 1 / 16000,
  SAR: 1 / 4265,
  DIRHAM: 1 / 95000,
};

export function formatCurrency(amountIdr: number, currency: CurrencyCode): string {
  const safeAmount = Number.isFinite(amountIdr) ? amountIdr : 0;
  const converted = safeAmount * CURRENCY_RATES_PER_IDR[currency];

  if (currency === 'IDR') {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(converted);
  }

  if (currency === 'USD') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(converted);
  }

  if (currency === 'SAR') {
    return `SAR ${new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(converted)}`;
  }

  return `${converted.toFixed(2)} DRH`;
}
