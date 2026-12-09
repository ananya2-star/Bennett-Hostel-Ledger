import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  RotateCcw,
  Scissors,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  formatDisplayDate,
  formatINR,
  getUncutAmount,
  sanitizeAmount,
} from '../lib/formatters';
import {
  getEffectiveEntryKind,
  LEDGER_PROFILE_META,
  type ExpenseRecord,
  type LedgerProfile,
} from '../types/expense';

interface CutTransactionsModalProps {
  open: boolean;
  ledgerProfile: LedgerProfile;
  periodTitle: string;
  periodTransactions: ExpenseRecord[];
  allModeTransactions: ExpenseRecord[];
  onCutTransactions: (
    allocations: Array<{ id: string; nextCutOffsetAmount: number }>,
    cutGroupId: string,
  ) => Promise<void>;
  onUncutTransactions: (expenseIds: string[]) => Promise<void>;
  onClose: () => void;
}

type ModalTab = 'create' | 'manage';
type ScopeFilter = 'period' | 'all';

export function CutTransactionsModal({
  open,
  ledgerProfile,
  periodTitle,
  periodTransactions,
  allModeTransactions,
  onCutTransactions,
  onUncutTransactions,
  onClose,
}: CutTransactionsModalProps) {
  const profileMeta = LEDGER_PROFILE_META[ledgerProfile];

  const [tab, setTab] = useState<ModalTab>('create');
  const [scope, setScope] = useState<ScopeFilter>('period');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedExpenseIds, setSelectedExpenseIds] = useState<string[]>([]);
  const [selectedIncomeIds, setSelectedIncomeIds] = useState<string[]>([]);
  const [customCutInput, setCustomCutInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const periodHasBothSides = useMemo(() => {
    let hasExp = false;
    let hasInc = false;
    for (const tx of periodTransactions) {
      if (getEffectiveEntryKind(tx) !== 'standard') continue;
      if (getUncutAmount(tx) <= 0.005) continue;
      if (tx.type === 'expense') hasExp = true;
      else if (tx.type === 'income') hasInc = true;
    }
    return hasExp && hasInc;
  }, [periodTransactions]);

  useEffect(() => {
    if (!open) return;
    setTab('create');
    setScope(periodHasBothSides ? 'period' : 'all');
    setSearchQuery('');
    setSelectedExpenseIds([]);
    setSelectedIncomeIds([]);
    setCustomCutInput('');
    setError(null);
    setNotice(null);
  }, [open, periodHasBothSides, ledgerProfile]);

  const scopedSource = scope === 'period' ? periodTransactions : allModeTransactions;

  const { expenseCandidates, incomeCandidates } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const expenses: ExpenseRecord[] = [];
    const incomes: ExpenseRecord[] = [];

    const sorted = scopedSource
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date));

    for (const tx of sorted) {
      if (getEffectiveEntryKind(tx) !== 'standard') continue;
      if (getUncutAmount(tx) <= 0.005) continue;

      if (q) {
        const hay = [
          tx.category,
          tx.vendor ?? '',
          tx.customCategory ?? '',
          tx.onlineAccount ?? '',
          tx.paymentMethod ?? '',
          tx.date,
          formatDisplayDate(tx.date),
          String(tx.amount),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) continue;
      }

      if (tx.type === 'expense') {
        expenses.push(tx);
      } else {
        incomes.push(tx);
      }
    }

    return { expenseCandidates: expenses, incomeCandidates: incomes };
  }, [scopedSource, searchQuery]);

  const txMap = useMemo(() => {
    const map = new Map<string, ExpenseRecord>();
    for (const tx of allModeTransactions) {
      map.set(tx.id, tx);
    }
    return map;
  }, [allModeTransactions]);

  const selectedExpenseTotal = useMemo(() => {
    let sum = 0;
    for (const id of selectedExpenseIds) {
      const tx = txMap.get(id);
      if (tx) sum += getUncutAmount(tx);
    }
    return Math.round(sum * 100) / 100;
  }, [selectedExpenseIds, txMap]);

  const selectedIncomeTotal = useMemo(() => {
    let sum = 0;
    for (const id of selectedIncomeIds) {
      const tx = txMap.get(id);
      if (tx) sum += getUncutAmount(tx);
    }
    return Math.round(sum * 100) / 100;
  }, [selectedIncomeIds, txMap]);

  const maxCutAmount = useMemo(
    () =>
      Math.round(Math.min(selectedExpenseTotal, selectedIncomeTotal) * 100) /
      100,
    [selectedExpenseTotal, selectedIncomeTotal],
  );

  useEffect(() => {
    if (maxCutAmount > 0.005) {
      setCustomCutInput(String(maxCutAmount));
    } else {
      setCustomCutInput('');
    }
  }, [maxCutAmount]);

  const activeCutGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        groupId: string;
        items: ExpenseRecord[];
        expenseCutTotal: number;
        incomeCutTotal: number;
      }
    >();

    for (const tx of allModeTransactions) {
      const cutAmt =
        typeof tx.cutOffsetAmount === 'number' && tx.cutOffsetAmount > 0.005
          ? Math.min(tx.amount, tx.cutOffsetAmount)
          : 0;
      if (cutAmt <= 0.005) continue;
      const gid = tx.cutGroupId ?? tx.id;
      const existing = groups.get(gid) ?? {
        groupId: gid,
        items: [],
        expenseCutTotal: 0,
        incomeCutTotal: 0,
      };
      existing.items.push(tx);
      if (tx.type === 'expense') {
        existing.expenseCutTotal += cutAmt;
      } else {
        existing.incomeCutTotal += cutAmt;
      }
      groups.set(gid, existing);
    }

    return Array.from(groups.values()).sort((a, b) => {
      const aDate = a.items[0]?.date ?? '';
      const bDate = b.items[0]?.date ?? '';
      return bDate.localeCompare(aDate);
    });
  }, [allModeTransactions]);

  if (!open) return null;

  const toggleSelection = (
    id: string,
    list: string[],
    setter: (next: string[]) => void,
  ) => {
    setError(null);
    setNotice(null);
    if (list.includes(id)) {
      setter(list.filter((item) => item !== id));
    } else {
      setter([...list, id]);
    }
  };

  const handleConfirmCut = async () => {
    setError(null);
    setNotice(null);

    if (selectedExpenseIds.length === 0 || selectedIncomeIds.length === 0) {
      setError('Select at least 1 Expense and 1 Income entry to cut.');
      return;
    }

    const parsedCut = sanitizeAmount(customCutInput);
    if (parsedCut === null || parsedCut > maxCutAmount + 0.005) {
      setError(
        `Cut amount must be between ₹0.01 and ${formatINR(maxCutAmount)}.`,
      );
      return;
    }

    const targetCut = Math.min(parsedCut, maxCutAmount);
    const allocations: Array<{ id: string; nextCutOffsetAmount: number }> = [];

    let remainingExp = targetCut;
    for (const id of selectedExpenseIds) {
      if (remainingExp <= 0.001) break;
      const tx = txMap.get(id);
      if (!tx) continue;
      const uncut = getUncutAmount(tx);
      const take = Math.min(uncut, remainingExp);
      if (take > 0.001) {
        allocations.push({
          id: tx.id,
          nextCutOffsetAmount:
            Math.round(((tx.cutOffsetAmount ?? 0) + take) * 100) / 100,
        });
        remainingExp = Math.round((remainingExp - take) * 100) / 100;
      }
    }

    let remainingInc = targetCut;
    for (const id of selectedIncomeIds) {
      if (remainingInc <= 0.001) break;
      const tx = txMap.get(id);
      if (!tx) continue;
      const uncut = getUncutAmount(tx);
      const take = Math.min(uncut, remainingInc);
      if (take > 0.001) {
        allocations.push({
          id: tx.id,
          nextCutOffsetAmount:
            Math.round(((tx.cutOffsetAmount ?? 0) + take) * 100) / 100,
        });
        remainingInc = Math.round((remainingInc - take) * 100) / 100;
      }
    }

    const cutGroupId = `cut_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    setBusy(true);
    try {
      await onCutTransactions(allocations, cutGroupId);
      setSelectedExpenseIds([]);
      setSelectedIncomeIds([]);
      setCustomCutInput('');
      setNotice(
        `Cut ${formatINR(targetCut)} from overview totals. Your real Cash & Online balances remain unchanged.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to cut transactions.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUncutGroup = async (ids: string[]) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await onUncutTransactions(ids);
      setNotice('Restored full transaction amounts back into overview.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to restore cut transactions.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cut-tx-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="cartoon-card w-full max-h-[92vh] overflow-y-auto sm:max-w-4xl rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Scissors
                className="h-5 w-5 text-[#1E6B4B] dark:text-[#74C69D]"
                aria-hidden="true"
              />
              <h2
                id="cut-tx-modal-title"
                className="font-display text-lg sm:text-xl font-bold text-[#232925] dark:text-[#EDEBE4]"
              >
                Cut / Offset Transactions
              </h2>
            </div>
            <p className="mt-0.5 text-xs font-medium text-[#525B56] dark:text-[#9CA8A0]">
              {profileMeta.label} ledger · Pair payments you made with receipts from others to see true personal Income &amp; Expenses without changing bank/cash balances.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close cut transactions modal"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#525B56] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Cut transactions view"
            className="inline-flex rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'create'}
              onClick={() => setTab('create')}
              className={`min-h-[36px] rounded-lg px-3.5 py-1 text-xs font-bold transition-colors ${
                tab === 'create'
                  ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                  : 'text-[#525B56] dark:text-[#9CA8A0]'
              }`}
            >
              Pair &amp; Cut
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'manage'}
              onClick={() => setTab('manage')}
              className={`min-h-[36px] rounded-lg px-3.5 py-1 text-xs font-bold transition-colors ${
                tab === 'manage'
                  ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                  : 'text-[#525B56] dark:text-[#9CA8A0]'
              }`}
            >
              Active Cuts ({activeCutGroups.length})
            </button>
          </div>

          {tab === 'create' && (
            <div className="inline-flex rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setScope('period')}
                className={`min-h-[32px] rounded-lg px-2.5 py-1 transition-colors ${
                  scope === 'period'
                    ? 'bg-[#2C5E8A] text-[#FFFDF9]'
                    : 'text-[#525B56] dark:text-[#9CA8A0]'
                }`}
              >
                {periodTitle}
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`min-h-[32px] rounded-lg px-2.5 py-1 transition-colors ${
                  scope === 'all'
                    ? 'bg-[#2C5E8A] text-[#FFFDF9]'
                    : 'text-[#525B56] dark:text-[#9CA8A0]'
                }`}
              >
                All Dates
              </button>
            </div>
          )}
        </div>

        {notice && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[#1E6B4B] bg-[#E7F7EE] dark:bg-[#192D23] px-4 py-2.5 text-xs font-semibold text-[#1E6B4B] dark:text-[#B7E4C7]"
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
              className="p-1 hover:opacity-75"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border-2 border-[#9E3434] bg-[#FCEAEA] dark:bg-[#381E1E] px-4 py-2.5 text-xs font-medium text-[#7D2828] dark:text-[#F0B4B4]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {tab === 'create' ? (
          <div className="space-y-4">
            {/* Search */}
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6C726E] dark:text-[#8A968E]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by person, vendor, category, amount, or date..."
                aria-label="Search transactions to cut"
                className="w-full min-h-[40px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#141917] pl-9 pr-3 py-1.5 text-xs sm:text-sm text-[#232925] dark:text-[#EDEBE4] focus:border-[#232925] focus:outline-none"
              />
            </div>

            {/* Dual Column Selector */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Paid To (Expenses) */}
              <div className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6E4B1F] dark:text-[#F6C85F]">
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>1. Select Paid To (Expenses)</span>
                  </span>
                  <span className="font-mono-num text-xs font-bold text-[#232925] dark:text-[#EDEBE4]">
                    {formatINR(selectedExpenseTotal)}
                  </span>
                </div>

                {expenseCandidates.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#525B56] dark:text-[#9CA8A0]">
                    No uncut expense entries in this view.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {expenseCandidates.map((tx) => {
                      const checked = selectedExpenseIds.includes(tx.id);
                      const remaining = getUncutAmount(tx);
                      return (
                        <label
                          key={tx.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'border-[#232925] dark:border-[#F6C85F] bg-[#FFF3D6] dark:bg-[#2B2518]'
                              : 'border-[#EDE7DB] dark:border-[#2A342F] bg-[#FFFDF9] dark:bg-[#1C2220] hover:bg-[#FFF5DC]/70 dark:hover:bg-[#222B27]'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                toggleSelection(
                                  tx.id,
                                  selectedExpenseIds,
                                  setSelectedExpenseIds,
                                )
                              }
                              className="h-4 w-4 rounded accent-[#1E6B4B] shrink-0"
                            />
                            <span className="min-w-0">
                              <span className="block font-bold text-[#232925] dark:text-[#EDEBE4] truncate">
                                {tx.vendor ? `${tx.vendor} · ` : ''}
                                {tx.category}
                              </span>
                              <span className="block text-[11px] text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
                                {formatDisplayDate(tx.date)} ·{' '}
                                {tx.onlineAccount
                                  ? tx.onlineAccount
                                  : tx.paymentMethod ?? 'Account'}
                                {tx.cutOffsetAmount
                                  ? ` · Orig ${formatINR(tx.amount)}`
                                  : ''}
                              </span>
                            </span>
                          </span>
                          <span className="font-mono-num font-bold text-[#C04444] dark:text-[#EE9B9B] shrink-0">
                            {formatINR(remaining)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Received From (Income) */}
              <div className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E6B4B] dark:text-[#74C69D]">
                    <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>2. Select Received From (Income)</span>
                  </span>
                  <span className="font-mono-num text-xs font-bold text-[#1E6B4B] dark:text-[#8EE0B4]">
                    {formatINR(selectedIncomeTotal)}
                  </span>
                </div>

                {incomeCandidates.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#525B56] dark:text-[#9CA8A0]">
                    No uncut income entries in this view.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {incomeCandidates.map((tx) => {
                      const checked = selectedIncomeIds.includes(tx.id);
                      const remaining = getUncutAmount(tx);
                      return (
                        <label
                          key={tx.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'border-[#232925] dark:border-[#74C69D] bg-[#E7F7EE] dark:bg-[#192D23]'
                              : 'border-[#EDE7DB] dark:border-[#2A342F] bg-[#FFFDF9] dark:bg-[#1C2220] hover:bg-[#E7F7EE]/50 dark:hover:bg-[#222B27]'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                toggleSelection(
                                  tx.id,
                                  selectedIncomeIds,
                                  setSelectedIncomeIds,
                                )
                              }
                              className="h-4 w-4 rounded accent-[#1E6B4B] shrink-0"
                            />
                            <span className="min-w-0">
                              <span className="block font-bold text-[#232925] dark:text-[#EDEBE4] truncate">
                                {tx.vendor ? `${tx.vendor} · ` : ''}
                                {tx.category}
                              </span>
                              <span className="block text-[11px] text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
                                {formatDisplayDate(tx.date)} ·{' '}
                                {tx.onlineAccount
                                  ? tx.onlineAccount
                                  : tx.paymentMethod ?? 'Account'}
                                {tx.cutOffsetAmount
                                  ? ` · Orig ${formatINR(tx.amount)}`
                                  : ''}
                              </span>
                            </span>
                          </span>
                          <span className="font-mono-num font-bold text-[#1E6B4B] dark:text-[#8EE0B4] shrink-0">
                            {formatINR(remaining)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Cut Summary & Confirm Bar */}
            <div className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#EAF2FF] dark:bg-[#1B2533] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-[#2C5E8A] dark:text-[#8CBFE8]">
                    Offset Preview
                  </p>
                  <p className="text-xs text-[#232925] dark:text-[#EDEBE4]">
                    {maxCutAmount > 0.005
                      ? `Overview Expenses and Income will both drop by up to ${formatINR(maxCutAmount)} (Bank & Cash balances stay exact).`
                      : 'Check at least one Expense and one Income transaction above to pair and cut.'}
                  </p>
                </div>

                {maxCutAmount > 0.005 && (
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="cut-amount-input"
                      className="text-xs font-bold text-[#232925] dark:text-[#EDEBE4] whitespace-nowrap"
                    >
                      Cut amount (₹)
                    </label>
                    <input
                      id="cut-amount-input"
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0.01"
                      max={maxCutAmount}
                      value={customCutInput}
                      onChange={(e) => setCustomCutInput(e.target.value)}
                      className="w-32 min-h-[38px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#141917] px-3 py-1 font-mono-num text-sm font-bold text-[#232925] dark:text-[#EDEBE4]"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] px-4 py-2 text-xs font-bold text-[#232925] dark:text-[#EDEBE4]"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={busy || maxCutAmount <= 0.005}
                  onClick={() => void handleConfirmCut()}
                  className="cartoon-btn inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#1E6B4B] hover:bg-[#165239] disabled:opacity-50 px-4 py-2 text-xs font-bold text-[#FFFDF9]"
                >
                  <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{busy ? 'Cutting...' : 'Confirm Cut & Offset'}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Manage & Restore Active Cut Groups */
          <div className="space-y-3">
            {activeCutGroups.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] px-5 py-8 text-center">
                <p className="text-sm font-bold text-[#232925] dark:text-[#EDEBE4]">
                  No transactions are currently cut in {profileMeta.label} ledger
                </p>
                <p className="mt-1 text-xs text-[#525B56] dark:text-[#9CA8A0]">
                  Use &ldquo;Pair &amp; Cut&rdquo; whenever you paid someone and received money back from another person so overview shows true net spending.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {activeCutGroups.map((group) => {
                  const cutDisplay = Math.max(
                    group.expenseCutTotal,
                    group.incomeCutTotal,
                  );
                  return (
                    <div
                      key={group.groupId}
                      className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-[#232925] dark:text-[#EDEBE4]">
                            Cut {formatINR(cutDisplay)} across {group.items.length}{' '}
                            {group.items.length === 1 ? 'entry' : 'entries'}
                          </p>
                          <p className="text-[11px] text-[#525B56] dark:text-[#9CA8A0]">
                            Overview reduced by {formatINR(group.expenseCutTotal)} spent &amp; {formatINR(group.incomeCutTotal)} received
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleUncutGroup(group.items.map((i) => i.id))
                          }
                          className="cartoon-btn inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#FFFDF9] dark:bg-[#1C2220] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] disabled:opacity-50 px-3 py-1 text-xs font-bold text-[#232925] dark:text-[#EDEBE4]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Uncut &amp; Restore</span>
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        {group.items.map((tx) => (
                          <div
                            key={tx.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[#EDE7DB] dark:border-[#2C3631] bg-[#FFFDF9] dark:bg-[#1C2220] px-3 py-1.5 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-[#232925] dark:text-[#EDEBE4] truncate block">
                                {tx.type === 'expense' ? 'Paid: ' : 'Received: '}
                                {tx.vendor ? `${tx.vendor} · ` : ''}
                                {tx.category}
                              </span>
                              <span className="text-[11px] text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
                                {formatDisplayDate(tx.date)} · Total{' '}
                                {formatINR(tx.amount)}
                              </span>
                            </div>
                            <span className="font-mono-num text-xs font-bold text-[#2C5E8A] dark:text-[#8CBFE8] shrink-0">
                              Cut {formatINR(tx.cutOffsetAmount ?? 0)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
