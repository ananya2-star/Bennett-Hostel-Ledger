import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  LEDGER_PROFILES,
  PAYMENT_METHODS,
  TRANSACTION_TYPES,
  type ExpenseCategory,
  type IncomeCategory,
  type LedgerProfile,
  type PaymentMethod,
  type TransactionCategory,
  type TransactionType,
} from '../types/expense';

export const DATE_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
export const MAX_AMOUNT = 10_000_000;
export const MAX_CUSTOM_CATEGORY_LENGTH = 40;
export const MAX_ONLINE_ACCOUNT_LENGTH = 30;
export const MAX_ONLINE_ACCOUNTS = 10;

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const rounded = Math.round(safe * 100) / 100;
  if (Math.abs(rounded % 1) < 0.001) {
    return inrWholeFormatter.format(rounded);
  }
  return inrDecimalFormatter.format(rounded);
}

export function formatSignedINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (safe < 0) {
    return `-${formatINR(Math.abs(safe))}`;
  }
  return formatINR(safe);
}

export function formatCompactINR(amount: number): string {
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  }
  if (amount >= 1000) {
    return `₹${(amount / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `₹${Math.round(amount)}`;
}

export function getTodayLocalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayLocalDate(): string {
  const now = new Date();
  now.setDate(now.getDate() - 1);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(): string {
  return getTodayLocalDate().slice(0, 7);
}

export function formatDisplayDate(isoDate: string): string {
  if (!DATE_REGEX.test(isoDate)) return isoDate;
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

export function getDateGroupContext(isoDate: string): string | null {
  if (isoDate === getTodayLocalDate()) return 'Today';
  if (isoDate === getYesterdayLocalDate()) return 'Yesterday';
  if (!DATE_REGEX.test(isoDate)) return null;
  const [year, month, day] = isoDate.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  return parsed.toLocaleDateString('en-IN', { weekday: 'short' });
}

export function formatMonthYear(monthKey: string): string {
  if (!MONTH_KEY_REGEX.test(monthKey)) return monthKey;
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const d = new Date(year, month - 1 + delta, 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function isValidTransactionType(value: string): value is TransactionType {
  return (TRANSACTION_TYPES as readonly string[]).includes(value);
}

export function isValidPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value);
}

export function isValidLedgerProfile(value: string): value is LedgerProfile {
  return (LEDGER_PROFILES as readonly string[]).includes(value);
}

export function isValidExpenseCategory(value: string): value is ExpenseCategory {
  return (EXPENSE_CATEGORIES as readonly string[]).includes(value);
}

export function isValidIncomeCategory(value: string): value is IncomeCategory {
  return (INCOME_CATEGORIES as readonly string[]).includes(value);
}

export function isValidCategoryForType(
  txType: TransactionType,
  value: string,
): value is TransactionCategory {
  return txType === 'expense'
    ? isValidExpenseCategory(value)
    : isValidIncomeCategory(value);
}

export function normalizeStoredCategory(
  txType: TransactionType,
  rawCategory: string,
): TransactionCategory {
  if (txType === 'expense') {
    if (rawCategory === 'Books') return 'Books & Stationery';
    if (isValidExpenseCategory(rawCategory)) return rawCategory;
    return 'Others';
  }
  if (isValidIncomeCategory(rawCategory)) return rawCategory;
  return 'Other Income';
}

export function sanitizeCustomCategory(
  category: TransactionCategory,
  raw?: string,
): string | undefined {
  if (category !== 'Others' && category !== 'Other Income') {
    return undefined;
  }
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, MAX_CUSTOM_CATEGORY_LENGTH);
}

export function sanitizeOnlineAccount(
  paymentMethod: PaymentMethod,
  raw?: string,
): string | undefined {
  if (paymentMethod !== 'Online') {
    return undefined;
  }
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, MAX_ONLINE_ACCOUNT_LENGTH);
}

export function sanitizeOnlineAccountsList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim().slice(0, MAX_ONLINE_ACCOUNT_LENGTH);
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(trimmed);
    if (result.length >= MAX_ONLINE_ACCOUNTS) break;
  }
  return result;
}

export function sanitizeAmount(raw: string | number): number | null {
  const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(num) || num <= 0 || num > MAX_AMOUNT) {
    return null;
  }
  return Math.round(num * 100) / 100;
}
