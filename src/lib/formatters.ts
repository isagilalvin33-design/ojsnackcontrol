/**
 * Utility formatters for Ugandan currency, dates, phone numbers, and receipt codes.
 */

export function formatUGX(amount: number): string {
  if (isNaN(amount) || amount === null || amount === undefined) {
    return 'UGX 0';
  }
  // Ugandan Shilling has no fractional cents in everyday commerce
  const rounded = Math.round(amount);
  return `UGX ${rounded.toLocaleString('en-US')}`;
}

export function formatNumber(val: number): string {
  if (isNaN(val) || val === null || val === undefined) return '0';
  return val.toLocaleString('en-US');
}

export function formatDate(dateString: string): string {
  try {
    const d = new Date(dateString);
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateString;
  }
}

export function formatDateTime(dateString: string): string {
  try {
    const d = new Date(dateString);
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return dateString;
  }
}

export function formatTime(dateString: string): string {
  try {
    const d = new Date(dateString);
    return d.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return dateString;
  }
}

export function generateReceiptNumber(sequence: number): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const seq = String(sequence).padStart(4, '0');
  return `UGX-REC-${year}${month}${day}-${seq}`;
}

export const PAYMENT_METHOD_LABELS: Record<string, { label: string; short: string }> = {
  cash: { label: 'Cash (UGX)', short: 'Cash' },
  mtn_momo: { label: 'MTN Mobile Money', short: 'MTN MoMo' },
  airtel_money: { label: 'Airtel Money', short: 'Airtel' },
  card: { label: 'POS Card / Visa', short: 'Card' },
};

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  rent: 'Shop Rent',
  utilities: 'Utilities (Electricity/Water)',
  packaging: 'Packaging & Bags',
  transport: 'Transport & Fuel',
  gas_cooking: 'Cooking Gas & Charcoal',
  staff_meals: 'Staff Welfare & Meals',
  licensing: 'KCCA Trade License & Taxes',
  maintenance: 'Repairs & Maintenance',
  other: 'General Expense',
};
