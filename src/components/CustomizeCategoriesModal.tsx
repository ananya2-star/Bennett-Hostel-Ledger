import {
  AlertCircle,
  Check,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  MAX_CATEGORY_LENGTH,
  MAX_CUSTOM_CATEGORIES_PER_LIST,
  sanitizeCategoryName,
} from '../lib/formatters';
import {
  LEDGER_PROFILES,
  LEDGER_PROFILE_META,
  type CategoryConfigRecord,
  type LedgerProfile,
  type TransactionType,
} from '../types/expense';
import { CategoryIcon } from './CategoryIcon';

interface CustomizeCategoriesModalProps {
  open: boolean;
  initialProfile: LedgerProfile;
  initialType?: TransactionType;
  categoryConfigs: Partial<Record<LedgerProfile, CategoryConfigRecord>>;
  onSaveConfig: (
    ledgerProfile: LedgerProfile,
    config: Omit<CategoryConfigRecord, 'ledgerProfile'>,
  ) => Promise<void>;
  onClose: () => void;
}

function emptyConfig(): Omit<CategoryConfigRecord, 'ledgerProfile'> {
  return {
    hiddenExpenseCategories: [],
    hiddenIncomeCategories: [],
    customExpenseCategories: [],
    customIncomeCategories: [],
  };
}

export function CustomizeCategoriesModal({
  open,
  initialProfile,
  initialType = 'expense',
  categoryConfigs,
  onSaveConfig,
  onClose,
}: CustomizeCategoriesModalProps) {
  const [selectedProfile, setSelectedProfile] =
    useState<LedgerProfile>(initialProfile);
  const [txType, setTxType] = useState<TransactionType>(initialType);
  const [draft, setDraft] =
    useState<Omit<CategoryConfigRecord, 'ledgerProfile'>>(emptyConfig);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProfileDraft = (profile: LedgerProfile) => {
    const existing = categoryConfigs[profile];
    setDraft(
      existing
        ? {
            hiddenExpenseCategories: [...existing.hiddenExpenseCategories],
            hiddenIncomeCategories: [...existing.hiddenIncomeCategories],
            customExpenseCategories: [...existing.customExpenseCategories],
            customIncomeCategories: [...existing.customIncomeCategories],
          }
        : emptyConfig(),
    );
    setNewCategoryName('');
    setError(null);
  };

  useEffect(() => {
    if (!open) return;
    setSelectedProfile(initialProfile);
    setTxType(initialType);
    const existing = categoryConfigs[initialProfile];
    setDraft(
      existing
        ? {
            hiddenExpenseCategories: [...existing.hiddenExpenseCategories],
            hiddenIncomeCategories: [...existing.hiddenIncomeCategories],
            customExpenseCategories: [...existing.customExpenseCategories],
            customIncomeCategories: [...existing.customIncomeCategories],
          }
        : emptyConfig(),
    );
    setNewCategoryName('');
    setError(null);
  }, [open, initialProfile, initialType, categoryConfigs]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, saving, onClose]);

  const profileMeta = LEDGER_PROFILE_META[selectedProfile];
  const basePresets =
    txType === 'expense'
      ? profileMeta.expenseCategories
      : profileMeta.incomeCategories;

  const hiddenList =
    txType === 'expense'
      ? draft.hiddenExpenseCategories
      : draft.hiddenIncomeCategories;
  const customList =
    txType === 'expense'
      ? draft.customExpenseCategories
      : draft.customIncomeCategories;

  const activeCount = useMemo(() => {
    const hiddenLower = new Set(hiddenList.map((c) => c.toLowerCase()));
    const visibleBaseCount = basePresets.filter(
      (c) => !hiddenLower.has(c.toLowerCase()),
    ).length;
    return visibleBaseCount + customList.length;
  }, [basePresets, hiddenList, customList]);

  if (!open) return null;

  const setListsForType = (nextHidden: string[], nextCustom: string[]) => {
    if (txType === 'expense') {
      setDraft((prev) => ({
        ...prev,
        hiddenExpenseCategories: nextHidden,
        customExpenseCategories: nextCustom,
      }));
    } else {
      setDraft((prev) => ({
        ...prev,
        hiddenIncomeCategories: nextHidden,
        customIncomeCategories: nextCustom,
      }));
    }
  };

  const handleToggleBuiltIn = (cat: string) => {
    setError(null);
    const lower = cat.toLowerCase();
    const isHidden = hiddenList.some((h) => h.toLowerCase() === lower);

    if (isHidden) {
      setListsForType(
        hiddenList.filter((h) => h.toLowerCase() !== lower),
        customList,
      );
      return;
    }

    if (activeCount <= 1) {
      setError('Keep at least 1 active category.');
      return;
    }
    setListsForType([...hiddenList, cat], customList);
  };

  const handleAddCategory = (rawName: string) => {
    setError(null);
    const cleaned = sanitizeCategoryName(rawName);
    if (!cleaned) {
      setError('Enter a category name.');
      return;
    }

    const lower = cleaned.toLowerCase();

    // If it is one of this mode's hidden built-in categories, just un-hide it
    const matchingBase = basePresets.find((b) => b.toLowerCase() === lower);
    if (matchingBase) {
      const wasHidden = hiddenList.some((h) => h.toLowerCase() === lower);
      if (wasHidden) {
        setListsForType(
          hiddenList.filter((h) => h.toLowerCase() !== lower),
          customList,
        );
        setNewCategoryName('');
        return;
      }
      setError(`"${matchingBase}" is already active in ${profileMeta.label}.`);
      return;
    }

    if (customList.some((c) => c.toLowerCase() === lower)) {
      setError(`"${cleaned}" is already in your custom list.`);
      return;
    }

    if (customList.length >= MAX_CUSTOM_CATEGORIES_PER_LIST) {
      setError(
        `You can add up to ${MAX_CUSTOM_CATEGORIES_PER_LIST} custom categories per list.`,
      );
      return;
    }

    setListsForType(hiddenList, [...customList, cleaned]);
    setNewCategoryName('');
  };

  const handleRemoveCustom = (cat: string) => {
    setError(null);
    if (activeCount <= 1) {
      setError('Keep at least 1 active category.');
      return;
    }
    setListsForType(
      hiddenList,
      customList.filter((c) => c.toLowerCase() !== cat.toLowerCase()),
    );
  };

  const handleResetType = () => {
    setError(null);
    setListsForType([], []);
  };

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      await onSaveConfig(selectedProfile, draft);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save category settings.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-categories-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
    >
      <div className="cartoon-card flex max-h-[90vh] w-full max-w-xl flex-col rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b-2 border-[#EDE7DB] dark:border-[#2C3631] px-5 py-4">
          <div>
            <h2
              id="customize-categories-title"
              className="font-display text-lg sm:text-xl font-bold text-[#232925] dark:text-[#EDEBE4]"
            >
              Customize Categories
            </h2>
            <p className="text-xs font-medium text-[#525B56] dark:text-[#9CA8A0]">
              Hide options you don&apos;t need or add your own categories per mode.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close customize categories"
            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Mode + Type Switchers */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {LEDGER_PROFILES.map((pid) => {
                const active = selectedProfile === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => {
                      setSelectedProfile(pid);
                      loadProfileDraft(pid);
                    }}
                    className={`min-h-[34px] rounded-xl border-2 px-2.5 py-1 text-xs font-bold transition-colors ${
                      active
                        ? 'border-[#232925] dark:border-[#74C69D] bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                        : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#222B27]'
                    }`}
                  >
                    {LEDGER_PROFILE_META[pid].label}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFF5DC] dark:bg-[#141917] p-0.5">
              {(['expense', 'income'] as const).map((typeOpt) => {
                const active = txType === typeOpt;
                return (
                  <button
                    key={typeOpt}
                    type="button"
                    onClick={() => {
                      setTxType(typeOpt);
                      setError(null);
                    }}
                    className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                      active
                        ? 'bg-[#1E6B4B] text-[#FFFDF9] dark:bg-[#2E7D5B]'
                        : 'text-[#525B56] dark:text-[#9CA8A0]'
                    }`}
                  >
                    {typeOpt === 'expense' ? 'Expense' : 'Income'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Add Custom Category Input */}
          <div className="rounded-2xl border-2 border-dashed border-[#C7BDA9] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] p-3.5 space-y-2">
            <label
              htmlFor="new-custom-category-input"
              className="block text-xs font-bold text-[#232925] dark:text-[#EDEBE4]"
            >
              Add a custom {txType} category for {profileMeta.label}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="new-custom-category-input"
                type="text"
                maxLength={MAX_CATEGORY_LENGTH}
                value={newCategoryName}
                onChange={(e) => {
                  setNewCategoryName(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCategory(newCategoryName);
                  }
                }}
                placeholder={
                  txType === 'expense'
                    ? 'e.g. Hostel Mess, Gym, Raw Materials'
                    : 'e.g. Stipend, Cashback, Client Advance'
                }
                className="flex-1 min-h-[40px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFDF9] dark:bg-[#141917] px-3 py-1.5 text-sm text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
              />
              <button
                type="button"
                disabled={!newCategoryName.trim()}
                onClick={() => handleAddCategory(newCategoryName)}
                className="cartoon-btn inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#1E6B4B] hover:bg-[#165239] disabled:opacity-50 px-3.5 py-1.5 text-xs font-bold text-[#FFFDF9] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {/* Custom Added Categories */}
          {customList.length > 0 && (
            <div className="space-y-2">
              <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                Your custom categories ({customList.length})
              </span>
              <div className="flex flex-wrap gap-2">
                {customList.map((cat) => (
                  <div
                    key={cat}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#232925] dark:border-[#74C69D] bg-[#E7F7EE] dark:bg-[#1B3529] pl-2.5 pr-1.5 py-1.5 text-xs font-bold text-[#1E6B4B] dark:text-[#8EE0B4]"
                  >
                    <CategoryIcon category={cat} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{cat}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustom(cat)}
                      aria-label={`Remove ${cat}`}
                      className="ml-0.5 rounded-lg p-0.5 text-[#9E3434] dark:text-[#EE9B9B] hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Built-in Presets Toggle Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                {profileMeta.label} preset options · tap to keep or hide
              </span>
              <button
                type="button"
                onClick={handleResetType}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#525B56] dark:text-[#9CA8A0] hover:text-[#1E6B4B] dark:hover:text-[#74C69D]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset defaults</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {basePresets.map((cat) => {
                const isHidden = hiddenList.some(
                  (h) => h.toLowerCase() === cat.toLowerCase(),
                );
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={!isHidden}
                    onClick={() => handleToggleBuiltIn(cat)}
                    className={`flex min-h-[42px] items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-left text-xs font-bold transition-colors ${
                      isHidden
                        ? 'border-[#E6DFD3] dark:border-[#28312C] bg-[#F7F3EA] dark:bg-[#141917] text-[#8E9690] dark:text-[#637069] line-through'
                        : 'border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#161B19] text-[#232925] dark:text-[#EDEBE4] hover:bg-[#FFF3D6] dark:hover:bg-[#222B27]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <CategoryIcon
                        category={cat}
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">{cat}</span>
                    </span>
                    {!isHidden && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-[#1E6B4B] dark:text-[#74C69D]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border-2 border-[#9E3434] bg-[#FCEAEA] dark:bg-[#381E1E] px-3.5 py-2.5 text-xs font-medium text-[#7D2828] dark:text-[#F0B4B4]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t-2 border-[#EDE7DB] dark:border-[#2C3631] px-5 py-3.5 bg-[#FFFBF2] dark:bg-[#161B19]">
          <span className="text-xs font-semibold text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
            {activeCount} active {txType} {activeCount === 1 ? 'category' : 'categories'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[40px] rounded-xl border-2 border-[#DFD7C8] dark:border-[#2F3A35] px-4 py-1.5 text-xs font-bold text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#222B27]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="cartoon-btn min-h-[40px] rounded-xl bg-[#1E6B4B] hover:bg-[#165239] disabled:opacity-60 px-4 py-1.5 text-xs font-bold text-[#FFFDF9]"
            >
              {saving ? 'Saving...' : `Save ${profileMeta.label} Categories`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
