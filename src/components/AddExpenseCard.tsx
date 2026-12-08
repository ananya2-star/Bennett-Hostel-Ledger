import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Landmark,
  Plus,
  Smartphone,
  X,
} from 'lucide-react';
import {
  useEffect,
  useState,
  type FormEvent,
  type RefObject,
} from 'react';
import { useTheme } from '../context/ThemeContext';
import {
  DATE_REGEX,
  formatDisplayDate,
  formatINR,
  getTodayLocalDate,
  MAX_CUSTOM_CATEGORY_LENGTH,
  MAX_ONLINE_ACCOUNTS,
  MAX_ONLINE_ACCOUNT_LENGTH,
  sanitizeAmount,
} from '../lib/formatters';
import type { TransactionInput } from '../services/expenseService';
import {
  CATEGORY_META,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  LEDGER_PROFILE_META,
  PAYMENT_METHODS,
  type LedgerProfile,
  type PaymentMethod,
  type TransactionCategory,
  type TransactionType,
} from '../types/expense';
import { CategoryIcon } from './CategoryIcon';

interface AddExpenseCardProps {
  ledgerProfile: LedgerProfile;
  usesMultipleOnlineAccounts?: boolean;
  onlineAccounts: string[];
  onSetUsesMultipleOnlineAccounts: (enabled: boolean) => Promise<void>;
  onUpdateOnlineAccounts: (accounts: string[]) => Promise<void>;
  onAddTransaction: (input: TransactionInput) => Promise<void>;
  amountInputRef?: RefObject<HTMLInputElement | null>;
}

const SUGGESTED_ACCOUNTS_BY_PROFILE: Record<LedgerProfile, string[]> = {
  student: ['Primary UPI', 'Savings Bank', 'Wallet'],
  professional: ['Salary Bank', 'UPI / Savings', 'Credit Card'],
  household: ['Joint Bank', 'Personal UPI', 'Home Card'],
  business: ['Business Current', 'Merchant UPI', 'Company Card'],
};

export function AddExpenseCard({
  ledgerProfile,
  usesMultipleOnlineAccounts,
  onlineAccounts,
  onSetUsesMultipleOnlineAccounts,
  onUpdateOnlineAccounts,
  onAddTransaction,
  amountInputRef,
}: AddExpenseCardProps) {
  const { theme } = useTheme();
  const profileMeta = LEDGER_PROFILE_META[ledgerProfile];

  const [txType, setTxType] = useState<TransactionType>('expense');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Online');
  const [selectedOnlineAccount, setSelectedOnlineAccount] = useState<string>('');
  const [showAddAccountInput, setShowAddAccountInput] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');
  const [accountSaving, setAccountSaving] = useState(false);

  const [date, setDate] = useState<string>(getTodayLocalDate);
  const [category, setCategory] = useState<TransactionCategory>(
    profileMeta.defaultExpenseCategory,
  );
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [customCategory, setCustomCategory] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Keep selected category aligned when switching Ledger Mode if current category isn't in profile defaults
  useEffect(() => {
    const allowed =
      txType === 'expense'
        ? profileMeta.expenseCategories
        : profileMeta.incomeCategories;
    if (!showAllCategories && !(allowed as readonly string[]).includes(category)) {
      setCategory(
        txType === 'expense'
          ? profileMeta.defaultExpenseCategory
          : profileMeta.defaultIncomeCategory,
      );
      setCustomCategory('');
    }
  }, [ledgerProfile, profileMeta, txType, showAllCategories, category]);

  // Keep selectedOnlineAccount valid against user's onlineAccounts list
  useEffect(() => {
    if (!usesMultipleOnlineAccounts || onlineAccounts.length === 0) {
      if (selectedOnlineAccount && !onlineAccounts.includes(selectedOnlineAccount)) {
        setSelectedOnlineAccount('');
      }
      return;
    }
    if (!selectedOnlineAccount || !onlineAccounts.includes(selectedOnlineAccount)) {
      setSelectedOnlineAccount(onlineAccounts[0]);
    }
  }, [usesMultipleOnlineAccounts, onlineAccounts, selectedOnlineAccount]);

  useEffect(() => {
    if (!successMsg) return;
    const timer = window.setTimeout(() => {
      setSuccessMsg(null);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [successMsg]);

  const handleTypeSwitch = (nextType: TransactionType) => {
    if (nextType === txType) return;
    setTxType(nextType);
    setCategory(
      nextType === 'expense'
        ? profileMeta.defaultExpenseCategory
        : profileMeta.defaultIncomeCategory,
    );
    setCustomCategory('');
    setError(null);
  };

  const handleAddOnlineAccount = async (nameToAdd: string) => {
    const cleaned = nameToAdd.trim().slice(0, MAX_ONLINE_ACCOUNT_LENGTH);
    if (!cleaned) return;
    const alreadyExists = onlineAccounts.some(
      (a) => a.toLowerCase() === cleaned.toLowerCase(),
    );
    if (alreadyExists) {
      setSelectedOnlineAccount(
        onlineAccounts.find((a) => a.toLowerCase() === cleaned.toLowerCase()) ??
          cleaned,
      );
      setNewAccountName('');
      setShowAddAccountInput(false);
      return;
    }
    if (onlineAccounts.length >= MAX_ONLINE_ACCOUNTS) {
      setError(`You can save up to ${MAX_ONLINE_ACCOUNTS} online accounts.`);
      return;
    }

    setAccountSaving(true);
    try {
      const next = [...onlineAccounts, cleaned];
      if (!usesMultipleOnlineAccounts) {
        await onSetUsesMultipleOnlineAccounts(true);
      }
      await onUpdateOnlineAccounts(next);
      setSelectedOnlineAccount(cleaned);
      setNewAccountName('');
      setShowAddAccountInput(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save online account.',
      );
    } finally {
      setAccountSaving(false);
    }
  };

  const handleRemoveOnlineAccount = async (accountToRemove: string) => {
    setAccountSaving(true);
    try {
      const next = onlineAccounts.filter((a) => a !== accountToRemove);
      await onUpdateOnlineAccounts(next);
      if (selectedOnlineAccount === accountToRemove) {
        setSelectedOnlineAccount(next[0] ?? '');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to remove online account.',
      );
    } finally {
      setAccountSaving(false);
    }
  };

  const categories: readonly TransactionCategory[] = showAllCategories
    ? txType === 'expense'
      ? EXPENSE_CATEGORIES
      : INCOME_CATEGORIES
    : txType === 'expense'
      ? profileMeta.expenseCategories
      : profileMeta.incomeCategories;

  const supportsCustom = category === 'Others' || category === 'Other Income';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!DATE_REGEX.test(date)) {
      setError('Please select a valid date.');
      return;
    }

    const parsedAmount = sanitizeAmount(amount);
    if (parsedAmount === null) {
      setError('Enter an amount greater than ₹0 (up to ₹1,00,00,000).');
      return;
    }

    const trimmedCustom = customCategory.trim();
    const chosenAccount =
      paymentMethod === 'Online' &&
      usesMultipleOnlineAccounts &&
      selectedOnlineAccount
        ? selectedOnlineAccount
        : undefined;

    setSubmitting(true);
    try {
      await onAddTransaction({
        type: txType,
        paymentMethod,
        onlineAccount: chosenAccount,
        date,
        category,
        customCategory:
          supportsCustom && trimmedCustom ? trimmedCustom : undefined,
        amount: parsedAmount,
      });
      setAmount('');
      setCustomCategory('');
      const displayLabel =
        supportsCustom && trimmedCustom
          ? `${category} (${trimmedCustom})`
          : category;
      const methodSummary = chosenAccount
        ? `Online (${chosenAccount})`
        : paymentMethod;
      setSuccessMsg(
        `Saved ${txType === 'income' ? 'income' : 'expense'} ${formatINR(parsedAmount)} · ${displayLabel} · ${methodSummary} (${formatDisplayDate(date)})`,
      );
      amountInputRef?.current?.focus();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to save transaction. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const suggestedAccounts = SUGGESTED_ACCOUNTS_BY_PROFILE[ledgerProfile].filter(
    (s) => !onlineAccounts.some((a) => a.toLowerCase() === s.toLowerCase()),
  );

  return (
    <section
      aria-label="Record transaction"
      className="cartoon-card rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl font-bold text-[#232925] dark:text-[#EDEBE4]">
          Record Transaction
        </h2>
        <span className="text-xs font-semibold text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
          {formatDisplayDate(date)}
        </span>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
        {/* Transaction Type Toggle */}
        <div>
          <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
            Transaction type
          </span>
          <div
            role="group"
            aria-label="Transaction type"
            className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] p-1"
          >
            <button
              type="button"
              aria-pressed={txType === 'expense'}
              onClick={() => handleTypeSwitch('expense')}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-bold transition-colors whitespace-nowrap ${
                txType === 'expense'
                  ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B] border border-[#232925] dark:border-[#74C69D] shadow-[1px_1px_0px_#232925]'
                  : 'text-[#525B56] dark:text-[#9CA8A0] hover:text-[#232925] dark:hover:text-[#EDEBE4]'
              }`}
            >
              <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Expense</span>
            </button>

            <button
              type="button"
              aria-pressed={txType === 'income'}
              onClick={() => handleTypeSwitch('income')}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-bold transition-colors whitespace-nowrap ${
                txType === 'income'
                  ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B] border border-[#232925] dark:border-[#74C69D] shadow-[1px_1px_0px_#232925]'
                  : 'text-[#525B56] dark:text-[#9CA8A0] hover:text-[#232925] dark:hover:text-[#EDEBE4]'
              }`}
            >
              <ArrowDownLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Income</span>
            </button>
          </div>
        </div>

        {/* Date + Payment Method Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="expense-date"
                className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
              >
                Date
              </label>
              <span className="text-[11px] font-medium text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
                {date === getTodayLocalDate() ? 'Today' : formatDisplayDate(date)}
              </span>
            </div>
            <input
              id="expense-date"
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                if (error) setError(null);
              }}
              required
              style={{ colorScheme: theme }}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-2 text-sm font-semibold text-[#232925] dark:text-[#EDEBE4] tabular-nums focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
              Payment method
            </span>
            <div
              role="group"
              aria-label="Payment method"
              className="mt-1.5 grid grid-cols-2 gap-2"
            >
              {PAYMENT_METHODS.map((method) => {
                const selected = paymentMethod === method;
                return (
                  <button
                    key={method}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setPaymentMethod(method)}
                    className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 text-sm font-bold transition-all whitespace-nowrap ${
                      selected
                        ? 'border-[#232925] dark:border-[#74C69D] bg-[#E7F7EE] text-[#1E6B4B] dark:bg-[#1B3529] dark:text-[#8EE0B4] shadow-[2px_2px_0px_#232925] dark:shadow-[2px_2px_0px_#080B0A]'
                        : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#141917] text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#222B27]'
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

        {/* Multi-Online Account Question & Selector */}
        {paymentMethod === 'Online' && (
          <div className="rounded-2xl border-2 border-dashed border-[#C7BDA9] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] p-3.5 space-y-2.5">
            {usesMultipleOnlineAccounts === undefined ? (
              <div className="space-y-2">
                <p className="text-xs font-bold text-[#232925] dark:text-[#EDEBE4]">
                  Do you use more than 1 online account?
                </p>
                <p className="text-[11px] text-[#525B56] dark:text-[#9CA8A0]">
                  Track separate balances for different banks, cards, or UPI wallets.
                </p>
                <div className="flex flex-wrap gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={accountSaving}
                    onClick={() => {
                      void onSetUsesMultipleOnlineAccounts(true);
                      setShowAddAccountInput(true);
                    }}
                    className="cartoon-btn inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#E7F7EE] dark:bg-[#1B3529] px-3 py-1 text-xs font-bold text-[#1E6B4B] dark:text-[#8EE0B4]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Yes, add accounts</span>
                  </button>
                  <button
                    type="button"
                    disabled={accountSaving}
                    onClick={() => void onSetUsesMultipleOnlineAccounts(false)}
                    className="inline-flex min-h-[36px] items-center rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] px-3 py-1 text-xs font-semibold text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] transition-colors"
                  >
                    No, just one
                  </button>
                </div>
              </div>
            ) : usesMultipleOnlineAccounts === false ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#525B56] dark:text-[#9CA8A0]">
                  Using a single online account.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void onSetUsesMultipleOnlineAccounts(true);
                    setShowAddAccountInput(true);
                  }}
                  className="font-bold text-[#1E6B4B] dark:text-[#74C69D] hover:underline underline-offset-2"
                >
                  + Add multiple accounts
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#232925] dark:text-[#EDEBE4]">
                    <Landmark className="h-3.5 w-3.5 text-[#2C5E8A] dark:text-[#76B0E0]" aria-hidden="true" />
                    <span>Which online account?</span>
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddAccountInput((prev) => !prev)}
                      className="text-xs font-bold text-[#1E6B4B] dark:text-[#74C69D] hover:underline underline-offset-2"
                    >
                      {showAddAccountInput ? 'Done' : '+ Add account'}
                    </button>
                  </div>
                </div>

                {onlineAccounts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {onlineAccounts.map((acc) => {
                      const active = selectedOnlineAccount === acc;
                      return (
                        <div
                          key={acc}
                          className={`inline-flex items-center rounded-xl border-2 text-xs font-bold transition-all ${
                            active
                              ? 'border-[#232925] dark:border-[#76B0E0] bg-[#EAF2FF] text-[#2C5E8A] dark:bg-[#1E2E3E] dark:text-[#98C5EB] shadow-[2px_2px_0px_#232925] dark:shadow-[2px_2px_0px_#080B0A]'
                              : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] text-[#525B56] dark:text-[#9CA8A0]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedOnlineAccount(acc)}
                            className="min-h-[34px] px-2.5 py-1 whitespace-nowrap"
                          >
                            {acc}
                          </button>
                          {showAddAccountInput && (
                            <button
                              type="button"
                              disabled={accountSaving}
                              onClick={() => void handleRemoveOnlineAccount(acc)}
                              aria-label={`Remove ${acc}`}
                              className="pr-2 pl-0.5 text-[#9E3434] dark:text-[#EE9B9B] hover:opacity-80"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {(showAddAccountInput || onlineAccounts.length === 0) && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={MAX_ONLINE_ACCOUNT_LENGTH}
                        value={newAccountName}
                        onChange={(e) => setNewAccountName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddOnlineAccount(newAccountName);
                          }
                        }}
                        placeholder="e.g. HDFC UPI, SBI Card, Current A/c"
                        aria-label="New online account name"
                        className="flex-1 min-h-[38px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#141917] px-3 py-1 text-xs font-medium text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={accountSaving || !newAccountName.trim()}
                        onClick={() => void handleAddOnlineAccount(newAccountName)}
                        className="cartoon-btn min-h-[38px] rounded-xl bg-[#1E6B4B] hover:bg-[#165239] disabled:opacity-50 px-3 py-1 text-xs font-bold text-[#FFFDF9] whitespace-nowrap"
                      >
                        Add
                      </button>
                    </div>

                    {suggestedAccounts.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-[#525B56] dark:text-[#9CA8A0]">
                          Quick add:
                        </span>
                        {suggestedAccounts.map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            disabled={accountSaving}
                            onClick={() => void handleAddOnlineAccount(suggestion)}
                            className="rounded-lg border border-[#C7BDA9] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#1C2220] px-2 py-0.5 font-medium text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
                          >
                            + {suggestion}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Category Selector */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
              {txType === 'expense' ? 'Expense category' : 'Income source'}
            </span>
            <button
              type="button"
              onClick={() => setShowAllCategories((prev) => !prev)}
              className="text-[11px] font-bold text-[#1E6B4B] dark:text-[#74C69D] hover:underline underline-offset-2"
            >
              {showAllCategories
                ? `Show ${profileMeta.label} presets`
                : 'Show all categories'}
            </button>
          </div>
          <div
            role="group"
            aria-label="Transaction category"
            className="mt-1.5 grid grid-cols-2 sm:grid-cols-3 gap-2"
          >
            {categories.map((cat) => {
              const selected = category === cat;
              const meta = CATEGORY_META[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setCategory(cat)}
                  className={`flex min-h-[44px] items-center gap-2 rounded-xl border-2 px-2.5 py-2 text-left text-xs font-bold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E6B4B] ${
                    selected
                      ? 'border-[#232925] dark:border-[#74C69D] bg-[#E7F7EE] text-[#1E6B4B] dark:bg-[#1B3529] dark:text-[#B7E4C7] shadow-[2px_2px_0px_#232925] dark:shadow-[2px_2px_0px_#080B0A]'
                      : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#141917] text-[#232925] dark:text-[#D5DCD7] hover:bg-[#FFF3D6] dark:hover:bg-[#222B27]'
                  }`}
                >
                  <CategoryIcon
                    category={cat}
                    className={`h-3.5 w-3.5 shrink-0 ${
                      selected
                        ? 'text-[#1E6B4B] dark:text-[#95D5B2]'
                        : meta.iconText
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{meta.label}</span>
                </button>
              );
            })}
          </div>

          {supportsCustom && (
            <div className="mt-2.5">
              <label htmlFor="custom-category-input" className="sr-only">
                Custom category note (optional)
              </label>
              <input
                id="custom-category-input"
                type="text"
                maxLength={MAX_CUSTOM_CATEGORY_LENGTH}
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder={
                  category === 'Others'
                    ? 'Optional custom label (e.g. Repair, Gift)'
                    : 'Optional custom label (e.g. Bonus, Cashback)'
                }
                className="w-full min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3.5 py-2 text-sm text-[#232925] dark:text-[#EDEBE4] placeholder:text-[#868E88] focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Amount Input */}
        <div>
          <label
            htmlFor="expense-amount"
            className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
          >
            Amount (₹)
          </label>
          <div className="relative mt-1.5">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-[#525B56] dark:text-[#9CA8A0]"
            >
              ₹
            </span>
            <input
              ref={amountInputRef}
              id="expense-amount"
              type="number"
              inputMode="decimal"
              step="any"
              min="0.01"
              max="10000000"
              placeholder="0"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (error) setError(null);
              }}
              required
              className="w-full min-h-[48px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] pl-8 pr-4 py-2.5 font-mono-num text-lg font-bold text-[#232925] dark:text-[#EDEBE4] placeholder:text-[#A3ABA5] dark:placeholder:text-[#525E57] focus:outline-none focus:ring-2 focus:ring-[#1E6B4B]/25"
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border-2 border-[#9E3434] bg-[#FCEAEA] dark:bg-[#381E1E] px-3.5 py-2.5 text-sm font-medium text-[#7D2828] dark:text-[#F0B4B4]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-start gap-2 rounded-xl border-2 border-[#1E6B4B] bg-[#E7F7EE] dark:bg-[#192D23] px-3.5 py-2.5 text-sm font-semibold text-[#1E6B4B] dark:text-[#B7E4C7]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="cartoon-btn flex w-full min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-[#1E6B4B] hover:bg-[#165239] dark:bg-[#2E7D5B] dark:hover:bg-[#38946D] disabled:opacity-60 px-5 py-3 text-base font-bold text-[#FFFDF9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E6B4B]"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {submitting
              ? 'Saving...'
              : txType === 'income'
                ? 'Add Income'
                : 'Add Expense'}
          </span>
        </button>
      </form>
    </section>
  );
}
