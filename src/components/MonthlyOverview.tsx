import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Bell,
  BellOff,
  Briefcase,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Home,
  Pencil,
  Scale,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  formatINR,
  formatMonthYear,
  formatSignedINR,
  sanitizeAmount,
  shiftMonthKey,
} from '../lib/formatters';
import {
  LEDGER_PROFILES,
  LEDGER_PROFILE_META,
  type LedgerProfile,
} from '../types/expense';

export interface OnlineAccountBalanceSummary {
  account: string;
  balance: number;
}

interface MonthlyOverviewProps {
  ledgerProfile: LedgerProfile;
  onChangeProfile: (next: LedgerProfile) => void;
  selectedMonth: string;
  onChangeMonth: (nextMonth: string) => void;
  totalExpenses: number;
  totalIncome: number;
  netBalance: number;
  cashBalance: number;
  cashIncome: number;
  cashExpenses: number;
  onlineBalance: number;
  onlineIncome: number;
  onlineExpenses: number;
  onlineAccountBreakdown: OnlineAccountBalanceSummary[];
  unspecifiedCount: number;
  transactionCount: number;
  budgetAmount: number | null;
  alertThresholdPct: number;
  deviceAlertsEnabled: boolean;
  onToggleDeviceAlerts: () => Promise<void>;
  onSaveBudget: (
    amount: number | null,
    alertThresholdPct: number,
  ) => Promise<void>;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const THRESHOLD_OPTIONS = [75, 80, 90, 100];

const PROFILE_ICONS = {
  student: GraduationCap,
  professional: Briefcase,
  household: Home,
  business: Building2,
} as const;

export function MonthlyOverview({
  ledgerProfile,
  onChangeProfile,
  selectedMonth,
  onChangeMonth,
  totalExpenses,
  totalIncome,
  netBalance,
  cashBalance,
  cashIncome,
  cashExpenses,
  onlineBalance,
  onlineIncome,
  onlineExpenses,
  onlineAccountBreakdown,
  unspecifiedCount,
  transactionCount,
  budgetAmount,
  alertThresholdPct,
  deviceAlertsEnabled,
  onToggleDeviceAlerts,
  onSaveBudget,
}: MonthlyOverviewProps) {
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState('');
  const [thresholdInput, setThresholdInput] = useState(alertThresholdPct);
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [budgetError, setBudgetError] = useState<string | null>(null);

  const [selectedYearStr, selectedMonthStr] = selectedMonth.split('-');
  const selectedYear = Number(selectedYearStr);
  const currentYear = new Date().getFullYear();
  const yearOptions: number[] = [];
  for (
    let y = Math.min(currentYear - 2, selectedYear);
    y <= Math.max(currentYear + 2, selectedYear);
    y += 1
  ) {
    yearOptions.push(y);
  }

  useEffect(() => {
    setEditingBudget(false);
    setBudgetError(null);
  }, [selectedMonth]);

  const openBudgetEditor = () => {
    setBudgetInput(budgetAmount && budgetAmount > 0 ? String(budgetAmount) : '');
    setThresholdInput(alertThresholdPct);
    setBudgetError(null);
    setEditingBudget(true);
  };

  const handleBudgetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBudgetError(null);

    if (budgetInput.trim() === '') {
      setBudgetSaving(true);
      try {
        await onSaveBudget(null, thresholdInput);
        setEditingBudget(false);
      } catch (err) {
        setBudgetError(
          err instanceof Error ? err.message : 'Unable to clear budget.',
        );
      } finally {
        setBudgetSaving(false);
      }
      return;
    }

    const parsed = sanitizeAmount(budgetInput);
    if (parsed === null) {
      setBudgetError('Enter a valid amount between ₹1 and ₹1,00,00,000.');
      return;
    }

    setBudgetSaving(true);
    try {
      await onSaveBudget(parsed, thresholdInput);
      setEditingBudget(false);
    } catch (err) {
      setBudgetError(
        err instanceof Error ? err.message : 'Unable to save budget.',
      );
    } finally {
      setBudgetSaving(false);
    }
  };

  const handleClearBudget = async () => {
    setBudgetSaving(true);
    setBudgetError(null);
    try {
      await onSaveBudget(null, thresholdInput);
      setEditingBudget(false);
    } catch (err) {
      setBudgetError(
        err instanceof Error ? err.message : 'Unable to remove budget.',
      );
    } finally {
      setBudgetSaving(false);
    }
  };

  const hasBudget = budgetAmount !== null && budgetAmount > 0;
  const remainingBudget = hasBudget ? budgetAmount - totalExpenses : null;
  const isOverBudget = remainingBudget !== null && remainingBudget < 0;
  const budgetUsedPct = hasBudget
    ? Math.min(100, Math.round((totalExpenses / budgetAmount) * 100))
    : 0;
  const isAlertReached = hasBudget && budgetUsedPct >= alertThresholdPct;

  const activeProfileMeta = LEDGER_PROFILE_META[ledgerProfile];

  return (
    <section
      aria-label="Monthly financial overview"
      className="cartoon-card rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6"
    >
      {/* Persona Switcher Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between pb-4 border-b-2 border-dashed border-[#DFD7C8] dark:border-[#2F3A35]">
        <div>
          <span className="text-xs font-semibold text-[#525B56] dark:text-[#9CA8A0]">
            Ledger Mode · {activeProfileMeta.tagline}
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Choose ledger mode"
          className="grid grid-cols-2 sm:inline-flex gap-1.5 rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] p-1"
        >
          {LEDGER_PROFILES.map((profileId) => {
            const meta = LEDGER_PROFILE_META[profileId];
            const Icon = PROFILE_ICONS[profileId];
            const active = ledgerProfile === profileId;
            return (
              <button
                key={profileId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeProfile(profileId)}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B] border border-[#232925] dark:border-[#74C69D] shadow-[1px_1px_0px_#232925]'
                    : 'text-[#525B56] dark:text-[#9CA8A0] hover:text-[#232925] dark:hover:text-[#EDEBE4]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Header Row: Selected Month + Month/Year Selector */}
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between pb-5 border-b border-[#EDE7DB] dark:border-[#2C3631]">
        <div>
          <p className="text-xs font-medium text-[#525B56] dark:text-[#9CA8A0]">
            {activeProfileMeta.label} ledger · {transactionCount}{' '}
            {transactionCount === 1 ? 'transaction' : 'transactions'}
          </p>
          <h1 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#232925] dark:text-[#EDEBE4]">
            {formatMonthYear(selectedMonth)}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(selectedMonth, -1))}
            aria-label="Previous month"
            className="cartoon-btn inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[#FFFBF2] dark:bg-[#161B19] text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <label className="sr-only" htmlFor="month-select">
            Month
          </label>
          <select
            id="month-select"
            value={selectedMonthStr}
            onChange={(e) =>
              onChangeMonth(`${selectedYearStr}-${e.target.value}`)
            }
            className="min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] px-3 py-1.5 text-sm font-semibold text-[#232925] dark:text-[#EDEBE4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E6B4B]"
          >
            {MONTH_NAMES.map((name, idx) => {
              const val = String(idx + 1).padStart(2, '0');
              return (
                <option key={val} value={val}>
                  {name}
                </option>
              );
            })}
          </select>

          <label className="sr-only" htmlFor="year-select">
            Year
          </label>
          <select
            id="year-select"
            value={selectedYearStr}
            onChange={(e) =>
              onChangeMonth(`${e.target.value}-${selectedMonthStr}`)
            }
            className="min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] px-3 py-1.5 text-sm font-semibold text-[#232925] dark:text-[#EDEBE4] tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E6B4B]"
          >
            {yearOptions.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(selectedMonth, 1))}
            aria-label="Next month"
            className="cartoon-btn inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[#FFFBF2] dark:bg-[#161B19] text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Primary KPI Strip: Total Expenses, Total Income, Net Balance */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF3D6] dark:bg-[#2B2518] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#6E4B1F] dark:text-[#F6C85F]">
              Total Expenses
            </p>
            <ArrowUpRight
              className="h-4 w-4 text-[#C04444] dark:text-[#EA91A1]"
              aria-hidden="true"
            />
          </div>
          <p className="mt-1.5 font-mono-num text-2xl sm:text-3xl font-bold tracking-tight text-[#232925] dark:text-[#EDEBE4]">
            {formatINR(totalExpenses)}
          </p>
          <p className="mt-1 text-xs font-medium text-[#6E5320] dark:text-[#C4B48C]">
            Money spent this month
          </p>
        </div>

        <div className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#E7F7EE] dark:bg-[#192D23] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#1E6B4B] dark:text-[#74C69D]">
              Total Income
            </p>
            <ArrowDownLeft
              className="h-4 w-4 text-[#1E6B4B] dark:text-[#74C69D]"
              aria-hidden="true"
            />
          </div>
          <p className="mt-1.5 font-mono-num text-2xl sm:text-3xl font-bold tracking-tight text-[#1E6B4B] dark:text-[#B7E4C7]">
            {formatINR(totalIncome)}
          </p>
          <p className="mt-1 text-xs font-medium text-[#2E5D47] dark:text-[#8FB9A0]">
            Money received this month
          </p>
        </div>

        <div className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#EAF2FF] dark:bg-[#1B2533] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#2C5E8A] dark:text-[#8CBFE8]">
              Net Balance
            </p>
            <Scale
              className="h-4 w-4 text-[#2C5E8A] dark:text-[#8CBFE8]"
              aria-hidden="true"
            />
          </div>
          <p
            className={`mt-1.5 font-mono-num text-2xl sm:text-3xl font-bold tracking-tight ${
              netBalance < 0
                ? 'text-[#C04444] dark:text-[#EE9B9B]'
                : 'text-[#1E6B4B] dark:text-[#8EE0B4]'
            }`}
          >
            {formatSignedINR(netBalance)}
          </p>
          <p className="mt-1 text-xs font-medium text-[#3F6282] dark:text-[#98B4CE]">
            {netBalance < 0 ? 'Spent more than received' : 'Income − Expenses'}
          </p>
        </div>
      </div>

      {/* Secondary Row: Cash Balance, Online Balance (+ per-account split), Budget */}
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3 pt-4 border-t border-[#EDE7DB] dark:border-[#2C3631]">
        {/* Cash Balance */}
        <div className="rounded-2xl bg-[#FFFBF2] dark:bg-[#161B19] border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-4 py-3.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
            <Banknote className="h-3.5 w-3.5 text-[#1E6B4B] dark:text-[#74C69D]" aria-hidden="true" />
            <span>Cash Balance</span>
          </div>
          <p
            className={`mt-1 font-mono-num text-xl font-bold ${
              cashBalance < 0
                ? 'text-[#C04444] dark:text-[#EE9B9B]'
                : 'text-[#232925] dark:text-[#EDEBE4]'
            }`}
          >
            {formatSignedINR(cashBalance)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
            In {formatINR(cashIncome)} · Out {formatINR(cashExpenses)}
          </p>
        </div>

        {/* Online Balance */}
        <div className="rounded-2xl bg-[#FFFBF2] dark:bg-[#161B19] border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-4 py-3.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
            <Smartphone className="h-3.5 w-3.5 text-[#2C5E8A] dark:text-[#76B0E0]" aria-hidden="true" />
            <span>Online Balance</span>
          </div>
          <p
            className={`mt-1 font-mono-num text-xl font-bold ${
              onlineBalance < 0
                ? 'text-[#C04444] dark:text-[#EE9B9B]'
                : 'text-[#232925] dark:text-[#EDEBE4]'
            }`}
          >
            {formatSignedINR(onlineBalance)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
            In {formatINR(onlineIncome)} · Out {formatINR(onlineExpenses)}
          </p>
          {onlineAccountBreakdown.length > 0 && (
            <div className="mt-2 pt-2 border-t border-[#E6DFD3] dark:border-[#2A342F] flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono-num text-[#525B56] dark:text-[#9CA8A0]">
              {onlineAccountBreakdown.map((item) => (
                <span key={item.account}>
                  {item.account}:{' '}
                  <strong
                    className={
                      item.balance < 0
                        ? 'text-[#C04444] dark:text-[#EE9B9B]'
                        : 'text-[#232925] dark:text-[#EDEBE4]'
                    }
                  >
                    {formatSignedINR(item.balance)}
                  </strong>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Optional Monthly Budget & Alert Threshold */}
        <div className="rounded-2xl bg-[#FFFBF2] dark:bg-[#161B19] border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
              Expense Budget
            </span>
            {!editingBudget && (
              <div className="flex items-center gap-1">
                {typeof Notification !== 'undefined' && (
                  <button
                    type="button"
                    onClick={() => void onToggleDeviceAlerts()}
                    title={
                      deviceAlertsEnabled
                        ? 'Browser budget alerts enabled'
                        : 'Enable browser budget alert notifications'
                    }
                    aria-label={
                      deviceAlertsEnabled
                        ? 'Disable browser budget alerts'
                        : 'Enable browser budget alerts'
                    }
                    className={`inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg transition-colors ${
                      deviceAlertsEnabled
                        ? 'bg-[#E7F7EE] text-[#1E6B4B] dark:bg-[#1B3529] dark:text-[#8EE0B4]'
                        : 'text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]'
                    }`}
                  >
                    {deviceAlertsEnabled ? (
                      <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={openBudgetEditor}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold text-[#1E6B4B] dark:text-[#74C69D] hover:bg-[#E7F7EE] dark:hover:bg-[#1B3529] transition-colors"
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  <span>{hasBudget ? 'Edit' : 'Set cap'}</span>
                </button>
              </div>
            )}
          </div>

          {editingBudget ? (
            <form
              onSubmit={(e) => void handleBudgetSubmit(e)}
              className="mt-1.5 space-y-2"
            >
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                    ₹
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    max="10000000"
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    placeholder="e.g. 15000"
                    autoFocus
                    aria-label="Monthly expense budget in rupees"
                    className="w-full min-h-[38px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#111613] pl-6 pr-2 py-1 text-sm font-semibold text-[#232925] dark:text-[#EDEBE4] tabular-nums focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={budgetSaving}
                  aria-label="Save budget"
                  className="cartoon-btn inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl bg-[#1E6B4B] text-[#FFFDF9] hover:bg-[#165239] disabled:opacity-60"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                </button>
                {hasBudget && (
                  <button
                    type="button"
                    disabled={budgetSaving}
                    onClick={() => void handleClearBudget()}
                    aria-label="Remove budget"
                    className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border-2 border-[#DFD7C8] dark:border-[#2C3730] text-[#525B56] dark:text-[#9CA8A0] hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingBudget(false)}
                  aria-label="Cancel editing budget"
                  className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border-2 border-[#DFD7C8] dark:border-[#2C3730] text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#242E28] transition-colors"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-[#525B56] dark:text-[#9CA8A0]">
                <span>Alert threshold:</span>
                <div className="flex items-center gap-1">
                  {THRESHOLD_OPTIONS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setThresholdInput(pct)}
                      className={`rounded-lg px-2 py-0.5 font-mono-num font-bold transition-colors ${
                        thresholdInput === pct
                          ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                          : 'bg-[#EFE6D2] dark:bg-[#232D27] text-[#525B56] dark:text-[#9CA8A0]'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              {budgetError && (
                <p className="text-xs text-red-700 dark:text-red-400">
                  {budgetError}
                </p>
              )}
            </form>
          ) : hasBudget ? (
            <div className="mt-1">
              <div className="flex items-baseline justify-between gap-2">
                <p
                  className={`font-mono-num text-xl font-bold ${
                    isOverBudget
                      ? 'text-[#C04444] dark:text-[#EE9B9B]'
                      : isAlertReached
                        ? 'text-[#D9822B] dark:text-[#F3B368]'
                        : 'text-[#1E6B4B] dark:text-[#8EE0B4]'
                  }`}
                >
                  {isOverBudget
                    ? `-${formatINR(Math.abs(remainingBudget ?? 0))}`
                    : formatINR(remainingBudget ?? 0)}
                </p>
                <span className="text-[11px] text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
                  of {formatINR(budgetAmount)}
                </span>
              </div>
              <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full border border-[#232925]/40 dark:border-[#3A4640] bg-[#EFE6D2] dark:bg-[#26302A]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isOverBudget
                      ? 'bg-[#C04444] dark:bg-[#E57C7C]'
                      : isAlertReached
                        ? 'bg-[#D9822B] dark:bg-[#F3B368]'
                        : 'bg-[#1E6B4B] dark:bg-[#52B788]'
                  }`}
                  style={{ width: `${budgetUsedPct}%` }}
                />
              </div>
              <p className="mt-1 text-[11px] text-[#525B56] dark:text-[#9CA8A0]">
                {isOverBudget ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#C04444] dark:text-[#EE9B9B]">
                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                    Over cap by {formatINR(Math.abs(remainingBudget ?? 0))}
                  </span>
                ) : (
                  `${100 - budgetUsedPct}% left · Alert at ${alertThresholdPct}%`
                )}
              </p>
            </div>
          ) : (
            <div className="mt-1">
              <p className="text-sm font-semibold text-[#232925] dark:text-[#EDEBE4]">
                No cap set
              </p>
              <p className="mt-0.5 text-[11px] text-[#525B56] dark:text-[#9CA8A0]">
                Set a cap to enable spending alerts
              </p>
            </div>
          )}
        </div>
      </div>

      {unspecifiedCount > 0 && (
        <p className="mt-3 text-xs text-[#525B56] dark:text-[#9CA8A0]">
          Note: {unspecifiedCount} earlier{' '}
          {unspecifiedCount === 1 ? 'entry has' : 'entries have'} no payment
          method tagged yet — click Edit on any row to set Cash or Online.
        </p>
      )}
    </section>
  );
}
