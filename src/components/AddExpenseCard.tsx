import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Landmark,
  Plus,
  SlidersHorizontal,
  Smartphone,
  Tag,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type RefObject,
} from 'react';
import { useTheme } from '../context/ThemeContext';
import { findMatchingCategoryRule } from '../lib/categoryRules';
import {
  DATE_REGEX,
  findPotentialDuplicateTransactions,
  formatDisplayDate,
  formatINR,
  getDefaultCategoryForConfig,
  getEffectiveCategories,
  getTodayLocalDate,
  getTransferEndpointLabel,
  MAX_CUSTOM_CATEGORY_LENGTH,
  MAX_ONLINE_ACCOUNTS,
  MAX_ONLINE_ACCOUNT_LENGTH,
  MAX_SETTLEMENT_ACCOUNTS,
  MAX_SETTLEMENT_ACCOUNT_LENGTH,
  MAX_VENDOR_LENGTH,
  sanitizeAmount,
  sanitizeCustomCategory,
  sanitizeOnlineAccount,
  sanitizeSettlementAccount,
  sanitizeVendor,
} from '../lib/formatters';
import type {
  CategoryRuleInput,
  TransactionInput,
} from '../services/expenseService';
import {
  getCategoryMeta,
  getEffectiveEntryKind,
  LEDGER_PROFILE_META,
  PAYMENT_METHODS,
  type CategoryConfigRecord,
  type CategoryRuleRecord,
  type EntryKind,
  type ExpenseRecord,
  type LedgerProfile,
  type TransactionCategory,
  type TransactionType,
  type WalletPaymentMethod,
} from '../types/expense';
import { CategoryIcon } from './CategoryIcon';

interface AddExpenseCardProps {
  ledgerProfile: LedgerProfile;
  usesMultipleOnlineAccounts?: boolean;
  onlineAccounts: string[];
  settlementAccounts?: string[];
  allModeTransactions?: ExpenseRecord[];
  categoryConfig?: CategoryConfigRecord | null;
  categoryRules?: CategoryRuleRecord[];
  recentVendorsByCategory?: Record<string, string[]>;
  onSetUsesMultipleOnlineAccounts: (enabled: boolean) => Promise<void>;
  onUpdateOnlineAccounts: (accounts: string[]) => Promise<void>;
  onUpdateSettlementAccounts?: (accounts: string[]) => Promise<void>;
  onOpenCustomizeCategories?: (txType: TransactionType) => void;
  onSaveCategoryRule?: (input: CategoryRuleInput) => Promise<void>;
  onAddTransaction: (input: TransactionInput) => Promise<void>;
  amountInputRef?: RefObject<HTMLInputElement | null>;
}

type EntryTab = 'expense' | 'income' | 'transfer' | 'contri';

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
  settlementAccounts = [],
  allModeTransactions = [],
  categoryConfig = null,
  categoryRules = [],
  recentVendorsByCategory = {},
  onSetUsesMultipleOnlineAccounts,
  onUpdateOnlineAccounts,
  onUpdateSettlementAccounts,
  onOpenCustomizeCategories,
  onSaveCategoryRule,
  onAddTransaction,
  amountInputRef,
}: AddExpenseCardProps) {
  const { theme } = useTheme();
  const profileMeta = LEDGER_PROFILE_META[ledgerProfile];

  const [entryTab, setEntryTab] = useState<EntryTab>('expense');
  const txType: TransactionType = entryTab === 'income' ? 'income' : 'expense';

  const [contriDirection, setContriDirection] = useState<'they_paid' | 'i_paid'>(
    'they_paid',
  );
  const [settlementParty, setSettlementParty] = useState<string>(
    settlementAccounts[0] ?? '',
  );
  const [showAddSettlementInput, setShowAddSettlementInput] = useState(false);
  const [newSettlementName, setNewSettlementName] = useState('');

  const [transferFromMethod, setTransferFromMethod] =
    useState<WalletPaymentMethod>('Online');
  const [transferFromAccount, setTransferFromAccount] = useState<string>(
    onlineAccounts[0] ?? '',
  );
  const [transferToMethod, setTransferToMethod] =
    useState<WalletPaymentMethod>('Cash');
  const [transferToAccount, setTransferToAccount] = useState<string>(
    onlineAccounts[1] ?? onlineAccounts[0] ?? '',
  );

  const [paymentMethod, setPaymentMethod] =
    useState<WalletPaymentMethod>('Online');
  const [selectedOnlineAccount, setSelectedOnlineAccount] = useState<string>('');
  const [showAddAccountInput, setShowAddAccountInput] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');
  const [accountSaving, setAccountSaving] = useState(false);

  const [date, setDate] = useState<string>(getTodayLocalDate);
  const [category, setCategory] = useState<TransactionCategory>(() =>
    getDefaultCategoryForConfig(ledgerProfile, 'expense', categoryConfig),
  );
  const [customCategory, setCustomCategory] = useState<string>('');
  const [vendor, setVendor] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [matchedRuleHint, setMatchedRuleHint] = useState<string | null>(null);
  const [savingAccountRule, setSavingAccountRule] = useState<boolean>(false);
  const [showCustomTagInput, setShowCustomTagInput] = useState<boolean>(false);
  const [customTagInput, setCustomTagInput] = useState<string>('');
  const [pendingDuplicate, setPendingDuplicate] = useState<{
    matches: ExpenseRecord[];
    input: TransactionInput;
    resetMode: EntryTab;
    cleanPartyToSave?: string;
  } | null>(null);

  const effectiveCategories = useMemo(
    () => getEffectiveCategories(ledgerProfile, txType, categoryConfig),
    [ledgerProfile, txType, categoryConfig],
  );

  // Keep selected category strictly within the active mode's customized categories
  useEffect(() => {
    if (!effectiveCategories.includes(category)) {
      setCategory(
        getDefaultCategoryForConfig(ledgerProfile, txType, categoryConfig),
      );
      setCustomCategory('');
      setMatchedRuleHint(null);
    }
  }, [
    ledgerProfile,
    txType,
    categoryConfig,
    effectiveCategories,
    category,
  ]);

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
    if (!settlementParty && settlementAccounts.length > 0) {
      setSettlementParty(settlementAccounts[0]);
    }
  }, [settlementAccounts, settlementParty]);

  useEffect(() => {
    if (!successMsg) return;
    const timer = window.setTimeout(() => {
      setSuccessMsg(null);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [successMsg]);

  const applyAccountRuleIfFound = (
    accountName: string,
    targetType: TransactionType,
  ) => {
    if (!accountName || categoryRules.length === 0) {
      setMatchedRuleHint(null);
      return false;
    }
    const matched = findMatchingCategoryRule(
      categoryRules,
      targetType,
      { onlineAccount: accountName },
      ledgerProfile,
    );
    if (!matched) {
      setMatchedRuleHint(null);
      return false;
    }
    const allowed = getEffectiveCategories(
      ledgerProfile,
      targetType,
      categoryConfig,
    );
    if (!allowed.includes(matched.category)) {
      setMatchedRuleHint(null);
      return false;
    }
    setCategory(matched.category);
    setCustomCategory(matched.customCategory ?? '');
    if (matched.vendor) {
      setVendor(matched.vendor);
    }
    setMatchedRuleHint(
      `Auto-selected ${matched.category}${matched.vendor ? ` · ${matched.vendor}` : ''} for ${matched.matchValue}`,
    );
    return true;
  };

  const handleSelectOnlineAccount = (acc: string) => {
    setSelectedOnlineAccount(acc);
    applyAccountRuleIfFound(acc, txType);
  };

  const handleApplyQuickRule = (rule: CategoryRuleRecord) => {
    setEntryTab(rule.type);
    setPendingDuplicate(null);
    const allowed = getEffectiveCategories(
      ledgerProfile,
      rule.type,
      categoryConfig,
    );
    if (allowed.includes(rule.category)) {
      setCategory(rule.category);
    } else {
      setCategory(
        getDefaultCategoryForConfig(ledgerProfile, rule.type, categoryConfig),
      );
    }
    setCustomCategory(rule.customCategory ?? '');
    setVendor(rule.vendor ?? '');
    const matchingAccount = onlineAccounts.find(
      (a) => a.toLowerCase() === rule.matchNormalized,
    );
    if (matchingAccount) {
      setSelectedOnlineAccount(matchingAccount);
    }
    setMatchedRuleHint(
      `Using tag ${rule.matchValue} (${getCategoryMeta(rule.category).label}${rule.vendor ? ` · ${rule.vendor}` : ''})`,
    );
    amountInputRef?.current?.focus();
  };

  const handleSaveCurrentAccountRule = async () => {
    if (!onSaveCategoryRule || !selectedOnlineAccount) return;
    setSavingAccountRule(true);
    setError(null);
    try {
      const cleanCustom = sanitizeCustomCategory(category, customCategory);
      const cleanVendor = sanitizeVendor(vendor);
      await onSaveCategoryRule({
        matchValue: selectedOnlineAccount,
        ledgerProfile,
        type: txType,
        category,
        customCategory: cleanCustom,
        vendor: cleanVendor,
      });
      setMatchedRuleHint(
        `Saved all-time tag: ${selectedOnlineAccount} → ${getCategoryMeta(category).label}${cleanVendor ? ` · ${cleanVendor}` : ''}`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save account tag.',
      );
    } finally {
      setSavingAccountRule(false);
    }
  };

  const handleSaveCustomTagRule = async () => {
    if (!onSaveCategoryRule) return;
    const rawTokens = customTagInput
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    if (rawTokens.length === 0) {
      setError('Enter a UPI ID or keyword (at least 2 characters) to auto-tag.');
      return;
    }

    setSavingAccountRule(true);
    setError(null);
    try {
      const cleanCustom = sanitizeCustomCategory(category, customCategory);
      const cleanVendor = sanitizeVendor(vendor);
      for (const token of rawTokens) {
        await onSaveCategoryRule({
          matchValue: token,
          ledgerProfile,
          type: txType,
          category,
          customCategory: cleanCustom,
          vendor: cleanVendor,
        });
      }
      setMatchedRuleHint(
        `Saved ${rawTokens.length} auto-tag${rawTokens.length === 1 ? '' : 's'} → ${getCategoryMeta(category).label}${cleanVendor ? ` · ${cleanVendor}` : ''}`,
      );
      setCustomTagInput('');
      setShowCustomTagInput(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save auto-tag.',
      );
    } finally {
      setSavingAccountRule(false);
    }
  };

  const handleTabSwitch = (nextTab: EntryTab) => {
    if (nextTab === entryTab) return;
    setEntryTab(nextTab);
    setError(null);
    setPendingDuplicate(null);

    if (nextTab === 'transfer') {
      setMatchedRuleHint(null);
      if (!transferFromAccount && onlineAccounts.length > 0) {
        setTransferFromAccount(onlineAccounts[0]);
      }
      if (!transferToAccount && onlineAccounts.length > 1) {
        setTransferToAccount(onlineAccounts[1]);
      }
      return;
    }

    if (nextTab === 'contri') {
      setCategory(
        getDefaultCategoryForConfig(ledgerProfile, 'expense', categoryConfig),
      );
      setCustomCategory('');
      setMatchedRuleHint(null);
      return;
    }

    if (
      paymentMethod === 'Online' &&
      selectedOnlineAccount &&
      applyAccountRuleIfFound(selectedOnlineAccount, nextTab)
    ) {
      return;
    }
    setCategory(
      getDefaultCategoryForConfig(ledgerProfile, nextTab, categoryConfig),
    );
    setCustomCategory('');
    setMatchedRuleHint(null);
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

  const handleAddSettlementQuick = async () => {
    const cleaned = sanitizeSettlementAccount(newSettlementName);
    if (!cleaned) return;
    const existing = settlementAccounts.find(
      (s) => s.toLowerCase() === cleaned.toLowerCase(),
    );
    if (existing) {
      setSettlementParty(existing);
      setNewSettlementName('');
      setShowAddSettlementInput(false);
      return;
    }
    if (settlementAccounts.length >= MAX_SETTLEMENT_ACCOUNTS) {
      setError(
        `You can save up to ${MAX_SETTLEMENT_ACCOUNTS} settlement accounts.`,
      );
      return;
    }
    setAccountSaving(true);
    try {
      if (onUpdateSettlementAccounts) {
        await onUpdateSettlementAccounts([...settlementAccounts, cleaned]);
      }
      setSettlementParty(cleaned);
      setNewSettlementName('');
      setShowAddSettlementInput(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save settlement account.',
      );
    } finally {
      setAccountSaving(false);
    }
  };

  const categories: string[] = effectiveCategories;

  const supportsCustom = category === 'Others' || category === 'Other Income';
  const showWalletSelector =
    entryTab === 'expense' ||
    entryTab === 'income' ||
    (entryTab === 'contri' && contriDirection === 'i_paid');
  const showCategoryGrid =
    entryTab === 'expense' ||
    entryTab === 'income' ||
    (entryTab === 'contri' && contriDirection === 'they_paid');

  const executeSaveTransaction = async (
    payload: TransactionInput,
    mode: EntryTab,
    cleanPartyToSave?: string,
  ) => {
    setSubmitting(true);
    setError(null);
    try {
      if (
        cleanPartyToSave &&
        onUpdateSettlementAccounts &&
        !settlementAccounts.some(
          (s) => s.toLowerCase() === cleanPartyToSave.toLowerCase(),
        ) &&
        settlementAccounts.length < MAX_SETTLEMENT_ACCOUNTS
      ) {
        await onUpdateSettlementAccounts([...settlementAccounts, cleanPartyToSave]);
      }

      await onAddTransaction(payload);
      setPendingDuplicate(null);
      setAmount('');
      setCustomCategory('');
      setVendor('');

      if (mode === 'transfer') {
        const fromLabel = getTransferEndpointLabel(
          payload.transferFromMethod,
          payload.transferFromAccount,
        );
        const toLabel = getTransferEndpointLabel(
          payload.transferToMethod,
          payload.transferToAccount,
        );
        setSuccessMsg(
          `Saved Transfer in ${profileMeta.label}: ${formatINR(payload.amount)} · ${fromLabel} → ${toLabel} (${formatDisplayDate(payload.date)})`,
        );
      } else if (mode === 'contri') {
        if (payload.entryKind === 'contri_they_paid') {
          setSuccessMsg(
            `Saved Contri to ${profileMeta.label}: ${formatINR(payload.amount)} for ${payload.category} paid by ${payload.settlementAccount} (${formatDisplayDate(payload.date)})`,
          );
        } else {
          const methodSummary = payload.onlineAccount
            ? `Online (${payload.onlineAccount})`
            : payload.paymentMethod;
          setSuccessMsg(
            `Saved Contri to ${profileMeta.label}: ${formatINR(payload.amount)} paid for ${payload.settlementAccount} via ${methodSummary} (${formatDisplayDate(payload.date)})`,
          );
        }
      } else {
        const displayLabel = [
          payload.category,
          payload.customCategory ?? null,
          payload.vendor ?? null,
        ]
          .filter(Boolean)
          .join(' · ');
        const methodSummary = payload.onlineAccount
          ? `Online (${payload.onlineAccount})`
          : payload.paymentMethod;
        setSuccessMsg(
          `Saved to ${profileMeta.label}: ${formatINR(payload.amount)} · ${displayLabel} · ${methodSummary} (${formatDisplayDate(payload.date)})`,
        );
      }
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setPendingDuplicate(null);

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
    const cleanVendor = sanitizeVendor(vendor);

    let candidateInput: TransactionInput;
    let cleanPartyToSave: string | undefined;

    if (entryTab === 'transfer') {
      const cleanFromAcc = sanitizeOnlineAccount(
        transferFromMethod,
        transferFromAccount,
      );
      const cleanToAcc = sanitizeOnlineAccount(
        transferToMethod,
        transferToAccount,
      );

      if (transferFromMethod === 'Cash' && transferToMethod === 'Cash') {
        setError('Source and destination accounts cannot both be Cash.');
        return;
      }
      if (
        transferFromMethod === 'Online' &&
        transferToMethod === 'Online' &&
        (cleanFromAcc ?? '').toLowerCase() === (cleanToAcc ?? '').toLowerCase()
      ) {
        setError(
          'Select two different online accounts when transferring between banks/wallets.',
        );
        return;
      }

      candidateInput = {
        ledgerProfile,
        type: 'expense',
        entryKind: 'account_transfer',
        paymentMethod: transferFromMethod,
        onlineAccount: cleanFromAcc,
        transferFromMethod,
        transferFromAccount: cleanFromAcc,
        transferToMethod,
        transferToAccount: cleanToAcc,
        date,
        category: 'Account Transfer',
        vendor: cleanVendor,
        amount: parsedAmount,
      };
    } else if (entryTab === 'contri') {
      const cleanParty = sanitizeSettlementAccount(settlementParty);
      if (!cleanParty) {
        setError(
          'Enter the person or settlement account name (e.g. Rahul, Flatmates).',
        );
        return;
      }
      cleanPartyToSave = cleanParty;

      const chosenAccount =
        paymentMethod === 'Online' &&
        usesMultipleOnlineAccounts &&
        selectedOnlineAccount
          ? selectedOnlineAccount
          : undefined;

      if (contriDirection === 'they_paid') {
        candidateInput = {
          ledgerProfile,
          type: 'expense',
          entryKind: 'contri_they_paid',
          settlementAccount: cleanParty,
          paymentMethod: 'Contri',
          date,
          category,
          customCategory:
            supportsCustom && trimmedCustom ? trimmedCustom : undefined,
          vendor: cleanVendor,
          amount: parsedAmount,
        };
      } else {
        candidateInput = {
          ledgerProfile,
          type: 'expense',
          entryKind: 'contri_i_paid',
          settlementAccount: cleanParty,
          paymentMethod,
          onlineAccount: chosenAccount,
          date,
          category: 'Contri & Settlement',
          vendor: cleanVendor,
          amount: parsedAmount,
        };
      }
    } else {
      const chosenAccount =
        paymentMethod === 'Online' &&
        usesMultipleOnlineAccounts &&
        selectedOnlineAccount
          ? selectedOnlineAccount
          : undefined;

      candidateInput = {
        ledgerProfile,
        type: txType,
        entryKind: 'standard',
        paymentMethod,
        onlineAccount: chosenAccount,
        date,
        category,
        customCategory:
          supportsCustom && trimmedCustom ? trimmedCustom : undefined,
        vendor: cleanVendor,
        amount: parsedAmount,
      };
    }

    const matches = findPotentialDuplicateTransactions(allModeTransactions, {
      date: candidateInput.date,
      type: candidateInput.type,
      amount: candidateInput.amount,
      ledgerProfile,
      entryKind: candidateInput.entryKind ?? 'standard',
    });

    if (matches.length > 0) {
      setPendingDuplicate({
        matches,
        input: candidateInput,
        resetMode: entryTab,
        cleanPartyToSave,
      });
      return;
    }

    await executeSaveTransaction(candidateInput, entryTab, cleanPartyToSave);
  };

  const suggestedAccounts = SUGGESTED_ACCOUNTS_BY_PROFILE[ledgerProfile].filter(
    (s) => !onlineAccounts.some((a) => a.toLowerCase() === s.toLowerCase()),
  );

  const quickOnlineRules = categoryRules.filter(
    (r) => r.ledgerProfile === ledgerProfile && r.type === txType,
  );

  const existingExactAccountRule =
    (entryTab === 'expense' || entryTab === 'income') &&
    paymentMethod === 'Online' &&
    selectedOnlineAccount
      ? categoryRules.find(
          (r) =>
            r.matchNormalized === selectedOnlineAccount.trim().toLowerCase() &&
            r.type === txType &&
            r.ledgerProfile === ledgerProfile &&
            r.category === category &&
            (r.customCategory ?? '') ===
              (sanitizeCustomCategory(category, customCategory) ?? ''),
        )
      : undefined;

  return (
    <section
      aria-label="Record transaction"
      className="cartoon-card rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6"
    >
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#232925] dark:text-[#EDEBE4]">
            Record Transaction
          </h2>
          <p className="text-xs font-medium text-[#525B56] dark:text-[#9CA8A0]">
            Adding to {profileMeta.label} ledger
          </p>
        </div>
        <span className="text-xs font-semibold text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
          {formatDisplayDate(date)}
        </span>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
        {/* Entry Type Toggle: Expense / Income / Transfer / Contri */}
        <div>
          <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
            Transaction type
          </span>
          <div
            role="group"
            aria-label="Transaction type"
            className="mt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] p-1"
          >
            <button
              type="button"
              aria-pressed={entryTab === 'expense'}
              onClick={() => handleTabSwitch('expense')}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                entryTab === 'expense'
                  ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B] border border-[#232925] dark:border-[#74C69D] shadow-[1px_1px_0px_#232925]'
                  : 'text-[#525B56] dark:text-[#9CA8A0] hover:text-[#232925] dark:hover:text-[#EDEBE4]'
              }`}
            >
              <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Expense</span>
            </button>

            <button
              type="button"
              aria-pressed={entryTab === 'income'}
              onClick={() => handleTabSwitch('income')}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                entryTab === 'income'
                  ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B] border border-[#232925] dark:border-[#74C69D] shadow-[1px_1px_0px_#232925]'
                  : 'text-[#525B56] dark:text-[#9CA8A0] hover:text-[#232925] dark:hover:text-[#EDEBE4]'
              }`}
            >
              <ArrowDownLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Income</span>
            </button>

            <button
              type="button"
              aria-pressed={entryTab === 'transfer'}
              onClick={() => handleTabSwitch('transfer')}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                entryTab === 'transfer'
                  ? 'bg-[#2C5E8A] text-[#FFFDF9] dark:bg-[#2E6291] border border-[#232925] dark:border-[#76B0E0] shadow-[1px_1px_0px_#232925]'
                  : 'text-[#525B56] dark:text-[#9CA8A0] hover:text-[#232925] dark:hover:text-[#EDEBE4]'
              }`}
            >
              <ArrowLeftRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Transfer</span>
            </button>

            <button
              type="button"
              aria-pressed={entryTab === 'contri'}
              onClick={() => handleTabSwitch('contri')}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                entryTab === 'contri'
                  ? 'bg-[#6D4C9E] text-[#FFFDF9] dark:bg-[#7B5AB0] border border-[#232925] dark:border-[#B197DC] shadow-[1px_1px_0px_#232925]'
                  : 'text-[#525B56] dark:text-[#9CA8A0] hover:text-[#232925] dark:hover:text-[#EDEBE4]'
              }`}
            >
              <ArrowLeftRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Contri</span>
            </button>
          </div>
        </div>

        {/* Account-to-Account Transfer Panel */}
        {entryTab === 'transfer' && (
          <div className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#EAF2FF] dark:bg-[#1B2533] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#2C5E8A] dark:text-[#8CBFE8]">
                Move balance between accounts (excluded from Expenses &amp; Income)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* From Account */}
              <div className="rounded-xl border border-[#C2D4EC] dark:border-[#2E4057] bg-[#FFFDF9] dark:bg-[#141B24] p-3 space-y-2">
                <span className="block text-xs font-bold text-[#232925] dark:text-[#EDEBE4]">
                  From account
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {PAYMENT_METHODS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setTransferFromMethod(m);
                        setPendingDuplicate(null);
                      }}
                      className={`min-h-[36px] rounded-lg border-2 text-xs font-bold ${
                        transferFromMethod === m
                          ? 'border-[#232925] dark:border-[#76B0E0] bg-[#EAF2FF] text-[#2C5E8A] dark:bg-[#1E2E3E] dark:text-[#98C5EB]'
                          : 'border-[#DFD7C8] dark:border-[#2F3A35] text-[#525B56] dark:text-[#9CA8A0]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                {transferFromMethod === 'Online' && (
                  <div className="space-y-1.5">
                    {onlineAccounts.length > 0 && (
                      <select
                        aria-label="Source online account"
                        value={
                          onlineAccounts.includes(transferFromAccount)
                            ? transferFromAccount
                            : ''
                        }
                        onChange={(e) => setTransferFromAccount(e.target.value)}
                        className="w-full min-h-[36px] rounded-lg border border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#18202A] px-2.5 text-xs font-semibold text-[#232925] dark:text-[#EDEBE4]"
                      >
                        <option value="">Default Online Account</option>
                        {onlineAccounts.map((acc) => (
                          <option key={acc} value={acc}>
                            {acc}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      maxLength={MAX_ONLINE_ACCOUNT_LENGTH}
                      value={transferFromAccount}
                      onChange={(e) => setTransferFromAccount(e.target.value)}
                      placeholder="Bank / UPI name (optional if single)"
                      aria-label="Source bank or UPI account name"
                      className="w-full min-h-[34px] rounded-lg border border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#18202A] px-2.5 text-xs text-[#232925] dark:text-[#EDEBE4]"
                    />
                  </div>
                )}
              </div>

              {/* To Account */}
              <div className="rounded-xl border border-[#C2D4EC] dark:border-[#2E4057] bg-[#FFFDF9] dark:bg-[#141B24] p-3 space-y-2">
                <span className="block text-xs font-bold text-[#232925] dark:text-[#EDEBE4]">
                  To account
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {PAYMENT_METHODS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setTransferToMethod(m);
                        setPendingDuplicate(null);
                      }}
                      className={`min-h-[36px] rounded-lg border-2 text-xs font-bold ${
                        transferToMethod === m
                          ? 'border-[#232925] dark:border-[#74C69D] bg-[#E7F7EE] text-[#1E6B4B] dark:bg-[#1B3529] dark:text-[#8EE0B4]'
                          : 'border-[#DFD7C8] dark:border-[#2F3A35] text-[#525B56] dark:text-[#9CA8A0]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                {transferToMethod === 'Online' && (
                  <div className="space-y-1.5">
                    {onlineAccounts.length > 0 && (
                      <select
                        aria-label="Destination online account"
                        value={
                          onlineAccounts.includes(transferToAccount)
                            ? transferToAccount
                            : ''
                        }
                        onChange={(e) => setTransferToAccount(e.target.value)}
                        className="w-full min-h-[36px] rounded-lg border border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#18202A] px-2.5 text-xs font-semibold text-[#232925] dark:text-[#EDEBE4]"
                      >
                        <option value="">Default Online Account</option>
                        {onlineAccounts.map((acc) => (
                          <option key={acc} value={acc}>
                            {acc}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      maxLength={MAX_ONLINE_ACCOUNT_LENGTH}
                      value={transferToAccount}
                      onChange={(e) => setTransferToAccount(e.target.value)}
                      placeholder="Bank / UPI name (optional if single)"
                      aria-label="Destination bank or UPI account name"
                      className="w-full min-h-[34px] rounded-lg border border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#18202A] px-2.5 text-xs text-[#232925] dark:text-[#EDEBE4]"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Contri Direction & Settlement Account Selector */}
        {entryTab === 'contri' && (
          <div className="rounded-2xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#F6F1FC] dark:bg-[#231D2E] p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setContriDirection('they_paid')}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-bold transition-colors ${
                  contriDirection === 'they_paid'
                    ? 'border-[#232925] dark:border-[#B197DC] bg-[#FFFDF9] text-[#5A3E85] dark:bg-[#16121E] dark:text-[#D5C3F3] shadow-[2px_2px_0px_#232925]'
                    : 'border-[#DFD7C8] dark:border-[#382F47] bg-transparent text-[#525B56] dark:text-[#B5ACC9]'
                }`}
              >
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Someone paid for me</span>
              </button>
              <button
                type="button"
                onClick={() => setContriDirection('i_paid')}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-bold transition-colors ${
                  contriDirection === 'i_paid'
                    ? 'border-[#232925] dark:border-[#74C69D] bg-[#E7F7EE] text-[#1E6B4B] dark:bg-[#1B3529] dark:text-[#8EE0B4] shadow-[2px_2px_0px_#232925]'
                    : 'border-[#DFD7C8] dark:border-[#382F47] bg-transparent text-[#525B56] dark:text-[#B5ACC9]'
                }`}
              >
                <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>I paid for someone</span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="settlement-party-input"
                  className="text-xs font-bold text-[#232925] dark:text-[#EDEBE4]"
                >
                  {contriDirection === 'they_paid'
                    ? 'Who paid on your behalf? (Settlement Acc)'
                    : 'Who did you pay for? (Settlement Acc)'}
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddSettlementInput((p) => !p)}
                  className="text-[11px] font-bold text-[#5A3E85] dark:text-[#CBB5EE] hover:underline"
                >
                  {showAddSettlementInput ? 'Done' : '+ Add Settlement Acc'}
                </button>
              </div>

              {settlementAccounts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {settlementAccounts.map((acc) => {
                    const active =
                      settlementParty.trim().toLowerCase() === acc.toLowerCase();
                    return (
                      <button
                        key={acc}
                        type="button"
                        onClick={() => setSettlementParty(acc)}
                        className={`rounded-xl border-2 px-2.5 py-1 text-xs font-bold transition-colors ${
                          active
                            ? 'border-[#232925] dark:border-[#B197DC] bg-[#FFFDF9] text-[#5A3E85] dark:bg-[#16121E] dark:text-[#D5C3F3]'
                            : 'border-[#DFD7C8] dark:border-[#382F47] bg-[#FFFBF2] dark:bg-[#181420] text-[#525B56] dark:text-[#B5ACC9]'
                        }`}
                      >
                        {acc}
                      </button>
                    );
                  })}
                </div>
              )}

              {showAddSettlementInput ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    maxLength={MAX_SETTLEMENT_ACCOUNT_LENGTH}
                    value={newSettlementName}
                    onChange={(e) => setNewSettlementName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddSettlementQuick();
                      }
                    }}
                    placeholder="e.g. Rahul, Flatmates, Client"
                    aria-label="New settlement account name"
                    className="flex-1 min-h-[38px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#141917] px-3 py-1 text-xs text-[#232925] dark:text-[#EDEBE4]"
                  />
                  <button
                    type="button"
                    disabled={accountSaving || !newSettlementName.trim()}
                    onClick={() => void handleAddSettlementQuick()}
                    className="cartoon-btn min-h-[38px] rounded-xl bg-[#6D4C9E] hover:bg-[#5A3E85] disabled:opacity-50 px-3 py-1 text-xs font-bold text-[#FFFDF9]"
                  >
                    Save
                  </button>
                </div>
              ) : (
                <input
                  id="settlement-party-input"
                  type="text"
                  maxLength={MAX_SETTLEMENT_ACCOUNT_LENGTH}
                  value={settlementParty}
                  onChange={(e) => setSettlementParty(e.target.value)}
                  placeholder="Enter person or settlement account (e.g. Rahul, Roommates)"
                  required={entryTab === 'contri'}
                  className="w-full min-h-[40px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#141917] px-3 py-1.5 text-sm font-medium text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                />
              )}

              <p className="text-[11px] text-[#525B56] dark:text-[#B5ACC9]">
                {contriDirection === 'they_paid'
                  ? 'Logs into your expense category and tracks what you owe without changing Cash or Online.'
                  : 'Deducts from your Cash/Online balance and tracks what they owe you back.'}
              </p>
            </div>
          </div>
        )}

        {/* Date + Payment Method Row */}
        <div
          className={`grid grid-cols-1 ${
            showWalletSelector ? 'sm:grid-cols-2' : ''
          } gap-3`}
        >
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

          {showWalletSelector && (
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
          )}
        </div>

        {/* Multi-Online Account Question & Selector */}
        {showWalletSelector && paymentMethod === 'Online' && (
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
                            onClick={() => handleSelectOnlineAccount(acc)}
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

                {(entryTab === 'expense' || entryTab === 'income') &&
                  selectedOnlineAccount &&
                  onSaveCategoryRule &&
                  !existingExactAccountRule && (
                    <div className="pt-0.5">
                      <button
                        type="button"
                        disabled={savingAccountRule}
                        onClick={() => void handleSaveCurrentAccountRule()}
                        className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#2C5E8A] dark:text-[#76B0E0] hover:underline underline-offset-2 disabled:opacity-50"
                      >
                        <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>
                          {savingAccountRule
                            ? 'Saving tag...'
                            : `Always tag "${selectedOnlineAccount}" as ${getCategoryMeta(category).label}`}
                        </span>
                      </button>
                    </div>
                  )}
              </div>
            )}

            {(entryTab === 'expense' || entryTab === 'income') &&
              onSaveCategoryRule && (
              <div className="pt-1 border-t border-[#DFD7C8] dark:border-[#2F3A35] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCustomTagInput((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#2C5E8A] dark:text-[#76B0E0] hover:underline underline-offset-2"
                  >
                    <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>
                      {showCustomTagInput
                        ? 'Close quick tag box'
                        : `+ Add UPI / keyword auto-tag for ${getCategoryMeta(category).label}`}
                    </span>
                  </button>
                </div>

                {showCustomTagInput && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                    <input
                      type="text"
                      value={customTagInput}
                      onChange={(e) => setCustomTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSaveCustomTagRule();
                        }
                      }}
                      placeholder="e.g. zomato@okaxis, swiggy@ybl (comma-separated for multiple)"
                      aria-label="UPI IDs or keywords to auto-tag"
                      className="flex-1 min-h-[38px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#141917] px-3 py-1 text-xs font-medium text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingAccountRule || !customTagInput.trim()}
                      onClick={() => void handleSaveCustomTagRule()}
                      className="cartoon-btn min-h-[38px] rounded-xl bg-[#1E6B4B] hover:bg-[#165239] disabled:opacity-50 px-3 py-1 text-xs font-bold text-[#FFFDF9] whitespace-nowrap"
                    >
                      {savingAccountRule ? 'Saving...' : 'Save Tag(s)'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {(entryTab === 'expense' || entryTab === 'income') &&
              quickOnlineRules.length > 0 && (
              <div className="pt-1 border-t border-[#DFD7C8] dark:border-[#2F3A35] space-y-1.5">
                <span className="block text-[11px] font-bold text-[#525B56] dark:text-[#9CA8A0]">
                  Quick UPI / Account tags ({quickOnlineRules.length})
                </span>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-1">
                  {quickOnlineRules.map((rule) => (
                    <button
                      key={rule.id}
                      type="button"
                      onClick={() => handleApplyQuickRule(rule)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] px-2 py-1 text-[11px] font-semibold text-[#232925] dark:text-[#EDEBE4]"
                    >
                      <Tag className="h-3 w-3 text-[#2C5E8A] dark:text-[#76B0E0]" aria-hidden="true" />
                      <span>{rule.matchValue}</span>
                      <span className="text-[#525B56] dark:text-[#9CA8A0]">
                        · {getCategoryMeta(rule.category).shortLabel}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {matchedRuleHint && (
              <p className="text-[11px] font-semibold text-[#1E6B4B] dark:text-[#74C69D]">
                {matchedRuleHint}
              </p>
            )}
          </div>
        )}

        {/* Category Selector (Strictly isolated to active Ledger Mode) */}
        {showCategoryGrid && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                {txType === 'expense'
                  ? `${profileMeta.label} expense category`
                  : `${profileMeta.label} income source`}
              </span>
              {onOpenCustomizeCategories && (
                <button
                  type="button"
                  onClick={() => onOpenCustomizeCategories(txType)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2C5E8A] dark:text-[#76B0E0] hover:underline underline-offset-2"
                >
                  <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                  <span>Customize categories</span>
                </button>
              )}
            </div>
            <div
              role="group"
              aria-label="Transaction category"
              className="mt-1.5 grid grid-cols-2 sm:grid-cols-3 gap-2"
            >
              {categories.map((cat) => {
                const selected = category === cat;
                const meta = getCategoryMeta(cat);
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
        )}

        {/* Short Vendor / Where Spent Sub-Tag */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="expense-vendor"
              className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
            >
              {entryTab === 'transfer'
                ? 'Transfer note (optional)'
                : entryTab === 'contri'
                  ? 'Note / Vendor (optional)'
                  : txType === 'expense'
                    ? 'Vendor / Where spent (optional)'
                    : 'Received from / Source (optional)'}
            </label>
            {vendor && (
              <button
                type="button"
                onClick={() => setVendor('')}
                className="text-[11px] font-bold text-[#525B56] dark:text-[#9CA8A0] hover:underline"
              >
                Clear
              </button>
            )}
          </div>
          <input
            id="expense-vendor"
            type="text"
            maxLength={MAX_VENDOR_LENGTH}
            value={vendor}
            onChange={(e) => setVendor(e.target.value)}
            placeholder={
              entryTab === 'transfer'
                ? 'e.g. ATM withdrawal, Self transfer to SBI'
                : entryTab === 'contri'
                  ? 'e.g. Dinner split, Cab fare, Movie tickets'
                  : category === 'Food'
                    ? 'e.g. Zomato, Swiggy, Campus Mess'
                    : category === 'Groceries'
                      ? 'e.g. Blinkit, BigBasket, Kirana'
                      : txType === 'expense'
                        ? 'e.g. Amazon, Uber, Ramesh Store'
                        : 'e.g. Client Name, Employer, Dad'
            }
            className="mt-1.5 w-full min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3.5 py-2 text-sm text-[#232925] dark:text-[#EDEBE4] placeholder:text-[#868E88] focus:outline-none"
          />

          {showCategoryGrid &&
            (recentVendorsByCategory[category]?.length ?? 0) > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[#525B56] dark:text-[#9CA8A0]">
                  Recent:
                </span>
                {recentVendorsByCategory[category].slice(0, 6).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setVendor(v)}
                    className={`rounded-lg border px-2 py-0.5 font-semibold transition-colors ${
                      vendor.trim().toLowerCase() === v.toLowerCase()
                        ? 'border-[#232925] bg-[#E7F7EE] text-[#1E6B4B] dark:border-[#74C69D] dark:bg-[#1B3529] dark:text-[#8EE0B4]'
                        : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#222B27]'
                    }`}
                  >
                    {v}
                  </button>
                ))}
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
                if (pendingDuplicate) setPendingDuplicate(null);
              }}
              required
              className="w-full min-h-[48px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] pl-8 pr-4 py-2.5 font-mono-num text-lg font-bold text-[#232925] dark:text-[#EDEBE4] placeholder:text-[#A3ABA5] dark:placeholder:text-[#525E57] focus:outline-none focus:ring-2 focus:ring-[#1E6B4B]/25"
            />
          </div>
        </div>

        {pendingDuplicate && (
          <div
            role="alert"
            className="rounded-2xl border-2 border-[#D9822B] bg-[#FFF4E0] dark:bg-[#332412] p-4 space-y-2.5 text-xs text-[#6E4B1F] dark:text-[#F6C85F]"
          >
            <p className="font-bold text-sm">
              Possible duplicate transaction detected
            </p>
            <p>
              You already recorded {pendingDuplicate.matches.length}{' '}
              {pendingDuplicate.matches.length === 1 ? 'entry' : 'entries'} for{' '}
              <strong>{formatINR(pendingDuplicate.input.amount)}</strong> on{' '}
              <strong>{formatDisplayDate(pendingDuplicate.input.date)}</strong>.
              Please check before adding twice:
            </p>
            <ul className="space-y-1 text-[11px] bg-white/60 dark:bg-black/20 rounded-xl p-2">
              {pendingDuplicate.matches.slice(0, 3).map((m) => (
                <li key={m.id} className="truncate font-semibold">
                  · {m.category}
                  {m.vendor ? ` (${m.vendor})` : ''}
                  {m.settlementAccount ? ` · ${m.settlementAccount}` : ''} ·{' '}
                  {getEffectiveEntryKind(m) === 'account_transfer'
                    ? `${getTransferEndpointLabel(m.transferFromMethod, m.transferFromAccount)} → ${getTransferEndpointLabel(m.transferToMethod, m.transferToAccount)}`
                    : m.onlineAccount
                      ? `Online (${m.onlineAccount})`
                      : m.paymentMethod ?? 'Account'}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setPendingDuplicate(null)}
                className="min-h-[38px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#5C4426] bg-[#FFFDF9] dark:bg-[#1C160E] px-3.5 py-1.5 text-xs font-bold text-[#232925] dark:text-[#EDEBE4]"
              >
                Check &amp; Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  void executeSaveTransaction(
                    pendingDuplicate.input,
                    pendingDuplicate.resetMode,
                    pendingDuplicate.cleanPartyToSave,
                  )
                }
                className="cartoon-btn min-h-[38px] rounded-xl bg-[#D9822B] hover:bg-[#B86A1E] px-4 py-1.5 text-xs font-bold text-white"
              >
                {submitting ? 'Saving...' : 'Enter Anyway'}
              </button>
            </div>
          </div>
        )}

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
              : entryTab === 'transfer'
                ? 'Record Transfer'
                : entryTab === 'contri'
                  ? 'Save Contri Entry'
                  : entryTab === 'income'
                    ? 'Add Income'
                    : 'Add Expense'}
          </span>
        </button>
      </form>
    </section>
  );
}
