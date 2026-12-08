import { AlertCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddExpenseCard } from './components/AddExpenseCard';
import { BudgetAlertBanner } from './components/BudgetAlertBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExpenseHistory } from './components/ExpenseHistory';
import { HeaderBar } from './components/HeaderBar';
import { LoginScreen } from './components/LoginScreen';
import {
  MonthlyOverview,
  type OnlineAccountBalanceSummary,
} from './components/MonthlyOverview';
import { SpendingSummary } from './components/SpendingSummary';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import {
  formatINR,
  getCurrentMonthKey,
  isValidLedgerProfile,
  MONTH_KEY_REGEX,
  sanitizeOnlineAccountsList,
} from './lib/formatters';
import {
  addExpense,
  batchImportExpenses,
  deleteExpense,
  saveMonthlyBudget,
  subscribeMonthlyBudget,
  subscribeUserExpenses,
  updateExpense,
  updateUserPreferences,
  type TransactionInput,
} from './services/expenseService';
import type { ExpenseRecord, LedgerProfile } from './types/expense';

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
    clearAuthError,
  } = useAuth();
  const { theme, setTheme } = useTheme();

  const [ledgerProfile, setLedgerProfile] = useState<LedgerProfile>('student');
  const [usesMultipleOnlineAccounts, setUsesMultipleOnlineAccounts] = useState<
    boolean | undefined
  >(undefined);
  const [onlineAccounts, setOnlineAccounts] = useState<string[]>([]);

  const [selectedMonth, setSelectedMonth] = useState<string>(
    getCurrentMonthKey,
  );
  const [allTransactions, setAllTransactions] = useState<ExpenseRecord[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState<boolean>(true);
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
      setBudgetAmount(null);
      setAlertThresholdPct(80);
      return;
    }

    const unsubscribe = subscribeMonthlyBudget(
      user.uid,
      selectedMonth,
      (budget) => {
        setBudgetAmount(budget ? budget.amount : null);
        setAlertThresholdPct(budget?.alertThresholdPct ?? 80);
      },
      (err) => {
        setDataError(err.message);
      },
    );

    return () => unsubscribe();
  }, [user, profileReady, selectedMonth]);

  const monthTransactions = useMemo(
    () => allTransactions.filter((item) => item.monthKey === selectedMonth),
    [allTransactions, selectedMonth],
  );

  const metrics = useMemo(() => {
    let totalExpenses = 0;
    let totalIncome = 0;
    let cashExpenses = 0;
    let cashIncome = 0;
    let onlineExpenses = 0;
    let onlineIncome = 0;
    let unspecifiedCount = 0;
    const accountBalances = new Map<string, number>();

    for (const item of monthTransactions) {
      if (item.type === 'income') {
        totalIncome += item.amount;
        if (item.paymentMethod === 'Cash') cashIncome += item.amount;
        else if (item.paymentMethod === 'Online') onlineIncome += item.amount;
        else unspecifiedCount += 1;
      } else {
        totalExpenses += item.amount;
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
  }, [monthTransactions]);

  // Fire optional browser Notification when crossing budget alert threshold
  useEffect(() => {
    if (!deviceAlertsEnabled || !budgetAmount || budgetAmount <= 0) return;
    if (
      typeof Notification === 'undefined' ||
      Notification.permission !== 'granted'
    ) {
      return;
    }

    const pctUsed = Math.round((metrics.totalExpenses / budgetAmount) * 100);
    const level =
      metrics.totalExpenses >= budgetAmount
        ? 'exceeded'
        : pctUsed >= alertThresholdPct
          ? 'warning'
          : null;

    if (!level) return;
    const key = `${selectedMonth}:${level}`;
    if (lastNotifiedRef.current === key) return;
    lastNotifiedRef.current = key;

    const title =
      level === 'exceeded'
        ? 'Personal Ledger: Budget Exceeded'
        : `Personal Ledger: ${pctUsed}% of Budget Used`;
    const body =
      level === 'exceeded'
        ? `Spent ${formatINR(metrics.totalExpenses)} of your ${formatINR(budgetAmount)} monthly cap.`
        : `Spent ${formatINR(metrics.totalExpenses)} of ${formatINR(budgetAmount)} (${formatINR(budgetAmount - metrics.totalExpenses)} remaining).`;

    try {
      new Notification(title, { body });
    } catch {
      // Ignore notification construction errors in restricted contexts
    }
  }, [
    deviceAlertsEnabled,
    budgetAmount,
    alertThresholdPct,
    metrics.totalExpenses,
    selectedMonth,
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
      setOnlineAccounts(cleaned);
      if (!user) return;
      await updateUserPreferences(user.uid, {
        onlineAccounts: cleaned,
      });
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
    async (expenseId: string, input: TransactionInput) => {
      if (!user) return;
      await updateExpense(user.uid, expenseId, input);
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

  const handleSaveBudget = useCallback(
    async (amount: number | null, nextThreshold: number) => {
      if (!user) return;
      await saveMonthlyBudget(user.uid, selectedMonth, amount, nextThreshold);
      setDismissedAlerts((prev) => {
        const next = { ...prev };
        delete next[selectedMonth];
        return next;
      });
    },
    [user, selectedMonth],
  );

  const focusAddAmount = useCallback(() => {
    amountInputRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
    amountInputRef.current?.focus();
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
      <HeaderBar user={user} onSignOut={signOut} />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
        {dataError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border-2 border-[#9E3434] bg-[#FCEAEA] dark:bg-[#381E1E] p-4 text-sm font-medium text-[#7D2828] dark:text-[#F0B4B4]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="flex-1 break-words">{dataError}</p>
          </div>
        )}

        {budgetAmount !== null && budgetAmount > 0 && (
          <BudgetAlertBanner
            totalExpenses={metrics.totalExpenses}
            budgetAmount={budgetAmount}
            alertThresholdPct={alertThresholdPct}
            dismissedLevel={dismissedAlerts[selectedMonth] ?? null}
            onDismiss={(level) =>
              setDismissedAlerts((prev) => ({
                ...prev,
                [selectedMonth]: level,
              }))
            }
          />
        )}

        <MonthlyOverview
          ledgerProfile={ledgerProfile}
          onChangeProfile={handleChangeProfile}
          selectedMonth={selectedMonth}
          onChangeMonth={setSelectedMonth}
          totalExpenses={metrics.totalExpenses}
          totalIncome={metrics.totalIncome}
          netBalance={metrics.netBalance}
          cashBalance={metrics.cashBalance}
          cashIncome={metrics.cashIncome}
          cashExpenses={metrics.cashExpenses}
          onlineBalance={metrics.onlineBalance}
          onlineIncome={metrics.onlineIncome}
          onlineExpenses={metrics.onlineExpenses}
          onlineAccountBreakdown={metrics.onlineAccountBreakdown}
          unspecifiedCount={metrics.unspecifiedCount}
          transactionCount={monthTransactions.length}
          budgetAmount={budgetAmount}
          alertThresholdPct={alertThresholdPct}
          deviceAlertsEnabled={deviceAlertsEnabled}
          onToggleDeviceAlerts={handleToggleDeviceAlerts}
          onSaveBudget={handleSaveBudget}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-6">
            <AddExpenseCard
              ledgerProfile={ledgerProfile}
              usesMultipleOnlineAccounts={usesMultipleOnlineAccounts}
              onlineAccounts={onlineAccounts}
              onSetUsesMultipleOnlineAccounts={
                handleSetUsesMultipleOnlineAccounts
              }
              onUpdateOnlineAccounts={handleUpdateOnlineAccounts}
              onAddTransaction={handleAddTransaction}
              amountInputRef={amountInputRef}
            />
            <SpendingSummary
              transactions={monthTransactions}
              totalExpenses={metrics.totalExpenses}
              totalIncome={metrics.totalIncome}
              cashExpenses={metrics.cashExpenses}
              onlineExpenses={metrics.onlineExpenses}
              cashIncome={metrics.cashIncome}
              onlineIncome={metrics.onlineIncome}
              loading={transactionsLoading}
            />
          </div>

          <div className="lg:col-span-7">
            <ExpenseHistory
              selectedMonth={selectedMonth}
              transactions={monthTransactions}
              onlineAccounts={onlineAccounts}
              loading={transactionsLoading}
              onUpdateTransaction={handleUpdateTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onImportTransactions={handleImportTransactions}
              onFocusAddForm={focusAddAmount}
            />
          </div>
        </div>
      </main>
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
