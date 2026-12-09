import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Handshake,
  Plus,
  Smartphone,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useTheme } from '../context/ThemeContext';
import {
  DATE_REGEX,
  findPotentialDuplicateTransactions,
  formatDisplayDate,
  formatINR,
  getTodayLocalDate,
  MAX_SETTLEMENT_ACCOUNTS,
  MAX_SETTLEMENT_ACCOUNT_LENGTH,
  MAX_VENDOR_LENGTH,
  sanitizeAmount,
  sanitizeOnlineAccount,
  sanitizeSettlementAccount,
  sanitizeVendor,
} from '../lib/formatters';
import type { TransactionInput } from '../services/expenseService';
import {
  getEffectiveEntryKind,
  LEDGER_PROFILE_META,
  PAYMENT_METHODS,
  type EntryKind,
  type ExpenseRecord,
  type LedgerProfile,
  type WalletPaymentMethod,
} from '../types/expense';

interface ContriSettlementsCardProps {
  ledgerProfile: LedgerProfile;
  allModeTransactions: ExpenseRecord[];
  settlementAccounts: string[];
  onlineAccounts: string[];
  expenseCategories: string[];
  onUpdateSettlementAccounts: (accounts: string[]) => Promise<void>;
  onAddTransaction: (input: TransactionInput) => Promise<void>;
  onDeleteTransaction: (expenseId: string) => Promise<void>;
}

interface SettlementAccountSummary {
  account: string;
  netBalance: number; // > 0 => they owe you; < 0 => you owe them
  entries: ExpenseRecord[];
  isSaved: boolean;
}

const KIND_BADGE: Record<EntryKind, string> = {
  standard: 'Standard',
  contri_they_paid: 'They paid for you',
  contri_i_paid: 'You paid for them',
  settlement_paid: 'You settled up',
  settlement_received: 'They paid you back',
  account_transfer: 'Account transfer',
};

export function ContriSettlementsCard({
  ledgerProfile,
  allModeTransactions,
  settlementAccounts,
  onlineAccounts,
  expenseCategories,
  onUpdateSettlementAccounts,
  onAddTransaction,
  onDeleteTransaction,
}: ContriSettlementsCardProps) {
  const { theme } = useTheme();
  const profileMeta = LEDGER_PROFILE_META[ledgerProfile];

  const [newAccountInput, setNewAccountInput] = useState('');
  const [showAddAccountBox, setShowAddAccountBox] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);

  const [expandedAccount, setExpandedAccount] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Contri Log Modal
  const [showContriModal, setShowContriModal] = useState(false);
  const [contriDirection, setContriDirection] = useState<
    'they_paid' | 'i_paid'
  >('they_paid');
  const [contriParty, setContriParty] = useState('');
  const [contriCategory, setContriCategory] = useState<string>(
    expenseCategories[0] ?? 'Food',
  );
  const [contriPaymentMethod, setContriPaymentMethod] =
    useState<WalletPaymentMethod>('Online');
  const [contriOnlineAccount, setContriOnlineAccount] = useState<string>(
    onlineAccounts[0] ?? '',
  );
  const [contriDate, setContriDate] = useState<string>(getTodayLocalDate);
  const [contriNote, setContriNote] = useState('');
  const [contriAmount, setContriAmount] = useState('');
  const [contriSaving, setContriSaving] = useState(false);
  const [contriModalError, setContriModalError] = useState<string | null>(null);
  const [pendingContriDup, setPendingContriDup] = useState<{
    matches: ExpenseRecord[];
    input: TransactionInput;
    cleanParty: string;
  } | null>(null);

  // Settle Up Modal
  const [settlingAccount, setSettlingAccount] =
    useState<SettlementAccountSummary | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] =
    useState<WalletPaymentMethod>('Online');
  const [settleOnlineAccount, setSettleOnlineAccount] = useState<string>(
    onlineAccounts[0] ?? '',
  );
  const [settleDate, setSettleDate] = useState<string>(getTodayLocalDate);
  const [settleNote, setSettleNote] = useState('');
  const [settleSaving, setSettleSaving] = useState(false);
  const [settleError, setSettleError] = useState<string | null>(null);
  const [pendingSettleDup, setPendingSettleDup] = useState<{
    matches: ExpenseRecord[];
    input: TransactionInput;
    theyOweMe: boolean;
    accountName: string;
  } | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const accountSummaries = useMemo<SettlementAccountSummary[]>(() => {
    const map = new Map<
      string,
      {
        displayName: string;
        netBalance: number;
        entries: ExpenseRecord[];
        isSaved: boolean;
      }
    >();

    for (const saved of settlementAccounts) {
      const clean = sanitizeSettlementAccount(saved);
      if (!clean) continue;
      map.set(clean.toLowerCase(), {
        displayName: clean,
        netBalance: 0,
        entries: [],
        isSaved: true,
      });
    }

    for (const item of allModeTransactions) {
      const kind = getEffectiveEntryKind(item);
      if (kind === 'standard' || kind === 'account_transfer') continue;
      const party = sanitizeSettlementAccount(item.settlementAccount);
      if (!party) continue;

      const key = party.toLowerCase();
      const bucket = map.get(key) ?? {
        displayName: party,
        netBalance: 0,
        entries: [],
        isSaved: false,
      };

      if (kind === 'contri_i_paid' || kind === 'settlement_paid') {
        bucket.netBalance += item.amount;
      } else if (kind === 'contri_they_paid' || kind === 'settlement_received') {
        bucket.netBalance -= item.amount;
      }
      bucket.entries.push(item);
      map.set(key, bucket);
    }

    const list: SettlementAccountSummary[] = Array.from(map.values()).map(
      (b) => ({
        account: b.displayName,
        netBalance: Math.round(b.netBalance * 100) / 100,
        entries: b.entries.slice().sort((a, b2) => b2.date.localeCompare(a.date)),
        isSaved: b.isSaved,
      }),
    );

    list.sort((a, b) => {
      const aOpen = Math.abs(a.netBalance) > 0.005 ? 1 : 0;
      const bOpen = Math.abs(b.netBalance) > 0.005 ? 1 : 0;
      if (aOpen !== bOpen) return bOpen - aOpen;
      return Math.abs(b.netBalance) - Math.abs(a.netBalance);
    });

    return list;
  }, [allModeTransactions, settlementAccounts]);

  const totals = useMemo(() => {
    let toGetBack = 0;
    let toPay = 0;
    let openCount = 0;
    for (const item of accountSummaries) {
      if (item.netBalance > 0.005) {
        toGetBack += item.netBalance;
        openCount += 1;
      } else if (item.netBalance < -0.005) {
        toPay += Math.abs(item.netBalance);
        openCount += 1;
      }
    }
    return {
      toGetBack: Math.round(toGetBack * 100) / 100,
      toPay: Math.round(toPay * 100) / 100,
      net: Math.round((toGetBack - toPay) * 100) / 100,
      openCount,
    };
  }, [accountSummaries]);

  const knownPartyNames = useMemo(
    () => accountSummaries.map((s) => s.account),
    [accountSummaries],
  );

  const ensureSettlementAccountSaved = async (name: string) => {
    const clean = sanitizeSettlementAccount(name);
    if (!clean) return;
    if (
      settlementAccounts.some((s) => s.toLowerCase() === clean.toLowerCase())
    ) {
      return;
    }
    if (settlementAccounts.length >= MAX_SETTLEMENT_ACCOUNTS) return;
    await onUpdateSettlementAccounts([...settlementAccounts, clean]);
  };

  const handleAddSettlementAccount = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const clean = sanitizeSettlementAccount(newAccountInput);
    if (!clean) {
      setErrorMsg('Enter a person, group, or settlement account name.');
      return;
    }
    if (
      settlementAccounts.some((s) => s.toLowerCase() === clean.toLowerCase())
    ) {
      setNewAccountInput('');
      setShowAddAccountBox(false);
      return;
    }
    if (settlementAccounts.length >= MAX_SETTLEMENT_ACCOUNTS) {
      setErrorMsg(
        `You can save up to ${MAX_SETTLEMENT_ACCOUNTS} settlement accounts.`,
      );
      return;
    }
    setAccountBusy(true);
    try {
      await onUpdateSettlementAccounts([...settlementAccounts, clean]);
      setNewAccountInput('');
      setShowAddAccountBox(false);
      setStatusNotice(`Added settlement account "${clean}".`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to add settlement account.',
      );
    } finally {
      setAccountBusy(false);
    }
  };

  const handleRemoveSavedAccount = async (name: string) => {
    setAccountBusy(true);
    setErrorMsg(null);
    try {
      await onUpdateSettlementAccounts(
        settlementAccounts.filter((a) => a.toLowerCase() !== name.toLowerCase()),
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to remove settlement account.',
      );
    } finally {
      setAccountBusy(false);
    }
  };

  const openContriModal = (presetParty?: string) => {
    setContriDirection('they_paid');
    setContriParty(presetParty ?? knownPartyNames[0] ?? '');
    setContriCategory(expenseCategories[0] ?? 'Food');
    setContriPaymentMethod('Online');
    setContriOnlineAccount(onlineAccounts[0] ?? '');
    setContriDate(getTodayLocalDate());
    setContriNote('');
    setContriAmount('');
    setContriModalError(null);
    setPendingContriDup(null);
    setShowContriModal(true);
  };

  const executeContriSave = async (
    input: TransactionInput,
    cleanParty: string,
  ) => {
    setContriSaving(true);
    setContriModalError(null);
    try {
      await ensureSettlementAccountSaved(cleanParty);
      await onAddTransaction(input);
      setStatusNotice(
        input.entryKind === 'contri_they_paid'
          ? `Recorded ${formatINR(input.amount)} paid by ${cleanParty} on your behalf.`
          : `Recorded ${formatINR(input.amount)} paid for ${cleanParty}.`,
      );
      setPendingContriDup(null);
      setShowContriModal(false);
    } catch (err) {
      setContriModalError(
        err instanceof Error ? err.message : 'Unable to save Contri entry.',
      );
    } finally {
      setContriSaving(false);
    }
  };

  const handleContriSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setContriModalError(null);
    setPendingContriDup(null);

    const cleanParty = sanitizeSettlementAccount(contriParty);
    if (!cleanParty) {
      setContriModalError(
        'Enter the person or settlement account name (e.g. Rahul, Flatmates).',
      );
      return;
    }
    if (!DATE_REGEX.test(contriDate)) {
      setContriModalError('Please choose a valid date.');
      return;
    }
    const parsedAmt = sanitizeAmount(contriAmount);
    if (parsedAmt === null) {
      setContriModalError('Enter an amount greater than ₹0.');
      return;
    }

    const input: TransactionInput =
      contriDirection === 'they_paid'
        ? {
            ledgerProfile,
            type: 'expense',
            entryKind: 'contri_they_paid',
            settlementAccount: cleanParty,
            paymentMethod: 'Contri',
            date: contriDate,
            category: contriCategory || 'Food',
            vendor: sanitizeVendor(contriNote),
            amount: parsedAmt,
          }
        : {
            ledgerProfile,
            type: 'expense',
            entryKind: 'contri_i_paid',
            settlementAccount: cleanParty,
            paymentMethod: contriPaymentMethod,
            onlineAccount: sanitizeOnlineAccount(
              contriPaymentMethod,
              contriOnlineAccount,
            ),
            date: contriDate,
            category: 'Contri & Settlement',
            vendor: sanitizeVendor(contriNote),
            amount: parsedAmt,
          };

    const matches = findPotentialDuplicateTransactions(allModeTransactions, {
      date: input.date,
      type: input.type,
      amount: input.amount,
      ledgerProfile,
      entryKind: input.entryKind,
    });

    if (matches.length > 0) {
      setPendingContriDup({ matches, input, cleanParty });
      return;
    }

    await executeContriSave(input, cleanParty);
  };

  const openSettleModal = (summary: SettlementAccountSummary) => {
    setSettlingAccount(summary);
    setSettleAmount(String(Math.abs(summary.netBalance)));
    setSettleMethod('Online');
    setSettleOnlineAccount(onlineAccounts[0] ?? '');
    setSettleDate(getTodayLocalDate());
    setSettleNote('');
    setSettleError(null);
    setPendingSettleDup(null);
  };

  const executeSettleSave = async (
    input: TransactionInput,
    theyOweMe: boolean,
    accountName: string,
  ) => {
    setSettleSaving(true);
    setSettleError(null);
    try {
      await onAddTransaction(input);
      setStatusNotice(
        theyOweMe
          ? `Recorded ${formatINR(input.amount)} received from ${accountName}.`
          : `Recorded ${formatINR(input.amount)} paid to ${accountName}.`,
      );
      setPendingSettleDup(null);
      setSettlingAccount(null);
    } catch (err) {
      setSettleError(
        err instanceof Error ? err.message : 'Unable to record settlement.',
      );
    } finally {
      setSettleSaving(false);
    }
  };

  const handleSettleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!settlingAccount) return;
    setSettleError(null);
    setPendingSettleDup(null);

    if (!DATE_REGEX.test(settleDate)) {
      setSettleError('Please choose a valid date.');
      return;
    }
    const parsedAmt = sanitizeAmount(settleAmount);
    if (parsedAmt === null) {
      setSettleError('Enter a valid settlement amount.');
      return;
    }

    const theyOweMe = settlingAccount.netBalance > 0;
    const input: TransactionInput = {
      ledgerProfile,
      type: theyOweMe ? 'income' : 'expense',
      entryKind: theyOweMe ? 'settlement_received' : 'settlement_paid',
      settlementAccount: settlingAccount.account,
      paymentMethod: settleMethod,
      onlineAccount: sanitizeOnlineAccount(settleMethod, settleOnlineAccount),
      date: settleDate,
      category: 'Contri & Settlement',
      vendor: sanitizeVendor(settleNote) ?? 'Settlement',
      amount: parsedAmt,
    };

    const matches = findPotentialDuplicateTransactions(allModeTransactions, {
      date: input.date,
      type: input.type,
      amount: input.amount,
      ledgerProfile,
      entryKind: input.entryKind,
    });

    if (matches.length > 0) {
      setPendingSettleDup({
        matches,
        input,
        theyOweMe,
        accountName: settlingAccount.account,
      });
      return;
    }

    await executeSettleSave(input, theyOweMe, settlingAccount.account);
  };

  const handleDeleteEntry = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteTransaction(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      aria-label="Contri and settlement accounts"
      className="cartoon-card rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#232925] dark:text-[#EDEBE4]">
            Contri &amp; Settlement Accounts
          </h2>
          <p className="text-xs font-medium text-[#525B56] dark:text-[#9CA8A0]">
            {profileMeta.label} ledger · Payments made on your behalf &amp; vice versa
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddAccountBox((prev) => !prev)}
            className="cartoon-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFFBF2] dark:bg-[#161B19] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] px-3 py-1.5 text-xs font-bold text-[#232925] dark:text-[#EDEBE4] whitespace-nowrap"
          >
            <UserPlus className="h-3.5 w-3.5 text-[#2C5E8A] dark:text-[#76B0E0]" aria-hidden="true" />
            <span>Add Settlement Acc</span>
          </button>

          <button
            type="button"
            onClick={() => openContriModal()}
            className="cartoon-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1E6B4B] hover:bg-[#165239] dark:bg-[#2E7D5B] dark:hover:bg-[#38946D] px-3.5 py-1.5 text-xs font-bold text-[#FFFDF9] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Log Contri</span>
          </button>
        </div>
      </div>

      {/* Add Settlement Account Inline Bar */}
      {showAddAccountBox && (
        <form
          onSubmit={(e) => void handleAddSettlementAccount(e)}
          className="rounded-2xl border-2 border-dashed border-[#C7BDA9] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] p-3.5 flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            maxLength={MAX_SETTLEMENT_ACCOUNT_LENGTH}
            value={newAccountInput}
            onChange={(e) => setNewAccountInput(e.target.value)}
            placeholder="e.g. Rahul, Flatmates, Client Advance, Dad"
            aria-label="New settlement account name"
            autoFocus
            className="flex-1 min-w-[200px] min-h-[40px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#141917] px-3 py-1.5 text-sm text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
          />
          <button
            type="submit"
            disabled={accountBusy || !newAccountInput.trim()}
            className="cartoon-btn min-h-[40px] rounded-xl bg-[#1E6B4B] hover:bg-[#165239] disabled:opacity-50 px-4 py-1.5 text-xs font-bold text-[#FFFDF9]"
          >
            {accountBusy ? 'Saving...' : 'Save Account'}
          </button>
          <button
            type="button"
            onClick={() => setShowAddAccountBox(false)}
            className="min-h-[40px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-3 py-1.5 text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
          >
            Cancel
          </button>
        </form>
      )}

      {statusNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[#1E6B4B] bg-[#E7F7EE] dark:bg-[#192D23] px-4 py-2.5 text-xs font-semibold text-[#1E6B4B] dark:text-[#B7E4C7]"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            aria-label="Dismiss notice"
            className="p-1 hover:opacity-75"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border-2 border-[#9E3434] bg-[#FCEAEA] dark:bg-[#381E1E] px-4 py-2.5 text-xs font-medium text-[#7D2828] dark:text-[#F0B4B4]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Single Final Balanced Position Card */}
      <div
        className={`rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] p-4 sm:p-5 ${
          totals.net < -0.005
            ? 'bg-[#FCEAEA] dark:bg-[#381E1E]'
            : totals.net > 0.005
              ? 'bg-[#E7F7EE] dark:bg-[#192D23]'
              : 'bg-[#EAF2FF] dark:bg-[#1B2533]'
        }`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p
              className={`text-xs font-bold ${
                totals.net < -0.005
                  ? 'text-[#9E3434] dark:text-[#EE9B9B]'
                  : totals.net > 0.005
                    ? 'text-[#1E6B4B] dark:text-[#74C69D]'
                    : 'text-[#2C5E8A] dark:text-[#8CBFE8]'
              }`}
            >
              {totals.net < -0.005
                ? 'Final Balance to Pay (After Balancing)'
                : totals.net > 0.005
                  ? 'Final Balance to Receive (After Balancing)'
                  : 'Final Balanced Position'}
            </p>
            <p
              className={`mt-1 font-mono-num text-2xl sm:text-3xl font-bold ${
                totals.net < -0.005
                  ? 'text-[#C04444] dark:text-[#EE9B9B]'
                  : totals.net > 0.005
                    ? 'text-[#1E6B4B] dark:text-[#B7E4C7]'
                    : 'text-[#232925] dark:text-[#EDEBE4]'
              }`}
            >
              {Math.abs(totals.net) <= 0.005
                ? 'All Settled · ₹0'
                : formatINR(Math.abs(totals.net))}
            </p>
          </div>
          <span className="text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
            {totals.openCount} open settlement{' '}
            {totals.openCount === 1 ? 'account' : 'accounts'}
          </span>
        </div>
        {(totals.toGetBack > 0.005 || totals.toPay > 0.005) && (
          <p className="mt-1.5 text-xs font-medium text-[#525B56] dark:text-[#B4BEB7] tabular-nums">
            {totals.toGetBack > 0.005 && totals.toPay > 0.005
              ? `Balanced ${formatINR(totals.toGetBack)} receivable against ${formatINR(totals.toPay)} payable`
              : totals.net > 0.005
                ? 'Net amount others owe you across all accounts'
                : 'Net amount you owe others across all accounts'}
          </p>
        )}
      </div>

      {/* Settlement Accounts List */}
      {accountSummaries.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] px-5 py-8 text-center space-y-2">
          <ArrowLeftRight
            className="mx-auto h-6 w-6 text-[#6D4C9E] dark:text-[#B197DC]"
            aria-hidden="true"
          />
          <p className="text-sm font-bold text-[#232925] dark:text-[#EDEBE4]">
            No Contri or Settlement accounts yet
          </p>
          <p className="mx-auto max-w-md text-xs text-[#525B56] dark:text-[#9CA8A0]">
            Did a friend pay for your meal, or did you pay for someone else?
            Add a settlement account and keep track until you settle up.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => openContriModal()}
              className="cartoon-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1E6B4B] hover:bg-[#165239] px-4 py-1.5 text-xs font-bold text-[#FFFDF9]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Record First Contri</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {accountSummaries.map((item) => {
            const theyOwe = item.netBalance > 0.005;
            const iOwe = item.netBalance < -0.005;
            const settled = !theyOwe && !iOwe;
            const expanded = expandedAccount === item.account;

            return (
              <div
                key={item.account}
                className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-[#232925] dark:text-[#EDEBE4] truncate">
                        {item.account}
                      </h3>
                      <span className="text-[11px] font-medium text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
                        {item.entries.length}{' '}
                        {item.entries.length === 1 ? 'entry' : 'entries'}
                      </span>
                    </div>
                    <p
                      className={`mt-0.5 text-sm font-bold tabular-nums ${
                        theyOwe
                          ? 'text-[#1E6B4B] dark:text-[#8EE0B4]'
                          : iOwe
                            ? 'text-[#C04444] dark:text-[#EE9B9B]'
                            : 'text-[#525B56] dark:text-[#9CA8A0]'
                      }`}
                    >
                      {theyOwe
                        ? `Owes you ${formatINR(item.netBalance)}`
                        : iOwe
                          ? `You owe ${formatINR(Math.abs(item.netBalance))}`
                          : 'All settled · ₹0'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!settled && (
                      <button
                        type="button"
                        onClick={() => openSettleModal(item)}
                        className="cartoon-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#E7F7EE] dark:bg-[#1B3529] hover:bg-[#D5F0E1] px-3 py-1 text-xs font-bold text-[#1E6B4B] dark:text-[#8EE0B4] whitespace-nowrap"
                      >
                        <Handshake className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Settle Up</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openContriModal(item.account)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] hover:bg-[#FFF3D6] dark:hover:bg-[#222B27] px-3 py-1 text-xs font-bold text-[#232925] dark:text-[#EDEBE4] whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Contri</span>
                    </button>

                    {item.entries.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedAccount(expanded ? null : item.account)
                        }
                        aria-expanded={expanded}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-2.5 py-1 text-xs font-semibold text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#222B27]"
                      >
                        <span>History</span>
                        {expanded ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    )}

                    {item.isSaved && item.entries.length === 0 && (
                      <button
                        type="button"
                        disabled={accountBusy}
                        onClick={() => void handleRemoveSavedAccount(item.account)}
                        aria-label={`Remove ${item.account}`}
                        className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[#9E3434] dark:text-[#EE9B9B] hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {expanded && item.entries.length > 0 && (
                  <div className="pt-2 border-t border-[#E6DFD3] dark:border-[#2A342F] space-y-2">
                    {item.entries.map((entry) => {
                      const kind = getEffectiveEntryKind(entry);
                      const positiveImpact =
                        kind === 'contri_i_paid' || kind === 'settlement_paid';
                      return (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-3 rounded-xl bg-[#FFFDF9] dark:bg-[#1C2220] border border-[#DFD7C8] dark:border-[#2F3A35] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-[#232925] dark:text-[#EDEBE4] truncate">
                              {KIND_BADGE[kind]}
                              {entry.vendor ? ` · ${entry.vendor}` : ''}
                              {kind === 'contri_they_paid'
                                ? ` · ${entry.category}`
                                : ''}
                            </p>
                            <p className="text-[11px] text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
                              {formatDisplayDate(entry.date)} ·{' '}
                              {entry.paymentMethod}
                              {entry.onlineAccount
                                ? ` (${entry.onlineAccount})`
                                : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-mono-num font-bold ${
                                positiveImpact
                                  ? 'text-[#1E6B4B] dark:text-[#8EE0B4]'
                                  : 'text-[#C04444] dark:text-[#EE9B9B]'
                              }`}
                            >
                              {positiveImpact ? '+' : '-'}
                              {formatINR(entry.amount)}
                            </span>
                            <button
                              type="button"
                              disabled={deletingId === entry.id}
                              onClick={() => void handleDeleteEntry(entry.id)}
                              aria-label="Delete Contri entry"
                              className="p-1 text-[#525B56] hover:text-[#9E3434] dark:text-[#9CA8A0] dark:hover:text-[#EE9B9B]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Log Contri Modal */}
      {showContriModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="contri-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
        >
          <div className="cartoon-card w-full max-w-md rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3
                id="contri-modal-title"
                className="font-display text-lg font-bold text-[#232925] dark:text-[#EDEBE4]"
              >
                Log Contri / Split
              </h3>
              <button
                type="button"
                onClick={() => setShowContriModal(false)}
                aria-label="Close Contri modal"
                className="p-1.5 rounded-xl text-[#525B56] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleContriSubmit(e)} className="space-y-3.5">
              {/* Direction */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setContriDirection('they_paid')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 px-2.5 py-2 text-xs font-bold transition-colors ${
                    contriDirection === 'they_paid'
                      ? 'border-[#232925] dark:border-[#74C69D] bg-[#FFF3D6] text-[#6E4B1F] dark:bg-[#2B2518] dark:text-[#F6C85F]'
                      : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] text-[#525B56] dark:text-[#9CA8A0]'
                  }`}
                >
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Paid by someone</span>
                </button>
                <button
                  type="button"
                  onClick={() => setContriDirection('i_paid')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 px-2.5 py-2 text-xs font-bold transition-colors ${
                    contriDirection === 'i_paid'
                      ? 'border-[#232925] dark:border-[#74C69D] bg-[#E7F7EE] text-[#1E6B4B] dark:bg-[#1B3529] dark:text-[#8EE0B4]'
                      : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] text-[#525B56] dark:text-[#9CA8A0]'
                  }`}
                >
                  <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>I paid for them</span>
                </button>
              </div>

              {/* Settlement Account / Person */}
              <div>
                <label
                  htmlFor="contri-party-input"
                  className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                >
                  {contriDirection === 'they_paid'
                    ? 'Who paid on your behalf? (Settlement Acc)'
                    : 'Who did you pay for? (Settlement Acc)'}
                </label>
                <input
                  id="contri-party-input"
                  type="text"
                  maxLength={MAX_SETTLEMENT_ACCOUNT_LENGTH}
                  value={contriParty}
                  onChange={(e) => setContriParty(e.target.value)}
                  placeholder="e.g. Rahul, Flatmates, Client"
                  required
                  className="mt-1 w-full min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-sm font-semibold text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                />
                {knownPartyNames.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {knownPartyNames.slice(0, 6).map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setContriParty(name)}
                        className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${
                          contriParty.trim().toLowerCase() === name.toLowerCase()
                            ? 'border-[#232925] bg-[#E7F7EE] text-[#1E6B4B] dark:border-[#74C69D] dark:bg-[#1B3529] dark:text-[#8EE0B4]'
                            : 'border-[#DFD7C8] dark:border-[#2F3A35] text-[#525B56] dark:text-[#9CA8A0]'
                        }`}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {contriDirection === 'they_paid' ? (
                <div>
                  <label
                    htmlFor="contri-expense-cat"
                    className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                  >
                    What was it spent on? (Category)
                  </label>
                  <select
                    id="contri-expense-cat"
                    value={contriCategory}
                    onChange={(e) => setContriCategory(e.target.value)}
                    className="mt-1 w-full min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-sm font-semibold text-[#232925] dark:text-[#EDEBE4]"
                  >
                    {expenseCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-[#525B56] dark:text-[#9CA8A0]">
                    Tracked in your {contriCategory} expenses without deducting Cash or Online.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                    How did you pay?
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {PAYMENT_METHODS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setContriPaymentMethod(m)}
                        className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border-2 text-xs font-bold ${
                          contriPaymentMethod === m
                            ? 'border-[#232925] dark:border-[#74C69D] bg-[#E7F7EE] text-[#1E6B4B] dark:bg-[#1B3529] dark:text-[#8EE0B4]'
                            : 'border-[#DFD7C8] dark:border-[#2F3A35] text-[#525B56] dark:text-[#9CA8A0]'
                        }`}
                      >
                        {m === 'Cash' ? (
                          <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{m}</span>
                      </button>
                    ))}
                  </div>
                  {contriPaymentMethod === 'Online' && onlineAccounts.length > 0 && (
                    <select
                      aria-label="Online account used"
                      value={contriOnlineAccount}
                      onChange={(e) => setContriOnlineAccount(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-xs font-semibold text-[#232925] dark:text-[#EDEBE4]"
                    >
                      <option value="">Default Online Account</option>
                      {onlineAccounts.map((acc) => (
                        <option key={acc} value={acc}>
                          {acc}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="contri-date"
                    className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                  >
                    Date
                  </label>
                  <input
                    id="contri-date"
                    type="date"
                    value={contriDate}
                    onChange={(e) => setContriDate(e.target.value)}
                    required
                    style={{ colorScheme: theme }}
                    className="mt-1 w-full min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-xs font-semibold text-[#232925] dark:text-[#EDEBE4] tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="contri-amount"
                    className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                  >
                    Amount (₹)
                  </label>
                  <input
                    id="contri-amount"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.01"
                    max="10000000"
                    value={contriAmount}
                    onChange={(e) => setContriAmount(e.target.value)}
                    placeholder="0"
                    required
                    className="mt-1 w-full min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 font-mono-num text-sm font-bold text-[#232925] dark:text-[#EDEBE4]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="contri-note"
                  className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                >
                  Note / Vendor (optional)
                </label>
                <input
                  id="contri-note"
                  type="text"
                  maxLength={MAX_VENDOR_LENGTH}
                  value={contriNote}
                  onChange={(e) => setContriNote(e.target.value)}
                  placeholder="e.g. Dinner split, Cab fare, Movie tickets"
                  className="mt-1 w-full min-h-[40px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-xs text-[#232925] dark:text-[#EDEBE4]"
                />
              </div>

              {pendingContriDup && (
                <div
                  role="alert"
                  className="rounded-2xl border-2 border-[#D9822B] bg-[#FFF4E0] dark:bg-[#332412] p-3.5 space-y-2 text-xs text-[#6E4B1F] dark:text-[#F6C85F]"
                >
                  <p className="font-bold">Possible duplicate Contri entry</p>
                  <p>
                    {pendingContriDup.matches.length} matching{' '}
                    {formatINR(pendingContriDup.input.amount)} entry already
                    recorded on {formatDisplayDate(pendingContriDup.input.date)}.
                    Please check before adding twice.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={contriSaving}
                      onClick={() => setPendingContriDup(null)}
                      className="min-h-[34px] rounded-lg border border-[#DFD7C8] dark:border-[#5C4426] bg-[#FFFDF9] dark:bg-[#1C160E] px-3 py-1 font-bold text-[#232925] dark:text-[#EDEBE4]"
                    >
                      Check &amp; Cancel
                    </button>
                    <button
                      type="button"
                      disabled={contriSaving}
                      onClick={() =>
                        void executeContriSave(
                          pendingContriDup.input,
                          pendingContriDup.cleanParty,
                        )
                      }
                      className="min-h-[34px] rounded-lg bg-[#D9822B] hover:bg-[#B86A1E] px-3 py-1 font-bold text-white"
                    >
                      Enter Anyway
                    </button>
                  </div>
                </div>
              )}

              {contriModalError && (
                <p role="alert" className="text-xs font-medium text-[#9E3434] dark:text-[#EE9B9B]">
                  {contriModalError}
                </p>
              )}

              <button
                type="submit"
                disabled={contriSaving}
                className="cartoon-btn w-full min-h-[46px] rounded-2xl bg-[#1E6B4B] hover:bg-[#165239] disabled:opacity-60 px-4 py-2.5 text-sm font-bold text-[#FFFDF9]"
              >
                {contriSaving ? 'Saving...' : 'Save Contri Entry'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Settle Up Modal */}
      {settlingAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="settle-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
        >
          <div className="cartoon-card w-full max-w-md rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3
                  id="settle-modal-title"
                  className="font-display text-lg font-bold text-[#232925] dark:text-[#EDEBE4]"
                >
                  Settle with {settlingAccount.account}
                </h3>
                <p className="text-xs font-medium text-[#525B56] dark:text-[#9CA8A0]">
                  {settlingAccount.netBalance > 0
                    ? `${settlingAccount.account} owes you ${formatINR(settlingAccount.netBalance)}`
                    : `You owe ${settlingAccount.account} ${formatINR(Math.abs(settlingAccount.netBalance))}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettlingAccount(null)}
                aria-label="Close settle modal"
                className="p-1.5 rounded-xl text-[#525B56] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSettleSubmit(e)} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="settle-amount"
                    className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                  >
                    Amount (₹)
                  </label>
                  <input
                    id="settle-amount"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.01"
                    max="10000000"
                    value={settleAmount}
                    onChange={(e) => setSettleAmount(e.target.value)}
                    required
                    className="mt-1 w-full min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 font-mono-num text-sm font-bold text-[#232925] dark:text-[#EDEBE4]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="settle-date"
                    className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                  >
                    Date
                  </label>
                  <input
                    id="settle-date"
                    type="date"
                    value={settleDate}
                    onChange={(e) => setSettleDate(e.target.value)}
                    required
                    style={{ colorScheme: theme }}
                    className="mt-1 w-full min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-xs font-semibold text-[#232925] dark:text-[#EDEBE4] tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                  {settlingAccount.netBalance > 0
                    ? 'Received via'
                    : 'Paid via'}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {PAYMENT_METHODS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSettleMethod(m)}
                      className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border-2 text-xs font-bold ${
                        settleMethod === m
                          ? 'border-[#232925] dark:border-[#74C69D] bg-[#E7F7EE] text-[#1E6B4B] dark:bg-[#1B3529] dark:text-[#8EE0B4]'
                          : 'border-[#DFD7C8] dark:border-[#2F3A35] text-[#525B56] dark:text-[#9CA8A0]'
                      }`}
                    >
                      {m === 'Cash' ? (
                        <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{m}</span>
                    </button>
                  ))}
                </div>
                {settleMethod === 'Online' && onlineAccounts.length > 0 && (
                  <select
                    aria-label="Online account for settlement"
                    value={settleOnlineAccount}
                    onChange={(e) => setSettleOnlineAccount(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-xs font-semibold text-[#232925] dark:text-[#EDEBE4]"
                  >
                    <option value="">Default Online Account</option>
                    {onlineAccounts.map((acc) => (
                      <option key={acc} value={acc}>
                        {acc}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label
                  htmlFor="settle-note"
                  className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                >
                  Note (optional)
                </label>
                <input
                  id="settle-note"
                  type="text"
                  maxLength={MAX_VENDOR_LENGTH}
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  placeholder="e.g. GPay settled, Cash returned"
                  className="mt-1 w-full min-h-[40px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-xs text-[#232925] dark:text-[#EDEBE4]"
                />
              </div>

              {pendingSettleDup && (
                <div
                  role="alert"
                  className="rounded-2xl border-2 border-[#D9822B] bg-[#FFF4E0] dark:bg-[#332412] p-3.5 space-y-2 text-xs text-[#6E4B1F] dark:text-[#F6C85F]"
                >
                  <p className="font-bold">Possible duplicate settlement</p>
                  <p>
                    {pendingSettleDup.matches.length} matching{' '}
                    {formatINR(pendingSettleDup.input.amount)} settlement already
                    recorded on {formatDisplayDate(pendingSettleDup.input.date)}.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={settleSaving}
                      onClick={() => setPendingSettleDup(null)}
                      className="min-h-[34px] rounded-lg border border-[#DFD7C8] dark:border-[#5C4426] bg-[#FFFDF9] dark:bg-[#1C160E] px-3 py-1 font-bold text-[#232925] dark:text-[#EDEBE4]"
                    >
                      Check &amp; Cancel
                    </button>
                    <button
                      type="button"
                      disabled={settleSaving}
                      onClick={() =>
                        void executeSettleSave(
                          pendingSettleDup.input,
                          pendingSettleDup.theyOweMe,
                          pendingSettleDup.accountName,
                        )
                      }
                      className="min-h-[34px] rounded-lg bg-[#D9822B] hover:bg-[#B86A1E] px-3 py-1 font-bold text-white"
                    >
                      Enter Anyway
                    </button>
                  </div>
                </div>
              )}

              {settleError && (
                <p role="alert" className="text-xs font-medium text-[#9E3434] dark:text-[#EE9B9B]">
                  {settleError}
                </p>
              )}

              <button
                type="submit"
                disabled={settleSaving}
                className="cartoon-btn w-full min-h-[46px] rounded-2xl bg-[#1E6B4B] hover:bg-[#165239] disabled:opacity-60 px-4 py-2.5 text-sm font-bold text-[#FFFDF9]"
              >
                {settleSaving
                  ? 'Saving...'
                  : settlingAccount.netBalance > 0
                    ? 'Confirm Received'
                    : 'Confirm Paid'}
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
