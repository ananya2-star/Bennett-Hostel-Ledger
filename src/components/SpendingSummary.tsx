import { Banknote, Smartphone } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import { formatCompactINR, formatINR } from '../lib/formatters';
import {
  CATEGORY_META,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type ExpenseRecord,
  type TransactionCategory,
  type TransactionType,
} from '../types/expense';
import { CategoryIcon } from './CategoryIcon';

interface SpendingSummaryProps {
  transactions: ExpenseRecord[];
  totalExpenses: number;
  totalIncome: number;
  cashExpenses: number;
  onlineExpenses: number;
  cashIncome: number;
  onlineIncome: number;
  loading: boolean;
}

export function SpendingSummary({
  transactions,
  totalExpenses,
  totalIncome,
  cashExpenses,
  onlineExpenses,
  cashIncome,
  onlineIncome,
  loading,
}: SpendingSummaryProps) {
  const { theme } = useTheme();
  const [viewType, setViewType] = useState<TransactionType>('expense');
  const [activeCategory, setActiveCategory] =
    useState<TransactionCategory | null>(null);

  const activeTotal = viewType === 'expense' ? totalExpenses : totalIncome;
  const categoryList: readonly TransactionCategory[] =
    viewType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  const summary = useMemo(() => {
    const totals = new Map<TransactionCategory, number>();
    for (const cat of categoryList) {
      totals.set(cat, 0);
    }

    for (const item of transactions) {
      if (item.type !== viewType) continue;
      totals.set(item.category, (totals.get(item.category) ?? 0) + item.amount);
    }

    const rows = categoryList.map((cat) => {
      const amount = totals.get(cat) ?? 0;
      const percentage =
        activeTotal > 0 ? Math.round((amount / activeTotal) * 100) : 0;
      return {
        category: cat,
        amount,
        percentage,
      };
    });

    // Put active categories first (sorted descending by amount), then unused ones
    const sortedRows = [...rows].sort((a, b) => {
      if (a.amount > 0 && b.amount === 0) return -1;
      if (a.amount === 0 && b.amount > 0) return 1;
      return b.amount - a.amount;
    });

    const chartRows = sortedRows.filter((r) => r.amount > 0).slice(0, 6);
    const maxChartAmount = Math.max(...chartRows.map((r) => r.amount), 0);

    return {
      rows: sortedRows,
      chartRows,
      maxChartAmount,
    };
  }, [transactions, viewType, categoryList, activeTotal]);

  const yTicks = useMemo(() => {
    const maxVal = summary.maxChartAmount;
    if (maxVal <= 0) return [0, 500, 1000];
    const roughStep = maxVal / 2;
    const magnitude = 10 ** Math.floor(Math.log10(roughStep));
    const niceStep = Math.ceil(roughStep / magnitude) * magnitude || 1;
    return [0, niceStep, niceStep * 2];
  }, [summary.maxChartAmount]);

  const chartCeiling = yTicks[yTicks.length - 1] || 1;
  const focusedRow = activeCategory
    ? summary.rows.find((r) => r.category === activeCategory) ?? null
    : null;

  const taggedExpenseTotal = cashExpenses + onlineExpenses;
  const cashExpensePct =
    taggedExpenseTotal > 0
      ? Math.round((cashExpenses / taggedExpenseTotal) * 100)
      : 0;
  const onlineExpensePct =
    taggedExpenseTotal > 0 ? 100 - cashExpensePct : 0;

  const taggedIncomeTotal = cashIncome + onlineIncome;
  const cashIncomePct =
    taggedIncomeTotal > 0
      ? Math.round((cashIncome / taggedIncomeTotal) * 100)
      : 0;
  const onlineIncomePct = taggedIncomeTotal > 0 ? 100 - cashIncomePct : 0;

  return (
    <section
      aria-label="Spending and payment analytics"
      className="cartoon-card rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6 space-y-6"
    >
      {/* Header & Expense/Income Toggle */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-[#232925] dark:text-[#EDEBE4]">
            {viewType === 'expense' ? 'Spending Analytics' : 'Income Analytics'}
          </h2>

          <div
            role="tablist"
            aria-label="Analytics type"
            className="inline-flex rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewType === 'expense'}
              onClick={() => {
                setViewType('expense');
                setActiveCategory(null);
              }}
              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                viewType === 'expense'
                  ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                  : 'text-[#525B56] dark:text-[#9CA8A0] hover:text-[#232925] dark:hover:text-[#EDEBE4]'
              }`}
            >
              Expenses
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewType === 'income'}
              onClick={() => {
                setViewType('income');
                setActiveCategory(null);
              }}
              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                viewType === 'income'
                  ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                  : 'text-[#525B56] dark:text-[#9CA8A0] hover:text-[#232925] dark:hover:text-[#EDEBE4]'
              }`}
            >
              Income
            </button>
          </div>
        </div>

        <p className="mt-1 text-xs text-[#525B56] dark:text-[#9CA8A0] font-mono-num">
          Total {viewType === 'expense' ? 'spent' : 'received'}:{' '}
          {formatINR(activeTotal)}
        </p>
      </div>

      {loading ? (
        <div className="space-y-4" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="space-y-1.5">
              <div className="h-4 w-full animate-pulse rounded bg-[#EDE7DB] dark:bg-[#232D27]" />
              <div className="h-2 w-full animate-pulse rounded-full bg-[#EDE7DB] dark:bg-[#232D27]" />
            </div>
          ))}
        </div>
      ) : (
        <>
          {/* Category Progress Bars */}
          <div className="space-y-3">
            {summary.rows
              .filter((row) => row.amount > 0 || activeTotal === 0)
              .slice(0, activeTotal === 0 ? 5 : summary.rows.length)
              .map((row) => {
                const meta = CATEGORY_META[row.category];
                return (
                  <div key={row.category} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#232925]/20 dark:border-white/10 ${meta.iconBg} ${meta.iconText}`}
                        >
                          <CategoryIcon
                            category={row.category}
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </span>
                        <span className="font-semibold text-[#232925] dark:text-[#EDEBE4] truncate">
                          {meta.label}
                        </span>
                      </div>

                      <div className="flex items-baseline gap-2 shrink-0">
                        <span className="font-mono-num font-bold text-[#232925] dark:text-[#EDEBE4]">
                          {formatINR(row.amount)}
                        </span>
                        <span className="w-10 text-right font-mono-num text-xs font-medium text-[#525B56] dark:text-[#9CA8A0]">
                          {row.percentage}%
                        </span>
                      </div>
                    </div>

                    <div className="h-2.5 w-full overflow-hidden rounded-full border border-[#232925]/25 dark:border-[#3A4640] bg-[#EFE6D2] dark:bg-[#242E28]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${meta.progressColor}`}
                        style={{ width: `${row.percentage}%` }}
                      />
                    </div>
                  </div>
                );
              })}

            {activeTotal > 0 &&
              summary.rows.some((r) => r.amount === 0) && (
                <p className="pt-1 text-xs text-[#525B56] dark:text-[#9CA8A0]">
                  {summary.rows.filter((r) => r.amount === 0).length} other{' '}
                  {viewType === 'expense' ? 'expense' : 'income'} categories
                  have ₹0 this month.
                </p>
              )}
          </div>

          {/* Bar Chart Comparison */}
          <div className="pt-5 border-t-2 border-dashed border-[#DFD7C8] dark:border-[#2F3A35]">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-bold text-[#232925] dark:text-[#EDEBE4]">
                Top Categories
              </h3>
              <span className="text-xs font-medium text-[#525B56] dark:text-[#9CA8A0] tabular-nums truncate max-w-[200px]">
                {focusedRow
                  ? `${focusedRow.category}: ${formatINR(focusedRow.amount)} (${focusedRow.percentage}%)`
                  : 'Tap or hover a bar'}
              </span>
            </div>

            {summary.chartRows.length === 0 ? (
              <div className="flex h-36 items-center justify-center rounded-2xl border-2 border-dashed border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] text-sm font-medium text-[#525B56] dark:text-[#9CA8A0]">
                Record {viewType === 'expense' ? 'expenses' : 'income'} to compare categories
              </div>
            ) : (
              <div className="flex gap-3 pt-2">
                <div className="flex h-44 flex-col justify-between pb-7 text-right font-mono-num text-[11px] text-[#7A827C] dark:text-[#7D8A81] select-none">
                  <span>{formatCompactINR(yTicks[2])}</span>
                  <span>{formatCompactINR(yTicks[1])}</span>
                  <span>{formatCompactINR(yTicks[0])}</span>
                </div>

                <div className="relative flex-1">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 bottom-7 flex flex-col justify-between"
                  >
                    <div className="border-t border-[#EFECE6] dark:border-[#252E28]" />
                    <div className="border-t border-[#EFECE6] dark:border-[#252E28]" />
                    <div className="border-t-2 border-[#232925]/30 dark:border-[#3A4640]" />
                  </div>

                  <div
                    className="relative grid h-44 items-end gap-2 sm:gap-3 pb-7"
                    style={{
                      gridTemplateColumns: `repeat(${summary.chartRows.length}, minmax(0, 1fr))`,
                    }}
                  >
                    {summary.chartRows.map((row) => {
                      const meta = CATEGORY_META[row.category];
                      const heightPct = Math.max(
                        6,
                        Math.min(100, (row.amount / chartCeiling) * 100),
                      );
                      const isActive = activeCategory === row.category;

                      return (
                        <button
                          key={row.category}
                          type="button"
                          onMouseEnter={() => setActiveCategory(row.category)}
                          onMouseLeave={() => setActiveCategory(null)}
                          onFocus={() => setActiveCategory(row.category)}
                          onBlur={() => setActiveCategory(null)}
                          onClick={() =>
                            setActiveCategory((prev) =>
                              prev === row.category ? null : row.category,
                            )
                          }
                          aria-label={`${meta.label}: ${formatINR(row.amount)} (${row.percentage}%)`}
                          className="group relative flex h-full flex-col items-center justify-end focus:outline-none"
                        >
                          <span
                            className={`mb-1 font-mono-num text-[10px] font-bold transition-opacity ${
                              isActive
                                ? 'text-[#232925] dark:text-[#EDEBE4] opacity-100'
                                : 'text-[#525B56] dark:text-[#9CA8A0] opacity-90'
                            }`}
                          >
                            {formatCompactINR(row.amount)}
                          </span>
                          <div
                            className="w-full max-w-[36px] rounded-t-xl border-2 border-b-0 border-[#232925] dark:border-[#121614] transition-all duration-300"
                            style={{
                              height: `${heightPct}%`,
                              backgroundColor:
                                theme === 'dark'
                                  ? meta.darkBarColor
                                  : meta.barColor,
                              opacity:
                                activeCategory && !isActive ? 0.45 : 1,
                            }}
                          />
                          <div className="absolute -bottom-7 inset-x-0 flex flex-col items-center">
                            <span className="text-[11px] font-bold text-[#525B56] dark:text-[#9CA8A0] truncate max-w-full">
                              {meta.shortLabel}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Payment Method Breakdown */}
          <div className="pt-5 border-t-2 border-dashed border-[#DFD7C8] dark:border-[#2F3A35] space-y-4">
            <h3 className="text-sm font-bold text-[#232925] dark:text-[#EDEBE4]">
              Payment Method Breakdown
            </h3>

            {/* Expenses split */}
            <div className="rounded-2xl bg-[#FFF3D6] dark:bg-[#2B2518] border-2 border-[#232925] dark:border-[#3A4640] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#6E5320] dark:text-[#F6C85F]">
                <span>Expenses by method</span>
                <span className="font-mono-num">
                  {formatINR(taggedExpenseTotal)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="flex items-center gap-1.5">
                  <Banknote
                    className="h-3.5 w-3.5 text-[#1E6B4B] dark:text-[#74C69D] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-[#232925] dark:text-[#EDEBE4]">
                    Cash:
                  </span>
                  <span className="font-mono-num font-bold text-[#232925] dark:text-[#EDEBE4]">
                    {formatINR(cashExpenses)}
                  </span>
                  <span className="text-[#6E5320] dark:text-[#C4B48C] tabular-nums">
                    ({cashExpensePct}%)
                  </span>
                </div>

                <div className="flex items-center gap-1.5 justify-end">
                  <Smartphone
                    className="h-3.5 w-3.5 text-[#2C5E8A] dark:text-[#76B0E0] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-[#232925] dark:text-[#EDEBE4]">
                    Online:
                  </span>
                  <span className="font-mono-num font-bold text-[#232925] dark:text-[#EDEBE4]">
                    {formatINR(onlineExpenses)}
                  </span>
                  <span className="text-[#6E5320] dark:text-[#C4B48C] tabular-nums">
                    ({onlineExpensePct}%)
                  </span>
                </div>
              </div>

              <div className="flex h-2.5 w-full overflow-hidden rounded-full border border-[#232925]/30 dark:border-[#3A4640] bg-[#F4E4BC] dark:bg-[#26302A]">
                {taggedExpenseTotal > 0 && (
                  <>
                    <div
                      className="h-full bg-[#1E6B4B] dark:bg-[#52B788] transition-all duration-300"
                      style={{ width: `${cashExpensePct}%` }}
                    />
                    <div
                      className="h-full bg-[#2C5E8A] dark:bg-[#76B0E0] transition-all duration-300"
                      style={{ width: `${onlineExpensePct}%` }}
                    />
                  </>
                )}
              </div>
            </div>

            {/* Income split */}
            <div className="rounded-2xl bg-[#E7F7EE] dark:bg-[#192D23] border-2 border-[#232925] dark:border-[#3A4640] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#1E6B4B] dark:text-[#8EE0B4]">
                <span>Income by method</span>
                <span className="font-mono-num">
                  {formatINR(taggedIncomeTotal)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="flex items-center gap-1.5">
                  <Banknote
                    className="h-3.5 w-3.5 text-[#1E6B4B] dark:text-[#74C69D] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-[#232925] dark:text-[#EDEBE4]">
                    Cash:
                  </span>
                  <span className="font-mono-num font-bold text-[#232925] dark:text-[#EDEBE4]">
                    {formatINR(cashIncome)}
                  </span>
                  <span className="text-[#2E5D47] dark:text-[#8FB9A0] tabular-nums">
                    ({cashIncomePct}%)
                  </span>
                </div>

                <div className="flex items-center gap-1.5 justify-end">
                  <Smartphone
                    className="h-3.5 w-3.5 text-[#2C5E8A] dark:text-[#76B0E0] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-[#232925] dark:text-[#EDEBE4]">
                    Online:
                  </span>
                  <span className="font-mono-num font-bold text-[#232925] dark:text-[#EDEBE4]">
                    {formatINR(onlineIncome)}
                  </span>
                  <span className="text-[#2E5D47] dark:text-[#8FB9A0] tabular-nums">
                    ({onlineIncomePct}%)
                  </span>
                </div>
              </div>

              <div className="flex h-2.5 w-full overflow-hidden rounded-full border border-[#232925]/30 dark:border-[#3A4640] bg-[#D1ECDC] dark:bg-[#23362B]">
                {taggedIncomeTotal > 0 && (
                  <>
                    <div
                      className="h-full bg-[#1E6B4B] dark:bg-[#52B788] transition-all duration-300"
                      style={{ width: `${cashIncomePct}%` }}
                    />
                    <div
                      className="h-full bg-[#2C5E8A] dark:bg-[#76B0E0] transition-all duration-300"
                      style={{ width: `${onlineIncomePct}%` }}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
