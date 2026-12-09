import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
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
  PieChart,
  PlusCircle,
  ReceiptText,
  Scale,
  Scissors,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  formatINR,
  formatMonthYear,
  formatPeriodTitle,
  formatSignedINR,
  getPeriodShortPhrase,
  getQuarterFirstMonthKey,
  getQuarterFromMonthKey,
  sanitizeAmount,
  sanitizeMinBalancesMap,
  shiftPeriodMonthKey,
} from '../lib/formatters';
import {
  LEDGER_PROFILES,
  LEDGER_PROFILE_META,
  PERIOD_GRANULARITIES,
  PRIMARY_ONLINE_ACCOUNT_KEY,
  type LedgerProfile,
  type NavSection,
  type PeriodGranularity,
} from '../types/expense';

export interface OnlineAccountBalanceSummary {
  account: string;
  balance: number;
}

export interface ProfileBalanceSummary {
  expenses: number;
  income: number;
  net: number;
  count: number;
}

interface MonthlyOverviewProps {
  ledgerProfile: LedgerProfile;
  onChangeProfile: (next: LedgerProfile) => void;
  profileBalances: Record<LedgerProfile, ProfileBalanceSummary>;
  selectedMonth: string;
  onChangeMonth: (nextMonth: string) => void;
  periodGranularity: PeriodGranularity;
  onChangePeriodGranularity: (next: PeriodGranularity) => void;
  totalExpenses: number;
  monthlyExpensesForBudget: number;
  totalIncome: number;
  netBalance: number;
  cashBalance: number;
  cashIncome: number;
  cashExpenses: number;
  onlineBalance: number;
  onlineIncome: number;
  onlineExpenses: number;
  onlineAccountBreakdown: OnlineAccountBalanceSummary[];
  onlineAccounts?: string[];
  usesMultipleOnlineAccounts?: boolean;
  onlineAccountMinBalances?: Record<string, number>;
  onSaveOnlineAccountMinBalances?: (
    nextMap: Record<string, number>,
  ) => Promise<void>;
  unspecifiedCount: number;
  transactionCount: number;
  budgetAmount: number | null;
  alertThresholdPct: number;
  deviceAlertsEnabled: boolean;
  onToggleDeviceAlerts: () => Promise<void>;
  contriToGetBack: number;
  contriToPay: number;
  cutCount?: number;
  onOpenCutModal?: () => void;
  onSaveBudget: (
    amount: number | null,
    alertThresholdPct: number,
  ) => Promise<void>;
  onNavigateSection?: (section: NavSection) => void;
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

const QUARTER_OPTIONS: Array<{ value: 1 | 2 | 3 | 4; label: string }> = [
  { value: 1, label: 'Q1 (Jan–Mar)' },
  { value: 2, label: 'Q2 (Apr–Jun)' },
  { value: 3, label: 'Q3 (Jul–Sep)' },
  { value: 4, label: 'Q4 (Oct–Dec)' },
];

const PERIOD_LABELS: Record<PeriodGranularity, string> = {
  month: 'Month',
  quarter: 'Quarter',
  year: 'Year',
};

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
  profileBalances,
  selectedMonth,
  onChangeMonth,
  periodGranularity,
  onChangePeriodGranularity,
  totalExpenses,
  monthlyExpensesForBudget,
  totalIncome,
  netBalance,
  cashBalance,
  cashIncome,
  cashExpenses,
  onlineBalance,
  onlineIncome,
  onlineExpenses,
  onlineAccountBreakdown,
  onlineAccounts = [],
  usesMultipleOnlineAccounts,
  onlineAccountMinBalances = {},
  onSaveOnlineAccountMinBalances,
  unspecifiedCount,
  transactionCount,
  budgetAmount,
  alertThresholdPct,
  deviceAlertsEnabled,
  onToggleDeviceAlerts,
  contriToGetBack,
  contriToPay,
  cutCount = 0,
  onOpenCutModal,
  onSaveBudget,
  onNavigateSection,
}: MonthlyOverviewProps) {
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState('');
  const [thresholdInput, setThresholdInput] = useState(alertThresholdPct);
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [budgetError, setBudgetError] = useState<string | null>(null);

  const [editingMinBalances, setEditingMinBalances] = useState(false);
  const [minBalanceDrafts, setMinBalanceDrafts] = useState<
    Record<string, string>
  >({});
  const [minBalanceSaving, setMinBalanceSaving] = useState(false);
  const [minBalanceError, setMinBalanceError] = useState<string | null>(null);

  const [selectedYearStr, selectedMonthStr] = selectedMonth.split('-');
  const selectedYear = Number(selectedYearStr);
  const selectedQuarter = getQuarterFromMonthKey(selectedMonth);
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
    setEditingMinBalances(false);
    setMinBalanceError(null);
  }, [selectedMonth, ledgerProfile]);

  const editableMinBalanceTargets = (() => {
    const keys: Array<{ key: string; label: string }> = [];
    if (usesMultipleOnlineAccounts && onlineAccounts.length > 0) {
      for (const acc of onlineAccounts) {
        keys.push({ key: acc, label: acc });
      }
      if ((onlineAccountMinBalances[PRIMARY_ONLINE_ACCOUNT_KEY] ?? 0) > 0) {
        keys.unshift({
          key: PRIMARY_ONLINE_ACCOUNT_KEY,
          label: 'Overall Online',
        });
      }
    } else {
      keys.push({
        key: PRIMARY_ONLINE_ACCOUNT_KEY,
        label: 'Bank / Online account',
      });
    }
    return keys;
  })();

  const hasAnyMinBalance = Object.values(onlineAccountMinBalances).some(
    (v) => typeof v === 'number' && v > 0,
  );

  const openMinBalanceEditor = () => {
    const initialDrafts: Record<string, string> = {};
    for (const target of editableMinBalanceTargets) {
      const existing = onlineAccountMinBalances[target.key];
      initialDrafts[target.key] =
        typeof existing === 'number' && existing > 0 ? String(existing) : '';
    }
    setMinBalanceDrafts(initialDrafts);
    setMinBalanceError(null);
    setEditingMinBalances(true);
  };

  const handleMinBalancesSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveOnlineAccountMinBalances) return;
    setMinBalanceError(null);

    const nextMap: Record<string, number> = { ...onlineAccountMinBalances };
    for (const target of editableMinBalanceTargets) {
      const raw = (minBalanceDrafts[target.key] ?? '').trim();
      if (!raw || raw === '0') {
        delete nextMap[target.key];
        continue;
      }
      const parsed = sanitizeAmount(raw);
      if (parsed === null) {
        setMinBalanceError(
          `Enter a valid minimum balance for ${target.label} (₹1 to ₹1,00,00,000), or leave blank.`,
        );
        return;
      }
      nextMap[target.key] = parsed;
    }

    setMinBalanceSaving(true);
    try {
      await onSaveOnlineAccountMinBalances(sanitizeMinBalancesMap(nextMap));
      setEditingMinBalances(false);
    } catch (err) {
      setMinBalanceError(
        err instanceof Error
          ? err.message
          : 'Unable to save minimum balance settings.',
      );
    } finally {
      setMinBalanceSaving(false);
    }
  };

  const handleClearAllMinBalances = async () => {
    if (!onSaveOnlineAccountMinBalances) return;
    setMinBalanceSaving(true);
    setMinBalanceError(null);
    try {
      await onSaveOnlineAccountMinBalances({});
      setEditingMinBalances(false);
    } catch (err) {
      setMinBalanceError(
        err instanceof Error
          ? err.message
          : 'Unable to clear minimum balance settings.',
      );
    } finally {
      setMinBalanceSaving(false);
    }
  };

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
  const remainingBudget = hasBudget
    ? budgetAmount - monthlyExpensesForBudget
    : null;
  const isOverBudget = remainingBudget !== null && remainingBudget < 0;
  const budgetUsedPct = hasBudget
    ? Math.min(
        100,
        Math.round((monthlyExpensesForBudget / budgetAmount) * 100),
      )
    : 0;
  const isAlertReached = hasBudget && budgetUsedPct >= alertThresholdPct;

  const activeProfileMeta = LEDGER_PROFILE_META[ledgerProfile];
  const periodTitle = formatPeriodTitle(selectedMonth, periodGranularity);
  const periodPhrase = getPeriodShortPhrase(periodGranularity);
  const finalContriNet = Math.round((contriToGetBack - contriToPay) * 100) / 100;

  return (
    <section
      aria-label="Financial overview"
      className="cartoon-card rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6"
    >
      {/* Isolated Ledger Mode Selector with Separate Balances per Profession */}
      <div className="pb-4 border-b-2 border-dashed border-[#DFD7C8] dark:border-[#2F3A35] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
            Separate Ledgers · {activeProfileMeta.tagline}
          </span>
          <span className="text-[11px] font-medium text-[#525B56] dark:text-[#9CA8A0]">
            Transactions never mix between modes
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Choose isolated ledger mode"
          className="grid grid-cols-2 lg:grid-cols-4 gap-2.5"
        >
          {LEDGER_PROFILES.map((profileId) => {
            const meta = LEDGER_PROFILE_META[profileId];
            const Icon = PROFILE_ICONS[profileId];
            const active = ledgerProfile === profileId;
            const bal = profileBalances[profileId] ?? {
              expenses: 0,
              income: 0,
              net: 0,
              count: 0,
            };

            return (
              <button
                key={profileId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeProfile(profileId)}
                className={`flex flex-col items-start justify-between rounded-2xl border-2 px-3.5 py-2.5 text-left transition-all ${
                  active
                    ? 'border-[#232925] dark:border-[#74C69D] bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B] shadow-[2px_2px_0px_#232925] dark:shadow-[2px_2px_0px_#080B0A]'
                    : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#222B27]'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap">
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{meta.label}</span>
                  </span>
                  <span
                    className={`text-[11px] font-medium tabular-nums ${
                      active
                        ? 'text-[#D6F5E4]'
                        : 'text-[#525B56] dark:text-[#9CA8A0]'
                    }`}
                  >
                    {bal.count} {bal.count === 1 ? 'entry' : 'entries'}
                  </span>
                </div>

                <div className="mt-1.5 flex w-full items-baseline justify-between gap-2">
                  <span
                    className={`font-mono-num text-sm sm:text-base font-bold ${
                      active
                        ? 'text-[#FFFDF9]'
                        : bal.net < 0
                          ? 'text-[#C04444] dark:text-[#EE9B9B]'
                          : 'text-[#1E6B4B] dark:text-[#8EE0B4]'
                    }`}
                  >
                    {formatSignedINR(bal.net)}
                  </span>
                  <span
                    className={`text-[10px] font-medium tabular-nums truncate ${
                      active
                        ? 'text-[#D6F5E4]'
                        : 'text-[#525B56] dark:text-[#9CA8A0]'
                    }`}
                  >
                    Out {formatINR(bal.expenses)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Header Row: Period Title + Month / Quarter / Year Basis Selector */}
      <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between pb-5 border-b border-[#EDE7DB] dark:border-[#2C3631]">
        <div>
          <p className="text-xs font-medium text-[#525B56] dark:text-[#9CA8A0]">
            {activeProfileMeta.label} ledger · {transactionCount}{' '}
            {transactionCount === 1 ? 'transaction' : 'transactions'}
          </p>
          <h1 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#232925] dark:text-[#EDEBE4]">
            {periodTitle}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Month / Quarter / Year Toggle */}
          <div
            role="tablist"
            aria-label="Select time range basis"
            className="inline-flex rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] p-0.5"
          >
            {PERIOD_GRANULARITIES.map((basis) => {
              const active = periodGranularity === basis;
              return (
                <button
                  key={basis}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChangePeriodGranularity(basis)}
                  className={`min-h-[38px] rounded-lg px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                      : 'text-[#525B56] dark:text-[#9CA8A0] hover:text-[#232925] dark:hover:text-[#EDEBE4]'
                  }`}
                >
                  {PERIOD_LABELS[basis]}
                </button>
              );
            })}
          </div>

          {/* Date Stepper + Dropdowns */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onChangeMonth(
                  shiftPeriodMonthKey(selectedMonth, periodGranularity, -1),
                )
              }
              aria-label={`Previous ${periodGranularity}`}
              className="cartoon-btn inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[#FFFBF2] dark:bg-[#161B19] text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            {periodGranularity === 'month' && (
              <>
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
              </>
            )}

            {periodGranularity === 'quarter' && (
              <>
                <label className="sr-only" htmlFor="quarter-select">
                  Quarter
                </label>
                <select
                  id="quarter-select"
                  value={selectedQuarter}
                  onChange={(e) =>
                    onChangeMonth(
                      getQuarterFirstMonthKey(
                        selectedYear,
                        Number(e.target.value) as 1 | 2 | 3 | 4,
                      ),
                    )
                  }
                  className="min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] px-3 py-1.5 text-sm font-semibold text-[#232925] dark:text-[#EDEBE4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E6B4B]"
                >
                  {QUARTER_OPTIONS.map((q) => (
                    <option key={q.value} value={q.value}>
                      {q.label}
                    </option>
                  ))}
                </select>
              </>
            )}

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
              onClick={() =>
                onChangeMonth(
                  shiftPeriodMonthKey(selectedMonth, periodGranularity, 1),
                )
              }
              aria-label={`Next ${periodGranularity}`}
              className="cartoon-btn inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[#FFFBF2] dark:bg-[#161B19] text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Primary KPI Strip: Mode-Scoped Expenses, Income, Net Balance */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF3D6] dark:bg-[#2B2518] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#6E4B1F] dark:text-[#F6C85F]">
              {activeProfileMeta.expenseTerm}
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
            {activeProfileMeta.label} money spent {periodPhrase}
          </p>
        </div>

        <div className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#E7F7EE] dark:bg-[#192D23] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#1E6B4B] dark:text-[#74C69D]">
              {activeProfileMeta.incomeTerm}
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
            {activeProfileMeta.label} money received {periodPhrase}
          </p>
        </div>

        <div className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#EAF2FF] dark:bg-[#1B2533] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#2C5E8A] dark:text-[#8CBFE8]">
              {activeProfileMeta.label} Balance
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
            {netBalance < 0
              ? 'Outflow exceeded inflow'
              : `${activeProfileMeta.incomeTerm} − ${activeProfileMeta.expenseTerm}`}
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

        {/* Online Balance + Optional Bank Minimum Balance */}
        <div className="rounded-2xl bg-[#FFFBF2] dark:bg-[#161B19] border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
              <Smartphone className="h-3.5 w-3.5 text-[#2C5E8A] dark:text-[#76B0E0]" aria-hidden="true" />
              <span>Online Balance</span>
            </div>

            {onSaveOnlineAccountMinBalances && !editingMinBalances && (
              <button
                type="button"
                onClick={openMinBalanceEditor}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold text-[#2C5E8A] dark:text-[#8CBFE8] hover:bg-[#EAF2FF] dark:hover:bg-[#1B2533] transition-colors whitespace-nowrap"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
                <span>{hasAnyMinBalance ? 'Min bal' : 'Set min bal'}</span>
              </button>
            )}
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

          {editingMinBalances ? (
            <form
              onSubmit={(e) => void handleMinBalancesSubmit(e)}
              className="mt-2.5 pt-2.5 border-t border-[#E6DFD3] dark:border-[#2A342F] space-y-2"
            >
              <p className="text-[11px] font-semibold text-[#525B56] dark:text-[#9CA8A0]">
                Optional minimum balance (leave blank if not required):
              </p>

              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                {editableMinBalanceTargets.map((target) => (
                  <div
                    key={target.key}
                    className="flex items-center justify-between gap-2"
                  >
                    <label
                      htmlFor={`min-bal-${target.key}`}
                      className="text-xs font-semibold text-[#232925] dark:text-[#EDEBE4] truncate max-w-[130px]"
                      title={target.label}
                    >
                      {target.label}
                    </label>
                    <div className="relative w-28 shrink-0">
                      <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[#525B56] dark:text-[#9CA8A0]">
                        ₹
                      </span>
                      <input
                        id={`min-bal-${target.key}`}
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        max="10000000"
                        value={minBalanceDrafts[target.key] ?? ''}
                        onChange={(e) =>
                          setMinBalanceDrafts((prev) => ({
                            ...prev,
                            [target.key]: e.target.value,
                          }))
                        }
                        placeholder="Optional"
                        className="w-full min-h-[34px] rounded-lg border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#111613] pl-5 pr-2 py-0.5 text-xs font-semibold text-[#232925] dark:text-[#EDEBE4] tabular-nums focus:outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {minBalanceError && (
                <p className="text-[11px] text-red-700 dark:text-red-400">
                  {minBalanceError}
                </p>
              )}

              <div className="flex items-center justify-end gap-1.5 pt-1">
                {hasAnyMinBalance && (
                  <button
                    type="button"
                    disabled={minBalanceSaving}
                    onClick={() => void handleClearAllMinBalances()}
                    aria-label="Remove all minimum balances"
                    className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border-2 border-[#DFD7C8] dark:border-[#2C3730] text-[#525B56] dark:text-[#9CA8A0] hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={minBalanceSaving}
                  onClick={() => setEditingMinBalances(false)}
                  aria-label="Cancel minimum balance edit"
                  className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border-2 border-[#DFD7C8] dark:border-[#2C3730] text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#242E28]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="submit"
                  disabled={minBalanceSaving}
                  aria-label="Save minimum balances"
                  className="cartoon-btn inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg bg-[#1E6B4B] px-2.5 py-1 text-xs font-bold text-[#FFFDF9] hover:bg-[#165239] disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Save</span>
                </button>
              </div>
            </form>
          ) : (
            <>
              {(onlineAccountMinBalances[PRIMARY_ONLINE_ACCOUNT_KEY] ?? 0) >
                0 && (
                <p className="mt-1.5 text-[11px] font-semibold">
                  {onlineBalance <
                  onlineAccountMinBalances[PRIMARY_ONLINE_ACCOUNT_KEY] ? (
                    <span className="inline-flex items-center gap-1 text-[#C04444] dark:text-[#EE9B9B]">
                      <AlertTriangle
                        className="h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        Below min{' '}
                        {formatINR(
                          onlineAccountMinBalances[PRIMARY_ONLINE_ACCOUNT_KEY],
                        )}{' '}
                        by{' '}
                        {formatINR(
                          onlineAccountMinBalances[PRIMARY_ONLINE_ACCOUNT_KEY] -
                            onlineBalance,
                        )}
                      </span>
                    </span>
                  ) : (
                    <span className="text-[#1E6B4B] dark:text-[#8EE0B4]">
                      Min{' '}
                      {formatINR(
                        onlineAccountMinBalances[PRIMARY_ONLINE_ACCOUNT_KEY],
                      )}{' '}
                      maintained
                    </span>
                  )}
                </p>
              )}

              {onlineAccountBreakdown.length > 0 && (
                <div className="mt-2 pt-2 border-t border-[#E6DFD3] dark:border-[#2A342F] flex flex-col gap-1 text-[11px] font-mono-num text-[#525B56] dark:text-[#9CA8A0]">
                  {onlineAccountBreakdown.map((item) => {
                    const accMin = onlineAccountMinBalances[item.account] ?? 0;
                    const isBelowMin = accMin > 0 && item.balance < accMin;
                    return (
                      <div
                        key={item.account}
                        className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5"
                      >
                        <span>
                          {item.account}:{' '}
                          <strong
                            className={
                              isBelowMin || item.balance < 0
                                ? 'text-[#C04444] dark:text-[#EE9B9B]'
                                : 'text-[#232925] dark:text-[#EDEBE4]'
                            }
                          >
                            {formatSignedINR(item.balance)}
                          </strong>
                        </span>
                        {accMin > 0 && (
                          <span
                            className={`text-[10px] font-sans font-bold ${
                              isBelowMin
                                ? 'inline-flex items-center gap-0.5 text-[#C04444] dark:text-[#EE9B9B]'
                                : 'text-[#1E6B4B] dark:text-[#8EE0B4]'
                            }`}
                          >
                            {isBelowMin && (
                              <AlertTriangle
                                className="h-2.5 w-2.5 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            {isBelowMin
                              ? `Min ${formatINR(accMin)} (-${formatINR(accMin - item.balance)})`
                              : `Min ${formatINR(accMin)} OK`}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Optional Monthly Budget & Alert Threshold */}
        <div className="rounded-2xl bg-[#FFFBF2] dark:bg-[#161B19] border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#525B56] dark:text-[#9CA8A0] truncate">
              {periodGranularity === 'month'
                ? 'Monthly Budget'
                : `Cap (${formatMonthYear(selectedMonth)})`}
            </span>
            {!editingBudget && (
              <div className="flex items-center gap-1 shrink-0">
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
                Set a monthly cap for spending alerts
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Simple Quick Navigation Strip for Overview */}
      {onNavigateSection && (
        <div
          className={`mt-4 pt-4 border-t border-[#EDE7DB] dark:border-[#2C3631] grid grid-cols-1 sm:grid-cols-2 ${
            onOpenCutModal ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
          } gap-2.5`}
        >
          <button
            type="button"
            onClick={() => onNavigateSection('add')}
            className="cartoon-btn flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#1E6B4B] hover:bg-[#165239] dark:bg-[#2E7D5B] dark:hover:bg-[#38946D] px-4 py-2.5 text-sm font-bold text-[#FFFDF9]"
          >
            <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Add Entry</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSection('contri')}
            className="cartoon-btn flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#FFFBF2] dark:bg-[#161B19] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] px-3.5 py-2 text-sm font-bold text-[#232925] dark:text-[#EDEBE4]"
          >
            <ArrowLeftRight className="h-4 w-4 shrink-0 text-[#6D4C9E] dark:text-[#B197DC]" aria-hidden="true" />
            <span className="truncate">
              Contri
              {Math.abs(finalContriNet) >= 0.01 && (
                <span className="ml-1 text-xs font-mono-num text-[#525B56] dark:text-[#9CA8A0]">
                  (
                  {finalContriNet > 0
                    ? `Receive ${formatINR(finalContriNet)}`
                    : `Pay ${formatINR(Math.abs(finalContriNet))}`}
                  )
                </span>
              )}
            </span>
          </button>

          {onOpenCutModal && (
            <button
              type="button"
              onClick={onOpenCutModal}
              className="cartoon-btn flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#FFFBF2] dark:bg-[#161B19] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] px-3.5 py-2 text-sm font-bold text-[#232925] dark:text-[#EDEBE4]"
            >
              <Scissors className="h-4 w-4 shrink-0 text-[#C04444] dark:text-[#EE9B9B]" aria-hidden="true" />
              <span className="truncate">
                Cut / Offset
                {cutCount > 0 && (
                  <span className="ml-1 text-xs font-mono-num text-[#525B56] dark:text-[#9CA8A0]">
                    ({cutCount})
                  </span>
                )}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateSection('analysis')}
            className="cartoon-btn flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#FFFBF2] dark:bg-[#161B19] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] px-4 py-2.5 text-sm font-bold text-[#232925] dark:text-[#EDEBE4]"
          >
            <PieChart className="h-4 w-4 shrink-0 text-[#2C5E8A] dark:text-[#76B0E0]" aria-hidden="true" />
            <span>Analysis &amp; Vendors</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSection('history')}
            className="cartoon-btn flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#FFFBF2] dark:bg-[#161B19] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] px-4 py-2.5 text-sm font-bold text-[#232925] dark:text-[#EDEBE4]"
          >
            <ReceiptText className="h-4 w-4 shrink-0 text-[#1E6B4B] dark:text-[#74C69D]" aria-hidden="true" />
            <span>History &amp; CSV</span>
          </button>
        </div>
      )}

      {unspecifiedCount > 0 && (
        <p className="mt-3 text-xs text-[#525B56] dark:text-[#9CA8A0]">
          Note: {unspecifiedCount} earlier{' '}
          {unspecifiedCount === 1 ? 'entry has' : 'entries have'} no payment
          method tagged yet — edit any row in History to set Cash or Online.
        </p>
      )}
    </section>
  );
}
