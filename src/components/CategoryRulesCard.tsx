import {
  AlertCircle,
  Pencil,
  Plus,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  getDefaultCategoryForConfig,
  getEffectiveCategories,
  MAX_CUSTOM_CATEGORY_LENGTH,
  MAX_RULE_MATCH_LENGTH,
  MAX_VENDOR_LENGTH,
  MIN_RULE_MATCH_LENGTH,
  sanitizeVendor,
} from '../lib/formatters';
import type { CategoryRuleInput } from '../services/expenseService';
import {
  getCategoryMeta,
  LEDGER_PROFILES,
  LEDGER_PROFILE_META,
  type CategoryConfigRecord,
  type CategoryRuleRecord,
  type LedgerProfile,
  type TransactionCategory,
  type TransactionType,
} from '../types/expense';
import { CategoryIcon } from './CategoryIcon';

interface CategoryRulesCardProps {
  ledgerProfile: LedgerProfile;
  rules: CategoryRuleRecord[];
  onlineAccounts: string[];
  categoryConfigs?: Partial<Record<LedgerProfile, CategoryConfigRecord>>;
  loading: boolean;
  onSaveRule: (input: CategoryRuleInput) => Promise<void>;
  onUpdateRule: (ruleId: string, input: CategoryRuleInput) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
}

export function CategoryRulesCard({
  ledgerProfile,
  rules,
  onlineAccounts,
  categoryConfigs = {},
  loading,
  onSaveRule,
  onUpdateRule,
  onDeleteRule,
}: CategoryRulesCardProps) {
  const profileMeta = LEDGER_PROFILE_META[ledgerProfile];

  const [showAllModes, setShowAllModes] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingRule, setEditingRule] = useState<CategoryRuleRecord | null>(
    null,
  );
  const [deletingRule, setDeletingRule] = useState<CategoryRuleRecord | null>(
    null,
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  // Form state
  const [matchValue, setMatchValue] = useState('');
  const [formProfile, setFormProfile] = useState<LedgerProfile>(ledgerProfile);
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [category, setCategory] = useState<TransactionCategory>(
    profileMeta.defaultExpenseCategory,
  );
  const [customCategory, setCustomCategory] = useState('');
  const [vendor, setVendor] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openCreateModal = () => {
    setEditingRule(null);
    setMatchValue('');
    setFormProfile(ledgerProfile);
    setTxType('expense');
    setCategory(
      getDefaultCategoryForConfig(
        ledgerProfile,
        'expense',
        categoryConfigs[ledgerProfile],
      ),
    );
    setCustomCategory('');
    setVendor('');
    setFormError(null);
    setShowModal(true);
  };

  const openEditModal = (rule: CategoryRuleRecord) => {
    setEditingRule(rule);
    setMatchValue(rule.matchValue);
    setFormProfile(rule.ledgerProfile);
    setTxType(rule.type);
    setCategory(rule.category);
    setCustomCategory(rule.customCategory ?? '');
    setVendor(rule.vendor ?? '');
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const supportsCustom = category === 'Others' || category === 'Other Income';
    const trimmedCustom = customCategory.trim();
    const cleanVendor = sanitizeVendor(vendor);

    if (editingRule) {
      const cleaned = matchValue.trim().slice(0, MAX_RULE_MATCH_LENGTH);
      if (cleaned.length < MIN_RULE_MATCH_LENGTH) {
        setFormError(
          `Enter a UPI ID, account name, or payee keyword (at least ${MIN_RULE_MATCH_LENGTH} characters).`,
        );
        return;
      }

      setSaving(true);
      try {
        await onUpdateRule(editingRule.id, {
          matchValue: cleaned,
          ledgerProfile: formProfile,
          type: txType,
          category,
          customCategory:
            supportsCustom && trimmedCustom ? trimmedCustom : undefined,
          vendor: cleanVendor,
        });
        setShowModal(false);
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : 'Unable to save auto-tag rule.',
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    const tokens = matchValue
      .split(/[,\n]+/)
      .map((s) => s.trim().slice(0, MAX_RULE_MATCH_LENGTH))
      .filter((s) => s.length >= MIN_RULE_MATCH_LENGTH);

    if (tokens.length === 0) {
      setFormError(
        `Enter one or more UPI IDs, account names, or keywords (at least ${MIN_RULE_MATCH_LENGTH} characters each).`,
      );
      return;
    }

    setSaving(true);
    try {
      for (const token of tokens) {
        await onSaveRule({
          matchValue: token,
          ledgerProfile: formProfile,
          type: txType,
          category,
          customCategory:
            supportsCustom && trimmedCustom ? trimmedCustom : undefined,
          vendor: cleanVendor,
        });
      }
      setShowModal(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save auto-tag rule.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingRule) return;
    setBusyId(deletingRule.id);
    try {
      await onDeleteRule(deletingRule.id);
      setDeletingRule(null);
    } finally {
      setBusyId(null);
    }
  };

  const displayedRules = showAllModes
    ? rules
    : rules.filter((r) => r.ledgerProfile === ledgerProfile);
  const otherModesCount = rules.length - rules.filter((r) => r.ledgerProfile === ledgerProfile).length;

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

  return (
    <section
      aria-label="Permanent UPI ID and account category tags"
      className="cartoon-card rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#232925] dark:text-[#EDEBE4]">
            UPI &amp; Account Auto-Tags
          </h2>
          <p className="text-xs font-medium text-[#525B56] dark:text-[#9CA8A0]">
            Add as many UPI IDs, accounts, or keywords as you want — auto-tags matching previous and upcoming payments.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="cartoon-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#EAF2FF] dark:bg-[#1E2E3E] hover:bg-[#DCE9FC] dark:hover:bg-[#273B4F] px-3.5 py-1.5 text-xs font-bold text-[#2C5E8A] dark:text-[#98C5EB] whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Tag UPI / Account</span>
        </button>
      </div>

      {rules.length > 0 && otherModesCount > 0 && (
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#525B56] dark:text-[#9CA8A0] tabular-nums">
            Showing {displayedRules.length} of {rules.length} saved rule
            {rules.length === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            onClick={() => setShowAllModes((prev) => !prev)}
            className="font-bold text-[#1E6B4B] dark:text-[#74C69D] hover:underline underline-offset-2"
          >
            {showAllModes
              ? `Show ${profileMeta.label} only`
              : `Show all modes (+${otherModesCount})`}
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-2.5" aria-busy="true">
          <div className="h-14 w-full animate-pulse rounded-2xl bg-[#EDE7DB] dark:bg-[#232D27]" />
        </div>
      ) : displayedRules.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFBF2] dark:bg-[#161B19] px-4 py-6 text-center">
          <Tag
            className="mx-auto h-5 w-5 text-[#2C5E8A] dark:text-[#76B0E0]"
            aria-hidden="true"
          />
          <p className="mt-2 text-sm font-bold text-[#232925] dark:text-[#EDEBE4]">
            No {showAllModes ? '' : `${profileMeta.label.toLowerCase()} `}auto-tags saved yet
          </p>
          <p className="mt-1 text-xs text-[#525B56] dark:text-[#9CA8A0] max-w-sm mx-auto">
            Link a UPI ID (like zomato@okaxis) or online account to automatically pick its category during CSV uploads and manual entries.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[#F0EAE0] dark:divide-[#26302B]">
          {displayedRules.map((rule) => {
            const meta = getCategoryMeta(rule.category);
            const isBusy = busyId === rule.id;
            const categoryText = rule.customCategory
              ? `${meta.label} · ${rule.customCategory}`
              : meta.label;

            return (
              <li
                key={rule.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#232925]/25 dark:border-white/10 ${meta.iconBg} ${meta.iconText}`}
                  >
                    <CategoryIcon
                      category={rule.category}
                      className="h-4 w-4"
                      aria-hidden="true"
                    />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#232925] dark:text-[#EDEBE4] truncate">
                      {rule.matchValue}
                    </p>
                    <p className="mt-0.5 text-xs text-[#525B56] dark:text-[#9CA8A0] truncate">
                      {rule.type === 'income' ? 'Income' : 'Expense'} · {categoryText}
                      {rule.vendor ? ` · ${rule.vendor}` : ''} ·{' '}
                      {LEDGER_PROFILE_META[rule.ledgerProfile].label}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openEditModal(rule)}
                    aria-label={`Edit rule for ${rule.matchValue}`}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#525B56] dark:text-[#9CA8A0] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A] hover:text-[#232925] dark:hover:text-[#EDEBE4] transition-colors"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setDeletingRule(rule)}
                    aria-label={`Delete rule for ${rule.matchValue}`}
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

      {/* Create / Edit Rule Modal */}
      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="category-rule-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
        >
          <div className="cartoon-card w-full max-h-[92vh] overflow-y-auto sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#EAF2FF] dark:bg-[#1E2E3E] text-[#2C5E8A] dark:text-[#98C5EB]">
                  <Tag className="h-4 w-4" aria-hidden="true" />
                </span>
                <h3
                  id="category-rule-modal-title"
                  className="font-display text-lg font-bold text-[#232925] dark:text-[#EDEBE4]"
                >
                  {editingRule ? 'Edit Auto-Tag Rule' : 'Tag UPI ID or Account'}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close auto-tag dialog"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#525B56] hover:bg-[#FFF3D6] dark:hover:bg-[#242E2A]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="mt-4 space-y-4"
            >
              {/* UPI ID / Account Pattern */}
              <div>
                <label
                  htmlFor="rule-match-input"
                  className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                >
                  {editingRule
                    ? 'UPI ID, account name, or statement keyword'
                    : 'UPI ID(s), account names, or keywords (separate multiple with commas)'}
                </label>
                <input
                  id="rule-match-input"
                  type="text"
                  maxLength={editingRule ? MAX_RULE_MATCH_LENGTH : 400}
                  value={matchValue}
                  onChange={(e) => setMatchValue(e.target.value)}
                  placeholder="e.g. zomato@okaxis, swiggy@ybl, milkman@ybl"
                  required
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-2 text-sm font-medium text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                />
                {onlineAccounts.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-[#525B56] dark:text-[#9CA8A0]">
                      Your accounts:
                    </span>
                    {onlineAccounts.map((acc) => (
                      <button
                        key={acc}
                        type="button"
                        onClick={() => setMatchValue(acc)}
                        className={`rounded-lg border px-2 py-0.5 font-semibold transition-colors ${
                          matchValue.trim().toLowerCase() === acc.toLowerCase()
                            ? 'border-[#232925] bg-[#EAF2FF] text-[#2C5E8A] dark:bg-[#1E2E3E] dark:text-[#98C5EB]'
                            : 'border-[#DFD7C8] dark:border-[#2F3A35] bg-[#FFFDF9] dark:bg-[#1C2220] text-[#525B56] dark:text-[#9CA8A0]'
                        }`}
                      >
                        {acc}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Ledger Mode */}
              <div>
                <span className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]">
                  Assign to ledger mode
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

              {/* Transaction Type */}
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
                      className={`min-h-[38px] rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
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

              {/* Default Vendor Sub-Tag */}
              <div>
                <label
                  htmlFor="rule-vendor-input"
                  className="block text-xs font-bold text-[#525B56] dark:text-[#9CA8A0]"
                >
                  Default vendor / sub-tag (optional)
                </label>
                <input
                  id="rule-vendor-input"
                  type="text"
                  maxLength={MAX_VENDOR_LENGTH}
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                  placeholder="e.g. Zomato, Swiggy, Ramesh Kirana"
                  className="mt-1.5 w-full min-h-[40px] rounded-xl border-2 border-[#232925] dark:border-[#3A4640] bg-[#FFFBF2] dark:bg-[#141917] px-3 py-1.5 text-sm text-[#232925] dark:text-[#EDEBE4] focus:outline-none"
                />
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
                  {saving ? 'Saving...' : 'Save Permanent Tag'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Rule Confirmation */}
      {deletingRule && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-rule-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
        >
          <div className="cartoon-card w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1C2220] p-5 sm:p-6">
            <h3
              id="delete-rule-title"
              className="font-display text-lg font-bold text-[#232925] dark:text-[#EDEBE4]"
            >
              Remove Auto-Tag?
            </h3>
            <p className="mt-2 text-sm text-[#525B56] dark:text-[#B4BEB7]">
              Stop auto-tagging{' '}
              <span className="font-bold text-[#232925] dark:text-[#EDEBE4]">
                {deletingRule.matchValue}
              </span>{' '}
              for upcoming payments? Already updated transactions will stay as they are.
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
                {busyId === deletingRule.id ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
