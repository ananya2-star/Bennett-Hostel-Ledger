import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Download,
  Landmark,
  Pencil,
  Plus,
  Search,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTheme } from '../context/ThemeContext';
import {
  downloadCsvFile,
  exportTransactionsToCsv,
} from '../lib/csvUtils';
import {
  DATE_REGEX,
  formatDisplayDate,
  formatINR,
  formatMonthYear,
  getDateGroupContext,
  MAX_CUSTOM_CATEGORY_LENGTH,
  MAX_ONLINE_ACCOUNT_LENGTH,
  sanitizeAmount,
  sanitizeOnlineAccount,
} from '../lib/formatters';
import type { TransactionInput } from '../services/expenseService';
import {
  CATEGORY_META,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  type ExpenseRecord,
  type PaymentMethod,
  type TransactionCategory,
  type TransactionType,
} from '../types/expense';
import { CategoryIcon } from './CategoryIcon';
import { CsvImportModal } from './CsvImportModal';

interface ExpenseHistoryProps {
  selectedMonth: string;
  transactions: ExpenseRecord[];
  onlineAccounts: string[];
  loading: boolean;
  onUpdateTransaction: (
    expenseId: string,
    input: TransactionInput,
  ) => Promise<void>;
  onDeleteTransaction: (expenseId: string) => Promise<void>;
  onImportTransactions: (inputs: TransactionInput[]) => Promise<number>;
  onFocusAddForm?: () => void;
}

type TypeFilter = 'all' | TransactionType;
type PaymentFilter = 'all' | PaymentMethod;
type CategoryFilter = 'All' | TransactionCategory;

interface DateGroup {
  date: string;
  dailySpent: number;
  dailyReceived: number;
  items: ExpenseRecord[];
}

export function ExpenseHistory({
  selectedMonth,
  transactions,
  onlineAccounts,
  loading,
  onUpdateTransaction,
  onDeleteTransaction,
  onImportTransactions,
  onFocusAddForm,
}: ExpenseHistoryProps) {
  const { theme } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');

  const [showImportModal, setShowImportModal] = useState(false);
  const [csvStatus, setCsvStatus] = useState<string | null>(null);

  const [editingItem, setEditingItem] = useState<ExpenseRecord | null>(null);
  const [editType, setEditType] = useState<TransactionType>('expense');
  const [editPaymentMethod, setEditPaymentMethod] =
    useState<PaymentMethod>('Online');
  const [editOnlineAccount, setEditOnlineAccount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editCategory, setEditCategory] =
    useState<TransactionCategory>('Food');
  const [editCustomCategory, setEditCustomCategory] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  const [deletingItem, setDeletingItem] = useState<ExpenseRecord | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  useEffect(() => {
    if (!csvStatus) return;
    const timer = window.setTimeout(() => setCsvStatus(null), 4500);
    return () => window.clearTimeout(timer);
  }, [csvStatus]);

  const availableOnlineAccounts = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const acc of onlineAccounts) {
      const trimmed = acc.trim();
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        list.push(trimmed);
      }
    }
    for (const tx of transactions) {
      if (tx.paymentMethod === 'Online' && tx.onlineAccount) {
        const trimmed = tx.onlineAccount.trim();
        const lower = trimmed.toLowerCase();
        if (trimmed && !seen.has(lower)) {
          seen.add(lower);
          list.push(trimmed);
        }
      }
    }
    return list;
  }, [onlineAccounts, transactions]);

  const handleTypeFilterChange = (nextType: TypeFilter) => {
    setTypeFilter(nextType);
    if (
      nextType === 'expense' &&
      categoryFilter !== 'All' &&
      !(EXPENSE_CATEGORIES as readonly string[]).includes(categoryFilter)
    ) {
      setCategoryFilter('All');
    } else if (
      nextType === 'income' &&
      categoryFilter !== 'All' &&
      !(INCOME_CATEGORIES as readonly string[]).includes(categoryFilter)
    ) {
      setCategoryFilter('All');
    }
  };

  const handlePaymentFilterChange = (nextMethod: PaymentFilter) => {
    setPaymentFilter(nextMethod);
    if (nextMethod === 'Cash') {
      setAccountFilter('all');
    }
  };

  const filteredTransactions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return transactions.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (paymentFilter !== 'all' && item.paymentMethod !== paymentFilter) {
        return false;
      }
      if (accountFilter !== 'all') {
        if (item.paymentMethod !== 'Online') return false;
        if (accountFilter === '__unassigned__') {
          if (item.onlineAccount) return false;
        } else if (item.onlineAccount !== accountFilter) {
          return false;
        }
      }
      if (categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (query) {
        const metaLabel = CATEGORY_META[item.category]?.label ?? item.category;
        const haystack = [
          item.category,
          metaLabel,
          item.customCategory ?? '',
          item.paymentMethod ?? '',
          item.onlineAccount ?? '',
          item.type,
          formatDisplayDate(item.date),
          item.date,
          String(item.amount),
          formatINR(item.amount),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [
    transactions,
    typeFilter,
    paymentFilter,
    accountFilter,
    categoryFilter,
    searchQuery,
  ]);

  const groupedByDate = useMemo<DateGroup[]>(() => {
    const map = new Map<string, ExpenseRecord[]>();
    for (const item of filteredTransactions) {
      const existing = map.get(item.date);
      if (existing) {
        existing.push(item);
      } else {
        map.set(item.date, [item]);
      }
    }

    const sortedDates = Array.from(map.keys()).sort((a, b) =>
      b.localeCompare(a),
    );

    return sortedDates.map((date) => {
      const items = (map.get(date) ?? []).slice().sort((a, b) => {
        const aMs = a.createdAt?.toMillis?.() ?? 0;
        const bMs = b.createdAt?.toMillis?.() ?? 0;
        return bMs - aMs;
      });
      let dailySpent = 0;
      let dailyReceived = 0;
      for (const item of items) {
        if (item.type === 'income') {
          dailyReceived += item.amount;
        } else {
          dailySpent += item.amount;
        }
      }
      return { date, dailySpent, dailyReceived, items };
    });
  }, [filteredTransactions]);

  const openEditModal = (item: ExpenseRecord) => {
    setEditingItem(item);
    setEditType(item.type);
    setEditPaymentMethod(item.paymentMethod ?? 'Online');
    setEditOnlineAccount(item.onlineAccount ?? '');
    setEditDate(item.date);
    setEditCategory(item.category);
    setEditCustomCategory(item.customCategory ?? '');
    setEditAmount(String(item.amount));
    setEditError(null);
  };

  const handleEditTypeSwitch = (nextType: TransactionType) => {
    if (nextType === editType) return;
    setEditType(nextType);
    setEditCategory(nextType === 'expense' ? 'Food' : 'Salary');
    setEditCustomCategory('');
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setEditError(null);

    if (!DATE_REGEX.test(editDate)) {
      setEditError('Please choose a valid date.');
      return;
    }

    const parsedAmount = sanitizeAmount(editAmount);
    if (parsedAmount === null) {
      setEditError('Enter an amount greater than ₹0 (up to ₹1,00,00,000).');
      return;
    }

    const supportsCustom =
      editCategory === 'Others' || editCategory === 'Other Income';
    const trimmedCustom = editCustomCategory.trim();

    setEditSaving(true);
    try {
      await onUpdateTransaction(editingItem.id, {
        type: editType,
        paymentMethod: editPaymentMethod,
        onlineAccount: sanitizeOnlineAccount(editPaymentMethod, editOnlineAccount),
        date: editDate,
        category: editCategory,
        customCategory:
          supportsCustom && trimmedCustom ? trimmedCustom : undefined,
        amount: parsedAmount,
      });
      setEditingItem(null);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Unable to update transaction.',
      );
    } finally {
      setEditSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deletingItem) return;
    setDeletingBusy(true);
    try {
      await onDeleteTransaction(deletingItem.id);
      setDeletingItem(null);
    } finally {
      setDeletingBusy(false);
    }
  };

  const filteredSummary = useMemo(() => {
    let spent = 0;
    let received = 0;
    for (const item of filteredTransactions) {
      if (item.type === 'income') {
        received += item.amount;
      } else {
        spent += item.amount;
      }
    }
    return { spent, received };
  }, [filteredTransactions]);

  const handleExportCsv = () => {
    if (transactions.length === 0) return;
    const { csvContent, filename } = exportTransactionsToCsv(
      transactions,
      selectedMonth,
    );
    downloadCsvFile(csvContent, filename);
    setCsvStatus(
      `Exported ${transactions.length} transaction${transactions.length === 1 ? '' : 's'} for ${formatMonthYear(selectedMonth)}.`,
    );
  };

  const handleImportCsv = async (inputs: TransactionInput[]): Promise<number> => {
    const importedCount = await onImportTransactions(inputs);
    setCsvStatus(
      `Imported ${importedCount} transaction${importedCount === 1 ? '' : 's'} from bank statement.`,
    );
    return importedCount;
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    typeFilter !== 'all' ||
    paymentFilter !== 'all' ||
    accountFilter !== 'all' ||
    categoryFilter !== 'All';

  const editCategories =
    editType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const editSupportsCustom =
    editCategory === 'Others' || editCategory === 'Other Income';

  return (
    <section
      aria-label="Transaction history"
      className="cartoon-card rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold text-[#232925] dark:text-[#EDEBE4]">
            Transaction History
          </h2>
          <p className="text-xs font-medium text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
            {filteredTransactions.length}{' '}
            {filteredTransactions.length === 1 ? 'entry' : 'entries'}
            {filteredSummary.spent > 0 &&
              ` · Spent ${formatINR(filteredSummary.spent)}`}
            {filteredSummary.received > 0 &&
              ` · Received ${formatINR(filteredSummary.received)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="cartoon-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFFBF2] dark:bg-[#161B19] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] px-3 py-1.5 text-xs font-bold text-[#232925] dark:text-[#EDEBE4] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Import CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={transactions.length === 0}
            className="cartoon-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#E7F7EE] dark:bg-[#1B3529] hover:bg-[#D5EFE0] dark:hover:bg-[#234334] disabled:opacity-45 disabled:pointer-events-none px-3 py-1.5 text-xs font-bold text-[#1E6B4B] dark:text-[#8EE0B4] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Export to CSV</span>
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setTypeFilter('all');
                setPaymentFilter('all');
                setAccountFilter('all');
                setCategoryFilter('All');
              }}
              className="min-h-[40px] px-1.5 text-xs font-bold text-[#1E6B4B] dark:text-[#8EE0B4] hover:underline underline-offset-2 whitespace-nowrap"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {csvStatus && (
        <div
          role="status"
          aria-live="polite"
          className="mt-3 flex items-center justify-between gap-2 rounded-xl border-2 border-[#1E6B4B] bg-[#E7F7EE] dark:bg-[#192D23] px-3.5 py-2.5 text-xs font-semibold text-[#1E6B4B] dark:text-[#B7E4C7]"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{csvStatus}</span>
          </span>
          <button
            type="button"
            onClick={() => setCsvStatus(null)}
            aria-label="Dismiss notification"
            className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Search + Filters: Transaction Type, Payment Method, Category, Online Account */}
      <div className="mt-4 space-y-2.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6C726E] dark:text-[#8A968E]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by category, label, account, amount, or date..."
            aria-label="Search transactions"
            className="w-full min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] pl-9 pr-9 py-2 text-xs sm:text-sm text-[#232925] dark:text-[#EDEBE4] placeholder:text-[#7A817C] dark:placeholder:text-[#738077] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#222B25]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Type Filter */}
          <div
            role="tablist"
            aria-label="Filter by transaction type"
            className="inline-flex rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] p-0.5"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'expense', label: 'Expenses' },
                { id: 'income', label: 'Income' },
              ] as const
            ).map((tab) => {
              const active = typeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleTypeFilterChange(tab.id)}
                  className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                      : 'text-[#525B56] dark:text-[#9CA8A0] hover:text-[#232925] dark:hover:text-[#EDEBE4]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Payment Method Filter */}
          <div
            role="tablist"
            aria-label="Filter by payment method"
            className="inline-flex rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] p-0.5"
          >
            {(
              [
                { id: 'all', label: 'Any method' },
                { id: 'Cash', label: 'Cash' },
                { id: 'Online', label: 'Online' },
              ] as const
            ).map((tab) => {
              const active = paymentFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handlePaymentFilterChange(tab.id)}
                  className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                      : 'text-[#525B56] dark:text-[#9CA8A0] hover:text-[#232925] dark:hover:text-[#EDEBE4]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Category & Online Account Filter Dropdowns */}
        <div className="flex flex-wrap items-center gap-2">
          <div>
            <label htmlFor="history-category-filter" className="sr-only">
              Filter by category
            </label>
            <select
              id="history-category-filter"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as CategoryFilter)
              }
              className="w-full sm:w-auto min-w-[200px] min-h-[40px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-xs font-semibold text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
            >
              <option value="All">All categories</option>
              {typeFilter !== 'income' && (
                <optgroup label="Expense Categories">
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </optgroup>
              )}
              {typeFilter !== 'expense' && (
                <optgroup label="Income Sources">
                  {INCOME_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {paymentFilter !== 'Cash' && availableOnlineAccounts.length > 0 && (
            <div>
              <label htmlFor="history-account-filter" className="sr-only">
                Filter by online account
              </label>
              <select
                id="history-account-filter"
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
                className="w-full sm:w-auto min-w-[180px] min-h-[40px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#EAF2FF] dark:bg-[#1B2533] px-3 py-1.5 text-xs font-semibold text-[#2C5E8A] dark:text-[#98C5EB] focus:outline-none"
              >
                <option value="all">All online accounts</option>
                {availableOnlineAccounts.map((acc) => (
                  <option key={acc} value={acc}>
                    {acc}
                  </option>
                ))}
                <option value="__unassigned__">Unassigned online</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Grouped Transaction List */}
      <div className="mt-5">
        {loading ? (
          <div className="space-y-4" aria-busy="true">
            {[1, 2, 3].map((g) => (
              <div key={g} className="space-y-2">
                <div className="h-4 w-36 animate-pulse rounded bg-[#EDE7DB] dark:bg-[#232D27]" />
                <div className="h-14 w-full animate-pulse rounded-xl bg-[#EDE7DB] dark:bg-[#232D27]" />
              </div>
            ))}
          </div>
        ) : groupedByDate.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] px-5 py-12 text-center">
            <p className="text-sm font-bold text-[#232925] dark:text-[#EDEBE4]">
              {!hasActiveFilters
                ? 'No transactions recorded for this month yet.'
                : 'No transactions match the selected filters.'}
            </p>
            <p className="mt-1 text-xs text-[#525B56] dark:text-[#9CA8A0]">
              {!hasActiveFilters
                ? 'Record your first expense or received money to start tracking.'
                : 'Try adjusting the search, type, payment method, account, or category filter.'}
            </p>
            {!hasActiveFilters && onFocusAddForm && (
              <button
                type="button"
                onClick={onFocusAddForm}
                className="cartoon-btn mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1E6B4B] hover:bg-[#165239] dark:bg-[#2E7D5B] px-4 py-2 text-sm font-bold text-[#FFFDF9]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Record First Entry</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {groupedByDate.map((group) => {
              const dayContext = getDateGroupContext(group.date);
              return (
                <div key={group.date}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b-2 border-[#EDE7DB] dark:border-[#2C3631]">
                    <div className="flex items-baseline gap-2 text-sm">
                      <span className="font-bold text-[#232925] dark:text-[#EDEBE4] tabular-nums">
                        {formatDisplayDate(group.date)}
                      </span>
                      {dayContext && (
                        <>
                          <span
                            aria-hidden="true"
                            className="text-[#9CA8A0] dark:text-[#565E58]"
                          >
                            ·
                          </span>
                          <span className="text-xs font-semibold text-[#525B56] dark:text-[#9CA8A0]">
                            {dayContext}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-3 font-mono-num text-xs sm:text-sm font-bold">
                      {group.dailySpent > 0 && (
                        <span className="text-[#232925] dark:text-[#EDEBE4]">
                          Spent: {formatINR(group.dailySpent)}
                        </span>
                      )}
                      {group.dailyReceived > 0 && (
                        <span className="text-[#1E6B4B] dark:text-[#8EE0B4]">
                          Received: {formatINR(group.dailyReceived)}
                        </span>
                      )}
                    </div>
                  </div>

                  <ul className="divide-y divide-[#F0EAE0] dark:divide-[#26302B]">
                    {group.items.map((item) => {
                      const meta = CATEGORY_META[item.category];
                      const isIncome = item.type === 'income';
                      const categoryLabel = item.customCategory
                        ? `${meta.label} · ${item.customCategory}`
                        : meta.label;

                      return (
                        <li
                          key={item.id}
                          className="flex items-center justify-between gap-3 py-3 min-h-[64px]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#232925]/25 dark:border-white/10 ${meta.iconBg} ${meta.iconText}`}
                            >
                              <CategoryIcon
                                category={item.category}
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#232925] dark:text-[#EDEBE4] truncate">
                                {categoryLabel}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#525B56] dark:text-[#9CA8A0]">
                                <span className="tabular-nums">
                                  {formatDisplayDate(item.date)}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{isIncome ? 'Income' : 'Expense'}</span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  {item.paymentMethod === 'Cash' ? (
                                    <Banknote
                                      className="h-3 w-3 shrink-0"
                                      aria-hidden="true"
                                    />
                                  ) : item.paymentMethod === 'Online' ? (
                                    <Smartphone
                                      className="h-3 w-3 shrink-0"
                                      aria-hidden="true"
                                    />
                                  ) : null}
                                  <span>
                                    {item.paymentMethod === 'Online' &&
                                    item.onlineAccount
                                      ? `Online · ${item.onlineAccount}`
                                      : (item.paymentMethod ?? 'Method not set')}
                                  </span>
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                            <span
                              className={`mr-1 inline-flex items-center gap-0.5 font-mono-num text-sm sm:text-base font-bold ${
                                isIncome
                                  ? 'text-[#1E6B4B] dark:text-[#8EE0B4]'
                                  : 'text-[#232925] dark:text-[#EDEBE4]'
                              }`}
                            >
                              {isIncome ? (
                                <ArrowDownLeft
                                  className="h-3.5 w-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ArrowUpRight
                                  className="h-3.5 w-3.5 shrink-0 text-[#C04444] dark:text-[#EE9B9B]"
                                  aria-hidden="true"
                                />
                              )}
                              <span>
                                {isIncome ? '+' : '-'}
                                {formatINR(item.amount)}
                              </span>
                            </span>

                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              aria-label={`Edit ${categoryLabel} of ${formatINR(item.amount)}`}
                              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] hover:text-[#232925] dark:hover:text-[#EDEBE4] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E6B4B]"
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeletingItem(item)}
                              aria-label={`Delete ${categoryLabel} of ${formatINR(item.amount)}`}
                              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FCEAEA] dark:hover:bg-red-950/40 hover:text-[#C04444] dark:hover:text-[#EE9B9B] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C04444]"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Transaction Modal */}
      {editingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-transaction-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
        >
          <div className="cartoon-card w-full max-h-[92vh] overflow-y-auto sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3
                id="edit-transaction-title"
                className="font-display text-lg font-bold text-[#232925] dark:text-[#EDEBE4]"
              >
                Edit Transaction
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                aria-label="Close edit dialog"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#525B56] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleEditSubmit(e)}
              className="mt-4 space-y-4"
            >
              {/* Edit Type */}
              <div>
                <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                  Transaction type
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] p-1">
                  {(['expense', 'income'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={editType === t}
                      onClick={() => handleEditTypeSwitch(t)}
                      className={`min-h-[40px] rounded-xl px-3 py-1.5 text-sm font-bold transition-colors ${
                        editType === t
                          ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                          : 'text-[#525B56] dark:text-[#9CA8A0]'
                      }`}
                    >
                      {t === 'expense' ? 'Expense' : 'Income'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Edit Date + Payment Method */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="edit-tx-date"
                      className="text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                    >
                      Date
                    </label>
                    <span className="text-[11px] text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
                      {formatDisplayDate(editDate)}
                    </span>
                  </div>
                  <input
                    id="edit-tx-date"
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    required
                    style={{ colorScheme: theme }}
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-2 text-sm font-semibold text-[#232925] dark:text-[#EDEBE4] tabular-nums focus:outline-none"
                  />
                </div>

                <div>
                  <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                    Payment method
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {PAYMENT_METHODS.map((method) => {
                      const selected = editPaymentMethod === method;
                      return (
                        <button
                          key={method}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setEditPaymentMethod(method)}
                          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 text-sm font-bold transition-colors ${
                            selected
                              ? 'border-[#232925] dark:border-[#74C69D] bg-[#E7F7EE] text-[#1E6B4B] dark:bg-[#1B3529] dark:text-[#8EE0B4]'
                              : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#141917] text-[#525B56] dark:text-[#9CA8A0]'
                          }`}
                        >
                          {method === 'Cash' ? (
                            <Banknote className="h-4 w-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
                          )}
                          <span>{method}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Edit Online Account when Online */}
              {editPaymentMethod === 'Online' && (
                <div className="rounded-2xl border-2 border-dashed border-[#C7BDA9] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="edit-tx-online-account"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#232925] dark:text-[#EDEBE4]"
                    >
                      <Landmark
                        className="h-3.5 w-3.5 text-[#2C5E8A] dark:text-[#76B0E0]"
                        aria-hidden="true"
                      />
                      <span>Online account (optional)</span>
                    </label>
                    {editOnlineAccount && (
                      <button
                        type="button"
                        onClick={() => setEditOnlineAccount('')}
                        className="text-[11px] font-bold text-[#525B56] dark:text-[#9CA8A0] hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {availableOnlineAccounts.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {availableOnlineAccounts.map((acc) => {
                        const active = editOnlineAccount === acc;
                        return (
                          <button
                            key={acc}
                            type="button"
                            onClick={() =>
                              setEditOnlineAccount(active ? '' : acc)
                            }
                            className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                              active
                                ? 'border-[#232925] dark:border-[#76B0E0] bg-[#EAF2FF] text-[#2C5E8A] dark:bg-[#1E2E3E] dark:text-[#98C5EB]'
                                : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] text-[#525B56] dark:text-[#9CA8A0]'
                            }`}
                          >
                            {acc}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <input
                    id="edit-tx-online-account"
                    type="text"
                    maxLength={MAX_ONLINE_ACCOUNT_LENGTH}
                    value={editOnlineAccount}
                    onChange={(e) => setEditOnlineAccount(e.target.value)}
                    placeholder="e.g. HDFC UPI, SBI Card (optional)"
                    className="w-full min-h-[38px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] px-3 py-1.5 text-xs font-medium text-[#232925] dark:text-[#EDEBE4] focus:border-[#232925] focus:outline-none"
                  />
                </div>
              )}

              {/* Edit Category */}
              <div>
                <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                  Category
                </span>
                <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                  {editCategories.map((cat) => {
                    const selected = editCategory === cat;
                    const meta = CATEGORY_META[cat];
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setEditCategory(cat)}
                        className={`flex min-h-[42px] items-center gap-2 rounded-xl border-2 px-2.5 py-2 text-left text-xs font-bold transition-colors ${
                          selected
                            ? 'border-[#232925] dark:border-[#74C69D] bg-[#E7F7EE] text-[#1E6B4B] dark:bg-[#1B3529] dark:text-[#B7E4C7]'
                            : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#141917] text-[#232925] dark:text-[#D5DCD7]'
                        }`}
                      >
                        <CategoryIcon
                          category={cat}
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">{meta.label}</span>
                      </button>
                    );
                  })}
                </div>

                {editSupportsCustom && (
                  <input
                    type="text"
                    maxLength={MAX_CUSTOM_CATEGORY_LENGTH}
                    value={editCustomCategory}
                    onChange={(e) => setEditCustomCategory(e.target.value)}
                    placeholder="Optional custom label"
                    aria-label="Optional custom label"
                    className="mt-2.5 w-full min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3.5 py-2 text-sm text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                  />
                )}
              </div>

              {/* Edit Amount */}
              <div>
                <label
                  htmlFor="edit-tx-amount"
                  className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                >
                  Amount (₹)
                </label>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-[#525B56] dark:text-[#9CA8A0]">
                    ₹
                  </span>
                  <input
                    id="edit-tx-amount"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.01"
                    max="10000000"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    required
                    className="w-full min-h-[46px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] pl-8 pr-4 py-2 font-mono-num text-base font-bold text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                  />
                </div>
              </div>

              {editError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border-2 border-[#9E3434] bg-[#FCEAEA] dark:bg-[#381E1E] px-3 py-2 text-sm font-medium text-[#7D2828] dark:text-[#F0B4B4]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="min-h-[44px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-4 py-2 text-sm font-bold text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="cartoon-btn min-h-[44px] rounded-xl bg-[#1E6B4B] hover:bg-[#165239] dark:bg-[#2E7D5B] disabled:opacity-60 px-5 py-2 text-sm font-bold text-[#FFFDF9]"
                >
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-tx-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
        >
          <div className="cartoon-card w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6">
            <h3
              id="delete-tx-title"
              className="font-display text-lg font-bold text-[#232925] dark:text-[#EDEBE4]"
            >
              Delete Transaction?
            </h3>
            <p className="mt-2 text-sm text-[#525B56] dark:text-[#B4BEB7]">
              Remove{' '}
              <span className="font-bold text-[#232925] dark:text-[#EDEBE4]">
                {formatINR(deletingItem.amount)}
              </span>{' '}
              ({deletingItem.type === 'income' ? 'Income' : 'Expense'} ·{' '}
              {deletingItem.category}) on{' '}
              <span className="tabular-nums">
                {formatDisplayDate(deletingItem.date)}
              </span>
              ? This action cannot be undone.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingItem(null)}
                className="min-h-[44px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-4 py-2 text-sm font-bold text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => void confirmDelete()}
                className="cartoon-btn min-h-[44px] rounded-xl bg-[#C04444] hover:bg-[#9E3434] disabled:opacity-60 px-4 py-2 text-sm font-bold text-white"
              >
                {deletingBusy ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bank Statement CSV Import Modal */}
      {showImportModal && (
        <CsvImportModal
          onlineAccounts={availableOnlineAccounts}
          onImport={handleImportCsv}
          onClose={() => setShowImportModal(false)}
        />
      )}
    </section>
  );
}
