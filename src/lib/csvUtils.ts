import {
  extractSuggestedVendor,
  findMatchingCategoryRule,
} from './categoryRules';
import {
  DATE_REGEX,
  formatDisplayDate,
  getDefaultCategoryForConfig,
  getEffectiveCategories,
  getTransferSummaryLabel,
  isValidCategoryForType,
  isValidLedgerProfile,
  isValidPaymentMethod,
  isValidTransactionType,
  MAX_AMOUNT,
  MAX_CUSTOM_CATEGORY_LENGTH,
  sanitizeAmount,
  sanitizeCustomCategory,
  sanitizeVendor,
} from './formatters';
import {
  getEffectiveEntryKind,
  LEDGER_PROFILE_META,
  type CategoryConfigRecord,
  type CategoryRuleRecord,
  type EntryKind,
  type ExpenseRecord,
  type LedgerProfile,
  type PaymentMethod,
  type TransactionCategory,
  type TransactionType,
} from '../types/expense';

/**
 * Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) on string cells.
 */
function sanitizeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportTransactionsToCsv(
  transactions: ExpenseRecord[],
  periodSlug: string,
  ledgerProfile?: LedgerProfile,
): { csvContent: string; filename: string } {
  const sorted = transactions.slice().sort((a, b) => {
    const dateDiff = b.date.localeCompare(a.date);
    if (dateDiff !== 0) return dateDiff;
    const aMs = a.createdAt?.toMillis?.() ?? 0;
    const bMs = b.createdAt?.toMillis?.() ?? 0;
    return bMs - aMs;
  });

  const ENTRY_KIND_LABELS: Record<EntryKind, string> = {
    standard: 'Standard',
    contri_they_paid: 'Contri (Paid by them)',
    contri_i_paid: 'Contri (Paid for them)',
    settlement_paid: 'Settlement Paid',
    settlement_received: 'Settlement Received',
    account_transfer: 'Account Transfer',
  };

  const headers = [
    'Date',
    'Ledger Mode',
    'Entry Kind',
    'Settlement / Transfer Route',
    'Type',
    'Category',
    'Vendor',
    'Custom Label',
    'Payment Method',
    'Online Account',
    'Amount (INR)',
    'Cut Offset (INR)',
  ];

  const rows = sorted.map((item) => {
    const formattedAmount = Number.isInteger(item.amount)
      ? String(item.amount)
      : item.amount.toFixed(2);
    const kind = getEffectiveEntryKind(item);
    const routeOrSettlement =
      kind === 'account_transfer'
        ? getTransferSummaryLabel(item)
        : (item.settlementAccount ?? '');
    const cutStr =
      typeof item.cutOffsetAmount === 'number' && item.cutOffsetAmount > 0
        ? Number.isInteger(item.cutOffsetAmount)
          ? String(item.cutOffsetAmount)
          : item.cutOffsetAmount.toFixed(2)
        : '';

    return [
      sanitizeCsvCell(formatDisplayDate(item.date)),
      sanitizeCsvCell(LEDGER_PROFILE_META[item.ledgerProfile].label),
      sanitizeCsvCell(ENTRY_KIND_LABELS[kind]),
      sanitizeCsvCell(routeOrSettlement),
      sanitizeCsvCell(
        kind === 'account_transfer'
          ? 'Transfer'
          : item.type === 'income'
            ? 'Income'
            : 'Expense',
      ),
      sanitizeCsvCell(item.category),
      sanitizeCsvCell(item.vendor ?? ''),
      sanitizeCsvCell(item.customCategory ?? ''),
      sanitizeCsvCell(item.paymentMethod ?? 'Not set'),
      sanitizeCsvCell(item.onlineAccount ?? ''),
      formattedAmount,
      cutStr,
    ].join(',');
  });

  const csvContent = `\uFEFF${[headers.join(','), ...rows].join('\r\n')}`;
  const suffix = ledgerProfile ? `-${ledgerProfile}` : '';
  const filename = `personal-ledger${suffix}-${periodSlug}.csv`;
  return { csvContent, filename };
}

export function downloadCsvFile(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * RFC-4180 compliant CSV parser handling quoted fields, escaped quotes, and CRLF/LF.
 */
function parseCsvRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const char = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field.trim());
      field = '';
    } else if (char === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) {
        rows.push(row);
      }
      row = [];
      field = '';
      i += 1;
    } else if (char === '\n' || char === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell !== '')) {
    rows.push(row);
  }

  return rows;
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function buildVerifiedIsoDate(year: number, month: number, day: number): string | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(year, month - 1, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return DATE_REGEX.test(iso) ? iso : null;
}

export function parseBankDateToIso(raw: string): string | null {
  const trimmed = raw.trim().replace(/^'+/, '');
  if (!trimmed) return null;

  const dateOnly = trimmed.split(/[T\s]+(?=\d{1,2}:\d{2})/)[0].trim();

  const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(dateOnly);
  if (isoMatch) {
    return buildVerifiedIsoDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
    );
  }

  const dmyMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(dateOnly);
  if (dmyMatch) {
    const p1 = Number(dmyMatch[1]);
    const p2 = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (dmyMatch[3].length === 2) {
      year += year >= 70 ? 1900 : 2000;
    }
    if (p2 > 12 && p1 <= 12) {
      return buildVerifiedIsoDate(year, p1, p2);
    }
    return buildVerifiedIsoDate(year, p2, p1);
  }

  const dMonYMatch = /^(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s-]+(\d{2,4})$/.exec(
    dateOnly,
  );
  if (dMonYMatch) {
    const day = Number(dMonYMatch[1]);
    const month = MONTH_NAME_MAP[dMonYMatch[2].toLowerCase()];
    let year = Number(dMonYMatch[3]);
    if (dMonYMatch[3].length === 2) {
      year += year >= 70 ? 1900 : 2000;
    }
    if (!month) return null;
    return buildVerifiedIsoDate(year, month, day);
  }

  return null;
}

function parseMonetaryCell(raw: string): {
  amount: number | null;
  signHint: 'expense' | 'income' | null;
} {
  const cleaned = raw.trim().replace(/^'+/, '');
  if (!cleaned || cleaned === '-' || cleaned === '--') {
    return { amount: null, signHint: null };
  }

  let signHint: 'expense' | 'income' | null = null;
  if (/(?:\b|\d)(dr|debit)\b/i.test(cleaned)) signHint = 'income';
  else if (/(?:\b|\d)(cr|credit)\b/i.test(cleaned)) signHint = 'expense';

  let numericStr = cleaned
    .replace(/₹|rs\.?|inr/gi, '')
    .replace(/\b(dr|cr|debit|credit)\b/gi, '')
    .replace(/(?<=\d)(dr|cr)\b/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '');

  if (/^\(.+\)$/.test(numericStr)) {
    if (signHint === null) signHint = 'expense';
    numericStr = numericStr.slice(1, -1);
  }

  if (numericStr.startsWith('-')) {
    if (signHint === null) signHint = 'expense';
    numericStr = numericStr.slice(1);
  } else if (numericStr.startsWith('+')) {
    if (signHint === null) signHint = 'income';
    numericStr = numericStr.slice(1);
  }

  const parsed = Number(numericStr);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > MAX_AMOUNT) {
    return { amount: null, signHint: null };
  }

  return {
    amount: Math.round(parsed * 100) / 100,
    signHint,
  };
}

function normalizeHeader(cell: string): string {
  return cell
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

interface ColumnMapping {
  headerRowIndex: number;
  dateIdx: number;
  ledgerProfileIdx: number;
  descIdx: number;
  debitIdx: number;
  creditIdx: number;
  amountIdx: number;
  typeIdx: number;
  categoryIdx: number;
  vendorIdx: number;
  customLabelIdx: number;
  paymentMethodIdx: number;
  onlineAccountIdx: number;
}

function findColumnIndex(headers: string[], patterns: RegExp[]): number {
  for (const pattern of patterns) {
    const idx = headers.findIndex((h) => pattern.test(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

function detectColumnMapping(rows: string[][]): ColumnMapping | null {
  const maxScan = Math.min(rows.length, 30);
  for (let i = 0; i < maxScan; i += 1) {
    const rawRow = rows[i];
    if (rawRow.length < 2) continue;
    const norm = rawRow.map(normalizeHeader);

    const dateIdx = findColumnIndex(norm, [
      /^(txn|transaction|value|posting|tran)?\s*date$/,
      /\bdate\b/,
    ]);

    const debitIdx = findColumnIndex(norm, [
      /^(withdrawal|debit|dr)\b/,
      /\b(withdrawal|debit)\s*(amt|amount)?\b/,
      /\bpaid\b/,
    ]);

    const creditIdx = findColumnIndex(norm, [
      /^(deposit|credit|cr)\b/,
      /\b(deposit|credit)\s*(amt|amount)?\b/,
      /\breceived\b/,
    ]);

    const amountIdx = findColumnIndex(norm, [
      /^amount(\s*inr)?$/,
      /\b(txn|transaction)?\s*amount\b/,
    ]);

    const hasAmountColumns =
      debitIdx !== -1 || creditIdx !== -1 || amountIdx !== -1;

    if (dateIdx !== -1 && hasAmountColumns) {
      const ledgerProfileIdx = findColumnIndex(norm, [
        /^ledger mode$/,
        /^ledger profile$/,
        /^profile$/,
      ]);
      const descIdx = findColumnIndex(norm, [
        /^(narration|description|particulars|remarks|details|merchant)$/,
        /\b(narration|description|particulars|details|remarks|merchant)\b/,
      ]);
      const typeIdx = findColumnIndex(norm, [
        /^(type|transaction type|dr cr|cr dr|drcr)$/,
        /\b(dr\s*cr|cr\s*dr)\b/,
      ]);
      const categoryIdx = findColumnIndex(norm, [/^category$/]);
      const vendorIdx = findColumnIndex(norm, [
        /^vendor$/,
        /^merchant$/,
        /^payee$/,
        /^sub\s*tag$/,
        /^store$/,
      ]);
      const customLabelIdx = findColumnIndex(norm, [
        /^custom label$/,
        /^label$/,
        /^note$/,
      ]);
      const paymentMethodIdx = findColumnIndex(norm, [
        /^payment method$/,
        /^method$/,
        /^mode$/,
      ]);
      const onlineAccountIdx = findColumnIndex(norm, [
        /^online account$/,
        /^account$/,
        /^bank account$/,
      ]);

      return {
        headerRowIndex: i,
        dateIdx,
        ledgerProfileIdx,
        descIdx,
        debitIdx,
        creditIdx,
        amountIdx,
        typeIdx,
        categoryIdx,
        vendorIdx,
        customLabelIdx,
        paymentMethodIdx,
        onlineAccountIdx,
      };
    }
  }
  return null;
}

function cleanNarrationLabel(raw: string): string {
  const compact = raw
    .replace(/^(upi|imps|neft|rtgs|pos|atm|ach)[/\-\s]+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!compact) return '';
  return compact.slice(0, MAX_CUSTOM_CATEGORY_LENGTH);
}

export function inferCategoryFromNarration(
  txType: TransactionType,
  narration: string,
): TransactionCategory {
  const lower = narration.toLowerCase();

  if (txType === 'income') {
    if (/(salary|payroll|wages)/.test(lower)) {
      return 'Salary';
    }
    if (/(bonus|commission|incentive)/.test(lower)) {
      return 'Bonus & Commission';
    }
    if (/(retainer|milestone)/.test(lower)) {
      return 'Client Retainer';
    }
    if (/(sale|pos settlement|storefront)/.test(lower)) {
      return 'Sales';
    }
    if (/(invoice|client|stripe|razorpay|settlement|merchant|business)/.test(lower)) {
      return 'Business Income';
    }
    if (/(freelance|consulting|gig|payout)/.test(lower)) {
      return 'Freelance & Consulting';
    }
    if (/(dividend|interest|rent received|rental)/.test(lower)) {
      return 'Rental & Dividends';
    }
    if (/(scholarship|stipend|fellowship|grant|award)/.test(lower)) {
      return 'Scholarship';
    }
    if (/(refund|reversal|cashback|\brev\b)/.test(lower)) {
      return 'Refunds';
    }
    if (/(intern|part-time)/.test(lower)) {
      return 'Part-time Income';
    }
    if (/(allowance)/.test(lower)) {
      return 'Allowance';
    }
    if (/(pocket|mom|dad|mother|father|parent|family)/.test(lower)) {
      return 'Pocket Money';
    }
    return 'Other Income';
  }

  if (
    /(zomato|swiggy|dominos|pizza|burger|kfc|mcdonald|cafe|chai|tea|coffee|canteen|mess|bakery|restaurant|biryani|food|tuck|juice|maggi|eatclub)/.test(
      lower,
    )
  ) {
    return 'Food';
  }
  if (
    /(blinkit|zepto|instamart|bigbasket|grocery|groceries|kirana|milk|mother dairy|amul|dmart|supermarket|vegetable|fruits)/.test(
      lower,
    )
  ) {
    return 'Groceries';
  }
  if (
    /(rent|lease|maintenance|society|nobroker|brokerage|housing)/.test(lower)
  ) {
    return 'Housing & Rent';
  }
  if (/(hostel|laundry|dhobi|wash)/.test(lower)) {
    return 'Hostel';
  }
  if (
    /(plumber|electrician|carpenter|repair|appliance|maid|housekeeping|cleaning)/.test(
      lower,
    )
  ) {
    return 'Home & Maintenance';
  }
  if (
    /(electricity|bescom|tata power|water bill|gas|indane|bharatgas|jiofiber|airtel|wifi|broadband|recharge|postpaid|utility)/.test(
      lower,
    )
  ) {
    return 'Utilities & Bills';
  }
  if (
    /(uber|ola|rapido|metro|dmrc|irctc|rail|train|bus|auto|cab|petrol|fuel|diesel|shell|hpcl|bpcl|fastag|toll|indigo|redbus)/.test(
      lower,
    )
  ) {
    return 'Travel & Transport';
  }
  if (
    /(book|stationery|xerox|photocopy|print|notebook|library)/.test(lower)
  ) {
    return 'Books & Stationery';
  }
  if (/(udemy|coursera|tuition|school|college|exam|course|coaching)/.test(lower)) {
    return 'Education & Learning';
  }
  if (/(wholesale|inventory|stock|purchase|supplier|raw material)/.test(lower)) {
    return 'Purchase';
  }
  if (/(payroll|contractor|staff|salary paid|freelancer)/.test(lower)) {
    return 'Payroll & Contractors';
  }
  if (/(google ads|meta ads|facebook ads|marketing|campaign|promo)/.test(lower)) {
    return 'Marketing & Ads';
  }
  if (
    /(aws|gcp|azure|cloud|vendor|office|workspace|figma|notion|slack|hosting|domain)/.test(
      lower,
    )
  ) {
    return 'Business & Operations';
  }
  if (/(tax|gst|tds|lic|insurance|policy|premium)/.test(lower)) {
    return 'Tax & Insurance';
  }
  if (
    /(netflix|spotify|prime|youtube|apple|icloud|google one|hotstar|jiohotstar|chatgpt|openai|canva|subscription|gym)/.test(
      lower,
    )
  ) {
    return 'Subscriptions';
  }
  if (
    /(pharmacy|apollo|1mg|pharmeasy|medplus|medical|doctor|clinic|hospital|medicine|lab|health)/.test(
      lower,
    )
  ) {
    return 'Medical';
  }
  if (
    /(salon|barber|haircut|nykaa|skincare|grooming|cosmetic|parlour)/.test(
      lower,
    )
  ) {
    return 'Personal Care';
  }
  if (
    /(bookmyshow|pvr|inox|movie|cinema|concert|steam|playstation|gaming|bowling|amusement)/.test(
      lower,
    )
  ) {
    return 'Entertainment';
  }
  if (
    /(zerodha|groww|kite|upstox|mutual fund|\bsip\b|angel one|stock)/.test(
      lower,
    )
  ) {
    return 'Investing';
  }
  if (/(bisleri|water|detergent|toothpaste|shampoo|essentials)/.test(lower)) {
    return 'Essentials / Basics';
  }
  if (
    /(amazon|flipkart|myntra|ajio|meesho|zara|decathlon|reliance|mall|store|shopping)/.test(
      lower,
    )
  ) {
    return 'Shopping';
  }

  return 'Others';
}

export interface ParsedCsvRow {
  rowId: string;
  selected: boolean;
  ledgerProfile: LedgerProfile;
  date: string;
  type: TransactionType;
  paymentMethod: PaymentMethod;
  onlineAccount?: string;
  category: TransactionCategory;
  vendor: string;
  customCategory: string;
  amount: number;
  narration: string;
  matchedRuleMatch?: string;
}

export interface BankCsvParseResult {
  rows: ParsedCsvRow[];
  skippedRows: number;
}

export function applyCategoryRulesToRows(
  rows: ParsedCsvRow[],
  categoryRules: CategoryRuleRecord[],
): ParsedCsvRow[] {
  if (categoryRules.length === 0) return rows;
  return rows.map((row) => {
    const matched = findMatchingCategoryRule(categoryRules, row.type, {
      narration: row.narration,
      onlineAccount: row.onlineAccount,
      customCategory: row.customCategory,
    });
    if (!matched) return row;

    const nextCustom = matched.customCategory
      ? matched.customCategory
      : matched.category === 'Others' || matched.category === 'Other Income'
        ? row.customCategory
        : '';

    return {
      ...row,
      ledgerProfile: matched.ledgerProfile,
      category: matched.category,
      vendor: matched.vendor ?? row.vendor,
      customCategory: nextCustom,
      matchedRuleMatch: matched.matchValue,
    };
  });
}

export function parseBankStatementCsv(
  csvText: string,
  defaultLedgerProfile: LedgerProfile = 'student',
  categoryRules: CategoryRuleRecord[] = [],
  categoryConfigs: Partial<Record<LedgerProfile, CategoryConfigRecord>> = {},
): BankCsvParseResult {
  const rawRows = parseCsvRows(csvText);
  if (rawRows.length < 2) {
    throw new Error(
      'The CSV file appears empty or does not contain enough rows.',
    );
  }

  const mapping = detectColumnMapping(rawRows);
  if (!mapping) {
    throw new Error(
      'Could not detect Date and Amount / Debit / Credit columns in this CSV. Make sure the file has standard bank statement headers.',
    );
  }

  const parsedRows: ParsedCsvRow[] = [];
  let skippedRows = 0;

  for (let i = mapping.headerRowIndex + 1; i < rawRows.length; i += 1) {
    const cols = rawRows[i];
    const rawDate = cols[mapping.dateIdx] ?? '';
    const isoDate = parseBankDateToIso(rawDate);
    if (!isoDate) {
      skippedRows += 1;
      continue;
    }

    const narration =
      mapping.descIdx !== -1 ? (cols[mapping.descIdx] ?? '') : '';

    if (/^(opening|closing)\s+balance\b/i.test(narration.trim())) {
      skippedRows += 1;
      continue;
    }

    let ledgerProfile: LedgerProfile = defaultLedgerProfile;
    if (mapping.ledgerProfileIdx !== -1) {
      const rawProfile = (cols[mapping.ledgerProfileIdx] ?? '')
        .trim()
        .toLowerCase();
      if (isValidLedgerProfile(rawProfile)) {
        ledgerProfile = rawProfile;
      }
    }

    let txType: TransactionType = 'expense';
    let amount: number | null = null;

    const debitCell =
      mapping.debitIdx !== -1 ? (cols[mapping.debitIdx] ?? '') : '';
    const creditCell =
      mapping.creditIdx !== -1 ? (cols[mapping.creditIdx] ?? '') : '';
    const amountCell =
      mapping.amountIdx !== -1 ? (cols[mapping.amountIdx] ?? '') : '';
    const typeCell =
      mapping.typeIdx !== -1 ? (cols[mapping.typeIdx] ?? '') : '';

    const debitParsed = parseMonetaryCell(debitCell);
    const creditParsed = parseMonetaryCell(creditCell);

    if (debitParsed.amount !== null && creditParsed.amount === null) {
      txType = 'income';
      amount = debitParsed.amount;
    } else if (creditParsed.amount !== null && debitParsed.amount === null) {
      txType = 'expense';
      amount = creditParsed.amount;
    } else if (amountCell) {
      const amtParsed = parseMonetaryCell(amountCell);
      amount = amtParsed.amount;
      const typeLower = typeCell.toLowerCase().trim();
      const typeNorm = typeLower.replace(/[^a-z]/g, '');
      if (
        typeNorm === 'income' ||
        typeNorm === 'dr' ||
        typeNorm === 'debit' ||
        amtParsed.signHint === 'income'
      ) {
        txType = 'income';
      } else if (
        typeNorm === 'expense' ||
        typeNorm === 'cr' ||
        typeNorm === 'credit' ||
        amtParsed.signHint === 'expense'
      ) {
        txType = 'expense';
      } else if (isValidTransactionType(typeLower)) {
        txType = typeLower;
      }
    }

    const cleanAmount = amount !== null ? sanitizeAmount(amount) : null;
    if (cleanAmount === null) {
      skippedRows += 1;
      continue;
    }

    let paymentMethod: PaymentMethod = 'Online';
    if (mapping.paymentMethodIdx !== -1) {
      const rawMethod = (cols[mapping.paymentMethodIdx] ?? '').trim();
      if (isValidPaymentMethod(rawMethod)) {
        paymentMethod = rawMethod;
      } else if (/cash/i.test(rawMethod)) {
        paymentMethod = 'Cash';
      }
    } else if (/\b(atm|cash\s*wdl|cash\s*deposit)\b/i.test(narration)) {
      paymentMethod = 'Cash';
    }

    const effectiveCategories = getEffectiveCategories(
      ledgerProfile,
      txType,
      categoryConfigs[ledgerProfile],
    );

    let category: TransactionCategory | null = null;
    if (mapping.categoryIdx !== -1) {
      const rawCat = (cols[mapping.categoryIdx] ?? '').trim();
      const modeMatch = effectiveCategories.find(
        (c) => c.toLowerCase() === rawCat.toLowerCase(),
      );
      if (modeMatch) {
        category = modeMatch;
      } else if (isValidCategoryForType(txType, rawCat)) {
        // Keep custom label note if category belongs to a different mode
        category = effectiveCategories.includes(
          txType === 'expense' ? 'Others' : 'Other Income',
        )
          ? txType === 'expense'
            ? 'Others'
            : 'Other Income'
          : getDefaultCategoryForConfig(
              ledgerProfile,
              txType,
              categoryConfigs[ledgerProfile],
            );
      }
    }

    if (!category) {
      const inferred = inferCategoryFromNarration(txType, narration);
      if (effectiveCategories.includes(inferred)) {
        category = inferred;
      } else {
        const fallbackOther = txType === 'expense' ? 'Others' : 'Other Income';
        category = effectiveCategories.includes(fallbackOther)
          ? fallbackOther
          : getDefaultCategoryForConfig(
              ledgerProfile,
              txType,
              categoryConfigs[ledgerProfile],
            );
      }
    }

    const explicitCustom =
      mapping.customLabelIdx !== -1
        ? (cols[mapping.customLabelIdx] ?? '').trim()
        : '';

    let customCategory = '';
    if (category === 'Others' || category === 'Other Income') {
      customCategory =
        sanitizeCustomCategory(
          category,
          explicitCustom || cleanNarrationLabel(narration),
        ) ?? '';
    }

    const explicitVendor =
      mapping.vendorIdx !== -1
        ? sanitizeVendor(cols[mapping.vendorIdx] ?? '')
        : undefined;
    let vendor = explicitVendor ?? extractSuggestedVendor(narration);

    const onlineAccount =
      paymentMethod === 'Online' && mapping.onlineAccountIdx !== -1
        ? (cols[mapping.onlineAccountIdx] ?? '').trim().slice(0, 30) || undefined
        : undefined;

    const matchedRule = findMatchingCategoryRule(categoryRules, txType, {
      narration,
      onlineAccount,
      customCategory,
    });

    if (matchedRule) {
      ledgerProfile = matchedRule.ledgerProfile;
      category = matchedRule.category;
      if (matchedRule.vendor) {
        vendor = matchedRule.vendor;
      }
      if (matchedRule.customCategory) {
        customCategory = matchedRule.customCategory;
      } else if (
        matchedRule.category !== 'Others' &&
        matchedRule.category !== 'Other Income'
      ) {
        customCategory = '';
      }
    }

    parsedRows.push({
      rowId: `csv-row-${i}-${isoDate}`,
      selected: true,
      ledgerProfile,
      date: isoDate,
      type: txType,
      paymentMethod,
      onlineAccount,
      category,
      vendor,
      customCategory,
      amount: cleanAmount,
      narration: narration || `${txType === 'income' ? 'Dr' : 'Cr'} (${rawDate})`,
      matchedRuleMatch: matchedRule?.matchValue,
    });
  }

  if (parsedRows.length === 0) {
    throw new Error(
      'No valid transaction rows with recognizable dates and amounts were found in this CSV.',
    );
  }

  return { rows: parsedRows, skippedRows };
}
