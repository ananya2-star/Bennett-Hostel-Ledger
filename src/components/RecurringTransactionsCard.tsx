import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  Landmark,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTheme } from '../context/ThemeContext';
import {
  DATE_REGEX,
  findFirstScheduledDate,
  formatDisplayDate,
  formatINR,
  formatOrdinalDay,
  getDefaultCategoryForConfig,
  getEffectiveCategories,
  getTodayLocalDate,
  MAX_CUSTOM_CATEGORY_LENGTH,
  MAX_ONLINE_ACCOUNT_LENGTH,
  MAX_RECURRING_TITLE_LENGTH,
  MAX_VENDOR_LENGTH,
  sanitizeAmount,
  sanitizeOnlineAccount,
  sanitizeVendor,
  WEEKDAY_FULL_NAMES,
  WEEKDAY_SHORT_NAMES,
} from '../lib/formatters';
import type { RecurringTransactionInput } from '../services/expenseService';
import {
  getCategoryMeta,
  LEDGER_PROFILES,
  LEDGER_PROFILE_META,
  PAYMENT_METHODS,
  type CategoryConfigRecord,
  type LedgerProfile,
  type PaymentMethod,
  type RecurringFrequency,
  type RecurringTransactionRecord,
  type TransactionCategory,
  type TransactionType,
} from '../types/expense';
import { CategoryIcon } from './CategoryIcon';

interface RecurringTransactionsCardProps {
  ledgerProfile: LedgerProfile;
  recurringTransactions: RecurringTransactionRecord[];
  onlineAccounts: string[];
  categoryConfigs?: Partial<Record<LedgerProfile, CategoryConfigRecord>>;
  loading: boolean;
  onAddRecurring: (input: RecurringTransactionInput) => Promise<void>;
  onUpdateRecurring: (
    recurringId: string,
    input: RecurringTransactionInput,
    existingLastRunDate?: string,
  ) => Promise<void>;
  onToggleActive: (
    rule: RecurringTransactionRecord,
    active: boolean,
  ) => Promise<void>;
  onDeleteRecurring: (recurringId: string) => Promise<void>;
}

export function RecurringTransactionsCard({
  ledgerProfile,
  recurringTransactions,
  onlineAccounts,
  categoryConfigs = {},
  loading,
  onAddRecurring,
  onUpdateRecurring,
  onToggleActive,
  onDeleteRecurring,
}: RecurringTransactionsCardProps) {
  const { theme } = useTheme();
  const profileMeta = LEDGER_PROFILE_META[ledgerProfile];

  const [showModal, setShowModal] = useState(false);
  const [editingRule, setEditingRule] =
    useState<RecurringTransactionRecord | null>(null);
  const [deletingRule, setDeletingRule] =
    useState<RecurringTransactionRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modal Form State
  const [formProfile, setFormProfile] = useState<LedgerProfile>(ledgerProfile);
  const [title, setTitle] = useState('');
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [dayOfMonth, setDayOfMonth] = useState<number>(() =>
    new Date().getDate(),
  );
  const [dayOfWeek, setDayOfWeek] = useState<number>(() =>
    new Date().getDay(),
  );
  const [startDate, setStartDate] = useState<string>(getTodayLocalDate);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Online');
  const [onlineAccount, setOnlineAccount] = useState<string>('');
  const [category, setCategory] = useState<TransactionCategory>(
    profileMeta.defaultExpenseCategory,
  );
  const [customCategory, setCustomCategory] = useState('');
  const [vendor, setVendor] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openCreateModal = () => {
    const today = getTodayLocalDate();
    const now = new Date();
    setEditingRule(null);
    setFormProfile(ledgerProfile);
    setTitle('');
    setTxType('expense');
    setFrequency('monthly');
    setDayOfMonth(now.getDate());
    setDayOfWeek(now.getDay());
    setStartDate(today);
    setPaymentMethod('Online');
    setOnlineAccount(onlineAccounts[0] ?? '');
    setCategory(
      getDefaultCategoryForConfig(
        ledgerProfile,
        'expense',
        categoryConfigs[ledgerProfile],
      ),
    );
    setCustomCategory('');
    setVendor('');
    setAmount('');
    setFormError(null);
    setShowModal(true);
  };

  const openEditModal = (rule: RecurringTransactionRecord) => {
    setEditingRule(rule);
    setFormProfile(rule.ledgerProfile);
    setTitle(rule.title);
    setTxType(rule.type);
    setFrequency(rule.frequency);
    setDayOfMonth(rule.dayOfMonth ?? 1);
    setDayOfWeek(rule.dayOfWeek ?? 1);
    setStartDate(rule.startDate);
    setPaymentMethod(rule.paymentMethod);
    setOnlineAccount(rule.onlineAccount ?? '');
    setCategory(rule.category);
    setCustomCategory(rule.customCategory ?? '');
    setVendor(rule.vendor ?? '');
    setAmount(String(rule.amount));
    setFormError(null);
    setShowModal(true);
  };

  const handleFormProfileChange = (nextProfile: LedgerProfile) => {
    setFormProfile(nextProfile);
    const allowed = getEffectiveCategories(
      nextProfile,
      txType,
      categoryConfigs[nextProfile],
    );
    if (!allowed.includes(category)) {
      setCategory(
        getDefaultCategoryForConfig(
          nextProfile,
          txType,
          categoryConfigs[nextProfile],
        ),
      );
      setCustomCategory('');
    }
  };

  const handleFormTypeSwitch = (nextType: TransactionType) => {
    if (nextType === txType) return;
    setTxType(nextType);
    setCategory(
      getDefaultCategoryForConfig(
        formProfile,
        nextType,
        categoryConfigs[formProfile],
      ),
    );
    setCustomCategory('');
  };

  const handleStartDateChange = (nextDate: string) => {
    setStartDate(nextDate);
    if (DATE_REGEX.test(nextDate) && !editingRule) {
      const [y, m, d] = nextDate.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      setDayOfMonth(d);
      setDayOfWeek(dt.getDay());
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanTitle = title.trim().slice(0, MAX_RECURRING_TITLE_LENGTH);
    if (!cleanTitle) {
      setFormError('Enter a name for this recurring bill or income.');
      return;
    }
    if (!DATE_REGEX.test(startDate)) {
      setFormError('Please select a valid start date.');
      return;
    }
    const parsedAmount = sanitizeAmount(amount);
    if (parsedAmount === null) {
      setFormError('Enter an amount greater than ₹0 (up to ₹1,00,00,000).');
      return;
    }

    const supportsCustom = category === 'Others' || category === 'Other Income';
    const trimmedCustom = customCategory.trim();

    const payload: RecurringTransactionInput = {
      ledgerProfile: formProfile,
      title: cleanTitle,
      type: txType,
      paymentMethod,
      onlineAccount: sanitizeOnlineAccount(paymentMethod, onlineAccount),
      category,
      customCategory:
        supportsCustom && trimmedCustom ? trimmedCustom : undefined,
      vendor: sanitizeVendor(vendor),
      amount: parsedAmount,
      frequency,
      dayOfMonth: frequency === 'monthly' ? dayOfMonth : undefined,
      dayOfWeek: frequency === 'weekly' ? dayOfWeek : undefined,
      startDate,
      active: editingRule ? editingRule.active : true,
    };

    setSaving(true);
    try {
      if (editingRule) {
        await onUpdateRecurring(
          editingRule.id,
          payload,
          editingRule.lastRunDate,
        );
      } else {
        await onAddRecurring(payload);
      }
      setShowModal(false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Unable to save recurring transaction.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (rule: RecurringTransactionRecord) => {
    setBusyId(rule.id);
    try {
      await onToggleActive(rule, !rule.active);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingRule) return;
    setBusyId(deletingRule.id);
    try {
      await onDeleteRecurring(deletingRule.id);
      setDeletingRule(null);
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = recurringTransactions.filter((r) => r.active).length;
  const formProfileMeta = LEDGER_PROFILE_META[formProfile];
  const baseEffectiveCats = getEffectiveCategories(
    formProfile,
    txType,
    categoryConfigs[formProfile],
  );
  const modalCategories: TransactionCategory[] = (() => {
    const merged = [...baseEffectiveCats];
    const seen = new Set(merged.map((c) => c.toLowerCase()));
    if (editingRule && category && !seen.has(category.toLowerCase())) {
      merged.push(category);
    }
    return merged;
  })();
  const supportsCustom = category === 'Others' || category === 'Other Income';

  const previewNextDate = DATE_REGEX.test(startDate)
    ? findFirstScheduledDate(startDate, frequency, dayOfMonth, dayOfWeek)
    : null;

  return (
    <section
      aria-label="Recurring bills and income"
      className="cartoon-card rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#232925] dark:text-[#EDEBE4]">
            Recurring Bills &amp; Income
          </h2>
          <p className="text-xs font-medium text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
            {profileMeta.label} schedules · {activeCount} active
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="cartoon-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#E7F7EE] dark:bg-[#1B3529] hover:bg-[#D5EFE0] dark:hover:bg-[#234334] px-3.5 py-1.5 text-xs font-bold text-[#1E6B4B] dark:text-[#8EE0B4] whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Schedule Bill</span>
        </button>
      </div>

      {loading ? (
        <div className="space-y-2.5" aria-busy="true">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-16 w-full animate-pulse rounded-2xl bg-[#EDE7DB] dark:bg-[#232D27]"
            />
          ))}
        </div>
      ) : recurringTransactions.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] px-4 py-7 text-center">
          <Repeat
            className="mx-auto h-6 w-6 text-[#1E6B4B] dark:text-[#74C69D]"
            aria-hidden="true"
          />
          <p className="mt-2 text-sm font-bold text-[#232925] dark:text-[#EDEBE4]">
            No {profileMeta.label.toLowerCase()} recurring schedules yet
          </p>
          <p className="mt-1 text-xs text-[#525B56] dark:text-[#9CA8A0] max-w-sm mx-auto">
            Schedule weekly or monthly bills and income. Due entries are added
            automatically to your {profileMeta.label} ledger on their date.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[#F0EAE0] dark:divide-[#26302B]">
          {recurringTransactions.map((rule) => {
            const meta = getCategoryMeta(rule.category);
            const isIncome = rule.type === 'income';
            const isBusy = busyId === rule.id;
            const cadenceText =
              rule.frequency === 'monthly'
                ? `Monthly · ${formatOrdinalDay(rule.dayOfMonth ?? 1)}`
                : `Weekly · ${WEEKDAY_FULL_NAMES[rule.dayOfWeek ?? 1]}`;

            return (
              <li
                key={rule.id}
                className={`flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1 transition-opacity ${
                  rule.active ? 'opacity-100' : 'opacity-60'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#232925]/25 dark:border-white/10 ${meta.iconBg} ${meta.iconText}`}
                  >
                    <CategoryIcon
                      category={rule.category}
                      className="h-4 w-4"
                      aria-hidden="true"
                    />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#232925] dark:text-[#EDEBE4] truncate">
                      {rule.title}
                      {rule.vendor &&
                      rule.vendor.toLowerCase() !== rule.title.toLowerCase()
                        ? ` · ${rule.vendor}`
                        : ''}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#525B56] dark:text-[#9CA8A0]">
                      <span>{cadenceText}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {rule.active
                          ? `Next ${formatDisplayDate(rule.nextRunDate)}`
                          : 'Paused'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {rule.paymentMethod === 'Online' && rule.onlineAccount
                          ? `Online (${rule.onlineAccount})`
                          : rule.paymentMethod}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className={`mr-1 inline-flex items-center gap-0.5 font-mono-num text-sm font-bold ${
                      isIncome
                        ? 'text-[#1E6B4B] dark:text-[#8EE0B4]'
                        : 'text-[#232925] dark:text-[#EDEBE4]'
                    }`}
                  >
                    {isIncome ? (
                      <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <ArrowUpRight
                        className="h-3.5 w-3.5 shrink-0 text-[#C04444] dark:text-[#EE9B9B]"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {isIncome ? '+' : '-'}
                      {formatINR(rule.amount)}
                    </span>
                  </span>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleToggle(rule)}
                    aria-label={
                      rule.active
                        ? `Pause ${rule.title}`
                        : `Resume ${rule.title}`
                    }
                    title={rule.active ? 'Pause schedule' : 'Resume schedule'}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] hover:text-[#232925] dark:hover:text-[#EDEBE4] transition-colors"
                  >
                    {rule.active ? (
                      <Pause className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openEditModal(rule)}
                    aria-label={`Edit schedule ${rule.title}`}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] hover:text-[#232925] dark:hover:text-[#EDEBE4] transition-colors"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setDeletingRule(rule)}
                    aria-label={`Delete schedule ${rule.title}`}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FCEAEA] dark:hover:bg-red-950/40 hover:text-[#C04444] dark:hover:text-[#EE9B9B] transition-colors"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Create / Edit Recurring Schedule Modal */}
      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="recurring-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
        >
          <div className="cartoon-card w-full max-h-[92vh] overflow-y-auto sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#E7F7EE] dark:bg-[#1B3529] text-[#1E6B4B] dark:text-[#8EE0B4]">
                  <CalendarClock className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <h3
                  id="recurring-modal-title"
                  className="font-display text-lg font-bold text-[#232925] dark:text-[#EDEBE4]"
                >
                  {editingRule
                    ? 'Edit Recurring Schedule'
                    : 'Schedule Recurring Bill or Income'}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close recurring schedule dialog"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#525B56] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="mt-4 space-y-4"
            >
              {/* Ledger Mode */}
              <div>
                <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                  Ledger mode (kept separate from other modes)
                </span>
                <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {LEDGER_PROFILES.map((pid) => {
                    const meta = LEDGER_PROFILE_META[pid];
                    const active = formProfile === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => handleFormProfileChange(pid)}
                        className={`min-h-[38px] rounded-xl border-2 px-2.5 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                          active
                            ? 'border-[#232925] dark:border-[#74C69D] bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                            : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#141917] text-[#525B56] dark:text-[#9CA8A0]'
                        }`}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Title & Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="rec-title"
                    className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                  >
                    Bill or income name
                  </label>
                  <input
                    id="rec-title"
                    type="text"
                    maxLength={MAX_RECURRING_TITLE_LENGTH}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Shop Rent, WiFi, Client Retainer"
                    required
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-2 text-sm font-medium text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                  />
                </div>

                <div>
                  <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                    Transaction type
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] p-1">
                    {(['expense', 'income'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={txType === t}
                        onClick={() => handleFormTypeSwitch(t)}
                        className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                          txType === t
                            ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                            : 'text-[#525B56] dark:text-[#9CA8A0]'
                        }`}
                      >
                        {t === 'expense' ? 'Expense' : 'Income'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Frequency & Schedule Day */}
              <div className="rounded-2xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                      Frequency
                    </span>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] p-1">
                      {(
                        [
                          { id: 'monthly', label: 'Monthly' },
                          { id: 'weekly', label: 'Weekly' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFrequency(opt.id)}
                          className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                            frequency === opt.id
                              ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                              : 'text-[#525B56] dark:text-[#9CA8A0]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="rec-start-date"
                      className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                    >
                      Start date
                    </label>
                    <input
                      id="rec-start-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => handleStartDateChange(e.target.value)}
                      required
                      style={{ colorScheme: theme }}
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#1C2220] px-3 py-1.5 text-sm font-semibold text-[#232925] dark:text-[#EDEBE4] tabular-nums focus:outline-none"
                    />
                  </div>
                </div>

                {frequency === 'monthly' ? (
                  <div>
                    <label
                      htmlFor="rec-day-of-month"
                      className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                    >
                      Every month on day
                    </label>
                    <select
                      id="rec-day-of-month"
                      value={dayOfMonth}
                      onChange={(e) => setDayOfMonth(Number(e.target.value))}
                      className="mt-1.5 w-full min-h-[42px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#1C2220] px-3 py-1.5 text-sm font-semibold text-[#232925] dark:text-[#EDEBE4] tabular-nums focus:outline-none"
                    >
                      {Array.from({ length: 31 }, (_, idx) => idx + 1).map(
                        (d) => (
                          <option key={d} value={d}>
                            {formatOrdinalDay(d)} of every month
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                ) : (
                  <div>
                    <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                      Every week on
                    </span>
                    <div className="mt-1.5 grid grid-cols-7 gap-1">
                      {WEEKDAY_SHORT_NAMES.map((dayLabel, idx) => {
                        const active = dayOfWeek === idx;
                        return (
                          <button
                            key={dayLabel}
                            type="button"
                            onClick={() => setDayOfWeek(idx)}
                            className={`min-h-[38px] rounded-lg border-2 text-xs font-bold transition-colors ${
                              active
                                ? 'border-[#232925] dark:border-[#74C69D] bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                                : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] text-[#525B56] dark:text-[#9CA8A0]'
                            }`}
                          >
                            {dayLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {previewNextDate && (
                  <p className="text-[11px] font-medium text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
                    {previewNextDate <= getTodayLocalDate()
                      ? `Scheduled for ${formatDisplayDate(previewNextDate)} — will post automatically once saved.`
                      : `First automatic entry will post on ${formatDisplayDate(previewNextDate)}.`}
                  </p>
                )}
              </div>

              {/* Payment Method + Optional Online Account */}
              <div className="space-y-2.5">
                <div>
                  <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                    Payment method
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {PAYMENT_METHODS.map((method) => {
                      const selected = paymentMethod === method;
                      return (
                        <button
                          key={method}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setPaymentMethod(method)}
                          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-sm font-bold transition-colors ${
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

                {paymentMethod === 'Online' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="rec-online-account"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                      >
                        <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Online account (optional)</span>
                      </label>
                      {onlineAccounts.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {onlineAccounts.slice(0, 4).map((acc) => (
                            <button
                              key={acc}
                              type="button"
                              onClick={() =>
                                setOnlineAccount(
                                  onlineAccount === acc ? '' : acc,
                                )
                              }
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                                onlineAccount === acc
                                  ? 'border-[#232925] bg-[#EAF2FF] text-[#2C5E8A] dark:bg-[#1E2E3E] dark:text-[#98C5EB]'
                                  : 'border-[#DFD7C8] dark:border-[#2F3A35] text-[#525B56] dark:text-[#9CA8A0]'
                              }`}
                            >
                              {acc}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <input
                      id="rec-online-account"
                      type="text"
                      maxLength={MAX_ONLINE_ACCOUNT_LENGTH}
                      value={onlineAccount}
                      onChange={(e) => setOnlineAccount(e.target.value)}
                      placeholder="e.g. HDFC Bank, Business Current, UPI"
                      className="w-full min-h-[38px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-xs font-medium text-[#232925] dark:text-[#EDEBE4] focus:border-[#232925] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Category */}
              <div>
                <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                  Category ({formProfileMeta.label})
                </span>

                <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                  {modalCategories.map((cat) => {
                    const selected = category === cat;
                    const meta = getCategoryMeta(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setCategory(cat)}
                        className={`flex min-h-[40px] items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 text-left text-xs font-bold transition-colors ${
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

                {supportsCustom && (
                  <input
                    type="text"
                    maxLength={MAX_CUSTOM_CATEGORY_LENGTH}
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    placeholder="Optional custom label"
                    aria-label="Optional custom label"
                    className="mt-2 w-full min-h-[40px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-sm text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                  />
                )}
              </div>

              {/* Vendor / Payee */}
              <div>
                <label
                  htmlFor="rec-vendor"
                  className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                >
                  Vendor / Payee tag (optional)
                </label>
                <input
                  id="rec-vendor"
                  type="text"
                  maxLength={MAX_VENDOR_LENGTH}
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                  placeholder="e.g. Airtel, Netflix, Landlord"
                  className="mt-1.5 w-full min-h-[40px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-sm text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                />
              </div>

              {/* Amount */}
              <div>
                <label
                  htmlFor="rec-amount"
                  className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                >
                  Amount (₹)
                </label>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-[#525B56] dark:text-[#9CA8A0]">
                    ₹
                  </span>
                  <input
                    id="rec-amount"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.01"
                    max="10000000"
                    placeholder="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                    className="w-full min-h-[46px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] pl-8 pr-4 py-2 font-mono-num text-base font-bold text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                  />
                </div>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border-2 border-[#9E3434] bg-[#FCEAEA] dark:bg-[#381E1E] px-3 py-2 text-sm font-medium text-[#7D2828] dark:text-[#F0B4B4]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowModal(false)}
                  className="min-h-[44px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-4 py-2 text-sm font-bold text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="cartoon-btn min-h-[44px] rounded-xl bg-[#1E6B4B] hover:bg-[#165239] dark:bg-[#2E7D5B] disabled:opacity-60 px-5 py-2 text-sm font-bold text-[#FFFDF9]"
                >
                  {saving
                    ? 'Saving...'
                    : editingRule
                      ? 'Save Schedule'
                      : 'Save & Activate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Schedule Confirmation */}
      {deletingRule && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-rec-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
        >
          <div className="cartoon-card w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6">
            <h3
              id="delete-rec-title"
              className="font-display text-lg font-bold text-[#232925] dark:text-[#EDEBE4]"
            >
              Delete Recurring Schedule?
            </h3>
            <p className="mt-2 text-sm text-[#525B56] dark:text-[#B4BEB7]">
              Stop scheduling{' '}
              <span className="font-bold text-[#232925] dark:text-[#EDEBE4]">
                {deletingRule.title}
              </span>{' '}
              ({formatINR(deletingRule.amount)})? Previously posted entries will
              stay in your history.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={busyId === deletingRule.id}
                onClick={() => setDeletingRule(null)}
                className="min-h-[44px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-4 py-2 text-sm font-bold text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deletingRule.id}
                onClick={() => void handleDeleteConfirm()}
                className="cartoon-btn min-h-[44px] rounded-xl bg-[#C04444] hover:bg-[#9E3434] disabled:opacity-60 px-4 py-2 text-sm font-bold text-white"
              >
                {busyId === deletingRule.id ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
