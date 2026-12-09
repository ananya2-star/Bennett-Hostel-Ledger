import {
  ALL_PAYMENT_METHODS,
  ENTRY_KINDS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  getEffectiveEntryKind,
  LEDGER_PROFILES,
  LEDGER_PROFILE_META,
  PAYMENT_METHODS,
  PRIMARY_ONLINE_ACCOUNT_KEY,
  RECURRING_FREQUENCIES,
  TRANSACTION_TYPES,
  type CategoryConfigRecord,
  type EntryKind,
  type ExpenseCategory,
  type ExpenseRecord,
  type IncomeCategory,
  type LedgerProfile,
  type PaymentMethod,
  type PeriodGranularity,
  type RecurringFrequency,
  type TransactionCategory,
  type TransactionType,
  type WalletPaymentMethod,
} from '../types/expense';

export const DATE_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
export const MAX_AMOUNT = 10_000_000;
export const MAX_CATEGORY_LENGTH = 40;
export const MAX_CUSTOM_CATEGORY_LENGTH = 40;
export const MAX_VENDOR_LENGTH = 40;
export const MAX_SETTLEMENT_ACCOUNT_LENGTH = 40;
export const MAX_SETTLEMENT_ACCOUNTS = 20;
export const MAX_CUSTOM_CATEGORIES_PER_LIST = 30;
export const MAX_RECURRING_TITLE_LENGTH = 40;
export const MAX_ONLINE_ACCOUNT_LENGTH = 30;
export const MAX_ONLINE_ACCOUNTS = 10;
export const MAX_MIN_BALANCE_ENTRIES = 11;
export const MIN_RULE_MATCH_LENGTH = 2;
export const MAX_RULE_MATCH_LENGTH = 60;

export const WEEKDAY_SHORT_NAMES = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
] as const;

export const WEEKDAY_FULL_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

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
  if (amount < 0) {
    return `-${formatCompactINR(Math.abs(amount))}`;
  }
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  }
  if (amount >= 1000) {
    return `₹${(amount / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `₹${Math.round(amount)}`;
}

export function formatOrdinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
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

export function getQuarterFromMonthKey(monthKey: string): 1 | 2 | 3 | 4 {
  const monthNum = Number(monthKey.split('-')[1] ?? 1);
  if (monthNum <= 3) return 1;
  if (monthNum <= 6) return 2;
  if (monthNum <= 9) return 3;
  return 4;
}

export function getQuarterFirstMonthKey(
  year: number,
  quarter: 1 | 2 | 3 | 4,
): string {
  const startMonth = (quarter - 1) * 3 + 1;
  return `${year}-${String(startMonth).padStart(2, '0')}`;
}

export function shiftPeriodMonthKey(
  monthKey: string,
  granularity: PeriodGranularity,
  delta: number,
): string {
  if (granularity === 'quarter') return shiftMonthKey(monthKey, delta * 3);
  if (granularity === 'year') return shiftMonthKey(monthKey, delta * 12);
  return shiftMonthKey(monthKey, delta);
}

export function matchesPeriodMonthKey(
  itemMonthKey: string,
  anchorMonthKey: string,
  granularity: PeriodGranularity,
): boolean {
  if (granularity === 'month') return itemMonthKey === anchorMonthKey;
  if (!MONTH_KEY_REGEX.test(itemMonthKey) || !MONTH_KEY_REGEX.test(anchorMonthKey)) {
    return false;
  }
  const itemYear = itemMonthKey.slice(0, 4);
  const anchorYear = anchorMonthKey.slice(0, 4);
  if (itemYear !== anchorYear) return false;
  if (granularity === 'year') return true;
  return (
    getQuarterFromMonthKey(itemMonthKey) ===
    getQuarterFromMonthKey(anchorMonthKey)
  );
}

const QUARTER_MONTH_RANGES: Record<1 | 2 | 3 | 4, string> = {
  1: 'Jan – Mar',
  2: 'Apr – Jun',
  3: 'Jul – Sep',
  4: 'Oct – Dec',
};

export function formatPeriodTitle(
  anchorMonthKey: string,
  granularity: PeriodGranularity,
): string {
  if (granularity === 'month') return formatMonthYear(anchorMonthKey);
  if (!MONTH_KEY_REGEX.test(anchorMonthKey)) return anchorMonthKey;
  const year = anchorMonthKey.slice(0, 4);
  if (granularity === 'year') return `Year ${year}`;
  const quarter = getQuarterFromMonthKey(anchorMonthKey);
  return `Q${quarter} ${year} · ${QUARTER_MONTH_RANGES[quarter]}`;
}

export function getPeriodShortPhrase(granularity: PeriodGranularity): string {
  if (granularity === 'quarter') return 'this quarter';
  if (granularity === 'year') return 'this year';
  return 'this month';
}

export function getPeriodFileSlug(
  anchorMonthKey: string,
  granularity: PeriodGranularity,
): string {
  if (granularity === 'month') return anchorMonthKey;
  const year = anchorMonthKey.slice(0, 4);
  if (granularity === 'year') return year;
  return `${year}-Q${getQuarterFromMonthKey(anchorMonthKey)}`;
}

function formatLocalIso(year: number, month1To12: number, day: number): string {
  return `${year}-${String(month1To12).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getClampedMonthlyDate(
  year: number,
  month1To12: number,
  dayOfMonth: number,
): string {
  const daysInMonth = new Date(year, month1To12, 0).getDate();
  const clamped = Math.max(1, Math.min(dayOfMonth, daysInMonth));
  return formatLocalIso(year, month1To12, clamped);
}

export function findFirstScheduledDate(
  startDateIso: string,
  frequency: RecurringFrequency,
  dayOfMonth?: number,
  dayOfWeek?: number,
): string {
  if (!DATE_REGEX.test(startDateIso)) {
    return getTodayLocalDate();
  }
  const [y, m, d] = startDateIso.split('-').map(Number);

  if (frequency === 'monthly') {
    const targetDay = Math.max(1, Math.min(31, Math.round(dayOfMonth ?? d)));
    const candidate = getClampedMonthlyDate(y, m, targetDay);
    if (candidate >= startDateIso) return candidate;
    const nextMonth = m === 12 ? 1 : m + 1;
    const nextYear = m === 12 ? y + 1 : y;
    return getClampedMonthlyDate(nextYear, nextMonth, targetDay);
  }

  const startDt = new Date(y, m - 1, d);
  const targetDow =
    typeof dayOfWeek === 'number' && dayOfWeek >= 0 && dayOfWeek <= 6
      ? Math.round(dayOfWeek)
      : startDt.getDay();
  const delta = (targetDow - startDt.getDay() + 7) % 7;
  startDt.setDate(startDt.getDate() + delta);
  return formatLocalIso(
    startDt.getFullYear(),
    startDt.getMonth() + 1,
    startDt.getDate(),
  );
}

export function getNextScheduledDate(
  currentDateIso: string,
  frequency: RecurringFrequency,
  dayOfMonth?: number,
  dayOfWeek?: number,
): string {
  if (!DATE_REGEX.test(currentDateIso)) {
    return getTodayLocalDate();
  }
  const [y, m, d] = currentDateIso.split('-').map(Number);

  if (frequency === 'monthly') {
    const targetDay = Math.max(1, Math.min(31, Math.round(dayOfMonth ?? d)));
    const nextMonth = m === 12 ? 1 : m + 1;
    const nextYear = m === 12 ? y + 1 : y;
    return getClampedMonthlyDate(nextYear, nextMonth, targetDay);
  }

  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + 7);
  // Snap to target weekday if provided
  if (typeof dayOfWeek === 'number' && dayOfWeek >= 0 && dayOfWeek <= 6) {
    const diff = (Math.round(dayOfWeek) - dt.getDay() + 7) % 7;
    if (diff !== 0 && diff < 7) {
      dt.setDate(dt.getDate() + diff);
    }
  }
  return formatLocalIso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
}

export function isValidTransactionType(value: string): value is TransactionType {
  return (TRANSACTION_TYPES as readonly string[]).includes(value);
}

export function isValidPaymentMethod(value: string): value is PaymentMethod {
  return (ALL_PAYMENT_METHODS as readonly string[]).includes(value);
}

export function isValidWalletPaymentMethod(
  value: string,
): value is WalletPaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value);
}

export function isValidEntryKind(value: string): value is EntryKind {
  return (ENTRY_KINDS as readonly string[]).includes(value);
}

export function isValidLedgerProfile(value: string): value is LedgerProfile {
  return (LEDGER_PROFILES as readonly string[]).includes(value);
}

export function isValidRecurringFrequency(
  value: string,
): value is RecurringFrequency {
  return (RECURRING_FREQUENCIES as readonly string[]).includes(value);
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
  const trimmed = value.trim();
  return (
    isValidTransactionType(txType) &&
    trimmed.length >= 1 &&
    trimmed.length <= MAX_CATEGORY_LENGTH
  );
}

export function normalizeStoredCategory(
  txType: TransactionType,
  rawCategory: string,
): TransactionCategory {
  const trimmed = rawCategory.trim().slice(0, MAX_CATEGORY_LENGTH);
  if (txType === 'expense') {
    if (trimmed === 'Books') return 'Books & Stationery';
    return trimmed || 'Others';
  }
  return trimmed || 'Other Income';
}

export function inferLegacyLedgerProfile(
  category: TransactionCategory,
): LedgerProfile {
  if (
    category === 'Purchase' ||
    category === 'Business & Operations' ||
    category === 'Payroll & Contractors' ||
    category === 'Supplies & Equipment' ||
    category === 'Marketing & Ads' ||
    category === 'Business Income' ||
    category === 'Business Revenue' ||
    category === 'Sales' ||
    category === 'Client Retainer'
  ) {
    return 'business';
  }
  if (
    category === 'Groceries' ||
    category === 'Home & Maintenance' ||
    category === 'Family & Kids' ||
    category === 'Household Budget' ||
    category === 'Family Contribution'
  ) {
    return 'household';
  }
  if (category === 'Salary' || category === 'Bonus & Commission') {
    return 'professional';
  }
  return 'student';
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

export function sanitizeCategoryName(raw: string): string | undefined {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return undefined;
  return trimmed.slice(0, MAX_CATEGORY_LENGTH);
}

export function sanitizeCategoryList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const cleaned = sanitizeCategoryName(entry);
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(cleaned);
    if (result.length >= MAX_CUSTOM_CATEGORIES_PER_LIST) break;
  }
  return result;
}

export function getEffectiveCategories(
  ledgerProfile: LedgerProfile,
  txType: TransactionType,
  config?: CategoryConfigRecord | null,
): string[] {
  const meta = LEDGER_PROFILE_META[ledgerProfile];
  const base =
    txType === 'expense' ? meta.expenseCategories : meta.incomeCategories;
  const hidden = new Set(
    (txType === 'expense'
      ? config?.hiddenExpenseCategories ?? []
      : config?.hiddenIncomeCategories ?? []
    ).map((c) => c.toLowerCase()),
  );
  const custom =
    txType === 'expense'
      ? config?.customExpenseCategories ?? []
      : config?.customIncomeCategories ?? [];

  const result: string[] = [];
  const seen = new Set<string>();

  for (const cat of base) {
    const lower = cat.toLowerCase();
    if (hidden.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    result.push(cat);
  }

  for (const cat of custom) {
    const cleaned = sanitizeCategoryName(cat);
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(cleaned);
  }

  if (result.length === 0) {
    return [txType === 'expense' ? 'Others' : 'Other Income'];
  }
  return result;
}

export function getDefaultCategoryForConfig(
  ledgerProfile: LedgerProfile,
  txType: TransactionType,
  config?: CategoryConfigRecord | null,
): string {
  const effective = getEffectiveCategories(ledgerProfile, txType, config);
  const meta = LEDGER_PROFILE_META[ledgerProfile];
  const preferred =
    txType === 'expense'
      ? meta.defaultExpenseCategory
      : meta.defaultIncomeCategory;
  if (effective.includes(preferred)) return preferred;
  return effective[0];
}

export function sanitizeVendor(raw?: string): string | undefined {
  const trimmed = (raw ?? '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return undefined;
  return trimmed.slice(0, MAX_VENDOR_LENGTH);
}

export function sanitizeSettlementAccount(raw?: string): string | undefined {
  const trimmed = (raw ?? '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return undefined;
  return trimmed.slice(0, MAX_SETTLEMENT_ACCOUNT_LENGTH);
}

export function sanitizeSettlementAccountsList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const cleaned = sanitizeSettlementAccount(entry);
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(cleaned);
    if (result.length >= MAX_SETTLEMENT_ACCOUNTS) break;
  }
  return result;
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

export function sanitizeMinBalancesMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  let count = 0;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey =
      key === PRIMARY_ONLINE_ACCOUNT_KEY
        ? PRIMARY_ONLINE_ACCOUNT_KEY
        : key.trim().slice(0, MAX_ONLINE_ACCOUNT_LENGTH);
    if (!cleanKey) continue;
    const num =
      typeof val === 'number' ? val : Number(String(val ?? '').trim());
    if (!Number.isFinite(num) || num <= 0 || num > MAX_AMOUNT) continue;
    result[cleanKey] = Math.round(num * 100) / 100;
    count += 1;
    if (count >= MAX_MIN_BALANCE_ENTRIES) break;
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

export function isAccountTransfer(
  item: Pick<ExpenseRecord, 'entryKind' | 'paymentMethod'>,
): boolean {
  return getEffectiveEntryKind(item) === 'account_transfer';
}

export function getUncutAmount(
  item: Pick<ExpenseRecord, 'amount' | 'cutOffsetAmount'>,
): number {
  const cut =
    typeof item.cutOffsetAmount === 'number' &&
    Number.isFinite(item.cutOffsetAmount) &&
    item.cutOffsetAmount > 0
      ? Math.min(item.amount, item.cutOffsetAmount)
      : 0;
  return Math.max(0, Math.round((item.amount - cut) * 100) / 100);
}

export function getEffectivePersonalAmount(
  item: Pick<ExpenseRecord, 'amount' | 'cutOffsetAmount' | 'entryKind' | 'paymentMethod'>,
): number {
  const kind = getEffectiveEntryKind(item);
  if (
    kind === 'account_transfer' ||
    kind === 'contri_i_paid' ||
    kind === 'settlement_paid' ||
    kind === 'settlement_received'
  ) {
    return 0;
  }
  return getUncutAmount(item);
}

export function getTransferEndpointLabel(
  method?: WalletPaymentMethod,
  account?: string,
): string {
  if (!method) return 'Account';
  if (method === 'Cash') return 'Cash';
  return account?.trim() ? account.trim() : 'Online (Primary)';
}

export function getTransferSummaryLabel(
  item: Pick<
    ExpenseRecord,
    'transferFromMethod' | 'transferFromAccount' | 'transferToMethod' | 'transferToAccount'
  >,
): string {
  const fromLabel = getTransferEndpointLabel(
    item.transferFromMethod,
    item.transferFromAccount,
  );
  const toLabel = getTransferEndpointLabel(
    item.transferToMethod,
    item.transferToAccount,
  );
  return `${fromLabel} → ${toLabel}`;
}

export function findPotentialDuplicateTransactions(
  transactions: ExpenseRecord[],
  candidate: {
    date: string;
    type: TransactionType;
    amount: number;
    ledgerProfile?: LedgerProfile;
    entryKind?: EntryKind;
  },
): ExpenseRecord[] {
  return transactions.filter((tx) => {
    if (candidate.ledgerProfile && tx.ledgerProfile !== candidate.ledgerProfile) {
      return false;
    }
    if (tx.date !== candidate.date) return false;
    if (tx.type !== candidate.type) return false;
    if (Math.abs(tx.amount - candidate.amount) >= 0.005) return false;
    if (candidate.entryKind) {
      const txKind = getEffectiveEntryKind(tx);
      if (candidate.entryKind === 'account_transfer' && txKind !== 'account_transfer') {
        return false;
      }
      if (candidate.entryKind !== 'account_transfer' && txKind === 'account_transfer') {
        return false;
      }
    }
    return true;
  });
}
