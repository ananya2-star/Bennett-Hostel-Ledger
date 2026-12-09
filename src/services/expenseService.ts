import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  doesTransactionMatchRule,
  findMatchingCategoryRule,
} from '../lib/categoryRules';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import {
  DATE_REGEX,
  findFirstScheduledDate,
  getNextScheduledDate,
  getTodayLocalDate,
  inferLegacyLedgerProfile,
  isValidCategoryForType,
  isValidEntryKind,
  isValidLedgerProfile,
  isValidPaymentMethod,
  isValidRecurringFrequency,
  isValidTransactionType,
  isValidWalletPaymentMethod,
  MAX_RECURRING_TITLE_LENGTH,
  MAX_RULE_MATCH_LENGTH,
  MIN_RULE_MATCH_LENGTH,
  MONTH_KEY_REGEX,
  normalizeStoredCategory,
  sanitizeAmount,
  sanitizeCategoryList,
  sanitizeCustomCategory,
  sanitizeMinBalancesMap,
  sanitizeOnlineAccount,
  sanitizeOnlineAccountsList,
  sanitizeSettlementAccount,
  sanitizeSettlementAccountsList,
  sanitizeVendor,
} from '../lib/formatters';
import {
  getEffectiveEntryKind,
  type CategoryConfigRecord,
  type CategoryRuleRecord,
  type EntryKind,
  type ExpenseRecord,
  type LedgerProfile,
  type MonthlyBudgetRecord,
  type PaymentMethod,
  type RecurringFrequency,
  type RecurringTransactionRecord,
  type TransactionCategory,
  type TransactionType,
  type UserPreferences,
  type WalletPaymentMethod,
} from '../types/expense';

export async function ensureUserProfile(user: User): Promise<UserPreferences> {
  const profilePath = `users/${user.uid}`;
  const profileRef = doc(db, 'users', user.uid);

  const safeDisplayName = (
    user.displayName?.trim() ||
    user.email?.split('@')[0] ||
    'Ledger Member'
  ).slice(0, 100);
  const safeEmail = (user.email?.trim() || 'member@personalledger.app').slice(
    0,
    200,
  );

  let snap;
  try {
    snap = await getDoc(profileRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(profileRef, {
        uid: user.uid,
        displayName: safeDisplayName,
        email: safeEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, profilePath);
    }
    return {};
  }

  const existingData = snap.data();
  if (
    existingData?.displayName !== safeDisplayName ||
    existingData?.email !== safeEmail
  ) {
    try {
      await updateDoc(profileRef, {
        displayName: safeDisplayName,
        email: safeEmail,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, profilePath);
    }
  }

  const prefs: UserPreferences = {};
  if (existingData?.theme === 'light' || existingData?.theme === 'dark') {
    prefs.theme = existingData.theme;
  }
  if (typeof existingData?.deviceAlertsEnabled === 'boolean') {
    prefs.deviceAlertsEnabled = existingData.deviceAlertsEnabled;
  }
  if (
    typeof existingData?.lastSelectedMonth === 'string' &&
    MONTH_KEY_REGEX.test(existingData.lastSelectedMonth)
  ) {
    prefs.lastSelectedMonth = existingData.lastSelectedMonth;
  }
  if (
    typeof existingData?.ledgerProfile === 'string' &&
    isValidLedgerProfile(existingData.ledgerProfile)
  ) {
    prefs.ledgerProfile = existingData.ledgerProfile;
  }
  if (typeof existingData?.usesMultipleOnlineAccounts === 'boolean') {
    prefs.usesMultipleOnlineAccounts = existingData.usesMultipleOnlineAccounts;
  }
  if (Array.isArray(existingData?.onlineAccounts)) {
    prefs.onlineAccounts = sanitizeOnlineAccountsList(
      existingData.onlineAccounts,
    );
  }
  if (
    existingData?.onlineAccountMinBalances &&
    typeof existingData.onlineAccountMinBalances === 'object' &&
    !Array.isArray(existingData.onlineAccountMinBalances)
  ) {
    prefs.onlineAccountMinBalances = sanitizeMinBalancesMap(
      existingData.onlineAccountMinBalances,
    );
  }
  if (Array.isArray(existingData?.settlementAccounts)) {
    prefs.settlementAccounts = sanitizeSettlementAccountsList(
      existingData.settlementAccounts,
    );
  }
  return prefs;
}

export async function updateUserPreferences(
  userId: string,
  prefs: UserPreferences,
): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (prefs.theme === 'light' || prefs.theme === 'dark') {
    patch.theme = prefs.theme;
  }
  if (typeof prefs.deviceAlertsEnabled === 'boolean') {
    patch.deviceAlertsEnabled = prefs.deviceAlertsEnabled;
  }
  if (
    typeof prefs.lastSelectedMonth === 'string' &&
    MONTH_KEY_REGEX.test(prefs.lastSelectedMonth)
  ) {
    patch.lastSelectedMonth = prefs.lastSelectedMonth;
  }
  if (
    typeof prefs.ledgerProfile === 'string' &&
    isValidLedgerProfile(prefs.ledgerProfile)
  ) {
    patch.ledgerProfile = prefs.ledgerProfile;
  }
  if (typeof prefs.usesMultipleOnlineAccounts === 'boolean') {
    patch.usesMultipleOnlineAccounts = prefs.usesMultipleOnlineAccounts;
  }
  if (Array.isArray(prefs.onlineAccounts)) {
    patch.onlineAccounts = sanitizeOnlineAccountsList(prefs.onlineAccounts);
  }
  if (prefs.onlineAccountMinBalances !== undefined) {
    patch.onlineAccountMinBalances = sanitizeMinBalancesMap(
      prefs.onlineAccountMinBalances,
    );
  }
  if (Array.isArray(prefs.settlementAccounts)) {
    patch.settlementAccounts = sanitizeSettlementAccountsList(
      prefs.settlementAccounts,
    );
  }

  if (Object.keys(patch).length === 0) return;

  patch.updatedAt = serverTimestamp();
  const profilePath = `users/${userId}`;
  const profileRef = doc(db, 'users', userId);

  try {
    await updateDoc(profileRef, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, profilePath);
  }
}

const USER_SUBCOLLECTIONS = [
  'expenses',
  'budgets',
  'recurringTransactions',
  'categoryRules',
  'categoryConfigs',
] as const;

export async function deleteAllUserData(userId: string): Promise<void> {
  const BATCH_LIMIT = 400;

  for (const subcollection of USER_SUBCOLLECTIONS) {
    const colPath = `users/${userId}/${subcollection}`;
    const colRef = collection(db, 'users', userId, subcollection);

    while (true) {
      let snap;
      try {
        snap = await getDocs(
          query(colRef, where('userId', '==', userId), limit(BATCH_LIMIT)),
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, colPath);
      }

      if (snap.empty) {
        break;
      }

      const batch = writeBatch(db);
      for (const docSnap of snap.docs) {
        batch.delete(docSnap.ref);
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, colPath);
      }

      if (snap.docs.length < BATCH_LIMIT) {
        break;
      }
    }
  }

  const profilePath = `users/${userId}`;
  const profileRef = doc(db, 'users', userId);
  try {
    const profileSnap = await getDoc(profileRef);
    if (profileSnap.exists()) {
      await deleteDoc(profileRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, profilePath);
  }
}

export function subscribeUserExpenses(
  userId: string,
  onData: (expenses: ExpenseRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const expensesPath = `users/${userId}/expenses`;
  const q = query(
    collection(db, 'users', userId, 'expenses'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ExpenseRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const rawType = String(data.type ?? 'expense');
        const txType: TransactionType = isValidTransactionType(rawType)
          ? rawType
          : 'expense';

        const rawMethod = String(data.paymentMethod ?? '');
        const paymentMethod: PaymentMethod | null = isValidPaymentMethod(rawMethod)
          ? rawMethod
          : null;

        const onlineAccount =
          paymentMethod === 'Online' &&
          typeof data.onlineAccount === 'string' &&
          data.onlineAccount.trim()
            ? data.onlineAccount.trim()
            : undefined;

        const category = normalizeStoredCategory(
          txType,
          String(data.category ?? ''),
        );
        const customCategory =
          typeof data.customCategory === 'string' && data.customCategory.trim()
            ? data.customCategory.trim()
            : undefined;
        const vendor =
          typeof data.vendor === 'string' && data.vendor.trim()
            ? data.vendor.trim()
            : undefined;

        const rawProfile = String(data.ledgerProfile ?? '');
        const ledgerProfile: LedgerProfile = isValidLedgerProfile(rawProfile)
          ? rawProfile
          : inferLegacyLedgerProfile(category);

        const recurringId =
          typeof data.recurringId === 'string' && data.recurringId.trim()
            ? data.recurringId.trim()
            : undefined;

        const rawEntryKind = String(data.entryKind ?? 'standard');
        const entryKind: EntryKind = isValidEntryKind(rawEntryKind)
          ? rawEntryKind
          : paymentMethod === 'Contri'
            ? 'contri_they_paid'
            : 'standard';

        const settlementAccount = sanitizeSettlementAccount(
          typeof data.settlementAccount === 'string'
            ? data.settlementAccount
            : undefined,
        );

        const rawFromMethod = String(data.transferFromMethod ?? '');
        const transferFromMethod: WalletPaymentMethod | undefined =
          entryKind === 'account_transfer' &&
          isValidWalletPaymentMethod(rawFromMethod)
            ? rawFromMethod
            : undefined;
        const transferFromAccount =
          entryKind === 'account_transfer' &&
          transferFromMethod === 'Online' &&
          typeof data.transferFromAccount === 'string' &&
          data.transferFromAccount.trim()
            ? data.transferFromAccount.trim()
            : undefined;

        const rawToMethod = String(data.transferToMethod ?? '');
        const transferToMethod: WalletPaymentMethod | undefined =
          entryKind === 'account_transfer' &&
          isValidWalletPaymentMethod(rawToMethod)
            ? rawToMethod
            : undefined;
        const transferToAccount =
          entryKind === 'account_transfer' &&
          transferToMethod === 'Online' &&
          typeof data.transferToAccount === 'string' &&
          data.transferToAccount.trim()
            ? data.transferToAccount.trim()
            : undefined;

        const amountNum = Number(data.amount ?? 0);
        const rawCut =
          typeof data.cutOffsetAmount === 'number' &&
          Number.isFinite(data.cutOffsetAmount) &&
          data.cutOffsetAmount > 0
            ? Math.min(amountNum, data.cutOffsetAmount)
            : undefined;
        const cutGroupId =
          rawCut &&
          typeof data.cutGroupId === 'string' &&
          data.cutGroupId.trim()
            ? data.cutGroupId.trim()
            : undefined;

        return {
          id: d.id,
          userId: String(data.userId ?? userId),
          ledgerProfile,
          recurringId,
          type: txType,
          entryKind,
          settlementAccount,
          paymentMethod,
          onlineAccount,
          transferFromMethod,
          transferFromAccount,
          transferToMethod,
          transferToAccount,
          date: String(data.date ?? ''),
          monthKey: String(data.monthKey ?? ''),
          category,
          customCategory,
          vendor,
          amount: amountNum,
          cutOffsetAmount: rawCut,
          cutGroupId,
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, expensesPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export interface TransactionInput {
  ledgerProfile: LedgerProfile;
  type: TransactionType;
  entryKind?: EntryKind;
  settlementAccount?: string;
  paymentMethod: PaymentMethod;
  onlineAccount?: string;
  transferFromMethod?: WalletPaymentMethod;
  transferFromAccount?: string;
  transferToMethod?: WalletPaymentMethod;
  transferToAccount?: string;
  date: string;
  category: TransactionCategory;
  customCategory?: string;
  vendor?: string;
  amount: number;
}

function validateContriConsistency(
  entryKind: EntryKind,
  paymentMethod: PaymentMethod,
  settlementAccount?: string,
): string | undefined {
  const cleanSettlement = sanitizeSettlementAccount(settlementAccount);

  if (entryKind === 'account_transfer') {
    if (!isValidWalletPaymentMethod(paymentMethod)) {
      throw new Error('Transfers must move between Cash and Online accounts.');
    }
    return undefined;
  }

  if (entryKind === 'contri_they_paid') {
    if (!cleanSettlement) {
      throw new Error(
        'Enter the person or settlement account who paid on your behalf.',
      );
    }
    if (paymentMethod !== 'Contri') {
      throw new Error(
        'Entries paid by someone else must use Contri payment method.',
      );
    }
    return cleanSettlement;
  }

  if (
    entryKind === 'contri_i_paid' ||
    entryKind === 'settlement_paid' ||
    entryKind === 'settlement_received'
  ) {
    if (!cleanSettlement) {
      throw new Error('Select a person or settlement account.');
    }
    if (!isValidWalletPaymentMethod(paymentMethod)) {
      throw new Error('Choose Cash or Online for this payment.');
    }
    return cleanSettlement;
  }

  if (paymentMethod === 'Contri') {
    throw new Error('Select Cash or Online for regular transactions.');
  }
  return undefined;
}

function validateTransferDetails(
  entryKind: EntryKind,
  input: TransactionInput,
): {
  transferFromMethod?: WalletPaymentMethod;
  transferFromAccount?: string;
  transferToMethod?: WalletPaymentMethod;
  transferToAccount?: string;
} {
  if (entryKind !== 'account_transfer') {
    return {};
  }

  const fromMethod = input.transferFromMethod;
  const toMethod = input.transferToMethod;

  if (
    !fromMethod ||
    !isValidWalletPaymentMethod(fromMethod) ||
    !toMethod ||
    !isValidWalletPaymentMethod(toMethod)
  ) {
    throw new Error('Choose valid From and To wallet methods for this transfer.');
  }

  if (input.paymentMethod !== fromMethod) {
    throw new Error('Transfer payment method must match the source account.');
  }

  const cleanFromAccount = sanitizeOnlineAccount(
    fromMethod,
    input.transferFromAccount ?? input.onlineAccount,
  );
  const cleanToAccount = sanitizeOnlineAccount(
    toMethod,
    input.transferToAccount,
  );

  if (fromMethod === 'Cash' && toMethod === 'Cash') {
    throw new Error('Source and destination accounts cannot both be Cash.');
  }

  if (
    fromMethod === 'Online' &&
    toMethod === 'Online' &&
    (cleanFromAccount ?? '').toLowerCase() ===
      (cleanToAccount ?? '').toLowerCase()
  ) {
    throw new Error(
      'Choose two different online accounts (or transfer between Cash and Online).',
    );
  }

  return {
    transferFromMethod: fromMethod,
    transferFromAccount: cleanFromAccount,
    transferToMethod: toMethod,
    transferToAccount: cleanToAccount,
  };
}

export async function addExpense(
  userId: string,
  input: TransactionInput,
): Promise<void> {
  if (!isValidLedgerProfile(input.ledgerProfile)) {
    throw new Error('Please select a valid ledger mode.');
  }
  if (!isValidTransactionType(input.type)) {
    throw new Error('Please choose Expense or Income.');
  }
  if (!isValidPaymentMethod(input.paymentMethod)) {
    throw new Error('Please choose a valid payment method.');
  }
  const entryKind: EntryKind = input.entryKind ?? 'standard';
  if (!isValidEntryKind(entryKind)) {
    throw new Error('Invalid entry type.');
  }
  const effectiveType: TransactionType =
    entryKind === 'account_transfer' ? 'expense' : input.type;
  const cleanSettlementAccount = validateContriConsistency(
    entryKind,
    input.paymentMethod,
    input.settlementAccount,
  );
  const transferDetails = validateTransferDetails(entryKind, input);
  if (!DATE_REGEX.test(input.date)) {
    throw new Error('Please choose a valid date.');
  }
  if (!isValidCategoryForType(effectiveType, input.category)) {
    throw new Error('Please select a valid category.');
  }
  const cleanAmount = sanitizeAmount(input.amount);
  if (cleanAmount === null) {
    throw new Error('Amount must be between ₹0.01 and ₹1,00,00,000.');
  }

  const monthKey = input.date.slice(0, 7);
  if (!MONTH_KEY_REGEX.test(monthKey)) {
    throw new Error('Invalid month derived from date.');
  }

  const cleanCategory =
    entryKind === 'account_transfer'
      ? 'Account Transfer'
      : input.category.trim().slice(0, 40);
  const cleanCustom = sanitizeCustomCategory(
    cleanCategory,
    input.customCategory,
  );
  const cleanVendor = sanitizeVendor(input.vendor);
  const cleanOnlineAccount =
    entryKind === 'account_transfer'
      ? transferDetails.transferFromAccount
      : sanitizeOnlineAccount(input.paymentMethod, input.onlineAccount);

  const colRef = collection(db, 'users', userId, 'expenses');
  const newDocRef = doc(colRef);
  const path = `users/${userId}/expenses/${newDocRef.id}`;

  const payload: Record<string, unknown> = {
    userId,
    ledgerProfile: input.ledgerProfile,
    type: effectiveType,
    paymentMethod: input.paymentMethod,
    date: input.date,
    monthKey,
    category: cleanCategory,
    amount: cleanAmount,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (entryKind !== 'standard') {
    payload.entryKind = entryKind;
  }
  if (cleanSettlementAccount) {
    payload.settlementAccount = cleanSettlementAccount;
  }
  if (transferDetails.transferFromMethod) {
    payload.transferFromMethod = transferDetails.transferFromMethod;
  }
  if (transferDetails.transferFromAccount) {
    payload.transferFromAccount = transferDetails.transferFromAccount;
  }
  if (transferDetails.transferToMethod) {
    payload.transferToMethod = transferDetails.transferToMethod;
  }
  if (transferDetails.transferToAccount) {
    payload.transferToAccount = transferDetails.transferToAccount;
  }
  if (cleanCustom) {
    payload.customCategory = cleanCustom;
  }
  if (cleanVendor) {
    payload.vendor = cleanVendor;
  }
  if (cleanOnlineAccount) {
    payload.onlineAccount = cleanOnlineAccount;
  }

  try {
    await setDoc(newDocRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function batchImportExpenses(
  userId: string,
  inputs: TransactionInput[],
): Promise<number> {
  const validatedPayloads: Record<string, unknown>[] = [];

  for (const input of inputs) {
    if (!isValidLedgerProfile(input.ledgerProfile)) continue;
    if (!isValidTransactionType(input.type)) continue;
    if (!isValidPaymentMethod(input.paymentMethod)) continue;
    if (!DATE_REGEX.test(input.date)) continue;

    const entryKind: EntryKind = input.entryKind ?? 'standard';
    if (!isValidEntryKind(entryKind)) continue;
    const effectiveType: TransactionType =
      entryKind === 'account_transfer' ? 'expense' : input.type;

    if (!isValidCategoryForType(effectiveType, input.category)) continue;

    const cleanAmount = sanitizeAmount(input.amount);
    if (cleanAmount === null) continue;

    const monthKey = input.date.slice(0, 7);
    if (!MONTH_KEY_REGEX.test(monthKey)) continue;

    let cleanSettlementAccount: string | undefined;
    let transferDetails: ReturnType<typeof validateTransferDetails>;
    try {
      cleanSettlementAccount = validateContriConsistency(
        entryKind,
        input.paymentMethod,
        input.settlementAccount,
      );
      transferDetails = validateTransferDetails(entryKind, input);
    } catch {
      continue;
    }

    const cleanCategory =
      entryKind === 'account_transfer'
        ? 'Account Transfer'
        : input.category.trim().slice(0, 40);
    const cleanCustom = sanitizeCustomCategory(
      cleanCategory,
      input.customCategory,
    );
    const cleanVendor = sanitizeVendor(input.vendor);
    const cleanOnlineAccount =
      entryKind === 'account_transfer'
        ? transferDetails.transferFromAccount
        : sanitizeOnlineAccount(input.paymentMethod, input.onlineAccount);

    const payload: Record<string, unknown> = {
      userId,
      ledgerProfile: input.ledgerProfile,
      type: effectiveType,
      paymentMethod: input.paymentMethod,
      date: input.date,
      monthKey,
      category: cleanCategory,
      amount: cleanAmount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (entryKind !== 'standard') {
      payload.entryKind = entryKind;
    }
    if (cleanSettlementAccount) {
      payload.settlementAccount = cleanSettlementAccount;
    }
    if (transferDetails.transferFromMethod) {
      payload.transferFromMethod = transferDetails.transferFromMethod;
    }
    if (transferDetails.transferFromAccount) {
      payload.transferFromAccount = transferDetails.transferFromAccount;
    }
    if (transferDetails.transferToMethod) {
      payload.transferToMethod = transferDetails.transferToMethod;
    }
    if (transferDetails.transferToAccount) {
      payload.transferToAccount = transferDetails.transferToAccount;
    }
    if (cleanCustom) {
      payload.customCategory = cleanCustom;
    }
    if (cleanVendor) {
      payload.vendor = cleanVendor;
    }
    if (cleanOnlineAccount) {
      payload.onlineAccount = cleanOnlineAccount;
    }

    validatedPayloads.push(payload);
  }

  if (validatedPayloads.length === 0) {
    throw new Error('No valid transactions were found to import.');
  }

  const colRef = collection(db, 'users', userId, 'expenses');
  const collectionPath = `users/${userId}/expenses`;
  const CHUNK_SIZE = 400;

  try {
    for (let i = 0; i < validatedPayloads.length; i += CHUNK_SIZE) {
      const chunk = validatedPayloads.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const payload of chunk) {
        const docRef = doc(colRef);
        batch.set(docRef, payload);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionPath);
  }

  return validatedPayloads.length;
}

export async function updateExpense(
  userId: string,
  expenseId: string,
  input: TransactionInput,
  options?: { existingCutOffsetAmount?: number },
): Promise<void> {
  if (!isValidLedgerProfile(input.ledgerProfile)) {
    throw new Error('Please choose a valid ledger mode.');
  }
  if (!isValidTransactionType(input.type)) {
    throw new Error('Please choose Expense or Income.');
  }
  if (!isValidPaymentMethod(input.paymentMethod)) {
    throw new Error('Please choose a valid payment method.');
  }
  const entryKind: EntryKind = input.entryKind ?? 'standard';
  if (!isValidEntryKind(entryKind)) {
    throw new Error('Invalid entry type.');
  }
  const effectiveType: TransactionType =
    entryKind === 'account_transfer' ? 'expense' : input.type;
  const cleanSettlementAccount = validateContriConsistency(
    entryKind,
    input.paymentMethod,
    input.settlementAccount,
  );
  const transferDetails = validateTransferDetails(entryKind, input);
  if (!DATE_REGEX.test(input.date)) {
    throw new Error('Please choose a valid date.');
  }
  if (!isValidCategoryForType(effectiveType, input.category)) {
    throw new Error('Please select a valid category.');
  }
  const cleanAmount = sanitizeAmount(input.amount);
  if (cleanAmount === null) {
    throw new Error('Amount must be between ₹0.01 and ₹1,00,00,000.');
  }

  const monthKey = input.date.slice(0, 7);
  const path = `users/${userId}/expenses/${expenseId}`;
  const docRef = doc(db, 'users', userId, 'expenses', expenseId);

  const cleanCategory =
    entryKind === 'account_transfer'
      ? 'Account Transfer'
      : input.category.trim().slice(0, 40);
  const cleanCustom = sanitizeCustomCategory(
    cleanCategory,
    input.customCategory,
  );
  const cleanVendor = sanitizeVendor(input.vendor);
  const cleanOnlineAccount =
    entryKind === 'account_transfer'
      ? transferDetails.transferFromAccount
      : sanitizeOnlineAccount(input.paymentMethod, input.onlineAccount);

  const updatePayload: Record<string, unknown> = {
    ledgerProfile: input.ledgerProfile,
    type: effectiveType,
    entryKind: entryKind === 'standard' ? deleteField() : entryKind,
    settlementAccount: cleanSettlementAccount
      ? cleanSettlementAccount
      : deleteField(),
    paymentMethod: input.paymentMethod,
    onlineAccount: cleanOnlineAccount ? cleanOnlineAccount : deleteField(),
    transferFromMethod: transferDetails.transferFromMethod
      ? transferDetails.transferFromMethod
      : deleteField(),
    transferFromAccount: transferDetails.transferFromAccount
      ? transferDetails.transferFromAccount
      : deleteField(),
    transferToMethod: transferDetails.transferToMethod
      ? transferDetails.transferToMethod
      : deleteField(),
    transferToAccount: transferDetails.transferToAccount
      ? transferDetails.transferToAccount
      : deleteField(),
    date: input.date,
    monthKey,
    category: cleanCategory,
    customCategory: cleanCustom ? cleanCustom : deleteField(),
    vendor: cleanVendor ? cleanVendor : deleteField(),
    amount: cleanAmount,
    updatedAt: serverTimestamp(),
  };

  if (
    entryKind !== 'standard' ||
    (options?.existingCutOffsetAmount &&
      options.existingCutOffsetAmount > cleanAmount)
  ) {
    updatePayload.cutOffsetAmount = deleteField();
    updatePayload.cutGroupId = deleteField();
  }

  try {
    await updateDoc(docRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cutTransactionsBatch(
  userId: string,
  allocations: Array<{ id: string; nextCutOffsetAmount: number }>,
  cutGroupId: string,
): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cutGroupId)) {
    throw new Error('Invalid cut group identifier.');
  }
  const validAllocations = allocations.filter(
    (item) => item.id && item.nextCutOffsetAmount > 0,
  );
  if (validAllocations.length === 0) {
    throw new Error('Select matching expense and income transactions to cut.');
  }

  const collectionPath = `users/${userId}/expenses`;
  const CHUNK_SIZE = 400;

  try {
    for (let i = 0; i < validAllocations.length; i += CHUNK_SIZE) {
      const chunk = validAllocations.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const docRef = doc(db, 'users', userId, 'expenses', item.id);
        batch.update(docRef, {
          cutOffsetAmount: Math.round(item.nextCutOffsetAmount * 100) / 100,
          cutGroupId,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionPath);
  }
}

export async function uncutTransactionsBatch(
  userId: string,
  expenseIds: string[],
): Promise<void> {
  const uniqueIds = Array.from(new Set(expenseIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const collectionPath = `users/${userId}/expenses`;
  const CHUNK_SIZE = 400;

  try {
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const id of chunk) {
        const docRef = doc(db, 'users', userId, 'expenses', id);
        batch.update(docRef, {
          cutOffsetAmount: deleteField(),
          cutGroupId: deleteField(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionPath);
  }
}

export async function deleteExpense(
  userId: string,
  expenseId: string,
): Promise<void> {
  const path = `users/${userId}/expenses/${expenseId}`;
  const docRef = doc(db, 'users', userId, 'expenses', expenseId);

  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeMonthlyBudget(
  userId: string,
  monthKey: string,
  ledgerProfile: LedgerProfile,
  onData: (budget: MonthlyBudgetRecord | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const budgetId = `${monthKey}__${ledgerProfile}`;
  const path = `users/${userId}/budgets/${budgetId}`;
  const budgetRef = doc(db, 'users', userId, 'budgets', budgetId);

  let active = true;

  const unsubscribe = onSnapshot(
    budgetRef,
    (snapshot) => {
      if (!active) return;
      if (snapshot.exists()) {
        const data = snapshot.data();
        onData({
          userId: String(data.userId ?? userId),
          monthKey: String(data.monthKey ?? monthKey),
          ledgerProfile,
          amount: Number(data.amount ?? 0),
          alertThresholdPct:
            typeof data.alertThresholdPct === 'number' &&
            data.alertThresholdPct >= 50 &&
            data.alertThresholdPct <= 100
              ? data.alertThresholdPct
              : 80,
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        });
        return;
      }

      // Backward compatibility: check legacy month-only doc for Student mode
      if (ledgerProfile === 'student') {
        const legacyRef = doc(db, 'users', userId, 'budgets', monthKey);
        void getDoc(legacyRef)
          .then((legacySnap) => {
            if (!active) return;
            if (!legacySnap.exists()) {
              onData(null);
              return;
            }
            const data = legacySnap.data();
            onData({
              userId: String(data.userId ?? userId),
              monthKey: String(data.monthKey ?? monthKey),
              ledgerProfile: 'student',
              amount: Number(data.amount ?? 0),
              alertThresholdPct:
                typeof data.alertThresholdPct === 'number' &&
                data.alertThresholdPct >= 50 &&
                data.alertThresholdPct <= 100
                  ? data.alertThresholdPct
                  : 80,
              createdAt: data.createdAt ?? null,
              updatedAt: data.updatedAt ?? null,
            });
          })
          .catch(() => {
            if (active) onData(null);
          });
      } else {
        onData(null);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );

  return () => {
    active = false;
    unsubscribe();
  };
}

export async function saveMonthlyBudget(
  userId: string,
  monthKey: string,
  ledgerProfile: LedgerProfile,
  amount: number | null,
  alertThresholdPct = 80,
): Promise<void> {
  if (!MONTH_KEY_REGEX.test(monthKey)) {
    throw new Error('Invalid month key.');
  }
  if (!isValidLedgerProfile(ledgerProfile)) {
    throw new Error('Invalid ledger mode.');
  }

  const safeThreshold = Math.min(
    100,
    Math.max(50, Math.round(alertThresholdPct)),
  );

  const budgetId = `${monthKey}__${ledgerProfile}`;
  const path = `users/${userId}/budgets/${budgetId}`;
  const budgetRef = doc(db, 'users', userId, 'budgets', budgetId);

  if (amount === null || amount <= 0) {
    try {
      const snap = await getDoc(budgetRef);
      if (snap.exists()) {
        await deleteDoc(budgetRef);
      }
      if (ledgerProfile === 'student') {
        const legacyRef = doc(db, 'users', userId, 'budgets', monthKey);
        const legacySnap = await getDoc(legacyRef);
        if (legacySnap.exists()) {
          await deleteDoc(legacyRef);
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
    return;
  }

  const cleanAmount = sanitizeAmount(amount);
  if (cleanAmount === null) {
    throw new Error('Budget must be between ₹1 and ₹1,00,00,000.');
  }

  let snap;
  try {
    snap = await getDoc(budgetRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    try {
      await setDoc(budgetRef, {
        userId,
        monthKey,
        ledgerProfile,
        amount: cleanAmount,
        alertThresholdPct: safeThreshold,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(budgetRef, {
        ledgerProfile,
        amount: cleanAmount,
        alertThresholdPct: safeThreshold,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export interface RecurringTransactionInput {
  ledgerProfile: LedgerProfile;
  title: string;
  type: TransactionType;
  paymentMethod: PaymentMethod;
  onlineAccount?: string;
  category: TransactionCategory;
  customCategory?: string;
  vendor?: string;
  amount: number;
  frequency: RecurringFrequency;
  dayOfMonth?: number;
  dayOfWeek?: number;
  startDate: string;
  active: boolean;
}

export function subscribeRecurringTransactions(
  userId: string,
  onData: (items: RecurringTransactionRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const recPath = `users/${userId}/recurringTransactions`;
  const q = query(
    collection(db, 'users', userId, 'recurringTransactions'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: RecurringTransactionRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const rawType = String(data.type ?? 'expense');
        const txType: TransactionType = isValidTransactionType(rawType)
          ? rawType
          : 'expense';

        const rawMethod = String(data.paymentMethod ?? 'Online');
        const paymentMethod: PaymentMethod = isValidPaymentMethod(rawMethod)
          ? rawMethod
          : 'Online';

        const rawProfile = String(data.ledgerProfile ?? 'student');
        const ledgerProfile: LedgerProfile = isValidLedgerProfile(rawProfile)
          ? rawProfile
          : 'student';

        const rawFreq = String(data.frequency ?? 'monthly');
        const frequency: RecurringFrequency = isValidRecurringFrequency(rawFreq)
          ? rawFreq
          : 'monthly';

        const category = normalizeStoredCategory(
          txType,
          String(data.category ?? ''),
        );
        const customCategory =
          typeof data.customCategory === 'string' && data.customCategory.trim()
            ? data.customCategory.trim()
            : undefined;
        const vendor =
          typeof data.vendor === 'string' && data.vendor.trim()
            ? data.vendor.trim()
            : undefined;
        const onlineAccount =
          paymentMethod === 'Online' &&
          typeof data.onlineAccount === 'string' &&
          data.onlineAccount.trim()
            ? data.onlineAccount.trim()
            : undefined;

        return {
          id: d.id,
          userId: String(data.userId ?? userId),
          ledgerProfile,
          title: String(data.title ?? category),
          type: txType,
          paymentMethod,
          onlineAccount,
          category,
          customCategory,
          vendor,
          amount: Number(data.amount ?? 0),
          frequency,
          dayOfMonth:
            frequency === 'monthly' && typeof data.dayOfMonth === 'number'
              ? data.dayOfMonth
              : undefined,
          dayOfWeek:
            frequency === 'weekly' && typeof data.dayOfWeek === 'number'
              ? data.dayOfWeek
              : undefined,
          startDate: String(data.startDate ?? getTodayLocalDate()),
          nextRunDate: String(data.nextRunDate ?? getTodayLocalDate()),
          lastRunDate:
            typeof data.lastRunDate === 'string' && DATE_REGEX.test(data.lastRunDate)
              ? data.lastRunDate
              : undefined,
          active: data.active !== false,
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });

      list.sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return a.nextRunDate.localeCompare(b.nextRunDate);
      });

      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, recPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

function validateRecurringInput(input: RecurringTransactionInput) {
  if (!isValidLedgerProfile(input.ledgerProfile)) {
    throw new Error('Please choose a valid ledger mode.');
  }
  const cleanTitle = input.title.trim().slice(0, MAX_RECURRING_TITLE_LENGTH);
  if (!cleanTitle) {
    throw new Error('Please enter a short name for this recurring bill or income.');
  }
  if (!isValidTransactionType(input.type)) {
    throw new Error('Please choose Expense or Income.');
  }
  if (!isValidPaymentMethod(input.paymentMethod)) {
    throw new Error('Please choose Cash or Online.');
  }
  if (!isValidCategoryForType(input.type, input.category)) {
    throw new Error('Please choose a valid category.');
  }
  const cleanAmount = sanitizeAmount(input.amount);
  if (cleanAmount === null) {
    throw new Error('Amount must be between ₹0.01 and ₹1,00,00,000.');
  }
  if (!isValidRecurringFrequency(input.frequency)) {
    throw new Error('Frequency must be Weekly or Monthly.');
  }
  if (!DATE_REGEX.test(input.startDate)) {
    throw new Error('Please choose a valid start date.');
  }

  let dayOfMonth: number | undefined;
  let dayOfWeek: number | undefined;

  if (input.frequency === 'monthly') {
    const dom = Math.round(Number(input.dayOfMonth ?? 1));
    if (!Number.isInteger(dom) || dom < 1 || dom > 31) {
      throw new Error('Day of month must be between 1 and 31.');
    }
    dayOfMonth = dom;
  } else {
    const dow = Math.round(Number(input.dayOfWeek ?? 1));
    if (!Number.isInteger(dow) || dow < 0 || dow > 6) {
      throw new Error('Please choose a valid day of the week.');
    }
    dayOfWeek = dow;
  }

  return {
    cleanTitle,
    cleanAmount,
    dayOfMonth,
    dayOfWeek,
    cleanCustom: sanitizeCustomCategory(input.category, input.customCategory),
    cleanVendor: sanitizeVendor(input.vendor),
    cleanOnlineAccount: sanitizeOnlineAccount(
      input.paymentMethod,
      input.onlineAccount,
    ),
  };
}

export async function addRecurringTransaction(
  userId: string,
  input: RecurringTransactionInput,
): Promise<string> {
  const {
    cleanTitle,
    cleanAmount,
    dayOfMonth,
    dayOfWeek,
    cleanCustom,
    cleanVendor,
    cleanOnlineAccount,
  } = validateRecurringInput(input);

  const nextRunDate = findFirstScheduledDate(
    input.startDate,
    input.frequency,
    dayOfMonth,
    dayOfWeek,
  );

  const colRef = collection(db, 'users', userId, 'recurringTransactions');
  const newDocRef = doc(colRef);
  const path = `users/${userId}/recurringTransactions/${newDocRef.id}`;

  const payload: Record<string, unknown> = {
    userId,
    ledgerProfile: input.ledgerProfile,
    title: cleanTitle,
    type: input.type,
    paymentMethod: input.paymentMethod,
    category: input.category,
    amount: cleanAmount,
    frequency: input.frequency,
    startDate: input.startDate,
    nextRunDate,
    active: input.active,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.frequency === 'monthly' && dayOfMonth !== undefined) {
    payload.dayOfMonth = dayOfMonth;
  }
  if (input.frequency === 'weekly' && dayOfWeek !== undefined) {
    payload.dayOfWeek = dayOfWeek;
  }
  if (cleanCustom) {
    payload.customCategory = cleanCustom;
  }
  if (cleanVendor) {
    payload.vendor = cleanVendor;
  }
  if (cleanOnlineAccount) {
    payload.onlineAccount = cleanOnlineAccount;
  }

  try {
    await setDoc(newDocRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return newDocRef.id;
}

export async function updateRecurringTransaction(
  userId: string,
  recurringId: string,
  input: RecurringTransactionInput,
  existingLastRunDate?: string,
): Promise<void> {
  const {
    cleanTitle,
    cleanAmount,
    dayOfMonth,
    dayOfWeek,
    cleanCustom,
    cleanVendor,
    cleanOnlineAccount,
  } = validateRecurringInput(input);

  let nextRunDate = findFirstScheduledDate(
    input.startDate,
    input.frequency,
    dayOfMonth,
    dayOfWeek,
  );
  let guard = 0;
  while (
    existingLastRunDate &&
    nextRunDate <= existingLastRunDate &&
    guard < 120
  ) {
    nextRunDate = getNextScheduledDate(
      nextRunDate,
      input.frequency,
      dayOfMonth,
      dayOfWeek,
    );
    guard += 1;
  }

  const path = `users/${userId}/recurringTransactions/${recurringId}`;
  const docRef = doc(db, 'users', userId, 'recurringTransactions', recurringId);

  try {
    await updateDoc(docRef, {
      ledgerProfile: input.ledgerProfile,
      title: cleanTitle,
      type: input.type,
      paymentMethod: input.paymentMethod,
      onlineAccount: cleanOnlineAccount ? cleanOnlineAccount : deleteField(),
      category: input.category,
      customCategory: cleanCustom ? cleanCustom : deleteField(),
      vendor: cleanVendor ? cleanVendor : deleteField(),
      amount: cleanAmount,
      frequency: input.frequency,
      dayOfMonth:
        input.frequency === 'monthly' && dayOfMonth !== undefined
          ? dayOfMonth
          : deleteField(),
      dayOfWeek:
        input.frequency === 'weekly' && dayOfWeek !== undefined
          ? dayOfWeek
          : deleteField(),
      startDate: input.startDate,
      nextRunDate,
      active: input.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleRecurringActive(
  userId: string,
  rule: RecurringTransactionRecord,
  active: boolean,
): Promise<void> {
  const path = `users/${userId}/recurringTransactions/${rule.id}`;
  const docRef = doc(db, 'users', userId, 'recurringTransactions', rule.id);
  const today = getTodayLocalDate();

  const patch: Record<string, unknown> = {
    active,
    updatedAt: serverTimestamp(),
  };

  if (active && rule.nextRunDate < today) {
    patch.nextRunDate = findFirstScheduledDate(
      today,
      rule.frequency,
      rule.dayOfMonth,
      rule.dayOfWeek,
    );
  }

  try {
    await updateDoc(docRef, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRecurringTransaction(
  userId: string,
  recurringId: string,
): Promise<void> {
  const path = `users/${userId}/recurringTransactions/${recurringId}`;
  const docRef = doc(db, 'users', userId, 'recurringTransactions', recurringId);

  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface AutoPostResult {
  postedCount: number;
  postedTitles: string[];
}

/**
 * Automatically posts all due recurring transactions up to today using deterministic
 * expense IDs (`rec_<recurringId>_<YYYY-MM-DD>`) so duplicate entries can never occur.
 */
export async function processDueRecurringTransactions(
  userId: string,
  rules: RecurringTransactionRecord[],
  existingExpenseIds: Set<string>,
  todayIso: string = getTodayLocalDate(),
  categoryRules: CategoryRuleRecord[] = [],
): Promise<AutoPostResult> {
  const dueRules = rules.filter(
    (rule) =>
      rule.active &&
      DATE_REGEX.test(rule.nextRunDate) &&
      rule.nextRunDate <= todayIso,
  );

  if (dueRules.length === 0) {
    return { postedCount: 0, postedTitles: [] };
  }

  const MAX_CATCHUP_OCCURRENCES = 24;
  let batch = writeBatch(db);
  let opCount = 0;
  let postedCount = 0;
  const postedTitles: string[] = [];

  const flushIfNeeded = async (force = false) => {
    if (opCount >= 400 || (force && opCount > 0)) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  };

  try {
    for (const rule of dueRules) {
      let cursor = rule.nextRunDate;
      let steps = 0;
      let latestPostedDate = rule.lastRunDate;
      let rulePostedAny = false;

      const matchedAutoTag =
        findMatchingCategoryRule(
          categoryRules,
          rule.type,
          {
            narration: rule.title,
            onlineAccount: rule.onlineAccount,
            customCategory: rule.customCategory,
          },
          rule.ledgerProfile,
        ) ??
        findMatchingCategoryRule(categoryRules, rule.type, {
          narration: rule.title,
          onlineAccount: rule.onlineAccount,
          customCategory: rule.customCategory,
        });

      const targetProfile = matchedAutoTag
        ? matchedAutoTag.ledgerProfile
        : rule.ledgerProfile;
      const targetCategory = matchedAutoTag
        ? matchedAutoTag.category
        : rule.category;

      while (cursor <= todayIso && steps < MAX_CATCHUP_OCCURRENCES) {
        const deterministicId = `rec_${rule.id}_${cursor}`;
        if (!existingExpenseIds.has(deterministicId)) {
          const expenseRef = doc(db, 'users', userId, 'expenses', deterministicId);
          const cleanCustom = sanitizeCustomCategory(
            targetCategory,
            matchedAutoTag?.customCategory ?? rule.customCategory,
          );
          const customNote =
            cleanCustom ||
            (targetCategory === 'Others' || targetCategory === 'Other Income'
              ? rule.title
              : undefined);
          const cleanVendor = sanitizeVendor(
            matchedAutoTag?.vendor || rule.vendor || rule.title,
          );
          const cleanOnlineAccount = sanitizeOnlineAccount(
            rule.paymentMethod,
            rule.onlineAccount,
          );

          const expensePayload: Record<string, unknown> = {
            userId,
            ledgerProfile: targetProfile,
            recurringId: rule.id,
            type: rule.type,
            paymentMethod: rule.paymentMethod,
            date: cursor,
            monthKey: cursor.slice(0, 7),
            category: targetCategory,
            amount: rule.amount,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          if (customNote) {
            expensePayload.customCategory = customNote;
          }
          if (cleanVendor) {
            expensePayload.vendor = cleanVendor;
          }
          if (cleanOnlineAccount) {
            expensePayload.onlineAccount = cleanOnlineAccount;
          }

          batch.set(expenseRef, expensePayload);
          existingExpenseIds.add(deterministicId);
          opCount += 1;
          postedCount += 1;
          rulePostedAny = true;
          await flushIfNeeded();
        }

        latestPostedDate = cursor;
        cursor = getNextScheduledDate(
          cursor,
          rule.frequency,
          rule.dayOfMonth,
          rule.dayOfWeek,
        );
        steps += 1;
      }

      // If more than MAX_CATCHUP_OCCURRENCES were overdue, fast-forward nextRunDate past today
      while (cursor <= todayIso) {
        cursor = getNextScheduledDate(
          cursor,
          rule.frequency,
          rule.dayOfMonth,
          rule.dayOfWeek,
        );
      }

      if (rulePostedAny || cursor !== rule.nextRunDate) {
        const ruleRef = doc(
          db,
          'users',
          userId,
          'recurringTransactions',
          rule.id,
        );
        const ruleUpdate: Record<string, unknown> = {
          nextRunDate: cursor,
          updatedAt: serverTimestamp(),
        };
        if (latestPostedDate) {
          ruleUpdate.lastRunDate = latestPostedDate;
        }
        batch.update(ruleRef, ruleUpdate);
        opCount += 1;
        if (rulePostedAny) {
          postedTitles.push(rule.title);
        }
        await flushIfNeeded();
      }
    }

    await flushIfNeeded(true);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `users/${userId}/recurringTransactions`,
    );
  }

  return { postedCount, postedTitles };
}

export interface CategoryRuleInput {
  matchValue: string;
  ledgerProfile: LedgerProfile;
  type: TransactionType;
  category: TransactionCategory;
  customCategory?: string;
  vendor?: string;
}

export function subscribeCategoryRules(
  userId: string,
  onData: (rules: CategoryRuleRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const rulesPath = `users/${userId}/categoryRules`;
  const q = query(
    collection(db, 'users', userId, 'categoryRules'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CategoryRuleRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const rawType = String(data.type ?? 'expense');
        const txType: TransactionType = isValidTransactionType(rawType)
          ? rawType
          : 'expense';

        const rawProfile = String(data.ledgerProfile ?? 'student');
        const ledgerProfile: LedgerProfile = isValidLedgerProfile(rawProfile)
          ? rawProfile
          : 'student';

        const category = normalizeStoredCategory(
          txType,
          String(data.category ?? ''),
        );
        const customCategory =
          typeof data.customCategory === 'string' && data.customCategory.trim()
            ? data.customCategory.trim()
            : undefined;
        const vendor =
          typeof data.vendor === 'string' && data.vendor.trim()
            ? data.vendor.trim()
            : undefined;
        const matchValue = String(data.matchValue ?? '').trim();

        return {
          id: d.id,
          userId: String(data.userId ?? userId),
          matchValue,
          matchNormalized: String(
            data.matchNormalized ?? matchValue.toLowerCase(),
          ).trim(),
          ledgerProfile,
          type: txType,
          category,
          customCategory,
          vendor,
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });

      list.sort((a, b) => a.matchValue.localeCompare(b.matchValue));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, rulesPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

function validateCategoryRuleInput(input: CategoryRuleInput) {
  const cleanMatch = input.matchValue.trim().slice(0, MAX_RULE_MATCH_LENGTH);
  if (cleanMatch.length < MIN_RULE_MATCH_LENGTH) {
    throw new Error(
      `UPI ID or account tag must be at least ${MIN_RULE_MATCH_LENGTH} characters.`,
    );
  }
  const matchNormalized = cleanMatch.toLowerCase();

  if (!isValidLedgerProfile(input.ledgerProfile)) {
    throw new Error('Please choose a valid ledger mode.');
  }
  if (!isValidTransactionType(input.type)) {
    throw new Error('Please choose Expense or Income.');
  }
  if (!isValidCategoryForType(input.type, input.category)) {
    throw new Error('Please select a valid category.');
  }

  return {
    cleanMatch,
    matchNormalized,
    cleanCustom: sanitizeCustomCategory(input.category, input.customCategory),
    cleanVendor: sanitizeVendor(input.vendor),
  };
}

export async function saveCategoryRule(
  userId: string,
  input: CategoryRuleInput,
  existingRules: CategoryRuleRecord[] = [],
): Promise<string> {
  const { cleanMatch, matchNormalized, cleanCustom, cleanVendor } =
    validateCategoryRuleInput(input);

  const duplicate = existingRules.find(
    (r) =>
      r.matchNormalized === matchNormalized &&
      r.type === input.type &&
      r.ledgerProfile === input.ledgerProfile,
  );

  if (duplicate) {
    await updateCategoryRule(userId, duplicate.id, input);
    return duplicate.id;
  }

  const colRef = collection(db, 'users', userId, 'categoryRules');
  const newDocRef = doc(colRef);
  const path = `users/${userId}/categoryRules/${newDocRef.id}`;

  const payload: Record<string, unknown> = {
    userId,
    matchValue: cleanMatch,
    matchNormalized,
    ledgerProfile: input.ledgerProfile,
    type: input.type,
    category: input.category,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanCustom) {
    payload.customCategory = cleanCustom;
  }
  if (cleanVendor) {
    payload.vendor = cleanVendor;
  }

  try {
    await setDoc(newDocRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return newDocRef.id;
}

export async function updateCategoryRule(
  userId: string,
  ruleId: string,
  input: CategoryRuleInput,
): Promise<void> {
  const { cleanMatch, matchNormalized, cleanCustom, cleanVendor } =
    validateCategoryRuleInput(input);

  const path = `users/${userId}/categoryRules/${ruleId}`;
  const docRef = doc(db, 'users', userId, 'categoryRules', ruleId);

  try {
    await updateDoc(docRef, {
      matchValue: cleanMatch,
      matchNormalized,
      ledgerProfile: input.ledgerProfile,
      type: input.type,
      category: input.category,
      customCategory: cleanCustom ? cleanCustom : deleteField(),
      vendor: cleanVendor ? cleanVendor : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function applyCategoryRuleToPreviousTransactions(
  userId: string,
  ruleInput: CategoryRuleInput,
  allTransactions: ExpenseRecord[],
): Promise<number> {
  const { matchNormalized, cleanCustom, cleanVendor } =
    validateCategoryRuleInput(ruleInput);

  const cleanCategory = ruleInput.category.trim().slice(0, 40);

  const matching = allTransactions.filter((tx) => {
    if (getEffectiveEntryKind(tx) !== 'standard') return false;
    if (tx.type !== ruleInput.type) return false;
    if (!doesTransactionMatchRule(tx, matchNormalized)) return false;

    const profileChanged = tx.ledgerProfile !== ruleInput.ledgerProfile;
    const categoryChanged = tx.category !== cleanCategory;
    const customChanged =
      cleanCustom !== undefined
        ? (tx.customCategory ?? '') !== cleanCustom
        : Boolean(
            tx.customCategory &&
              cleanCategory !== 'Others' &&
              cleanCategory !== 'Other Income',
          );
    const vendorChanged =
      cleanVendor !== undefined && (tx.vendor ?? '') !== cleanVendor;

    return profileChanged || categoryChanged || customChanged || vendorChanged;
  });

  if (matching.length === 0) return 0;

  const collectionPath = `users/${userId}/expenses`;
  const CHUNK_SIZE = 400;

  try {
    for (let i = 0; i < matching.length; i += CHUNK_SIZE) {
      const chunk = matching.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const tx of chunk) {
        const docRef = doc(db, 'users', userId, 'expenses', tx.id);
        const patch: Record<string, unknown> = {
          ledgerProfile: ruleInput.ledgerProfile,
          category: cleanCategory,
          updatedAt: serverTimestamp(),
        };

        if (cleanCustom !== undefined) {
          patch.customCategory = cleanCustom;
        } else if (
          tx.customCategory &&
          cleanCategory !== 'Others' &&
          cleanCategory !== 'Other Income'
        ) {
          patch.customCategory = deleteField();
        }

        if (cleanVendor !== undefined) {
          patch.vendor = cleanVendor;
        }

        batch.update(docRef, patch);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionPath);
  }

  return matching.length;
}

export async function deleteCategoryRule(
  userId: string,
  ruleId: string,
): Promise<void> {
  const path = `users/${userId}/categoryRules/${ruleId}`;
  const docRef = doc(db, 'users', userId, 'categoryRules', ruleId);

  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCategoryConfigs(
  userId: string,
  onData: (configs: Partial<Record<LedgerProfile, CategoryConfigRecord>>) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const configsPath = `users/${userId}/categoryConfigs`;
  const q = query(
    collection(db, 'users', userId, 'categoryConfigs'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const map: Partial<Record<LedgerProfile, CategoryConfigRecord>> = {};
      for (const d of snapshot.docs) {
        const data = d.data();
        const rawProfile = String(data.ledgerProfile ?? d.id);
        if (!isValidLedgerProfile(rawProfile)) continue;

        map[rawProfile] = {
          ledgerProfile: rawProfile,
          hiddenExpenseCategories: sanitizeCategoryList(
            data.hiddenExpenseCategories,
          ),
          hiddenIncomeCategories: sanitizeCategoryList(
            data.hiddenIncomeCategories,
          ),
          customExpenseCategories: sanitizeCategoryList(
            data.customExpenseCategories,
          ),
          customIncomeCategories: sanitizeCategoryList(
            data.customIncomeCategories,
          ),
        };
      }
      onData(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, configsPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function saveCategoryConfig(
  userId: string,
  ledgerProfile: LedgerProfile,
  config: Omit<CategoryConfigRecord, 'ledgerProfile'>,
): Promise<void> {
  if (!isValidLedgerProfile(ledgerProfile)) {
    throw new Error('Invalid ledger mode.');
  }

  const path = `users/${userId}/categoryConfigs/${ledgerProfile}`;
  const docRef = doc(db, 'users', userId, 'categoryConfigs', ledgerProfile);

  const hiddenExpenseCategories = sanitizeCategoryList(
    config.hiddenExpenseCategories,
  );
  const hiddenIncomeCategories = sanitizeCategoryList(
    config.hiddenIncomeCategories,
  );
  const customExpenseCategories = sanitizeCategoryList(
    config.customExpenseCategories,
  );
  const customIncomeCategories = sanitizeCategoryList(
    config.customIncomeCategories,
  );

  let snap;
  try {
    snap = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    try {
      await setDoc(docRef, {
        userId,
        ledgerProfile,
        hiddenExpenseCategories,
        hiddenIncomeCategories,
        customExpenseCategories,
        customIncomeCategories,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return;
  }

  try {
    await updateDoc(docRef, {
      hiddenExpenseCategories,
      hiddenIncomeCategories,
      customExpenseCategories,
      customIncomeCategories,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
