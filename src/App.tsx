import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddExpenseCard } from './components/AddExpenseCard';
import { BudgetAlertBanner } from './components/BudgetAlertBanner';
import { CategoryRulesCard } from './components/CategoryRulesCard';
import { ContriSettlementsCard } from './components/ContriSettlementsCard';
import { CustomizeCategoriesModal } from './components/CustomizeCategoriesModal';
import { CutTransactionsModal } from './components/CutTransactionsModal';
import { DeleteAccountModal } from './components/DeleteAccountModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExpenseHistory } from './components/ExpenseHistory';
import { HeaderBar } from './components/HeaderBar';
import { LoginScreen } from './components/LoginScreen';
import {
  MonthlyOverview,
  type OnlineAccountBalanceSummary,
  type ProfileBalanceSummary,
} from './components/MonthlyOverview';
import { RecurringTransactionsCard } from './components/RecurringTransactionsCard';
import { SlideNavDrawer } from './components/SlideNavDrawer';
import { SpendingSummary } from './components/SpendingSummary';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import {
  formatINR,
  formatPeriodTitle,
  getCurrentMonthKey,
  getEffectiveCategories,
  getEffectivePersonalAmount,
  getPeriodFileSlug,
  getPeriodShortPhrase,
  getTodayLocalDate,
  isValidLedgerProfile,
  matchesPeriodMonthKey,
  MONTH_KEY_REGEX,
  sanitizeMinBalancesMap,
  sanitizeOnlineAccountsList,
  sanitizeSettlementAccount,
  sanitizeSettlementAccountsList,
  shiftPeriodMonthKey,
} from './lib/formatters';
import {
  addExpense,
  addRecurringTransaction,
  applyCategoryRuleToPreviousTransactions,
  batchImportExpenses,
  cutTransactionsBatch,
  deleteCategoryRule,
  deleteExpense,
  deleteRecurringTransaction,
  processDueRecurringTransactions,
  saveCategoryConfig,
  saveCategoryRule,
  saveMonthlyBudget,
  subscribeCategoryConfigs,
  subscribeCategoryRules,
  subscribeMonthlyBudget,
  subscribeRecurringTransactions,
  subscribeUserExpenses,
  toggleRecurringActive,
  uncutTransactionsBatch,
  updateCategoryRule,
  updateExpense,
  updateRecurringTransaction,
  updateUserPreferences,
  type CategoryRuleInput,
  type RecurringTransactionInput,
  type TransactionInput,
} from './services/expenseService';
import {
  getEffectiveEntryKind,
  LEDGER_PROFILES,
  LEDGER_PROFILE_META,
  PERIOD_GRANULARITIES,
  PRIMARY_ONLINE_ACCOUNT_KEY,
  type CategoryConfigRecord,
  type CategoryRuleRecord,
  type ExpenseRecord,
  type LedgerProfile,
  type NavSection,
  type PeriodGranularity,
  type RecurringTransactionRecord,
  type TransactionType,
} from './types/expense';

const DEVICE_ALERTS_KEY = 'personal_ledger_device_alerts';

function DashboardApp() {
  const {
    user,
    loading: authLoading,
    profileReady,
    userPreferences,
    authError,
    signInWithGoogle,
    signOut,
    deleteAccount,
    clearAuthError,
  } = useAuth();
  const { theme, setTheme } = useTheme();

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [navOpen, setNavOpen] = useState(false);

  const [ledgerProfile, setLedgerProfile] = useState<LedgerProfile>('student');
  const [usesMultipleOnlineAccounts, setUsesMultipleOnlineAccounts] = useState<
    boolean | undefined
  >(undefined);
  const [onlineAccounts, setOnlineAccounts] = useState<string[]>([]);
  const [onlineAccountMinBalances, setOnlineAccountMinBalances] = useState<
    Record<string, number>
  >({});
  const [dismissedMinBalanceKey, setDismissedMinBalanceKey] = useState<
    string | null
  >(null);
  const [settlementAccounts, setSettlementAccounts] = useState<string[]>([]);
  const [categoryConfigs, setCategoryConfigs] = useState<
    Partial<Record<LedgerProfile, CategoryConfigRecord>>
  >({});
  const [customizeModalOpen, setCustomizeModalOpen] = useState(false);
  const [customizeInitialType, setCustomizeInitialType] =
    useState<TransactionType>('expense');
  const [cutModalOpen, setCutModalOpen] = useState(false);
  const [deleteAccountModalOpen, setDeleteAccountModalOpen] = useState(false);

  const [selectedMonth, setSelectedMonth] = useState<string>(
    getCurrentMonthKey,
  );
  const [periodGranularity, setPeriodGranularity] =
    useState<PeriodGranularity>('month');
  const [allTransactions, setAllTransactions] = useState<ExpenseRecord[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState<boolean>(true);
  const [recurringTransactions, setRecurringTransactions] = useState<
    RecurringTransactionRecord[]
  >([]);
  const [recurringLoading, setRecurringLoading] = useState<boolean>(true);
  const [categoryRules, setCategoryRules] = useState<CategoryRuleRecord[]>([]);
  const [categoryRulesLoading, setCategoryRulesLoading] = useState<boolean>(true);
  const [autoPostNotice, setAutoPostNotice] = useState<string | null>(null);
  const [budgetAmount, setBudgetAmount] = useState<number | null>(null);
  const [alertThresholdPct, setAlertThresholdPct] = useState<number>(80);
  const [dismissedAlerts, setDismissedAlerts] = useState<
    Record<string, 'warning' | 'exceeded'>
  >({});
  const [deviceAlertsEnabled, setDeviceAlertsEnabled] = useState<boolean>(() => {
    try {
      return (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        window.localStorage.getItem(DEVICE_ALERTS_KEY) === 'true'
      );
    } catch {
      return false;
    }
  });
  const [dataError, setDataError] = useState<string | null>(null);

  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const lastNotifiedRef = useRef<string | null>(null);
  const hydratedUidRef = useRef<string | null>(null);
  const lastSavedThemeRef = useRef<string | null>(null);
  const lastSavedMonthRef = useRef<string | null>(null);
  const pendingHydratedThemeRef = useRef<string | null>(null);
  const pendingHydratedMonthRef = useRef<string | null>(null);
  const processingRecurringRef = useRef<boolean>(false);
  const attemptedDueSignatureRef = useRef<string | null>(null);

  // Hydrate persisted website preferences from Firestore once logged in
  useEffect(() => {
    if (!user) {
      hydratedUidRef.current = null;
      lastSavedThemeRef.current = null;
      lastSavedMonthRef.current = null;
      pendingHydratedThemeRef.current = null;
      pendingHydratedMonthRef.current = null;
      setLedgerProfile('student');
      setUsesMultipleOnlineAccounts(undefined);
      setOnlineAccounts([]);
      setOnlineAccountMinBalances({});
      setDismissedMinBalanceKey(null);
      setSettlementAccounts([]);
      setCategoryConfigs({});
      return;
    }
    if (!profileReady || !userPreferences) return;
    if (hydratedUidRef.current === user.uid) return;

    hydratedUidRef.current = user.uid;

    const initialPatch: {
      theme?: 'light' | 'dark';
      lastSelectedMonth?: string;
    } = {};

    if (userPreferences.theme === 'light' || userPreferences.theme === 'dark') {
      lastSavedThemeRef.current = userPreferences.theme;
      if (userPreferences.theme !== theme) {
        pendingHydratedThemeRef.current = userPreferences.theme;
        setTheme(userPreferences.theme);
      }
    } else {
      lastSavedThemeRef.current = theme;
      initialPatch.theme = theme;
    }

    if (
      userPreferences.lastSelectedMonth &&
      MONTH_KEY_REGEX.test(userPreferences.lastSelectedMonth)
    ) {
      lastSavedMonthRef.current = userPreferences.lastSelectedMonth;
      if (userPreferences.lastSelectedMonth !== selectedMonth) {
        pendingHydratedMonthRef.current = userPreferences.lastSelectedMonth;
        setSelectedMonth(userPreferences.lastSelectedMonth);
      }
    } else {
      lastSavedMonthRef.current = selectedMonth;
      initialPatch.lastSelectedMonth = selectedMonth;
    }

    if (
      userPreferences.ledgerProfile &&
      isValidLedgerProfile(userPreferences.ledgerProfile)
    ) {
      setLedgerProfile(userPreferences.ledgerProfile);
    }

    if (typeof userPreferences.usesMultipleOnlineAccounts === 'boolean') {
      setUsesMultipleOnlineAccounts(userPreferences.usesMultipleOnlineAccounts);
    }

    if (Array.isArray(userPreferences.onlineAccounts)) {
      setOnlineAccounts(
        sanitizeOnlineAccountsList(userPreferences.onlineAccounts),
      );
    }

    if (userPreferences.onlineAccountMinBalances) {
      setOnlineAccountMinBalances(
        sanitizeMinBalancesMap(userPreferences.onlineAccountMinBalances),
      );
    }

    if (Array.isArray(userPreferences.settlementAccounts)) {
      setSettlementAccounts(
        sanitizeSettlementAccountsList(userPreferences.settlementAccounts),
      );
    }

    if (typeof userPreferences.deviceAlertsEnabled === 'boolean') {
      const granted =
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted';
      const nextEnabled = granted && userPreferences.deviceAlertsEnabled;
      setDeviceAlertsEnabled(nextEnabled);
      try {
        window.localStorage.setItem(DEVICE_ALERTS_KEY, String(nextEnabled));
      } catch {
        // Ignore storage write failures
      }
    }

    if (Object.keys(initialPatch).length > 0) {
      void updateUserPreferences(user.uid, initialPatch).catch(() => {
        // Non-blocking initial sync
      });
    }
  }, [user, profileReady, userPreferences, setTheme, theme, selectedMonth]);

  // Persist theme changes to Firestore once logged in
  useEffect(() => {
    if (!user || !profileReady || hydratedUidRef.current !== user.uid) return;
    if (pendingHydratedThemeRef.current) {
      if (theme === pendingHydratedThemeRef.current) {
        pendingHydratedThemeRef.current = null;
      }
      return;
    }
    if (lastSavedThemeRef.current === theme) return;
    lastSavedThemeRef.current = theme;

    void updateUserPreferences(user.uid, { theme }).catch((err) => {
      setDataError(
        err instanceof Error ? err.message : 'Unable to save theme preference.',
      );
    });
  }, [user, profileReady, theme]);

  // Persist selected month changes to Firestore once logged in
  useEffect(() => {
    if (!user || !profileReady || hydratedUidRef.current !== user.uid) return;
    if (pendingHydratedMonthRef.current) {
      if (selectedMonth === pendingHydratedMonthRef.current) {
        pendingHydratedMonthRef.current = null;
      }
      return;
    }
    if (!MONTH_KEY_REGEX.test(selectedMonth)) return;
    if (lastSavedMonthRef.current === selectedMonth) return;
    lastSavedMonthRef.current = selectedMonth;

    void updateUserPreferences(user.uid, {
      lastSelectedMonth: selectedMonth,
    }).catch((err) => {
      setDataError(
        err instanceof Error ? err.message : 'Unable to save selected month.',
      );
    });
  }, [user, profileReady, selectedMonth]);

  useEffect(() => {
    if (!user || !profileReady) {
      setAllTransactions([]);
      setTransactionsLoading(true);
      return;
    }

    setTransactionsLoading(true);
    setDataError(null);

    const unsubscribe = subscribeUserExpenses(
      user.uid,
      (records) => {
        setAllTransactions(records);
        setTransactionsLoading(false);
      },
      (err) => {
        setDataError(err.message);
        setTransactionsLoading(false);
      },
    );

    return () => unsubscribe();
  }, [user, profileReady]);

  useEffect(() => {
    if (!user || !profileReady) {
      setRecurringTransactions([]);
      setRecurringLoading(true);
      attemptedDueSignatureRef.current = null;
      return;
    }

    setRecurringLoading(true);

    const unsubscribe = subscribeRecurringTransactions(
      user.uid,
      (rules) => {
        setRecurringTransactions(rules);
        setRecurringLoading(false);
      },
      (err) => {
        setDataError(err.message);
        setRecurringLoading(false);
      },
    );

    return () => unsubscribe();
  }, [user, profileReady]);

  useEffect(() => {
    if (!user || !profileReady) {
      setCategoryRules([]);
      setCategoryRulesLoading(true);
      return;
    }

    setCategoryRulesLoading(true);

    const unsubscribe = subscribeCategoryRules(
      user.uid,
      (rules) => {
        setCategoryRules(rules);
        setCategoryRulesLoading(false);
      },
      (err) => {
        setDataError(err.message);
        setCategoryRulesLoading(false);
      },
    );

    return () => unsubscribe();
  }, [user, profileReady]);

  useEffect(() => {
    if (!user || !profileReady) {
      setCategoryConfigs({});
      return;
    }

    const unsubscribe = subscribeCategoryConfigs(
      user.uid,
      (configs) => {
        setCategoryConfigs(configs);
      },
      (err) => {
        setDataError(err.message);
      },
    );

    return () => unsubscribe();
  }, [user, profileReady]);

  // Automatically post due recurring transactions on their scheduled date
  useEffect(() => {
    if (
      !user ||
      !profileReady ||
      transactionsLoading ||
      recurringLoading ||
      categoryRulesLoading
    ) {
      return;
    }
    if (processingRecurringRef.current) return;

    const today = getTodayLocalDate();
    const dueRules = recurringTransactions.filter(
      (rule) => rule.active && rule.nextRunDate <= today,
    );
    if (dueRules.length === 0) return;

    const signature = dueRules
      .map((r) => `${r.id}@${r.nextRunDate}`)
      .sort()
      .join('|');
    if (attemptedDueSignatureRef.current === signature) return;

    attemptedDueSignatureRef.current = signature;
    processingRecurringRef.current = true;

    const existingIds = new Set(allTransactions.map((t) => t.id));
    void processDueRecurringTransactions(
      user.uid,
      recurringTransactions,
      existingIds,
      today,
      categoryRules,
    )
      .then((result) => {
        if (result.postedCount > 0) {
          const previewTitles = result.postedTitles.slice(0, 3).join(', ');
          const extra =
            result.postedTitles.length > 3
              ? ` +${result.postedTitles.length - 3} more`
              : '';
          setAutoPostNotice(
            `Automatically posted ${result.postedCount} scheduled ${
              result.postedCount === 1 ? 'transaction' : 'transactions'
            }${previewTitles ? ` (${previewTitles}${extra})` : ''}.`,
          );
        }
      })
      .catch((err) => {
        setDataError(
          err instanceof Error
            ? err.message
            : 'Unable to auto-post scheduled transactions.',
        );
      })
      .finally(() => {
        processingRecurringRef.current = false;
      });
  }, [
    user,
    profileReady,
    transactionsLoading,
    recurringLoading,
    categoryRulesLoading,
    recurringTransactions,
    allTransactions,
    categoryRules,
  ]);

  useEffect(() => {
    if (!user || !profileReady) {
      setBudgetAmount(null);
      setAlertThresholdPct(80);
      return;
    }

    const unsubscribe = subscribeMonthlyBudget(
      user.uid,
      selectedMonth,
      ledgerProfile,
      (budget) => {
        setBudgetAmount(budget ? budget.amount : null);
        setAlertThresholdPct(budget?.alertThresholdPct ?? 80);
      },
      (err) => {
        setDataError(err.message);
      },
    );

    return () => unsubscribe();
  }, [user, profileReady, selectedMonth, ledgerProfile]);

  const periodTitle = useMemo(
    () => formatPeriodTitle(selectedMonth, periodGranularity),
    [selectedMonth, periodGranularity],
  );
  const periodPhrase = useMemo(
    () => getPeriodShortPhrase(periodGranularity),
    [periodGranularity],
  );
  const periodFileSlug = useMemo(
    () => getPeriodFileSlug(selectedMonth, periodGranularity),
    [selectedMonth, periodGranularity],
  );

  const activeExpenseCategories = useMemo(
    () =>
      getEffectiveCategories(
        ledgerProfile,
        'expense',
        categoryConfigs[ledgerProfile],
      ),
    [ledgerProfile, categoryConfigs],
  );

  const activeIncomeCategories = useMemo(
    () =>
      getEffectiveCategories(
        ledgerProfile,
        'income',
        categoryConfigs[ledgerProfile],
      ),
    [ledgerProfile, categoryConfigs],
  );

  const profileBalances = useMemo<
    Record<LedgerProfile, ProfileBalanceSummary>
  >(() => {
    const summary: Record<LedgerProfile, ProfileBalanceSummary> = {
      student: { expenses: 0, income: 0, net: 0, count: 0 },
      professional: { expenses: 0, income: 0, net: 0, count: 0 },
      household: { expenses: 0, income: 0, net: 0, count: 0 },
      business: { expenses: 0, income: 0, net: 0, count: 0 },
    };

    for (const item of allTransactions) {
      if (!matchesPeriodMonthKey(item.monthKey, selectedMonth, periodGranularity)) {
        continue;
      }
      const bucket = summary[item.ledgerProfile];
      const personalAmt = getEffectivePersonalAmount(item);
      if (item.type === 'income' && personalAmt > 0) {
        bucket.income += personalAmt;
      } else if (item.type === 'expense' && personalAmt > 0) {
        bucket.expenses += personalAmt;
      }
      bucket.net = bucket.income - bucket.expenses;
      bucket.count += 1;
    }

    return summary;
  }, [allTransactions, selectedMonth, periodGranularity]);

  const allModeTransactions = useMemo(
    () =>
      allTransactions.filter((item) => item.ledgerProfile === ledgerProfile),
    [allTransactions, ledgerProfile],
  );

  const cutCount = useMemo(
    () =>
      allModeTransactions.filter((item) => (item.cutOffsetAmount ?? 0) > 0.005)
        .length,
    [allModeTransactions],
  );

  // Contri / Settlement balances span across all dates until settled
  const contriSummary = useMemo(() => {
    const buckets = new Map<string, number>();
    for (const item of allModeTransactions) {
      const kind = getEffectiveEntryKind(item);
      if (kind === 'standard' || kind === 'account_transfer') continue;
      const party = sanitizeSettlementAccount(item.settlementAccount);
      if (!party) continue;
      const key = party.toLowerCase();
      const prev = buckets.get(key) ?? 0;
      if (kind === 'contri_i_paid' || kind === 'settlement_paid') {
        buckets.set(key, prev + item.amount);
      } else {
        buckets.set(key, prev - item.amount);
      }
    }
    let toGetBack = 0;
    let toPay = 0;
    let openCount = 0;
    for (const net of buckets.values()) {
      if (net >= 0.01) {
        toGetBack += net;
        openCount += 1;
      } else if (net <= -0.01) {
        toPay += Math.abs(net);
        openCount += 1;
      }
    }
    return {
      toGetBack: Math.round(toGetBack * 100) / 100,
      toPay: Math.round(toPay * 100) / 100,
      openCount,
    };
  }, [allModeTransactions]);

  // Strictly isolate the active ledger mode so Business, Household, Student, and Professional never mix
  const periodTransactions = useMemo(
    () =>
      allModeTransactions.filter((item) =>
        matchesPeriodMonthKey(
          item.monthKey,
          selectedMonth,
          periodGranularity,
        ),
      ),
    [allModeTransactions, selectedMonth, periodGranularity],
  );

  // Budgets are always monthly caps for selectedMonth + active ledgerProfile
  const monthlyExpensesForBudget = useMemo(() => {
    let total = 0;
    for (const item of allModeTransactions) {
      if (item.monthKey !== selectedMonth) continue;
      const personalAmt = getEffectivePersonalAmount(item);
      if (item.type === 'expense' && personalAmt > 0) {
        total += personalAmt;
      }
    }
    return total;
  }, [allModeTransactions, selectedMonth]);

  const recentVendorsByCategory = useMemo<Record<string, string[]>>(() => {
    const map: Record<string, string[]> = {};
    for (const item of allModeTransactions) {
      if (!item.vendor) continue;
      const list = map[item.category] ?? [];
      if (
        list.length < 8 &&
        !list.some((v) => v.toLowerCase() === item.vendor!.toLowerCase())
      ) {
        list.push(item.vendor);
        map[item.category] = list;
      }
    }
    return map;
  }, [allModeTransactions]);

  const activeProfileRecurring = useMemo(
    () =>
      recurringTransactions.filter(
        (rule) => rule.ledgerProfile === ledgerProfile,
      ),
    [recurringTransactions, ledgerProfile],
  );

  const activeProfileRulesCount = useMemo(
    () =>
      categoryRules.filter((rule) => rule.ledgerProfile === ledgerProfile)
        .length,
    [categoryRules, ledgerProfile],
  );

  const metrics = useMemo(() => {
    let totalExpenses = 0;
    let contriExpenses = 0;
    let totalIncome = 0;
    let cashExpenses = 0;
    let cashIncome = 0;
    let onlineExpenses = 0;
    let onlineIncome = 0;
    let unspecifiedCount = 0;
    const accountBalances = new Map<string, number>();

    for (const acc of onlineAccounts) {
      if ((onlineAccountMinBalances[acc] ?? 0) > 0) {
        accountBalances.set(acc, 0);
      }
    }

    for (const item of periodTransactions) {
      const kind = getEffectiveEntryKind(item);
      const personalAmt = getEffectivePersonalAmount(item);

      if (item.type === 'income' && personalAmt > 0) {
        totalIncome += personalAmt;
      } else if (item.type === 'expense' && personalAmt > 0) {
        totalExpenses += personalAmt;
        if (kind === 'contri_they_paid') {
          contriExpenses += personalAmt;
        }
      }

      if (kind === 'contri_they_paid') {
        continue;
      }

      if (kind === 'account_transfer') {
        if (item.transferFromMethod === 'Cash') {
          cashExpenses += item.amount;
        } else if (item.transferFromMethod === 'Online') {
          onlineExpenses += item.amount;
          if (item.transferFromAccount) {
            accountBalances.set(
              item.transferFromAccount,
              (accountBalances.get(item.transferFromAccount) ?? 0) - item.amount,
            );
          }
        }

        if (item.transferToMethod === 'Cash') {
          cashIncome += item.amount;
        } else if (item.transferToMethod === 'Online') {
          onlineIncome += item.amount;
          if (item.transferToAccount) {
            accountBalances.set(
              item.transferToAccount,
              (accountBalances.get(item.transferToAccount) ?? 0) + item.amount,
            );
          }
        }
        continue;
      }

      if (item.type === 'income') {
        if (item.paymentMethod === 'Cash') cashIncome += item.amount;
        else if (item.paymentMethod === 'Online') onlineIncome += item.amount;
        else unspecifiedCount += 1;
      } else {
        if (item.paymentMethod === 'Cash') cashExpenses += item.amount;
        else if (item.paymentMethod === 'Online') onlineExpenses += item.amount;
        else unspecifiedCount += 1;
      }

      if (item.paymentMethod === 'Online' && item.onlineAccount) {
        const delta = item.type === 'income' ? item.amount : -item.amount;
        accountBalances.set(
          item.onlineAccount,
          (accountBalances.get(item.onlineAccount) ?? 0) + delta,
        );
      }
    }

    const onlineAccountBreakdown: OnlineAccountBalanceSummary[] = Array.from(
      accountBalances.entries(),
    ).map(([account, balance]) => ({ account, balance }));

    return {
      totalExpenses,
      contriExpenses,
      totalIncome,
      netBalance: totalIncome - totalExpenses,
      cashExpenses,
      cashIncome,
      cashBalance: cashIncome - cashExpenses,
      onlineExpenses,
      onlineIncome,
      onlineBalance: onlineIncome - onlineExpenses,
      onlineAccountBreakdown,
      unspecifiedCount,
    };
  }, [periodTransactions, onlineAccounts, onlineAccountMinBalances]);

  const lowMinBalanceAlerts = useMemo(() => {
    const alerts: Array<{
      label: string;
      balance: number;
      minBalance: number;
    }> = [];
    const primaryMin = onlineAccountMinBalances[PRIMARY_ONLINE_ACCOUNT_KEY] ?? 0;
    if (primaryMin > 0 && metrics.onlineBalance < primaryMin) {
      alerts.push({
        label: 'Online Balance',
        balance: metrics.onlineBalance,
        minBalance: primaryMin,
      });
    }
    for (const item of metrics.onlineAccountBreakdown) {
      const accMin = onlineAccountMinBalances[item.account] ?? 0;
      if (accMin > 0 && item.balance < accMin) {
        alerts.push({
          label: item.account,
          balance: item.balance,
          minBalance: accMin,
        });
      }
    }
    return alerts;
  }, [onlineAccountMinBalances, metrics]);

  const minBalanceScopeKey = `${selectedMonth}:${periodGranularity}:${ledgerProfile}:${lowMinBalanceAlerts
    .map((a) => `${a.label}=${a.balance}/${a.minBalance}`)
    .join('|')}`;

  // Fire optional browser Notification when crossing monthly budget alert threshold
  useEffect(() => {
    if (!deviceAlertsEnabled || !budgetAmount || budgetAmount <= 0) return;
    if (
      typeof Notification === 'undefined' ||
      Notification.permission !== 'granted'
    ) {
      return;
    }

    const pctUsed = Math.round(
      (monthlyExpensesForBudget / budgetAmount) * 100,
    );
    const level =
      monthlyExpensesForBudget >= budgetAmount
        ? 'exceeded'
        : pctUsed >= alertThresholdPct
          ? 'warning'
          : null;

    if (!level) return;
    const key = `${selectedMonth}:${ledgerProfile}:${level}`;
    if (lastNotifiedRef.current === key) return;
    lastNotifiedRef.current = key;

    const title =
      level === 'exceeded'
        ? 'Personal Ledger: Budget Exceeded'
        : `Personal Ledger: ${pctUsed}% of Budget Used`;
    const body =
      level === 'exceeded'
        ? `Spent ${formatINR(monthlyExpensesForBudget)} of your ${formatINR(budgetAmount)} monthly cap.`
        : `Spent ${formatINR(monthlyExpensesForBudget)} of ${formatINR(budgetAmount)} (${formatINR(budgetAmount - monthlyExpensesForBudget)} remaining).`;

    try {
      new Notification(title, { body });
    } catch {
      // Ignore notification construction errors in restricted contexts
    }
  }, [
    deviceAlertsEnabled,
    budgetAmount,
    alertThresholdPct,
    monthlyExpensesForBudget,
    selectedMonth,
    ledgerProfile,
  ]);

  const handleChangeProfile = useCallback(
    (nextProfile: LedgerProfile) => {
      setLedgerProfile(nextProfile);
      if (user) {
        void updateUserPreferences(user.uid, {
          ledgerProfile: nextProfile,
        }).catch((err) => {
          setDataError(
            err instanceof Error
              ? err.message
              : 'Unable to save ledger mode.',
          );
        });
      }
    },
    [user],
  );

  const handleSetUsesMultipleOnlineAccounts = useCallback(
    async (enabled: boolean) => {
      setUsesMultipleOnlineAccounts(enabled);
      if (!user) return;
      await updateUserPreferences(user.uid, {
        usesMultipleOnlineAccounts: enabled,
      });
    },
    [user],
  );

  const handleUpdateOnlineAccounts = useCallback(
    async (accounts: string[]) => {
      const cleaned = sanitizeOnlineAccountsList(accounts);
      const validSet = new Set(cleaned);
      const nextMinBalances: Record<string, number> = {};
      for (const [k, v] of Object.entries(onlineAccountMinBalances)) {
        if (k === PRIMARY_ONLINE_ACCOUNT_KEY || validSet.has(k)) {
          nextMinBalances[k] = v;
        }
      }
      setOnlineAccounts(cleaned);
      setOnlineAccountMinBalances(nextMinBalances);
      if (!user) return;
      await updateUserPreferences(user.uid, {
        onlineAccounts: cleaned,
        onlineAccountMinBalances: nextMinBalances,
      });
    },
    [user, onlineAccountMinBalances],
  );

  const handleSaveOnlineAccountMinBalances = useCallback(
    async (nextMap: Record<string, number>) => {
      const cleaned = sanitizeMinBalancesMap(nextMap);
      setOnlineAccountMinBalances(cleaned);
      setDismissedMinBalanceKey(null);
      if (!user) return;
      await updateUserPreferences(user.uid, {
        onlineAccountMinBalances: cleaned,
      });
    },
    [user],
  );

  const handleUpdateSettlementAccounts = useCallback(
    async (accounts: string[]) => {
      const cleaned = sanitizeSettlementAccountsList(accounts);
      setSettlementAccounts(cleaned);
      if (!user) return;
      await updateUserPreferences(user.uid, {
        settlementAccounts: cleaned,
      });
    },
    [user],
  );

  const handleSaveCategoryConfig = useCallback(
    async (
      profile: LedgerProfile,
      config: Omit<CategoryConfigRecord, 'ledgerProfile'>,
    ) => {
      if (!user) return;
      await saveCategoryConfig(user.uid, profile, config);
    },
    [user],
  );

  const handleToggleDeviceAlerts = useCallback(async () => {
    if (typeof Notification === 'undefined') return;
    if (deviceAlertsEnabled) {
      setDeviceAlertsEnabled(false);
      try {
        window.localStorage.setItem(DEVICE_ALERTS_KEY, 'false');
      } catch {
        // Ignore
      }
      if (user) {
        await updateUserPreferences(user.uid, {
          deviceAlertsEnabled: false,
        }).catch(() => {});
      }
      return;
    }

    const permission =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();

    if (permission === 'granted') {
      setDeviceAlertsEnabled(true);
      try {
        window.localStorage.setItem(DEVICE_ALERTS_KEY, 'true');
      } catch {
        // Ignore
      }
      if (user) {
        await updateUserPreferences(user.uid, {
          deviceAlertsEnabled: true,
        }).catch(() => {});
      }
    }
  }, [deviceAlertsEnabled, user]);

  const handleAddTransaction = useCallback(
    async (input: TransactionInput) => {
      if (!user) return;
      await addExpense(user.uid, input);
      const entryMonth = input.date.slice(0, 7);
      if (entryMonth !== selectedMonth) {
        setSelectedMonth(entryMonth);
      }
    },
    [user, selectedMonth],
  );

  const handleImportTransactions = useCallback(
    async (inputs: TransactionInput[]): Promise<number> => {
      if (!user) return 0;
      const importedCount = await batchImportExpenses(user.uid, inputs);
      const hasCurrentMonth = inputs.some(
        (item) => item.date.slice(0, 7) === selectedMonth,
      );
      if (!hasCurrentMonth && inputs.length > 0) {
        const latestMonth = inputs
          .map((item) => item.date.slice(0, 7))
          .sort()
          .pop();
        if (latestMonth && MONTH_KEY_REGEX.test(latestMonth)) {
          setSelectedMonth(latestMonth);
        }
      }
      return importedCount;
    },
    [user, selectedMonth],
  );

  const handleUpdateTransaction = useCallback(
    async (
      expenseId: string,
      input: TransactionInput,
      options?: { existingCutOffsetAmount?: number },
    ) => {
      if (!user) return;
      await updateExpense(user.uid, expenseId, input, options);
    },
    [user],
  );

  const handleDeleteTransaction = useCallback(
    async (expenseId: string) => {
      if (!user) return;
      await deleteExpense(user.uid, expenseId);
    },
    [user],
  );

  const handleCutTransactions = useCallback(
    async (
      allocations: Array<{ id: string; nextCutOffsetAmount: number }>,
      cutGroupId: string,
    ) => {
      if (!user) return;
      await cutTransactionsBatch(user.uid, allocations, cutGroupId);
      setAutoPostNotice(
        `Cut applied across ${allocations.length} ${
          allocations.length === 1 ? 'transaction' : 'transactions'
        }. Cash & bank balances remain unchanged.`,
      );
    },
    [user],
  );

  const handleUncutTransactions = useCallback(
    async (expenseIds: string[]) => {
      if (!user) return;
      await uncutTransactionsBatch(user.uid, expenseIds);
      setAutoPostNotice(
        `Restored original totals for ${expenseIds.length} ${
          expenseIds.length === 1 ? 'transaction' : 'transactions'
        }.`,
      );
    },
    [user],
  );

  const budgetScopeKey = `${selectedMonth}__${ledgerProfile}`;

  const handleSaveBudget = useCallback(
    async (amount: number | null, nextThreshold: number) => {
      if (!user) return;
      await saveMonthlyBudget(
        user.uid,
        selectedMonth,
        ledgerProfile,
        amount,
        nextThreshold,
      );
      setDismissedAlerts((prev) => {
        const next = { ...prev };
        delete next[budgetScopeKey];
        return next;
      });
    },
    [user, selectedMonth, ledgerProfile, budgetScopeKey],
  );

  const handleAddRecurring = useCallback(
    async (input: RecurringTransactionInput) => {
      if (!user) return;
      attemptedDueSignatureRef.current = null;
      await addRecurringTransaction(user.uid, input);
      if (input.ledgerProfile !== ledgerProfile) {
        handleChangeProfile(input.ledgerProfile);
      }
    },
    [user, ledgerProfile, handleChangeProfile],
  );

  const handleUpdateRecurring = useCallback(
    async (
      recurringId: string,
      input: RecurringTransactionInput,
      existingLastRunDate?: string,
    ) => {
      if (!user) return;
      attemptedDueSignatureRef.current = null;
      await updateRecurringTransaction(
        user.uid,
        recurringId,
        input,
        existingLastRunDate,
      );
      if (input.ledgerProfile !== ledgerProfile) {
        handleChangeProfile(input.ledgerProfile);
      }
    },
    [user, ledgerProfile, handleChangeProfile],
  );

  const handleToggleRecurringActive = useCallback(
    async (rule: RecurringTransactionRecord, active: boolean) => {
      if (!user) return;
      attemptedDueSignatureRef.current = null;
      await toggleRecurringActive(user.uid, rule, active);
    },
    [user],
  );

  const handleDeleteRecurring = useCallback(
    async (recurringId: string) => {
      if (!user) return;
      await deleteRecurringTransaction(user.uid, recurringId);
    },
    [user],
  );

  const handleSaveCategoryRule = useCallback(
    async (input: CategoryRuleInput) => {
      if (!user) return;
      await saveCategoryRule(user.uid, input, categoryRules);
      const updatedCount = await applyCategoryRuleToPreviousTransactions(
        user.uid,
        input,
        allTransactions,
      );
      if (updatedCount > 0) {
        setAutoPostNotice(
          `Auto-tag rule saved and applied to ${updatedCount} previous ${
            updatedCount === 1 ? 'transaction' : 'transactions'
          }.`,
        );
      }
    },
    [user, categoryRules, allTransactions],
  );

  const handleUpdateCategoryRule = useCallback(
    async (ruleId: string, input: CategoryRuleInput) => {
      if (!user) return;
      await updateCategoryRule(user.uid, ruleId, input);
      const updatedCount = await applyCategoryRuleToPreviousTransactions(
        user.uid,
        input,
        allTransactions,
      );
      if (updatedCount > 0) {
        setAutoPostNotice(
          `Auto-tag rule updated and applied to ${updatedCount} previous ${
            updatedCount === 1 ? 'transaction' : 'transactions'
          }.`,
        );
      }
    },
    [user, allTransactions],
  );

  const handleDeleteCategoryRule = useCallback(
    async (ruleId: string) => {
      if (!user) return;
      await deleteCategoryRule(user.uid, ruleId);
    },
    [user],
  );

  const focusAddAmount = useCallback(() => {
    setActiveSection('add');
    window.setTimeout(() => {
      amountInputRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      amountInputRef.current?.focus();
    }, 60);
  }, []);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFFBF2] dark:bg-[#131716]">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#DFD7C8] dark:border-[#2F3A35] border-t-[#1E6B4B] dark:border-t-[#52B788]" />
          <p className="text-sm font-semibold text-[#525B56] dark:text-[#9CA8A0]">
            Loading Personal Ledger...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        onSignIn={signInWithGoogle}
        authError={authError}
        onClearError={clearAuthError}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FFFBF2] dark:bg-[#131716] text-[#232925] dark:text-[#EDEBE4]">
      <HeaderBar
        user={user}
        navOpen={navOpen}
        onToggleNav={() => setNavOpen((prev) => !prev)}
        onSignOut={signOut}
      />

      <SlideNavDrawer
        open={navOpen}
        activeSection={activeSection}
        ledgerProfile={ledgerProfile}
        periodLabel={periodTitle}
        transactionCount={periodTransactions.length}
        contriOpenCount={contriSummary.openCount}
        recurringCount={activeProfileRecurring.length}
        ruleCount={activeProfileRulesCount}
        userEmail={user.email}
        onSelectSection={setActiveSection}
        onChangeProfile={handleChangeProfile}
        onOpenCustomizeCategories={() => {
          setCustomizeInitialType('expense');
          setCustomizeModalOpen(true);
        }}
        onOpenDeleteAccount={() => setDeleteAccountModalOpen(true)}
        onClose={() => setNavOpen(false)}
      />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 space-y-5">
        {dataError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border-2 border-[#9E3434] bg-[#FCEAEA] dark:bg-[#381E1E] p-4 text-sm font-medium text-[#7D2828] dark:text-[#F0B4B4]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="flex-1 break-words">{dataError}</p>
          </div>
        )}

        {autoPostNotice && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-2.5 rounded-2xl border-2 border-[#1E6B4B] bg-[#E7F7EE] dark:bg-[#192D23] px-4 py-3 text-sm font-semibold text-[#1E6B4B] dark:text-[#B7E4C7]"
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{autoPostNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setAutoPostNotice(null)}
              aria-label="Dismiss auto-post notice"
              className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {budgetAmount !== null && budgetAmount > 0 && (
          <BudgetAlertBanner
            totalExpenses={monthlyExpensesForBudget}
            budgetAmount={budgetAmount}
            alertThresholdPct={alertThresholdPct}
            dismissedLevel={dismissedAlerts[budgetScopeKey] ?? null}
            onDismiss={(level) =>
              setDismissedAlerts((prev) => ({
                ...prev,
                [budgetScopeKey]: level,
              }))
            }
          />
        )}

        {lowMinBalanceAlerts.length > 0 &&
          dismissedMinBalanceKey !== minBalanceScopeKey && (
            <div
              role="alert"
              className="cartoon-card flex items-start justify-between gap-3 rounded-2xl border-2 border-[#9E3434] bg-[#FCEAEA] dark:bg-[#381E1E] px-4 py-3 text-sm text-[#7D2828] dark:text-[#F0B4B4]"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#C04444] dark:text-[#EE9B9B]"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="font-bold">
                    Bank Minimum Balance Alert ({LEDGER_PROFILE_META[ledgerProfile].label})
                  </p>
                  <p className="text-xs font-medium">
                    {lowMinBalanceAlerts
                      .map(
                        (a) =>
                          `${a.label}: ${formatINR(a.balance)} (below min ${formatINR(a.minBalance)} by ${formatINR(a.minBalance - a.balance)})`,
                      )
                      .join(' · ')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDismissedMinBalanceKey(minBalanceScopeKey)}
                aria-label="Dismiss minimum balance alert"
                className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

        {/* Compact Context Bar for Sub-Views (keeps every screen simple & easy to navigate) */}
        {activeSection !== 'overview' && (
          <div className="cartoon-card flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FFFDF9] dark:bg-[#1C2220] px-4 py-3">
            <button
              type="button"
              onClick={() => setActiveSection('overview')}
              className="cartoon-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFFBF2] dark:bg-[#161B19] px-3 py-1.5 text-xs font-bold text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Overview</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="subview-profile" className="sr-only">
                Ledger mode
              </label>
              <select
                id="subview-profile"
                value={ledgerProfile}
                onChange={(e) =>
                  handleChangeProfile(e.target.value as LedgerProfile)
                }
                className="min-h-[40px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] px-2.5 py-1 text-xs font-bold text-[#232925] dark:text-[#EDEBE4]"
              >
                {LEDGER_PROFILES.map((pid) => (
                  <option key={pid} value={pid}>
                    {LEDGER_PROFILE_META[pid].label}
                  </option>
                ))}
              </select>

              <label htmlFor="subview-granularity" className="sr-only">
                Time range
              </label>
              <select
                id="subview-granularity"
                value={periodGranularity}
                onChange={(e) =>
                  setPeriodGranularity(e.target.value as PeriodGranularity)
                }
                className="min-h-[40px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] px-2.5 py-1 text-xs font-bold text-[#232925] dark:text-[#EDEBE4]"
              >
                {PERIOD_GRANULARITIES.map((g) => (
                  <option key={g} value={g}>
                    {g === 'month' ? 'Month' : g === 'quarter' ? 'Quarter' : 'Year'}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedMonth((prev) =>
                      shiftPeriodMonthKey(prev, periodGranularity, -1),
                    )
                  }
                  aria-label={`Previous ${periodGranularity}`}
                  className="inline-flex min-h-[40px] min-w-[36px] items-center justify-center rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="px-2 text-xs font-bold text-[#232925] dark:text-[#EDEBE4] whitespace-nowrap">
                  {periodTitle}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedMonth((prev) =>
                      shiftPeriodMonthKey(prev, periodGranularity, 1),
                    )
                  }
                  aria-label={`Next ${periodGranularity}`}
                  className="inline-flex min-h-[40px] min-w-[36px] items-center justify-center rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}

        {activeSection === 'overview' && (
          <MonthlyOverview
            ledgerProfile={ledgerProfile}
            onChangeProfile={handleChangeProfile}
            profileBalances={profileBalances}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            periodGranularity={periodGranularity}
            onChangePeriodGranularity={setPeriodGranularity}
            totalExpenses={metrics.totalExpenses}
            monthlyExpensesForBudget={monthlyExpensesForBudget}
            totalIncome={metrics.totalIncome}
            netBalance={metrics.netBalance}
            cashBalance={metrics.cashBalance}
            cashIncome={metrics.cashIncome}
            cashExpenses={metrics.cashExpenses}
            onlineBalance={metrics.onlineBalance}
            onlineIncome={metrics.onlineIncome}
            onlineExpenses={metrics.onlineExpenses}
            onlineAccountBreakdown={metrics.onlineAccountBreakdown}
            onlineAccounts={onlineAccounts}
            usesMultipleOnlineAccounts={usesMultipleOnlineAccounts}
            onlineAccountMinBalances={onlineAccountMinBalances}
            onSaveOnlineAccountMinBalances={
              handleSaveOnlineAccountMinBalances
            }
            unspecifiedCount={metrics.unspecifiedCount}
            transactionCount={periodTransactions.length}
            budgetAmount={budgetAmount}
            alertThresholdPct={alertThresholdPct}
            deviceAlertsEnabled={deviceAlertsEnabled}
            onToggleDeviceAlerts={handleToggleDeviceAlerts}
            contriToGetBack={contriSummary.toGetBack}
            contriToPay={contriSummary.toPay}
            cutCount={cutCount}
            onOpenCutModal={() => setCutModalOpen(true)}
            onSaveBudget={handleSaveBudget}
            onNavigateSection={setActiveSection}
          />
        )}

        {activeSection === 'add' && (
          <div className="mx-auto max-w-2xl space-y-4">
            <AddExpenseCard
              ledgerProfile={ledgerProfile}
              usesMultipleOnlineAccounts={usesMultipleOnlineAccounts}
              onlineAccounts={onlineAccounts}
              settlementAccounts={settlementAccounts}
              allModeTransactions={allModeTransactions}
              categoryConfig={categoryConfigs[ledgerProfile] ?? null}
              categoryRules={categoryRules}
              recentVendorsByCategory={recentVendorsByCategory}
              onSetUsesMultipleOnlineAccounts={
                handleSetUsesMultipleOnlineAccounts
              }
              onUpdateOnlineAccounts={handleUpdateOnlineAccounts}
              onUpdateSettlementAccounts={handleUpdateSettlementAccounts}
              onOpenCustomizeCategories={(txType) => {
                setCustomizeInitialType(txType);
                setCustomizeModalOpen(true);
              }}
              onSaveCategoryRule={handleSaveCategoryRule}
              onAddTransaction={handleAddTransaction}
              amountInputRef={amountInputRef}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs font-semibold text-[#525B56] dark:text-[#9CA8A0]">
              <button
                type="button"
                onClick={() => setActiveSection('contri')}
                className="hover:text-[#1E6B4B] dark:hover:text-[#74C69D] underline-offset-2 hover:underline"
              >
                Manage Contri &amp; Settlements →
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('history')}
                className="hover:text-[#1E6B4B] dark:hover:text-[#74C69D] underline-offset-2 hover:underline"
              >
                View History &amp; CSV →
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('analysis')}
                className="hover:text-[#1E6B4B] dark:hover:text-[#74C69D] underline-offset-2 hover:underline"
              >
                View Analysis &amp; Vendors →
              </button>
            </div>
          </div>
        )}

        {activeSection === 'contri' && (
          <div className="mx-auto max-w-4xl">
            <ContriSettlementsCard
              ledgerProfile={ledgerProfile}
              allModeTransactions={allModeTransactions}
              settlementAccounts={settlementAccounts}
              onlineAccounts={onlineAccounts}
              expenseCategories={activeExpenseCategories}
              onUpdateSettlementAccounts={handleUpdateSettlementAccounts}
              onAddTransaction={handleAddTransaction}
              onDeleteTransaction={handleDeleteTransaction}
            />
          </div>
        )}

        {activeSection === 'history' && (
          <ExpenseHistory
            ledgerProfile={ledgerProfile}
            periodTitle={periodTitle}
            periodPhrase={periodPhrase}
            periodFileSlug={periodFileSlug}
            transactions={periodTransactions}
            allModeTransactions={allModeTransactions}
            onlineAccounts={onlineAccounts}
            settlementAccounts={settlementAccounts}
            categoryConfigs={categoryConfigs}
            expenseCategories={activeExpenseCategories}
            incomeCategories={activeIncomeCategories}
            categoryRules={categoryRules}
            loading={transactionsLoading}
            onUpdateTransaction={handleUpdateTransaction}
            onDeleteTransaction={handleDeleteTransaction}
            onImportTransactions={handleImportTransactions}
            onSaveCategoryRule={handleSaveCategoryRule}
            onOpenCutModal={() => setCutModalOpen(true)}
            onUncutTransactions={handleUncutTransactions}
            onFocusAddForm={focusAddAmount}
          />
        )}

        {activeSection === 'analysis' && (
          <SpendingSummary
            ledgerProfile={ledgerProfile}
            periodTitle={periodTitle}
            periodPhrase={periodPhrase}
            transactions={periodTransactions}
            expenseCategories={activeExpenseCategories}
            incomeCategories={activeIncomeCategories}
            totalExpenses={metrics.totalExpenses}
            totalIncome={metrics.totalIncome}
            loading={transactionsLoading}
          />
        )}

        {activeSection === 'recurring' && (
          <div className="mx-auto max-w-4xl">
            <RecurringTransactionsCard
              ledgerProfile={ledgerProfile}
              recurringTransactions={activeProfileRecurring}
              onlineAccounts={onlineAccounts}
              categoryConfigs={categoryConfigs}
              loading={recurringLoading}
              onAddRecurring={handleAddRecurring}
              onUpdateRecurring={handleUpdateRecurring}
              onToggleActive={handleToggleRecurringActive}
              onDeleteRecurring={handleDeleteRecurring}
            />
          </div>
        )}

        {activeSection === 'rules' && (
          <div className="mx-auto max-w-4xl">
            <CategoryRulesCard
              ledgerProfile={ledgerProfile}
              rules={categoryRules}
              onlineAccounts={onlineAccounts}
              categoryConfigs={categoryConfigs}
              loading={categoryRulesLoading}
              onSaveRule={handleSaveCategoryRule}
              onUpdateRule={handleUpdateCategoryRule}
              onDeleteRule={handleDeleteCategoryRule}
            />
          </div>
        )}
      </main>

      <CustomizeCategoriesModal
        open={customizeModalOpen}
        initialProfile={ledgerProfile}
        initialType={customizeInitialType}
        categoryConfigs={categoryConfigs}
        onSaveConfig={handleSaveCategoryConfig}
        onClose={() => setCustomizeModalOpen(false)}
      />

      <CutTransactionsModal
        open={cutModalOpen}
        ledgerProfile={ledgerProfile}
        periodTitle={periodTitle}
        periodTransactions={periodTransactions}
        allModeTransactions={allModeTransactions}
        onCutTransactions={handleCutTransactions}
        onUncutTransactions={handleUncutTransactions}
        onClose={() => setCutModalOpen(false)}
      />

      <DeleteAccountModal
        open={deleteAccountModalOpen}
        userEmail={user.email}
        transactionCount={allTransactions.length}
        onConfirmDelete={deleteAccount}
        onClose={() => setDeleteAccountModalOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <DashboardApp />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
