import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { useTheme } from '../context/ThemeContext';
import { extractSuggestedMatchToken } from '../lib/categoryRules';
import {
  applyCategoryRulesToRows,
  parseBankStatementCsv,
  type ParsedCsvRow,
} from '../lib/csvUtils';
import {
  DATE_REGEX,
  findPotentialDuplicateTransactions,
  formatINR,
  getDefaultCategoryForConfig,
  getEffectiveCategories,
  MAX_CUSTOM_CATEGORY_LENGTH,
  MAX_ONLINE_ACCOUNT_LENGTH,
  MAX_RULE_MATCH_LENGTH,
  MAX_VENDOR_LENGTH,
  MIN_RULE_MATCH_LENGTH,
  sanitizeAmount,
  sanitizeCustomCategory,
  sanitizeOnlineAccount,
  sanitizeVendor,
} from '../lib/formatters';
import type {
  CategoryRuleInput,
  TransactionInput,
} from '../services/expenseService';
import {
  getCategoryMeta,
  LEDGER_PROFILES,
  LEDGER_PROFILE_META,
  PAYMENT_METHODS,
  type CategoryConfigRecord,
  type CategoryRuleRecord,
  type ExpenseRecord,
  type LedgerProfile,
  type PaymentMethod,
  type TransactionCategory,
  type TransactionType,
} from '../types/expense';

interface CsvImportModalProps {
  ledgerProfile: LedgerProfile;
  onlineAccounts?: string[];
  categoryConfigs?: Partial<Record<LedgerProfile, CategoryConfigRecord>>;
  categoryRules?: CategoryRuleRecord[];
  existingTransactions?: ExpenseRecord[];
  onSaveCategoryRule?: (input: CategoryRuleInput) => Promise<void>;
  onImport: (inputs: TransactionInput[]) => Promise<number>;
  onClose: () => void;
}

export function CsvImportModal({
  ledgerProfile,
  onlineAccounts = [],
  categoryConfigs = {},
  categoryRules = [],
  existingTransactions = [],
  onSaveCategoryRule,
  onImport,
  onClose,
}: CsvImportModalProps) {
  const { theme } = useTheme();
  const profileMeta = LEDGER_PROFILE_META[ledgerProfile];
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<ParsedCsvRow[]>([]);
  const [skippedRows, setSkippedRows] = useState<number>(0);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState<boolean>(false);
  const [bulkAccount, setBulkAccount] = useState<string>(onlineAccounts[0] ?? '');
  const [ruleRowId, setRuleRowId] = useState<string | null>(null);
  const [ruleMatchDraft, setRuleMatchDraft] = useState<string>('');
  const [ruleSaving, setRuleSaving] = useState<boolean>(false);
  const [ruleNotice, setRuleNotice] = useState<string | null>(null);

  useEffect(() => {
    if (categoryRules.length === 0) return;
    setRows((prev) =>
      prev.length > 0 ? applyCategoryRulesToRows(prev, categoryRules) : prev,
    );
  }, [categoryRules]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParseError(null);
    setRuleRowId(null);
    setRuleNotice(null);
    setFileName(file.name);

    try {
      const text = await file.text();
      const result = parseBankStatementCsv(
        text,
        ledgerProfile,
        categoryRules,
        categoryConfigs,
      );
      setRows(result.rows);
      setSkippedRows(result.skippedRows);
    } catch (err) {
      setRows([]);
      setSkippedRows(0);
      setParseError(
        err instanceof Error
          ? err.message
          : 'Unable to read this CSV file. Please verify the file format.',
      );
    }
  };

  const updateRow = (rowId: string, patch: Partial<ParsedCsvRow>) => {
    setRows((prev) =>
      prev.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)),
    );
  };

  const handleRowProfileChange = (
    rowId: string,
    nextProfile: LedgerProfile,
  ) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId || row.ledgerProfile === nextProfile) return row;
        const allowed = getEffectiveCategories(
          nextProfile,
          row.type,
          categoryConfigs[nextProfile],
        );
        const nextCategory = allowed.includes(row.category)
          ? row.category
          : getDefaultCategoryForConfig(
              nextProfile,
              row.type,
              categoryConfigs[nextProfile],
            );
        return {
          ...row,
          ledgerProfile: nextProfile,
          category: nextCategory,
        };
      }),
    );
  };

  const handleRowTypeChange = (rowId: string, nextType: TransactionType) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId || row.type === nextType) return row;
        const nextCategory = getDefaultCategoryForConfig(
          row.ledgerProfile,
          nextType,
          categoryConfigs[row.ledgerProfile],
        );
        return {
          ...row,
          type: nextType,
          category: nextCategory,
          customCategory:
            nextCategory === 'Others' || nextCategory === 'Other Income'
              ? row.narration.slice(0, MAX_CUSTOM_CATEGORY_LENGTH)
              : '',
        };
      }),
    );
  };

  const handleApplyBulkAccount = () => {
    const cleaned = bulkAccount.trim().slice(0, MAX_ONLINE_ACCOUNT_LENGTH);
    setRows((prev) => {
      const updated = prev.map((row) =>
        row.selected && row.paymentMethod === 'Online'
          ? { ...row, onlineAccount: cleaned || undefined }
          : row,
      );
      return applyCategoryRulesToRows(updated, categoryRules);
    });
  };

  const openInlineRuleForm = (row: ParsedCsvRow) => {
    setParseError(null);
    setRuleRowId(row.rowId);
    setRuleMatchDraft(
      extractSuggestedMatchToken(row.narration, row.onlineAccount),
    );
  };

  const handleSaveInlineRule = async (row: ParsedCsvRow) => {
    if (!onSaveCategoryRule) return;
    const cleaned = ruleMatchDraft.trim().slice(0, MAX_RULE_MATCH_LENGTH);
    if (cleaned.length < MIN_RULE_MATCH_LENGTH) {
      setParseError(
        `Enter at least ${MIN_RULE_MATCH_LENGTH} characters for the UPI ID or account tag.`,
      );
      return;
    }

    setRuleSaving(true);
    setParseError(null);
    try {
      const ruleInput: CategoryRuleInput = {
        matchValue: cleaned,
        ledgerProfile: row.ledgerProfile,
        type: row.type,
        category: row.category,
        customCategory: sanitizeCustomCategory(row.category, row.customCategory),
        vendor: sanitizeVendor(row.vendor),
      };
      await onSaveCategoryRule(ruleInput);

      // Immediately apply this saved rule to matching rows in preview
      const needle = cleaned.toLowerCase();
      setRows((prev) =>
        prev.map((candidate) => {
          if (candidate.type !== row.type) return candidate;
          const haystack = [
            candidate.narration,
            candidate.onlineAccount ?? '',
            candidate.vendor,
            candidate.customCategory,
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(needle)) return candidate;
          return {
            ...candidate,
            ledgerProfile: row.ledgerProfile,
            category: row.category,
            vendor: ruleInput.vendor ?? candidate.vendor,
            customCategory: ruleInput.customCategory ?? candidate.customCategory,
            matchedRuleMatch: cleaned,
          };
        }),
      );

      setRuleRowId(null);
      setRuleNotice(
        `All-time tag saved: "${cleaned}" → ${row.category} (${LEDGER_PROFILE_META[row.ledgerProfile].label}).`,
      );
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Unable to save auto-tag rule.',
      );
    } finally {
      setRuleSaving(false);
    }
  };

  const selectedRows = useMemo(
    () => rows.filter((row) => row.selected),
    [rows],
  );

  const selectedOnlineCount = useMemo(
    () => selectedRows.filter((row) => row.paymentMethod === 'Online').length,
    [selectedRows],
  );

  const summary = useMemo(() => {
    let expenses = 0;
    let income = 0;
    let invalidCount = 0;

    for (const row of selectedRows) {
      const validDate = DATE_REGEX.test(row.date);
      const validAmt = sanitizeAmount(row.amount);
      if (!validDate || validAmt === null) {
        invalidCount += 1;
        continue;
      }
      if (row.type === 'income') income += validAmt;
      else expenses += validAmt;
    }

    return { expenses, income, invalidCount };
  }, [selectedRows]);

  const duplicateRowIds = useMemo(() => {
    const ids = new Set<string>();
    if (existingTransactions.length === 0) return ids;
    for (const row of rows) {
      if (!DATE_REGEX.test(row.date) || !Number.isFinite(row.amount) || row.amount <= 0) {
        continue;
      }
      const dupes = findPotentialDuplicateTransactions(existingTransactions, {
        date: row.date,
        type: row.type,
        amount: row.amount,
        ledgerProfile: row.ledgerProfile,
      });
      if (dupes.length > 0) {
        ids.add(row.rowId);
      }
    }
    return ids;
  }, [rows, existingTransactions]);

  const selectedDuplicatesCount = useMemo(
    () => selectedRows.filter((r) => duplicateRowIds.has(r.rowId)).length,
    [selectedRows, duplicateRowIds],
  );

  const allSelected = rows.length > 0 && selectedRows.length === rows.length;

  const toggleAll = () => {
    const next = !allSelected;
    setRows((prev) => prev.map((row) => ({ ...row, selected: next })));
  };

  const handleImportSubmit = async () => {
    setParseError(null);
    if (selectedRows.length === 0) {
      setParseError('Select at least one row to import.');
      return;
    }
    if (summary.invalidCount > 0) {
      setParseError(
        `${summary.invalidCount} selected row(s) have an invalid date or amount. Please correct or uncheck them.`,
      );
      return;
    }

    const inputs: TransactionInput[] = selectedRows.map((row) => ({
      ledgerProfile: row.ledgerProfile,
      type: row.type,
      paymentMethod: row.paymentMethod,
      onlineAccount: sanitizeOnlineAccount(row.paymentMethod, row.onlineAccount),
      date: row.date,
      category: row.category,
      customCategory: sanitizeCustomCategory(row.category, row.customCategory),
      vendor: sanitizeVendor(row.vendor),
      amount: sanitizeAmount(row.amount) ?? row.amount,
    }));

    setImporting(true);
    try {
      await onImport(inputs);
      onClose();
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Unable to import transactions.',
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="cartoon-card flex w-full max-h-[92vh] sm:max-w-4xl flex-col rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b-2 border-[#EDE7DB] dark:border-[#2C3631] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#E7F7EE] dark:bg-[#1B3529] text-[#1E6B4B] dark:text-[#8EE0B4]">
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3
                id="csv-import-title"
                className="font-display text-lg font-bold text-[#232925] dark:text-[#EDEBE4] truncate"
              >
                Import Bank Statement CSV
              </h3>
              <p className="text-xs text-[#525B56] dark:text-[#9CA8A0]">
                Defaults to {profileMeta.label} ledger (adjustable per row). Review categories or online accounts before saving.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            aria-label="Close CSV import dialog"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[#525B56] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {/* File Upload Dropzone */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-[#C7BDA9] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] p-4">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#232925] dark:text-[#EDEBE4] truncate">
                {fileName ? `Loaded: ${fileName}` : 'Choose a bank statement (.csv)'}
              </p>
              <p className="mt-0.5 text-xs text-[#525B56] dark:text-[#9CA8A0]">
                Supports Date, Narration/Particulars, Debit/Dr (Income) &amp; Credit/Cr (Expense), or Amount columns.
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void handleFileChange(e)}
              className="sr-only"
              aria-label="Select bank statement CSV file"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
              className="cartoon-btn inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#E7F7EE] dark:bg-[#1B3529] hover:bg-[#D5EFE0] dark:hover:bg-[#234334] px-4 py-2 text-xs font-bold text-[#1E6B4B] dark:text-[#8EE0B4] whitespace-nowrap"
            >
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{fileName ? 'Choose Another File' : 'Select CSV File'}</span>
            </button>
          </div>

          {parseError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border-2 border-[#9E3434] bg-[#FCEAEA] dark:bg-[#381E1E] px-3.5 py-2.5 text-sm font-medium text-[#7D2828] dark:text-[#F0B4B4]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{parseError}</span>
            </div>
          )}

          {ruleNotice && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#1E6B4B] bg-[#E7F7EE] dark:bg-[#192D23] px-3.5 py-2 text-xs font-semibold text-[#1E6B4B] dark:text-[#B7E4C7]"
            >
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{ruleNotice}</span>
              </span>
              <button
                type="button"
                onClick={() => setRuleNotice(null)}
                aria-label="Dismiss rule saved message"
                className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {rows.length > 0 && (
            <>
              <datalist id="csv-online-accounts-list">
                {onlineAccounts.map((acc) => (
                  <option key={acc} value={acc} />
                ))}
              </datalist>

              {/* Selection Summary Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] px-3.5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={toggleAll}
                    className="inline-flex items-center gap-1.5 font-bold text-[#1E6B4B] dark:text-[#8EE0B4] hover:underline underline-offset-2"
                  >
                    <span
                      className={`inline-flex h-4 w-4 items-center justify-center rounded border ${
                        allSelected
                          ? 'border-[#232925] bg-[#1E6B4B] text-white dark:border-[#74C69D] dark:bg-[#2E7D5B]'
                          : 'border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#1C2220]'
                      }`}
                    >
                      {allSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                    </span>
                    <span>
                      {selectedRows.length} of {rows.length} selected
                    </span>
                  </button>
                  {skippedRows > 0 && (
                    <span className="text-[#525B56] dark:text-[#9CA8A0]">
                      ({skippedRows} header/non-transaction row
                      {skippedRows === 1 ? '' : 's'} skipped)
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 font-mono-num font-bold text-[#232925] dark:text-[#EDEBE4]">
                  {summary.expenses > 0 && (
                    <span>Expenses: {formatINR(summary.expenses)}</span>
                  )}
                  {summary.income > 0 && (
                    <span className="text-[#1E6B4B] dark:text-[#8EE0B4]">
                      Income: {formatINR(summary.income)}
                    </span>
                  )}
                </div>
              </div>

              {/* Bulk Online Account Tagging */}
              {selectedOnlineCount > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-[#525B56] dark:text-[#9CA8A0]">
                    Assign one online account to all {selectedOnlineCount} selected Online row
                    {selectedOnlineCount === 1 ? '' : 's'}:
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      list="csv-online-accounts-list"
                      maxLength={MAX_ONLINE_ACCOUNT_LENGTH}
                      value={bulkAccount}
                      onChange={(e) => setBulkAccount(e.target.value)}
                      placeholder="e.g. HDFC UPI, SBI Card"
                      aria-label="Bulk online account name"
                      className="min-h-[34px] w-48 rounded-lg border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] px-2.5 py-1 text-xs font-medium text-[#232925] dark:text-[#EDEBE4] focus:border-[#232925] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleApplyBulkAccount}
                      className="min-h-[34px] rounded-lg border-2 border-[#232925] dark:border-[#3A4640] bg-[#EAF2FF] dark:bg-[#1E2E3E] px-3 py-1 text-xs font-bold text-[#2C5E8A] dark:text-[#98C5EB] hover:opacity-90 whitespace-nowrap"
                    >
                      Apply to Selected
                    </button>
                  </div>
                </div>
              )}

              {selectedDuplicatesCount > 0 && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-2xl border-2 border-[#D9822B] bg-[#FFF3D6] dark:bg-[#2F2414] px-3.5 py-2.5 text-xs font-semibold text-[#7A4B16] dark:text-[#F4CA8C]"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {selectedDuplicatesCount} selected row
                    {selectedDuplicatesCount === 1 ? ' looks' : 's look'} like a transaction already saved on the same date &amp; amount. Please check or uncheck duplicates before importing.
                  </span>
                </div>
              )}

              {/* Editable Preview List */}
              <div className="space-y-2.5">
                {rows.map((row) => {
                  const effective = getEffectiveCategories(
                    row.ledgerProfile,
                    row.type,
                    categoryConfigs[row.ledgerProfile],
                  );
                  const categories: string[] = [];
                  const seenCats = new Set<string>();
                  for (const c of [...effective, row.category]) {
                    const lower = c.toLowerCase();
                    if (c && !seenCats.has(lower)) {
                      seenCats.add(lower);
                      categories.push(c);
                    }
                  }
                  const supportsCustom =
                    row.category === 'Others' || row.category === 'Other Income';
                  const isPossibleDupe = duplicateRowIds.has(row.rowId);

                  return (
                    <div
                      key={row.rowId}
                      className={`rounded-2xl border-2 p-3 transition-colors ${
                        isPossibleDupe && row.selected
                          ? 'border-[#D9822B] bg-[#FFF8EB] dark:bg-[#241E14]'
                          : row.selected
                            ? 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19]'
                            : 'border-[#EDE7DB] dark:border-[#242D29] bg-[#FFFBF2]/50 dark:bg-[#161B19]/40 opacity-60'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) =>
                            updateRow(row.rowId, { selected: e.target.checked })
                          }
                          aria-label={`Include transaction ${row.narration}`}
                          className="mt-1 h-4 w-4 rounded accent-[#1E6B4B] cursor-pointer"
                        />

                        <div className="min-w-0 flex-1 space-y-2.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p
                                className="text-xs font-semibold text-[#232925] dark:text-[#EDEBE4] break-words"
                                title={row.narration}
                              >
                                {row.narration}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                                {row.matchedRuleMatch && (
                                  <p className="text-[11px] font-semibold text-[#1E6B4B] dark:text-[#74C69D]">
                                    Auto-tagged from {row.matchedRuleMatch}
                                  </p>
                                )}
                                {isPossibleDupe && (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-[#D9822B] bg-[#FFF3D6] dark:bg-[#3A2B16] px-1.5 py-0.5 text-[10px] font-bold text-[#8A4F13] dark:text-[#F4CA8C]">
                                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    Possible duplicate
                                  </span>
                                )}
                              </div>
                            </div>

                            {onSaveCategoryRule && (
                              <button
                                type="button"
                                onClick={() =>
                                  ruleRowId === row.rowId
                                    ? setRuleRowId(null)
                                    : openInlineRuleForm(row)
                                }
                                className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg border border-[#232925]/40 dark:border-[#3A4640] bg-[#EAF2FF] dark:bg-[#1E2E3E] px-2.5 py-0.5 text-[11px] font-bold text-[#2C5E8A] dark:text-[#98C5EB] hover:opacity-90 whitespace-nowrap"
                              >
                                <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>
                                  {ruleRowId === row.rowId
                                    ? 'Close'
                                    : 'Always tag'}
                                </span>
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
                            <input
                              type="date"
                              value={row.date}
                              onChange={(e) =>
                                updateRow(row.rowId, { date: e.target.value })
                              }
                              aria-label="Transaction date"
                              style={{ colorScheme: theme }}
                              className="min-h-[38px] rounded-lg border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] px-2.5 py-1 text-xs font-medium text-[#232925] dark:text-[#EDEBE4] tabular-nums"
                            />

                            <select
                              value={row.ledgerProfile}
                              onChange={(e) =>
                                handleRowProfileChange(
                                  row.rowId,
                                  e.target.value as LedgerProfile,
                                )
                              }
                              aria-label="Ledger mode"
                              className="min-h-[38px] rounded-lg border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] px-2.5 py-1 text-xs font-medium text-[#232925] dark:text-[#EDEBE4]"
                            >
                              {LEDGER_PROFILES.map((pid) => (
                                <option key={pid} value={pid}>
                                  {LEDGER_PROFILE_META[pid].label}
                                </option>
                              ))}
                            </select>

                            <select
                              value={row.type}
                              onChange={(e) =>
                                handleRowTypeChange(
                                  row.rowId,
                                  e.target.value as TransactionType,
                                )
                              }
                              aria-label="Transaction type"
                              className="min-h-[38px] rounded-lg border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] px-2.5 py-1 text-xs font-medium text-[#232925] dark:text-[#EDEBE4]"
                            >
                              <option value="expense">Expense</option>
                              <option value="income">Income</option>
                            </select>

                            <select
                              value={row.paymentMethod}
                              onChange={(e) => {
                                const nextMethod = e.target
                                  .value as PaymentMethod;
                                updateRow(row.rowId, {
                                  paymentMethod: nextMethod,
                                  onlineAccount:
                                    nextMethod === 'Online'
                                      ? row.onlineAccount
                                      : undefined,
                                });
                              }}
                              aria-label="Payment method"
                              className="min-h-[38px] rounded-lg border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] px-2.5 py-1 text-xs font-medium text-[#232925] dark:text-[#EDEBE4]"
                            >
                              {PAYMENT_METHODS.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>

                            <select
                              value={row.category}
                              onChange={(e) =>
                                updateRow(row.rowId, {
                                  category: e.target.value as TransactionCategory,
                                })
                              }
                              aria-label="Category"
                              className="min-h-[38px] rounded-lg border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] px-2.5 py-1 text-xs font-medium text-[#232925] dark:text-[#EDEBE4]"
                            >
                              {categories.map((cat) => (
                                <option key={cat} value={cat}>
                                  {getCategoryMeta(cat).label}
                                </option>
                              ))}
                            </select>

                            <div className="relative">
                              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                                ₹
                              </span>
                              <input
                                type="number"
                                inputMode="decimal"
                                step="any"
                                min="0.01"
                                max="10000000"
                                value={row.amount || ''}
                                onChange={(e) =>
                                  updateRow(row.rowId, {
                                    amount: Number(e.target.value),
                                  })
                                }
                                aria-label="Amount in rupees"
                                className="w-full min-h-[38px] rounded-lg border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] pl-6 pr-2.5 py-1 font-mono-num text-xs font-bold text-[#232925] dark:text-[#EDEBE4]"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            <input
                              type="text"
                              maxLength={MAX_VENDOR_LENGTH}
                              value={row.vendor}
                              onChange={(e) =>
                                updateRow(row.rowId, {
                                  vendor: e.target.value,
                                })
                              }
                              placeholder="Vendor / Where spent (e.g. Zomato)"
                              aria-label="Vendor or merchant"
                              className="w-full min-h-[36px] rounded-lg border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] px-2.5 py-1 text-xs text-[#232925] dark:text-[#EDEBE4]"
                            />

                            {row.paymentMethod === 'Online' && (
                              <input
                                type="text"
                                list="csv-online-accounts-list"
                                maxLength={MAX_ONLINE_ACCOUNT_LENGTH}
                                value={row.onlineAccount ?? ''}
                                onChange={(e) =>
                                  updateRow(row.rowId, {
                                    onlineAccount: e.target.value,
                                  })
                                }
                                placeholder="Online account (optional, e.g. HDFC UPI)"
                                aria-label="Online account"
                                className="w-full min-h-[36px] rounded-lg border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] px-2.5 py-1 text-xs text-[#232925] dark:text-[#EDEBE4]"
                              />
                            )}

                            {supportsCustom && (
                              <input
                                type="text"
                                maxLength={MAX_CUSTOM_CATEGORY_LENGTH}
                                value={row.customCategory}
                                onChange={(e) =>
                                  updateRow(row.rowId, {
                                    customCategory: e.target.value,
                                  })
                                }
                                placeholder="Optional custom label (max 40 chars)"
                                aria-label="Custom category label"
                                className="w-full min-h-[36px] rounded-lg border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] px-2.5 py-1 text-xs text-[#232925] dark:text-[#EDEBE4]"
                              />
                            )}
                          </div>

                          {ruleRowId === row.rowId && onSaveCategoryRule && (
                            <div className="rounded-xl border-2 border-dashed border-[#2C5E8A]/40 dark:border-[#76B0E0]/40 bg-[#EAF2FF]/50 dark:bg-[#1A2530] p-2.5 space-y-2">
                              <p className="text-[11px] font-bold text-[#232925] dark:text-[#EDEBE4]">
                                Always tag matching UPI ID or account as{' '}
                                <span className="text-[#1E6B4B] dark:text-[#8EE0B4]">
                                  {row.category}
                                </span>{' '}
                                ({LEDGER_PROFILE_META[row.ledgerProfile].label}):
                              </p>
                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                <input
                                  type="text"
                                  maxLength={MAX_RULE_MATCH_LENGTH}
                                  value={ruleMatchDraft}
                                  onChange={(e) =>
                                    setRuleMatchDraft(e.target.value)
                                  }
                                  placeholder="e.g. zomato@okaxis or HDFC UPI"
                                  aria-label="UPI ID or account pattern to remember"
                                  className="flex-1 min-h-[36px] rounded-lg border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#141917] px-2.5 py-1 text-xs font-medium text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={ruleSaving}
                                  onClick={() =>
                                    void handleSaveInlineRule(row)
                                  }
                                  className="cartoon-btn min-h-[36px] rounded-lg bg-[#1E6B4B] hover:bg-[#165239] disabled:opacity-50 px-3 py-1 text-xs font-bold text-[#FFFDF9] whitespace-nowrap"
                                >
                                  {ruleSaving ? 'Saving...' : 'Save All-Time Tag'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t-2 border-[#EDE7DB] dark:border-[#2C3631] px-5 py-4 sm:px-6">
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            className="min-h-[44px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-4 py-2 text-sm font-bold text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={importing || selectedRows.length === 0}
            onClick={() => void handleImportSubmit()}
            className="cartoon-btn min-h-[44px] rounded-xl bg-[#1E6B4B] hover:bg-[#165239] dark:bg-[#2E7D5B] disabled:opacity-50 px-5 py-2 text-sm font-bold text-[#FFFDF9]"
          >
            {importing
              ? 'Importing...'
              : `Import ${selectedRows.length} Transaction${selectedRows.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
