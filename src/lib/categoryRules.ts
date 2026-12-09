import type {
  CategoryRuleRecord,
  ExpenseRecord,
  LedgerProfile,
  TransactionType,
} from '../types/expense';
import {
  MAX_RULE_MATCH_LENGTH,
  MAX_VENDOR_LENGTH,
  MIN_RULE_MATCH_LENGTH,
} from './formatters';

const UPI_ID_REGEX = /([a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,})/i;

export function extractUpiId(text: string): string | null {
  const match = UPI_ID_REGEX.exec(text);
  if (!match) return null;
  const value = match[1].trim();
  return value.length >= MIN_RULE_MATCH_LENGTH
    ? value.slice(0, MAX_RULE_MATCH_LENGTH)
    : null;
}

export function extractSuggestedMatchToken(
  narration: string,
  onlineAccount?: string,
): string {
  const upi = extractUpiId(narration);
  if (upi) return upi;

  if (onlineAccount && onlineAccount.trim().length >= MIN_RULE_MATCH_LENGTH) {
    return onlineAccount.trim().slice(0, MAX_RULE_MATCH_LENGTH);
  }

  const segments = narration
    .split(/[/|\-,]+/)
    .map((s) => s.trim())
    .filter((s) => {
      if (s.length < 3) return false;
      if (/^(upi|imps|neft|rtgs|pos|atm|ach|dr|cr|inb|txn|ref)$/i.test(s)) {
        return false;
      }
      // Skip pure long transaction reference numbers
      if (/^\d{6,}$/.test(s)) return false;
      return true;
    });

  if (segments.length > 0) {
    // Prefer a segment containing letters
    const textSegment = segments.find((s) => /[a-z]/i.test(s)) ?? segments[0];
    return textSegment.slice(0, MAX_RULE_MATCH_LENGTH);
  }

  return narration.trim().slice(0, MAX_RULE_MATCH_LENGTH);
}

function toFriendlyTitleCase(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (word.length <= 2) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

export function extractSuggestedVendor(narration: string): string {
  const raw = narration.trim();
  if (!raw) return '';

  const segments = raw
    .split(/[/|\-,]+/)
    .map((s) => s.trim())
    .filter((s) => {
      if (s.length < 2) return false;
      if (
        /^(upi|imps|neft|rtgs|pos|atm|ach|dr|cr|inb|txn|ref|pay|payment|p2m|p2a)$/i.test(
          s,
        )
      ) {
        return false;
      }
      if (/^\d{5,}$/.test(s)) return false;
      if (/^@[a-z0-9.-]+$/i.test(s)) return false;
      return /[a-z]/i.test(s);
    });

  const nonUpiSegment = segments.find((s) => !s.includes('@'));
  if (nonUpiSegment) {
    const cleaned = nonUpiSegment.replace(/\s+/g, ' ').trim();
    const formatted =
      cleaned === cleaned.toUpperCase()
        ? toFriendlyTitleCase(cleaned)
        : cleaned;
    return formatted.slice(0, MAX_VENDOR_LENGTH);
  }

  const upi = extractUpiId(raw);
  if (upi) {
    const handlePart = upi.split('@')[0]?.replace(/[._-]+/g, ' ').trim();
    if (handlePart && handlePart.length >= 2 && !/^\d+$/.test(handlePart)) {
      return toFriendlyTitleCase(handlePart).slice(0, MAX_VENDOR_LENGTH);
    }
    return upi.slice(0, MAX_VENDOR_LENGTH);
  }

  return '';
}

export function findMatchingCategoryRule(
  rules: CategoryRuleRecord[],
  txType: TransactionType,
  candidates: {
    narration?: string;
    onlineAccount?: string;
    customCategory?: string;
  },
  ledgerProfile?: LedgerProfile,
): CategoryRuleRecord | null {
  const scoped = rules.filter(
    (r) =>
      r.type === txType &&
      (!ledgerProfile || r.ledgerProfile === ledgerProfile),
  );
  if (scoped.length === 0) return null;

  const accountLower = (candidates.onlineAccount ?? '').trim().toLowerCase();
  const narrationLower = (candidates.narration ?? '').trim().toLowerCase();
  const customLower = (candidates.customCategory ?? '').trim().toLowerCase();
  const upiLower = (
    candidates.narration ? extractUpiId(candidates.narration) ?? '' : ''
  ).toLowerCase();

  // 1. Exact online account match
  if (accountLower) {
    const exactAccount = scoped.find((r) => r.matchNormalized === accountLower);
    if (exactAccount) return exactAccount;
  }

  // 2. Exact UPI ID match
  if (upiLower) {
    const exactUpi = scoped.find((r) => r.matchNormalized === upiLower);
    if (exactUpi) return exactUpi;
  }

  // 3. Longest substring match across narration, onlineAccount, or customCategory
  const sortedByLength = scoped
    .slice()
    .sort((a, b) => b.matchNormalized.length - a.matchNormalized.length);

  for (const rule of sortedByLength) {
    const needle = rule.matchNormalized;
    if (needle.length < MIN_RULE_MATCH_LENGTH) continue;
    if (
      (accountLower && accountLower.includes(needle)) ||
      (narrationLower && narrationLower.includes(needle)) ||
      (customLower && customLower.includes(needle))
    ) {
      return rule;
    }
  }

  return null;
}

export function doesTransactionMatchRule(
  tx: Pick<
    ExpenseRecord,
    'onlineAccount' | 'vendor' | 'customCategory' | 'category'
  >,
  matchNormalized: string,
): boolean {
  const needle = matchNormalized.trim().toLowerCase();
  if (needle.length < MIN_RULE_MATCH_LENGTH) return false;

  const accountLower = (tx.onlineAccount ?? '').trim().toLowerCase();
  const vendorLower = (tx.vendor ?? '').trim().toLowerCase();
  const customLower = (tx.customCategory ?? '').trim().toLowerCase();

  if (accountLower && (accountLower === needle || accountLower.includes(needle))) {
    return true;
  }
  if (vendorLower && (vendorLower === needle || vendorLower.includes(needle))) {
    return true;
  }
  if (customLower && (customLower === needle || customLower.includes(needle))) {
    return true;
  }
  return false;
}
